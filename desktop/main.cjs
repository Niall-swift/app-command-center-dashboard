const { app, BrowserWindow, Menu, WebContentsView, ipcMain, session, shell, webContents } = require('electron');
const path = require('path');
const fs = require('fs');

const ISPFY_URL = 'https://avltelecom.ispfycloud.com.br:8443/';
const ISPFY_HOST = 'avltelecom.ispfycloud.com.br';
const PROD_APP_URL = 'https://app-avl-telecom.vercel.app/';
const DEV_APP_URL = 'http://localhost:8080/';

const isDevFlag = process.argv.includes('--dev') || process.env.AVL_DESKTOP_DEV === '1';
const startUrl = process.env.AVL_DESKTOP_URL || (isDevFlag ? DEV_APP_URL : PROD_APP_URL);

let mainWindow = null;
let ispfyView = null;
let ispfyVisible = false;
let lastBounds = { x: 0, y: 0, width: 0, height: 0 };

// Evita múltiplas instâncias duplicadas
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

// Confia no certificado SSL da porta :8443 EXCLUSIVAMENTE para o host oficial do ISPFY da AVL
app.on('certificate-error', (event, _webContents, url, _error, _certificate, callback) => {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === ISPFY_HOST) {
      event.preventDefault();
      callback(true);
      return;
    }
  } catch {
    // URL inválida
  }
  callback(false);
});

function sendIspfyState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!ispfyView) {
    mainWindow.webContents.send('ispfy:state', {
      mounted: false,
      visible: false,
      loading: false,
      url: ISPFY_URL,
      canGoBack: false,
      canGoForward: false,
    });
    return;
  }

  const wc = ispfyView.webContents;
  mainWindow.webContents.send('ispfy:state', {
    mounted: true,
    visible: ispfyVisible,
    loading: wc.isLoading(),
    url: wc.getURL() || ISPFY_URL,
    canGoBack: wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack(),
    canGoForward: wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward(),
  });
}

function ensureIspfyView() {
  if (ispfyView || !mainWindow || mainWindow.isDestroyed()) return ispfyView;

  ispfyView = new WebContentsView({
    webPreferences: {
      partition: 'persist:avl_ispfy',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.contentView.addChildView(ispfyView);
  ispfyView.setVisible(false);

  const wc = ispfyView.webContents;

  // Permite popups internos do ISPFY (boletos, PDFs, impressões) com a mesma sessão logada
  wc.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.hostname === ISPFY_HOST) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 1120,
            height: 760,
            autoHideMenuBar: true,
            title: 'ISPFY — AVL Telecom',
            webPreferences: {
              partition: 'persist:avl_ispfy',
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
            },
          },
        };
      }
    } catch {
      // fallback externo
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  wc.on('did-start-loading', sendIspfyState);
  wc.on('did-stop-loading', sendIspfyState);
  wc.on('did-navigate', sendIspfyState);
  wc.on('did-navigate-in-page', sendIspfyState);
  wc.on('did-fail-load', (_e, code, desc, validatedURL) => {
    if (code === -3) return; // ERR_ABORTED normal em redirecionamentos
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ispfy:error', {
        code,
        description: desc,
        url: validatedURL,
      });
    }
    sendIspfyState();
  });

  wc.loadURL(ISPFY_URL).catch(() => undefined);
  return ispfyView;
}

function sanitizeBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') return lastBounds;
  const zoom =
    mainWindow && !mainWindow.isDestroyed()
      ? mainWindow.webContents.getZoomFactor() || 1
      : 1;
  const [contentW, contentH] =
    mainWindow && !mainWindow.isDestroyed() ? mainWindow.getContentSize() : [1440, 900];

  const rawX = Math.round((Number(bounds.x) || 0) * zoom);
  const rawY = Math.round((Number(bounds.y) || 0) * zoom);
  const rawW = Math.round((Number(bounds.width) || 0) * zoom);
  const rawH = Math.round((Number(bounds.height) || 0) * zoom);

  const x = Math.max(0, Math.min(rawX, contentW));
  const y = Math.max(0, Math.min(rawY, contentH));
  const width = Math.max(0, Math.min(rawW, contentW - x));
  const height = Math.max(0, Math.min(rawH, contentH - y));
  return { x, y, width, height };
}

