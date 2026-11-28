'use strict';
const A = DH.audio = { ctx: null, master: null, masterAn: null, recDest: null, monitor: null, tap: null, items: [] };

DH.initAudio = async () => {
  if (A.ctx) return;
  const ctx = A.ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  A.master = ctx.createGain(); A.masterAn = ctx.createAnalyser(); A.masterAn.fftSize = 2048; A.limiter = ctx.createDynamicsCompressor(); A.master.connect(A.limiter); DH.applyMasterLimiter();
  A.recDest = ctx.createMediaStreamDestination(); A.monitor = ctx.createGain(); A.monitor.gain.value = 0;
  A.limiter.connect(A.masterAn); A.limiter.connect(A.recDest); A.limiter.connect(A.monitor); A.monitor.connect(ctx.destination);
  // PCM tap for streaming: AudioWorklet first (runs off the main thread), ScriptProcessor as a fallback.
  const silent = ctx.createGain(); silent.gain.value = 0; silent.connect(ctx.destination);
  try {
    await ctx.audioWorklet.addModule('engine/pcm-worklet.js');
    const node = new AudioWorkletNode(ctx, 'dh-pcm', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
    A.limiter.connect(node); node.connect(silent);
    A.tap = { kind: 'worklet', node, setOn: on => node.port.postMessage({ on }), setHandler: cb => { node.port.onmessage = cb ? (m => cb(m.data)) : null; } };
  } catch (e) {
    try {
      const sp = ctx.createScriptProcessor(1024, 2, 2); let on = false, handler = null;
      sp.onaudioprocess = ev => { if (!on || !handler) return; handler({ l: ev.inputBuffer.getChannelData(0).slice(), r: ev.inputBuffer.getChannelData(1).slice(), t: ev.playbackTime + 896 / ctx.sampleRate }); };
      A.limiter.connect(sp); sp.connect(silent);
      A.tap = { kind: 'scriptprocessor', node: sp, setOn: v => { on = v; }, setHandler: cb => { handler = cb; } };
    } catch (e2) { DH.log('Audio tap unavailable (streaming audio disabled): ' + e2.message); }
  }
};
DH.resumeAudio = async () => { await DH.initAudio(); if (A.ctx.state !== 'running') { try { await A.ctx.resume(); } catch {} } };
DH.applyMasterLimiter = () => { const l = A.limiter; if (!l) return; const on = DH.settings.masterLimiter !== false; l.threshold.value = on ? -1.5 : 0; l.knee.value = 0; l.ratio.value = on ? 20 : 1; l.attack.value = .002; l.release.value = .1; };
DH.setMasterMonitor = on => { if (A.monitor) A.monitor.gain.value = on ? 1 : 0; };

// One mixer strip: node -> highpass -> compressor -> gain -> analyser -> master  (+ optional speaker monitor)
// Input -> highpass -> lowpass -> 5-band EQ -> compressor -> noise gate -> trim -> pan -> limiter -> delay -> fader -> meter -> master
DH.FX_DEFAULT = () => ({ trim: 0, pan: 0, invert: false, lpf: 0, eq: [0, 0, 0, 0, 0], gateOn: false, gateThr: -50, gateRel: 250, cThr: -24, cRatio: 4, cAtk: 5, cRel: 250, limOn: false });
DH.EQ_BANDS = [[80, 'lowshelf', '80 Hz'], [250, 'peaking', '250 Hz'], [1000, 'peaking', '1 kHz'], [4000, 'peaking', '4 kHz'], [10000, 'highshelf', '10 kHz']];
DH.FX_PRESETS = { 'Flat (no processing)': () => DH.FX_DEFAULT(), 'Speech / Pastor': () => ({ ...DH.FX_DEFAULT(), eq: [-4, 0, 1, 3, 1], gateOn: true, gateThr: -52, cThr: -22, cRatio: 3.5, limOn: true, hpf: true }), 'Worship vocal': () => ({ ...DH.FX_DEFAULT(), eq: [-3, 0, 0, 2, 3], cThr: -20, cRatio: 3, limOn: true, hpf: true }), 'Choir / ambience': () => ({ ...DH.FX_DEFAULT(), eq: [-2, 0, -1, 1, 2], cThr: -26, cRatio: 2, limOn: true }), 'Noisy room (gate + cut lows)': () => ({ ...DH.FX_DEFAULT(), eq: [-8, -2, 0, 2, 0], gateOn: true, gateThr: -42, gateRel: 180, cThr: -24, cRatio: 4, limOn: true, hpf: true }) };
DH.makeAudioItem = (src, node, label) => {
  const ctx = A.ctx; const f = (t, fr) => { const b = ctx.createBiquadFilter(); b.type = t; b.frequency.value = fr; return b; };
  const hp = f('highpass', 10), lp = f('lowpass', 22000), eq = DH.EQ_BANDS.map(([fr, t]) => { const b = f(t, fr); b.gain.value = 0; if (t === 'peaking') b.Q.value = 1; return b; });
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = 0; comp.ratio.value = 1; const pre = ctx.createAnalyser(); pre.fftSize = 1024; const gateG = ctx.createGain(), trim = ctx.createGain(), pan = ctx.createStereoPanner(), lim = ctx.createDynamicsCompressor(); lim.knee.value = 0; lim.attack.value = .002; lim.release.value = .1;
  const dly = ctx.createDelay(2), gain = ctx.createGain(), an = ctx.createAnalyser(); an.fftSize = 2048; const mon = ctx.createGain(); mon.gain.value = 0;
  const chain = [hp, lp, ...eq, comp, gateG, trim, pan, lim, dly, gain]; node.connect(chain[0]); for (let k = 0; k < chain.length - 1; k++) chain[k].connect(chain[k + 1]); comp.connect(pre);
  gain.connect(an); an.connect(A.master); gain.connect(mon); mon.connect(ctx.destination);
  const item = { srcId: src.id, label, node, hp, lp, eq, comp, pre, gateG, trim, pan, lim, chain, dly, delayMs: src.delayMs || 0, chMode: src.chMode || 'stereo', gain, an, mon, level: src.level ?? 1, muted: !!src.muted, hpf: !!src.hpf, compOn: !!src.compOn, fx: { ...DH.FX_DEFAULT(), ...(src.fx || {}) }, monitor: false, gate: true, buf: new Float32Array(1024), pbuf: new Float32Array(1024), peak: 0, gateOpen: true };
  DH.applyAudio(item); A.items.push(item); return item;
};
DH.applyAudio = it => {
  const fx = it.fx, now = A.ctx.currentTime;
  it.gain.gain.value = (it.muted || !it.gate) ? 0 : it.level;
  it.hp.frequency.value = it.hpf ? 90 : 10; it.lp.frequency.value = fx.lpf > 0 ? fx.lpf : 22000; it.eq.forEach((b, k) => { b.gain.value = fx.eq[k] || 0; });
  if (it.compOn) { it.comp.threshold.value = fx.cThr; it.comp.knee.value = 12; it.comp.ratio.value = fx.cRatio; it.comp.attack.value = fx.cAtk / 1000; it.comp.release.value = fx.cRel / 1000; } else { it.comp.threshold.value = 0; it.comp.ratio.value = 1; }
  it.trim.gain.value = Math.pow(10, (fx.trim || 0) / 20) * (fx.invert ? -1 : 1); it.pan.pan.value = DH.clamp(fx.pan || 0, -1, 1);
  it.lim.threshold.value = fx.limOn ? -2 : 0; it.lim.ratio.value = fx.limOn ? 20 : 1;
  if (!fx.gateOn) it.gateG.gain.setTargetAtTime(1, now, .02);
  const m = it.chMode || 'stereo'; it.gain.channelCount = m === 'mono' ? 1 : 2; it.gain.channelCountMode = m === 'mono' ? 'explicit' : 'max'; it.dly.delayTime.value = Math.max(0, Math.min(2000, it.delayMs || 0)) / 1000; it.mon.gain.value = it.monitor ? 1 : 0;
  const s = DH.sources.get(it.srcId); if (s) { s.level = it.level; s.muted = it.muted; s.hpf = it.hpf; s.compOn = it.compOn; s.delayMs = it.delayMs || 0; s.chMode = it.chMode || 'stereo'; s.fx = JSON.parse(JSON.stringify(fx)); }
};
// Noise gate: runs ~30x per second, reads the signal BEFORE the gate and opens/closes it smoothly
setInterval(() => {
  if (!A.ctx) return; const now = A.ctx.currentTime;
  A.items.forEach(it => { const fx = it.fx; if (!fx.gateOn) return; it.pre.getFloatTimeDomainData(it.pbuf); let s = 0; for (let k = 0; k < it.pbuf.length; k++) s += it.pbuf[k] * it.pbuf[k]; const db = 10 * Math.log10(s / it.pbuf.length + 1e-12); const open = db > fx.gateThr || (it.gateOpen && db > fx.gateThr - 4); if (open !== it.gateOpen) { it.gateOpen = open; } it.gateG.gain.setTargetAtTime(open ? 1 : 0, now, open ? .008 : Math.max(.02, fx.gateRel / 1000 / 3)); });
}, 30);
DH.removeAudioItem = it => {
  if (!it) return; A.items = A.items.filter(x => x !== it);
  try { it.node.disconnect(); it.chain.forEach(n => n.disconnect()); it.pre.disconnect(); it.mon.disconnect(); it.an.disconnect(); } catch {}
  DH.drawMixer();
};
// Video-file audio is audible only while its scene is on Program
DH.updateAudioGates = () => {
  A.items.forEach(it => { const s = DH.sources.get(it.srcId); if (s && s.type === 'video') { const sc = DH.sceneOf(s.id); it.gate = !!sc && sc.id === DH.programId && s.visible !== false; DH.applyAudio(it); } });
};
const toDb = peak => peak > 0 ? 20 * Math.log10(peak) : -90;
const dbPct = db => DH.clamp((db + 60) / 60, 0, 1) * 100;
const FALL_DB = 2.2; // meter falls ~33 dB per second, rises instantly
const readPeak = (an, buf) => { an.getFloatTimeDomainData(buf); let p = 0; for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > p) p = v; } return p; };
DH.updateMeters = () => {
  if (!A.ctx) return;
  A.items.forEach(it => { const p = readPeak(it.an, it.buf); it.peak = p; it.peakDb = Math.max(toDb(p), (it.peakDb ?? -90) - FALL_DB); const bar = it.meterEl; if (bar) bar.style.height = (100 - dbPct(it.peakDb)) + '%'; });
  const mb = $('masterMeter'); if (mb) { if (!A.mbuf) A.mbuf = new Float32Array(1024); A.mdb = Math.max(toDb(readPeak(A.masterAn, A.mbuf)), (A.mdb ?? -90) - FALL_DB); mb.style.height = (100 - dbPct(A.mdb)) + '%'; }
};
DH.drawMixer = () => {
  const box = $('audioList'); if (!box) return; box.replaceChildren();
  if (!A.items.length) { box.append(DH.el('p', 'No audio inputs yet. Add a microphone, desktop audio or a video file.', { style: 'padding:10px 12px;color:#888;margin:0' })); return; }
  const fmtDb = lv => lv <= 0 ? '-inf dB' : (20 * Math.log10(lv)).toFixed(1) + ' dB';
  A.items.forEach(it => {
    const st = DH.el('div'); st.className = 'strip'; const name = DH.el('div', it.label, { className: 'stripName', title: it.label }); const chSel = DH.el('select', '', { className: 'chSel', title: 'Channel mode' }); [['mono', 'Mono'], ['stereo', 'Stereo'], ['surround', 'Surround*']].forEach(([v, t]) => chSel.append(DH.el('option', t, { value: v }))); chSel.value = it.chMode || 'stereo'; chSel.title = 'Mono mixes left+right together. *Surround is mixed down to stereo for streaming.'; chSel.onchange = () => { it.chMode = chSel.value; DH.applyAudio(it); DH.save(); }; const db = DH.el('div', fmtDb(it.level), { className: 'stripDb' });
    const body = DH.el('div'); body.className = 'stripBody';
    const slider = DH.el('input', '', { type: 'range', min: 0, max: 200, value: Math.round(it.level * 100), className: 'vfader', title: 'Volume' }); slider.oninput = () => { it.level = slider.value / 100; db.textContent = fmtDb(it.level); DH.applyAudio(it); DH.save(); };
    const meter = DH.el('div'); meter.className = 'meter v'; it.meterEl = DH.el('i'); meter.append(it.meterEl); body.append(slider, meter);
    const btns = DH.el('div'); btns.className = 'stripBtns';
    const mute = DH.el('button', it.muted ? '🔇' : '🔊', { title: 'Mute / unmute' }); if (it.muted) mute.classList.add('muted'); mute.onclick = () => { it.muted = !it.muted; DH.applyAudio(it); mute.textContent = it.muted ? '🔇' : '🔊'; mute.classList.toggle('muted', it.muted); DH.save(); };
    const mon = DH.el('button', '🎧', { title: 'Monitor on this computer (use headphones)' }); if (it.monitor) mon.classList.add('on'); mon.onclick = () => { it.monitor = !it.monitor; DH.applyAudio(it); mon.classList.toggle('on', it.monitor); };
    const cfg = DH.el('button', '⚙', { title: 'Effects rack: EQ, gate, compressor, limiter, pan…' }); cfg.onclick = () => DH.openFxRack(it);
    btns.append(mute, mon, cfg); st.append(name, chSel, db, body, btns); box.append(st);
  });
};
