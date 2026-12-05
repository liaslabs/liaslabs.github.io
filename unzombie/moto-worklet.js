// The rocker's motorbike engine (owner, 5 Dec: "it sounds like a boat motor"): an AudioWorklet that fires a V-twin's
// exhaust pulses one by one. The old engine was one recorded-in-code cycle looped and sped up with the revs, so its
// whole sound - the pipe's resonance too - slid up and down in pitch and every beat was the same: a putt-putt boat.
// Here only the firing rate follows the revs; the exhaust pipe and the engine body ring at fixed pitches, every firing is
// a little different (a lumpy idle that smooths out as it revs), the throttle adds rasp, and backing off pops.
class Moto extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 900, minValue: 300, maxValue: 9000, automationRate: 'k-rate' },
      { name: 'thr', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }
  constructor() {
    super();
    this.on = true; this.port.onmessage = () => { this.on = false; }; // the bike is gone: let the node go
    this.ph = 0; this.jit = 1; this.env = 0; this.click = 0; this.pop = 0; this.lp = 0; this.nl = 0; this.dc = 0; this.seed = 1 + Math.floor(Math.random() * 2e9);
    // resonances: the exhaust's thump, the pipe's bark and the engine's metal (fixed: they don't move with the revs)
    const F = [68, 140, 290, 580, 1150, 2300], G = [1.1, 1, 0.8, 0.5, 0.25, 0.1], Q = [2.2, 3, 3.5, 3, 2.5, 2];
    this.r = F.map((f, i) => { const w = 2 * Math.PI * f / sampleRate, al = Math.sin(w) / (2 * Q[i]), a0 = 1 + al; return { b: al / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - al) / a0, g: G[i], x1: 0, x2: 0, y1: 0, y2: 0 }; });
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  process(_, outs, P) {
    const o = outs[0][0], rpm = P.rpm[0], thr = P.thr[0], sr = sampleRate;
    const step = rpm / 120 / sr; // one cycle = two turns of the crank = both cylinders fire once
    const idle = Math.min(1, Math.max(0.12, (2600 - rpm) / 1700)); // how lumpy: a lot at idle, a little at speed
    const dec = Math.exp(-1 / (sr * (0.0035 + 0.003 * thr + 0.017 * idle))), cdec = Math.exp(-1 / (sr * 0.0006)), pdec = Math.exp(-1 / (sr * 0.0025));
    const drive = 1.4 + 2.6 * thr, norm = 1 / Math.tanh(drive), mech = 0.012 + 0.03 * Math.min(1, rpm / 5000);
    for (let i = 0; i < o.length; i++) {
      const p0 = this.ph; this.ph += step * this.jit;
      for (const at of [0, 0.4375]) { // a 45-degree twin: the second cylinder fires 315 degrees after the first
        if ((p0 < at && this.ph >= at) || (at === 0 && this.ph >= 1)) {
          const k = (at === 0 ? 1 : 0.82) * (1 + (this.rnd() - 0.5) * 0.5 * idle) * (0.6 + 0.4 * thr);
          this.env = Math.max(this.env, k); this.click = k;
          if (thr < 0.2 && rpm > 1700 && this.rnd() < 0.3) this.pop = 0.9 + this.rnd(); // backing off: the exhaust pops
        }
      }
      if (this.ph >= 1) { this.ph -= 1; this.jit = 1 + (this.rnd() - 0.5) * 0.16 * idle; }
      const n = this.rnd() * 2 - 1; this.nl += 0.3 * (n - this.nl); // the gas: a dark rumble more than a hiss
      const e = this.env * (1.6 * this.nl + 0.35 * n) + this.click * 1.5;
      let y = 0;
      for (const r of this.r) { const v = r.b * (e - r.x2) - r.a1 * r.y1 - r.a2 * r.y2; r.x2 = r.x1; r.x1 = e; r.y2 = r.y1; r.y1 = v; y += r.g * v; }
      this.lp += 0.25 * (n - this.lp); // the valves and the chain: a faint steady hiss over the beat
      y = 2.2 * y + 0.25 * e * (0.2 + 0.8 * thr) + mech * (n - this.lp) + this.pop * n * 0.8;
      this.env *= dec; this.click *= cdec; this.pop *= pdec;
      const s = Math.tanh(drive * y) * norm;
      this.dc += 0.0005 * (s - this.dc);
      o[i] = 0.6 * (s - this.dc);
    }
    return this.on;
  }
}
registerProcessor('moto', Moto);
