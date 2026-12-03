const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const SERVER_PORT = Number(process.env.PROTO_SERVER_PORT || 3210);
if (!Number.isInteger(SERVER_PORT) || SERVER_PORT < 1 || SERVER_PORT > 65535) {
  throw new Error(`无效的 PROTO_SERVER_PORT：${process.env.PROTO_SERVER_PORT}`);
}
const SERVER_ADDRESS = `:${SERVER_PORT}`;
const SERVER_ORIGIN = `http://127.0.0.1:${SERVER_PORT}`;
const HEALTH_URL = `${SERVER_ORIGIN}/api/health`;
const DEV_URL = 'http://127.0.0.1:5173';
const STARTUP_TIMEOUT_MS = 15_000;
const INITIAL_HEALTH_TIMEOUT_MS = 2_000;
const HEALTH_REQUEST_TIMEOUT_MS = 1_000;
const HEALTH_POLL_INTERVAL_MS = 250;
const SHUTDOWN_TIMEOUT_MS = 5_000;

const isDev = process.argv.includes('--dev');
const appUrl = isDev ? DEV_URL : SERVER_ORIGIN;

let mainWindow = null;
let ownedServer = null;
let cleanupPromise = null;
let cleanupFinished = false;
let isQuitting = false;
let serverReady = false;

class DesktopError extends Error {
  constructor(title, message) {
    super(message);
    this.title = title;
  }
}

function serverPaths() {
  const executable = process.platform === 'win32' ? 'proto-server.exe' : 'proto-server';

  if (app.isPackaged) {
    return {
      binary: path.join(process.resourcesPath, 'server', executable),
      data: path.join(app.getPath('userData'), 'project.json'),
      web: path.join(process.resourcesPath, 'web'),
    };
  }

  const repositoryRoot = path.resolve(__dirname, '..', '..');
  return {
    binary: path.join(repositoryRoot, 'proto-server', 'bin', executable),
    data: path.join(repositoryRoot, 'proto-server', 'data', 'project.json'),
    web: path.join(repositoryRoot, 'proto-app', 'dist'),
  };
}

function portOccupiedError() {
  return new DesktopError(
    'Proto 端口被占用',
    `端口 ${SERVER_PORT} 已被其他程序占用，且该程序不是可用的 proto-server。\n` +
      '请关闭占用该端口的程序后重新启动 Proto。',
  );
}

async function checkHealth(timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(HEALTH_URL, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      return 'occupied';
    }

    let health;
    try {
      health = await response.json();
    } catch {
      return 'occupied';
    }

    return health && health.ok === true && health.service === 'proto-server'
      ? 'healthy'
      : 'occupied';
  } finally {
    clearTimeout(timeout);
  }
}

function isPortListening() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port: SERVER_PORT });
    let settled = false;

    const finish = (listening) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(listening);
    };

    socket.setTimeout(HEALTH_REQUEST_TIMEOUT_MS);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(true));
    socket.once('error', () => finish(false));
  });
}

async function inspectExistingServer() {
  try {
    return await checkHealth(INITIAL_HEALTH_TIMEOUT_MS);
  } catch {
    return (await isPortListening()) ? 'occupied' : 'unavailable';
  }
}

function missingBinaryError(binary) {
  return new DesktopError(
    'Proto 服务程序缺失',
    `未找到 proto-server 可执行文件：\n${binary}\n\n` +
      (app.isPackaged
        ? '请重新安装 Proto，以恢复缺失的服务程序。'
        : '请先将 Go 服务构建到 proto-server/bin，再启动桌面应用。'),
  );
}

