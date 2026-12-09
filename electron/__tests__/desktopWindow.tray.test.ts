import { beforeEach, describe, expect, it, vi } from 'vitest';

// vi.mock factories are hoisted above every top-level statement, so the
// fake classes and the state they record into have to live inside
// vi.hoisted() as well - otherwise the factory runs before they exist.
const h = vi.hoisted(() => {
  // A fake BrowserWindow that records the calls the close-to-tray logic
  // depends on. Every method the manager touches is stubbed so the test
  // exercises the real event wiring, not a re-implementation of it.
  class FakeBrowserWindow {
    static instances: FakeBrowserWindow[] = [];

    listeners: Record<string, ((event?: unknown) => void)[]> = {};
    shown = 0;
    hidden = 0;
    focused = 0;
    restored = 0;
    minimized = false;
    visible = true;
    destroyed = false;
    title = '';
    loadedFiles: string[] = [];

    webContents = {
      setWindowOpenHandler: vi.fn(),
      focus: vi.fn(),
      isDestroyed: () => this.destroyed,
      send: vi.fn(),
      on: vi.fn(),
    };

    contentView = { on: vi.fn(), bounds: { x: 0, y: 0, width: 0, height: 0 } };

    constructor(public options: Record<string, unknown>) {
      FakeBrowserWindow.instances.push(this);
    }

    on(event: string, handler: (event?: unknown) => void) {
      (this.listeners[event] ||= []).push(handler);
      return this;
    }

    once(event: string, handler: (event?: unknown) => void) {
      return this.on(event, handler);
    }

    emit(event: string, payload?: unknown) {
      for (const handler of this.listeners[event] ?? []) handler(payload);
    }

    show() { this.shown += 1; this.visible = true; }
    hide() { this.hidden += 1; this.visible = false; }
    focus() { this.focused += 1; }
    restore() { this.restored += 1; this.minimized = false; }
    isMinimized() { return this.minimized; }
    isVisible() { return this.visible; }
    isDestroyed() { return this.destroyed; }
    setTitle(title: string) { this.title = title; }
    getTitle() { return this.title; }
    getBrowserViews() { return []; }
    setBounds() {}
    getBounds() { return { x: 0, y: 0, width: 1440, height: 960 }; }
    async loadFile(file: string) { this.loadedFiles.push(file); }
    async loadURL() {}
    destroy() { this.destroyed = true; }
    showInactive() {}
  }

  return {
    FakeBrowserWindow,
    trayListeners: {} as Record<string, ((event?: unknown) => void)[]>,
    trayMenuTemplates: [] as any[],
  };
});

vi.mock('electron', () => ({
  BrowserWindow: h.FakeBrowserWindow,
  BrowserView: class {},
  Tray: class {
    on(event: string, handler: (event?: unknown) => void) {
      (h.trayListeners[event] ||= []).push(handler);
    }
    setToolTip() {}
    setContextMenu(menu: unknown) { h.trayMenuTemplates.push(menu); }
    destroy() {}
  },
  Menu: {
    buildFromTemplate: (template: unknown) => ({ template }),
    setApplicationMenu: vi.fn(),
  },
  clipboard: { writeText: vi.fn() },
  nativeImage: {
    createFromPath: () => ({ resize: () => ({}) }),
  },
  nativeTheme: { shouldUseDarkColors: true },
  session: {
    defaultSession: {
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
    },
  },
  webContents: { getAllWebContents: () => [] },
  dialog: { showMessageBox: vi.fn() },
}));

import { DesktopWindowManager } from '../desktopWindow.js';

const { FakeBrowserWindow } = h;

