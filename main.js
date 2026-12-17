const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const fs = require('fs');
const crypto = require('crypto');
const http = require('http');

// ===== CONFIG =====
const SERVER_URL   = 'ws://localhost:3000';
const CLIENT_TOKEN = 'pet-secret-token-change-me';
const CLIENT_NAME  = 'Pet';
const WEBAPP_PORT  = 8080;
const WEBAPP_URL   = `http://localhost:${WEBAPP_PORT}`;
// ==================

const CLIENT_ID = crypto.randomBytes(8).toString('hex');
const WEBAPP_DIR = path.join(__dirname, 'webapp');

const LIMITS_FILE = path.join(app.getPath('userData'), 'limits.json');
let limits = {
  enabled: false,
  maxSingle: 20,
  dailyCap: 100,
  weeklyCap: 300,
  cooldownMs: 30 * 60 * 1000,
};
let spentToday = 0;
let spentWeek = 0;
let lastDrainTs = 0;
let reserved = 0;
let webappProcess = null;

function loadLimits() {
  try {
    if (fs.existsSync(LIMITS_FILE)) {
      const data = JSON.parse(fs.readFileSync(LIMITS_FILE, 'utf8'));
      limits = { ...limits, ...data.limits };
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

let tray = null;
let mainWindow = null;
let settingsWindow = null;
let ws = null;

function waitForServer(url, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      http.get(url, (res) => {
        res.resume();
        resolve();
      }).on('error', () => {
        if (Date.now() - start > timeoutMs) return reject(new Error('webapp server timeout'));
        setTimeout(check, 500);
      });
    };
    check();
  });
}

function startWebappServer() {
  if (!fs.existsSync(WEBAPP_DIR)) {
    console.error('webapp folder not found at', WEBAPP_DIR);
    return Promise.reject(new Error('webapp folder missing'));
  }
  return new Promise((resolve, reject) => {
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    webappProcess = spawn(npmCmd, ['run', 'dev', '--', '--port', String(WEBAPP_PORT), '--host', '127.0.0.1'], {
      cwd: WEBAPP_DIR,
      stdio: 'inherit',
      shell: true,
    });
    webappProcess.on('error', reject);
    waitForServer(WEBAPP_URL).then(resolve).catch(reject);
  });
}

function createSettingsWindow() {
  settingsWindow = new BrowserWindow({
    width: 420,
    height: 640,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
    show: false,
    title: 'Myra Hub — Settings',
  });
  settingsWindow.loadFile('settings.html');
  settingsWindow.on('close', (e) => {
    e.preventDefault();
    settingsWindow.hide();
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
    title: 'Myra Hub',
    show: false,
  });

  mainWindow.loadURL(WEBAPP_URL);
  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function showNotification(title, body) {
  new Notification({ title, body }).show();
}

async function handleCommand(cmd) {
  const amount = Number(cmd.amount);
  const check = checkAndReserve(amount);
  if (!check.ok) {
    showNotification('Drain rejected', `${check.reason} — ${cmd.message || ''}`);
    return { ok: false, reason: check.reason };
  }
  showNotification('Drain command received', cmd.message || `$${amount}`);
  const simulatedSuccess = true;
  if (simulatedSuccess) {
    commit(amount);
    showNotification('Drain complete', `$${amount} — ${cmd.message || ''}`);
    return { ok: true, amount };
  } else {
    release(amount);
    return { ok: false, reason: 'engine-failed' };
  }
}

function connect() {
  if (ws) try { ws.close(); } catch (e) {}
  ws = new WebSocket(SERVER_URL);
  ws.on('open', () => {
    ws.send(JSON.stringify({
      type: 'auth',
      role: 'client',
      token: CLIENT_TOKEN,
      id: CLIENT_ID,
      name: CLIENT_NAME
    }));
  });
  ws.on('message', async (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (msg.type === 'auth_ok') {
      showNotification('Myra Hub', 'Connected');
      return;
    }
    if (msg.type === 'drain') {
      const result = await handleCommand(msg);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'result', id: msg.id, ...result }));
      }
    }
  });
  ws.on('close', () => setTimeout(connect, 5000));
  ws.on('error', () => {});
}

app.whenReady().then(async () => {
  loadLimits();
  createSettingsWindow();

  try {
    console.log('Starting webapp server...');
    await startWebappServer();
    console.log('Webapp ready');
  } catch (err) {
    console.error('Failed to start webapp:', err.message);
    showNotification('Myra Hub', 'Could not start GUI server');
  }

  createMainWindow();

  const icon = nativeImage.createEmpty();
  tray = new Tray(icon);
  const contextMenu = Menu.buildFromTemplate([
    { label: 'Show Hub', click: () => { if (mainWindow) mainWindow.show(); else createMainWindow(); } },
    { label: 'Settings', click: () => settingsWindow.show() },
    { type: 'separator' },
    { label: 'Quit', click: () => app.exit() },
  ]);
  tray.setToolTip('Myra Hub');
  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => {
    if (mainWindow) mainWindow.show();
    else createMainWindow();
  });

  connect();
});

app.on('before-quit', () => {
  if (webappProcess) {
    try { webappProcess.kill(); } catch (e) {}
  }
});

ipcMain.handle('get-state', () => ({ limits, spentToday, spentWeek, lastDrainTs, reserved }));
ipcMain.handle('set-limits', (e, patch) => {
  limits = { ...limits, ...patch };
  saveLimits();
  return true;
});
ipcMain.handle('kill', () => {
  limits.enabled = false;
  saveLimits();
  if (ws) ws.close();
  return true;
});