async function waitForServer(state) {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;

  while (Date.now() < deadline) {
    if (state.error) {
      throw new DesktopError(
        'Proto 服务启动失败',
        `无法启动 proto-server：\n${state.error.message}`,
      );
    }

    if (state.exited) {
      if (await isPortListening()) {
        throw portOccupiedError();
      }

      const exitReason = state.signal
        ? `信号 ${state.signal}`
        : `退出码 ${state.code === null ? '未知' : state.code}`;
      throw new DesktopError(
        'Proto 服务启动失败',
        `proto-server 在通过健康检查前退出（${exitReason}）。\n` +
          '请确认服务参数、数据目录和 Web 目录可用后重试。',
      );
    }

    const remaining = deadline - Date.now();
    try {
      const status = await checkHealth(Math.max(1, Math.min(HEALTH_REQUEST_TIMEOUT_MS, remaining)));
      if (status === 'healthy') return;
      if (status === 'occupied') throw portOccupiedError();
    } catch (error) {
      if (error instanceof DesktopError) throw error;
    }

    const delay = Math.min(HEALTH_POLL_INTERVAL_MS, deadline - Date.now());
    if (delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw new DesktopError(
    'Proto 服务启动超时',
    `proto-server 在 ${STARTUP_TIMEOUT_MS / 1000} 秒内未通过健康检查：\n${HEALTH_URL}\n\n` +
      '请确认 Go 服务能够正常启动后重试。',
  );
}

async function ensureServer() {
  const existingStatus = await inspectExistingServer();
  if (existingStatus === 'healthy') return;
  if (existingStatus === 'occupied') throw portOccupiedError();

  const paths = serverPaths();
  if (!fs.existsSync(paths.binary) || !fs.statSync(paths.binary).isFile()) {
    throw missingBinaryError(paths.binary);
  }

  try {
    await fs.promises.mkdir(path.dirname(paths.data), { recursive: true });
  } catch (error) {
    throw new DesktopError(
      'Proto 数据目录不可用',
      `无法创建服务数据目录：\n${path.dirname(paths.data)}\n${error.message}`,
    );
  }

  const child = spawn(
    paths.binary,
    ['-addr', SERVER_ADDRESS, '-data', paths.data, '-web', paths.web],
    {
      windowsHide: true,
      stdio: 'ignore',
    },
  );
  const state = { child, error: null, exited: false, code: null, signal: null };
  ownedServer = child;

  child.once('error', (error) => {
    state.error = error;
    if (ownedServer === child) ownedServer = null;
  });
  child.once('exit', (code, signal) => {
    state.exited = true;
    state.code = code;
    state.signal = signal;
    if (ownedServer === child) ownedServer = null;
  });

  await waitForServer(state);
}

function windowFromEvent(event) {
  return BrowserWindow.fromWebContents(event.sender);
}

ipcMain.handle('proto:window-minimize', (event) => {
  windowFromEvent(event)?.minimize();
});

ipcMain.handle('proto:window-toggle-maximize', (event) => {
  const window = windowFromEvent(event);
  if (!window) return false;
  if (window.isMaximized()) window.unmaximize();
  else window.maximize();
  return window.isMaximized();
});

ipcMain.handle('proto:window-is-maximized', (event) => {
  return windowFromEvent(event)?.isMaximized() ?? false;
});

ipcMain.handle('proto:window-close', (event) => {
  windowFromEvent(event)?.close();
});

const clearProjectFiles = require('./project-files.cjs').registerProjectFiles(ipcMain, dialog, () => mainWindow, appUrl);

function createMainWindow() {
  const windowIcon = app.isPackaged
    ? path.join(process.resourcesPath, 'web', 'icon.png')
    : path.join(__dirname, '..', 'build', 'icon.png');

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: '#f5f6f8',
    title: 'Proto',
    icon: windowIcon,
    frame: false,
    resizable: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });
  const sendMaximizeState = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('proto:window-maximize-changed', mainWindow.isMaximized());
    }
  };
  mainWindow.on('maximize', sendMaximizeState);
  mainWindow.on('unmaximize', sendMaximizeState);
  mainWindow.webContents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(mainWindow, { type:'question', buttons:['继续编辑','放弃更改'], defaultId:0, cancelId:0, message:'放弃未保存的更改并关闭项目？' });
    if (choice === 1) event.preventDefault();
    else isQuitting = false;
  });
  mainWindow.on('closed', () => {
    clearProjectFiles();
    mainWindow = null;
  });

  return mainWindow;
}

async function openMainWindow() {
  const window = createMainWindow();
  try {
    await window.loadURL(appUrl);
  } catch (error) {
    throw new DesktopError(
      'Proto 界面加载失败',
      `无法加载 ${appUrl}。\n${error.message}`,
    );
  }
}

function showFatalError(error) {
  if (isQuitting) return;

  const title = error instanceof DesktopError ? error.title : 'Proto 启动失败';
  const message = error && error.message ? error.message : String(error);
  dialog.showErrorBox(title, message);
  app.exitCode = 1;
  app.quit();
}

function terminateWindowsProcessTree(child) {
  return new Promise((resolve) => {
    let settled = false;
    let timeout;

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve();
    };

    const killer = spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
      windowsHide: true,
      stdio: 'ignore',
    });
    killer.once('error', finish);
    killer.once('close', finish);
    timeout = setTimeout(finish, SHUTDOWN_TIMEOUT_MS);
  });
}

async function stopOwnedServer() {
  const child = ownedServer;
  ownedServer = null;

  if (!child || !child.pid || child.exitCode !== null || child.signalCode !== null) return;

  if (process.platform === 'win32') {
    await terminateWindowsProcessTree(child);
    return;
  }

  try {
    child.kill('SIGTERM');
  } catch {
    // The process may have exited between the state check and kill.
  }
}

app.whenReady().then(async () => {
  try {
    await ensureServer();
    serverReady = true;
    await openMainWindow();
  } catch (error) {
    showFatalError(error);
  }
});

app.on('activate', () => {
  if (!isQuitting && serverReady && BrowserWindow.getAllWindows().length === 0) {
    openMainWindow().catch(showFatalError);
  }
});

app.on('window-all-closed', () => {
  if (isQuitting || process.platform !== 'darwin') app.quit();
});

app.on('before-quit', (event) => {
  isQuitting = true;

  if (mainWindow && !mainWindow.isDestroyed()) {
    event.preventDefault();
    mainWindow.close();
    return;
  }
  if (cleanupFinished) return;
  if (cleanupPromise) {
    event.preventDefault();
    return;
  }
  if (!ownedServer) {
    cleanupFinished = true;
    return;
  }

  event.preventDefault();
  cleanupPromise = stopOwnedServer()
    .catch(() => {})
    .finally(() => {
      cleanupFinished = true;
      app.quit();
    });
});
