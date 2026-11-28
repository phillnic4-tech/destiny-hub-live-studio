const { app, BrowserWindow, ipcMain, dialog, desktopCapturer, session, screen, protocol, net, safeStorage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const { Streamer } = require('./streamer');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
protocol.registerSchemesAsPrivileged([{ scheme: 'dhmedia', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

const recordingWriters = new Map();
const allowedMedia = new Set();
const MEDIA_EXT = /\.(png|jpe?g|bmp|webp|gif|mp4|mov|mkv|avi|webm|m4v)$/i;
let win, outputWin, pendingCapture = null, sysTimer = null;
const streamer = new Streamer();

const webPrefs = (preload) => ({ preload: path.join(__dirname, preload), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false });
const toMain = (ch, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a); };

function lockNavigation(contents) {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) e.preventDefault(); });
}
function createWindow() {
  win = new BrowserWindow({ width: 1500, height: 960, minWidth: 1050, minHeight: 700, backgroundColor: '#101010', title: 'DestinyHub Live Studio', webPreferences: webPrefs('preload.js') });
  win.loadFile('index.html'); lockNavigation(win.webContents);
  win.on('closed', () => { win = null; if (outputWin && !outputWin.isDestroyed()) outputWin.close(); });
}
let outputDisplayId = null, idWins = [];
function openOutput(displayId) {
  if (outputWin && !outputWin.isDestroyed()) { const old = outputWin; outputWin = null; old.removeAllListeners('closed'); old.destroy(); }
  const displays = screen.getAllDisplays();
  const d = displays.find(x => String(x.id) === String(displayId));
  const opts = { title: 'DestinyHub — Live Program Output', backgroundColor: '#000000', autoHideMenuBar: true, webPreferences: webPrefs('preload-output.js') };
  if (d) Object.assign(opts, { x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height, fullscreen: true, frame: false });
  else Object.assign(opts, { width: 1280, height: 720, minWidth: 640, minHeight: 360 });
  const me = outputWin = new BrowserWindow(opts); outputDisplayId = d ? String(d.id) : null;
  lockNavigation(outputWin.webContents);
  outputWin.webContents.on('before-input-event', (_e, input) => { if (input.type === 'keyDown' && input.key === 'Escape') outputWin.close(); });
  outputWin.loadFile('output.html');
  outputWin.webContents.once('did-finish-load', () => { toMain('live-output-display', outputDisplayId); toMain('live-output-state', true); });
  outputWin.on('closed', () => { if (outputWin === me) outputWin = null; outputDisplayId = null; toMain('live-output-state', false); toMain('live-output-display', null); });
}

app.whenReady().then(() => {
  protocol.handle('dhmedia', async (request) => {
    try {
      const abs = decodeURIComponent(new URL(request.url).pathname.slice(1));
      if (!allowedMedia.has(abs) || !MEDIA_EXT.test(abs)) return new Response('Not allowed', { status: 403 });
      const r = await net.fetch(pathToFileURL(abs).toString(), { headers: request.headers });
      const h = new Headers(r.headers); h.set('Access-Control-Allow-Origin', '*');
      return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
    } catch (e) { return new Response('Error: ' + e.message, { status: 500 }); }
  });
  app.on('web-contents-created', (_e, contents) => {
    contents.session.setPermissionRequestHandler((_wc, permission, callback) => callback(['media', 'display-capture'].includes(permission) && _wc === (win && win.webContents)));
  });
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
      const pick = (pendingCapture && sources.find(s => s.id === pendingCapture.id)) || sources.find(s => s.id.startsWith('screen')) || sources[0];
      const wantAudio = !!(pendingCapture && pendingCapture.audio); pendingCapture = null;
      if (!pick) return callback({});
      callback(wantAudio ? { video: pick, audio: 'loopback' } : { video: pick });
    } catch { callback({}); }
  });
  createWindow();
  sysTimer = setInterval(sendSysStats, 2000);
});
app.on('window-all-closed', () => { clearInterval(sysTimer); streamer.stop(); if (process.platform !== 'darwin') app.quit(); });

function sendSysStats() {
  try {
    const m = app.getAppMetrics(); const cores = os.cpus().length || 1;
    const cpu = m.reduce((a, p) => a + (p.cpu ? p.cpu.percentCPUUsage : 0), 0) / cores;
    const mem = m.reduce((a, p) => a + (p.memory ? p.memory.workingSetSize : 0), 0) / 1024;
    const gpu = m.find(p => p.type === 'GPU');
    toMain('sys-stats', { cpu: Math.round(cpu), appMemMB: Math.round(mem), sysFreeMB: Math.round(os.freemem() / 1048576), sysTotalMB: Math.round(os.totalmem() / 1048576), gpuCpu: gpu ? Math.round(gpu.cpu.percentCPUUsage) : null, gpuMemMB: gpu ? Math.round(gpu.memory.workingSetSize / 1024) : null });
  } catch {}
}

