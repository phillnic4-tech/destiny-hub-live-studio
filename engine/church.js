'use strict';
const CH = DH.church = { bible: null, verse: null, verseList: [], lyricsId: null, songs: [] };
const SONG_KEY = 'dh-songs';

// ---- helpers ----
DH.findChurch = (type, id) => { if (id && DH.sources.has(id)) return DH.sources.get(id); const sc = DH.preview(); return DH.srcs(sc).find(s => s.type === type && s.church) || null; };
// Update the existing overlay of this type in the Preview scene, or create it (never stacks duplicates).
// PREVIEW / PROGRAM SAFETY: when the scene being edited is ALSO on air, changes are STAGED (shown in Preview only)
// and go live only when the operator presses TRANSITION / CUT / FADE (DH.commitStage).
DH.onAir = s => { const sc = DH.sceneOf(s.id); return !!sc && sc.id === DH.programId; };
DH.eff = s => s.stage ? { ...s, ...s.stage } : s;
DH.setChurch = (s, props) => { if (DH.onAir(s)) s.stage = { ...(s.stage || {}), ...props }; else Object.assign(s, props); s._fit = null; };
DH.hasStaged = scene => !!scene && DH.srcs(scene).some(s => s.stage || s.pendingNew);
DH.commitStage = scene => {
  if (!scene) return; DH.srcs(scene).slice().forEach(s => {
    if (s.stage && s.stage._remove) { scene.sources = scene.sources.filter(id => id !== s.id); DH.sources.delete(s.id); return; }
    if (s.stage) { Object.assign(s, s.stage); s.stage = null; s._fit = null; } s.pendingNew = false;
  });
};
DH.upsertChurch = (type, props) => {
  const scene = DH.preview(); if (!scene) return null; const live = scene.id === DH.programId;
  let s = DH.srcs(scene).find(x => x.type === type && x.church && !(x.stage && x.stage._remove));
  if (!s) s = DH.srcs(scene).find(x => x.type === type && x.church); // re-adding something staged for removal
  if (s) { if (s.stage && s.stage._remove) { const { _remove, ...rest } = s.stage; s.stage = rest; } DH.setChurch(s, props); }
  else { s = DH.makeSource(type, { name: { scripture: 'Scripture', lyrics: 'Worship Lyrics', lower: 'Lower Third', countdown: 'Service Countdown', slide: 'Presentation Slide' }[type], ...props }); if (live) s.pendingNew = true; DH.sources.set(s.id, s); scene.sources.push(s.id); }
  DH.save(); DH.drawSources(); return s;
};
DH.removeChurch = type => { const s = DH.srcs(DH.preview()).find(x => x.type === type && x.church); if (!s) return; if (s.pendingNew || !DH.onAir(s)) DH.removeSource(s); else { s.stage = { ...(s.stage || {}), _remove: true }; DH.drawSources(); DH.log('Cleared in Preview. It leaves Program when you press TRANSITION.'); } };

// ---- tabs ----
$('churchTabs').querySelectorAll('button').forEach(b => b.onclick = () => {
  $('churchTabs').querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.tabpane').forEach(p => { p.hidden = p.id !== b.dataset.tab; });
});

