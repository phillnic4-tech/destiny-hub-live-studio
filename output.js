// Live Program output window: full-rate WebRTC loopback from the studio; JPEG frames are only a fallback.
const video = document.getElementById('live'), img = document.getElementById('fallback');
let pc = null;
window.studio.onOutputFrame(f => { if (video.hidden) img.src = f; });
async function answer(sdp) {
  if (pc) try { pc.close(); } catch {}
  pc = new RTCPeerConnection({ iceServers: [] });
  pc.ontrack = e => { try { e.receiver.jitterBufferTarget = 0; } catch {} video.srcObject = e.streams[0] || new MediaStream([e.track]); video.hidden = false; video.play().catch(() => {}); };
  pc.onconnectionstatechange = () => { if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) video.hidden = true; };
  await pc.setRemoteDescription({ type: 'offer', sdp }); await pc.setLocalDescription(await pc.createAnswer());
  await new Promise(res => { if (pc.iceGatheringState === 'complete') return res(); const t = setTimeout(res, 3000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); });
  window.studio.sendOutputSignal({ kind: 'answer', sdp: pc.localDescription.sdp });
}
window.studio.onOutputSignal(m => { if (m.kind === 'offer') answer(m.sdp); });
window.studio.sendOutputSignal({ kind: 'ready' });
