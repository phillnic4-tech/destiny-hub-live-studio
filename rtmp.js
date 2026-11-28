'use strict';
// DestinyHub native RTMP / RTMPS publisher (no external software required).
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');
const { EventEmitter } = require('events');

// ---------- AMF0 ----------
function amfEncode(value) {
  const parts = [];
  const w = v => {
    if (v === null || v === undefined) { parts.push(Buffer.from([0x05])); }
    else if (typeof v === 'number') { const b = Buffer.alloc(9); b[0] = 0; b.writeDoubleBE(v, 1); parts.push(b); }
    else if (typeof v === 'boolean') { parts.push(Buffer.from([0x01, v ? 1 : 0])); }
    else if (typeof v === 'string') { const s = Buffer.from(v, 'utf8'); const b = Buffer.alloc(3); b[0] = 2; b.writeUInt16BE(s.length, 1); parts.push(b, s); }
    else if (typeof v === 'object') {
      parts.push(Buffer.from([0x03]));
      for (const [k, val] of Object.entries(v)) { const kb = Buffer.from(k, 'utf8'); const h = Buffer.alloc(2); h.writeUInt16BE(kb.length, 0); parts.push(h, kb); w(val); }
      parts.push(Buffer.from([0, 0, 9]));
    }
  };
  w(value);
  return Buffer.concat(parts);
}
function amfDecodeAll(buf) {
  let p = 0; const out = [];
  const readProps = () => {
    const o = {};
    while (p + 3 <= buf.length) {
      const kl = buf.readUInt16BE(p); p += 2;
      if (kl === 0 && buf[p] === 9) { p += 1; break; }
      const k = buf.toString('utf8', p, p + kl); p += kl;
      o[k] = read();
    }
    return o;
  };
  const read = () => {
    const t = buf[p++];
    switch (t) {
      case 0: { const v = buf.readDoubleBE(p); p += 8; return v; }
      case 1: return buf[p++] !== 0;
      case 2: { const l = buf.readUInt16BE(p); p += 2; const s = buf.toString('utf8', p, p + l); p += l; return s; }
      case 3: return readProps();
      case 5: case 6: return null;
      case 8: p += 4; return readProps();
      case 10: { const n = buf.readUInt32BE(p); p += 4; const a = []; for (let i = 0; i < n; i++) a.push(read()); return a; }
      case 12: { const l = buf.readUInt32BE(p); p += 4; const s = buf.toString('utf8', p, p + l); p += l; return s; }
      default: throw new Error('Unsupported AMF0 type ' + t);
    }
  };
  try { while (p < buf.length) out.push(read()); } catch (e) { /* partial decode is fine for status messages */ }
  return out;
}

function parseRtmpUrl(url) {
  const m = /^(rtmps?):\/\/([^\/:]+)(?::(\d+))?\/(.+?)\/?$/i.exec(String(url || '').trim());
  if (!m) throw new Error('Stream URL must look like rtmp://host/app or rtmps://host:443/app');
  const secure = m[1].toLowerCase() === 'rtmps';
  const port = m[3] ? Number(m[3]) : (secure ? 443 : 1935);
  const app = m[4];
  return { secure, host: m[2], port, app, tcUrl: `${m[1].toLowerCase()}://${m[2]}${m[3] ? ':' + m[3] : ''}/${app}` };
}

