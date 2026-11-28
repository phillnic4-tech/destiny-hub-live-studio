'use strict';
// Stream manager: FLV packaging, back-pressure, auto-reconnect, health stats, optional AAC sidecar.
const { EventEmitter } = require('events');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const { RtmpPublisher } = require('./rtmp');

function findFfmpeg(extra) {
  const cands = [process.env.DH_FFMPEG, extra, process.resourcesPath && require('path').join(process.resourcesPath, 'ffmpeg', 'ffmpeg.exe'), require('path').join(__dirname, 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')].filter(Boolean);
  for (const c of cands) { try { if (fs.existsSync(c)) return c; } catch {} }
  const r = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  return r.status === 0 ? 'ffmpeg' : null;
}

class AdtsParser {
  constructor(onConfig, onFrame) { this.buf = Buffer.alloc(0); this.onConfig = onConfig; this.onFrame = onFrame; this.configured = false; }
  push(d) {
    this.buf = Buffer.concat([this.buf, d]);
    for (;;) {
      let i = 0; while (i + 1 < this.buf.length && !(this.buf[i] === 0xFF && (this.buf[i + 1] & 0xF0) === 0xF0)) i++;
      if (i > 0) this.buf = this.buf.subarray(i);
      if (this.buf.length < 7) return;
      const b = this.buf; const hdr = (b[1] & 1) ? 7 : 9; const len = ((b[3] & 3) << 11) | (b[4] << 3) | (b[5] >> 5);
      if (len < hdr) { this.buf = this.buf.subarray(1); continue; }
      if (b.length < len) return;
      if (!this.configured) {
        const obj = ((b[2] >> 6) & 3) + 1, sfi = (b[2] >> 2) & 15, ch = ((b[2] & 1) << 2) | (b[3] >> 6);
        this.onConfig(Buffer.from([(obj << 3) | (sfi >> 1), ((sfi & 1) << 7) | (ch << 3)])); this.configured = true;
      }
      this.onFrame(Buffer.from(b.subarray(hdr, len))); this.buf = b.subarray(len);
    }
  }
}

class Streamer extends EventEmitter {
  constructor(opts = {}) {
    super(); this.ffmpegHint = opts.ffmpegPath; this.state = 'idle'; this.wanted = false; this.pub = null;
    this.stats = this._blankStats();
  }
  _blankStats() { return { state: 'idle', kbps: 0, bufferedKB: 0, droppedVideo: 0, droppedAudio: 0, reconnects: 0, uptimeSec: 0, lastError: '' }; }
  _setState(s, err) { this.state = s; this.stats.state = s; if (err) this.stats.lastError = String(err.message || err); this.emit('state', { state: s, error: err ? String(err.message || err) : '' }); }
  static ffmpegAvailable(hint) { return !!findFfmpeg(hint); }

  async start(cfg) {
    if (this.wanted) throw new Error('A stream is already running.');
    this.cfg = { width: 1280, height: 720, fps: 30, videoKbps: 2500, audioKbps: 128, sampleRate: 48000, audioMode: 'aac', ...cfg };
    this.wanted = true; this.stats = this._blankStats(); this.videoCfg = null; this.audioCfg = null;
    this.attempt = 0; this.dropping = false; this.tsBase = null; this.sentBytesMark = 0; this.startedAt = Date.now(); this.lastKeyReq = 0;
    if (this.cfg.audioMode === 'pcm') this._startSidecar();
    this._statTimer = setInterval(() => this._tick(), 1000);
    this._setState('connecting');
    try { await this._connectOnce(); } catch (e) { if (!this.wanted) throw e; this._setState('error', e); await this.stop(); throw e; }
    return { ok: true };
  }
  async _connectOnce() {
    const pub = new RtmpPublisher({ url: this.cfg.url, key: this.cfg.key });
    this.pub = pub; this.sentBytesMark = 0;
    pub.on('close', err => this._onClose(pub, err));
    await pub.connect();
    pub.sendMetadata({ duration: 0, width: this.cfg.width, height: this.cfg.height, videodatarate: this.cfg.videoKbps, framerate: this.cfg.fps, videocodecid: 7, audiodatarate: this.cfg.audioKbps, audiosamplerate: this.cfg.sampleRate, audiosamplesize: 16, stereo: true, audiocodecid: 10, encoder: 'DestinyHub Live Studio' });
    this.tsBase = null; this.dropping = true; this.attempt = 0;
    if (this.videoCfg) pub.sendVideo(Buffer.concat([Buffer.from([0x17, 0, 0, 0, 0]), this.videoCfg]), 0);
    if (this.audioCfg) pub.sendAudio(Buffer.concat([Buffer.from([0xAF, 0]), this.audioCfg]), 0);
    this._setState('live'); this._requestKey();
  }
  _onClose(pub, err) {
    if (pub !== this.pub || !this.wanted) return;
    if (this.state === 'connecting') return; // start() handles its own failure
    this.stats.lastError = err ? String(err.message || err) : 'Connection closed';
    this._reconnect();
  }
  async _reconnect() {
    if (this._reconnecting) return; this._reconnecting = true;
    while (this.wanted) {
      if (this.attempt >= 12) { this._setState('error', new Error('Could not reconnect after 12 attempts. ' + this.stats.lastError)); this.wanted = false; this._cleanup(); break; }
      this._setState('reconnecting'); const delay = Math.min(15000, 2000 * 2 ** this.attempt); this.attempt++; this.stats.reconnects++;
      await new Promise(r => setTimeout(r, delay)); if (!this.wanted) break;
      try { await this._connectOnce(); break; } catch (e) { this.stats.lastError = String(e.message || e); }
    }
    this._reconnecting = false;
  }
  _requestKey() { const n = Date.now(); if (n - this.lastKeyReq > 800) { this.lastKeyReq = n; this.emit('needKeyframe'); } }
  setVideoConfig(avcC) { this.videoCfg = Buffer.from(avcC); if (this.pub && this.pub.ready) this.pub.sendVideo(Buffer.concat([Buffer.from([0x17, 0, 0, 0, 0]), this.videoCfg]), 0); }
  setAudioConfig(asc) { this.audioCfg = Buffer.from(asc); if (this.pub && this.pub.ready) this.pub.sendAudio(Buffer.concat([Buffer.from([0xAF, 0]), this.audioCfg]), 0); }
  _ts(ts) { if (this.tsBase === null) this.tsBase = ts; return Math.max(0, Math.round(ts - this.tsBase)); }
  pushVideo(data, ts, isKey) {
    const p = this.pub; if (!this.wanted || !p || !p.ready) return false;
    const buffered = p.bufferedBytes;
    if (buffered > 1500000 && !isKey) { this.dropping = true; }
    if (this.dropping) { if (!isKey) { this.stats.droppedVideo++; this._requestKey(); return false; } if (buffered > 800000) { this.stats.droppedVideo++; this._requestKey(); return false; } this.dropping = false; }
    p.sendVideo(Buffer.concat([Buffer.from([(isKey ? 0x10 : 0x20) | 7, 1, 0, 0, 0]), Buffer.from(data)]), this._ts(ts)); return true;
  }
  pushAudio(data, ts) {
    const p = this.pub; if (!this.wanted || !p || !p.ready || this.dropping && this.tsBase === null) return false;
    if (p.bufferedBytes > 3000000) { this.stats.droppedAudio++; return false; }
    p.sendAudio(Buffer.concat([Buffer.from([0xAF, 1]), Buffer.from(data)]), this._ts(ts)); return true;
  }
  // ---- AAC sidecar (used only when the browser cannot encode AAC) ----
  _startSidecar() {
    const exe = findFfmpeg(this.ffmpegHint);
    if (!exe) throw new Error('This computer cannot encode AAC inside the app and no bundled FFmpeg audio encoder was found. Install the official build (it includes it).');
    const c = this.cfg; this.aacFrames = 0;
    this.sidecar = spawn(exe, ['-hide_banner', '-loglevel', 'error', '-f', 's16le', '-ar', String(c.sampleRate), '-ac', '2', '-i', 'pipe:0', '-c:a', 'aac', '-b:a', c.audioKbps + 'k', '-f', 'adts', 'pipe:1'], { stdio: ['pipe', 'pipe', 'pipe'] });
    const parser = new AdtsParser(asc => this.setAudioConfig(asc), frame => { const ts = this.aacFrames++ * 1024 * 1000 / c.sampleRate; this.pushAudio(frame, ts + (this.audioOriginMs || 0)); });
    this.sidecar.stdout.on('data', d => parser.push(d));
    this.sidecar.stdin.on('error', () => {}); this.sidecar.stderr.on('data', d => { this.stats.lastError = 'audio encoder: ' + String(d).slice(0, 200); });
    this.sidecar.on('close', () => { this.sidecar = null; });
  }
  pushPcm(buf, originMs) { if (this.sidecar && this.sidecar.stdin.writable) { if (this.aacFrames === 0 && originMs !== undefined && this.audioOriginMs === undefined) this.audioOriginMs = originMs; this.sidecar.stdin.write(Buffer.from(buf)); } }
  _tick() {
    const p = this.pub; const sent = p ? p.bytesSent : 0; const delta = Math.max(0, sent - this.sentBytesMark); this.sentBytesMark = sent;
    this.stats.kbps = Math.round(delta * 8 / 1000); this.stats.bufferedKB = p ? Math.round(p.bufferedBytes / 1024) : 0; this.stats.uptimeSec = Math.round((Date.now() - this.startedAt) / 1000);
    this.emit('stats', { ...this.stats });
  }
  _cleanup() { clearInterval(this._statTimer); if (this.sidecar) { try { this.sidecar.stdin.end(); this.sidecar.kill(); } catch {} this.sidecar = null; } if (this.pub) { const p = this.pub; this.pub = null; p.close(); } }
  async stop() {
    const was = this.wanted; this.wanted = false; this._cleanup();
    if (was || this.state !== 'idle') this._setState('idle'); this.audioOriginMs = undefined;
    return { ok: true };
  }
}
module.exports = { Streamer, AdtsParser, findFfmpeg };
