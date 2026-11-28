'use strict';
// DestinyHub Live Studio 0.7 — production tools: shortcuts, emergency black, scene tools, projects/backup,
// Bible favourites/history, notifications, theme and branding. Pure renderer code; talks to the engine through DH.*
const PRO = DH.pro = {};
const DEFAULT_KEYS = { cut: 'F1', fade: 'F2', prevScene: 'F3', nextScene: 'F4', showBible: 'F5', muteMics: 'F6', startRecord: 'F7', stopRecord: 'F8', startStream: 'F9', stopStream: 'F10', blackout: 'Ctrl+B', projector: 'Ctrl+P', back: 'Ctrl+Backspace' };
const KEY_LABEL = { cut: 'Cut transition', fade: 'Fade transition', prevScene: 'Previous scene (Preview)', nextScene: 'Next scene (Preview)', showBible: 'Show Bible tab', muteMics: 'Mute / unmute microphones', startRecord: 'Start recording', stopRecord: 'Stop recording', startStream: 'Start streaming', stopStream: 'Stop streaming', blackout: 'Emergency black screen', projector: 'Show / hide projector', back: 'Return to previous Program scene' };
const BIN = { bible: 'dh-fav', hist: 'dh-hist', projects: 'dh-projects', theme: 'dh-theme', backup: 'dh-backup' };
const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