// ---------- files / media ----------
ipcMain.handle('choose-media', async (_e, kind, multi) => {
  const filters = kind === 'image' ? [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'webp', 'gif'] }] : [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'avi', 'webm', 'm4v'] }];
  const r = await dialog.showOpenDialog(win, { properties: multi ? ['openFile', 'multiSelections'] : ['openFile'], filters });
  if (r.canceled) return null;
  r.filePaths.forEach(p => allowedMedia.add(p));
  return multi ? r.filePaths : r.filePaths[0];
});
ipcMain.handle('allow-media', async (_e, paths) => { const ok = []; for (const p of (paths || [])) { if (typeof p === 'string' && MEDIA_EXT.test(p) && fs.existsSync(p)) { allowedMedia.add(p); ok.push(p); } } return ok; });
ipcMain.handle('load-bible', async () => {
  try { return JSON.parse(await fs.promises.readFile(path.join(__dirname, 'bible', 'kjv.json'), 'utf8')); }
  catch (e) { return { error: 'Offline KJV library is not included. Run npm run download-bible once (needs internet), then restart.', detail: e.message }; }
});

// ---------- secrets (stream key) ----------
const secretsFile = () => path.join(app.getPath('userData'), 'secrets.json');
const readSecrets = () => { try { return JSON.parse(fs.readFileSync(secretsFile(), 'utf8')); } catch { return {}; } };
ipcMain.handle('secret-set', async (_e, name, value) => {
  if (!safeStorage.isEncryptionAvailable()) return { ok: false, message: 'Secure storage is not available on this computer; the key will not be saved.' };
  const s = readSecrets(); if (value) s[name] = safeStorage.encryptString(String(value)).toString('base64'); else delete s[name];
  fs.writeFileSync(secretsFile(), JSON.stringify(s)); return { ok: true };
});
ipcMain.handle('secret-get', async (_e, name) => {
  try { const s = readSecrets(); return s[name] ? { ok: true, value: safeStorage.decryptString(Buffer.from(s[name], 'base64')) } : { ok: true, value: '' }; } catch (e) { return { ok: false, message: e.message }; }
});

