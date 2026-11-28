'use strict';
const fileUrl = p => { let v = String(p).replace(/\\/g, '/'); if (/^[A-Za-z]:/.test(v)) v = '/' + v; return 'file://' + encodeURI(v).replace(/#/g, '%23'); };
const mediaUrl = p => (window.studio && window.studio.mediaUrl) ? window.studio.mediaUrl(p) : fileUrl(p);
const LABEL = { camera: 'CAMERA', screen: 'SCREEN', mic: 'MIC', desktop: 'DESKTOP AUDIO', image: 'IMAGE', video: 'VIDEO', deck: 'IMAGE DECK', text: 'TEXT', color: 'COLOUR', scripture: 'SCRIPTURE', lyrics: 'LYRICS', lower: 'LOWER THIRD', countdown: 'COUNTDOWN', slide: 'SLIDE', logo: 'CHURCH LOGO', clock: 'CLOCK', graphic: 'GRAPHIC' };

DH.cleanupSource = src => {
  const rt = src.rt || {};
  if (rt.stream) rt.stream.getTracks().forEach(t => { try { t.stop(); } catch {} });
  if (rt.audioItem) DH.removeAudioItem(rt.audioItem);
  if (rt.video) { try { rt.video.pause(); rt.video.removeAttribute('src'); rt.video.srcObject = null; rt.video.load(); } catch {} }
  src.rt = {};
};
const makeVideoEl = () => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.crossOrigin = 'anonymous'; return v; };
const loadImage = url => new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => rej(new Error('Image could not be loaded')); i.src = url; });
const watchTracks = src => (src.rt.stream ? src.rt.stream.getTracks() : []).forEach(t => t.addEventListener('ended', () => { src.rt.offline = true; DH.log(`${src.name} disconnected. DestinyHub will keep trying to reconnect it.`); DH.drawSources(); }));

async function resolveDevice(src) {
  if (!src.deviceId) return {};
  try { const kind = src.type === 'camera' ? 'videoinput' : 'audioinput'; const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === kind);
    if (list.some(d => d.deviceId === src.deviceId)) return { deviceId: { exact: src.deviceId } };
    const byName = list.find(d => d.label && d.label === src.name) || list.find(d => d.deviceId !== 'communications');
    if (byName) { src.deviceId = byName.deviceId; return { deviceId: { exact: byName.deviceId } }; } } catch {}
  return {};
}
DH.acquire = async src => {
  DH.cleanupSource(src); const fps = DH.settings.fps; const dev = ['camera', 'mic'].includes(src.type) ? await resolveDevice(src) : {};
  if (src.type === 'camera') {
    src.rt.stream = await navigator.mediaDevices.getUserMedia({ video: { ...dev, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: fps, max: fps } }, audio: false });
    const v = src.rt.video = makeVideoEl(); v.srcObject = src.rt.stream; await v.play();
  } else if (src.type === 'screen') {
    src.rt.stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: fps, max: fps } }, audio: false });
    const v = src.rt.video = makeVideoEl(); v.srcObject = src.rt.stream; await v.play();
  } else if (src.type === 'mic') {
    src.rt.stream = await navigator.mediaDevices.getUserMedia({ audio: { ...dev, echoCancellation: false, noiseSuppression: true, autoGainControl: false, channelCount: 2 }, video: false });
    await DH.resumeAudio(); src.rt.audioItem = DH.makeAudioItem(src, DH.audio.ctx.createMediaStreamSource(new MediaStream(src.rt.stream.getAudioTracks())), src.name);
  } else if (src.type === 'desktop') {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    if (!s.getAudioTracks().length) { s.getTracks().forEach(t => t.stop()); throw new Error('This system did not provide desktop audio.'); }
    s.getVideoTracks().forEach(t => t.stop()); src.rt.stream = new MediaStream(s.getAudioTracks());
    await DH.resumeAudio(); src.rt.audioItem = DH.makeAudioItem(src, DH.audio.ctx.createMediaStreamSource(src.rt.stream), src.name);
  }
  src.rt.offline = false; watchTracks(src);
};
DH.loadMedia = async src => {
  DH.cleanupSource(src);
  if (window.studio && window.studio.allowMedia) await window.studio.allowMedia(src.type === 'deck' ? src.paths : [src.path]);
  if (src.type === 'image') src.rt.image = await loadImage(mediaUrl(src.path));
  else if (src.type === 'deck') { src.rt.images = []; src.rt.images[src.index || 0] = await loadImage(mediaUrl(src.paths[src.index || 0])); }
  else if (src.type === 'video') {
    const v = src.rt.video = makeVideoEl(); v.muted = false; v.loop = src.loop !== false; v.src = mediaUrl(src.path);
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('Video could not be loaded')); });
    await DH.resumeAudio(); src.rt.audioItem = DH.makeAudioItem(src, DH.audio.ctx.createMediaElementSource(v), src.name);
    v.pause(); DH.updateAudioGates();
  }
  src.rt.offline = false;
};
DH.deckStep = async (src, d) => {
  if (!src.paths.length) return; src.index = (src.index + d + src.paths.length) % src.paths.length; DH.save();
  src.rt.images = src.rt.images || []; if (!src.rt.images[src.index]) { try { src.rt.images[src.index] = await loadImage(mediaUrl(src.paths[src.index])); } catch (e) { DH.log('Slide could not be loaded: ' + e.message); } }
  const next = (src.index + 1) % src.paths.length; if (!src.rt.images[next]) loadImage(mediaUrl(src.paths[next])).then(i => { src.rt.images[next] = i; }).catch(() => {});
  DH.drawSources();
};
DH.restoreSource = async src => {
  try {
    if (['camera', 'mic'].includes(src.type)) await DH.acquire(src);
    else if (['image', 'video', 'deck'].includes(src.type)) { if (src.type === 'deck' ? src.paths.length : src.path) await DH.loadMedia(src); }
    else if (['screen', 'desktop'].includes(src.type)) src.rt.offline = true; // needs the user to choose again
  } catch (e) { src.rt.offline = true; DH.log(`${src.name}: ${e.message}`); }
};
DH.restoreAll = async () => { for (const s of DH.sources.values()) await DH.restoreSource(s); DH.drawSources(); DH.drawMixer(); DH.updateAudioGates(); };
DH.retryOffline = async () => {
  for (const s of DH.sources.values()) if (s.rt && s.rt.offline && ['camera', 'mic'].includes(s.type)) { try { await DH.acquire(s); DH.log(`${s.name} reconnected.`); DH.drawSources(); DH.drawMixer(); } catch {} }
};

