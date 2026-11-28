'use strict';
const B = DH.broadcast = { recording: false, streaming: false, outputOpen: false, outputMode: 'none' };
const toU8 = d => d instanceof ArrayBuffer ? new Uint8Array(d.slice(0)) : new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));

// ================= RECORDING =================
// MP4/MKV are offered only when the browser promises H.264, so a file is never silently VP9.
const MIMES = { mp4: ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1,opus'], mkv: ['video/x-matroska;codecs=avc1,opus', 'video/x-matroska;codecs=avc1'], webm: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'] };
const NAMES = { mp4: 'MP4 (H.264) — easiest to share', mkv: 'MKV (H.264) — safest if the PC crashes', webm: 'WebM (VP9)' };
const mimeFor = f => (MIMES[f] || []).find(t => MediaRecorder.isTypeSupported(t));
DH.fillRecordFormats = () => {
  const sel = $('recordFormat'); sel.replaceChildren(); Object.keys(MIMES).filter(f => mimeFor(f)).forEach(f => sel.append(DH.el('option', NAMES[f], { value: f })));
  if (!sel.options.length) { DH.log('This system cannot record video.'); return; }
  sel.value = mimeFor(DH.settings.recordFormat) ? DH.settings.recordFormat : sel.options[0].value;
};
let rec = null;
async function startRecord() {
  try {
    await DH.resumeAudio(); const fmt = $('recordFormat').value, mime = mimeFor(fmt); if (!mime) throw new Error('Format not supported here.');
    const file = await window.studio.beginRecording(mime); if (file.canceled) return; if (!file.ok) throw new Error(file.message || 'Could not create the recording file.');
    const vtrack = $('programCanvas').captureStream(DH.settings.fps).getVideoTracks()[0], atracks = DH.audio.recDest.stream.getAudioTracks().map(t => t.clone());
    const stream = new MediaStream([vtrack, ...atracks]); let queue = Promise.resolve(); const id = file.id;
    const r = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: DH.clamp(Number($('recordKbps').value) || 5000, 1000, 30000) * 1000, audioBitsPerSecond: 192000 });
    r.ondataavailable = e => { if (e.data.size) queue = queue.then(async () => window.studio.writeRecordingChunk(id, new Uint8Array(await e.data.arrayBuffer()))); };
    r.onerror = e => DH.log(`Recorder error: ${e.error?.message || 'unknown'}`);
    r.onstop = async () => { try { await queue; const res = await window.studio.finishRecording(id); DH.log(res.ok ? `Recording saved: ${res.filePath}` : `Recording save failed: ${res.message}`); } catch (e) { DH.log(`Recording save failed: ${e.message}`); } stream.getTracks().forEach(t => t.stop()); B.recording = false; refreshOutputUi(); };
    r.start(1000); rec = r; B.recording = true; refreshOutputUi(); DH.log(`Recording started (${fmt.toUpperCase()}). Data is written to disk every second.`);
  } catch (e) { DH.log(`Recording failed: ${e.message}`); }
}
function stopRecord() { if (rec && rec.state !== 'inactive') { rec.stop(); $('outputStatus').textContent = 'Finalizing recording…'; } }

