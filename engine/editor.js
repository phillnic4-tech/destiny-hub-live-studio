'use strict';
(() => {
// Direct editing on the PREVIEW monitor (select / move / resize), lower tabs, status bar.
const ED = DH.editor = { drag: null };
const pwrap = $('previewWrap'), sbox = $('selBox'), pcv = $('previewCanvas');
const MEDIA = ['camera', 'screen', 'video', 'image', 'deck', 'logo'];
const hasRect = s => !['mic', 'desktop'].includes(s.type) && s.visible !== false;
const norm = e => { const r = pcv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };

DH.updateSel = () => {
  const s = DH.selSrc(); if (!s || !hasRect(s)) { sbox.hidden = true; return; }
  sbox.hidden = false; sbox.style.left = s.x * 100 + '%'; sbox.style.top = s.y * 100 + '%'; sbox.style.width = s.w * 100 + '%'; sbox.style.height = s.h * 100 + '%';
  sbox.classList.toggle('locked', !!s.locked); sbox.classList.toggle('onair', DH.previewId === DH.programId);
  $('previewWarn').textContent = DH.previewId === DH.programId ? '  ● ON AIR — edits are live' : '';
};
const hit = p => { const sc = DH.preview(); if (!sc) return null; const l = DH.srcs(sc); for (let i = l.length - 1; i >= 0; i--) { const s = l[i]; if (hasRect(s) && p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h) return s; } return null; };
const snap = v => { for (const t of [0, .5, 1]) if (Math.abs(v - t) < .008) return t; return v; };

pwrap.addEventListener('pointerdown', e => {
  if (e.button !== 0) return; const handle = e.target.dataset && e.target.dataset.h; const p = norm(e);
  let s = handle ? DH.selSrc() : hit(p); if (!s) { DH.select(null); return; }
  if (s.id !== DH.selId) DH.select(s.id); if (s.locked) { DH.log(`${s.name} is locked. Unlock it to move or resize.`); return; }
  ED.drag = { id: s.id, handle, start: p, orig: { x: s.x, y: s.y, w: s.w, h: s.h } }; pwrap.setPointerCapture(e.pointerId); e.preventDefault();
});
pwrap.addEventListener('pointermove', e => {
  const d = ED.drag; if (!d) return; const s = DH.sources.get(d.id); if (!s) return; const p = norm(e), dx = p.x - d.start.x, dy = p.y - d.start.y, o = d.orig;
  if (!d.handle) { s.x = snap(o.x + dx); s.y = snap(o.y + dy); if (Math.abs(s.x + s.w - 1) < .008) s.x = 1 - s.w; if (Math.abs(s.y + s.h - 1) < .008) s.y = 1 - s.h; }
  else {
    let x = o.x, y = o.y, w = o.w, h = o.h; const k = d.handle;
    if (k.includes('e')) w = o.w + dx; if (k.includes('s')) h = o.h + dy; if (k.includes('w')) { x = o.x + dx; w = o.w - dx; } if (k.includes('n')) { y = o.y + dy; h = o.h - dy; }
    if (k.length === 2 && MEDIA.includes(s.type) && !e.shiftKey) { h = (w / o.w) * o.h; if (k.includes('n')) y = o.y + o.h - h; if (k.includes('w')) x = o.x + o.w - w; }
    if (w < .02) { w = .02; x = Math.min(x, o.x + o.w - .02); } if (h < .02) { h = .02; y = Math.min(y, o.y + o.h - .02); }
    s.x = x; s.y = y; s.w = w; s.h = h; s._fit = null;
  }
  DH.updateSel();
});
const end = () => { if (ED.drag) { ED.drag = null; DH.save(); } };
pwrap.addEventListener('pointerup', end); pwrap.addEventListener('pointercancel', end);
setInterval(() => { if (!ED.drag) DH.updateSel(); }, 150);

// ---- lower tabs ----
$('mainTabs').querySelectorAll('button').forEach(b => b.onclick = () => { $('mainTabs').querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b)); document.querySelectorAll('.mainpane').forEach(p => { p.hidden = p.id !== b.dataset.pane; }); });

// ---- status bar ----
const hms = sec => { sec = Math.max(0, Math.floor(sec)); const p = n => String(n).padStart(2, '0'); return `${p(sec / 3600 | 0)}:${p(sec % 3600 / 60 | 0)}:${p(sec % 60)}`; };
let recStart = 0;
setInterval(() => {
  const st = DH.stats.stream, y = DH.stats.sys, rec = !$('stopRecord').disabled; if (rec && !recStart) recStart = Date.now(); if (!rec) recStart = 0;
  $('stLive').textContent = 'LIVE: ' + hms(st && st.state !== 'idle' ? st.uptimeSec : 0); $('stLive').classList.toggle('hot', !!(st && st.state === 'live'));
  $('stRec').textContent = 'REC: ' + hms(recStart ? (Date.now() - recStart) / 1000 : 0); $('stRec').classList.toggle('hot', rec);
  $('stCpu').textContent = 'CPU: ' + (y ? y.cpu + '%' : '—'); $('stFps').textContent = `${DH.stats.fps.toFixed ? DH.stats.fps.toFixed(1) : DH.stats.fps} fps`;
}, 1000);

})();
