import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

// The bundle version is baked in at build time, so it cannot be changed by
// assigning a global. Mock the module to simulate dev (never substituted)
// and production builds.
const { appVersionRef } = vi.hoisted(() => ({ appVersionRef: { current: '' } }));

vi.mock('@/shared/constants', () => ({
  APP_VERSION: appVersionRef.current,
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

  it('does not report an update when the running version equals the latest release', async () => {
    mockFetch({
      '/health': { installMode: 'git', version: '1.37.12' },
      'releases/latest': { tag_name: 'v1.37.12', name: 'v1.37.12' },
    });

    const useVersionCheck = await loadHook();
    const { result } = renderHook(() => useVersionCheck('siteboon', 'claudecodeui'));

    await waitFor(() => expect(result.current.latestVersion).toBe('1.37.12'));
    await waitFor(() => expect(result.current.currentVersion).toBe('1.37.12'));
    expect(result.current.updateAvailable).toBe(false);
  });

  it('reports an update when the latest release is newer than the running version', async () => {
    mockFetch({
      '/health': { installMode: 'git', version: '1.37.10' },
      'releases/latest': { tag_name: 'v1.37.12', name: 'v1.37.12' },
    });

    const useVersionCheck = await loadHook();
    const { result } = renderHook(() => useVersionCheck('siteboon', 'claudecodeui'));

    await waitFor(() => expect(result.current.updateAvailable).toBe(true));
    expect(result.current.latestVersion).toBe('1.37.12');
    expect(result.current.currentVersion).toBe('1.37.10');
  });

  it('never claims an update when no version can be determined', async () => {
    mockFetch({
      '/health': { installMode: 'git' },
      'releases/latest': { tag_name: 'v1.37.12', name: 'v1.37.12' },
    });

    const useVersionCheck = await loadHook();
    const { result } = renderHook(() => useVersionCheck('siteboon', 'claudecodeui'));

    await waitFor(() => expect(result.current.latestVersion).toBe('1.37.12'));
    expect(result.current.currentVersion).toBe('');
    expect(result.current.updateAvailable).toBe(false);
    expect(result.current.restartRequired).toBe(false);
  });

  it('uses the server version over a stale baked-in bundle version', async () => {
    appVersionRef.current = '1.37.10';
    mockFetch({
      '/health': { installMode: 'git', version: '1.37.12' },
      'releases/latest': { tag_name: 'v1.37.12', name: 'v1.37.12' },
    });

    const useVersionCheck = await loadHook();
    const { result } = renderHook(() => useVersionCheck('siteboon', 'claudecodeui'));

    await waitFor(() => expect(result.current.currentVersion).toBe('1.37.12'));
    expect(result.current.updateAvailable).toBe(false);
  });
});
