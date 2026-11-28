'use strict';
$('newScene').onclick = DH.newScene; $('renameScene').onclick = DH.renameScene; $('deleteScene').onclick = DH.deleteScene; $('sceneLeft').onclick = () => DH.moveScene(-1); $('sceneRight').onclick = () => DH.moveScene(1);
$('takeLive').onclick = DH.takeLive; $('clearLog').onclick = () => { $('log').textContent = 'Activity log cleared.\n'; };

function engineStatus() {
  const dot = $('engineDot'), txt = $('engineState'), st = DH.stats.stream;
  const ok = DH.stats.fps > 0; const reconnecting = st && st.state === 'reconnecting';
  dot.className = reconnecting ? 'warn' : ok ? 'on' : ''; txt.textContent = reconnecting ? 'RECONNECTING STREAM…' : ok ? `ENGINE RUNNING · ${DH.stats.fps} FPS${DH.audio.ctx && DH.audio.ctx.state === 'suspended' ? ' · CLICK ANYWHERE TO ENABLE AUDIO' : ''}` : 'ENGINE STARTING…';
}
(async () => {
  DH.load(); DH.proInit(); DH.bindSettings(); DH.fillRecordFormats(); DH.applyCanvasSizes(); DH.drawScenes(); DH.drawSources(); DH.drawMixer(); requestAnimationFrame(DH.frame);
  setInterval(() => { DH.updatePerf(); engineStatus(); DH.updateCountdownLabel(); }, 1000); setInterval(() => DH.retryOffline(), 8000);
  document.addEventListener('click', () => { if (DH.audio.ctx && DH.audio.ctx.state === 'suspended') DH.audio.ctx.resume(); });
  try { await DH.initAudio(); } catch (e) { DH.log('Audio engine could not start: ' + e.message); }
  await DH.restoreAll(); DH.fillDisplays(); await DH.initChurch(); DH.ready = true;
})();
window.addEventListener('beforeunload', () => { DH.saveNow(); DH.sources.forEach(s => DH.cleanupSource(s)); });
