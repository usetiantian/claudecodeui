import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

// The bundle version is baked in at build time, so it cannot be changed by
// assigning a global. Mock the module to simulate dev (never substituted)
// and production builds.
const { appVersionRef } = vi.hoisted(() => ({ appVersionRef: { current: '' } }));

// A getter, not a snapshot: the hook reads APP_VERSION when it evaluates
// restartRequired, and each test wants a different baked-in version.
vi.mock('@/shared/constants', () => ({
  get APP_VERSION() {
    return appVersionRef.current;
  },
}));

const mockFetch = (routes: Record<string, unknown>) => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const key = Object.keys(routes).find((r) => url.includes(r));
    if (!key) throw new Error(`unexpected fetch: ${url}`);
    return { json: async () => routes[key] } as Response;
  }));
};

const loadHook = async () => {
  const { useVersionCheck } = await import('../useVersionCheck');
  return useVersionCheck;
};

describe('useVersionCheck', () => {
  beforeEach(() => {
    vi.resetModules();
    appVersionRef.current = '';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('never reports an update - this build has a frozen version', async () => {
    mockFetch({
      '/health': { installMode: 'git', version: '1.0.0' },
    });

    const useVersionCheck = await loadHook();
    const { result } = renderHook(() => useVersionCheck());

    await waitFor(() => expect(result.current.currentVersion).toBe('1.0.0'));
    expect(result.current.updateAvailable).toBe(false);
    expect(result.current.latestVersion).toBeNull();
    expect(result.current.releaseInfo).toBeNull();
  });

  it('never reaches the network - only the local health endpoint is read', async () => {
    mockFetch({
      '/health': { installMode: 'git', version: '1.0.0' },
    });

    const useVersionCheck = await loadHook();
    const { result } = renderHook(() => useVersionCheck());

    await waitFor(() => expect(result.current.currentVersion).toBe('1.0.0'));
    const urls = (globalThis.fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.map(
      (call) => String(call[0]),
    );
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.every((url) => url.includes('/health'))).toBe(true);
  });

  it('never claims an update when no version can be determined', async () => {
    mockFetch({
      '/health': { installMode: 'git' },
    });

    const useVersionCheck = await loadHook();
    const { result } = renderHook(() => useVersionCheck());

    await waitFor(() => expect(result.current.currentVersion).toBe(''));
    expect(result.current.updateAvailable).toBe(false);
    expect(result.current.restartRequired).toBe(false);
  });

  it('uses the server version over a stale baked-in bundle version', async () => {
    appVersionRef.current = '1.0.0';
    mockFetch({
      '/health': { installMode: 'git', version: '1.0.1' },
    });

    const useVersionCheck = await loadHook();
    const { result } = renderHook(() => useVersionCheck());

    await waitFor(() => expect(result.current.currentVersion).toBe('1.0.1'));
    expect(result.current.restartRequired).toBe(true);
    expect(result.current.updateAvailable).toBe(false);
  });
});
