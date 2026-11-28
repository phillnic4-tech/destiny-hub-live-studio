class DHPcm extends AudioWorkletProcessor {
  constructor() { super(); this.l = new Float32Array(1024); this.r = new Float32Array(1024); this.n = 0; this.on = false; this.port.onmessage = e => { this.on = !!e.data.on; this.n = 0; }; }
  process(inputs) {
    if (!this.on) return true;
    const i = inputs[0] || [], L = i[0], R = i[1] || i[0];
    for (let k = 0; k < 128; k++) {
      this.l[this.n] = L ? L[k] : 0; this.r[this.n] = R ? R[k] : 0; this.n++;
      if (this.n === 1024) { const l = this.l.slice(), r = this.r.slice(); this.port.postMessage({ l, r, t: currentTime }, [l.buffer, r.buffer]); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('dh-pcm', DHPcm);
