'use strict';
// 0.8 extras: announcements rotation, recording folder, low-storage warning.
(() => {
  const parse = () => $('annList').value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [h, m, s] = l.split('|').map(x => x.trim()); return { title: h || '', text: m || '', sec: DH.clamp(Number(s) || 10, 3, 600) }; });
  $('annList').value = DH.settings.announcements || ''; $('annList').addEventListener('input', () => { DH.settings.announcements = $('annList').value.slice(0, 5000); DH.save(); });
  let idx = 0, timer = null;
  $('annNext').onclick = () => { const a = parse(); if (!a.length) { DH.log('Type at least one announcement first.'); return; } const x = a[idx++ % a.length]; DH.upsertChurch('slide', { title: x.title, text: x.text, church: true }); DH.log(`Announcement in Preview: ${x.title}`); };
  const setSlide = x => { const sc = DH.program(); if (!sc) return; let s = DH.srcs(sc).find(v => v.type === 'slide' && v.church); if (!s) { DH.log('Add a Presentation Slide to the live scene first (Slide tab), then start auto-rotate.'); stop(); return false; } s.title = x.title; s.text = x.text; s._fit = null; return true; };
  const stop = () => { clearTimeout(timer); timer = null; $('annStop').disabled = true; $('annLoop').disabled = false; $('annStatus').textContent = 'Auto-rotate stopped.'; };
  const tick = () => { const a = parse(); if (!a.length) { stop(); return; } const x = a[idx++ % a.length]; if (setSlide(x) === false) return; $('annStatus').textContent = `Showing: ${x.title} (${x.sec}s) on “${DH.program().name}”`; timer = setTimeout(tick, x.sec * 1000); };
  $('annLoop').onclick = () => { if (!parse().length) { DH.log('Type at least one announcement first.'); return; } $('annLoop').disabled = true; $('annStop').disabled = false; tick(); };
  $('annStop').onclick = stop;
  $('openRecFolder').onclick = async () => { const r = await window.studio.showRecordingFolder(); if (!r.ok) DH.log('Could not open the recording folder: ' + (r.message || '')); };
  // storage check while recording
  let warned = 0;
  setInterval(async () => {
    if ($('stopRecord').disabled) { warned = 0; return; } const r = await window.studio.diskFree().catch(() => null); if (!r || !r.ok) return; const gb = r.freeBytes / 1073741824;
    if (gb < 1 && warned < 2) { warned = 2; DH.pro.toast('Storage almost full', `Only ${gb.toFixed(1)} GB free where recordings are saved. Cause: the disk is nearly full. Action: stop recording and free space or pick another drive. Live stream is not affected, but the recording may stop.`, true); }
    else if (gb < 5 && warned < 1) { warned = 1; DH.pro.toast('Storage getting low', `${gb.toFixed(1)} GB free. A one-hour 1080p recording uses roughly 2–4 GB.`, true); }
  }, 30000);

  // ---- quick transitions (+ button) ----
  const NAMES = { cut: 'Cut', fade: 'Fade', crossfade: 'Crossfade', dip: 'Dip to black' };
  const drawQuick = () => { const box = $('quickExtra'); box.replaceChildren(); (DH.settings.quick || []).forEach((q, i) => { const b = DH.el('button', `${NAMES[q.type]}${q.type === 'cut' ? '' : ' ' + q.ms}`, { title: 'Click to take Preview live with this transition. Right-click to remove.' }); b.onclick = () => { DH._ms = q.ms; DH.takeLive(q.type); }; b.oncontextmenu = e => { e.preventDefault(); DH.settings.quick.splice(i, 1); DH.save(); drawQuick(); }; box.append(b); }); };
  $('btnQuickAdd').onclick = async () => { const t = await DH.choose('Add a quick transition button', Object.entries(NAMES).map(([id, label]) => ({ id, label }))); if (!t) return; let ms = 450; if (t !== 'cut') { const v = await DH.ask('Duration', 'Milliseconds (100–3000)', '800'); if (v === null) return; ms = DH.clamp(Number(v) || 800, 100, 3000); } DH.settings.quick = [...(DH.settings.quick || []), { type: t, ms }].slice(0, 8); DH.save(); drawQuick(); };
  drawQuick();
  // ---- T-bar: drag to blend Preview into Program by hand ----
  DH.tbar = 0; const tb = $('tbar');
  tb.addEventListener('input', () => { if (DH.previewId === DH.programId) { tb.value = 0; DH.tbar = 0; DH.log('Preview and Program show the same scene. Choose a different scene in Preview first.'); return; } DH.tbar = tb.value / 1000; });
  const release = async () => { if (DH.tbar >= .95) { DH.tbar = 0; tb.value = 0; await DH.takeLive('cut'); } else { DH.tbar = 0; tb.value = 0; } };
  tb.addEventListener('change', release); tb.addEventListener('pointerup', release);
})();
