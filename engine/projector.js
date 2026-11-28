'use strict';
// Right-click the PROGRAM monitor -> send the live output full-screen to a TV / projector (HDMI etc.).
(() => {
  let menu = null; DH.projDisplay = null; DH.displaysCache = [];
  DH.projSource = 'program'; DH.projCanvas = () => (DH.projSource === 'preview' && DH._pv) ? DH._pv : $('programCanvas');
  (function pvLoop() { requestAnimationFrame(pvLoop); if (DH.projSource !== 'preview' || !DH.broadcast.outputOpen || !DH.preview()) return; if (!DH._pv) DH._pv = document.createElement('canvas'); if (DH._pv.width !== DH.W || DH._pv.height !== DH.H) { DH._pv.width = DH.W; DH._pv.height = DH.H; } drawScene(DH._pv.getContext('2d', { alpha: false }), DH.preview(), 1, true); })();
  const close = () => { if (menu) { menu.remove(); menu = null; } };
  const item = (parent, text, onClick, opts = {}) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ctxItem' + (opts.on ? ' on' : '') + (opts.danger ? ' danger' : ''); b.textContent = text; b.disabled = !!opts.disabled; if (opts.title) b.title = opts.title;
    b.onclick = async () => { close(); try { await onClick(); } catch (e) { DH.log('Projector: ' + e.message); } }; parent.append(b); return b;
  };
  const head = (parent, text) => { const h = document.createElement('div'); h.className = 'ctxHead'; h.textContent = text; parent.append(h); };
  const note = (parent, text) => { const h = document.createElement('div'); h.className = 'ctxNote'; h.textContent = text; parent.append(h); };
  const sep = parent => { const h = document.createElement('div'); h.className = 'ctxSep'; parent.append(h); };

  DH.projectTo = async (id, kind = 'program') => {
    DH.projSource = kind; if (kind === 'preview' && !DH._pv) { DH._pv = document.createElement('canvas'); DH._pv.width = DH.W; DH._pv.height = DH.H; }
    DH.settings.outputDisplay = id || ''; const sel = $('outputDisplay'); if (sel) sel.value = id || ''; DH.save();
    await window.studio.openLiveOutput(id || null);
    DH.log(id ? `Projecting ${kind === 'preview' ? 'PREVIEW (not what viewers see)' : 'Program'} full-screen to the selected display. Press Esc on that screen to close it.` : `${kind === 'preview' ? 'Preview' : 'Program'} opened in a window.`);
  };
  DH.stopProjecting = async () => { await window.studio.closeLiveOutput(); DH.log('Projector closed.'); };

  async function open(x, y, kind = 'program') {
    const KN = kind === 'preview' ? 'PREVIEW' : 'PROGRAM';
    close(); let list = []; let info = { open: false, displayId: null };
    try { list = await window.studio.listDisplays(); } catch {} try { if (window.studio.outputInfo) info = await window.studio.outputInfo(); } catch {}
    DH.displaysCache = list; DH.projDisplay = info.displayId;
    menu = document.createElement('div'); menu.className = 'ctxMenu'; menu.setAttribute('role', 'menu');
    head(menu, `${KN} — SEND TO SCREEN`); if (kind === 'preview') note(menu, 'Operator use: this shows what you are PREPARING, not what viewers see. Stream and recording are not affected.'); else if (info.open && DH.projSource === 'preview') note(menu, 'The projector is currently showing PREVIEW. Pick a screen below to show Program.');
    const external = list.filter(d => !d.primary);
    list.forEach(d => {
      const here = info.open && String(info.displayId) === String(d.id); const lbl = here ? `  ● SHOWING ${DH.projSource.toUpperCase()}` : '';
      item(menu, `${d.primary ? '💻' : '📺'}  ${d.label}${lbl}`, () => DH.projectTo(d.id, kind), { on: here && DH.projSource === kind, disabled: d.primary && list.length > 1, title: d.primary && list.length > 1 ? 'This is your control screen. DestinyHub will not cover it.' : '' });
    });
    if (!external.length) note(menu, 'No TV or projector detected. Plug in the HDMI/USB-C cable, press Windows + P and choose “Extend”. It will appear here automatically.');
    sep(menu);
    item(menu, `🪟  Open ${KN === 'PREVIEW' ? 'Preview' : 'Program'} in a window`, () => DH.projectTo(null, kind));
    item(menu, '⏹  Stop projecting / close output', () => DH.stopProjecting(), { disabled: !info.open, danger: true });
    sep(menu);
    item(menu, '🔢  Identify screens (show numbers)', async () => { await window.studio.identifyDisplays(); });
    item(menu, '↻  Refresh screens', async () => { await DH.fillDisplays(); DH.log('Screen list refreshed.'); });
    item(menu, '⬛  Emergency black', () => DH.pro.setBlackout(!DH.blackout));
    document.body.append(menu); const r = menu.getBoundingClientRect(); menu.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px'; menu.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
  }
  $('programCanvas').closest('.mon').addEventListener('contextmenu', e => { e.preventDefault(); open(e.clientX, e.clientY, 'program'); });
  $('previewCanvas').closest('.mon').addEventListener('contextmenu', e => { e.preventDefault(); open(e.clientX, e.clientY, 'preview'); });
  if (window.studio.onOutputState) window.studio.onOutputState(o => { if (!o) DH.projSource = 'program'; });
  document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target)) close(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  window.addEventListener('blur', close); window.addEventListener('resize', close);

  if (window.studio.onOutputDisplay) window.studio.onOutputDisplay(id => { DH.projDisplay = id; });
  if (window.studio.onDisplaysChanged) window.studio.onDisplaysChanged(async ev => {
    await DH.fillDisplays();
    if (ev.why === 'added') DH.pro.toast('New screen detected' + (ev.label ? ` (${ev.label})` : ''), 'TV or projector connected. Right-click the Program monitor to project to it.');
    else if (ev.why === 'removed') DH.pro.toast('Screen disconnected', 'Cause: the HDMI/display cable was removed or the TV was switched off. The projector output was closed. Your live stream and recording are NOT affected. Reconnect, then right-click Program to project again.', true);
  });
})();
