import React, { useState, useEffect, useMemo } from 'react';
import qrcode from 'qrcode-generator';
import {
  X,
  Copy,
  Check,
  Smartphone,
  Laptop,
  Usb,
  Wifi,
  RefreshCw,
  Eye,
  EyeOff,
  Unlink,
  RotateCcw,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import { copyToClipboard } from '../utils/clipboard';
import {
  isDesktopApp,
  isAndroidNativeSync,
  getLocalSyncConfig,
  clearLocalSyncConfig,
  fetchLocalSyncInfo,
  regenerateLocalToken,
  testPairing,
  parsePairInput,
  getLastWorkingUrl
} from '../utils/localSyncClient';
import { getLastSyncError } from '../utils/syncEngine';

function OfflineQrSvg({ value, size = 180 }) {
  const modules = useMemo(() => {
    if (!value) return null;
    try {
      const qr = qrcode(0, 'M');
      qr.addData(value);
      qr.make();
      const count = qr.getModuleCount();
      const cells = [];
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) cells.push([r, c]);
        }
      }
      return { count, cells };
    } catch {
      return null;
    }
  }, [value]);

  if (!modules) return null;
  const pad = 3;
  const vb = modules.count + pad * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${vb} ${vb}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="CodeOrbit pairing QR code"
      style={{ display: 'block', borderRadius: '10px', background: '#F5F3ED' }}
    >
      <rect x="0" y="0" width={vb} height={vb} fill="#F5F3ED" />
      {modules.cells.map(([r, c]) => (
        <rect
          key={`${r}-${c}`}
          x={c + pad}
          y={r + pad}
          width="1"
          height="1"
          fill="#0D0E12"
        />
      ))}
    </svg>
  );
}

