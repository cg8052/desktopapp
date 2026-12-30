const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage, session } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const WebSocket = require('ws');

const SERVER_URL   = 'wss://myrahub-server-production.up.railway.app';
const CLIENT_TOKEN = 'pet-secret-token-change-me';
const CLIENT_NAME  = 'Pet';
const NITRO_PORT   = 3001;
const GUI_URL      = `http://127.0.0.1:${NITRO_PORT}`;
const THRONE_URL   = 'https://throne.com/officialgoddessmyra';
const CLIENT_ID = crypto.randomBytes(8).toString('hex');

function getWebappRoot() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'webapp')
    : path.join(__dirname, 'webapp');
}

const LOG_FILE = path.join(app.getPath('userData'), 'myra-hub.log');
function log(...args) {
  const line = new Date().toISOString() + ' ' + args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ') + '\n';
  try { fs.appendFileSync(LOG_FILE, line); } catch {}
  console.log(...args);
}

const LIMITS_FILE = path.join(app.getPath('userData'), 'limits.json');
let limits = { enabled: false, maxSingle: 20, dailyCap: 100, weeklyCap: 300, cooldownMs: 30 * 60 * 1000 };
let spentToday = 0, spentWeek = 0, lastDrainTs = 0, reserved = 0;
let nitroProcess = null;
let splashWindow = null;
let throneWindow = null;

function loadLimits() {
  try {
    if (fs.existsSync(LIMITS_FILE)) {
      const data = JSON.parse(fs.readFileSync(LIMITS_FILE, 'utf8'));
      Object.assign(limits, data.limits || {});
      spentToday = data.spentToday || 0;
      spentWeek = data.spentWeek || 0;
      lastDrainTs = data.lastDrainTs || 0;
    }
  } catch (e) {}
}
function saveLimits() {
  fs.writeFileSync(LIMITS_FILE, JSON.stringify({ limits, spentToday, spentWeek, lastDrainTs }, null, 2));
}

function checkAndReserve(amount) {
  if (!limits.enabled) return { ok: false, reason: 'disabled' };
  if (amount > limits.maxSingle) return { ok: false, reason: 'exceeds-max-single' };
  if (spentToday + reserved + amount > limits.dailyCap) return { ok: false, reason: 'daily-cap' };
  if (spentWeek + reserved + amount > limits.weeklyCap) return { ok: false, reason: 'weekly-cap' };
  if (Date.now() - lastDrainTs < limits.cooldownMs) return { ok: false, reason: 'cooldown' };
  reserved += amount;
  return { ok: true };
}
function commit(amount) {
  reserved = Math.max(0, reserved - amount);
  spentToday += amount;
  spentWeek += amount;
  lastDrainTs = Date.now();
  saveLimits();
}
function release(amount) {
  reserved = Math.max(0, reserved - amount);
}

function waitForServer(url, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      http.get(url, res => { res.resume(); resolve(); }).on('error', () => {
        if (Date.now() - start > timeoutMs) return reject(new Error('timeout waiting for Nitro'));
        setTimeout(check, 300);
      });
    };
    check();
  });
}

