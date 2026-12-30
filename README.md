# CodeOrbit — Local-First Code & Academic Notes Vault

A personal, mobile-first code and academic notes vault for college revision. Runs **100% offline-first** on Android and GNOME Linux with **IndexedDB** local storage and direct **phone ↔ laptop sync** over USB (`adb reverse`), Wi-Fi, or hotspot backed by a local SQLite (WAL) server — **no cloud database or external accounts required**.

## Features

- **Code Library (`List`)**: Serial-ordered programs grouped by subject and collapsible chapters, unified search (`All` or active subject), filters bottom sheet, reorder mode, and long-press/right-click context menu.
- **Academic Notes Vault (`Notes`)**: `Subject → Chapter → Note` hierarchy with Tiptap v3 rich block editing, ChatGPT-style Read Mode, smart HTML/Markdown/LaTeX/image paste (DOMPurify-sanitized), offline KaTeX math, lazy Mermaid diagrams, Shiki code blocks, tables, callouts, toggles, slash commands (`/`), and IndexedDB Blob image attachments.
- **Active Recall (`Recall`)**: Dashboard metrics plus Random, Exam List, Weak Programs, and Chapter revision modes with `Forgot / Partial / Remembered` tracking.
- **Settings**: Local Wi-Fi/USB pairing & sync, Reading Preferences (`Aa`), Subject Manager, JSON Backup/Restore (including notes and images), Markdown export, printable sheets, and Trash recovery.
- **Code Viewer**: Shiki offline highlighting with 6 themes, CodeMirror 6 editing, sticky line numbers, Focus mode, and one-tap **Ask ChatGPT** links (Brave browser on laptop, ChatGPT app on Android).
- **Zero Cloud Lock-In**: All snippets, notes, and images remain strictly on your devices. Only source code is hosted on GitHub.

## Where Data Is Stored

- **Android phone** (`com.codeorbit.app`): Private app storage (IndexedDB inside WebView).
- **Linux laptop**: `~/.local/share/codeorbit/vault.db` (SQLite WAL) and `~/.local/share/codeorbit/attachments/` (note images).

## Local Development

```bash
npm install
npm run dev
npm test
npm run build
```

## Tech Stack

- **Frontend**: React 19 + Vite + `vite-plugin-pwa`
- **Local Storage**: IndexedDB (`idb`) + SQLite WAL desktop sync server (`desktop/codeorbit_desktop.py`)
- **Rich Notes**: Tiptap v3 + ProseMirror + DOMPurify + Marked + KaTeX + Mermaid
- **Code Highlighting & Editing**: Shiki + CodeMirror 6
- **Search & Validation**: Fuse.js + Zod