function notifyRequestBoundsSync() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('ispfy:requestSync');
}

const MIN_ZOOM_FACTOR = 0.5;
const MAX_ZOOM_FACTOR = 1.8;
const ZOOM_STEP = 0.1;

function clampZoomFactor(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 1;
  return Math.min(MAX_ZOOM_FACTOR, Math.max(MIN_ZOOM_FACTOR, Math.round(num * 100) / 100));
}

function getAllIspfyWebContents() {
  return webContents
    .getAllWebContents()
    .filter((wc) => !wc.isDestroyed() && wc.getType() === 'webview');
}

function notifyZoomChanged(wc, factor) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (wc === mainWindow.webContents) {
    mainWindow.webContents.send('window:zoomChanged', factor);
  } else {
    mainWindow.webContents.send('ispfy:zoomChanged', factor);
  }
}

function setWebContentsZoomFactor(wc, factor) {
  if (!wc || wc.isDestroyed()) return 1;
  const next = clampZoomFactor(factor);
  wc.setZoomFactor(next);
  notifyZoomChanged(wc, next);
  return next;
}

function resetAllZooms() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    setWebContentsZoomFactor(mainWindow.webContents, 1);
  }
  getAllIspfyWebContents().forEach((wc) => setWebContentsZoomFactor(wc, 1));
  if (ispfyView && !ispfyView.webContents.isDestroyed()) {
    setWebContentsZoomFactor(ispfyView.webContents, 1);
  }
  notifyRequestBoundsSync();
  return 1;
}

function adjustWebContentsZoom(wc, direction) {
  if (!wc || wc.isDestroyed()) return 1;
  if (direction === 0) {
    return resetAllZooms();
  }
  const current = wc.getZoomFactor() || 1;
  const next = clampZoomFactor(current + direction * ZOOM_STEP);
  wc.setZoomFactor(next);
  notifyZoomChanged(wc, next);
  return next;
}

function attachZoomShortcuts(wc) {
  if (!wc || wc.isDestroyed()) return;

  // Captura Ctrl + Scroll / pinch nativo do Chromium quando disparado no WebContents
  wc.on('zoom-changed', (_event, zoomDirection) => {
    const dir = zoomDirection === 'in' ? 1 : -1;
    adjustWebContentsZoom(wc, dir);
    notifyRequestBoundsSync();
  });

  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !(input.control || input.meta) || input.alt) return;
    const key = String(input.key || '');
    const code = String(input.code || '');

    const isZoomIn =
      key === '+' || key === '=' || code === 'Equal' || code === 'NumpadAdd';
    const isZoomOut =
      key === '-' || key === '_' || code === 'Minus' || code === 'NumpadSubtract';
    const isZoomReset = key === '0' || code === 'Digit0' || code === 'Numpad0';

    if (isZoomIn) {
      event.preventDefault();
      adjustWebContentsZoom(wc, 1);
      notifyRequestBoundsSync();
    } else if (isZoomOut) {
      event.preventDefault();
      adjustWebContentsZoom(wc, -1);
      notifyRequestBoundsSync();
    } else if (isZoomReset) {
      event.preventDefault();
      resetAllZooms();
    }
  });
}