// ================= STREAMING (native RTMP / RTMPS) =================
let enc = null; // { venc, aenc, mode, ac0, fps, frameIdx, forceKey, audioOrigin, audioFrames }
const avcCodec = (w, fps) => w > 1280 ? (fps > 30 ? 'avc1.4D402A' : 'avc1.4D4028') : (fps > 30 ? 'avc1.4D4020' : 'avc1.4D401F');
async function startStream() {
  const s = DH.settings;
  try {
    if (!window.VideoEncoder) throw new Error('This system cannot encode video for streaming.');
    const url = $('streamUrl').value.trim(); let key = $('streamKey').value.trim();
    if (!key) { const r = await window.studio.secretGet('streamKey'); if (r.ok) key = r.value; }
    if (!url || !key) throw new Error('Enter the server URL and the stream key first.');
    await DH.resumeAudio(); if (!DH.audio.tap) throw new Error('The audio tap is unavailable, so audio cannot be streamed.');
    const [W, H] = DH.dims(), fps = s.fps, vk = DH.clamp(Number($('videoKbps').value) || 2500, 500, 12000), ak = DH.clamp(Number($('audioKbps').value) || 128, 64, 320);
    let mode = null; if (window.AudioEncoder) { try { if ((await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: ak * 1000 })).supported) mode = 'aac'; } catch {} }
    if (!mode) { const caps = await window.studio.audioCapabilities(); if (caps.ffmpeg) mode = 'pcm'; }
    if (!mode) throw new Error('No AAC audio encoder is available on this computer. Use the official DestinyHub build, which includes one.');
    const vcfg = { codec: avcCodec(W, fps), width: W, height: H, bitrate: vk * 1000, framerate: fps, latencyMode: 'realtime', avc: { format: 'avc' }, bitrateMode: 'constant' };
    let hw = null; for (const h of ['prefer-hardware', 'no-preference']) { if ((await VideoEncoder.isConfigSupported({ ...vcfg, hardwareAcceleration: h })).supported) { hw = h; break; } }
    if (!hw) throw new Error('This computer cannot encode H.264 video.');
    $('outputStatus').textContent = 'Connecting to the stream server…'; $('startStream').disabled = true;
    const res = await window.studio.streamStart({ url, key, width: W, height: H, fps, videoKbps: vk, audioKbps: ak, sampleRate: 48000, audioMode: mode });
    if (!res.ok) throw new Error(res.message);
    const e = enc = { mode, fps, ac0: DH.audio.ctx.currentTime, frameIdx: 0, forceKey: true, audioOrigin: null, audioFrames: 0 };
    e.venc = new VideoEncoder({ output: (chunk, meta) => { if (meta && meta.decoderConfig && meta.decoderConfig.description) window.studio.streamVideoConfig(toU8(meta.decoderConfig.description)); const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); window.studio.streamVideo(chunk.timestamp / 1000, chunk.type === 'key', b); }, error: err => { DH.log('Video encoder error: ' + err.message); stopStream(); } });
    e.venc.configure({ ...vcfg, hardwareAcceleration: hw });
    if (mode === 'aac') {
      e.aenc = new AudioEncoder({ output: (chunk, meta) => { if (meta && meta.decoderConfig && meta.decoderConfig.description) window.studio.streamAudioConfig(toU8(meta.decoderConfig.description)); const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); window.studio.streamAudio(chunk.timestamp / 1000, b); }, error: err => { DH.log('Audio encoder error: ' + err.message); stopStream(); } });
      e.aenc.configure({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: ak * 1000, aac: { format: 'aac' } });
    }
    DH.audio.tap.setHandler(onPcm); DH.audio.tap.setOn(true);
    B.streaming = true; DH.stats.encDrops = 0; refreshOutputUi(); DH.log(`Streaming to ${url} — ${W}×${H} ${fps}fps, video ${vk} kbps ${hw === 'prefer-hardware' ? '(hardware)' : '(software)'} H.264, audio ${ak} kbps AAC${mode === 'pcm' ? ' (bundled encoder)' : ''}.`);
  } catch (err) { DH.log(`Streaming failed: ${err.message}`); $('outputStatus').textContent = err.message; await teardownStream(); refreshOutputUi(); }
}
function onPcm(d) {
  const e = enc; if (!e) return; const sr = 48000;
  if (e.audioOrigin === null) e.audioOrigin = Math.max(0, d.t - 896 / sr - e.ac0);
  const tsSec = e.audioOrigin + e.audioFrames / sr; e.audioFrames += 1024;
  if (e.mode === 'aac') {
    const data = new Float32Array(2048); data.set(d.l, 0); data.set(d.r, 1024);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: 1024, numberOfChannels: 2, timestamp: Math.round(tsSec * 1e6), data }); e.aenc.encode(ad); ad.close();
  } else {
    const pcm = new Int16Array(2048); for (let i = 0; i < 1024; i++) { pcm[i * 2] = DH.clamp(d.l[i], -1, 1) * 32767; pcm[i * 2 + 1] = DH.clamp(d.r[i], -1, 1) * 32767; }
    window.studio.streamPcm(new Uint8Array(pcm.buffer), Math.round(e.audioOrigin * 1000));
  }
}
function encodeFrame() {
  const e = enc; if (!e || !e.venc || e.venc.state !== 'configured') return;
  if (e.venc.encodeQueueSize > 3) { DH.stats.encDrops++; return; }
  const ts = Math.round((DH.audio.ctx.currentTime - e.ac0) * 1e6); const frame = new VideoFrame($('programCanvas'), { timestamp: ts });
  const key = e.forceKey || e.frameIdx % (e.fps * 2) === 0; e.forceKey = false; e.frameIdx++; e.venc.encode(frame, { keyFrame: key }); frame.close();
}
async function teardownStream() {
  const e = enc; enc = null; B.streaming = false;
  try { if (DH.audio.tap) { DH.audio.tap.setOn(false); DH.audio.tap.setHandler(null); } } catch {}
  if (e) { for (const x of [e.venc, e.aenc]) { try { if (x && x.state !== 'closed') x.close(); } catch {} } }
  try { await window.studio.streamStop(); } catch {}
}
async function stopStream() { await teardownStream(); refreshOutputUi(); DH.log('Stream stopped.'); }
window.studio.onNeedKeyframe(() => { if (enc) enc.forceKey = true; });
window.studio.onStreamState(s => {
  const badge = $('liveBadge');
  if (s.state === 'live') { badge.textContent = 'LIVE'; badge.className = 'live'; $('outputStatus').textContent = 'Streaming live.'; }
  else if (s.state === 'reconnecting') { badge.textContent = 'RECONNECTING'; badge.className = 'warn'; $('outputStatus').textContent = 'Connection lost. Reconnecting automatically…'; DH.log('Stream connection lost. Reconnecting…'); }
  else if (s.state === 'connecting') { badge.textContent = 'CONNECTING'; badge.className = 'warn'; }
  else if (s.state === 'error') { DH.log('Stream stopped: ' + s.error); $('outputStatus').textContent = s.error; teardownStream().then(refreshOutputUi); }
  else if (s.state === 'idle') { badge.textContent = 'OFFLINE'; badge.className = ''; $('streamHealth').textContent = 'Stream idle.'; }
});
window.studio.onStreamStats(st => {
  DH.stats.stream = st; if (st.state === 'idle') return;
  $('streamHealth').textContent = `${st.state.toUpperCase()} · ${st.kbps} kbps out · buffer ${st.bufferedKB} KB · dropped video ${st.droppedVideo} (encoder ${DH.stats.encDrops}) · reconnects ${st.reconnects} · up ${Math.floor(st.uptimeSec / 60)}m ${st.uptimeSec % 60}s${st.lastError ? ' · last: ' + st.lastError : ''}`;
});
function refreshOutputUi() {
  $('startRecord').disabled = B.recording; $('stopRecord').disabled = !B.recording; $('startStream').disabled = B.streaming; $('stopStream').disabled = !B.streaming;
  ['resolution', 'fps'].forEach(id => { $(id).disabled = B.streaming || B.recording; });
  if (!B.streaming) { $('liveBadge').textContent = B.recording ? 'RECORDING' : 'OFFLINE'; $('liveBadge').className = B.recording ? 'live' : ''; }
  if (!B.streaming && !B.recording) $('outputStatus').textContent = 'Engine ready.'; else if (B.recording && !B.streaming) $('outputStatus').textContent = 'Recording live Program…';
}
$('startRecord').onclick = startRecord; $('stopRecord').onclick = stopRecord; $('startStream').onclick = startStream; $('stopStream').onclick = stopStream;
$('saveKey').onclick = async () => { const k = $('streamKey').value.trim(); const r = await window.studio.secretSet('streamKey', k); if (r.ok) { $('streamKey').value = ''; $('streamKey').placeholder = k ? 'Key saved (hidden)' : 'Paste stream key'; DH.log(k ? 'Stream key saved (encrypted).' : 'Stream key cleared.'); } else DH.log(r.message); };