async function pickDevice(kind) {
  const t = await navigator.mediaDevices.getUserMedia(kind === 'videoinput' ? { video: true } : { audio: true }); t.getTracks().forEach(x => x.stop());
  const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === kind && d.deviceId !== 'communications');
  if (!list.length) throw new Error('No device found.'); if (list.length === 1) return { id: list[0].deviceId, label: list[0].label };
  const id = await DH.choose(kind === 'videoinput' ? 'Choose camera' : 'Choose microphone', list.map((d, i) => ({ id: d.deviceId, label: d.label || `Device ${i + 1}` })));
  if (!id) return null; return { id, label: list.find(d => d.deviceId === id).label };
}
async function pickCapture(audio) {
  if (!(window.studio && window.studio.listCaptureSources)) return true;
  const list = await window.studio.listCaptureSources();
  const id = await DH.choose(audio ? 'Choose the screen whose sound to capture' : 'Choose a screen or window to capture', list.map(s => ({ id: s.id, label: `${s.type === 'screen' ? 'Screen' : 'Window'}: ${s.name}`, thumb: s.thumb })), true);
  if (!id) return false; await window.studio.selectCapture(id, audio); return true;
}

DH.addSource = async type => {
  const scene = DH.preview(); if (!scene) { DH.log('Select a scene first.'); return; }
  try {
    await DH.resumeAudio(); let src;
    if (type === 'camera') { const d = await pickDevice('videoinput'); if (!d) return; src = DH.makeSource('camera', { name: d.label || 'Church Camera', deviceId: d.id }); await DH.acquire(src); }
    else if (type === 'mic') { const d = await pickDevice('audioinput'); if (!d) return; src = DH.makeSource('mic', { name: d.label || 'Microphone', deviceId: d.id }); await DH.acquire(src); }
    else if (type === 'screen') { if (!await pickCapture(false)) return; src = DH.makeSource('screen', { name: 'Screen Capture' }); await DH.acquire(src); }
    else if (type === 'desktop') { if (!await pickCapture(true)) return; src = DH.makeSource('desktop', { name: 'Desktop Audio' }); await DH.acquire(src); }
    else if (type === 'image') { const p = await window.studio.chooseMedia('image'); if (!p) return; src = DH.makeSource('image', { name: 'Image', path: p }); await DH.loadMedia(src); }
    else if (type === 'video') { const p = await window.studio.chooseMedia('video'); if (!p) return; src = DH.makeSource('video', { name: 'Video', path: p }); await DH.loadMedia(src); }
    else if (type === 'deck') { const p = await window.studio.chooseMedia('image', true); if (!p || !p.length) return; src = DH.makeSource('deck', { name: `Image Deck (${p.length})`, paths: p }); await DH.loadMedia(src); }
    else if (type === 'text') { const t = await DH.ask('Text caption', 'Text to display', 'Welcome to DestinyHub Church'); if (!t) return; src = DH.makeSource('text', { name: 'Text', text: t }); }
    else if (type === 'color') { src = DH.makeSource('color', { name: 'Background', color: '#000000' }); }
    else if (type === 'graphic') { DH.openGraphicsEditor(null); return; }
    else if (type === 'logo') { src = DH.makeSource('logo', { name: 'Church Logo' }); }
    else if (type === 'clock') { src = DH.makeSource('clock', { name: 'Clock' }); }
    if (!src) return;
    scene.sources.push(src.id); DH.sources.set(src.id, src); DH.save(); DH.drawSources(); DH.drawMixer(); DH.updateAudioGates(); DH.log(`${src.name} added to ${scene.name}.`);
  } catch (e) { DH.log(`Could not add ${type}: ${e.message}`); }
};
DH.removeSource = src => {
  if (src.locked) { DH.log(`${src.name} is locked. Unlock it first.`); return; }
  const sc = DH.sceneOf(src.id); if (sc) sc.sources = sc.sources.filter(id => id !== src.id);
  DH.cleanupSource(src); DH.sources.delete(src.id); DH.save(); DH.drawSources(); DH.drawMixer();
};
DH.moveSource = (src, d) => { if (src.locked) return; const sc = DH.sceneOf(src.id); if (!sc) return; const i = sc.sources.indexOf(src.id), j = i + d; if (j < 0 || j >= sc.sources.length) return; [sc.sources[i], sc.sources[j]] = [sc.sources[j], sc.sources[i]]; DH.save(); DH.drawSources(); };