// ---------- displays, capture sources, output window ----------
ipcMain.handle('list-displays', async () => screen.getAllDisplays().map((d, i) => ({ id: String(d.id), label: `Display ${i + 1} — ${d.size.width}×${d.size.height}${d.id === screen.getPrimaryDisplay().id ? ' (main)' : ''}`, primary: d.id === screen.getPrimaryDisplay().id })));
ipcMain.handle('list-capture-sources', async () => {
  const s = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 240, height: 135 } });
  return s.map(x => ({ id: x.id, name: x.name, type: x.id.startsWith('screen') ? 'screen' : 'window', thumb: x.thumbnail.isEmpty() ? '' : x.thumbnail.toDataURL() }));
});
ipcMain.handle('select-capture', async (_e, id, audio) => { pendingCapture = { id, audio: !!audio }; return { ok: true }; });
ipcMain.handle('output-info', async () => ({ open: !!(outputWin && !outputWin.isDestroyed()), displayId: outputDisplayId }));
ipcMain.handle('identify-displays', async () => {
  idWins.forEach(w => { try { w.destroy(); } catch {} }); idWins = [];
  screen.getAllDisplays().forEach((d, i) => {
    const w = new BrowserWindow({ x: d.bounds.x + 40, y: d.bounds.y + 40, width: 260, height: 200, frame: false, transparent: true, alwaysOnTop: true, focusable: false, skipTaskbar: true, resizable: false, webPreferences: { contextIsolation: true, sandbox: true } });
    w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<body style="margin:0;background:#000c;color:#fff;font:700 120px Segoe UI,Arial;display:flex;flex-direction:column;align-items:center;justify-content:center;border:6px solid #f15a24;border-radius:14px;height:100vh;box-sizing:border-box"><div>${i + 1}</div><div style="font-size:22px;color:#f15a24">DISPLAY ${i + 1}</div></body>`));
    idWins.push(w); setTimeout(() => { try { w.destroy(); } catch {} }, 2500);
  });
  return { ok: true };
});
ipcMain.handle('open-live-output', async (_e, displayId) => { openOutput(displayId); return { ok: true }; });
ipcMain.handle('close-live-output', async () => { if (outputWin && !outputWin.isDestroyed()) outputWin.close(); return { ok: true }; });
ipcMain.on('live-output-frame', (_e, frame) => { if (outputWin && !outputWin.isDestroyed()) outputWin.webContents.send('live-output-frame', frame); });
ipcMain.on('output-signal-to-output', (_e, msg) => { if (outputWin && !outputWin.isDestroyed()) outputWin.webContents.send('output-signal', msg); });
ipcMain.on('output-signal-to-main', (_e, msg) => toMain('output-signal', msg));

// ---------- recording ----------
let lastRecPath = null;
ipcMain.handle('disk-free', async () => { try { const dir = lastRecPath ? path.dirname(lastRecPath) : app.getPath('videos'); const st = await fs.promises.statfs(dir); return { ok: true, freeBytes: Number(st.bavail) * Number(st.bsize), dir }; } catch (e) { return { ok: false, message: e.message }; } });
ipcMain.handle('show-recording-folder', async () => { try { if (lastRecPath && fs.existsSync(lastRecPath)) shell.showItemInFolder(lastRecPath); else await shell.openPath(app.getPath('videos')); return { ok: true }; } catch (e) { return { ok: false, message: e.message }; } });
ipcMain.handle('begin-recording', async (_e, mimeType) => {
  const ext = /matroska/.test(mimeType) ? 'mkv' : /mp4/.test(mimeType) ? 'mp4' : 'webm';
  const r = await dialog.showSaveDialog(win, { title: 'Save DestinyHub recording', defaultPath: `DestinyHub-Service-${new Date().toISOString().replace(/[:.]/g, '-')}.${ext}`, filters: [{ name: ext.toUpperCase() + ' video', extensions: [ext] }] });
  if (r.canceled || !r.filePath) return { canceled: true };
  lastRecPath = r.filePath; const id = crypto.randomUUID(); const stream = fs.createWriteStream(r.filePath);
  const writer = { stream, filePath: r.filePath, error: null }; stream.on('error', e => { writer.error = e; });
  recordingWriters.set(id, writer); return { ok: true, id, filePath: r.filePath };
});
ipcMain.on('recording-chunk', (_e, id, data) => { const w = recordingWriters.get(id); if (w && !w.stream.destroyed) w.stream.write(Buffer.from(data)); });
ipcMain.handle('finish-recording', async (_e, id) => {
  const w = recordingWriters.get(id); if (!w) return { ok: false, message: 'Recording file session was not found.' };
  recordingWriters.delete(id);
  return await new Promise(resolve => { const fin = () => resolve(w.error ? { ok: false, message: w.error.message } : { ok: true, filePath: w.filePath }); if (w.stream.destroyed) fin(); else w.stream.end(fin); });
});

// ---------- RTMP / RTMPS streaming ----------
streamer.on('state', s => toMain('stream-state', s));
streamer.on('stats', s => toMain('stream-stats', s));
streamer.on('needKeyframe', () => toMain('stream-need-keyframe'));
ipcMain.handle('audio-capabilities', async () => ({ ffmpeg: Streamer.ffmpegAvailable() }));
ipcMain.handle('stream-start', async (_e, cfg) => {
  try { await streamer.start(cfg); return { ok: true }; } catch (e) { return { ok: false, message: e.message }; }
});
ipcMain.handle('stream-stop', async () => streamer.stop());
ipcMain.on('stream-video-config', (_e, buf) => streamer.setVideoConfig(Buffer.from(buf)));
ipcMain.on('stream-audio-config', (_e, buf) => streamer.setAudioConfig(Buffer.from(buf)));
ipcMain.on('stream-video', (_e, ts, key, buf) => streamer.pushVideo(Buffer.from(buf), ts, key));
ipcMain.on('stream-audio', (_e, ts, buf) => streamer.pushAudio(Buffer.from(buf), ts));
ipcMain.on('stream-pcm', (_e, buf, originMs) => streamer.pushPcm(Buffer.from(buf), originMs));

app.whenReady().then(() => {
  const changed = (why) => (_e, d) => {
    if (why === 'removed' && outputDisplayId && d && String(d.id) === outputDisplayId && outputWin && !outputWin.isDestroyed()) { outputWin.close(); }
    toMain('displays-changed', { why, label: d ? `${d.size.width}×${d.size.height}` : '' });
  };
  screen.on('display-added', changed('added')); screen.on('display-removed', changed('removed')); screen.on('display-metrics-changed', changed('changed'));
});
