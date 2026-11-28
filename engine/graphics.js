'use strict';
// DestinyHub Graphics Editor: layered designs (text, shapes, images, logo) with in-animations and a timeline.
// A design is drawn by DH.drawDesign() both here and by the broadcast renderer (graphic sources).
(() => {
  const FONTS = ['Segoe UI', 'Arial', 'Georgia', 'Impact', 'Trebuchet MS', 'Verdana', 'Tahoma', 'Times New Roman', 'Courier New'];
  const ANIMS = [['none', 'None (always visible)'], ['fade', 'Fade in'], ['slideLeft', 'Slide in from left'], ['slideRight', 'Slide in from right'], ['slideUp', 'Slide up'], ['slideDown', 'Slide down'], ['scale', 'Zoom in'], ['wipe', 'Wipe left to right']];
  const ORANGE = '#f15a24';
  const clone = o => JSON.parse(JSON.stringify(o));
  const uid = () => Math.random().toString(36).slice(2, 10);
  const ease = p => 1 - Math.pow(1 - p, 3);

  // ---------- image cache ----------
  const imgs = new Map();
  DH.gfxImage = path => { if (imgs.has(path)) { const e = imgs.get(path); return e.ok ? e.img : null; } const img = new Image(); img.crossOrigin = 'anonymous'; const e = { img, ok: false }; imgs.set(path, e); img.onload = () => { e.ok = true; }; img.onerror = () => { e.err = true; }; try { img.src = mediaUrl(path); } catch { e.err = true; } return null; };

  // ---------- drawing ----------
  function animState(a, t) {
    const id = { alpha: 1, dx: 0, dy: 0, sc: 1, clip: 1 }; if (!a || a.type === 'none' || t === Infinity || t == null) return id;
    const start = a.start || 0, dur = Math.max(1, a.dur || 500); if (t < start) return { ...id, alpha: 0 }; if (t >= start + dur) return id;
    const p = ease((t - start) / dur), r = { ...id, alpha: p };
    if (a.type === 'slideLeft') r.dx = -(1 - p) * 420; else if (a.type === 'slideRight') r.dx = (1 - p) * 420; else if (a.type === 'slideUp') r.dy = (1 - p) * 140; else if (a.type === 'slideDown') r.dy = -(1 - p) * 140;
    else if (a.type === 'scale') r.sc = .6 + .4 * p; else if (a.type === 'wipe') { r.alpha = 1; r.clip = p; }
    return r;
  }
  function wrapLines(ctx, text, maxW) {
    const out = []; String(text || '').split('\n').forEach(par => { let line = ''; par.split(/\s+/).filter(Boolean).forEach(w => { const test = line ? line + ' ' + w : w; if (line && ctx.measureText(test).width > maxW) { out.push(line); line = w; } else line = test; }); out.push(line); }); return out;
  }
  function drawLayer(ctx, L) {
    const w = L.w, h = L.h;
    if (L.type === 'rect') {
      ctx.beginPath(); const r = Math.min(L.radius || 0, w / 2, h / 2); if (r > 0 && ctx.roundRect) ctx.roundRect(0, 0, w, h, r); else ctx.rect(0, 0, w, h);
      if (L.fill && L.fill !== 'none') { ctx.fillStyle = L.fill; ctx.fill(); } if ((L.strokeW || 0) > 0) { ctx.strokeStyle = L.stroke || '#fff'; ctx.lineWidth = L.strokeW; ctx.stroke(); }
    } else if (L.type === 'text') {
      if (L.fill && L.fill !== 'none') { ctx.fillStyle = L.fill; ctx.fillRect(0, 0, w, h); }
      const size = L.size || 48, pad = L.pad ?? 8; ctx.font = `${L.italic ? 'italic ' : ''}${L.bold ? 700 : 400} ${size}px "${L.font || 'Segoe UI'}", Arial, sans-serif`; ctx.fillStyle = L.color || '#fff'; ctx.textBaseline = 'top';
      const lines = wrapLines(ctx, L.text, Math.max(10, w - pad * 2)), lh = size * (L.lh || 1.2), total = lines.length * lh; const ty = L.valign === 'bottom' ? h - pad - total : L.valign === 'top' ? pad : (h - total) / 2;
      ctx.textAlign = L.align || 'left'; const tx = L.align === 'center' ? w / 2 : L.align === 'right' ? w - pad : pad;
      if (L.shadow) { ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = size * .15; ctx.shadowOffsetY = size * .05; }
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); lines.forEach((ln, i) => ctx.fillText(ln, tx, ty + i * lh)); ctx.restore();
    } else if (L.type === 'image' || L.type === 'logo') {
      const img = L.type === 'logo' ? DH.logoImage() : (L.path ? DH.gfxImage(L.path) : null); if (!img || !img.naturalWidth) { if (L.type === 'image') { ctx.strokeStyle = '#777'; ctx.setLineDash([8, 8]); ctx.strokeRect(0, 0, w, h); ctx.setLineDash([]); } return; }
      const k = L.fit === 'cover' ? Math.max(w / img.naturalWidth, h / img.naturalHeight) : L.fit === 'stretch' ? 0 : Math.min(w / img.naturalWidth, h / img.naturalHeight);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); if (k === 0) ctx.drawImage(img, 0, 0, w, h); else { const dw = img.naturalWidth * k, dh = img.naturalHeight * k; ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh); } ctx.restore();
    }
  }
  DH.drawDesign = (ctx, d, x, y, w, h, t) => {
    if (!d || !d.layers) return; ctx.save(); ctx.translate(x, y); ctx.scale(w / d.w, h / d.h);
    d.layers.forEach(L => {
      if (L.visible === false) return; const a = animState(L.anim, t); if (a.alpha <= 0) return;
      ctx.save(); ctx.globalAlpha *= (L.opacity ?? 1) * a.alpha; ctx.translate(L.x + L.w / 2 + a.dx, L.y + L.h / 2 + a.dy); ctx.rotate((L.rot || 0) * Math.PI / 180); ctx.scale(a.sc, a.sc); ctx.translate(-L.w / 2, -L.h / 2);
      if (a.clip < 1) { ctx.beginPath(); ctx.rect(0, 0, L.w * a.clip, L.h); ctx.clip(); } drawLayer(ctx, L); ctx.restore();
    }); ctx.restore();
  };

  // ---------- templates ----------
  const T = (type, name, o) => ({ id: uid(), type, name, x: 0, y: 0, w: 400, h: 100, rot: 0, opacity: 1, visible: true, locked: false, anim: { type: 'none', start: 0, dur: 500 }, ...o });
  const txt = (name, text, o) => T('text', name, { text, font: 'Segoe UI', size: 48, bold: true, italic: false, color: '#ffffff', align: 'left', valign: 'middle', lh: 1.2, pad: 8, fill: 'none', shadow: false, ...o });
  const rect = (name, o) => T('rect', name, { fill: '#111111', stroke: '#ffffff', strokeW: 0, radius: 0, ...o });
  const TEMPLATES = {
    'Blank': () => [],
    'Lower third — name & title': () => [rect('Plate', { x: 120, y: 800, w: 980, h: 160, fill: '#0b0b0b', anim: { type: 'slideLeft', start: 0, dur: 450 } }), rect('Orange accent', { x: 120, y: 800, w: 16, h: 160, fill: ORANGE, anim: { type: 'wipe', start: 100, dur: 400 } }), txt('Name', 'PASTOR NAME', { x: 160, y: 808, w: 920, h: 84, size: 60, anim: { type: 'fade', start: 350, dur: 400 } }), txt('Title', 'Senior Pastor · DestinyHub Church', { x: 160, y: 890, w: 920, h: 56, size: 30, bold: false, color: ORANGE, anim: { type: 'fade', start: 550, dur: 400 } })],
    'Scripture reference banner': () => [rect('Bar', { x: 0, y: 940, w: 1920, h: 140, fill: '#0b0b0bdd', anim: { type: 'slideUp', start: 0, dur: 400 } }), rect('Accent', { x: 0, y: 940, w: 1920, h: 8, fill: ORANGE, anim: { type: 'wipe', start: 100, dur: 500 } }), txt('Reference', 'JOHN 3:16', { x: 80, y: 960, w: 1760, h: 100, size: 64, align: 'center', color: '#ffffff', anim: { type: 'fade', start: 300, dur: 400 } })],
    'Announcement card': () => [rect('Backdrop', { x: 0, y: 0, w: 1920, h: 1080, fill: '#000000' }), rect('Panel', { x: 260, y: 260, w: 1400, h: 560, fill: '#161616', stroke: ORANGE, strokeW: 6, radius: 24, anim: { type: 'scale', start: 0, dur: 450 } }), txt('Heading', 'ANNOUNCEMENT', { x: 320, y: 300, w: 1280, h: 120, size: 84, align: 'center', color: ORANGE, anim: { type: 'fade', start: 300, dur: 400 } }), txt('Message', 'Youth night this Friday at 6 PM', { x: 320, y: 450, w: 1280, h: 300, size: 60, align: 'center', bold: false, anim: { type: 'fade', start: 500, dur: 400 } })],
    'Church logo bug': () => [T('logo', 'Church logo', { x: 1720, y: 40, w: 150, h: 210, fit: 'contain', anim: { type: 'fade', start: 0, dur: 600 } })],
    'Speaker name (simple)': () => [rect('Plate', { x: 80, y: 880, w: 820, h: 110, fill: ORANGE, radius: 0, anim: { type: 'wipe', start: 0, dur: 400 } }), txt('Name', 'GUEST SPEAKER', { x: 110, y: 890, w: 760, h: 90, size: 54, color: '#000000', anim: { type: 'fade', start: 300, dur: 350 } })]
  };

  // ---------- editor state ----------
  const G = { design: null, target: null, sel: null, undo: [], redo: [], zoom: 1, play: null, lastKey: '', lastKeyAt: 0 };
  DH.gfx = G;
  const newDesign = (tpl = 'Blank') => ({ w: 1920, h: 1080, name: tpl === 'Blank' ? 'New graphic' : tpl.split(' — ')[0], layers: TEMPLATES[tpl]() });
  const layer = id => G.design.layers.find(l => l.id === id);
  const selL = () => G.sel ? layer(G.sel) : null;
  const snap = () => JSON.stringify(G.design);
  function pushUndo(key) { const now = performance.now(); if (key && key === G.lastKey && now - G.lastKeyAt < 900) { G.lastKeyAt = now; return; } G.lastKey = key || ''; G.lastKeyAt = now; G.undo.push(snap()); if (G.undo.length > 80) G.undo.shift(); G.redo = []; }
  function restore(s) { const d = JSON.parse(s); G.design.layers = d.layers; G.design.name = d.name; if (G.sel && !layer(G.sel)) G.sel = null; changed(false); renderAll(); }
  function undo() { if (!G.undo.length) return; G.redo.push(snap()); restore(G.undo.pop()); }
  function redo() { if (!G.redo.length) return; G.undo.push(snap()); restore(G.redo.pop()); }
  function changed(refreshUi = true) { if (G.target) { G.target.design = G.design; G.target._fit = null; } DH.save(); if (refreshUi) renderAll(); }

  const bar = $('gfxBar'), layersBox = $('gfxLayers'), canvas = $('gfxCanvas'), wrapEl = $('gfxWrap'), selBox = $('gfxSel'), propsBox = $('gfxProps'), tlBox = $('gfxTimeline'), banner = $('gfxBanner'), stage = $('gfxStage');
  const ctx = canvas.getContext('2d');
  const btn = (parent, text, fn, o = {}) => { const b = DH.el('button', text, { type: 'button', title: o.title || '' }); if (o.cls) b.className = o.cls; b.onclick = fn; parent.append(b); return b; };

  // ---------- toolbar ----------
  function buildBar() {
    bar.replaceChildren(); const tpl = DH.el('select', '', { title: 'Start from a template' }); tpl.append(DH.el('option', 'Template…', { value: '' })); Object.keys(TEMPLATES).forEach(k => tpl.append(DH.el('option', k, { value: k })));
    tpl.onchange = () => { if (!tpl.value) return; openDesign(newDesign(tpl.value), null); tpl.value = ''; };
    btn(bar, 'NEW', () => openDesign(newDesign('Blank'), null)); bar.append(tpl);
    btn(bar, 'SAVE', saveDesign); btn(bar, 'OPEN', openLibrary); btn(bar, 'IMPORT', importDesign); btn(bar, 'EXPORT JSON', () => download(`${G.design.name}.dhdesign.json`, JSON.stringify({ app: 'DestinyHubDesign', design: G.design }, null, 1)));
    btn(bar, 'EXPORT PNG', exportPng, { title: 'Transparent PNG at 1920×1080' }); bar.append(DH.el('span', '', { className: 'gsep' }));
    btn(bar, '↶ UNDO', undo); btn(bar, '↷ REDO', redo); btn(bar, '－', () => { G.zoom = Math.max(.3, G.zoom - .2); fit(); }); btn(bar, '＋', () => { G.zoom = Math.min(2.5, G.zoom + .2); fit(); }); btn(bar, 'FIT', () => { G.zoom = 1; fit(); });
    bar.append(DH.el('span', '', { className: 'gsep' })); const nm = DH.el('input', '', { value: G.design.name, title: 'Design name', style: 'width:170px' }); nm.oninput = () => { pushUndo('name'); G.design.name = nm.value.slice(0, 60); if (G.target) G.target.name = G.design.name; changed(false); }; bar.append(nm);
    if (!G.target) btn(bar, 'SEND TO PREVIEW ▶', sendToPreview, { cls: 'primary', title: 'Add this graphic as a source in the Preview scene' });
    else btn(bar, 'DONE', () => { G.target = null; banner.hidden = true; buildBar(); DH.drawSources(); }, { cls: 'primary' });
  }
  function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name.replace(/[^\w .-]/g, '_'); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  function exportPng() { const c = document.createElement('canvas'); c.width = G.design.w; c.height = G.design.h; const cx = c.getContext('2d'); try { DH.drawDesign(cx, G.design, 0, 0, c.width, c.height, Infinity); c.toBlob(b => { if (!b) { DH.log('PNG export failed.'); return; } const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = (G.design.name || 'graphic').replace(/[^\w .-]/g, '_') + '.png'; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); DH.pro.toast('PNG exported', 'Transparent background, 1920×1080.'); }, 'image/png'); } catch (e) { DH.log('PNG export failed: ' + e.message); } }
  async function saveDesign() { const n = await DH.ask('Save design', 'Name', G.design.name); if (!n) return; DH.settings.designs = DH.settings.designs || {}; G.design.name = n.slice(0, 60); DH.settings.designs[G.design.name] = clone(G.design); DH.save(); buildBar(); DH.pro.toast('Design saved', G.design.name); }
  async function openLibrary() {
    const lib = DH.settings.designs || {}; const names = Object.keys(lib); if (!names.length) { DH.log('No saved designs yet. Use SAVE first.'); return; }
    const r = await DH.choose('Open a saved design', names.map(n => ({ id: n, label: n }))); if (r && lib[r]) openDesign(clone(lib[r]), null);
  }
  function importDesign() { const f = document.createElement('input'); f.type = 'file'; f.accept = '.json,application/json'; f.onchange = async () => { try { const file = f.files[0]; if (!file || file.size > 5e6) return; const j = JSON.parse(await file.text()); const d = j.design || j; if (!d || !Array.isArray(d.layers)) throw new Error('not a design'); d.w = 1920; d.h = 1080; d.layers.forEach(l => { l.id = l.id || uid(); }); openDesign(d, null); } catch { DH.log('That file is not a DestinyHub design.'); } }; f.click(); }
  function sendToPreview() {
    const sc = DH.preview(); if (!sc) { DH.log('Select a scene first.'); return; } const d = clone(G.design); const s = DH.makeSource('graphic', { name: d.name || 'Graphic', design: d }); DH.sources.set(s.id, s); sc.sources.push(s.id); DH.selId = s.id; DH.save(); DH.drawSources(); DH.log(`Graphic added to Preview scene "${sc.name}". It animates in when the scene goes live.`); DH.pro.toast('Graphic sent to Preview', 'Press TRANSITION to take it live.');
  }

  // ---------- open / banner ----------
  function openDesign(d, target) { G.design = d; G.target = target; G.sel = d.layers.length ? d.layers[d.layers.length - 1].id : null; G.undo = []; G.redo = []; G.play = null; renderAll(); }
  DH.openGraphicsEditor = src => { document.querySelector('#mainTabs [data-pane=paneGfx]').click(); if (src) { if (!src.design) src.design = newDesign('Blank'); openDesign(src.design, src); } else if (!G.design) openDesign(newDesign('Lower third — name & title'), null); else { G.target = null; renderAll(); } };

  // ---------- layers list ----------
  function buildLayers() {
    layersBox.replaceChildren(); const h = DH.el('div'); h.className = 'gh'; h.append('LAYERS'); layersBox.append(h);
    const add = DH.el('div'); add.className = 'gadd';
    btn(add, 'T', () => addLayer(txt('Text', 'New text', { x: 460, y: 440, w: 1000, h: 200, size: 72, align: 'center' })), { title: 'Add text' });
    btn(add, '▭', () => addLayer(rect('Shape', { x: 560, y: 340, w: 800, h: 400, fill: ORANGE })), { title: 'Add rectangle' });
    btn(add, '🖼', async () => { const p = await window.studio.chooseMedia('image'); if (!p) return; await window.studio.allowMedia([p]); addLayer(T('image', p.split(/[\\/]/).pop(), { path: p, x: 560, y: 290, w: 800, h: 500, fit: 'contain' })); }, { title: 'Add image (original file is not changed)' });
    btn(add, '◉', () => addLayer(T('logo', 'Church logo', { x: 810, y: 290, w: 300, h: 420, fit: 'contain' })), { title: 'Add church logo' }); layersBox.append(add);
    const list = DH.el('div'); list.className = 'glist';
    [...G.design.layers].reverse().forEach(L => {
      const row = DH.el('div'); row.className = 'glayer' + (L.id === G.sel ? ' sel' : ''); row.onclick = () => { G.sel = L.id; renderAll(); };
      const ic = { text: 'T', rect: '▭', image: '🖼', logo: '◉' }[L.type]; row.append(DH.el('span', ic, { className: 'sicon' }), DH.el('span', L.name, { className: 'sname' }));
      const eye = DH.el('button', L.visible === false ? '🚫' : '👁', { className: 'ico', title: 'Show / hide' }); eye.onclick = e => { e.stopPropagation(); pushUndo(); L.visible = L.visible === false; changed(); };
      const lk = DH.el('button', L.locked ? '🔒' : '🔓', { className: 'ico', title: 'Lock / unlock' }); lk.onclick = e => { e.stopPropagation(); pushUndo(); L.locked = !L.locked; changed(); }; row.append(eye, lk); list.append(row);
    }); layersBox.append(list);
    const bb = DH.el('div'); bb.className = 'dockbar';
    btn(bb, 'DUPLICATE', () => { const L = selL(); if (!L) return; pushUndo(); const c = { ...clone(L), id: uid(), name: L.name + ' copy', x: L.x + 30, y: L.y + 30, locked: false }; G.design.layers.splice(G.design.layers.indexOf(L) + 1, 0, c); G.sel = c.id; changed(); });
    btn(bb, 'DELETE', () => { const L = selL(); if (!L) return; if (L.locked) { DH.log('Layer is locked.'); return; } pushUndo(); G.design.layers.splice(G.design.layers.indexOf(L), 1); G.sel = null; changed(); });
    btn(bb, '▲', () => moveLayer(1), { title: 'Bring forward' }); btn(bb, '▼', () => moveLayer(-1), { title: 'Send backward' }); layersBox.append(bb);
  }
  function addLayer(L) { pushUndo(); G.design.layers.push(L); G.sel = L.id; changed(); }
  function moveLayer(d) { const L = selL(); if (!L) return; const a = G.design.layers, i = a.indexOf(L), j = i + d; if (j < 0 || j >= a.length) return; pushUndo(); [a[i], a[j]] = [a[j], a[i]]; changed(); }

  // ---------- properties ----------
  function buildProps() {
    propsBox.replaceChildren(); const h = DH.el('div'); h.className = 'gh'; h.append('LAYER PROPERTIES'); propsBox.append(h); const L = selL();
    if (!L) { propsBox.append(DH.el('p', 'Select a layer (click it on the canvas or in the list).', { className: 'gnote' })); return; }
    const g = DH.el('div'); g.className = 'gprops'; propsBox.append(g);
    const row = (label, el) => { g.append(DH.el('label', label), el); return el; };
    const num = (key, label, min, max, step = 1, obj = L) => { const i = DH.el('input', '', { type: 'number', value: Math.round((obj[key] ?? 0) * 100) / 100, min, max, step }); i.oninput = () => { pushUndo('n' + key); obj[key] = DH.clamp(Number(i.value) || 0, min, max); changed(false); drawEditor(); updateSel(); buildTimeline(); }; return row(label, i); };
    const text = (key, label, obj = L) => { const i = DH.el('input', '', { value: obj[key] ?? '' }); i.oninput = () => { pushUndo('t' + key); obj[key] = i.value; changed(false); if (key === 'name') buildLayers(); drawEditor(); }; return row(label, i); };
    const color = (key, label, allowNone) => { const w = DH.el('span'); const i = DH.el('input', '', { type: 'color', value: /^#[0-9a-f]{6}/i.test(L[key]) ? L[key].slice(0, 7) : '#000000' }); i.oninput = () => { pushUndo('c' + key); L[key] = i.value; changed(false); drawEditor(); }; w.append(i); if (allowNone) { const n = DH.el('button', 'NONE', { type: 'button' }); n.onclick = () => { pushUndo(); L[key] = 'none'; changed(); }; w.append(n); } row(label, w); };
    const sel = (key, label, opts, obj = L, after) => { const s = DH.el('select'); opts.forEach(([v, t]) => s.append(DH.el('option', t, { value: v }))); s.value = obj[key] ?? opts[0][0]; s.onchange = () => { pushUndo(); obj[key] = s.value; changed(); if (after) after(); }; return row(label, s); };
    const chk = (key, label) => { const c = DH.el('input', '', { type: 'checkbox', checked: !!L[key] }); c.onchange = () => { pushUndo(); L[key] = c.checked; changed(false); drawEditor(); }; row(label, c); };
    text('name', 'Name');
    if (L.type === 'text') { const ta = DH.el('textarea', '', { rows: 3, value: L.text || '' }); ta.oninput = () => { pushUndo('text'); L.text = ta.value; changed(false); drawEditor(); }; row('Text', ta); sel('font', 'Font', FONTS.map(f => [f, f])); num('size', 'Font size', 8, 400); chk('bold', 'Bold'); chk('italic', 'Italic'); color('color', 'Text colour'); sel('align', 'Align', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]); sel('valign', 'Vertical', [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']]); num('lh', 'Line height', .8, 3, .05); num('pad', 'Padding', 0, 200); color('fill', 'Background', true); chk('shadow', 'Shadow'); }
    if (L.type === 'rect') { color('fill', 'Fill', true); color('stroke', 'Border'); num('strokeW', 'Border width', 0, 100); num('radius', 'Corner radius', 0, 500); }
    if (L.type === 'image' || L.type === 'logo') { sel('fit', 'Fit', [['contain', 'Fit inside'], ['cover', 'Fill (crop)'], ['stretch', 'Stretch']]); if (L.type === 'image') { const b = DH.el('button', 'CHANGE IMAGE', { type: 'button' }); b.onclick = async () => { const p = await window.studio.chooseMedia('image'); if (!p) return; await window.studio.allowMedia([p]); pushUndo(); L.path = p; changed(); }; row('Image', b); } }
    num('x', 'X', -4000, 6000); num('y', 'Y', -4000, 6000); num('w', 'Width', 4, 8000); num('h', 'Height', 4, 8000); num('rot', 'Rotate °', -360, 360); const op = DH.el('input', '', { type: 'range', min: 0, max: 100, value: Math.round((L.opacity ?? 1) * 100) }); op.oninput = () => { pushUndo('op'); L.opacity = op.value / 100; changed(false); drawEditor(); }; row('Opacity', op);
    const al = DH.el('div'); al.className = 'galign'; [['⇤', 'Left', () => { L.x = 0; }], ['↔', 'Centre', () => { L.x = (G.design.w - L.w) / 2; }], ['⇥', 'Right', () => { L.x = G.design.w - L.w; }], ['⤒', 'Top', () => { L.y = 0; }], ['↕', 'Middle', () => { L.y = (G.design.h - L.h) / 2; }], ['⤓', 'Bottom', () => { L.y = G.design.h - L.h; }]].forEach(([i, t, f]) => btn(al, i, () => { pushUndo(); f(); changed(); }, { title: 'Align ' + t })); row('Align to canvas', al);
    g.append(DH.el('h5', 'ANIMATION (when it goes live)', { className: 'gsub' })); L.anim = L.anim || { type: 'none', start: 0, dur: 500 }; sel('type', 'Animation', ANIMS, L.anim, buildTimeline); num('start', 'Start (ms)', 0, 20000, 50, L.anim); num('dur', 'Duration (ms)', 50, 10000, 50, L.anim);
  }

  // ---------- timeline ----------
  const totalMs = () => Math.max(1000, ...G.design.layers.map(l => (l.anim && l.anim.type !== 'none') ? (l.anim.start || 0) + (l.anim.dur || 0) : 0)) + 500;
  function buildTimeline() {
    tlBox.replaceChildren(); const head = DH.el('div'); head.className = 'tlhead';
    btn(head, G.play ? '■ STOP' : '▶ PLAY ANIMATION', () => { G.play = G.play ? null : { t0: performance.now() }; buildTimeline(); }, { cls: 'primary', title: 'Preview how the graphic animates when it goes live' });
    head.append(DH.el('span', `Total ${(totalMs() / 1000).toFixed(2)} s`, { id: 'tlTime', className: 'gnote' }), DH.el('span', 'Drag a bar to change its start · drag its right edge to change its length. The graphic stays on screen after the animation ends.', { className: 'gnote' })); tlBox.append(head);
    const tot = totalMs(); const rows = DH.el('div'); rows.className = 'tlrows'; const ruler = DH.el('div'); ruler.className = 'tlruler'; for (let ms = 0; ms <= tot; ms += 500) { const t = DH.el('span', (ms / 1000).toFixed(1) + 's'); t.style.left = ms / tot * 100 + '%'; ruler.append(t); } rows.append(DH.el('div', '', { className: 'tlname' }), ruler);
    const ph = DH.el('div', '', { className: 'tlplay' }); ph.hidden = !G.play;
    [...G.design.layers].reverse().forEach(L => {
      const nm = DH.el('div', L.name, { className: 'tlname' + (L.id === G.sel ? ' sel' : '') }); nm.onclick = () => { G.sel = L.id; renderAll(); }; const track = DH.el('div'); track.className = 'tltrack';
      const a = L.anim; if (a && a.type !== 'none') { const b = DH.el('div'); b.className = 'tlbar' + (L.id === G.sel ? ' sel' : ''); b.style.left = (a.start || 0) / tot * 100 + '%'; b.style.width = Math.max(1.5, (a.dur || 0) / tot * 100) + '%'; b.title = `${a.type}: ${a.start || 0} ms → ${(a.start || 0) + (a.dur || 0)} ms`; const hd = DH.el('i'); b.append(hd);
        const drag = (mode) => e => { e.preventDefault(); e.stopPropagation(); G.sel = L.id; const rect = track.getBoundingClientRect(), s0 = a.start || 0, d0 = a.dur || 0, x0 = e.clientX; pushUndo(); const mv = ev => { const dms = Math.round((ev.clientX - x0) / rect.width * tot / 50) * 50; if (mode === 'move') a.start = Math.max(0, s0 + dms); else a.dur = Math.max(50, d0 + dms); b.style.left = a.start / tot * 100 + '%'; b.style.width = Math.max(1.5, a.dur / tot * 100) + '%'; }; const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); changed(); }; document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); };
        b.onpointerdown = drag('move'); hd.onpointerdown = drag('size'); track.append(b); } else track.append(DH.el('span', 'always visible', { className: 'tlnone' }));
      track.onclick = () => { G.sel = L.id; renderAll(); }; rows.append(nm, track);
    }); const wrap = DH.el('div'); wrap.className = 'tlwrap'; wrap.append(rows); tlBox.append(wrap); rows.append(ph); tlBox._ph = ph; tlBox._tot = tot;
  }

  // ---------- canvas drawing + selection ----------
  function drawEditor() {
    if (!G.design) return; ctx.save(); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = '#1b1b1b'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const sz = 40; ctx.fillStyle = '#242424'; for (let y = 0; y < canvas.height; y += sz) for (let x = (y / sz) % 2 ? 0 : sz; x < canvas.width; x += sz * 2) ctx.fillRect(x, y, sz, sz);
    const t = G.play ? performance.now() - G.play.t0 : Infinity; DH.drawDesign(ctx, G.design, 0, 0, canvas.width, canvas.height, t);
    ctx.strokeStyle = 'rgba(241,90,36,.35)'; ctx.lineWidth = 2; ctx.setLineDash([14, 10]); ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2); ctx.beginPath(); ctx.moveTo(canvas.width / 2, 0); ctx.lineTo(canvas.width / 2, canvas.height); ctx.moveTo(0, canvas.height / 2); ctx.lineTo(canvas.width, canvas.height / 2); ctx.stroke(); ctx.restore();
    if (G.play) { const tot = tlBox._tot || 1000, el = performance.now() - G.play.t0; if (el > tot) { G.play = null; buildTimeline(); } else if (tlBox._ph) { tlBox._ph.hidden = false; tlBox._ph.style.left = `calc(var(--tlname) + (100% - var(--tlname)) * ${el / tot})`; } }
  }
  function fit() { const w = Math.max(300, stage.clientWidth - 24); const maxH = Math.max(200, stage.clientHeight - 24); const base = Math.min(w, maxH * 16 / 9); wrapEl.style.width = Math.round(base * G.zoom) + 'px'; updateSel(); }
  function updateSel() {
    const L = selL(); if (!L || L.visible === false) { selBox.hidden = true; return; } const d = G.design; selBox.hidden = false; selBox.style.left = L.x / d.w * 100 + '%'; selBox.style.top = L.y / d.h * 100 + '%'; selBox.style.width = L.w / d.w * 100 + '%'; selBox.style.height = L.h / d.h * 100 + '%'; selBox.style.transform = `rotate(${L.rot || 0}deg)`; selBox.classList.toggle('locked', !!L.locked);
  }
  selBox.innerHTML = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'rot'].map(h => `<i data-h="${h}"></i>`).join('');
  const pt = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * G.design.w, y: (e.clientY - r.top) / r.height * G.design.h }; };
  const rot = (x, y, deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return { x: x * c - y * s, y: x * s + y * c }; };
  const hitLayer = p => { const a = G.design.layers; for (let i = a.length - 1; i >= 0; i--) { const L = a[i]; if (L.visible === false) continue; const cx = L.x + L.w / 2, cy = L.y + L.h / 2, q = rot(p.x - cx, p.y - cy, -(L.rot || 0)); if (Math.abs(q.x) <= L.w / 2 && Math.abs(q.y) <= L.h / 2) return L; } return null; };
  let drag = null;
  wrapEl.addEventListener('pointerdown', e => {
    if (e.button !== 0) return; wrapEl.focus(); const h = e.target.dataset && e.target.dataset.h; const p = pt(e); let L = h ? selL() : hitLayer(p); if (!L) { G.sel = null; renderAll(); return; }
    if (L.id !== G.sel) { G.sel = L.id; buildLayers(); buildProps(); buildTimeline(); updateSel(); } if (L.locked) { DH.log(`Layer "${L.name}" is locked.`); return; }
    pushUndo(); drag = { id: L.id, h, p0: p, o: { x: L.x, y: L.y, w: L.w, h: L.h, rot: L.rot || 0 } }; wrapEl.setPointerCapture(e.pointerId); e.preventDefault();
  });
  wrapEl.addEventListener('pointermove', e => {
    if (!drag) return; const L = layer(drag.id); if (!L) return; const p = pt(e), o = drag.o, dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
    if (!drag.h) { L.x = Math.round(o.x + dx); L.y = Math.round(o.y + dy); const cx = L.x + L.w / 2, cy = L.y + L.h / 2; if (Math.abs(cx - G.design.w / 2) < 8) L.x = Math.round(G.design.w / 2 - L.w / 2); if (Math.abs(cy - G.design.h / 2) < 8) L.y = Math.round(G.design.h / 2 - L.h / 2); }
    else if (drag.h === 'rot') { const cx = o.x + o.w / 2, cy = o.y + o.h / 2; let a = Math.atan2(p.y - cy, p.x - cx) * 180 / Math.PI + 90; if (e.shiftKey) a = Math.round(a / 15) * 15; L.rot = Math.round(((a + 540) % 360) - 180); }
    else {
      const k = drag.h, ex = k.includes('e') ? 1 : k.includes('w') ? -1 : 0, ey = k.includes('s') ? 1 : k.includes('n') ? -1 : 0, l = rot(dx, dy, -o.rot); let nw = o.w + ex * l.x, nh = o.h + ey * l.y;
      if (ex && ey && (L.type === 'image' || L.type === 'logo') && !e.shiftKey) { const s = Math.max(nw / o.w, nh / o.h); nw = o.w * s; nh = o.h * s; }
      nw = Math.max(8, nw); nh = Math.max(8, nh); const sx = ex ? (nw - o.w) * ex / 2 : 0, sy = ey ? (nh - o.h) * ey / 2 : 0, c = rot(sx, sy, o.rot); const cx = o.x + o.w / 2 + c.x, cy = o.y + o.h / 2 + c.y;
      L.w = Math.round(nw); L.h = Math.round(nh); L.x = Math.round(cx - L.w / 2); L.y = Math.round(cy - L.h / 2);
    }
    changed(false); updateSel();
  });
  const endDrag = () => { if (drag) { drag = null; changed(); } }; wrapEl.addEventListener('pointerup', endDrag); wrapEl.addEventListener('pointercancel', endDrag);
  wrapEl.addEventListener('keydown', e => {
    const L = selL(); const k = e.key; if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); e.shiftKey ? redo() : undo(); return; } if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'y') { e.preventDefault(); e.stopPropagation(); redo(); return; }
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'd' && L) { e.preventDefault(); e.stopPropagation(); pushUndo(); const c = { ...clone(L), id: uid(), name: L.name + ' copy', x: L.x + 30, y: L.y + 30 }; G.design.layers.push(c); G.sel = c.id; changed(); return; }
    if (!L || L.locked || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Delete'].includes(k)) return; const st = e.shiftKey ? 10 : 1; let m = true; pushUndo(k === 'Delete' ? '' : 'arrow');
    if (k === 'ArrowLeft') L.x -= st; else if (k === 'ArrowRight') L.x += st; else if (k === 'ArrowUp') L.y -= st; else if (k === 'ArrowDown') L.y += st; else if (k === 'Delete') { G.design.layers.splice(G.design.layers.indexOf(L), 1); G.sel = null; } else m = false;
    if (m) { e.preventDefault(); e.stopPropagation(); changed(); }
  });

  function renderAll() { if (!G.design) return; buildBar(); buildLayers(); buildProps(); buildTimeline(); const live = G.target && DH.sceneOf(G.target.id); banner.hidden = !G.target; if (G.target) { banner.textContent = `Editing the graphic "${G.target.name}" in scene "${live ? live.name : '—'}". Changes apply instantly${live && live.id === DH.programId ? ' — THIS SCENE IS LIVE' : ''}.`; banner.classList.toggle('live', !!(live && live.id === DH.programId)); } fit(); drawEditor(); }
  (function loop() { requestAnimationFrame(loop); if (!$('paneGfx').hidden && G.design && !drag) drawEditor(); else if (!$('paneGfx').hidden && drag) drawEditor(); })();
  window.addEventListener('resize', () => { if (!$('paneGfx').hidden) fit(); });
  $('mainTabs').querySelector('[data-pane=paneGfx]').addEventListener('click', () => { if (!G.design) openDesign(newDesign('Lower third — name & title'), null); else renderAll(); setTimeout(fit, 30); });
})();
