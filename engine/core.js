'use strict';
const $ = id => document.getElementById(id);
const DH = window.DH = { W: 1280, H: 720, scenes: [], sources: new Map(), previewId: null, programId: null, ready: false, stats: { fps: 0, late: 0, encDrops: 0, sys: null, stream: null } };
const DEFAULTS = { resolution: '720p', fps: 30, previewQuality: 'half', transition: 'cut', transitionMs: 450, videoKbps: 2500, audioKbps: 128, recordKbps: 5000, recordFormat: 'mp4', streamPreset: 'youtube', streamUrl: 'rtmp://a.rtmp.youtube.com/live2', outputDisplay: '', monitorMaster: false };
DH.settings = { ...DEFAULTS };
DH.PRESETS = { youtube: 'rtmp://a.rtmp.youtube.com/live2', facebook: 'rtmps://live-api-s.facebook.com:443/rtmp/', custom: '' };

DH.el = (tag, text, props) => { const e = document.createElement(tag); if (text !== undefined && text !== null) e.textContent = text; if (props) Object.assign(e, props); return e; };
DH.log = m => { const l = $('log'); if (l) l.textContent = `${new Date().toLocaleTimeString()}  ${m}\n` + l.textContent.slice(0, 6000); };
DH.uid = () => `s${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
DH.clamp = (v, a, b) => Math.min(b, Math.max(a, v));
DH.scene = id => DH.scenes.find(s => s.id === id);
DH.preview = () => DH.scene(DH.previewId);
DH.program = () => DH.scene(DH.programId);
DH.srcs = scene => scene ? scene.sources.map(id => DH.sources.get(id)).filter(Boolean) : [];
DH.sceneOf = srcId => DH.scenes.find(s => s.sources.includes(srcId));
DH.dims = () => DH.settings.resolution === '1080p' ? [1920, 1080] : [1280, 720];

const TYPE_DEFAULTS = {
  camera: {}, screen: {}, video: { loop: true, restartOnLive: true }, image: {}, deck: { index: 0, paths: [] }, color: { color: '#000000' },
  text: { text: 'Welcome to DestinyHub Church', fontSize: 48, color: '#ffffff', bg: 'dim', x: .05, y: .7, w: .9, h: .2 },
  scripture: { text: '', ref: '', style: 'full', bg: 'black', color: '#ffffff', maxSize: 80, church: true },
  lyrics: { title: '', slides: [], index: 0, bg: 'black', color: '#ffffff', maxSize: 90, church: true },
  lower: { title: '', body: '', church: true, x: .04, y: .7, w: .92, h: .22 },
  countdown: { label: 'SERVICE BEGINS IN', endsAt: 0, church: true },
  slide: { title: '', text: '', bg: 'black', color: '#ffffff', church: true },
  graphic: { x: 0, y: 0, w: 1, h: 1, design: null },
  logo: { x: .84, y: .04, w: .12, h: .2 },
  clock: { x: .74, y: .03, w: .23, h: .1, fontSize: 44, color: '#ffffff', bg: 'dim', showDate: true }
};
DH.makeSource = (type, props = {}) => ({ id: DH.uid(), type, name: type, visible: true, x: 0, y: 0, w: 1, h: 1, crop: { l: 0, t: 0, r: 0, b: 0 }, opacity: 1, rot: 0, locked: false, fit: 'contain', ...(TYPE_DEFAULTS[type] || {}), ...props, rt: {} });

// ---------- persistence ----------
DH.DEFAULT_SCENES = ['Starting Soon', 'Welcome', 'Live Worship', 'Praise and Worship', 'Main Camera', 'Pastor / Preacher', 'Bible Reading', 'Scripture Display', 'Announcements', 'Offering', 'Prayer', 'Closing', 'Ending Screen', 'Emergency Screen'];
const KEY = 'dh-project-v2';
DH.serialize = () => JSON.stringify({ v: 2, settings: DH.settings, previewId: DH.previewId, programId: DH.programId, scenes: DH.scenes.map(s => ({ id: s.id, name: s.name, locked: !!s.locked, key: s.key || '', sources: DH.srcs(s).map(x => { const c = { ...x }; delete c.rt; return c; }) })) });
let saveTimer = null;
DH.save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, DH.serialize()); } catch {} }, 300); };
DH.saveNow = () => { try { localStorage.setItem(KEY, DH.serialize()); } catch {} };
DH.load = () => {
  let data = null; try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
  if (data && Array.isArray(data.scenes) && data.scenes.length) {
    DH.settings = { ...DEFAULTS, ...(data.settings || {}) };
    DH.scenes = data.scenes.map(s => ({ id: s.id, name: s.name, locked: !!s.locked, key: s.key || '', sources: (s.sources || []).map(d => { const src = { ...DH.makeSource(d.type), ...d, rt: {} }; DH.sources.set(src.id, src); return src.id; }) }));
    DH.previewId = DH.scene(data.previewId) ? data.previewId : DH.scenes[0].id; DH.programId = DH.scene(data.programId) ? data.programId : DH.scenes[0].id;
  } else {
    DH.scenes = DH.DEFAULT_SCENES.map((n, i) => ({ id: 'scene' + (i + 1), name: n, sources: [] }));
    DH.programId = 'scene1'; DH.previewId = 'scene2';
  }
  [DH.W, DH.H] = DH.dims();
};

// ---------- dialogs ----------
DH.modal = (title, build, buttons = ['OK', 'Cancel']) => new Promise(resolve => {
  const d = $('modal'); let done = false; const finish = r => { if (done) return; done = true; if (d.open) d.close(); resolve(r); };
  $('modalTitle').textContent = title; const body = $('modalBody'); body.replaceChildren();
  const getValue = build(body) || (() => null);
  const bar = $('modalButtons'); bar.replaceChildren();
  buttons.forEach((label, i) => { const b = DH.el('button', label); if (i === 0) b.classList.add('primary'); b.onclick = () => finish({ button: label, value: getValue() }); bar.append(b); });
  d.oncancel = () => finish({ button: null, value: null }); d.showModal();
});
DH.ask = async (title, label, value = '') => { let input; const r = await DH.modal(title, body => { input = DH.el('input', '', { value }); input.style.width = '100%'; body.append(DH.el('label', label), input); setTimeout(() => input.focus(), 30); return () => input.value; }); return r.button === 'OK' ? r.value : null; };
DH.choose = async (title, items, withThumb) => {
  let sel = items.length ? items[0].id : null;
  const r = await DH.modal(title, body => { items.forEach((it, i) => { const row = DH.el('label'); row.className = 'pick'; const radio = DH.el('input', '', { type: 'radio', name: 'pick', checked: i === 0 }); radio.onchange = () => { sel = it.id; }; row.append(radio); if (withThumb && it.thumb) { const img = DH.el('img'); img.src = it.thumb; row.append(img); } row.append(DH.el('span', it.label)); body.append(row); }); return () => sel; });
  return r.button === 'OK' ? r.value : null;
};