function createMainWindow() {
  const mainSession = session.fromPartition('persist:avl_main');

  // Impede que o PWA Service Worker (sw.js) congele uma versão antiga dentro do app Desktop
  // (o login Firebase, cookies, localStorage e IndexedDB permanecem 100% preservados).
  mainSession.webRequest.onBeforeRequest(
    {
      urls: [
        'https://app-avl-telecom.vercel.app/sw.js*',
        'https://app-avl-telecom.vercel.app/registerSW.js*',
        'https://avl-telecom.web.app/sw.js*',
        'https://avl-telecom.web.app/registerSW.js*',
      ],
    },
    (_details, callback) => {
      callback({ cancel: true });
    }
  );

  const iconCandidates = [
    path.join(__dirname, 'icon.png'),
    path.join(__dirname, '..', 'public', 'pwa-512x512.png'),
    path.join(__dirname, '..', 'public', 'pwa-192x192.png'),
  ];
  const iconPath = iconCandidates.find((p) => fs.existsSync(p));

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'AVL Control — AVL Telecom',
    backgroundColor: '#0b0d12',
    autoHideMenuBar: true,
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      partition: 'persist:avl_main',
    },
  });

  // Segurança obrigatória do Electron para <webview>: permite SOMENTE o ISPFY oficial da AVL
  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    webPreferences.preload = path.join(__dirname, 'webview-preload.cjs');
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.partition = 'persist:avl_ispfy';

    try {
      const parsed = new URL(params.src || '');
      if (parsed.hostname !== ISPFY_HOST) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.maximize();

  // Links externos (WhatsApp Web, PDFs, etc.) abrem no navegador padrão; Google OAuth abre em popup limpo
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      const isAuthFlow =
        parsed.hostname.includes('accounts.google.com') ||
        parsed.hostname.includes('firebaseapp.com') ||
        parsed.hostname.includes('app-avl-telecom.vercel.app') ||
        parsed.hostname.includes('avl-telecom.web.app') ||
        parsed.hostname === 'localhost';
      if (isAuthFlow) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            autoHideMenuBar: true,
            webPreferences: {
              partition: 'persist:avl_main',
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
            },
          },
        };
      }
    } catch {
      // ignore
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('resize', notifyRequestBoundsSync);
  mainWindow.on('maximize', notifyRequestBoundsSync);
  mainWindow.on('unmaximize', notifyRequestBoundsSync);
  mainWindow.on('enter-full-screen', notifyRequestBoundsSync);
  mainWindow.on('leave-full-screen', notifyRequestBoundsSync);

  mainWindow.on('closed', () => {
    ispfyView = null;
    mainWindow = null;
  });

  // Garante ocultação imediata de qualquer view legada ao recarregar a janela
  mainWindow.webContents.on('did-start-loading', () => {
    if (ispfyView) {
      ispfyView.setVisible(false);
      ispfyVisible = false;
    }
  });

  // Atalhos de zoom compatíveis com teclado ABNT2 (Ctrl+=, Ctrl++, Ctrl+-, Ctrl+0, Numpad)
  attachZoomShortcuts(mainWindow.webContents);

  // Atalhos de recarga (F5, Ctrl+R, Ctrl+Shift+R) mesmo com a barra de menu oculta
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = String(input.key || '').toLowerCase();
    const isHardReload = (input.control && input.shift && key === 'r') || (input.control && key === 'f5');
    const isNormalReload = key === 'f5' || (input.control && !input.shift && key === 'r');

    if (isHardReload) {
      event.preventDefault();
      mainSession
        .clearCache()
        .then(() =>
          mainSession.clearStorageData({ storages: ['serviceworkers', 'cachestorage'] })
        )
        .finally(() => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.reloadIgnoringCache();
          }
        });
    } else if (isNormalReload) {
      event.preventDefault();
      mainWindow.webContents.reload();
    }
  });

  // Limpa apenas cache HTTP e Service Workers antigos ao abrir (preserva login/cookies/localStorage)
  // garantindo que o .exe carregue SEMPRE a mesma versão publicada na Vercel.
  Promise.all([
    mainSession.clearCache().catch(() => undefined),
    mainSession
      .clearStorageData({ storages: ['serviceworkers', 'cachestorage'] })
      .catch(() => undefined),
  ]).finally(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadURL(startUrl);
    }
  });
}

ipcMain.handle('window:adjustZoom', (_event, direction) => {
  if (!mainWindow || mainWindow.isDestroyed()) return 1;
  const dir = Number(direction) || 0;
  const next = adjustWebContentsZoom(mainWindow.webContents, dir);
  notifyRequestBoundsSync();
  return next;
});

ipcMain.handle('window:setZoom', (_event, factor) => {
  if (!mainWindow || mainWindow.isDestroyed()) return 1;
  const next = setWebContentsZoomFactor(mainWindow.webContents, factor);
  notifyRequestBoundsSync();
  return next;
});

ipcMain.handle('window:getZoom', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return 1;
  return mainWindow.webContents.getZoomFactor() || 1;
});

ipcMain.handle('window:resetAllZoom', () => {
  return resetAllZooms();
});

ipcMain.on('webview:wheelZoom', (event, direction) => {
  const dir = Number(direction) || 0;
  if (!event.sender || event.sender.isDestroyed()) return;
  adjustWebContentsZoom(event.sender, dir);
  notifyRequestBoundsSync();
});

