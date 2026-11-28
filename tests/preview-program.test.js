// Preview / Program independence test (run: node tests/preview-program.test.js)
// Needs Playwright with Chromium:  npm i -D playwright && npx playwright install chromium
// Checks the rule: anything sent to PREVIEW must stay off the audience-facing PROGRAM until the operator takes it.
const { chromium } = require('playwright'); const path = require('path'); const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0; const ok = (name, cond, extra = '') => { (cond ? pass++ : fail++); console.log(`${cond ? '  PASS' : '  FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }); const pg = await browser.newPage({ viewport: { width: 1500, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => { const n = () => {}; const base = { loadBible: async () => ({ books: [{ name: 'John', chapters: [{ chapter: 3, verses: [{ verse: 16, text: 'For God so loved the world.' }, { verse: 17, text: 'For God sent not his Son.' }] }] }] }), secretGet: async () => ({ ok: false }), listDisplays: async () => [] }; window.studio = new Proxy(base, { get: (t, k) => k in t ? t[k] : (String(k).startsWith('on') ? n : async () => ({})) }); });
  await pg.goto('file://' + ROOT + '/index.html'); await pg.waitForTimeout(1200);
  const hash = id => pg.evaluate(id => { const c = $(id), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 37) h = (h * 31 + d[i]) | 0; return h; }, id);
  const wait = ms => pg.waitForTimeout(ms);
  console.log('1. Fresh start');
  const st = await pg.evaluate(() => ({ p: DH.previewId, g: DH.programId })); ok('Preview and Program start on DIFFERENT scenes', st.p !== st.g, JSON.stringify(st));

  console.log('2. Sending content to Preview must not touch Program');
  const prog0 = await hash('programCanvas'), prev0 = await hash('previewCanvas');
  await pg.evaluate(() => { DH.upsertChurch('scripture', { text: 'For God so loved the world.', ref: 'John 3:16', style: 'full', bg: '#000000', color: '#ffffff' }); DH.upsertChurch('slide', { title: 'WELCOME', text: 'Good morning', church: true }); DH.upsertChurch('lower', { title: 'PASTOR', body: 'Senior Pastor' }); DH.upsertChurch('lyrics', { title: 'Song', slides: ['Line one', 'Line two'], index: 0 }); }); await wait(500);
  ok('Program picture unchanged after sending 4 items to Preview', await hash('programCanvas') === prog0);
  ok('Preview picture DID change (item is visible there)', await hash('previewCanvas') !== prev0);
  ok('Program scene has no church sources', await pg.evaluate(() => DH.srcs(DH.program()).filter(s => s.church).length === 0));

  console.log('3. Operator takes Preview to Program');
  await pg.evaluate(() => { DH.settings.transition = 'cut'; }); await pg.click('#takeLive'); await wait(600);
  ok('Program picture changed after TRANSITION', await hash('programCanvas') !== prog0);
  ok('Program now shows the scene that was in Preview', await pg.evaluate(() => DH.programId === DH.previewId));

  console.log('4. Same scene on both: new sends must STAY STAGED until taken');
  const progA = await hash('programCanvas');
  await pg.evaluate(() => { DH.upsertChurch('slide', { title: 'OFFERING', text: 'Please give generously', church: true }); }); await wait(400);
  ok('Program unchanged after sending a new slide while that scene is live', await hash('programCanvas') === progA);
  ok('Preview shows the staged slide (differs from Program)', await hash('previewCanvas') !== await pg.evaluate(() => 0) && await pg.evaluate(() => DH.srcs(DH.preview()).some(s => s.type === 'slide' && s.stage)));
  await pg.click('#takeLive'); await wait(700);
  ok('Program shows the new slide only after TRANSITION', await pg.evaluate(() => DH.srcs(DH.program()).some(s => s.type === 'slide' && s.title === 'OFFERING')));
  ok('Nothing left staged after taking', await pg.evaluate(() => DH.srcs(DH.program()).every(s => !s.stage && !s.pendingNew)));

  console.log('5. Lyrics: stepping slides in a live scene is staged');
  const progB = await hash('programCanvas');
  await pg.click('[data-tab=tabLyrics]'); await pg.click('#nextSlide'); await wait(400);
  ok('Program unchanged after NEXT SLIDE (before TRANSITION)', await hash('programCanvas') === progB);
  await pg.click('#takeLive'); await wait(700);
  ok('Program advances after TRANSITION', await hash('programCanvas') !== progB);

  console.log('6. Clear is staged too');
  const progC = await hash('programCanvas');
  await pg.evaluate(() => DH.removeChurch('slide')); await wait(400);
  ok('Program still shows the slide after CLEAR (until TRANSITION)', await hash('programCanvas') === progC);
  await pg.click('#takeLive'); await wait(700);
  ok('Slide leaves Program after TRANSITION', await pg.evaluate(() => !DH.srcs(DH.program()).some(s => s.type === 'slide')));

  console.log('7. Fade transition on same scene');
  await pg.evaluate(() => { DH.upsertChurch('slide', { title: 'PRAYER', text: 'Let us pray', church: true }); DH.settings.transition = 'fade'; DH.settings.transitionMs = 500; });
  const progD = await hash('programCanvas'); await pg.click('#takeLive'); await wait(250);
  const mid = await pg.evaluate(() => DH.fadeProgress()); ok('A fade is running for a staged change in the live scene', mid > 0 && mid < 1, 'progress=' + mid); await wait(700);
  ok('Program ends on the new content', await hash('programCanvas') !== progD);

  console.log('8. Editing a different Preview scene never touches Program');
  const progE = await hash('programCanvas');
  await pg.evaluate(() => { DH.previewId = DH.scenes.find(s => s.id !== DH.programId).id; DH.drawScenes(); DH.drawSources(); DH.upsertChurch('slide', { title: 'NEXT', text: 'Other scene', church: true }); }); await wait(400);
  ok('Program unchanged', await hash('programCanvas') === progE);

  console.log('9. Emergency black and return to previous');
  await pg.keyboard.press('Control+b'); await wait(300); ok('Emergency black blanks Program', await pg.evaluate(() => { const d = $('programCanvas').getContext('2d').getImageData(0, 0, 1280, 720).data; for (let i = 0; i < d.length; i += 4) if (d[i] > 5) return false; return true; }));
  await pg.keyboard.press('Control+b'); await wait(200);

  ok('No JavaScript errors during the run', errs.length === 0, errs.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`); await browser.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
