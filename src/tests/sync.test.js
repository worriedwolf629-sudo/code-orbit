import { describe, it, expect, beforeEach } from 'vitest';
import {
  normalizeServerUrl,
  parsePairInput,
  saveLocalSyncConfig,
  getCandidateUrls,
  clearLocalSyncConfig
} from '../utils/localSyncClient';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear()
};

describe('localSyncClient helpers', () => {
  beforeEach(() => {
    store.clear();
  });

  it('normalizes server URLs cleanly', () => {
    expect(normalizeServerUrl('10.248.56.135:43821/')).toBe('http://10.248.56.135:43821');
    expect(normalizeServerUrl('http://127.0.0.1:43821///')).toBe('http://127.0.0.1:43821');
    expect(normalizeServerUrl('')).toBe('');
  });

  it('parses codeorbit://pair links', () => {
    const uri =
      'codeorbit://pair?url=http%3A%2F%2F10.248.56.135%3A43821&usb=http%3A%2F%2F127.0.0.1%3A43821&token=abc123def456';
    const parsed = parsePairInput(uri);
    expect(parsed).toEqual({
      serverUrl: 'http://10.248.56.135:43821',
      usbUrl: 'http://127.0.0.1:43821',
      token: 'abc123def456'
    });
    expect(parsePairInput('not-a-pair-link')).toBeNull();
  });

  it('orders LAN and USB fallback candidates without duplicates', () => {
    const cfg = saveLocalSyncConfig({
      serverUrl: 'http://10.248.56.135:43821',
      usbUrl: 'http://127.0.0.1:43821',
      token: 'tok-1234567890123456'
    });
    expect(getCandidateUrls(cfg)).toEqual([
      'http://10.248.56.135:43821',
      'http://127.0.0.1:43821'
    ]);
    clearLocalSyncConfig();
  });
});