DH.editProperties = async src => {
  if (src.type === 'graphic') { DH.openGraphicsEditor(src); return; }
  const inputs = {};
  const r = await DH.modal(`Properties — ${src.name}`, body => {
    const g = DH.el('div'); g.className = 'formgrid'; body.append(g);
    const add = (key, label, val, type = 'number', extra = {}) => { const i = DH.el('input', '', { type, value: val, ...extra }); inputs[key] = i; g.append(DH.el('label', label), i); };
    add('name', 'Name', src.name, 'text');
    add('x', 'Left %', Math.round(src.x * 100)); add('y', 'Top %', Math.round(src.y * 100)); add('w', 'Width %', Math.round(src.w * 100)); add('h', 'Height %', Math.round(src.h * 100));
    add('cl', 'Crop left %', Math.round(src.crop.l * 100)); add('ct', 'Crop top %', Math.round(src.crop.t * 100)); add('cr', 'Crop right %', Math.round(src.crop.r * 100)); add('cb', 'Crop bottom %', Math.round(src.crop.b * 100));
    add('opacity', 'Opacity %', Math.round(src.opacity * 100)); add('rot', 'Rotate (degrees)', Math.round(src.rot || 0));
    const fit = DH.el('select'); [['contain', 'Fit (keep proportions)'], ['cover', 'Fill (crop to fit)'], ['stretch', 'Stretch']].forEach(([v, t]) => fit.append(DH.el('option', t, { value: v }))); fit.value = src.fit; inputs.fit = fit; g.append(DH.el('label', 'Scaling'), fit);
    if (src.type === 'text') { add('text', 'Text', src.text, 'text'); add('fontSize', 'Font size', src.fontSize); add('color', 'Colour', src.color, 'color'); }
    if (src.type === 'color') add('color', 'Colour', src.color, 'color');
    if (src.type === 'clock') { add('fontSize', 'Font size', src.fontSize); add('color', 'Colour', src.color, 'color'); const sd = DH.el('input', '', { type: 'checkbox', checked: src.showDate !== false }); inputs.showDate = sd; g.append(DH.el('label', 'Show date'), sd); }
    if (src.type === 'video') { const l = DH.el('input', '', { type: 'checkbox', checked: src.loop !== false }); inputs.loop = l; g.append(DH.el('label', 'Loop'), l); const rl = DH.el('input', '', { type: 'checkbox', checked: src.restartOnLive !== false }); inputs.restartOnLive = rl; g.append(DH.el('label', 'Restart when live'), rl); }
    const presets = DH.el('div'); presets.style.cssText = 'grid-column:1/3;display:flex;gap:6px;flex-wrap:wrap';
    [['Full', 0, 0, 100, 100], ['Left half', 0, 0, 50, 100], ['Right half', 50, 0, 50, 100], ['Picture-in-picture', 70, 66, 28, 30]].forEach(([n, x, y, w, h]) => { const b = DH.el('button', n); b.type = 'button'; b.onclick = () => { inputs.x.value = x; inputs.y.value = y; inputs.w.value = w; inputs.h.value = h; }; presets.append(b); }); g.append(presets);
    return () => true;
  }, ['Apply', 'Cancel']);
  if (r.button !== 'Apply') return;
  const n = (k, a, b) => DH.clamp(Number(inputs[k].value) || 0, a, b);
  src.name = inputs.name.value.trim() || src.name; src.x = n('x', -100, 100) / 100; src.y = n('y', -100, 100) / 100; src.w = Math.max(.01, n('w', 1, 400) / 100); src.h = Math.max(.01, n('h', 1, 400) / 100);
  src.crop = { l: n('cl', 0, 95) / 100, t: n('ct', 0, 95) / 100, r: n('cr', 0, 95) / 100, b: n('cb', 0, 95) / 100 }; src.opacity = n('opacity', 0, 100) / 100; src.rot = n('rot', -360, 360); src.fit = inputs.fit.value;
  if (inputs.showDate) { src.showDate = inputs.showDate.checked; src.fontSize = n('fontSize', 8, 300); src.color = inputs.color.value; }
  else if (inputs.text) { src.text = inputs.text.value; src.fontSize = n('fontSize', 8, 300); src.color = inputs.color.value; }
  else if (inputs.color) src.color = inputs.color.value;
  if (inputs.loop) { src.loop = inputs.loop.checked; src.restartOnLive = inputs.restartOnLive.checked; if (src.rt.video) src.rt.video.loop = src.loop; }
  src._fit = null; DH.save(); DH.drawSources(); DH.drawMixer();
};

