'use strict';
const FONT = '"Segoe UI", Arial, sans-serif', ORANGE = '#f15a24';
const mctx = document.createElement('canvas').getContext('2d');
let pctx, vctx, fade = null, busy = false, lastTs = 0, fpsCount = 0, fpsMark = 0, meterMark = 0, vidMark = 0;

function wrap(text, maxW) {
  const out = [];
  String(text).split('\n').forEach(par => {
    if (!par.trim()) { out.push(''); return; }
    let line = ''; par.split(/\s+/).forEach(w => { const t = line ? line + ' ' + w : w; if (mctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }); out.push(line);
  });
  return out;
}
// Largest font size (<= max) whose wrapped text fits the box. Cached on the source.
function fit(src, tag, text, w, h, max, min, weight, lh = 1.25) {
  const key = `${tag}|${text}|${Math.round(w)}|${Math.round(h)}|${max}|${weight}`; src._fit = src._fit || {};
  if (src._fit[tag] && src._fit[tag].key === key) return src._fit[tag];
  let lo = min, hi = Math.max(min, max), best = null;
  while (lo <= hi) { const mid = (lo + hi) >> 1; mctx.font = `${weight} ${mid}px ${FONT}`; const lines = wrap(text, w); if (lines.length * mid * lh <= h) { best = { size: mid, lines }; lo = mid + 1; } else hi = mid - 1; }
  if (!best) { mctx.font = `${weight} ${min}px ${FONT}`; best = { size: min, lines: wrap(text, w) }; }
  best.key = key; src._fit[tag] = best; return best;
}
const spacing = (ctx, px) => { try { ctx.letterSpacing = px + 'px'; } catch {} };
const BG = { black: '#000000', charcoal: '#161616' };

function drawText(ctx, lines, size, cx, y0, lh, align = 'center') { ctx.textAlign = align; ctx.textBaseline = 'top'; lines.forEach((l, i) => ctx.fillText(l, cx, y0 + i * size * lh)); }

function drawMedia(ctx, el, sw, sh, s) {
  const W = DH.W, H = DH.H; if (!sw || !sh) return;
  const dx = s.x * W, dy = s.y * H, dw = s.w * W, dh = s.h * H, c = s.crop || { l: 0, t: 0, r: 0, b: 0 };
  const sx = sw * c.l, sy = sh * c.t, cw = sw * (1 - c.l - c.r), ch = sh * (1 - c.t - c.b); if (cw <= 0 || ch <= 0) return;
  if (s.fit === 'stretch') { ctx.drawImage(el, sx, sy, cw, ch, dx, dy, dw, dh); return; }
  const k = s.fit === 'cover' ? Math.max(dw / cw, dh / ch) : Math.min(dw / cw, dh / ch); const w = cw * k, h = ch * k;
  if (s.fit === 'cover') { ctx.save(); ctx.beginPath(); ctx.rect(dx, dy, dw, dh); ctx.clip(); ctx.drawImage(el, sx, sy, cw, ch, dx + (dw - w) / 2, dy + (dh - h) / 2, w, h); ctx.restore(); }
  else ctx.drawImage(el, sx, sy, cw, ch, dx + (dw - w) / 2, dy + (dh - h) / 2, w, h);
}
function backdrop(ctx, s, x, y, w, h) {
  if (s.bg === 'dim') { ctx.fillStyle = 'rgba(0,0,0,.62)'; ctx.fillRect(x, y, w, h); }
  else if (BG[s.bg]) { ctx.fillStyle = BG[s.bg]; ctx.fillRect(x, y, w, h); }
}
const fmtTime = sec => { const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; const p = n => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`; };

function drawChurch(ctx, s) {
  const W = DH.W, H = DH.H, x = s.x * W, y = s.y * H, w = s.w * W, h = s.h * H;
  if (s.type === 'scripture' && s.text) {
    const col = s.color || '#fff';
    if (s.style === 'lower') {
      ctx.fillStyle = 'rgba(0,0,0,.78)'; ctx.fillRect(x, y, w, h); ctx.fillStyle = ORANGE; ctx.fillRect(x, y, 10, h);
      const refH = h * .2, f = fit(s, 'v', s.text, w - 70, h - refH - 30, s.maxSize * .6, 14, 600);
      ctx.fillStyle = col; ctx.font = `600 ${f.size}px ${FONT}`; drawText(ctx, f.lines, f.size, x + 34, y + 14, 1.25, 'left');
      ctx.fillStyle = ORANGE; ctx.font = `700 ${Math.round(refH * .62)}px ${FONT}`; spacing(ctx, 2); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(String(s.ref).toUpperCase(), x + 34, y + h - 12); spacing(ctx, 0);
    } else {
      backdrop(ctx, s, 0, 0, W, H); const padX = W * .08, top = H * .08, refH = H * .13;
      const f = fit(s, 'v', s.text, W - padX * 2, H - top - refH - H * .08, s.maxSize, 20, 600);
      if (s.bg === 'transparent') { ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 14; }
      ctx.fillStyle = col; ctx.font = `600 ${f.size}px ${FONT}`; const th = f.lines.length * f.size * 1.25; drawText(ctx, f.lines, f.size, W / 2, top + (H - top - refH - H * .08 - th) / 2, 1.25);
      ctx.shadowBlur = 0; ctx.fillStyle = ORANGE; ctx.fillRect(W / 2 - 60, H - refH - H * .02, 120, 5);
      ctx.font = `700 ${Math.round(H * .05)}px ${FONT}`; spacing(ctx, 4); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText(`${String(s.ref).toUpperCase()}  ·  KJV`, W / 2, H - H * .045); spacing(ctx, 0);
    }
  } else if (s.type === 'lyrics' && s.slides.length) {
    backdrop(ctx, s, 0, 0, W, H); const t = s.slides[Math.min(s.index, s.slides.length - 1)]; const f = fit(s, 'l', t, W * .84, H * .76, s.maxSize, 24, 700);
    if (s.bg === 'transparent') { ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 14; }
    ctx.fillStyle = s.color || '#fff'; ctx.font = `700 ${f.size}px ${FONT}`; drawText(ctx, f.lines, f.size, W / 2, H * .08 + (H * .76 - f.lines.length * f.size * 1.25) / 2, 1.25); ctx.shadowBlur = 0;
    ctx.fillStyle = ORANGE; ctx.font = `700 ${Math.round(H * .028)}px ${FONT}`; spacing(ctx, 3); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(String(s.title || '').toUpperCase(), W * .04, H * .96);
    ctx.fillStyle = '#888'; ctx.textAlign = 'right'; ctx.fillText(`${s.index + 1} / ${s.slides.length}`, W * .96, H * .96); spacing(ctx, 0);
  } else if (s.type === 'lower' && (s.title || s.body)) {
    ctx.fillStyle = 'rgba(0,0,0,.8)'; ctx.fillRect(x, y, w, h); ctx.fillStyle = ORANGE; ctx.fillRect(x, y, 12, h);
    const th = s.body ? h * .52 : h * .8, tf = fit(s, 't', s.title, w - 70, th - 10, 80, 14, 700); ctx.fillStyle = '#fff'; ctx.font = `700 ${tf.size}px ${FONT}`; drawText(ctx, tf.lines.slice(0, 2), tf.size, x + 38, y + 10, 1.1, 'left');
    if (s.body) { const bh = h - th - 14, bf = fit(s, 'b', s.body, w - 70, bh, 54, 12, 500); ctx.fillStyle = '#ff9a6b'; ctx.font = `500 ${bf.size}px ${FONT}`; drawText(ctx, bf.lines.slice(0, 2), bf.size, x + 38, y + th, 1.15, 'left'); }
  } else if (s.type === 'countdown' && s.endsAt) {
    const rem = Math.max(0, Math.ceil((s.endsAt - Date.now()) / 1000)); backdrop(ctx, { bg: 'black' }, 0, 0, W, H);
    ctx.fillStyle = ORANGE; ctx.font = `700 ${Math.round(H * .06)}px ${FONT}`; spacing(ctx, 8); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText(rem ? s.label : 'STARTING NOW', W / 2, H * .34); spacing(ctx, 0);
    ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(H * .3)}px ${FONT}`; ctx.fillText(fmtTime(rem), W / 2, H * .68);
    if (s.total) { ctx.fillStyle = '#2a2a2a'; ctx.fillRect(W * .2, H * .8, W * .6, 8); ctx.fillStyle = ORANGE; ctx.fillRect(W * .2, H * .8, W * .6 * DH.clamp(1 - rem / s.total, 0, 1), 8); }
  } else if (s.type === 'slide' && (s.title || s.text)) {
    backdrop(ctx, s, 0, 0, W, H); let ty = H * .08;
    if (s.title) { const tf = fit(s, 't', s.title, W * .84, H * .2, 90, 20, 800); ctx.fillStyle = ORANGE; ctx.font = `800 ${tf.size}px ${FONT}`; drawText(ctx, tf.lines, tf.size, W / 2, ty, 1.15); ty += tf.lines.length * tf.size * 1.15 + H * .04; }
    if (s.text) { const bf = fit(s, 'b', s.text, W * .84, H - ty - H * .08, 72, 18, 600); ctx.fillStyle = s.color || '#fff'; ctx.font = `600 ${bf.size}px ${FONT}`; drawText(ctx, bf.lines, bf.size, W / 2, ty, 1.3); }
  }
}
function drawSource(ctx, s) {
  if (s.visible === false) return; const W = DH.W, H = DH.H; ctx.save(); ctx.globalAlpha = s.opacity ?? 1;
  const rt = s.rt || {};
  if (s.rot) { const cx = (s.x + s.w / 2) * W, cy = (s.y + s.h / 2) * H; ctx.translate(cx, cy); ctx.rotate(s.rot * Math.PI / 180); ctx.translate(-cx, -cy); }
  if (['camera', 'screen', 'video'].includes(s.type)) { const v = rt.video; if (v && v.readyState >= 2 && v.videoWidth) drawMedia(ctx, v, v.videoWidth, v.videoHeight, s); }
  else if (s.type === 'image') { if (rt.image) drawMedia(ctx, rt.image, rt.image.naturalWidth, rt.image.naturalHeight, s); }
  else if (s.type === 'deck') { const i = rt.images && rt.images[s.index]; if (i) { ctx.fillStyle = '#000'; ctx.fillRect(s.x * W, s.y * H, s.w * W, s.h * H); drawMedia(ctx, i, i.naturalWidth, i.naturalHeight, s); } }
  else if (s.type === 'color') { ctx.fillStyle = s.color || '#000'; ctx.fillRect(s.x * W, s.y * H, s.w * W, s.h * H); }
  else if (s.type === 'text') {
    const x = s.x * W, y = s.y * H, w = s.w * W, h = s.h * H; backdrop(ctx, s, x, y, w, h);
    const f = fit(s, 'x', s.text, w - 40, h - 16, s.fontSize || 48, 10, 700); ctx.fillStyle = s.color || '#fff'; ctx.font = `700 ${f.size}px ${FONT}`; drawText(ctx, f.lines, f.size, x + w / 2, y + (h - f.lines.length * f.size * 1.25) / 2, 1.25);
  } else if (s.type === 'logo') { const i = DH.logoImage(); if (i && i.naturalWidth) drawMedia(ctx, i, i.naturalWidth, i.naturalHeight, { ...s, fit: 'contain' }); }
  else if (s.type === 'clock') {
    const x = s.x * W, y = s.y * H, w = s.w * W, h = s.h * H; backdrop(ctx, s, x, y, w, h); const d = new Date();
    const t = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), ds = s.showDate !== false ? d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';
    const th = ds ? h * .62 : h, f = fit(s, 'k', '00:00 PM', w - 20, th - 8, s.fontSize || 44, 10, 700); ctx.fillStyle = s.color || '#fff'; ctx.font = `700 ${f.size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, x + w / 2, y + th / 2 + 2);
    if (ds) { ctx.fillStyle = ORANGE; ctx.font = `600 ${Math.max(10, Math.round(h * .17))}px ${FONT}`; ctx.fillText(ds, x + w / 2, y + h * .8); }
  } else if (s.type === 'graphic') { if (s.design && DH.drawDesign) DH.drawDesign(ctx, s.design, s.x * W, s.y * H, s.w * W, s.h * H, rt.t0 == null ? Infinity : performance.now() - rt.t0); }
  else drawChurch(ctx, s);
  ctx.restore();
}
function drawScene(ctx, scene, scale, preview) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = '#080808'; ctx.fillRect(0, 0, DH.W, DH.H);
  if (!scene) return;
  DH.srcs(scene).forEach(s => { if (!preview) { if (s.pendingNew) return; drawSource(ctx, s); } else { if (s.stage && s.stage._remove) return; drawSource(ctx, DH.eff(s)); } });
}
let _logo = null; DH.logoImage = () => { if (!_logo) { _logo = new Image(); _logo.crossOrigin = 'anonymous'; _logo.src = (DH.settings.logoPath ? mediaUrl(DH.settings.logoPath) : (window.DH_LOGO_DATA || 'assets/destinyhub-logo.png')); } return _logo; };
DH.resetLogo = () => { _logo = null; };
DH.previewScale = () => ({ full: 1, half: .5, quarter: .25 })[DH.settings.previewQuality] || .5;
DH.applyCanvasSizes = () => {
  [DH.W, DH.H] = DH.dims(); const pc = $('programCanvas'), vc = $('previewCanvas'), k = DH.previewScale();
  pc.width = DH.W; pc.height = DH.H; vc.width = Math.round(DH.W * k); vc.height = Math.round(DH.H * k); pctx = pc.getContext('2d', { alpha: false }); vctx = vc.getContext('2d', { alpha: false });
  DH.sources.forEach(s => { s._fit = null; });
};
DH.updateVideoPlayback = () => {
  DH.sources.forEach(s => {
    if (s.type !== 'video' || !s.rt.video) return; const sc = DH.sceneOf(s.id); const live = !!sc && (sc.id === DH.programId || sc.id === DH.previewId) && s.visible !== false;
    if (live && s.rt.video.paused) s.rt.video.play().catch(() => {}); else if (!live && !s.rt.video.paused) s.rt.video.pause();
  });
};
DH.fadeProgress = () => fade ? Math.min(1, (performance.now() - fade.start) / fade.duration) : 0;
DH.takeLive = async kind => {
  if (busy) return; const next = DH.preview(); if (!next) return; busy = true; const prev = DH.program(); const tr = typeof kind === 'string' ? kind : DH.settings.transition;
  if (prev && prev.id !== next.id) DH.prevProgramId = prev.id;
  if (['fade', 'crossfade', 'dip'].includes(tr) && prev && (prev.id !== next.id || DH.hasStaged(next))) { const from = document.createElement('canvas'); from.width = DH.W; from.height = DH.H; from.getContext('2d').drawImage($('programCanvas'), 0, 0); fade = { from, type: tr, start: performance.now(), duration: DH.clamp(DH._ms ?? DH.settings.transitionMs, 100, 3000) }; DH._ms = undefined; }
  if (!prev || prev.id !== next.id) DH.srcs(next).forEach(s => { if (s.type === 'video' && s.restartOnLive !== false && s.rt.video) { try { s.rt.video.currentTime = 0; } catch {} } });
  if (!prev || prev.id !== next.id) DH.srcs(next).forEach(s => { if (s.type === 'graphic') s.rt.t0 = performance.now(); });
  DH.programId = next.id; DH.commitStage(next); DH.updateVideoPlayback(); DH.updateAudioGates(); DH.drawScenes(); DH.save(); DH.log(`LIVE PROGRAM: ${next.name}`);
  if (fade) await new Promise(r => setTimeout(r, fade.duration)); busy = false;
};
DH.returnToPrevious = () => { const p = DH.scene(DH.prevProgramId); if (!p) { DH.log('There is no previous scene yet.'); return; } DH.previewId = p.id; DH.drawScenes(); DH.drawSources(); return DH.takeLive('cut'); };
DH.frame = ts => {
  requestAnimationFrame(DH.frame); const interval = 1000 / DH.settings.fps; if (ts - lastTs < interval - 3) return;
  if (lastTs && ts - lastTs > interval * 1.7) DH.stats.late++; lastTs = ts; fpsCount++;
  if (ts - fpsMark >= 1000) { DH.stats.fps = Math.round(fpsCount * 1000 / (ts - fpsMark)); fpsCount = 0; fpsMark = ts; }
  const prog = DH.program(); drawScene(pctx, prog, 1);
  if (fade) { const p = Math.min(1, (performance.now() - fade.start) / fade.duration); pctx.setTransform(1, 0, 0, 1, 0, 0);
    if (fade.type === 'dip') { if (p < .5) { pctx.drawImage(fade.from, 0, 0); pctx.fillStyle = `rgba(0,0,0,${2 * p})`; } else pctx.fillStyle = `rgba(0,0,0,${2 - 2 * p})`; pctx.fillRect(0, 0, DH.W, DH.H); }
    else { pctx.globalAlpha = 1 - p; pctx.drawImage(fade.from, 0, 0); pctx.globalAlpha = 1; } if (p >= 1) fade = null; }
  if (DH.tbar > .001 && DH.preview() && DH.preview().id !== DH.programId) { if (!DH._tb) { DH._tb = document.createElement('canvas'); DH._tb.width = DH.W; DH._tb.height = DH.H; } const tc = DH._tb.getContext('2d', { alpha: false }); drawScene(tc, DH.preview(), 1, true); pctx.setTransform(1, 0, 0, 1, 0, 0); pctx.globalAlpha = DH.tbar; pctx.drawImage(DH._tb, 0, 0); pctx.globalAlpha = 1; }
  if (DH.blackout) { pctx.setTransform(1, 0, 0, 1, 0, 0); pctx.fillStyle = '#000'; pctx.fillRect(0, 0, DH.W, DH.H); }
  if (!document.hidden) { const k = DH.previewScale(); if (DH.previewId === DH.programId && !fade && !DH.hasStaged(DH.preview())) { vctx.setTransform(1, 0, 0, 1, 0, 0); vctx.drawImage($('programCanvas'), 0, 0, vctx.canvas.width, vctx.canvas.height); } else drawScene(vctx, DH.preview(), k, true); }
  if (DH.onFrame) DH.onFrame(ts);
  if (ts - meterMark > 66) { meterMark = ts; DH.updateMeters(); }
  if (ts - vidMark > 1000) { vidMark = ts; DH.updateVideoPlayback(); }
};