// ---------- notifications ----------
PRO.toast = (title, detail, bad) => {
  const box = $('toasts'); if (!box) return; const t = DH.el('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.append(DH.el('b', title)); if (detail) t.append(DH.el('span', detail));
  t.onclick = () => t.remove(); box.append(t); while (box.children.length > 4) box.firstChild.remove(); setTimeout(() => t.remove(), bad ? 12000 : 6000);
};
const RULES = [
  [/disconnected/i, 'Device disconnected', 'Cause: it was unplugged or lost power. Action: check the cable; DestinyHub reconnects automatically. Live: affected only if this source is on Program.', 1],
  [/could not add|could not be loaded|could not be/i, 'Source problem', 'Check the file or device exists and is not in use by another program. Live: not affected until you take it live.', 1],
  [/Stream stopped:|Stream connection lost/i, 'Streaming problem', 'Cause: network or server rejected the connection. Action: check internet and stream key. DestinyHub retries automatically. Live: viewers may see a gap.', 1],
  [/Recording failed|save failed|Recorder error/i, 'Recording problem', 'Cause: disk, folder or encoder error. Action: choose another folder or format and start again. Live stream is not affected.', 1],
  [/Audio engine could not start/i, 'Audio problem', 'Click anywhere in the window and check the audio device. Live: no sound until fixed.', 1],
  [/reconnected/i, 'Reconnected', '', 0], [/Recording saved/i, 'Recording completed', '', 0], [/Stream stopped\.$/i, 'Stream stopped', '', 0]
];
// ---------- helpers ----------
const clone = o => JSON.parse(JSON.stringify(o));
const stripRt = s => { const c = { ...s }; delete c.rt; delete c._fit; return c; };
const download = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
const pickFile = () => new Promise(res => { const f = $('fileImport'); f.value = ''; f.onchange = async () => { const file = f.files[0]; if (!file) return res(null); if (file.size > 20e6) { DH.log('That file is too large to be a DestinyHub file.'); return res(null); } try { res(JSON.parse(await file.text())); } catch { DH.log('That file is not a valid DestinyHub JSON file.'); res(null); } }; f.click(); });
const bundle = () => ({ app: 'DestinyHubLiveStudio', version: 2, saved: new Date().toISOString(), project: JSON.parse(DH.serialize()), songs: DH.church.songs || [], favourites: lsGet(BIN.bible, []) });
const validBundle = b => b && b.app === 'DestinyHubLiveStudio' && b.project && Array.isArray(b.project.scenes) && b.project.scenes.length && b.project.scenes.every(s => s && typeof s.id === 'string' && Array.isArray(s.sources));
PRO.applyBundle = b => { // replaces the stored project then reloads the app so every source is rebuilt cleanly
  if (!validBundle(b)) { DH.log('That file is not a valid DestinyHub project or backup.'); return false; }
  const p = clone(b.project); try { localStorage.setItem('dh-project-v2', JSON.stringify(p)); } catch { DH.log('Could not store the project (storage full).'); return false; }
  if (Array.isArray(b.songs)) lsSet('dh-songs', b.songs); if (Array.isArray(b.favourites)) lsSet(BIN.bible, b.favourites);
  location.reload(); return true;
};

// ---------- sources ----------
DH.duplicateSource = async src => {
  const sc = DH.sceneOf(src.id); if (!sc) return; const c = { ...stripRt(src), id: DH.uid(), name: src.name + ' copy', locked: false, x: Math.min(.9, src.x + .03), y: Math.min(.9, src.y + .03) }; const n = { ...DH.makeSource(src.type), ...c, rt: {} };
  DH.sources.set(n.id, n); sc.sources.push(n.id); await DH.restoreSource(n); DH.save(); DH.drawSources(); DH.drawMixer(); DH.log(`${src.name} duplicated. The original file was not touched.`);
};

// ---------- scenes ----------
const sceneJson = sc => ({ name: sc.name, key: sc.key || '', sources: DH.srcs(sc).map(stripRt) });
PRO.addSceneFrom = async (j, name) => {
  const sc = { id: DH.uid(), name: name || j.name || 'Imported Scene', key: '', sources: [] };
  for (const d of (j.sources || [])) { const s = { ...DH.makeSource(d.type), ...d, id: DH.uid(), locked: false, rt: {} }; DH.sources.set(s.id, s); sc.sources.push(s.id); }
  DH.scenes.push(sc); DH.previewId = sc.id; DH.drawScenes(); DH.drawSources(); for (const id of sc.sources) await DH.restoreSource(DH.sources.get(id)); DH.drawSources(); DH.drawMixer(); DH.save(); return sc;
};
function sceneIndexKey(i) { return i < 9 ? `Alt+${i + 1}` : ''; }

// ---------- shortcuts ----------
const combo = e => { const k = e.key; if (['Control', 'Shift', 'Alt', 'Meta'].includes(k)) return ''; return (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + (k.length === 1 ? k.toUpperCase() : k === ' ' ? 'Space' : k); };
const click = id => { const b = $(id); if (b && !b.disabled) b.click(); };
DH.lastProjectorOpen = false;
const ACTIONS = {
  cut: () => DH.takeLive('cut'), fade: () => DH.takeLive('fade'), prevScene: () => stepPreview(-1), nextScene: () => stepPreview(1),
  showBible: () => { $('churchTabs').querySelector('[data-tab="tabScripture"]').click(); $('bibleSearch').focus(); },
  muteMics: () => { const mics = DH.audio.items.filter(it => { const s = DH.sources.get(it.srcId); return s && s.type === 'mic'; }); if (!mics.length) { DH.log('No microphones to mute.'); return; } const mute = mics.some(m => !m.muted); mics.forEach(m => { m.muted = mute; DH.applyAudio(m); }); DH.drawMixer(); DH.save(); PRO.toast(mute ? 'Microphones muted' : 'Microphones live', ''); },
  startRecord: () => click('startRecord'), stopRecord: () => click('stopRecord'), startStream: () => click('startStream'), stopStream: () => click('stopStream'),
  blackout: () => PRO.setBlackout(!DH.blackout), back: () => DH.returnToPrevious(), projector: () => click(DH.lastProjectorOpen ? 'closeOutput' : 'openOutput')
};
function stepPreview(d) { const i = DH.scenes.findIndex(s => s.id === DH.previewId), j = i + d; if (j < 0 || j >= DH.scenes.length) return; DH.previewId = DH.scenes[j].id; DH.drawScenes(); DH.drawSources(); DH.save(); }
function onKey(e) {
  if (e.defaultPrevented || e.repeat) return; if ($('modal').open) return; const c = combo(e); if (!c) return;
  const tag = e.target.tagName, typing = /INPUT|TEXTAREA|SELECT/.test(tag) || e.target.isContentEditable; if (typing && !(e.ctrlKey || e.altKey || /^F\d+$/.test(e.key))) return;
  const keys = DH.settings.keys; const act = Object.keys(keys).find(a => keys[a] === c);
  if (act && ACTIONS[act]) { e.preventDefault(); ACTIONS[act](); return; }
  const sc = DH.scenes.find((s, i) => (s.key || sceneIndexKey(i)) === c); if (sc) { e.preventDefault(); DH.previewId = sc.id; DH.drawScenes(); DH.drawSources(); DH.save(); }
}
PRO.editKeys = async () => {
  const keys = { ...DH.settings.keys }; const btns = {};
  const r = await DH.modal('Keyboard shortcuts', body => {
    body.append(DH.el('p', 'Click a button, then press the new key combination. Shortcuts never fire while you are typing in a text box (unless they use Ctrl, Alt or an F-key). Alt+1…9 select scenes in Preview.', { style: 'color:#999;font-size:11px;margin:0 0 8px' }));
    Object.keys(KEY_LABEL).forEach(a => { const row = DH.el('div'); row.className = 'keyrow'; const b = DH.el('button', keys[a] || 'none'); btns[a] = b; b.type = 'button';
      b.onclick = () => { b.textContent = 'press keys…'; const h = ev => { ev.preventDefault(); ev.stopPropagation(); const c = combo(ev); if (!c) return; document.removeEventListener('keydown', h, true); if (c === 'Escape') { b.textContent = keys[a] || 'none'; return; } const clash = Object.keys(keys).find(x => x !== a && keys[x] === c); if (clash) { keys[clash] = ''; btns[clash].textContent = 'none'; } keys[a] = c; b.textContent = c; }; document.addEventListener('keydown', h, true); };
      const clr = DH.el('button', 'CLEAR'); clr.type = 'button'; clr.onclick = () => { keys[a] = ''; b.textContent = 'none'; }; row.append(DH.el('span', KEY_LABEL[a]), b, clr); body.append(row); });
    const rs = DH.el('button', 'RESET TO DEFAULTS'); rs.type = 'button'; rs.onclick = () => { Object.assign(keys, DEFAULT_KEYS); Object.keys(btns).forEach(a => { btns[a].textContent = keys[a]; }); }; body.append(rs); return () => true;
  }, ['Save', 'Cancel']);
  if (r.button === 'Save') { DH.settings.keys = keys; DH.save(); DH.log('Keyboard shortcuts saved.'); }
};

// ---------- emergency black ----------
PRO.setBlackout = on => {
  DH.blackout = !!on; document.body.classList.toggle('blackout', DH.blackout); const b = $('btnBlack'); b.textContent = DH.blackout ? '⬛ BLACK ON — CLICK TO RESTORE' : '⬛ EMERGENCY BLACK'; b.classList.toggle('on-air', DH.blackout);
  if (DH.audio.master) DH.audio.master.gain.value = DH.blackout ? 0 : 1;
  DH.log(DH.blackout ? 'EMERGENCY BLACK: Program video and sound are blanked.' : 'Emergency black released. Program restored.'); PRO.toast(DH.blackout ? 'Emergency black ON' : 'Program restored', DH.blackout ? 'Viewers see black and hear nothing. Press again to restore.' : '', DH.blackout);
};

// ---------- projects / backup ----------
PRO.projectsDialog = async () => {
  const store = lsGet(BIN.projects, {}); let nameInput;
  await DH.modal('Projects & backup', body => {
    body.append(DH.el('p', 'A project keeps every scene, source, graphic, scripture, lyric, audio level, transition and display preference. Loading a project replaces the current one — save first.', { style: 'color:#999;font-size:11px;margin:0 0 8px' }));
    const row = DH.el('div'); row.className = 'listrow'; nameInput = DH.el('input', '', { placeholder: 'Project name e.g. Sunday Service', style: 'flex:1' });
    const save = DH.el('button', 'SAVE / DUPLICATE AS'); save.type = 'button'; save.onclick = () => { const n = nameInput.value.trim().slice(0, 60); if (!n) { DH.log('Type a project name.'); return; } store[n] = bundle(); if (lsSet(BIN.projects, store)) { DH.log(`Project saved: ${n}`); PRO.toast('Project saved', n); redraw(); } else DH.log('Could not save (storage full). Export it to a file instead.'); };
    row.append(nameInput, save); body.append(row); const list = DH.el('div'); body.append(list);
    function redraw() { list.replaceChildren(); const names = Object.keys(store); if (!names.length) list.append(DH.el('p', 'No saved projects yet.', { style: 'color:#888' }));
      names.forEach(n => { const r = DH.el('div'); r.className = 'listrow'; const ld = DH.el('button', 'LOAD'); ld.type = 'button'; ld.onclick = () => { DH.saveNow(); PRO.applyBundle(store[n]); }; const ex = DH.el('button', 'EXPORT'); ex.type = 'button'; ex.onclick = () => download(`${n.replace(/[^\w -]/g, '_')}.destinyhub.json`, JSON.stringify(store[n], null, 1)); const dl = DH.el('button', 'DELETE'); dl.type = 'button'; dl.onclick = () => { delete store[n]; lsSet(BIN.projects, store); redraw(); }; r.append(DH.el('span', `${n} · ${store[n].saved?.slice(0, 10) || ''}`), ld, ex, dl); list.append(r); }); }
    redraw();
    const bar = DH.el('div'); bar.className = 'listrow'; const mk = (t, fn) => { const b = DH.el('button', t); b.type = 'button'; b.onclick = fn; bar.append(b); };
    mk('EXPORT CURRENT TO FILE', () => download(`DestinyHub-backup-${new Date().toISOString().slice(0, 10)}.destinyhub.json`, JSON.stringify(bundle(), null, 1)));
    mk('IMPORT / RESTORE FROM FILE', async () => { const b = await pickFile(); if (b) { DH.saveNow(); PRO.applyBundle(b); } });
    mk('RESTORE AUTO-BACKUP', () => { const b = lsGet(BIN.backup, null); if (!b) { DH.log('No automatic backup exists yet.'); return; } DH.saveNow(); PRO.applyBundle(b); });
    body.append(bar); body.append(DH.el('small', `Automatic backup runs every 5 minutes${lsGet(BIN.backup, null) ? ` (last: ${lsGet(BIN.backup).saved.replace('T', ' ').slice(0, 16)})` : ''}. Stream keys are never included in files.`, { style: 'color:#888;display:block;margin-top:8px' })); return () => true;
  }, ['Close']);
};

// ---------- branding / settings ----------
PRO.brandDialog = async () => {
  const s = DH.settings; let name, color;
  const r = await DH.modal('Branding & general settings', body => {
    const g = DH.el('div'); g.className = 'formgrid'; body.append(g);
    name = DH.el('input', '', { value: s.churchName || 'DestinyHub Church' }); g.append(DH.el('label', 'Church name'), name);
    const lp = DH.el('div'); lp.append(DH.el('span', s.logoPath ? s.logoPath.split(/[\\/]/).pop() : 'Official logo (built in)', { style: 'margin-right:8px' }));
    const ch = DH.el('button', 'CHOOSE LOGO FILE'); ch.type = 'button'; ch.onclick = async () => { const p = await window.studio.chooseMedia('image'); if (p) { await window.studio.allowMedia([p]); s.logoPath = p; DH.resetLogo(); DH.save(); DH.log('Logo file set (original file untouched; shown with proportions preserved).'); } };
    const rs = DH.el('button', 'USE OFFICIAL LOGO'); rs.type = 'button'; rs.onclick = () => { s.logoPath = ''; DH.resetLogo(); DH.save(); }; lp.append(ch, rs); g.append(DH.el('label', 'Broadcast logo'), lp);
    const ast = DH.el('input', '', { type: 'checkbox', checked: s.autosave !== false }); g.append(DH.el('label', 'Autosave project'), ast); g.autosave = ast;
    const cf = DH.el('input', '', { type: 'checkbox', checked: s.confirmStop !== false }); g.append(DH.el('label', 'Confirm before stopping stream'), cf); g.cf = cf; body._g = g;
    g.append(DH.el('label', 'Brand colours'), DH.el('span', 'Black · Vivid orange #f15a24 · White', { style: 'color:#aaa' }));
    return () => ({ ast: ast.checked, cf: cf.checked });
  }, ['Save', 'Cancel']);
  if (r.button === 'Save') { s.churchName = name.value.trim() || 'DestinyHub Church'; s.autosave = r.value.ast; s.confirmStop = r.value.cf; DH.save(); DH.log('Settings saved.'); }
};

// ---------- Bible favourites / history ----------
function verseDialog(title, list, onClear) {
  return DH.modal(title, body => { if (!list.length) body.append(DH.el('p', 'Nothing here yet.', { style: 'color:#888' }));
    list.forEach(v => { const r = DH.el('div'); r.className = 'listrow'; const b = DH.el('button', `${v.book} ${v.chapter}:${v.verse}`); b.type = 'button'; b.onclick = () => { $('modal').close(); $('churchTabs').querySelector('[data-tab="tabScripture"]').click(); $('bibleSearch').value = `${v.book} ${v.chapter}:${v.verse}`; $('bibleSearch').dispatchEvent(new Event('input')); DH.log('Scripture selected. Press SEND VERSE TO PREVIEW.'); }; r.append(b, DH.el('span', v.text.slice(0, 90))); body.append(r); });
    if (onClear && list.length) { const c = DH.el('button', 'CLEAR LIST'); c.type = 'button'; c.onclick = () => { onClear(); $('modal').close(); }; body.append(c); } return () => true; }, ['Close']);
}
const sameV = (a, b) => a.book === b.book && a.chapter === b.chapter && a.verse === b.verse;

// ---------- init ----------
DH.proInit = () => {
  DH.settings.keys = { ...DEFAULT_KEYS, ...(DH.settings.keys || {}) };
  const theme = lsGet(BIN.theme, 'dark'); document.body.classList.toggle('light', theme === 'light');
  const orig = DH.log; DH.log = m => { orig(m); const r = RULES.find(x => x[0].test(m)); if (r) PRO.toast(r[1], (r[3] ? m + '\n' : '') + r[2], !!r[3]); };
  window.addEventListener('offline', () => PRO.toast('Internet connection lost', 'Cause: this computer is offline. Action: check Wi-Fi or cable. Live: a running stream will keep retrying and resume automatically.', true));
  window.addEventListener('online', () => PRO.toast('Internet is back', 'Streams reconnect automatically.'));
  navigator.mediaDevices && navigator.mediaDevices.addEventListener && navigator.mediaDevices.addEventListener('devicechange', () => DH.log('Device list changed (a camera or microphone was plugged or unplugged).'));
  $('openOutput').addEventListener('click', () => { DH.lastProjectorOpen = true; }); $('closeOutput').addEventListener('click', () => { DH.lastProjectorOpen = false; });
  window.studio.onOutputState && window.studio.onOutputState(open => { DH.lastProjectorOpen = !!open; });
  document.addEventListener('keydown', onKey);
  setInterval(() => { if (DH.settings.autosave !== false) lsSet(BIN.backup, bundle()); }, 300000);
  setInterval(() => { const bar = document.querySelector('#transBar i'); if (bar) bar.style.width = Math.round(DH.fadeProgress() * 100) + '%'; }, 50);
  const wrapUp = () => { // scene lock guards
    ['renameScene', 'deleteScene'].forEach(n => { const o = DH[n]; DH[n] = (...a) => { const s = DH.preview(); if (s && s.locked) { DH.log(`Scene "${s.name}" is locked. Unlock it first.`); return; } return o(...a); }; $(n).onclick = DH[n]; });
  }; wrapUp();
  const ds = DH.drawScenes; DH.drawScenes = () => { ds(); document.querySelectorAll('#sceneList .scene').forEach((b, i) => { const sc = DH.scenes[i]; if (!sc) return; const k = sc.key || sceneIndexKey(i); if (sc.locked || k) b.append(DH.el('small', `${sc.locked ? '🔒 ' : ''}${k}`, { style: 'display:block;opacity:.6' })); }); const lb = $('lockScene'); if (lb && DH.preview()) lb.textContent = DH.preview().locked ? 'UNLOCK' : 'LOCK'; };
  $('btnBlack').onclick = () => PRO.setBlackout(!DH.blackout); $('btnProjects').onclick = PRO.projectsDialog; $('btnKeys').onclick = PRO.editKeys; $('btnBrand').onclick = PRO.brandDialog;
  $('btnTheme').onclick = () => { const light = !document.body.classList.contains('light'); document.body.classList.toggle('light', light); lsSet(BIN.theme, light ? 'light' : 'dark'); };
  $('btnCut').onclick = () => DH.takeLive('cut'); $('btnFade').onclick = () => DH.takeLive('fade'); $('btnBack').onclick = () => DH.returnToPrevious();
  $('dupScene').onclick = async () => { const s = DH.preview(); if (!s) return; await PRO.addSceneFrom(sceneJson(s), s.name + ' copy'); DH.log(`Scene duplicated: ${s.name}`); };
  $('lockScene').onclick = () => { const s = DH.preview(); if (!s) return; s.locked = !s.locked; DH.save(); DH.drawScenes(); DH.log(`Scene ${s.locked ? 'locked' : 'unlocked'}: ${s.name}`); };
  $('keyScene').onclick = async () => { const s = DH.preview(); if (!s) return; const k = await DH.ask('Scene shortcut', 'Type a combination such as Alt+5 or Ctrl+Shift+W (empty = none)', s.key || ''); if (k === null) return; s.key = k.trim(); DH.save(); DH.drawScenes(); };
  $('expScene').onclick = () => { const s = DH.preview(); if (s) download(`${s.name.replace(/[^\w -]/g, '_')}.scene.json`, JSON.stringify({ app: 'DestinyHubScene', scene: sceneJson(s) }, null, 1)); };
  $('impScene').onclick = async () => { const j = await pickFile(); if (!j || j.app !== 'DestinyHubScene' || !j.scene || !Array.isArray(j.scene.sources)) { if (j) DH.log('That is not a DestinyHub scene file.'); return; } const sc = await PRO.addSceneFrom(j.scene); DH.log(`Scene imported: ${sc.name}`); };
  // stop-stream confirmation (capture phase so the original handler only runs after the operator agrees)
  $('stopStream').addEventListener('click', async e => { if (DH.settings.confirmStop === false || e.__confirmed) return; e.stopImmediatePropagation(); const r = await DH.modal('Stop the live broadcast?', b => { b.append(DH.el('p', 'Viewers will lose the stream immediately.')); return () => true; }, ['Stop stream', 'Keep streaming']); if (r.button === 'Stop stream') { const ev = new MouseEvent('click'); ev.__confirmed = true; $('stopStream').dispatchEvent(ev); } }, true);
  // Bible tools
  $('favVerse').onclick = () => { const v = DH.church.verse; if (!v) { DH.log('Select a verse first.'); return; } const f = lsGet(BIN.bible, []); if (f.some(x => sameV(x, v))) { DH.log('Already in favourites.'); return; } f.push({ book: v.book, chapter: v.chapter, verse: v.verse, text: v.text }); lsSet(BIN.bible, f); PRO.toast('Added to favourites', `${v.book} ${v.chapter}:${v.verse}`); };
  $('copyVerse').onclick = async () => { const v = DH.church.verse; if (!v) { DH.log('Select a verse first.'); return; } try { await navigator.clipboard.writeText(`${v.text} — ${v.book} ${v.chapter}:${v.verse} (KJV)`); PRO.toast('Verse copied', ''); } catch { DH.log('Could not copy to the clipboard.'); } };
  $('showFavs').onclick = () => { const f = lsGet(BIN.bible, []); verseDialog('Favourite verses', f, () => lsSet(BIN.bible, [])); };
  $('showHistory').onclick = () => { const h = lsGet(BIN.hist, []); verseDialog('Scripture history (most recent first)', h, () => lsSet(BIN.hist, [])); };
  const up = DH.upsertChurch; DH.upsertChurch = (type, props) => { const s = up(type, props); if (type === 'scripture' && props && props.text && DH.church.verse) { const v = DH.church.verse; let h = lsGet(BIN.hist, []).filter(x => !sameV(x, v)); h.unshift({ book: v.book, chapter: v.chapter, verse: v.verse, text: v.text }); lsSet(BIN.hist, h.slice(0, 40)); } return s; };
  DH.log('Studio 0.7 tools ready: emergency black, shortcuts, scene tools, projects and backup.');
};