export default function PhoneConnectModal({
  onClose,
  onShowToast,
  syncStatus = 'offline',
  onManualSync,
  onSyncStateChanged
}) {
  const desktop = isDesktopApp();
  const android = isAndroidNativeSync();
  const existingCfg = getLocalSyncConfig();

  const [info, setInfo] = useState(null);
  const [loadingInfo, setLoadingInfo] = useState(desktop);
  const [showToken, setShowToken] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Pairing form (phone / unpaired browser)
  const [pairLink, setPairLink] = useState('');
  const [serverUrl, setServerUrl] = useState(existingCfg?.serverUrl || '');
  const [usbUrl, setUsbUrl] = useState(existingCfg?.usbUrl || 'http://127.0.0.1:43821');
  const [tokenInput, setTokenInput] = useState(existingCfg?.token || '');
  const [isPaired, setIsPaired] = useState(Boolean(existingCfg && !desktop));

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const loadDesktopInfo = async () => {
    setLoadingInfo(true);
    setErrorMsg('');
    try {
      const data = await fetchLocalSyncInfo();
      setInfo(data);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not reach local sync server');
    } finally {
      setLoadingInfo(false);
    }
  };

  useEffect(() => {
    if (desktop) {
      loadDesktopInfo();
    }
  }, [desktop]);

  const copyField = async (key, text, toastLabel) => {
    if (!text) return;
    const res = await copyToClipboard(text);
    if (res.success) {
      setCopiedKey(key);
      onShowToast?.(toastLabel);
      setTimeout(() => setCopiedKey(''), 1600);
    } else {
      onShowToast?.('Copy failed');
    }
  };

  const lanUrl = info?.lanUrls?.[0] || '';
  const activeUsbUrl = info?.usbUrl || 'http://127.0.0.1:43821';
  const activeToken = info?.token || existingCfg?.token || '';
  const pairUri = useMemo(() => {
    if (!activeToken) return '';
    const params = new URLSearchParams();
    if (lanUrl) params.set('url', lanUrl);
    params.set('usb', activeUsbUrl);
    params.set('token', activeToken);
    return `codeorbit://pair?${params.toString()}`;
  }, [lanUrl, activeUsbUrl, activeToken]);

  const handlePairLinkChange = (val) => {
    setPairLink(val);
    setErrorMsg('');
    const parsed = parsePairInput(val);
    if (parsed) {
      if (parsed.serverUrl) setServerUrl(parsed.serverUrl);
      if (parsed.usbUrl) setUsbUrl(parsed.usbUrl);
      if (parsed.token) setTokenInput(parsed.token);
      onShowToast?.('Pair link filled in');
    }
  };

  const handleConnect = async (e) => {
    e?.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      const target = serverUrl.trim() || usbUrl.trim() || 'http://127.0.0.1:43821';
      await testPairing({
        serverUrl: target,
        usbUrl: usbUrl.trim() || 'http://127.0.0.1:43821',
        token: tokenInput.trim()
      });
      setIsPaired(true);
      await onSyncStateChanged?.();
      onShowToast?.('Paired & synced with laptop');
    } catch (err) {
      setErrorMsg(err?.message || 'Could not connect to laptop');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    clearLocalSyncConfig();
    setIsPaired(false);
    setTokenInput('');
    await onSyncStateChanged?.();
    onShowToast?.('Unpaired from laptop');
  };

  const handleRotateToken = async () => {
    if (!window.confirm('Rotate pairing token? Paired phones will need to re-pair once.')) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const nextToken = await regenerateLocalToken();
      setInfo((prev) => (prev ? { ...prev, token: nextToken } : prev));
      onShowToast?.('Pairing token rotated');
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to rotate token');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      await onManualSync?.();
      if (desktop) await loadDesktopInfo();
    } finally {
      setBusy(false);
    }
  };

  const rowBoxStyle = {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    background: 'var(--bg-base)',
    border: '1px solid var(--border)',
    borderRadius: '10px',
    padding: '8px 10px',
    gap: '8px'
  };

  const labelStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '11.5px',
    fontWeight: 600,
    color: 'var(--text-dim)',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    marginBottom: '5px'
  };

  const inputStyle = {
    width: '100%',
    minHeight: '42px',
    background: 'var(--bg-base)',
    border: '1px solid var(--border)',
    borderRadius: '10px',
    padding: '8px 12px',
    color: 'var(--text-primary)',
    fontSize: '13px',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
  };

  const smallCopyBtn = (key, value, label) => (
    <button
      type="button"
      onClick={() => copyField(key, value, label)}
      style={{
        background: copiedKey === key ? 'var(--accent)' : 'var(--bg-raised)',
        color: copiedKey === key ? 'var(--accent-text)' : 'var(--text-primary)',
        border: '1px solid var(--border)',
        borderRadius: '7px',
        padding: '5px 9px',
        fontSize: '11.5px',
        fontWeight: 600,
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        flexShrink: 0
      }}
    >
      {copiedKey === key ? <Check size={12} /> : <Copy size={12} />}
      <span>{copiedKey === key ? 'Copied' : 'Copy'}</span>
    </button>
  );

  const statusColor =
    syncStatus === 'synced'
      ? '#D9FF80'
      : syncStatus === 'syncing'
      ? '#f59e0b'
      : syncStatus === 'error'
      ? '#E06C75'
      : '#9A9A9F';

  const statusText =
    syncStatus === 'synced'
      ? 'Synced'
      : syncStatus === 'syncing'
      ? 'Syncing...'
      : syncStatus === 'error'
      ? getLastSyncError() || 'Sync error'
      : 'Offline (local cache active)';

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.72)',
        zIndex: 140,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
    >
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '460px',
          maxHeight: '90dvh',
          backgroundColor: 'var(--bg-surface)',
          borderRadius: '16px',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden'
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--bg-base)',
            flexShrink: 0
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {desktop ? <Laptop size={17} color="var(--accent)" /> : <Smartphone size={17} color="var(--accent)" />}
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>
              {desktop ? 'Sync with Phone' : 'Sync with Laptop'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              background: 'transparent',
              color: '#9A9A9F',
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable body */}
        <div
          style={{
            padding: '18px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px'
          }}
        >
          {/* Live Status Pill */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              padding: '10px 12px',
              borderRadius: '10px',
              background: 'var(--bg-base)',
              border: '1px solid var(--border)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: statusColor,
                  flexShrink: 0
                }}
              />
              <span
                style={{
                  fontSize: '12.5px',
                  color: 'var(--text-primary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                {statusText}
              </span>
            </div>
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={busy}
              style={{
                height: '30px',
                padding: '0 10px',
                borderRadius: '7px',
                background: 'var(--bg-raised)',
                border: '1px solid var(--border)',
                color: 'var(--text-primary)',
                fontSize: '12px',
                fontWeight: 500,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                flexShrink: 0
              }}
            >
              <RefreshCw size={12} />
              <span>Sync</span>
            </button>
          </div>

          {errorMsg && (
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '10px 12px',
                borderRadius: '10px',
                background: 'rgba(224, 108, 117, 0.1)',
                border: '1px solid rgba(224, 108, 117, 0.3)',
                color: '#E06C75',
                fontSize: '12.5px',
                lineHeight: 1.45
              }}
            >
              <AlertCircle size={15} style={{ flexShrink: 0, marginTop: '1px' }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {desktop ? (
            /* Laptop Desktop Host View */
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  fontSize: '12px',
                  color: '#9A9A9F'
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Usb size={14} color={info?.adbDevices?.length ? '#D9FF80' : '#797D86'} />
                  {info?.adbDevices?.length
                    ? `USB tunnel active (${info.adbDevices.length} phone)`
                    : 'Plug in USB for auto-tunnel'}
                </span>
                <span>{info ? `${info.clientsCount || 0} live stream` : loadingInfo ? 'Loading...' : ''}</span>
              </div>

              {pairUri && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                  <div
                    style={{
                      padding: '10px',
                      borderRadius: '14px',
                      background: '#F5F3ED',
                      border: '1px solid #292B30'
                    }}
                  >
                    <OfflineQrSvg value={pairUri} size={172} />
                  </div>
                  <span style={{ fontSize: '11.5px', color: '#9A9A9F', textAlign: 'center' }}>
                    Offline QR — works without internet. Or copy the Pair Link below.
                  </span>
                </div>
              )}

              <div>
                <div style={labelStyle}>
                  <Wifi size={12} /> Wi-Fi / Hotspot URL
                </div>
                <div style={rowBoxStyle}>
                  <span
                    style={{
                      flex: 1,
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {lanUrl || 'No Wi-Fi LAN IP detected'}
                  </span>
                  {lanUrl && smallCopyBtn('lan', lanUrl, 'Wi-Fi URL copied')}
                </div>
              </div>

              <div>
                <div style={labelStyle}>
                  <Usb size={12} /> USB URL (adb reverse)
                </div>
                <div style={rowBoxStyle}>
                  <span
                    style={{
                      flex: 1,
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                      fontSize: '12px',
                      color: 'var(--text-primary)'
                    }}
                  >
                    {activeUsbUrl}
                  </span>
                  {smallCopyBtn('usb', activeUsbUrl, 'USB URL copied')}
                </div>
              </div>

              <div>
                <div style={labelStyle}>Pairing Token</div>
                <div style={rowBoxStyle}>
                  <span
                    style={{
                      flex: 1,
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {activeToken
                      ? showToken
                        ? activeToken
                        : '••••••••••••••••••••'
                      : 'Loading...'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    aria-label={showToken ? 'Hide token' : 'Show token'}
                    style={{
                      background: 'transparent',
                      color: '#9A9A9F',
                      padding: '4px',
                      display: 'inline-flex',
                      alignItems: 'center'
                    }}
                  >
                    {showToken ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  {activeToken && smallCopyBtn('token', activeToken, 'Pairing token copied')}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '2px' }}>
                <button
                  type="button"
                  onClick={() => copyField('pair', pairUri, 'Pair link copied')}
                  disabled={!pairUri}
                  style={{
                    flex: 1,
                    height: '42px',
                    borderRadius: '10px',
                    background: 'var(--accent)',
                    color: 'var(--accent-text)',
                    fontSize: '13px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}
                >
                  {copiedKey === 'pair' ? <Check size={15} /> : <Copy size={15} />}
                  <span>{copiedKey === 'pair' ? 'Pair Link Copied' : 'Copy Pair Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRotateToken}
                  disabled={busy}
                  title="Rotate pairing token"
                  aria-label="Rotate pairing token"
                  style={{
                    height: '42px',
                    padding: '0 12px',
                    borderRadius: '10px',
                    background: 'transparent',
                    border: '1px solid var(--border)',
                    color: 'var(--text-body)',
                    fontSize: '12.5px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px'
                  }}
                >
                  <RotateCcw size={14} />
                  <span>Rotate</span>
                </button>
              </div>
            </>
          ) : (
            /* Phone / Client Pairing View */
            <form onSubmit={handleConnect} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {isPaired && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: 'var(--accent-dim)',
                    border: '1px solid var(--accent)',
                    fontSize: '12.5px',
                    color: 'var(--text-primary)'
                  }}
                >
                  <CheckCircle2 size={15} color="var(--accent)" style={{ flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    Paired · {getLastWorkingUrl() || serverUrl || usbUrl}
                  </span>
                </div>
              )}

              <div>
                <div style={labelStyle}>Paste Pair Link (from Laptop)</div>
                <input
                  type="text"
                  data-raw-paste="true"
                  value={pairLink}
                  onChange={(e) => handlePairLinkChange(e.target.value)}
                  placeholder="codeorbit://pair?url=..."
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ flex: 1, height: '1px', background: 'var(--border)' }} />
                <span style={{ fontSize: '10.5px', color: 'var(--text-dim)', textTransform: 'uppercase' }}>
                  or enter manually
                </span>
                <div style={{ flex: 1, height: '1px', background: 'var(--border)' }} />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                  <span style={{ ...labelStyle, marginBottom: 0 }}>Laptop URL</span>
                  <button
                    type="button"
                    onClick={() => {
                      setServerUrl('http://127.0.0.1:43821');
                      setUsbUrl('http://127.0.0.1:43821');
                    }}
                    style={{
                      background: 'transparent',
                      color: 'var(--accent)',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <Usb size={12} /> Use USB (127.0.0.1)
                  </button>
                </div>
                <input
                  type="text"
                  data-raw-paste="true"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="http://10.248.56.135:43821"
                  style={inputStyle}
                />
              </div>

              <div>
                <div style={labelStyle}>Pairing Token</div>
                <input
                  type="text"
                  data-raw-paste="true"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Paste token from laptop app"
                  autoCapitalize="none"
                  autoCorrect="off"
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                <button
                  type="submit"
                  disabled={busy || !tokenInput.trim()}
                  style={{
                    flex: 1,
                    height: '44px',
                    borderRadius: '10px',
                    background: 'var(--accent)',
                    color: 'var(--accent-text)',
                    fontSize: '13.5px',
                    fontWeight: 600
                  }}
                >
                  {busy ? 'Connecting...' : isPaired ? 'Reconnect & Sync' : 'Connect & Sync'}
                </button>
                {isPaired && (
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    aria-label="Unpair"
                    title="Unpair"
                    style={{
                      height: '44px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      background: 'transparent',
                      border: '1px solid var(--border)',
                      color: 'var(--danger)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      fontSize: '12.5px'
                    }}
                  >
                    <Unlink size={14} />
                  </button>
                )}
              </div>

              {!android && (
                <p style={{ margin: 0, fontSize: '11.5px', color: '#797D86', lineHeight: 1.5 }}>
                  Works over same Wi-Fi/hotspot or USB cable (via adb reverse) with instant offline-first SQLite sync.
                </p>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