// ================= PROJECTOR / LIVE OUTPUT =================
let outPc = null, lastJpeg = 0;
function stopLoopback() { if (outPc) { try { outPc.close(); } catch {} outPc = null; } B.outputMode = 'none'; }
async function startLoopback() {
  stopLoopback(); const pc = outPc = new RTCPeerConnection({ iceServers: [] }); const stream = DH.projCanvas().captureStream(DH.settings.fps);
  // Local link: never let WebRTC shrink the picture or starve the bitrate (the projector must stay sharp).
  stream.getTracks().forEach(t => { try { t.contentHint = 'detail'; } catch {} const snd = pc.addTrack(t, stream); try { const p = snd.getParameters(); p.encodings = p.encodings && p.encodings.length ? p.encodings : [{}]; Object.assign(p.encodings[0], { maxBitrate: 12e6, scaleResolutionDownBy: 1, maxFramerate: DH.settings.fps }); p.degradationPreference = 'maintain-resolution'; snd.setParameters(p).catch(() => {}); } catch {} });
  pc.onconnectionstatechange = () => { if (pc !== outPc) return; if (pc.connectionState === 'connected') { B.outputMode = 'rtc'; DH.log('Projector output running at full frame rate.'); } else if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) { B.outputMode = 'jpeg'; } };
  const offer = await pc.createOffer(); const boost = 'x-google-start-bitrate=9000;x-google-min-bitrate=5000;x-google-max-bitrate=12000';
  let sdp = offer.sdp; [...sdp.matchAll(/a=rtpmap:(\d+) (?:VP8|VP9|H264|AV1)\/90000/g)].map(m => m[1]).forEach(pt => { const re = new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`); sdp = re.test(sdp) ? sdp.replace(re, (_m, f) => `a=fmtp:${pt} ${f};${boost}`) : sdp.replace(new RegExp(`(a=rtpmap:${pt} [^\\r\\n]*\\r\\n)`), `$1a=fmtp:${pt} ${boost}\r\n`); });
  await pc.setLocalDescription({ type: 'offer', sdp });
  await new Promise(res => { if (pc.iceGatheringState === 'complete') return res(); const t = setTimeout(res, 3000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); });
  B.outputMode = 'jpeg'; window.studio.sendOutputSignal({ kind: 'offer', sdp: pc.localDescription.sdp });
}
window.studio.onOutputSignal(async m => { if (m.kind === 'answer' && outPc && outPc.signalingState === 'have-local-offer') { try { await outPc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); } catch (e) { DH.log('Output link failed: ' + e.message); } } else if (m.kind === 'ready') startLoopback(); });
window.studio.onOutputState(open => { B.outputOpen = !!open; if (open) { DH.log('Live output window opened.'); } else { stopLoopback(); DH.log('Live output window closed.'); } });
$('openOutput').onclick = async () => { await window.studio.openLiveOutput($('outputDisplay').value || null); };
$('closeOutput').onclick = () => window.studio.closeLiveOutput();
DH.fillDisplays = async () => { try { const d = await window.studio.listDisplays(); const sel = $('outputDisplay'); sel.replaceChildren(DH.el('option', 'Windowed', { value: '' }), ...d.map(x => DH.el('option', 'Full-screen · ' + x.label, { value: x.id }))); const second = d.find(x => !x.primary); sel.value = DH.settings.outputDisplay && d.some(x => x.id === DH.settings.outputDisplay) ? DH.settings.outputDisplay : (second ? second.id : ''); } catch {} };
$('outputDisplay').onchange = () => { DH.settings.outputDisplay = $('outputDisplay').value; DH.save(); };

DH.onFrame = ts => {
  if (B.streaming) encodeFrame();
  if (B.outputOpen && B.outputMode !== 'rtc' && ts - lastJpeg > 140) { lastJpeg = ts; try { window.studio.sendOutputFrame(DH.projCanvas().toDataURL('image/jpeg', .72)); } catch {} }
};

// ================= PERFORMANCE =================
window.studio.onSysStats(s => { DH.stats.sys = s; });
DH.updatePerf = () => {
  const s = DH.stats, y = s.sys, st = s.stream, lines = [`Render      ${s.fps}/${DH.settings.fps} fps · late frames ${s.late}`, `Encoder     dropped ${s.encDrops}${st ? ' · network dropped ' + st.droppedVideo : ''}`, `Output      ${B.outputOpen ? (B.outputMode === 'rtc' ? 'projector at full rate' : 'projector (fallback)') : 'closed'}`];
  if (y) { lines.push(`CPU (app)   ~${y.cpu}%`, `RAM (app)   ${y.appMemMB} MB · system free ${y.sysFreeMB} of ${y.sysTotalMB} MB`); lines.push(y.gpuCpu === null ? 'GPU         n/a' : `GPU process ${y.gpuCpu}% · ${y.gpuMemMB} MB`); }
  else lines.push('System counters appear in the desktop app.');
  lines.push(`Audio       ${DH.audio.ctx ? DH.audio.ctx.state : 'off'} · ${DH.audio.items.length} input(s)`);
  $('perf').textContent = lines.join('\n');
  const warn = y && (y.sysFreeMB < 400 || y.cpu > 85) ? 'HIGH LOAD — lower preview, resolution or bitrate' : ''; $('perfHint').textContent = warn;
};

// ================= SETTINGS BINDINGS =================
DH.bindSettings = () => {
  const s = DH.settings; const set = (id, v) => { $(id).value = v; };
  ['resolution', 'fps', 'previewQuality', 'streamPreset', 'streamUrl', 'videoKbps', 'audioKbps', 'recordKbps'].forEach(k => set(k, s[k])); set('transitionSelect', s.transition); set('transitionMs', s.transitionMs); $('monitorMaster').checked = !!s.monitorMaster; DH.setMasterMonitor(s.monitorMaster);
  const bind = (id, key, conv = v => v, after) => $(id).addEventListener('change', () => { s[key] = conv($(id).value); DH.save(); if (after) after(); });
  bind('resolution', 'resolution', v => v, () => { DH.applyCanvasSizes(); if (B.outputOpen) startLoopback(); DH.log(`Program resolution: ${s.resolution === '1080p' ? '1920×1080 (needs a strong PC)' : '1280×720'}`); });
  bind('fps', 'fps', Number, () => { if (B.outputOpen) startLoopback(); }); bind('previewQuality', 'previewQuality', v => v, () => DH.applyCanvasSizes());
  bind('videoKbps', 'videoKbps', Number); bind('audioKbps', 'audioKbps', Number); bind('recordKbps', 'recordKbps', Number); bind('recordFormat', 'recordFormat'); bind('streamUrl', 'streamUrl');
  $('streamPreset').onchange = () => { s.streamPreset = $('streamPreset').value; if (DH.PRESETS[s.streamPreset]) { s.streamUrl = DH.PRESETS[s.streamPreset]; $('streamUrl').value = s.streamUrl; } DH.save(); };
  $('applyTransition').onclick = () => { s.transition = $('transitionSelect').value; s.transitionMs = DH.clamp(Number($('transitionMs').value) || 450, 100, 3000); $('transitionMs').value = s.transitionMs; DH.save(); DH.log(`Transition set: ${s.transition.toUpperCase()}${s.transition === 'fade' ? ' ' + s.transitionMs + ' ms' : ''}.`); };
  $('monitorMaster').onchange = () => { s.monitorMaster = $('monitorMaster').checked; DH.setMasterMonitor(s.monitorMaster); DH.save(); };
};
