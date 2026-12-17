const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const WebSocket = require('ws');

const SERVER_URL   = 'ws://localhost:3000';
const CLIENT_TOKEN = 'pet-secret-token-change-me';
const CLIENT_NAME  = 'Pet';
const WEBAPP_PORT  = 4173;
const WEBAPP_URL   = `http://127.0.0.1:${WEBAPP_PORT}`;
const CLIENT_ID = crypto.randomBytes(8).toString('hex');

function getWebappDir() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'webapp');
  return path.join(__dirname, 'webapp');
}
const WEBAPP_DIR = getWebappDir();

const LOG_FILE = path.join(app.getPath('userData'), 'myra-hub.log');
function log(...args) {
  const line = new Date().toISOString() + ' ' + args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ') + '\n';
  try { fs.appendFileSync(LOG_FILE, line); } catch {}
  console.log(...args);
}

const LIMITS_FILE = path.join(app.getPath('userData'), 'limits.json');
let limits = { enabled: false, maxSingle: 20, dailyCap: 100, weeklyCap: 300, cooldownMs: 30 * 60 * 1000 };
let spentToday = 0, spentWeek = 0, lastDrainTs = 0, reserved = 0;
let webappProcess = null;
let splashWindow = null;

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

function waitForServer(url, timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      http.get(url, res => { res.resume(); resolve(); }).on('error', () => {
        if (Date.now() - start > timeoutMs) return reject(new Error('timeout waiting for GUI'));
        setTimeout(check, 250);
      });
    };
    check();
  });
}

function startWebapp() {
  const viteBin = path.join(WEBAPP_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
  log('WEBAPP_DIR', WEBAPP_DIR);
  log('viteBin exists', fs.existsSync(viteBin));
  if (!fs.existsSync(viteBin)) {
    return Promise.reject(new Error('vite missing'));
  }
  return new Promise((resolve, reject) => {
    webappProcess = spawn(process.execPath, [
      viteBin, 'preview',
      '--port', String(WEBAPP_PORT),
      '--host', '127.0.0.1',
      '--strictPort'
    ], {
      cwd: WEBAPP_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    });
    webappProcess.stdout.on('data', d => log('[vite]', d.toString().trim()));
    webappProcess.stderr.on('data', d => log('[vite]', d.toString().trim()));
    webappProcess.on('error', reject);
    waitForServer(WEBAPP_URL).then(resolve).catch(reject);
  });
}

let tray, mainWindow, settingsWindow, ws;

function createSplash() {
  splashWindow = new BrowserWindow({
    width: 420,
    height: 280,
    frame: false,
    transparent: false,
    resizable: false,
    center: true,
    alwaysOnTop: true,
    webPreferences: { nodeIntegration: false },
    title: 'Myra Hub',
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
  mainWindow.loadURL(WEBAPP_URL);
  mainWindow.once('ready-to-show', () => {
    if (splashWindow) {
      splashWindow.close();
      splashWindow = null;
    }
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
    await startWebapp();
    createMainWindow();
  } catch (err) {
    log('Failed to start GUI:', err.message);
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

app.on('before-quit', () => { if (webappProcess) try { webappProcess.kill(); } catch {} });

ipcMain.handle('get-state', () => ({ limits, spentToday, spentWeek, lastDrainTs, reserved }));
ipcMain.handle('set-limits', (e, patch) => { Object.assign(limits, patch); saveLimits(); return true; });
ipcMain.handle('kill', () => { limits.enabled = false; saveLimits(); if (ws) ws.close(); return true; });