// ---- Bible ----
const flat = () => { if (CH.bible && !CH.bible._flat) { const f = []; CH.bible.books.forEach((b, bi) => b.chapters.forEach(c => c.verses.forEach(v => f.push({ bi, b: b.name, c: c.chapter, v: v.verse, t: v.text, lc: (b.name + ' ' + c.chapter + ':' + v.verse + ' ' + v.text).toLowerCase() })))); CH.bible._flat = f; } return CH.bible._flat; };
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
function parseRef(q) {
  const m = /^\s*([1-3]?\s*[a-z][a-z .]*?)\s*(\d+)?\s*(?::\s*(\d+))?\s*$/i.exec(q); if (!m || !CH.bible) return null;
  const key = norm(m[1]); if (key.length < 2) return null; const books = CH.bible.books;
  let bi = books.findIndex(b => norm(b.name) === key); if (bi < 0) bi = books.findIndex(b => norm(b.name).startsWith(key)); if (bi < 0) return null;
  return { bi, chapter: m[2] ? Number(m[2]) : null, verse: m[3] ? Number(m[3]) : null };
}
function fillChapters() { if (!CH.bible) return; const b = CH.bible.books[$('bibleBook').selectedIndex]; $('bibleChapter').replaceChildren(...b.chapters.map(c => DH.el('option', `Chapter ${c.chapter}`, { value: c.chapter }))); }
function pickVerse(item, el) { CH.verse = item; document.querySelectorAll('.verse').forEach(x => x.classList.remove('chosen')); if (el) el.classList.add('chosen'); $('sendVerse').disabled = false; }
function verseButton(item) { const b = DH.el('button', `${item.book} ${item.chapter}:${item.verse} — ${item.text}`); b.className = 'verse'; b.onclick = () => { pickVerse(item, b); }; b.ondblclick = () => { pickVerse(item, b); sendVerse(); }; return b; }
function showChapter(scrollTo) {
  if (!CH.bible) return; const b = CH.bible.books[$('bibleBook').selectedIndex], c = b?.chapters.find(x => x.chapter === Number($('bibleChapter').value)); const box = $('bibleResults'); box.replaceChildren(); if (!c) return;
  CH.verseList = c.verses.map(v => ({ book: b.name, chapter: c.chapter, verse: v.verse, text: v.text })); let target = null;
  CH.verseList.forEach(it => { const el = verseButton(it); if (scrollTo && it.verse === scrollTo) target = { it, el }; box.append(el); });
  if (target) { pickVerse(target.it, target.el); target.el.scrollIntoView({ block: 'center' }); }
}
function searchBible(q) {
  if (!CH.bible) return; q = q.trim(); const box = $('bibleResults'); if (!q) { showChapter(); return; }
  const ref = parseRef(q);
  if (ref && (ref.chapter || /^[1-3]?\s*[a-z]+$/i.test(q) && !flat().some(x => x.lc.includes(q.toLowerCase())))) {
    $('bibleBook').selectedIndex = ref.bi; fillChapters(); const b = CH.bible.books[ref.bi]; const ch = b.chapters.find(c => c.chapter === (ref.chapter || 1)) || b.chapters[0]; $('bibleChapter').value = ch.chapter; showChapter(ref.verse); return;
  }
  box.replaceChildren(); const terms = q.toLowerCase().split(/\s+/).filter(Boolean); let found = 0;
  for (const x of flat()) if (terms.every(t => x.lc.includes(t))) { box.append(verseButton({ book: x.b, chapter: x.c, verse: x.v, text: x.t })); if (++found >= 100) break; }
  if (!found) box.textContent = 'No matching KJV verses found.';
}
function sendVerse() {
  if (!CH.verse) return; const v = CH.verse; const style = $('scriptureStyle').value;
  const geo = style === 'lower' ? { x: .04, y: .62, w: .92, h: .3 } : { x: 0, y: 0, w: 1, h: 1 };
  DH.upsertChurch('scripture', { text: v.text, ref: `${v.book} ${v.chapter}:${v.verse}`, style, bg: $('scriptureBg').value, color: $('scriptureColor').value, maxSize: Number($('scriptureSize').value), ...geo });
  DH.log(`Scripture in Preview: ${v.book} ${v.chapter}:${v.verse}. Press TAKE PREVIEW TO LIVE.`);
}
function stepVerse(d) {
  const i = CH.verseList.findIndex(x => CH.verse && x.verse === CH.verse.verse && x.chapter === CH.verse.chapter && x.book === CH.verse.book); const n = CH.verseList[i + d]; if (!n) return;
  const els = document.querySelectorAll('.verse'); pickVerse(n, els[i + d]); els[i + d]?.scrollIntoView({ block: 'nearest' }); sendVerse();
}
['scriptureStyle', 'scriptureBg', 'scriptureColor', 'scriptureSize'].forEach(id => $(id).addEventListener('input', () => { const s = DH.findChurch('scripture'); if (s && CH.verse) sendVerse(); }));
$('bibleBook').onchange = () => { fillChapters(); showChapter(); }; $('bibleChapter').onchange = () => showChapter();
let searchTimer = null; $('bibleSearch').oninput = e => { clearTimeout(searchTimer); const v = e.target.value; searchTimer = setTimeout(() => searchBible(v), 220); };
$('sendVerse').onclick = sendVerse; $('prevVerse').onclick = () => stepVerse(-1); $('nextVerse').onclick = () => stepVerse(1);
DH.loadBible = async () => {
  const b = await window.studio.loadBible();
  if (b.error) { $('bibleState').textContent = 'NOT BUNDLED'; $('bibleResults').textContent = b.error; return; }
  CH.bible = b; $('bibleState').textContent = `OFFLINE KJV · ${b.books.length} BOOKS`; $('bibleBook').replaceChildren(...b.books.map(x => DH.el('option', x.name))); fillChapters(); showChapter();
};