DH.selId = null;
DH.selSrc = () => { const sc = DH.preview(); const s = DH.selId && DH.sources.get(DH.selId); return s && sc && sc.sources.includes(s.id) ? s : null; };
DH.select = id => { DH.selId = id; DH.drawSources(); if (DH.updateSel) DH.updateSel(); };
const ICON = { camera: '📷', screen: '🖥', mic: '🎙', desktop: '🔊', image: '🖼', video: '🎞', deck: '🗂', text: 'T', color: '■', scripture: '✝', lyrics: '♪', lower: '▭', countdown: '⏱', slide: '▤', logo: '◉', clock: '🕒', graphic: '🎨' };
DH.drawSources = () => {
  const box = $('sourceList'); box.replaceChildren(); const scene = DH.preview();
  if (!scene) { box.textContent = 'Create or select a scene.'; return; }
  const list = DH.srcs(scene); if (!list.length) { box.textContent = 'No sources. Press ＋ ADD for a camera, screen, media, text or logo.'; return; }
  if (DH.selId && !list.some(s => s.id === DH.selId)) DH.selId = null;
  [...list].reverse().forEach(src => {
    const row = DH.el('div'); row.className = 'sourceRow' + (src.rt.offline ? ' offline' : '') + (src.id === DH.selId ? ' sel' : '') + (src.visible === false ? ' hiddenSrc' : ''); row.onclick = () => DH.select(src.id);
    row.append(DH.el('span', ICON[src.type] || '•', { className: 'sicon', title: LABEL[src.type] || src.type }), DH.el('span', src.name + (src.rt.offline ? ' · OFFLINE' : ''), { className: 'sname' }));
    if (src.type === 'deck') { const p = DH.el('button', '◀'); p.onclick = e => { e.stopPropagation(); DH.deckStep(src, -1); }; const n = DH.el('button', '▶'); n.onclick = e => { e.stopPropagation(); DH.deckStep(src, 1); }; row.append(p, DH.el('small', `${(src.index || 0) + 1}/${src.paths.length}`), n); }
    if (src.rt.offline && src.type !== 'text') { const rc = DH.el('button', 'RECONNECT'); rc.onclick = async e => { e.stopPropagation(); try { if (['screen', 'desktop'].includes(src.type)) { if (!await pickCapture(src.type === 'desktop')) return; } await (['image', 'video', 'deck'].includes(src.type) ? DH.loadMedia(src) : DH.acquire(src)); DH.drawSources(); DH.drawMixer(); } catch (er) { DH.log(`${src.name}: ${er.message}`); } }; row.append(rc); }
    const eye = DH.el('button', src.visible === false ? '🚫' : '👁', { title: 'Show / hide', className: 'ico' }); eye.onclick = e => { e.stopPropagation(); src.visible = src.visible === false; DH.save(); DH.updateAudioGates(); DH.drawSources(); };
    const lk = DH.el('button', src.locked ? '🔒' : '🔓', { title: 'Lock / unlock', className: 'ico' }); lk.onclick = e => { e.stopPropagation(); src.locked = !src.locked; DH.save(); DH.drawSources(); DH.updateSel && DH.updateSel(); };
    row.append(eye, lk); box.append(row);
  });
};
$('srcRemove').onclick = () => { const s = DH.selSrc(); if (!s) { DH.log('Select a source first.'); return; } DH.removeSource(s); };
$('srcProps').onclick = () => { const s = DH.selSrc(); if (!s) { DH.log('Select a source first.'); return; } if (s.locked) DH.log(`${s.name} is locked. Unlock it first.`); else DH.editProperties(s); };
$('srcDup').onclick = () => { const s = DH.selSrc(); if (!s) { DH.log('Select a source first.'); return; } DH.duplicateSource(s); };
$('srcUp').onclick = () => { const s = DH.selSrc(); if (s) DH.moveSource(s, 1); }; $('srcDown').onclick = () => { const s = DH.selSrc(); if (s) DH.moveSource(s, -1); };
DH.sourceTypes = [['camera', '📷  Camera (webcam / USB / capture card)'], ['screen', '🖥  Screen or window capture'], ['mic', '🎙  Microphone'], ['desktop', '🔊  Desktop audio'], ['image', '🖼  Image'], ['video', '🎞  Video file'], ['deck', '🗂  Image deck (slides)'], ['text', 'T  Text'], ['color', '■  Colour / background'], ['logo', '◉  Church logo'], ['clock', '🕒  Clock and date'], ['graphic', '🎨  Graphic / lower third (opens Graphics Editor)']];
$('addSource').onclick = async () => { const t = await DH.choose('Add a source to this scene', DH.sourceTypes.map(([id, label]) => ({ id, label }))); if (t) DH.addSource(t); };

