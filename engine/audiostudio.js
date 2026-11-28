// Audio Studio (Audacity-style waveform editor) + per-input effects rack
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const dbToGain = d => Math.pow(10, d / 20);

  // ---------- Effects rack (live mixer) ----------
  DH.openFxRack = it => {
    const fx = it.fx; const upd = () => { DH.applyAudio(it); DH.save(); };
    DH.modal(`Effects rack — ${it.label}`, body => {
      const rack = DH.el('div'); rack.className = 'fxrack';
      const fs = t => { const f = document.createElement('fieldset'); const l = document.createElement('legend'); l.textContent = t; f.append(l); rack.append(f); return f; };
      const slider = (f, label, get, set, min, max, step, fmt) => { const r = DH.el('div'); r.className = 'row'; const n = DH.el('span', label); n.className = 'n'; const i = DH.el('input', '', { type: 'range', min, max, step, value: get() }); const v = DH.el('b', fmt(get())); i.oninput = () => { set(Number(i.value)); v.textContent = fmt(Number(i.value)); upd(); }; r.append(n, i, v); f.append(r); return i; };
      const check = (f, label, get, set) => { const r = DH.el('div'); r.className = 'row'; const c = DH.el('input', '', { type: 'checkbox', checked: !!get() }); c.onchange = () => { set(c.checked); upd(); }; const l = document.createElement('label'); l.append(c, ' ' + label); r.append(l); f.append(r); return c; };
      const db = v => v.toFixed(1) + ' dB', ms = v => v + ' ms';
      const pr = DH.el('select'); Object.keys(DH.FX_PRESETS).forEach(k => pr.append(DH.el('option', k)));
      const pb = DH.el('button', 'Apply preset'); pb.onclick = () => { const p = DH.FX_PRESETS[pr.value](); const h = p.hpf; delete p.hpf; it.fx = { ...DH.FX_DEFAULT(), ...p }; if (h !== undefined) it.hpf = true; if (pr.value.startsWith('Flat')) { it.hpf = false; it.compOn = false; } else it.compOn = true; DH.applyAudio(it); DH.save(); DH.openFxRack(it); };
      const top = DH.el('div'); top.style.cssText = 'margin-bottom:6px;display:flex;gap:6px'; top.append('Preset: ', pr, pb); body.append(top);
      let f = fs('Level / Pan'); slider(f, 'Trim gain', () => fx.trim, v => fx.trim = v, -24, 24, .5, db); slider(f, 'Pan (L–R)', () => fx.pan, v => fx.pan = v, -1, 1, .05, v => v === 0 ? 'Center' : (v < 0 ? 'L ' : 'R ') + Math.round(Math.abs(v) * 100)); check(f, 'Invert polarity (phase)', () => fx.invert, v => fx.invert = v);
      slider(f, 'Delay (lip-sync)', () => it.delayMs || 0, v => it.delayMs = v, 0, 2000, 10, ms);
      f = fs('Filters'); check(f, 'High-pass 90 Hz (cut rumble)', () => it.hpf, v => it.hpf = v); slider(f, 'Low-pass', () => fx.lpf, v => fx.lpf = v, 0, 20000, 100, v => v ? (v / 1000).toFixed(1) + ' kHz' : 'Off');
      f = fs('5-band equalizer'); const er = DH.el('div'); er.className = 'eqrow'; DH.EQ_BANDS.forEach(([, , name], k) => { const c = DH.el('div'); c.className = 'eqcol'; const val = DH.el('span', db(fx.eq[k])); const i = DH.el('input', '', { type: 'range', min: -12, max: 12, step: .5, value: fx.eq[k], title: name }); i.oninput = () => { fx.eq[k] = Number(i.value); val.textContent = db(fx.eq[k]); upd(); }; c.append(val, i, DH.el('span', name)); er.append(c); }); f.append(er);
      f = fs('Noise gate'); check(f, 'Enable gate (silence when not speaking)', () => fx.gateOn, v => fx.gateOn = v); slider(f, 'Threshold', () => fx.gateThr, v => fx.gateThr = v, -80, -10, 1, v => v + ' dB'); slider(f, 'Release', () => fx.gateRel, v => fx.gateRel = v, 50, 1000, 10, ms);
      f = fs('Compressor'); check(f, 'Enable compressor', () => it.compOn, v => it.compOn = v); slider(f, 'Threshold', () => fx.cThr, v => fx.cThr = v, -60, 0, 1, v => v + ' dB'); slider(f, 'Ratio', () => fx.cRatio, v => fx.cRatio = v, 1, 20, .5, v => v + ':1'); slider(f, 'Attack', () => fx.cAtk, v => fx.cAtk = v, 1, 100, 1, ms); slider(f, 'Release', () => fx.cRel, v => fx.cRel = v, 20, 1000, 10, ms);
      f = fs('Limiter'); check(f, 'Limiter on this input (stops peaks > −2 dB)', () => fx.limOn, v => fx.limOn = v);
      const mg = fs('Master output'); check(mg, 'Master limiter (prevents clipping on stream/recording)', () => DH.settings.masterLimiter !== false, v => { DH.settings.masterLimiter = v; DH.applyMasterLimiter(); DH.save(); });
      body.append(rack); return () => true;
    }, ['Close']);
  };

  // ---------- Audio Studio ----------
  const S = { ch: null, sr: 48000, sel: null, cursor: 0, zoom: 1, off: 0, hist: [], redo: [], clip: null, play: null, loop: false, rec: null, profile: null, name: 'untitled' };
  DH.studio = S;
  const len = () => S.ch ? S.ch[0].length : 0;
  const snap = () => S.ch.map(c => new Float32Array(c));
  const push = () => { S.hist.push(snap()); if (S.hist.length > 30) S.hist.shift(); S.redo = []; };
  const range = () => { const n = len(); if (S.sel && S.sel[1] - S.sel[0] > 0) return [clamp(S.sel[0], 0, n), clamp(S.sel[1], 0, n)]; return [0, n]; };
  const stat = t => { const e = $('ausStat'); if (e) e.textContent = t; };
  const fmt = sec => { const m = Math.floor(sec / 60); return m + ':' + (sec % 60).toFixed(2).padStart(5, '0'); };

  S.load = (chs, sr, name) => { S.stop(); S.ch = chs; S.sr = sr; S.sel = null; S.cursor = 0; S.zoom = 1; S.off = 0; S.hist = []; S.redo = []; S.name = name || 'untitled'; draw(); stat(`${S.name} — ${fmt(len() / sr)} · ${chs.length} ch · ${sr} Hz`); };
  S.fromBuffer = (buf, name) => { const c = []; for (let k = 0; k < buf.numberOfChannels; k++) c.push(new Float32Array(buf.getChannelData(k))); S.load(c, buf.sampleRate, name); };
  S.openFile = async file => { const ctx = new (window.OfflineAudioContext || window.AudioContext)(1, 1, 44100); const ab = await file.arrayBuffer(); const buf = await new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej)); S.fromBuffer(buf, file.name); };
  S.undo = () => { if (!S.hist.length) return; S.redo.push(snap()); S.ch = S.hist.pop(); draw(); };
  S.redoIt = () => { if (!S.redo.length) return; S.hist.push(snap()); S.ch = S.redo.pop(); draw(); };
  const each = (fn) => { const [a, b] = range(); S.ch.forEach((c, k) => fn(c, a, b, k)); };
  const edit = fn => { if (!S.ch) return stat('Open a file first.'); push(); fn(); draw(); };

  // clipboard edits (change length)
  const splice = (a, b, ins) => { S.ch = S.ch.map((c, k) => { const add = ins ? ins[k % ins.length] : new Float32Array(0); const o = new Float32Array(c.length - (b - a) + add.length); o.set(c.subarray(0, a)); o.set(add, a); o.set(c.subarray(b), a + add.length); return o; }); };
  S.copy = () => { if (!S.ch || !S.sel) return; const [a, b] = range(); S.clip = S.ch.map(c => c.slice(a, b)); stat('Copied.'); };
  S.cut = () => { if (!S.ch || !S.sel) return; const [a, b] = range(); push(); S.clip = S.ch.map(c => c.slice(a, b)); splice(a, b); S.sel = null; S.cursor = a; draw(); };
  S.del = () => { if (!S.ch || !S.sel) return; const [a, b] = range(); push(); splice(a, b); S.sel = null; S.cursor = a; draw(); };
  S.paste = () => { if (!S.ch || !S.clip) return; push(); const at = S.sel ? S.sel[0] : S.cursor; const e = S.sel ? S.sel[1] : at; splice(at, e, S.clip); S.sel = null; S.cursor = at + S.clip[0].length; draw(); };
  S.trim = () => { if (!S.ch || !S.sel) return; const [a, b] = range(); push(); S.ch = S.ch.map(c => c.slice(a, b)); S.sel = null; S.cursor = 0; draw(); };
  S.selectAll = () => { if (S.ch) { S.sel = [0, len()]; draw(); } };

  // effects (operate on selection, or whole clip if none)
  const FX = {
    amplify: db => each((c, a, b) => { const g = dbToGain(db); for (let i = a; i < b; i++) c[i] *= g; }),
    normalize: db => { const [a, b] = range(); let pk = 0; S.ch.forEach(c => { for (let i = a; i < b; i++) pk = Math.max(pk, Math.abs(c[i])); }); if (pk > 0) { const g = dbToGain(db) / pk; each((c, a, b) => { for (let i = a; i < b; i++) c[i] *= g; }); } },
    silence: () => each((c, a, b) => c.fill(0, a, b)),
    fadeIn: () => each((c, a, b) => { const n = b - a; for (let i = 0; i < n; i++) c[a + i] *= i / n; }),
    fadeOut: () => each((c, a, b) => { const n = b - a; for (let i = 0; i < n; i++) c[a + i] *= 1 - i / n; }),
    reverse: () => each((c, a, b) => { c.subarray(a, b).reverse(); }),
    invert: () => each((c, a, b) => { for (let i = a; i < b; i++) c[i] = -c[i]; }),
    compress: (thr, ratio) => each((c, a, b) => { const t = dbToGain(thr); for (let i = a; i < b; i++) { const x = Math.abs(c[i]); if (x > t) c[i] = Math.sign(c[i]) * (t + (x - t) / ratio); } }),
    limit: db => each((c, a, b) => { const t = dbToGain(db); for (let i = a; i < b; i++) c[i] = clamp(c[i], -t, t); }),
    echo: (ms, decay) => { const d = Math.round(ms / 1000 * S.sr); each((c, a, b) => { const src = c.slice(a, b); for (let i = d; i < b - a; i++) c[a + i] += src[i - d] * decay; }); },
    lowpass: hz => each((c, a, b) => { const rc = 1 / (2 * Math.PI * hz), dt = 1 / S.sr, al = dt / (rc + dt); let y = c[a]; for (let i = a; i < b; i++) { y += al * (c[i] - y); c[i] = y; } }),
    highpass: hz => each((c, a, b) => { const rc = 1 / (2 * Math.PI * hz), dt = 1 / S.sr, al = rc / (rc + dt); let y = c[a], x0 = c[a]; for (let i = a; i < b; i++) { const x = c[i]; y = al * (y + x - x0); x0 = x; c[i] = y; } }),
    bass: db => { const lo = S.ch.map(c => { const o = new Float32Array(c.length); const al = (1 / S.sr) / (1 / (2 * Math.PI * 200) + 1 / S.sr); let y = c[0]; for (let i = 0; i < c.length; i++) { y += al * (c[i] - y); o[i] = y; } return o; }); const g = dbToGain(db) - 1; each((c, a, b, k) => { for (let i = a; i < b; i++) c[i] += lo[k][i] * g; }); },
    treble: db => { const lo = S.ch.map(c => { const o = new Float32Array(c.length); const al = (1 / S.sr) / (1 / (2 * Math.PI * 4000) + 1 / S.sr); let y = c[0]; for (let i = 0; i < c.length; i++) { y += al * (c[i] - y); o[i] = y; } return o; }); const g = dbToGain(db) - 1; each((c, a, b, k) => { for (let i = a; i < b; i++) c[i] += (c[i] - lo[k][i]) * g; }); },
    // spectral subtraction using the stored noise profile
    denoise: (reduceDb, sens) => { if (!S.profile) return; const N = 2048, H = N / 2, win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N); const prof = S.profile, fac = 1 + sens, floor = dbToGain(-reduceDb);
      each((c, a, b) => { const out = new Float32Array(b - a), wsum = new Float32Array(b - a); for (let p = a - H; p < b; p += H) { const re = new Float32Array(N), im = new Float32Array(N); for (let i = 0; i < N; i++) { const q = p + i; re[i] = (q >= a && q < b ? c[q] : 0) * win[i]; } fft(re, im, false); for (let i = 0; i <= N / 2; i++) { const m = Math.hypot(re[i], im[i]); const nm = prof[i] * fac; const g = m > 0 ? Math.max(floor, (m - nm) / m) : 0; re[i] *= g; im[i] *= g; if (i > 0 && i < N / 2) { re[N - i] = re[i]; im[N - i] = -im[i]; } } fft(re, im, true); for (let i = 0; i < N; i++) { const q = p + i - a; if (q >= 0 && q < out.length) { out[q] += re[i] * win[i]; wsum[q] += win[i] * win[i]; } } } for (let i = 0; i < out.length; i++) c[a + i] = wsum[i] > 1e-6 ? out[i] / wsum[i] : 0; }); }
  };
  S.FX = FX;
  function fft(re, im, inv) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let l = 2; l <= n; l <<= 1) { const ang = 2 * Math.PI / l * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang); for (let i = 0; i < n; i += l) { let cr = 1, ci = 0; for (let k = 0; k < l / 2; k++) { const ur = re[i + k], ui = im[i + k], vr = re[i + k + l / 2] * cr - im[i + k + l / 2] * ci, vi = re[i + k + l / 2] * ci + im[i + k + l / 2] * cr; re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + l / 2] = ur - vr; im[i + k + l / 2] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; } }
  S.fft = fft;
  S.learnNoise = () => { if (!S.ch || !S.sel) return stat('Select a few seconds of background noise only, then press Learn noise.'); const [a, b] = range(); const N = 2048, prof = new Float32Array(N / 2 + 1), win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N); let cnt = 0; for (let p = a; p + N <= b; p += N / 2) { const re = new Float32Array(N), im = new Float32Array(N); for (let i = 0; i < N; i++) re[i] = S.ch[0][p + i] * win[i]; fft(re, im, false); for (let i = 0; i <= N / 2; i++) prof[i] += Math.hypot(re[i], im[i]); cnt++; } if (!cnt) return stat('Noise selection too short (need ≥ 0.05 s).'); for (let i = 0; i < prof.length; i++) prof[i] /= cnt; S.profile = prof; stat(`Noise profile learned from ${cnt} frames. Select the audio to clean (or nothing for all) and press Reduce noise.`); };
  S.run = (name, ...a) => edit(() => FX[name](...a));

  // WAV export
  S.toWav = () => { const n = len(), ch = S.ch.length, buf = new ArrayBuffer(44 + n * ch * 2), v = new DataView(buf), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }; w(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, S.sr, true); v.setUint32(28, S.sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * ch * 2, true); let o = 44; for (let i = 0; i < n; i++) for (let k = 0; k < ch; k++) { const x = clamp(S.ch[k][i], -1, 1); v.setInt16(o, x < 0 ? x * 32768 : x * 32767, true); o += 2; } return new Blob([buf], { type: 'audio/wav' }); };
  S.exportWav = () => { if (!S.ch) return; const a = document.createElement('a'); a.href = URL.createObjectURL(S.toWav()); a.download = S.name.replace(/\.[^.]+$/, '') + '-edited.wav'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

  // playback
  const actx = () => (DH.audio && DH.audio.ctx) || (S._ctx = S._ctx || new AudioContext());
  S.stop = () => { if (S.play) { try { S.play.src.onended = null; S.play.src.stop(); } catch {} cancelAnimationFrame(S.play.raf); S.play = null; } };
  S.playIt = () => { if (!S.ch) return; S.stop(); const ctx = actx(); const [a, b] = S.sel && S.sel[1] > S.sel[0] ? range() : [S.cursor, len()]; if (b - a < 1) return; const buf = ctx.createBuffer(S.ch.length, b - a, S.sr); S.ch.forEach((c, k) => buf.copyToChannel(c.subarray(a, b), k)); const src = ctx.createBufferSource(); src.buffer = buf; src.loop = S.loop; src.connect(ctx.destination); const t0 = ctx.currentTime; src.start(); S.play = { src, a, b, t0 }; src.onended = () => { S.stop(); draw(); }; const tick = () => { if (!S.play) return; const el = ctx.currentTime - t0; S.cursor = S.loop ? a + (el * S.sr) % (b - a) : Math.min(b, a + el * S.sr); draw(); S.play.raf = requestAnimationFrame(tick); }; tick(); };
  S.record = async () => { if (S.rec) { S.rec.stop(); return; } try { const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); const ctx = actx(); const src = ctx.createMediaStreamSource(st); const sp = ctx.createScriptProcessor(4096, 1, 1); const parts = []; sp.onaudioprocess = e => parts.push(new Float32Array(e.inputBuffer.getChannelData(0))); const mute = ctx.createGain(); mute.gain.value = 0; src.connect(sp); sp.connect(mute); mute.connect(ctx.destination); S.rec = { stop: () => { sp.disconnect(); src.disconnect(); st.getTracks().forEach(t => t.stop()); const n = parts.reduce((s, p) => s + p.length, 0), o = new Float32Array(n); let q = 0; parts.forEach(p => { o.set(p, q); q += p.length; }); S.rec = null; S.load([o], ctx.sampleRate, 'recording'); S.recBtn && (S.recBtn.textContent = '● Record'); } }; S.recBtn.textContent = '■ Stop recording'; stat('Recording from microphone…'); } catch (e) { stat('Microphone not available: ' + e.message); } };

  // drawing
  function draw() {
    const cv = $('ausCanvas'); if (!cv) return; const g = cv.getContext('2d'), W = cv.width, H = cv.height; g.fillStyle = '#0b0f14'; g.fillRect(0, 0, W, H); if (!S.ch) { g.fillStyle = '#667'; g.font = '16px sans-serif'; g.fillText('Audio Studio — open a file or record to edit like Audacity', 20, H / 2); return; }
    const n = len(), vis = n / S.zoom; S.off = clamp(S.off, 0, Math.max(0, n - vis)); const rulerH = 18, chH = (H - rulerH) / S.ch.length, spp = vis / W;
    g.fillStyle = '#161d27'; g.fillRect(0, 0, W, rulerH); g.fillStyle = '#9ab'; g.font = '11px sans-serif'; const secs = vis / S.sr, step = [.01, .05, .1, .5, 1, 2, 5, 10, 30, 60].find(s => secs / s < 14) || 120; for (let t = Math.ceil(S.off / S.sr / step) * step; t < (S.off + vis) / S.sr; t += step) { const x = (t * S.sr - S.off) / spp; g.fillRect(x, 10, 1, 8); g.fillText(fmt(t), x + 3, 11); }
    if (S.sel) { const x1 = (S.sel[0] - S.off) / spp, x2 = (S.sel[1] - S.off) / spp; g.fillStyle = 'rgba(80,140,255,.28)'; g.fillRect(x1, rulerH, x2 - x1, H - rulerH); }
    S.ch.forEach((c, k) => { const y0 = rulerH + k * chH, mid = y0 + chH / 2; g.fillStyle = '#222b36'; g.fillRect(0, mid, W, 1); g.fillStyle = '#3aa0ff'; for (let x = 0; x < W; x++) { const s = Math.floor(S.off + x * spp), e = Math.min(n, Math.max(s + 1, Math.floor(S.off + (x + 1) * spp))); let mn = 1, mx = -1; const stp = Math.max(1, Math.floor((e - s) / 64)); for (let i = s; i < e; i += stp) { const v = c[i]; if (v < mn) mn = v; if (v > mx) mx = v; } if (mx < mn) continue; g.fillRect(x, mid - mx * chH / 2, 1, Math.max(1, (mx - mn) * chH / 2)); } g.fillStyle = '#334'; g.fillRect(0, y0 + chH - 1, W, 1); });
    const cx = (S.cursor - S.off) / spp; g.fillStyle = '#fc4'; g.fillRect(cx, 0, 1.5, H);
  }
  S.draw = draw;

  function pointer() {
    const cv = $('ausCanvas'); const pos = e => { const r = cv.getBoundingClientRect(); return clamp(S.off + (e.clientX - r.left) / r.width * (len() / S.zoom), 0, len()); }; let a = null;
    cv.addEventListener('pointerdown', e => { if (!S.ch) return; cv.setPointerCapture(e.pointerId); a = pos(e); S.cursor = a; S.sel = null; draw(); });
    cv.addEventListener('pointermove', e => { if (a === null) return; const b = pos(e); if (Math.abs(b - a) > 20) { S.sel = [Math.min(a, b), Math.max(a, b)]; stat(`Selection ${fmt(S.sel[0] / S.sr)} – ${fmt(S.sel[1] / S.sr)} (${((S.sel[1] - S.sel[0]) / S.sr).toFixed(2)} s)`); draw(); } });
    cv.addEventListener('pointerup', () => { a = null; });
    cv.addEventListener('wheel', e => { if (!S.ch) return; e.preventDefault(); if (e.ctrlKey || e.metaKey) { const f = e.deltaY < 0 ? 1.4 : 1 / 1.4; const nv = clamp(S.zoom * f, 1, 4000); const r = cv.getBoundingClientRect(); const focus = S.off + (e.clientX - r.left) / r.width * (len() / S.zoom); S.zoom = nv; S.off = focus - (e.clientX - r.left) / r.width * (len() / S.zoom); } else S.off += e.deltaY * len() / S.zoom / 800; draw(); }, { passive: false });
  }

  function dialog(title, fields, run) { DH.modal(title, b => { const vals = {}; fields.forEach(([k, label, val, min, max, step]) => { const r = DH.el('div'); r.className = 'row'; r.style.cssText = 'display:flex;gap:8px;margin:4px 0;align-items:center'; const i = DH.el('input', '', { type: 'number', value: val, min, max, step: step || 1, style: 'width:90px' }); r.append(DH.el('span', label), i); b.append(r); vals[k] = i; }); return () => Object.fromEntries(Object.entries(vals).map(([k, i]) => [k, Number(i.value)])); }, ['Apply', 'Cancel']).then(r => { if (r.button === 'Apply') run(r.value); }); }

  function build() {
    const bar = $('ausBar'), side = $('ausSide'); if (!bar || !side) return;
    const btn = (host, t, fn, title, id) => { const b = DH.el('button', t, { title: title || t }); if (id) b.id = id; b.onclick = fn; host.append(b); return b; };
    const sep = () => { const s = document.createElement('span'); s.className = 'sep'; s.style.cssText = 'display:inline-block;width:1px;height:22px;background:#444;margin:0 4px'; bar.append(s); };
    const file = DH.el('input', '', { type: 'file', accept: 'audio/*,video/*' }); file.hidden = true; file.onchange = async () => { if (file.files[0]) { try { await S.openFile(file.files[0]); } catch (e) { stat('Could not read that file: ' + e.message); } file.value = ''; } }; bar.append(file);
    btn(bar, '📂 Open', () => file.click(), 'Open an audio file (mp3, wav, m4a, ogg…)'); S.recBtn = btn(bar, '● Record', S.record, 'Record from the microphone'); btn(bar, '💾 Export WAV', S.exportWav); sep();
    btn(bar, '▶ Play', S.playIt, 'Play selection, or from the cursor (Space)'); btn(bar, '■ Stop', () => { S.stop(); draw(); }); const lp = btn(bar, '🔁 Loop', () => { S.loop = !S.loop; lp.classList.toggle('on', S.loop); }); sep();
    btn(bar, '↶ Undo', S.undo); btn(bar, '↷ Redo', S.redoIt); btn(bar, 'Cut', S.cut); btn(bar, 'Copy', S.copy); btn(bar, 'Paste', S.paste); btn(bar, 'Delete', S.del); btn(bar, 'Trim', S.trim, 'Keep only the selection'); btn(bar, 'Select all', S.selectAll); sep();
    btn(bar, '🔍+', () => { S.zoom = clamp(S.zoom * 1.6, 1, 4000); draw(); }); btn(bar, '🔍−', () => { S.zoom = clamp(S.zoom / 1.6, 1, 4000); draw(); }); btn(bar, 'Fit', () => { S.zoom = 1; S.off = 0; draw(); });
    const h = t => side.append(Object.assign(document.createElement('h4'), { textContent: t }));
    h('Effects (selection, or all)'); btn(side, 'Amplify…', () => dialog('Amplify', [['db', 'Gain (dB)', 6, -40, 40, .5]], v => S.run('amplify', v.db))); btn(side, 'Normalize…', () => dialog('Normalize', [['db', 'Peak level (dB)', -1, -30, 0, .5]], v => S.run('normalize', v.db)));
    btn(side, 'Fade in', () => S.run('fadeIn')); btn(side, 'Fade out', () => S.run('fadeOut')); btn(side, 'Silence', () => S.run('silence')); btn(side, 'Reverse', () => S.run('reverse')); btn(side, 'Invert', () => S.run('invert'));
    h('Dynamics & tone'); btn(side, 'Compressor…', () => dialog('Compressor', [['thr', 'Threshold (dB)', -18, -60, 0], ['ratio', 'Ratio', 3, 1, 20, .5]], v => S.run('compress', v.thr, v.ratio))); btn(side, 'Limiter…', () => dialog('Limiter', [['db', 'Ceiling (dB)', -3, -30, 0, .5]], v => S.run('limit', v.db)));
    btn(side, 'Bass boost/cut…', () => dialog('Bass', [['db', 'Gain (dB)', 6, -12, 12, .5]], v => S.run('bass', v.db))); btn(side, 'Treble boost/cut…', () => dialog('Treble', [['db', 'Gain (dB)', 4, -12, 12, .5]], v => S.run('treble', v.db)));
    btn(side, 'High-pass…', () => dialog('High-pass', [['hz', 'Cut below (Hz)', 80, 20, 2000]], v => S.run('highpass', v.hz))); btn(side, 'Low-pass…', () => dialog('Low-pass', [['hz', 'Cut above (Hz)', 8000, 500, 20000]], v => S.run('lowpass', v.hz)));
    btn(side, 'Echo…', () => dialog('Echo', [['ms', 'Delay (ms)', 300, 20, 2000], ['d', 'Decay (0–0.9)', .4, 0, .9, .05]], v => S.run('echo', v.ms, v.d)));
    h('Noise reduction'); btn(side, '1. Learn noise (select noise)', S.learnNoise); btn(side, '2. Reduce noise…', () => { if (!S.profile) return stat('First select a noise-only part and press "Learn noise".'); dialog('Noise reduction', [['db', 'Reduction (dB)', 18, 3, 40], ['s', 'Sensitivity (0–3)', 1, 0, 3, .1]], v => S.run('denoise', v.db, v.s)); });
  }

  function keys(e) { const pane = $('paneAudio'); if (!pane || pane.hidden || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(); if (e.code === 'Space') { e.preventDefault(); S.play ? (S.stop(), draw()) : S.playIt(); } else if (c && k === 'z') { e.preventDefault(); S.undo(); } else if (c && k === 'y') { e.preventDefault(); S.redoIt(); } else if (c && k === 'x') { e.preventDefault(); S.cut(); } else if (c && k === 'c') { e.preventDefault(); S.copy(); } else if (c && k === 'v') { e.preventDefault(); S.paste(); } else if (c && k === 'a') { e.preventDefault(); S.selectAll(); } else if (e.key === 'Delete') { S.del(); } }
  document.addEventListener('keydown', keys, true);
  const init = () => { build(); pointer(); draw(); }; if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