class RtmpPublisher extends EventEmitter {
  constructor({ url, key, outChunkSize = 4096, timeoutMs = 12000 }) {
    super();
    this.target = parseRtmpUrl(url);
    this.key = String(key || '');
    if (!this.key) throw new Error('Stream key is required.');
    this.outChunk = outChunkSize; this.inChunk = 128; this.timeoutMs = timeoutMs;
    this.inBuf = Buffer.alloc(0); this.stage = 'handshake'; this.csState = new Map();
    this.rx = 0; this.lastAck = 0; this.ackWindow = 2500000; this.pending = new Map();
    this.streamId = 0; this.ready = false; this.closed = false; this.bytesSent = 0;
  }
  connect() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (err) => { if (settled) return; settled = true; clearTimeout(timer); err ? reject(err) : resolve(); };
      const timer = setTimeout(() => { done(new Error('RTMP connection timed out.')); this.close(); }, this.timeoutMs);
      const opts = { host: this.target.host, port: this.target.port };
      const onConnect = () => {
        this.sock.setNoDelay(true);
        const c0c1 = Buffer.alloc(1537); c0c1[0] = 3;
        crypto.randomBytes(1528).copy(c0c1, 9); // time=0, zero=0
        this.sock.write(c0c1);
      };
      this.sock = this.target.secure ? tls.connect(net.isIP(this.target.host) ? opts : { ...opts, servername: this.target.host }, onConnect) : net.connect(opts, onConnect);
      this.sock.on('data', d => { try { this._onData(d); } catch (e) { done(e); this.close(e); } });
      this.sock.on('error', e => { done(e); this._onClosed(e); });
      this.sock.on('close', () => { done(new Error('RTMP server closed the connection.')); this._onClosed(); });
      this._connectDone = done;
    });
  }
  _onClosed(err) { if (this.closed) return; this.closed = true; this.ready = false; this.emit('close', err); }
  close(err) { if (this.sock) { try { this.sock.destroy(); } catch {} } this._onClosed(err); }
  get bufferedBytes() { return this.sock ? this.sock.writableLength : 0; }

  _write(buf) { if (this.sock && !this.sock.destroyed) { this.bytesSent += buf.length; this.sock.write(buf); } }
  _send(csid, type, msid, ts, payload) {
    const ext = ts >= 0xFFFFFF; const parts = []; let off = 0, first = true;
    while (first || off < payload.length) {
      const n = Math.min(this.outChunk, payload.length - off);
      if (first) {
        const h = Buffer.alloc(12 + (ext ? 4 : 0));
        h[0] = csid; h.writeUIntBE(ext ? 0xFFFFFF : ts, 1, 3); h.writeUIntBE(payload.length, 4, 3); h[7] = type; h.writeUInt32LE(msid, 8);
        if (ext) h.writeUInt32BE(ts >>> 0, 12);
        parts.push(h);
      } else {
        const h = Buffer.alloc(1 + (ext ? 4 : 0)); h[0] = 0xC0 | csid; if (ext) h.writeUInt32BE(ts >>> 0, 1); parts.push(h);
      }
      parts.push(payload.subarray(off, off + n)); off += n; first = false;
    }
    this._write(Buffer.concat(parts));
  }
  _command(csid, msid, ...args) { this._send(csid, 20, msid, 0, Buffer.concat(args.map(amfEncode))); }
  _request(name, txn, msid, ...args) {
    return new Promise((resolve, reject) => { this.pending.set(txn, { resolve, reject, name }); this._command(3, msid, name, txn, ...args); });
  }

  _onData(d) {
    this.rx += d.length; this.inBuf = Buffer.concat([this.inBuf, d]);
    if (this.stage === 'handshake') {
      if (this.inBuf.length < 1537) return;
      if (this.inBuf[0] !== 3) throw new Error('Unsupported RTMP version ' + this.inBuf[0]);
      const s1 = Buffer.from(this.inBuf.subarray(1, 1537)); this._write(s1); // C2 = echo of S1
      this.inBuf = this.inBuf.subarray(1537); this.stage = 'handshake2';
    }
    if (this.stage === 'handshake2') {
      if (this.inBuf.length < 1536) return;
      this.inBuf = this.inBuf.subarray(1536); this.stage = 'chunks';
      this._afterHandshake();
    }
    if (this.stage === 'chunks') this._parseChunks();
  }
  _parseChunks() {
    for (;;) {
      const b = this.inBuf; let p = 0; if (b.length < 1) return;
      const fmt = b[0] >> 6; let csid = b[0] & 63; p = 1;
      if (csid === 0) { if (b.length < 2) return; csid = 64 + b[1]; p = 2; } else if (csid === 1) { if (b.length < 3) return; csid = 64 + b[1] + b[2] * 256; p = 3; }
      const hs = [11, 7, 3, 0][fmt]; if (b.length < p + hs) return;
      let st = this.csState.get(csid); if (!st) { st = { ts: 0, delta: 0, len: 0, type: 0, msid: 0, parts: [], got: 0, ext: false }; this.csState.set(csid, st); }
      let tsField = 0, q = p;
      if (fmt <= 2) { tsField = b.readUIntBE(q, 3); q += 3; }
      let len = st.len, type = st.type, msid = st.msid;
      if (fmt <= 1) { len = b.readUIntBE(q, 3); type = b[q + 3]; q += 4; }
      if (fmt === 0) { msid = b.readUInt32LE(q); q += 4; }
      let ext = fmt === 3 ? st.ext : tsField === 0xFFFFFF; let extVal = 0;
      if (ext) { if (b.length < q + 4) return; extVal = b.readUInt32BE(q); q += 4; }
      const need = Math.min(this.inChunk, len - st.got); if (b.length < q + need) return;
      // commit
      if (fmt === 0) { st.ts = ext ? extVal : tsField; st.delta = 0; } else if (fmt <= 2) { st.delta = ext ? extVal : tsField; st.ts += st.delta; }
      st.len = len; st.type = type; st.msid = msid; st.ext = ext;
      st.parts.push(Buffer.from(b.subarray(q, q + need))); st.got += need; this.inBuf = b.subarray(q + need);
      if (st.got >= st.len) { const payload = Buffer.concat(st.parts); st.parts = []; st.got = 0; this._onMessage(type, msid, payload); }
    }
    }
  _onMessage(type, msid, p) {
    if (this.rx - this.lastAck >= this.ackWindow) { this.lastAck = this.rx; const a = Buffer.alloc(4); a.writeUInt32BE(this.rx >>> 0); this._send(2, 3, 0, 0, a); }
    if (type === 1) { this.inChunk = p.readUInt32BE(0) & 0x7fffffff; }
    else if (type === 5) { this.ackWindow = p.readUInt32BE(0) || this.ackWindow; }
    else if (type === 4 && p.length >= 6 && p.readUInt16BE(0) === 6) { const r = Buffer.alloc(6); r.writeUInt16BE(7, 0); p.copy(r, 2, 2, 6); this._send(2, 4, 0, 0, r); }
    else if (type === 20) this._onCommand(amfDecodeAll(p));
  }
  _onCommand(v) {
    const name = v[0], txn = v[1];
    if ((name === '_result' || name === '_error') && this.pending.has(txn)) {
      const pr = this.pending.get(txn); this.pending.delete(txn);
      name === '_result' ? pr.resolve(v) : pr.reject(new Error(`${pr.name} rejected by server: ${JSON.stringify(v[3] || v[2] || '')}`));
    } else if (name === 'onStatus') {
      const info = v[3] || {}; const code = String(info.code || '');
      if (this._statusWaiter) this._statusWaiter(code, info);
      if (/Publish\.(BadName|Failed|Rejected)|Connect\.Rejected|Unpublish/.test(code) || info.level === 'error') this.close(new Error('Server status: ' + code + (info.description ? ' — ' + info.description : '')));
    }
  }
  async _afterHandshake() {
    try {
      const cs = Buffer.alloc(4); cs.writeUInt32BE(this.outChunk); this._send(2, 1, 0, 0, cs);
      await this._request('connect', 1, 0, { app: this.target.app, type: 'nonprivate', flashVer: 'FMLE/3.0 (compatible; DestinyHub)', tcUrl: this.target.tcUrl, fpad: false, capabilities: 15, audioCodecs: 4071, videoCodecs: 252, videoFunction: 1 });
      this._command(3, 0, 'releaseStream', 2, null, this.key);
      this._command(3, 0, 'FCPublish', 3, null, this.key);
      const r = await this._request('createStream', 4, 0, null);
      this.streamId = Number(r[3]) || 1;
      const started = new Promise((resolve, reject) => {
        this._statusWaiter = (code, info) => { if (code === 'NetStream.Publish.Start') resolve(); else if (/Publish\.(BadName|Failed|Rejected)/.test(code)) reject(new Error('Publish rejected: ' + code + (info.description ? ' — ' + info.description : ''))); };
      });
      this._command(4, this.streamId, 'publish', 0, null, this.key, 'live');
      await started;
      this.ready = true; this.emit('ready'); this._connectDone();
    } catch (e) { this._connectDone(e); this.close(e); }
  }
  sendMetadata(obj) { if (this.ready) this._send(4, 18, this.streamId, 0, Buffer.concat([amfEncode('@setDataFrame'), amfEncode('onMetaData'), amfEncode(obj)])); }
  sendVideo(body, ts) { if (this.ready) this._send(6, 9, this.streamId, ts >>> 0, body); }
  sendAudio(body, ts) { if (this.ready) this._send(7, 8, this.streamId, ts >>> 0, body); }
}
module.exports = { RtmpPublisher, parseRtmpUrl, amfEncode, amfDecodeAll };