// ---- Lyrics ----
const loadSongs = () => { try { CH.songs = JSON.parse(localStorage.getItem(SONG_KEY) || '[]'); } catch { CH.songs = []; } };
const saveSongs = () => { try { localStorage.setItem(SONG_KEY, JSON.stringify(CH.songs)); } catch {} };
function drawSongs() { const sel = $('songSelect'); sel.replaceChildren(DH.el('option', 'Saved songs…', { value: '' }), ...CH.songs.map((s, i) => DH.el('option', s.title, { value: i }))); }
function splitSlides(text) { return text.replace(/\r/g, '').split(/\n\s*\n/).map(x => x.trim()).filter(Boolean); }
function drawSlideChips() {
  const box = $('lyricSlides'); box.replaceChildren(); const src = DH.findChurch('lyrics', CH.lyricsId); if (!src) return; const s = DH.eff(src);
  s.slides.forEach((t, i) => { const b = DH.el('button', `${i + 1}. ${t.split('\n')[0]}`); if (i === s.index) b.className = 'on'; b.onclick = () => { DH.setChurch(src, { index: i }); drawSlideChips(); DH.save(); }; box.append(b); });
}
function loadLyrics() {
  const slides = splitSlides($('lyricsText').value); if (!slides.length) { DH.log('Paste lyrics first. Separate slides with a blank line.'); return; }
  const s = DH.upsertChurch('lyrics', { title: $('songTitle').value.trim(), slides, index: 0 }); CH.lyricsId = s.id; drawSlideChips(); DH.log(`Lyrics loaded in Preview: ${slides.length} slides.`);
}
function stepSlide(d) { const src = DH.findChurch('lyrics', CH.lyricsId); if (!src) return false; const s = DH.eff(src); if (!s.slides.length) return false; DH.setChurch(src, { index: DH.clamp(s.index + d, 0, s.slides.length - 1) }); DH.save(); drawSlideChips(); return true; }
$('loadLyrics').onclick = loadLyrics; $('prevSlide').onclick = () => stepSlide(-1); $('nextSlide').onclick = () => stepSlide(1); $('clearLyrics').onclick = () => { DH.removeChurch('lyrics'); CH.lyricsId = null; drawSlideChips(); };
$('saveSong').onclick = () => { const title = $('songTitle').value.trim(), text = $('lyricsText').value.trim(); if (!title || !text) { DH.log('Enter a song title and lyrics to save.'); return; } const i = CH.songs.findIndex(x => x.title === title); if (i >= 0) CH.songs[i].text = text; else CH.songs.push({ title, text }); saveSongs(); drawSongs(); DH.log(`Song saved: ${title}`); };
$('deleteSong').onclick = () => { const i = Number($('songSelect').value); if ($('songSelect').value === '' || !CH.songs[i]) return; DH.log(`Song deleted: ${CH.songs[i].title}`); CH.songs.splice(i, 1); saveSongs(); drawSongs(); };
$('songSelect').onchange = () => { const s = CH.songs[Number($('songSelect').value)]; if ($('songSelect').value !== '' && s) { $('songTitle').value = s.title; $('lyricsText').value = s.text; } };

// ---- Lower third / countdown / slide ----
$('sendAnnouncement').onclick = () => { const title = $('announcementTitle').value.trim(), body = $('announcementBody').value.trim(); if (!title && !body) return; DH.upsertChurch('lower', { title, body }); DH.log('Lower third in Preview.'); };
$('clearAnnouncement').onclick = () => DH.removeChurch('lower');
$('sendSlide').onclick = () => { const title = $('slideTitle').value.trim(), text = $('slideText').value.trim(); if (!title && !text) return; DH.upsertChurch('slide', { title, text }); DH.log('Slide in Preview.'); };
$('clearSlide').onclick = () => DH.removeChurch('slide');
$('startCountdown').onclick = () => { const m = Math.max(1, Number($('countdownMinutes').value) || 5); DH.upsertChurch('countdown', { label: $('countdownLabel').value.trim() || 'SERVICE BEGINS IN', endsAt: Date.now() + m * 60000, total: m * 60 }); DH.log(`Countdown started: ${m} min (in Preview).`); };
$('clearCountdown').onclick = () => { DH.removeChurch('countdown'); $('countdownState').textContent = 'Ready'; };
DH.updateCountdownLabel = () => { const s = DH.srcs(DH.preview()).concat(DH.srcs(DH.program())).find(x => x.type === 'countdown' && x.endsAt); $('countdownState').textContent = s ? (s.endsAt > Date.now() ? 'Running' : 'Complete') : 'Ready'; };

// ---- keyboard ----
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); DH.takeLive(); return; }
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || $('modal').open) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown') { if (stepSlide(1)) e.preventDefault(); }
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { if (stepSlide(-1)) e.preventDefault(); }
});
DH.initChurch = async () => { loadSongs(); drawSongs(); await DH.loadBible(); };