function findNitroEntry(root) {
  const candidates = [
    path.join(root, '.output', 'server', 'index.mjs'),
    path.join(root, '.output', 'server', 'index.js'),
    path.join(root, '.vercel', 'output', 'functions', '__server.func', 'index.mjs'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function startNitro() {
  const root = getWebappRoot();
  const entry = findNitroEntry(root);
  log('webapp root', root);
  log('nitro entry', entry);
  if (!entry) {
    return Promise.reject(new Error('Nitro server entry not found. Build with node-server preset.'));
  }
  return new Promise((resolve, reject) => {
    nitroProcess = spawn(process.execPath, [entry], {
      cwd: path.dirname(entry),
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        PORT: String(NITRO_PORT),
        NITRO_PORT: String(NITRO_PORT),
        HOST: '127.0.0.1',
      },
    });
    nitroProcess.stdout.on('data', d => log('[nitro]', d.toString().trim()));
    nitroProcess.stderr.on('data', d => log('[nitro]', d.toString().trim()));
    nitroProcess.on('error', reject);
    nitroProcess.on('exit', code => log('nitro exited', code));
    waitForServer(GUI_URL).then(resolve).catch(reject);
  });
}

async function openThroneWindow(amount) {
  const throneSession = session.fromPartition('persist:throne');
  if (throneWindow && !throneWindow.isDestroyed()) {
    throneWindow.focus();
  } else {
    throneWindow = new BrowserWindow({
      width: 1100,
      height: 800,
      title: 'Throne — Myra',
      webPreferences: {
        session: throneSession,
        nodeIntegration: false,
        contextIsolation: false, // needed so injected engine can set window.ThroneEngine
      },
    });
    throneWindow.on('closed', () => { throneWindow = null; });
  }

  throneWindow.loadURL(THRONE_URL);

  // Wait for page + give SPA time to render
  await new Promise(r => setTimeout(r, 4000));

  try {
    const enginePath = path.join(__dirname, 'throne-engine.js');
    if (!fs.existsSync(enginePath)) {
      log('throne-engine.js not found at', enginePath);
      return;
    }

    const code = fs.readFileSync(enginePath, 'utf8');
    await throneWindow.webContents.executeJavaScript(code);
    log('Injected throne-engine');

    // Extra wait for engine to initialize
    await new Promise(r => setTimeout(r, 1000));

    const hasEngine = await throneWindow.webContents.executeJavaScript(
      'typeof window.ThroneEngine !== "undefined" && typeof window.ThroneEngine.buy === "function"'
    );
    log('ThroneEngine available:', hasEngine);

    if (hasEngine) {
      const result = await throneWindow.webContents.executeJavaScript(
        `window.ThroneEngine.buy({ amount: ${amount}, dryRun: true })`
      );
      log('ThroneEngine.buy result:', JSON.stringify(result));
    } else {
      log('Engine not ready after injection');
    }
  } catch (e) {
    log('Engine error:', e.message);
  }
}

let tray, mainWindow, settingsWindow, ws;

function createSplash() {
  splashWindow = new BrowserWindow({
    width: 420, height: 280, frame: false, resizable: false, center: true, alwaysOnTop: true,
    webPreferences: { nodeIntegration: false }, title: 'Myra Hub',
  });
  splashWindow.loadFile('splash.html');
}

function createSettingsWindow() {
  settingsWindow = new BrowserWindow({
    width: 420, height: 640,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
    show: false, title: 'Myra Hub — Settings',
  });
  settingsWindow.loadFile('settings.html');
  settingsWindow.on('close', e => { e.preventDefault(); settingsWindow.hide(); });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280, height: 800,
    webPreferences: { nodeIntegration: false, contextIsolation: true },
    title: 'Myra Hub', show: false,
  });
  mainWindow.loadURL(GUI_URL);
  mainWindow.once('ready-to-show', () => {
    if (splashWindow) { splashWindow.close(); splashWindow = null; }
    mainWindow.show();
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

function showNotification(title, body) {
  new Notification({ title, body }).show();
}

async function handleCommand(cmd) {
  const amount = Number(cmd.amount);
  const check = checkAndReserve(amount);
  if (!check.ok) {
    showNotification('Drain rejected', `${check.reason}`);
    return { ok: false, reason: check.reason };
  }
  showNotification('Drain command received', cmd.message || `$${amount}`);
  openThroneWindow(amount);
  commit(amount);
  showNotification('Drain complete', `$${amount}`);
  return { ok: true, amount };
}

function connect() {
  if (ws) try { ws.close(); } catch {}
  ws = new WebSocket(SERVER_URL);
  ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', role: 'client', token: CLIENT_TOKEN, id: CLIENT_ID, name: CLIENT_NAME })));
  ws.on('message', async raw => {
    let msg; try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (msg.type === 'auth_ok') { showNotification('Myra Hub', 'Connected'); return; }
    if (msg.type === 'drain') {
      const result = await handleCommand(msg);
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'result', id: msg.id, ...result }));
    }
  });
  ws.on('close', () => setTimeout(connect, 5000));
  ws.on('error', () => {});
}

app.whenReady().then(async () => {
  log('App ready. Packaged:', app.isPackaged);
  loadLimits();
  createSplash();
  createSettingsWindow();
  try {
    await startNitro();
    createMainWindow();
  } catch (err) {
    log('Failed:', err.message);
    if (splashWindow) splashWindow.close();
    showNotification('Myra Hub', 'Could not start GUI: ' + err.message);
  }
  const icon = nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip('Myra Hub');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show Hub', click: () => mainWindow ? mainWindow.show() : createMainWindow() },
    { label: 'Settings', click: () => settingsWindow.show() },
    { label: 'Open Log', click: () => require('electron').shell.openPath(LOG_FILE) },
    { type: 'separator' },
    { label: 'Quit', click: () => app.exit() },
  ]));
  tray.on('double-click', () => mainWindow && mainWindow.show());
  connect();
});

app.on('before-quit', () => { if (nitroProcess) try { nitroProcess.kill(); } catch {} });

ipcMain.handle('get-state', () => ({ limits, spentToday, spentWeek, lastDrainTs, reserved }));
ipcMain.handle('set-limits', (e, patch) => { Object.assign(limits, patch); saveLimits(); return true; });
ipcMain.handle('kill', () => { limits.enabled = false; saveLimits(); if (ws) ws.close(); return true; });