function createManager(overrides: { isAppQuitting?: () => boolean } = {}) {
  const state = {
    localServerRunning: true,
    desktopSettings: {
      keepLocalServerRunning: false,
      exposeLocalServerOnNetwork: false,
    },
  };

  return new DesktopWindowManager({
    appName: 'CC桌面端',
    getWindowIconPath: () => 'icon.png',
    getLauncherPath: () => 'launcher.html',
    getPreloadPath: () => 'preload.js',
    openExternalUrl: vi.fn(),
    getDesktopState: () => ({}),
    getDisplayTargetName: () => 'local',
    getRemoteEnvironmentMenuItems: () => [],
    getCloudState: () => ({ environments: [] }),
    getLocalState: () => state,
    tabs: { upsertTarget: vi.fn() },
    actions: {
      copyDiagnostics: vi.fn(),
      copyText: vi.fn(),
      clearCloudAccount: vi.fn(),
      connectCloudAccount: vi.fn(),
      getActiveTarget: () => null,
      getEnvironmentUrl: () => '',
      openEnvironmentInBrowser: vi.fn(),
      openEnvironmentInDesktop: vi.fn(),
      openEnvironmentInIde: vi.fn(),
      openEnvironmentInSsh: vi.fn(),
      openLocalInDesktop: vi.fn(),
      openLocalWebUi: vi.fn(),
      openCloudDashboard: vi.fn(),
      refreshCloudEnvironments: vi.fn(),
      setActiveTarget: vi.fn(),
      showEnvironmentPicker: vi.fn(),
      showError: vi.fn(),
      startEnvironment: vi.fn(),
      stopEnvironment: vi.fn(),
      updateDesktopSetting: vi.fn(),
      copyLocalWebUrl: vi.fn(),
      openNotificationTarget: vi.fn(),
      isAppQuitting: overrides.isAppQuitting ?? (() => false),
    },
  } as never);
}

describe('close-to-tray', () => {
  beforeEach(() => {
    h.FakeBrowserWindow.instances = [];
    for (const key of Object.keys(h.trayListeners)) delete h.trayListeners[key];
    h.trayMenuTemplates.length = 0;
  });

  it('点 X 只隐藏到托盘，不退出应用', async () => {
    const manager = createManager();
    await manager.createWindow();

    const win = FakeBrowserWindow.instances[0];
    let prevented = false;
    win.emit('close', { preventDefault: () => { prevented = true; } });

    expect(prevented).toBe(true);
    expect(win.hidden).toBe(1);
    expect(win.destroyed).toBe(false);
  });

  it('应用真退出时（isAppQuitting）窗口照常关闭，不拦截', async () => {
    const manager = createManager({ isAppQuitting: () => true });
    await manager.createWindow();

    const win = FakeBrowserWindow.instances[0];
    let prevented = false;
    win.emit('close', { preventDefault: () => { prevented = true; } });

    expect(prevented).toBe(false);
    expect(win.hidden).toBe(0);
  });

  it('托盘点击能把最小化的窗口还原出来', async () => {
    const manager = createManager();
    await manager.createWindow();
    manager.createTray();

    const win = FakeBrowserWindow.instances[0];
    win.minimized = true;

    for (const handler of h.trayListeners.click ?? []) handler();

    expect(win.restored).toBe(1);
    expect(win.focused).toBeGreaterThan(0);
  });

  it('showMainWindow 能把隐藏的窗口重新显示', async () => {
    const manager = createManager();
    await manager.createWindow();

    const win = FakeBrowserWindow.instances[0];
    win.hide();

    expect(manager.showMainWindow()).toBe(true);
    expect(win.shown).toBeGreaterThan(0);
    expect(win.visible).toBe(true);
  });

  it('托盘菜单是中文的，且有「显示主窗口」和「退出」', () => {
    const manager = createManager();
    manager.createTray();

    const template = h.trayMenuTemplates[0]?.template ?? [];
    const labels = template.map((item: any) => item.label).filter(Boolean);

    expect(labels).toContain('显示主窗口');
    expect(labels).toContain('退出CC桌面端');
    // 旧英文菜单不能再出现
    expect(labels.some((label: string) => label === 'Local' || label === 'Quit CC桌面端')).toBe(false);
  });
});