// ---------- scenes ----------
DH.drawScenes = () => {
  const box = $('sceneList'); box.replaceChildren();
  DH.scenes.forEach(scene => {
    const b = DH.el('button'); b.className = 'scene' + (scene.id === DH.previewId ? ' selected' : '') + (scene.id === DH.programId ? ' onair' : '');
    b.append(DH.el('b', scene.name), DH.el('small', scene.id === DH.programId ? 'ON AIR' : scene.id === DH.previewId ? 'PREVIEW' : 'SELECT'));
    b.onclick = () => { DH.previewId = scene.id; DH.drawScenes(); DH.drawSources(); DH.save(); }; box.append(b);
  });
  $('previewName').textContent = DH.preview()?.name || '—'; $('programName').textContent = DH.program()?.name || '—';
};
DH.newScene = async () => { const n = await DH.ask('New scene', 'Scene name', 'New Scene'); if (!n || !n.trim()) return; const s = { id: DH.uid(), name: n.trim(), sources: [] }; DH.scenes.push(s); DH.previewId = s.id; DH.save(); DH.drawScenes(); DH.drawSources(); DH.log(`Scene created: ${s.name}`); };
DH.renameScene = async () => { const s = DH.preview(); if (!s) return; const n = await DH.ask('Rename scene', 'Scene name', s.name); if (!n || !n.trim()) return; s.name = n.trim(); DH.save(); DH.drawScenes(); };
DH.deleteScene = () => {
  const s = DH.preview(); if (!s) return;
  if (DH.scenes.length < 2) { DH.log('At least one scene must remain.'); return; }
  if (s.id === DH.programId) { DH.log('That scene is ON AIR. Take another scene live first.'); return; }
  DH.srcs(s).forEach(x => { DH.cleanupSource(x); DH.sources.delete(x.id); }); DH.scenes = DH.scenes.filter(x => x.id !== s.id); DH.previewId = DH.programId; DH.save(); DH.drawScenes(); DH.drawSources(); DH.drawMixer(); DH.log(`Scene deleted: ${s.name}`);
};
DH.moveScene = d => { const i = DH.scenes.findIndex(s => s.id === DH.previewId), j = i + d; if (i < 0 || j < 0 || j >= DH.scenes.length) return; [DH.scenes[i], DH.scenes[j]] = [DH.scenes[j], DH.scenes[i]]; DH.save(); DH.drawScenes(); };