ipcMain.handle('ispfy:adjustZoom', (_event, direction) => {
  const dir = Number(direction) || 0;
  const targets = getAllIspfyWebContents();
  if (ispfyView && !ispfyView.webContents.isDestroyed()) {
    targets.push(ispfyView.webContents);
  }
  if (targets.length === 0) return 1;
  let last = 1;
  targets.forEach((wc) => {
    last = adjustWebContentsZoom(wc, dir);
  });
  return last;
});

ipcMain.handle('ispfy:setZoom', (_event, factor) => {
  const targets = getAllIspfyWebContents();
  if (ispfyView && !ispfyView.webContents.isDestroyed()) {
    targets.push(ispfyView.webContents);
  }
  if (targets.length === 0) return clampZoomFactor(factor);
  let last = 1;
  targets.forEach((wc) => {
    last = setWebContentsZoomFactor(wc, factor);
  });
  return last;
});

// IPC da ponte nativa ISPFY WebView
ipcMain.handle('ispfy:show', (_event, bounds) => {
  const view = ensureIspfyView();
  if (!view) return false;
  lastBounds = sanitizeBounds(bounds);
  if (lastBounds.width > 20 && lastBounds.height > 20) {
    view.setBounds(lastBounds);
    view.setVisible(true);
    ispfyVisible = true;
  } else {
    view.setVisible(false);
    ispfyVisible = false;
  }
  sendIspfyState();
  return true;
});

ipcMain.handle('ispfy:setBounds', (_event, bounds) => {
  if (!ispfyView) return false;
  lastBounds = sanitizeBounds(bounds);
  if (ispfyVisible && lastBounds.width > 20 && lastBounds.height > 20) {
    ispfyView.setBounds(lastBounds);
  }
  return true;
});

ipcMain.handle('ispfy:hide', () => {
  if (ispfyView) {
    ispfyView.setVisible(false);
  }
  ispfyVisible = false;
  sendIspfyState();
  return true;
});

ipcMain.handle('ispfy:reload', () => {
  if (ispfyView) {
    ispfyView.webContents.reload();
  }
  return true;
});

ipcMain.handle('ispfy:goBack', () => {
  if (!ispfyView) return false;
  const wc = ispfyView.webContents;
  if (wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack()) {
    if (wc.navigationHistory) wc.navigationHistory.goBack();
    else wc.goBack();
    return true;
  }
  return false;
});

ipcMain.handle('ispfy:goForward', () => {
  if (!ispfyView) return false;
  const wc = ispfyView.webContents;
  if (wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward()) {
    if (wc.navigationHistory) wc.navigationHistory.goForward();
    else wc.goForward();
    return true;
  }
  return false;
});

ipcMain.handle('ispfy:goHome', () => {
  const view = ensureIspfyView();
  if (view) {
    view.webContents.loadURL(ISPFY_URL).catch(() => undefined);
  }
  return true;
});

ipcMain.handle('ispfy:destroy', () => {
  if (ispfyView && mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.contentView.removeChildView(ispfyView);
      ispfyView.webContents.close();
    } catch {
      // ignore
    }
  }
  ispfyView = null;
  ispfyVisible = false;
  sendIspfyState();
  return true;
});

ipcMain.handle('ispfy:getState', () => {
  sendIspfyState();
  return {
    mounted: Boolean(ispfyView),
    visible: ispfyVisible,
    url: ispfyView ? ispfyView.webContents.getURL() || ISPFY_URL : ISPFY_URL,
  };
});

// Popups abertos de dentro do <webview> do ISPFY (boletos, PDFs, impressão) mantêm a mesma sessão logada
app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() !== 'webview') return;
  attachZoomShortcuts(contents);
  contents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.hostname === ISPFY_HOST) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 1120,
            height: 760,
            autoHideMenuBar: true,
            title: 'ISPFY — AVL Telecom',
            webPreferences: {
              partition: 'persist:avl_ispfy',
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
            },
          },
        };
      }
    } catch {
      // fallback externo
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  // Remove o menu padrão do Electron para impedir que os aceleradores nativos (CmdOrCtrl+- / Plus)
  // conflitem com teclado ABNT2 ou com o zoom interno do <webview> do ISPFY.
  Menu.setApplicationMenu(null);
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
