#!/usr/bin/env python3
"""
CodeOrbit Native GNOME Desktop App + Fast Local Sync Server.

- Serves the built CodeOrbit SPA from ./www (or ~/.local/share/codeorbit/www).
- Runs a multi-threaded HTTP + SSE sync server backed by SQLite (WAL mode).
- Auto-bridges connected Android phones over USB via `adb reverse`.
- Uses GTK 4 + WebKit 6 with persistent IndexedDB/localStorage and zero root deps.
- Token is injected exclusively into the local desktop WebView via UserScript
  (never leaked over unauthenticated HTTP endpoints).
"""

import argparse
import datetime
import hmac
import ipaddress
import json
import mimetypes
import os
import queue
import re
import secrets
import shutil
import signal
import socket
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

APP_ID = "com.codeorbit.desktop"
APP_TITLE = "CodeOrbit"
DEFAULT_PORT = int(os.environ.get("CODEORBIT_PORT", "43821"))
DATA_HOME = os.environ.get("CODEORBIT_DATA_DIR") or os.path.join(
    os.environ.get("XDG_DATA_HOME", os.path.expanduser("~/.local/share")),
    "codeorbit",
)
CONFIG_PATH = os.path.join(DATA_HOME, "config.json")
DB_PATH = os.path.join(DATA_HOME, "vault.db")
ATTACHMENTS_DIR = os.path.join(DATA_HOME, "attachments")
WEBKIT_DATA_DIR = os.path.join(DATA_HOME, "webkit", "data")
WEBKIT_CACHE_DIR = os.path.join(DATA_HOME, "webkit", "cache")
DEFAULT_WWW_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "www")

SAFE_ATTACHMENT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,120}$")
ALLOWED_ATTACHMENT_MIMES = {"image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"}
CLIPBOARD_IMAGE_PRIORITY = (
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif",
    "image/avif",
    "image/svg+xml",
)
MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
NOTE_TABLES = ("note_subjects", "note_chapters", "notes", "note_attachments")

# Register modern web MIME types cleanly
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("font/woff", ".woff")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/manifest+json", ".webmanifest")


def ensure_dirs():
    os.makedirs(DATA_HOME, mode=0o700, exist_ok=True)
    os.makedirs(ATTACHMENTS_DIR, mode=0o700, exist_ok=True)
    os.makedirs(WEBKIT_DATA_DIR, mode=0o700, exist_ok=True)
    os.makedirs(WEBKIT_CACHE_DIR, mode=0o700, exist_ok=True)


def load_or_create_config(port):
    ensure_dirs()
    cfg = {}
    if os.path.exists(CONFIG_PATH):
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                cfg = json.load(f) or {}
        except Exception:
            cfg = {}
    changed = False
    if not cfg.get("token") or len(str(cfg["token"])) < 16:
        cfg["token"] = secrets.token_urlsafe(18)
        changed = True
    if not cfg.get("port"):
        cfg["port"] = port
        changed = True
    if not cfg.get("device_id"):
        cfg["device_id"] = "desktop-" + secrets.token_hex(4)
        changed = True
    if changed:
        save_config(cfg)
    return cfg


def save_config(cfg):
    ensure_dirs()
    tmp = CONFIG_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)
    os.chmod(tmp, 0o600)
    os.replace(tmp, CONFIG_PATH)


def parse_ts_ms(val):
    if val is None or val == "":
        return 0
    if isinstance(val, (int, float)):
        return int(val)
    s = str(val).strip()
    if not s:
        return 0
    try:
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return int(dt.timestamp() * 1000)
    except Exception:
        return 0


