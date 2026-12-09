import { useState, useEffect } from 'react';

import { APP_VERSION } from '@/shared/constants';
import type { InstallMode } from '@/shared/types';

/**
 * Reports the version of the running server against the version baked into
 * the UI bundle.
 *
 * This app is a private build with a frozen version: there is no upstream to
 * update from, so nothing is fetched from GitHub or npm. The only thing
 * worth knowing is whether the server process is running the same version
 * the UI was built against - if not, DB-backed actions can fail until the
 * server restarts.
 *
 * `updateAvailable` is kept as an always-false field so callers that render
 * an update badge stay simple.
 */
export const useVersionCheck = () => {
  const [runningVersion, setRunningVersion] = useState<string | null>(null);
  const [installMode, setInstallMode] = useState<InstallMode>('git');
  const [restartRequired, setRestartRequired] = useState(false);

  useEffect(() => {
    const fetchHealth = async () => {
      try {
        const response = await fetch('/health');
        const data = await response.json();
        if (data.installMode === 'npm' || data.installMode === 'git') {
          setInstallMode(data.installMode);
        }
        // `data.version` is the version the server process is actually running.
        // This module's `version` is baked into the frontend bundle at build
        // time, so it reflects the installed (on-disk) package. If they differ,
        // the package was updated but the server process was not restarted, and
        // DB-backed actions may silently fail until it is.
        if (typeof data.version === 'string' && data.version.length > 0) {
          setRunningVersion(data.version);
          setRestartRequired(Boolean(APP_VERSION) && data.version !== APP_VERSION);
        }
      } catch {
        // Default to git / no restart hint on error
      }
    };
    fetchHealth();
  }, []);

  // The bundle's `__APP_VERSION__` is unreliable outside a production build:
  // vite's define plugin skips the client consumer in dev, so it stays '' at
  // runtime. The server's own version is the authoritative one, so prefer it
  // and only fall back to the bundle value when the server cannot be reached.
  const currentVersion = runningVersion || APP_VERSION || '';

  return {
    updateAvailable: false,
    latestVersion: null as string | null,
    currentVersion,
    releaseInfo: null,
    installMode,
    runningVersion,
    restartRequired,
  };
};
