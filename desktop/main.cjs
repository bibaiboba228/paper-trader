const { app, BrowserWindow, dialog, Menu, protocol, session } = require('electron');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');

const scheme = 'papertrade';
const home = 'papertrade://app/';
const publicDirectory = join(__dirname, '..', 'public');
const contentSecurityPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/chart.js', ['chart.js', 'text/javascript; charset=utf-8']],
  ['/engine.js', ['engine.js', 'text/javascript; charset=utf-8']],
  ['/market-data.js', ['market-data.js', 'text/javascript; charset=utf-8']],
]);

protocol.registerSchemesAsPrivileged([
  { scheme, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

async function serveAsset(request) {
  const { host, username, password, pathname } = new URL(request.url);
  const asset = assets.get(pathname);
  if (request.method !== 'GET' || host !== 'app' || username || password || !asset) {
    return new Response(null, { status: 404 });
  }

  const [filename, mimeType] = asset;
  const body = await readFile(join(publicDirectory, filename));
  return new Response(body, {
    headers: {
      'Content-Type': mimeType,
      'Content-Security-Policy': contentSecurityPolicy,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function openWindow() {
  const window = new BrowserWindow({
    title: 'PaperTrade',
    icon: join(__dirname, 'papertrade.ico'),
    width: 1240,
    height: 860,
    minWidth: 680,
    minHeight: 540,
    backgroundColor: '#f7f8fc',
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  window.on('page-title-updated', (event) => event.preventDefault());
  window.once('ready-to-show', () => window.show());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-frame-navigate', (event) => {
    if (!event.isMainFrame || event.url !== home) event.preventDefault();
  });
  window.webContents.on('will-redirect', (event) => event.preventDefault());
  await window.loadURL(home);
}

app.setName('PaperTrade');
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on('window-all-closed', () => app.quit());

  app.whenReady().then(async () => {
    protocol.handle(scheme, serveAsset);
    session.defaultSession.setPermissionCheckHandler(() => false);
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    Menu.setApplicationMenu(null);
    await openWindow();
  }).catch((error) => {
    console.error(error);
    dialog.showErrorBox('PaperTrade', 'Не удалось открыть приложение.');
    app.quit();
  });
}