def iso_now():
    return (
        datetime.datetime.now(datetime.timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def get_lan_ipv4s():
    ips = []
    # 1. Preferred route IP (no network packet is sent for UDP connect)
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        primary = s.getsockname()[0]
        s.close()
        if primary and not primary.startswith("127."):
            ips.append(primary)
    except Exception:
        pass

    # 2. Additional physical/Wi-Fi/hotspot interfaces via `ip -4 -j addr show`
    skip_prefixes = ("lo", "docker", "veth", "br-", "virbr", "tun", "tap")
    try:
        out = subprocess.check_output(
            ["ip", "-4", "-j", "addr", "show"],
            stderr=subprocess.DEVNULL,
            timeout=2,
        )
        data = json.loads(out.decode("utf-8", "ignore"))
        for iface in data:
            name = iface.get("ifname", "")
            if any(name.startswith(p) for p in skip_prefixes):
                continue
            for info in iface.get("addr_info", []):
                local = info.get("local")
                if not local:
                    continue
                try:
                    ip_obj = ipaddress.ip_address(local)
                    if ip_obj.version == 4 and not ip_obj.is_loopback and local not in ips:
                        ips.append(local)
                except ValueError:
                    pass
    except Exception:
        pass
    return ips


class VaultStore:
    """Thread-safe SQLite WAL store implementing atomic LWW merge + tombstones."""

    def __init__(self, db_path):
        self.db_path = db_path
        self.write_lock = threading.Lock()
        self.rev = 1
        self._init_db()

    def _connect(self):
        conn = sqlite3.connect(self.db_path, timeout=10.0, isolation_level=None)
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        conn.execute("PRAGMA busy_timeout=5000;")
        return conn

    def _init_db(self):
        ensure_dirs()
        with self.write_lock:
            conn = self._connect()
            try:
                conn.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS subjects (
                        id TEXT PRIMARY KEY,
                        updated_at TEXT NOT NULL,
                        updated_ms INTEGER NOT NULL,
                        deleted_at TEXT,
                        payload_json TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS snippets (
                        id TEXT PRIMARY KEY,
                        subject_id TEXT,
                        updated_at TEXT NOT NULL,
                        updated_ms INTEGER NOT NULL,
                        deleted_at TEXT,
                        payload_json TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS hard_deletes (
                        table_name TEXT NOT NULL,
                        item_id TEXT NOT NULL,
                        deleted_at TEXT NOT NULL,
                        deleted_ms INTEGER NOT NULL,
                        PRIMARY KEY (table_name, item_id)
                    );
                    CREATE TABLE IF NOT EXISTS meta (
                        key TEXT PRIMARY KEY,
                        value TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS note_subjects (
                        id TEXT PRIMARY KEY,
                        updated_at TEXT NOT NULL,
                        updated_ms INTEGER NOT NULL,
                        deleted_at TEXT,
                        payload_json TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS note_chapters (
                        id TEXT PRIMARY KEY,
                        updated_at TEXT NOT NULL,
                        updated_ms INTEGER NOT NULL,
                        deleted_at TEXT,
                        payload_json TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS notes (
                        id TEXT PRIMARY KEY,
                        updated_at TEXT NOT NULL,
                        updated_ms INTEGER NOT NULL,
                        deleted_at TEXT,
                        payload_json TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS note_attachments (
                        id TEXT PRIMARY KEY,
                        updated_at TEXT NOT NULL,
                        updated_ms INTEGER NOT NULL,
                        deleted_at TEXT,
                        payload_json TEXT NOT NULL
                    );
                    """
                )
                row = conn.execute(
                    "SELECT value FROM meta WHERE key = 'rev'"
                ).fetchone()
                if row:
                    try:
                        self.rev = int(row[0])
                    except ValueError:
                        self.rev = 1
                else:
                    conn.execute(
                        "INSERT OR REPLACE INTO meta (key, value) VALUES ('rev', '1')"
                    )
            finally:
                conn.close()

    def _merge_item(self, conn, table, item):
        if not isinstance(item, dict) or not item.get("id"):
            return False
        item_id = str(item["id"])
        updated_at = str(item.get("updated_at") or iso_now())
        updated_ms = parse_ts_ms(updated_at)
        deleted_at = item.get("deleted_at") or None

        # Check hard delete tombstone first
        hd = conn.execute(
            "SELECT deleted_ms FROM hard_deletes WHERE table_name = ? AND item_id = ?",
            (table, item_id),
        ).fetchone()
        if hd and updated_ms <= hd[0]:
            return False
        if hd and updated_ms > hd[0]:
            conn.execute(
                "DELETE FROM hard_deletes WHERE table_name = ? AND item_id = ?",
                (table, item_id),
            )

        existing = conn.execute(
            f"SELECT updated_ms, deleted_at, payload_json FROM {table} WHERE id = ?",
            (item_id,),
        ).fetchone()

        should_write = False
        if existing is None:
            should_write = True
        else:
            ex_ms, ex_del, ex_json = existing
            if updated_ms > ex_ms:
                should_write = True
            elif updated_ms == ex_ms:
                if deleted_at and not ex_del:
                    should_write = True
                elif ex_json != json.dumps(item, sort_keys=True, ensure_ascii=False):
                    # Deterministic tie-break: keep existing unless incoming is deleted
                    should_write = False

        if not should_write:
            return False

        payload_json = json.dumps(item, sort_keys=True, ensure_ascii=False)
        if table == "subjects":
            conn.execute(
                """
                INSERT OR REPLACE INTO subjects (id, updated_at, updated_ms, deleted_at, payload_json)
                VALUES (?, ?, ?, ?, ?)
                """,
                (item_id, updated_at, updated_ms, deleted_at, payload_json),
            )
        elif table == "snippets":
            conn.execute(
                """
                INSERT OR REPLACE INTO snippets (id, subject_id, updated_at, updated_ms, deleted_at, payload_json)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    item_id,
                    str(item.get("subjectId") or ""),
                    updated_at,
                    updated_ms,
                    deleted_at,
                    payload_json,
                ),
            )
        elif table in NOTE_TABLES:
            conn.execute(
                f"""
                INSERT OR REPLACE INTO {table} (id, updated_at, updated_ms, deleted_at, payload_json)
                VALUES (?, ?, ?, ?, ?)
                """,
                (item_id, updated_at, updated_ms, deleted_at, payload_json),
            )
        return True

    def _delete_attachment_file(self, att_id):
        if not SAFE_ATTACHMENT_ID_RE.match(str(att_id)):
            return
        fpath = os.path.join(ATTACHMENTS_DIR, str(att_id))
        try:
            if os.path.isfile(fpath):
                os.remove(fpath)
        except OSError:
            pass

    def _apply_hard_delete(self, conn, entry):
        if not isinstance(entry, dict):
            return False
        table = entry.get("table")
        item_id = entry.get("id")
        valid_tables = ("subjects", "snippets") + NOTE_TABLES
        if table not in valid_tables or not item_id:
            return False
        item_id = str(item_id)
        deleted_at = str(entry.get("deleted_at") or iso_now())
        deleted_ms = parse_ts_ms(deleted_at) or int(time.time() * 1000)

        existing = conn.execute(
            f"SELECT updated_ms FROM {table} WHERE id = ?", (item_id,)
        ).fetchone()
        changed = False
        if existing is not None and existing[0] <= deleted_ms:
            conn.execute(f"DELETE FROM {table} WHERE id = ?", (item_id,))
            changed = True
            if table == "note_attachments":
                self._delete_attachment_file(item_id)

        hd = conn.execute(
            "SELECT deleted_ms FROM hard_deletes WHERE table_name = ? AND item_id = ?",
            (table, item_id),
        ).fetchone()
        if hd is None or deleted_ms > hd[0]:
            conn.execute(
                """
                INSERT OR REPLACE INTO hard_deletes (table_name, item_id, deleted_at, deleted_ms)
                VALUES (?, ?, ?, ?)
                """,
                (table, item_id, deleted_at, deleted_ms),
            )
            changed = True
        return changed

    def _read_all_notes_locked(self, conn):
        result = {}
        for tbl in NOTE_TABLES:
            result[tbl] = [
                json.loads(r[0])
                for r in conn.execute(f"SELECT payload_json FROM {tbl}").fetchall()
            ]
        # Attach hasFile flag so clients know whether binary blob is available on disk
        for att in result["note_attachments"]:
            aid = str(att.get("id") or "")
            att["hasFile"] = bool(
                SAFE_ATTACHMENT_ID_RE.match(aid)
                and os.path.isfile(os.path.join(ATTACHMENTS_DIR, aid))
            )
        hard_deletes = [
            {"table": r[0], "id": r[1], "deleted_at": r[2]}
            for r in conn.execute(
                "SELECT table_name, item_id, deleted_at FROM hard_deletes WHERE table_name IN ('note_subjects','note_chapters','notes','note_attachments')"
            ).fetchall()
        ]
        result["hardDeletes"] = hard_deletes
        return result

    def notes_sync(
        self,
        note_subjects,
        note_chapters,
        notes,
        note_attachments,
        incoming_hard_deletes,
    ):
        with self.write_lock:
            conn = self._connect()
            changed = False
            try:
                conn.execute("BEGIN IMMEDIATE")
                for entry in incoming_hard_deletes or []:
                    if self._apply_hard_delete(conn, entry):
                        changed = True
                for item in note_subjects or []:
                    if self._merge_item(conn, "note_subjects", item):
                        changed = True
                for item in note_chapters or []:
                    if self._merge_item(conn, "note_chapters", item):
                        changed = True
                for item in notes or []:
                    if self._merge_item(conn, "notes", item):
                        changed = True
                for item in note_attachments or []:
                    if not isinstance(item, dict) or not item.get("id"):
                        continue
                    # Never store base64 blobs inside SQLite JSON metadata
                    clean_meta = {
                        k: v for k, v in item.items() if k not in ("blob", "dataUrl", "base64", "hasFile")
                    }
                    if self._merge_item(conn, "note_attachments", clean_meta):
                        changed = True
                if changed:
                    self.rev += 1
                    conn.execute(
                        "INSERT OR REPLACE INTO meta (key, value) VALUES ('rev', ?)",
                        (str(self.rev),),
                    )
                merged = self._read_all_notes_locked(conn)
                conn.execute("COMMIT")
            except Exception:
                try:
                    conn.execute("ROLLBACK")
                except Exception:
                    pass
                raise
            finally:
                conn.close()
            return {
                "changed": changed,
                "rev": self.rev,
                "serverTime": iso_now(),
                "noteSubjects": merged["note_subjects"],
                "noteChapters": merged["note_chapters"],
                "notes": merged["notes"],
                "noteAttachments": merged["note_attachments"],
                "hardDeletes": merged["hardDeletes"],
            }

    def save_attachment_file(self, att_id, mime_type, data_bytes):
        ensure_dirs()
        fpath = os.path.join(ATTACHMENTS_DIR, att_id)
        tmp = fpath + ".tmp"
        with open(tmp, "wb") as f:
            f.write(data_bytes)
        os.chmod(tmp, 0o600)
        os.replace(tmp, fpath)
        with self.write_lock:
            conn = self._connect()
            try:
                conn.execute("BEGIN IMMEDIATE")
                existing = conn.execute(
                    "SELECT payload_json FROM note_attachments WHERE id = ?",
                    (att_id,),
                ).fetchone()
                now = iso_now()
                if existing:
                    meta = json.loads(existing[0])
                    meta["mimeType"] = mime_type
                    meta["size"] = len(data_bytes)
                else:
                    meta = {
                        "id": att_id,
                        "mimeType": mime_type,
                        "size": len(data_bytes),
                        "created_at": now,
                        "updated_at": now,
                        "deleted_at": None,
                    }
                conn.execute(
                    """
                    INSERT OR REPLACE INTO note_attachments (id, updated_at, updated_ms, deleted_at, payload_json)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        att_id,
                        str(meta.get("updated_at") or now),
                        parse_ts_ms(meta.get("updated_at") or now),
                        meta.get("deleted_at") or None,
                        json.dumps(meta, sort_keys=True, ensure_ascii=False),
                    ),
                )
                self.rev += 1
                conn.execute(
                    "INSERT OR REPLACE INTO meta (key, value) VALUES ('rev', ?)",
                    (str(self.rev),),
                )
                conn.execute("COMMIT")
                return self.rev
            except Exception:
                try:
                    conn.execute("ROLLBACK")
                except Exception:
                    pass
                raise
            finally:
                conn.close()

    def get_attachment_info(self, att_id):
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT payload_json FROM note_attachments WHERE id = ?",
                (att_id,),
            ).fetchone()
            meta = json.loads(row[0]) if row else {}
            fpath = os.path.join(ATTACHMENTS_DIR, att_id)
            if not os.path.isfile(fpath):
                return None, None
            mime = str(meta.get("mimeType") or "application/octet-stream")
            if mime not in ALLOWED_ATTACHMENT_MIMES:
                mime = "application/octet-stream"
            return fpath, mime
        finally:
            conn.close()

    def _read_all_locked(self, conn):
        subjects = [
            json.loads(r[0])
            for r in conn.execute("SELECT payload_json FROM subjects").fetchall()
        ]
        snippets = [
            json.loads(r[0])
            for r in conn.execute("SELECT payload_json FROM snippets").fetchall()
        ]
        hard_deletes = [
            {"table": r[0], "id": r[1], "deleted_at": r[2]}
            for r in conn.execute(
                "SELECT table_name, item_id, deleted_at FROM hard_deletes"
            ).fetchall()
        ]
        return subjects, snippets, hard_deletes

    def sync(self, incoming_subjects, incoming_snippets, incoming_hard_deletes):
        with self.write_lock:
            conn = self._connect()
            changed = False
            try:
                conn.execute("BEGIN IMMEDIATE")
                for entry in incoming_hard_deletes or []:
                    if self._apply_hard_delete(conn, entry):
                        changed = True
                for s in incoming_subjects or []:
                    if self._merge_item(conn, "subjects", s):
                        changed = True
                for sn in incoming_snippets or []:
                    if self._merge_item(conn, "snippets", sn):
                        changed = True
                if changed:
                    self.rev += 1
                    conn.execute(
                        "INSERT OR REPLACE INTO meta (key, value) VALUES ('rev', ?)",
                        (str(self.rev),),
                    )
                subjects, snippets, hard_deletes = self._read_all_locked(conn)
                conn.execute("COMMIT")
            except Exception:
                try:
                    conn.execute("ROLLBACK")
                except Exception:
                    pass
                raise
            finally:
                conn.close()
            return {
                "changed": changed,
                "rev": self.rev,
                "serverTime": iso_now(),
                "subjects": subjects,
                "snippets": snippets,
                "hardDeletes": hard_deletes,
            }

    def snapshot(self):
        conn = self._connect()
        try:
            subjects, snippets, hard_deletes = self._read_all_locked(conn)
            return {
                "rev": self.rev,
                "serverTime": iso_now(),
                "subjects": subjects,
                "snippets": snippets,
                "hardDeletes": hard_deletes,
            }
        finally:
            conn.close()


class EventHub:
    """Lock-safe SSE pub/sub hub for instant push updates."""

    def __init__(self):
        self._lock = threading.Lock()
        self._clients = set()

    def subscribe(self):
        q = queue.Queue(maxsize=24)
        with self._lock:
            self._clients.add(q)
        return q

    def unsubscribe(self, q):
        with self._lock:
            self._clients.discard(q)

    def client_count(self):
        with self._lock:
            return len(self._clients)

    def broadcast(self, event_name, payload):
        msg = f"event: {event_name}\ndata: {json.dumps(payload)}\n\n".encode("utf-8")
        with self._lock:
            targets = list(self._clients)
        for q in targets:
            try:
                q.put_nowait(msg)
            except queue.Full:
                try:
                    q.get_nowait()
                    q.put_nowait(msg)
                except Exception:
                    pass


class AdbReverseBridge:
    """Automatically maps `adb reverse tcp:<port> tcp:<port>` for USB phones."""

    def __init__(self, port):
        self.port = port
        self.stop_event = threading.Event()
        self.lock = threading.Lock()
        self.devices = []
        self.adb_path = self._find_adb()
        self.thread = None

    def _find_adb(self):
        found = shutil.which("adb")
        if found:
            return found
        fallback = os.path.expanduser("~/Android/Sdk/platform-tools/adb")
        if os.path.isfile(fallback) and os.access(fallback, os.X_OK):
            return fallback
        return None

    def start(self):
        if not self.adb_path:
            return
        self.thread = threading.Thread(target=self._loop, daemon=True)
        self.thread.start()

    def stop(self):
        self.stop_event.set()

    def get_devices(self):
        with self.lock:
            return list(self.devices)

    def _check_once(self):
        if not self.adb_path:
            return
        connected = []
        try:
            out = subprocess.check_output(
                [self.adb_path, "devices"],
                stderr=subprocess.DEVNULL,
                timeout=3,
            ).decode("utf-8", "ignore")
            for line in out.splitlines()[1:]:
                parts = line.strip().split()
                if len(parts) >= 2 and parts[1] == "device":
                    serial = parts[0]
                    connected.append(serial)
                    try:
                        rev_list = subprocess.check_output(
                            [self.adb_path, "-s", serial, "reverse", "--list"],
                            stderr=subprocess.DEVNULL,
                            timeout=3,
                        ).decode("utf-8", "ignore")
                        needle = f"tcp:{self.port}"
                        if needle not in rev_list:
                            subprocess.run(
                                [
                                    self.adb_path,
                                    "-s",
                                    serial,
                                    "reverse",
                                    needle,
                                    needle,
                                ],
                                stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL,
                                timeout=3,
                                check=False,
                            )
                    except Exception:
                        pass
        except Exception:
            pass
        with self.lock:
            self.devices = connected

    def _loop(self):
        while not self.stop_event.is_set():
            self._check_once()
            self.stop_event.wait(8.0)


class SyncServerState:
    def __init__(self, www_dir, cfg, store, hub, adb_bridge):
        self.www_dir = os.path.realpath(www_dir)
        self.cfg = cfg
        self.cfg_lock = threading.Lock()
        self.store = store
        self.hub = hub
        self.adb_bridge = adb_bridge

    def get_token(self):
        with self.cfg_lock:
            return str(self.cfg["token"])

    def rotate_token(self):
        with self.cfg_lock:
            self.cfg["token"] = secrets.token_urlsafe(18)
            save_config(self.cfg)
            return str(self.cfg["token"])

    def verify_token(self, provided):
        if not provided:
            return False
        return hmac.compare_digest(str(provided), self.get_token())


def make_handler(state):
    class CodeOrbitHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            # Keep logs quiet unless debugging
            if os.environ.get("CODEORBIT_VERBOSE"):
                super().log_message(fmt, *args)

        def _send_cors(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS")
            self.send_header(
                "Access-Control-Allow-Headers", "Content-Type, Authorization"
            )
            self.send_header("Access-Control-Max-Age", "600")

        def _send_json(self, code, payload):
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self._send_cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _extract_token(self, query):
            auth = self.headers.get("Authorization", "")
            if auth.startswith("Bearer "):
                return auth[7:].strip()
            vals = query.get("token")
            if vals:
                return vals[0].strip()
            return ""

        def _require_auth(self, query):
            token = self._extract_token(query)
            if not state.verify_token(token):
                self._send_json(401, {"error": "Invalid or missing pairing token"})
                return False
            return True

        def do_OPTIONS(self):
            self.send_response(204)
            self._send_cors()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            query = urllib.parse.parse_qs(parsed.query)

            if path == "/api/local-sync/health":
                self._send_json(
                    200,
                    {"ok": True, "app": "codeorbit", "version": "2.1.2"},
                )
                return

            if path == "/api/local-sync/info":
                if not self._require_auth(query):
                    return
                port = state.cfg.get("port", DEFAULT_PORT)
                lan_ips = get_lan_ipv4s()
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "port": port,
                        "lanIps": lan_ips,
                        "lanUrls": [f"http://{ip}:{port}" for ip in lan_ips],
                        "usbUrl": f"http://127.0.0.1:{port}",
                        "adbDevices": state.adb_bridge.get_devices(),
                        "clientsCount": state.hub.client_count(),
                        "rev": state.store.rev,
                        "token": state.get_token(),
                    },
                )
                return

            if path == "/api/local-sync/state":
                if not self._require_auth(query):
                    return
                self._send_json(200, state.store.snapshot())
                return

            if path == "/api/local-sync/events":
                if not self._require_auth(query):
                    return
                self._handle_sse()
                return

            if path == "/api/local-sync/clipboard-image":
                if not self._require_auth(query):
                    return
                img_bytes = None
                img_mime = None
                if shutil.which("wl-paste"):
                    try:
                        raw_types = subprocess.check_output(
                            ["wl-paste", "--list-types"],
                            stderr=subprocess.DEVNULL,
                            timeout=2.0,
                        ).decode("utf-8", "ignore")
                        available = [t.strip().lower() for t in raw_types.splitlines() if t.strip()]
                        for mime in CLIPBOARD_IMAGE_PRIORITY:
                            if mime in available:
                                out = subprocess.check_output(
                                    ["wl-paste", "--type", mime],
                                    stderr=subprocess.DEVNULL,
                                    timeout=3.0,
                                )
                                if 0 < len(out) <= MAX_ATTACHMENT_BYTES:
                                    # Verify basic signature for raster types
                                    if mime == "image/png" and not out.startswith(b"\x89PNG\r\n\x1a\n"):
                                        continue
                                    if mime == "image/jpeg" and not out.startswith(b"\xff\xd8\xff"):
                                        continue
                                    if mime == "image/gif" and not out[:6] in (b"GIF87a", b"GIF89a"):
                                        continue
                                    if mime == "image/webp" and not (out[:4] == b"RIFF" and out[8:12] == b"WEBP"):
                                        continue
                                    img_bytes = out
                                    img_mime = mime
                                    break
                    except Exception:
                        img_bytes = None
                if img_bytes is None and shutil.which("xclip"):
                    try:
                        raw_targets = subprocess.check_output(
                            ["xclip", "-selection", "clipboard", "-o", "-t", "TARGETS"],
                            stderr=subprocess.DEVNULL,
                            timeout=2.0,
                        ).decode("utf-8", "ignore")
                        available = [t.strip().lower() for t in raw_targets.splitlines() if t.strip()]
                        for mime in CLIPBOARD_IMAGE_PRIORITY:
                            if mime in available:
                                out = subprocess.check_output(
                                    ["xclip", "-selection", "clipboard", "-t", mime, "-o"],
                                    stderr=subprocess.DEVNULL,
                                    timeout=3.0,
                                )
                                if 0 < len(out) <= MAX_ATTACHMENT_BYTES:
                                    img_bytes = out
                                    img_mime = mime
                                    break
                    except Exception:
                        img_bytes = None
                if not img_bytes or not img_mime:
                    self.send_response(204)
                    self._send_cors()
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                self.send_response(200)
                self._send_cors()
                self.send_header("Content-Type", img_mime)
                self.send_header("Content-Length", str(len(img_bytes)))
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(img_bytes)
                return

            if path.startswith("/api/local-sync/attachments/"):
                if not self._require_auth(query):
                    return
                att_id = path.rsplit("/", 1)[-1].strip()
                if not SAFE_ATTACHMENT_ID_RE.match(att_id):
                    self._send_json(400, {"error": "Invalid attachment ID"})
                    return
                fpath, mime = state.store.get_attachment_info(att_id)
                if not fpath:
                    self._send_json(404, {"error": "Attachment not found"})
                    return
                try:
                    with open(fpath, "rb") as f:
                        data = f.read()
                    self.send_response(200)
                    self._send_cors()
                    self.send_header("Content-Type", mime)
                    self.send_header("Content-Length", str(len(data)))
                    self.send_header("X-Content-Type-Options", "nosniff")
                    self.send_header("Cache-Control", "private, max-age=31536000")
                    self.end_headers()
                    self.wfile.write(data)
                except Exception as exc:
                    self._send_json(500, {"error": str(exc)})
                return

            self._serve_static(path)

        def do_PUT(self):
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            query = urllib.parse.parse_qs(parsed.query)
            if path == "/api/local-sync/clipboard-image":
                if not self._require_auth(query):
                    return
                img_bytes = None
                img_mime = None
                if shutil.which("wl-paste"):
                    try:
                        raw_types = subprocess.check_output(
                            ["wl-paste", "--list-types"],
                            stderr=subprocess.DEVNULL,
                            timeout=2.0,
                        ).decode("utf-8", "ignore")
                        available = [t.strip().lower() for t in raw_types.splitlines() if t.strip()]
                        for mime in CLIPBOARD_IMAGE_PRIORITY:
                            if mime in available:
                                out = subprocess.check_output(
                                    ["wl-paste", "--type", mime],
                                    stderr=subprocess.DEVNULL,
                                    timeout=3.0,
                                )
                                if 0 < len(out) <= MAX_ATTACHMENT_BYTES:
                                    # Verify basic signature for raster types
                                    if mime == "image/png" and not out.startswith(b"\x89PNG\r\n\x1a\n"):
                                        continue
                                    if mime == "image/jpeg" and not out.startswith(b"\xff\xd8\xff"):
                                        continue
                                    if mime == "image/gif" and not out[:6] in (b"GIF87a", b"GIF89a"):
                                        continue
                                    if mime == "image/webp" and not (out[:4] == b"RIFF" and out[8:12] == b"WEBP"):
                                        continue
                                    img_bytes = out
                                    img_mime = mime
                                    break
                    except Exception:
                        img_bytes = None
                if img_bytes is None and shutil.which("xclip"):
                    try:
                        raw_targets = subprocess.check_output(
                            ["xclip", "-selection", "clipboard", "-o", "-t", "TARGETS"],
                            stderr=subprocess.DEVNULL,
                            timeout=2.0,
                        ).decode("utf-8", "ignore")
                        available = [t.strip().lower() for t in raw_targets.splitlines() if t.strip()]
                        for mime in CLIPBOARD_IMAGE_PRIORITY:
                            if mime in available:
                                out = subprocess.check_output(
                                    ["xclip", "-selection", "clipboard", "-t", mime, "-o"],
                                    stderr=subprocess.DEVNULL,
                                    timeout=3.0,
                                )
                                if 0 < len(out) <= MAX_ATTACHMENT_BYTES:
                                    img_bytes = out
                                    img_mime = mime
                                    break
                    except Exception:
                        img_bytes = None
                if not img_bytes or not img_mime:
                    self.send_response(204)
                    self._send_cors()
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                self.send_response(200)
                self._send_cors()
                self.send_header("Content-Type", img_mime)
                self.send_header("Content-Length", str(len(img_bytes)))
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(img_bytes)
                return

            if path.startswith("/api/local-sync/attachments/"):
                if not self._require_auth(query):
                    return
                att_id = path.rsplit("/", 1)[-1].strip()
                if not SAFE_ATTACHMENT_ID_RE.match(att_id):
                    self._send_json(400, {"error": "Invalid attachment ID"})
                    return
                raw_ct = self.headers.get("Content-Type", "").split(";")[0].strip().lower()
                if raw_ct not in ALLOWED_ATTACHMENT_MIMES:
                    self._send_json(415, {"error": f"Unsupported image MIME type: {raw_ct}"})
                    return
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                except ValueError:
                    length = 0
                if length <= 0 or length > MAX_ATTACHMENT_BYTES:
                    self._send_json(413, {"error": "Attachment empty or exceeds 10 MB limit"})
                    return
                data = self.rfile.read(length)
                if len(data) != length:
                    self._send_json(400, {"error": "Incomplete attachment upload"})
                    return
                try:
                    rev = state.store.save_attachment_file(att_id, raw_ct, data)
                except Exception as exc:
                    self._send_json(500, {"error": str(exc)})
                    return
                state.hub.broadcast(
                    "notes-sync",
                    {"rev": rev, "attachmentId": att_id, "serverTime": iso_now()},
                )
                self._send_json(200, {"ok": True, "id": att_id, "size": len(data), "rev": rev})
                return
            self._send_json(404, {"error": "Not found"})

        def do_POST(self):
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            query = urllib.parse.parse_qs(parsed.query)

            if path == "/api/local-sync/sync":
                if not self._require_auth(query):
                    return
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                except ValueError:
                    length = 0
                if length > 32 * 1024 * 1024:
                    self._send_json(413, {"error": "Payload too large"})
                    return
                raw = self.rfile.read(length) if length > 0 else b"{}"
                try:
                    body = json.loads(raw.decode("utf-8"))
                except Exception:
                    self._send_json(400, {"error": "Invalid JSON body"})
                    return

                try:
                    res = state.store.sync(
                        body.get("subjects") or [],
                        body.get("snippets") or [],
                        body.get("hardDeletes") or [],
                    )
                except Exception as exc:
                    self._send_json(500, {"error": str(exc)})
                    return

                if res["changed"]:
                    state.hub.broadcast(
                        "sync",
                        {
                            "rev": res["rev"],
                            "deviceId": str(body.get("deviceId") or ""),
                            "serverTime": res["serverTime"],
                        },
                    )
                self._send_json(200, res)
                return

            if path == "/api/local-sync/fetch-image":
                if not self._require_auth(query):
                    return
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                except ValueError:
                    length = 0
                if length <= 0 or length > 8192:
                    self._send_json(400, {"error": "Invalid request"})
                    return
                try:
                    body = json.loads(self.rfile.read(length).decode("utf-8"))
                    target_url = str(body.get("url") or "").strip()
                    u = urllib.parse.urlparse(target_url)
                    if u.scheme != "https" or not u.hostname:
                        self._send_json(400, {"error": "Only HTTPS image URLs allowed"})
                        return
                    # SSRF protection: block loopback/private/link-local/reserved IPs
                    infos = socket.getaddrinfo(u.hostname, u.port or 443, type=socket.SOCK_STREAM)
                    for info in infos:
                        ip_obj = ipaddress.ip_address(info[4][0])
                        if (
                            ip_obj.is_private
                            or ip_obj.is_loopback
                            or ip_obj.is_link_local
                            or ip_obj.is_reserved
                            or ip_obj.is_multicast
                        ):
                            self._send_json(403, {"error": "Blocked non-public address"})
                            return
                    req = urllib.request.Request(
                        target_url,
                        headers={"User-Agent": "CodeOrbit/2.1"},
                        method="GET",
                    )
                    with urllib.request.urlopen(req, timeout=5.0) as resp:
                        raw_ct = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
                        if raw_ct not in ALLOWED_ATTACHMENT_MIMES:
                            self._send_json(415, {"error": f"Not an allowed image type: {raw_ct}"})
                            return
                        data = resp.read(MAX_ATTACHMENT_BYTES + 1)
                        if len(data) == 0 or len(data) > MAX_ATTACHMENT_BYTES:
                            self._send_json(413, {"error": "Image too large"})
                            return
                    self.send_response(200)
                    self._send_cors()
                    self.send_header("Content-Type", raw_ct)
                    self.send_header("Content-Length", str(len(data)))
                    self.send_header("X-Content-Type-Options", "nosniff")
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    self.wfile.write(data)
                    return
                except urllib.error.HTTPError as he:
                    self._send_json(he.code, {"error": f"Remote HTTP {he.code}"})
                    return
                except Exception as exc:
                    self._send_json(502, {"error": str(exc)})
                    return

            if path == "/api/local-sync/notes-sync":
                if not self._require_auth(query):
                    return
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                except ValueError:
                    length = 0
                if length > 32 * 1024 * 1024:
                    self._send_json(413, {"error": "Payload too large"})
                    return
                raw = self.rfile.read(length) if length > 0 else b"{}"
                try:
                    body = json.loads(raw.decode("utf-8"))
                except Exception:
                    self._send_json(400, {"error": "Invalid JSON body"})
                    return
                try:
                    res = state.store.notes_sync(
                        body.get("noteSubjects") or [],
                        body.get("noteChapters") or [],
                        body.get("notes") or [],
                        body.get("noteAttachments") or [],
                        body.get("hardDeletes") or [],
                    )
                except Exception as exc:
                    self._send_json(500, {"error": str(exc)})
                    return
                if res["changed"]:
                    state.hub.broadcast(
                        "notes-sync",
                        {
                            "rev": res["rev"],
                            "deviceId": str(body.get("deviceId") or ""),
                            "serverTime": res["serverTime"],
                        },
                    )
                self._send_json(200, res)
                return

            if path == "/api/local-sync/regenerate-token":
                if not self._require_auth(query):
                    return
                new_token = state.rotate_token()
                state.hub.broadcast("token-rotated", {"rev": state.store.rev})
                self._send_json(200, {"ok": True, "token": new_token})
                return

            self._send_json(404, {"error": "Not found"})

        def _handle_sse(self):
            self.send_response(200)
            self._send_cors()
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Connection", "keep-alive")
            self.send_header("X-Accel-Buffering", "no")
            self.end_headers()

            q = state.hub.subscribe()
            try:
                hello = f"event: connected\ndata: {json.dumps({'rev': state.store.rev})}\n\n"
                self.wfile.write(hello.encode("utf-8"))
                self.wfile.flush()
                while True:
                    try:
                        msg = q.get(timeout=15.0)
                        self.wfile.write(msg)
                        self.wfile.flush()
                    except queue.Empty:
                        self.wfile.write(b": ping\n\n")
                        self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
            finally:
                state.hub.unsubscribe(q)

        def _serve_static(self, raw_path):
            rel = urllib.parse.unquote(raw_path or "/").lstrip("/")
            if not rel:
                rel = "index.html"
            candidate = os.path.realpath(os.path.join(state.www_dir, rel))
            if not candidate.startswith(state.www_dir + os.sep) and candidate != state.www_dir:
                self._send_json(403, {"error": "Forbidden"})
                return
            if not os.path.isfile(candidate):
                if "." not in os.path.basename(rel):
                    candidate = os.path.join(state.www_dir, "index.html")
                else:
                    self._send_json(404, {"error": "Not found"})
                    return
            try:
                with open(candidate, "rb") as f:
                    data = f.read()
                mime, _ = mimetypes.guess_type(candidate)
                mime = mime or "application/octet-stream"
                if mime.startswith("text/") or mime in (
                    "application/javascript",
                    "application/json",
                    "image/svg+xml",
                ):
                    ctype = f"{mime}; charset=utf-8"
                else:
                    ctype = mime
                cache = (
                    "public, max-age=31536000, immutable"
                    if rel.startswith("assets/")
                    else "no-cache"
                )
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", cache)
                self.end_headers()
                self.wfile.write(data)
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})

    return CodeOrbitHandler


def is_server_already_running(port):
    try:
        with urllib.request.urlopen(
            f"http://127.0.0.1:{port}/api/local-sync/health", timeout=0.8
        ) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8"))
                return data.get("ok") is True and data.get("app") == "codeorbit"
    except Exception:
        return False
    return False


def run_desktop_window(port, token, server_to_stop=None, adb_bridge=None):
    import gi

    gi.require_version("Gtk", "4.0")
    gi.require_version("Gdk", "4.0")
    gi.require_version("WebKit", "6.0")
    from gi.repository import Gdk, Gio, GLib, Gtk, WebKit

    app_url = f"http://127.0.0.1:{port}/"
    origin = f"http://127.0.0.1:{port}"

    class CodeOrbitApp(Gtk.Application):
        def __init__(self):
            super().__init__(
                application_id=APP_ID, flags=Gio.ApplicationFlags.FLAGS_NONE
            )
            self.win = None

        def do_activate(self):
            if self.win is not None:
                self.win.present()
                return

            settings_gtk = Gtk.Settings.get_default()
            if settings_gtk is not None:
                try:
                    settings_gtk.set_property("gtk-interface-color-scheme", 2)  # dark
                except Exception:
                    pass

            win = Gtk.ApplicationWindow(application=self)
            win.set_title(APP_TITLE)
            win.set_default_size(1440, 900)
            win.set_size_request(360, 560)
            win.maximize()

            css = Gtk.CssProvider()
            css.load_from_data(b"window { background-color: #0D0E12; }")
            display = Gdk.Display.get_default()
            if display is not None:
                Gtk.StyleContext.add_provider_for_display(
                    display, css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
                )

            session = WebKit.NetworkSession.new(WEBKIT_DATA_DIR, WEBKIT_CACHE_DIR)
            session.connect("download-started", self._on_download_started)

            ucm = WebKit.UserContentManager()
            webview_ref = {"wv": None}

            def on_theme_msg(_mgr, value):
                try:
                    mode_str = value.to_string() if hasattr(value, "to_string") else str(value)
                except Exception:
                    mode_str = "dark"
                is_light = mode_str == "light"
                if settings_gtk is not None:
                    try:
                        settings_gtk.set_property("gtk-interface-color-scheme", 1 if is_light else 2)
                    except Exception:
                        pass
                bg = "#FFFFFF" if is_light else "#0D0E12"
                css.load_from_data(f"window {{ background-color: {bg}; }}".encode("utf-8"))
                if webview_ref["wv"] is not None:
                    r = Gdk.RGBA()
                    r.parse(bg)
                    webview_ref["wv"].set_background_color(r)

            try:
                ucm.register_script_message_handler("codeorbitTheme")
                ucm.connect("script-message-received::codeorbitTheme", on_theme_msg)
            except Exception:
                pass
            boot_payload = json.dumps(
                {
                    "serverUrl": origin,
                    "token": token,
                    "port": port,
                    "platform": "linux-desktop",
                }
            )
            # Note: WebKit content match patterns forbid explicit port numbers,
            # so match http://127.0.0.1/* and strictly guard window.location.origin in JS.
            script = WebKit.UserScript.new(
                f"if (window.location.origin === {json.dumps(origin)}) {{ window.__CODEORBIT_DESKTOP__ = {boot_payload}; }}",
                WebKit.UserContentInjectedFrames.TOP_FRAME,
                WebKit.UserScriptInjectionTime.START,
                ["http://127.0.0.1/*"],
                None,
            )
            ucm.add_script(script)

            web_settings = WebKit.Settings()
            web_settings.set_enable_javascript(True)
            web_settings.set_enable_developer_extras(True)
            web_settings.set_enable_html5_local_storage(True)
            web_settings.set_enable_html5_database(True)
            web_settings.set_enable_smooth_scrolling(True)
            web_settings.set_hardware_acceleration_policy(
                WebKit.HardwareAccelerationPolicy.ALWAYS
            )

            webview = WebKit.WebView(
                network_session=session,
                user_content_manager=ucm,
                settings=web_settings,
            )
            webview_ref["wv"] = webview
            rgba = Gdk.RGBA()
            rgba.parse("#0D0E12")
            webview.set_background_color(rgba)
            webview.connect("decide-policy", self._on_decide_policy)
            webview.connect("create", self._on_create_window)

            key_ctrl = Gtk.EventControllerKey()

            def on_key(_ctrl, keyval, _keycode, state):
                mods = state & (
                    Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.SHIFT_MASK
                )
                if keyval == Gdk.KEY_F5 or (
                    mods == Gdk.ModifierType.CONTROL_MASK and keyval == Gdk.KEY_r
                ):
                    webview.reload()
                    return True
                if (
                    mods
                    == (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.SHIFT_MASK)
                    and keyval in (Gdk.KEY_I, Gdk.KEY_i)
                ):
                    inspector = webview.get_inspector()
                    if inspector is not None:
                        inspector.show()
                    return True
                if mods == Gdk.ModifierType.CONTROL_MASK and keyval == Gdk.KEY_q:
                    self.quit()
                    return True
                return False

            key_ctrl.connect("key-pressed", on_key)
            win.add_controller(key_ctrl)

            win.set_child(webview)
            self.win = win
            webview.load_uri(app_url)
            win.present()

        def _open_external(self, uri):
            if not uri:
                return
            try:
                Gio.AppInfo.launch_default_for_uri(uri, None)
            except Exception:
                pass

        def _on_create_window(self, _webview, navigation_action):
            uri = navigation_action.get_request().get_uri() if navigation_action else ""
            if uri and uri.startswith(("http://", "https://")):
                self._open_external(uri)
            return None

        def _on_decide_policy(self, _webview, decision, decision_type):
            if decision_type == WebKit.PolicyDecisionType.NAVIGATION_ACTION:
                action = decision.get_navigation_action()
                uri = action.get_request().get_uri() if action else ""
                if uri and uri.startswith(("http://", "https://")) and not uri.startswith(origin):
                    self._open_external(uri)
                    decision.ignore()
                    return True
            elif decision_type == WebKit.PolicyDecisionType.NEW_WINDOW_ACTION:
                action = decision.get_navigation_action()
                uri = action.get_request().get_uri() if action else ""
                if uri and uri.startswith(("http://", "https://")):
                    self._open_external(uri)
                decision.ignore()
                return True
            return False

        def _on_download_started(self, _session, download):
            def on_decide_dest(dl, suggested_filename):
                safe = (
                    (suggested_filename or "codeorbit-export.txt")
                    .replace("/", "_")
                    .replace("\\", "_")
                )
                dl_dir = os.path.expanduser("~/Downloads/CodeOrbit")
                os.makedirs(dl_dir, exist_ok=True)
                dest_path = os.path.join(dl_dir, safe)
                dl.set_destination(f"file://{urllib.parse.quote(dest_path)}")
                return True

            download.connect("decide-destination", on_decide_dest)

    app = CodeOrbitApp()

    def _sig_handler(*_args):
        GLib.idle_add(app.quit)

    signal.signal(signal.SIGINT, _sig_handler)
    signal.signal(signal.SIGTERM, _sig_handler)

    try:
        return app.run(None)
    finally:
        if adb_bridge is not None:
            adb_bridge.stop()
        if server_to_stop is not None:
            try:
                server_to_stop.shutdown()
                server_to_stop.server_close()
            except Exception:
                pass


def main():
    parser = argparse.ArgumentParser(description="CodeOrbit Desktop + Local Sync")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--www", default=DEFAULT_WWW_DIR)
    parser.add_argument("--server-only", action="store_true")
    args = parser.parse_args()

    cfg = load_or_create_config(args.port)
    port = args.port
    cfg["port"] = port

    if is_server_already_running(port):
        if args.server_only:
            print(f"CodeOrbit sync server already running on port {port}.")
            return 0
        # Attach UI window to the existing live server
        return run_desktop_window(port, cfg["token"])

    if not os.path.isdir(args.www):
        print(f"Error: Web bundle directory not found: {args.www}", file=sys.stderr)
        return 1

    store = VaultStore(DB_PATH)
    hub = EventHub()
    adb_bridge = AdbReverseBridge(port)
    adb_bridge.start()

    state = SyncServerState(args.www, cfg, store, hub, adb_bridge)

    class ReuseThreadingHTTPServer(ThreadingHTTPServer):
        allow_reuse_address = True

    server = ReuseThreadingHTTPServer(("0.0.0.0", port), make_handler(state))
    server.daemon_threads = True

    if args.server_only:
        lan = get_lan_ipv4s()
        print(f"CodeOrbit sync server listening on 0.0.0.0:{port}")
        if lan:
            print("LAN URLs:", ", ".join(f"http://{ip}:{port}" for ip in lan))
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            adb_bridge.stop()
            server.server_close()
        return 0

    srv_thread = threading.Thread(target=server.serve_forever, daemon=True)
    srv_thread.start()
    return run_desktop_window(port, state.get_token(), server_to_stop=server, adb_bridge=adb_bridge)


if __name__ == "__main__":
    sys.exit(main())
