import { detectPitch, hzToMidi } from "./pitch";

/**
 * Cleans up the raw YIN readings for sing-back:
 * - adaptive noise gate: tracks the room's noise floor and ignores anything not clearly above it,
 * - octave-jump repair: single-frame jumps of about an octave are folded back,
 * - median smoothing over the last few frames, with short dropouts bridged.
 */
type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number };
function biquad(type: "lowpass" | "highpass", f: number, sr: number, q = 0.707): Biquad {
  const w = (2 * Math.PI * f) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
  const b1 = type === "lowpass" ? 1 - c : -(1 + c);
  const b0 = type === "lowpass" ? (1 - c) / 2 : (1 + c) / 2;
  return { b0: b0 / a0, b1: b1 / a0, b2: b0 / a0, a1: (-2 * c) / a0, a2: (1 - al) / a0 };
}
function run(f: Biquad, x: Float32Array, y: Float32Array) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = f.b0 * x[i] + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
}

export class SingSmoother {
  private floor = 0.004;
  private filters: { sr: number; hp: Biquad; lp: Biquad } | null = null;
  private fbuf = new Float32Array(0);
  private hist: (number | null)[] = [];
  private lastGood: number | null = null;
  private gap = 0;

  /** Returns the smoothed MIDI pitch (fractional), or null for silence / unvoiced. */
  push(buf: Float32Array, sampleRate: number): number | null {
    let e = 0;
    for (let i = 0; i < buf.length; i++) e += buf[i] * buf[i];
    const rms = Math.sqrt(e / buf.length);
    // noise floor follows quiet passages quickly and loud ones very slowly
    this.floor = rms < this.floor ? this.floor * 0.9 + rms * 0.1 : this.floor * 1.0015;
    this.floor = Math.min(Math.max(this.floor, 0.0015), 0.05);
    const gate = Math.max(0.006, this.floor * 2.6);
    let raw: number | null = null;
    if (rms >= gate) {
      // band-limit to the singing range (70 Hz – 1.5 kHz) before YIN: removes hum, rumble and hiss
      if (!this.filters || this.filters.sr !== sampleRate)
        this.filters = { sr: sampleRate, hp: biquad("highpass", 70, sampleRate), lp: biquad("lowpass", 1500, sampleRate) };
      if (this.fbuf.length !== buf.length) this.fbuf = new Float32Array(buf.length);
      run(this.filters.hp, buf, this.fbuf);
      run(this.filters.lp, this.fbuf, this.fbuf);
      const p = detectPitch(this.fbuf.subarray(96), sampleRate, 0.15, 0);
      if (p && p.clarity > 0.8) raw = hzToMidi(p.hz);
    }
    if (raw != null && this.lastGood != null) {
      const d = raw - this.lastGood;
      if (Math.abs(Math.abs(d) - 12) < 1) raw -= 12 * Math.sign(d); // octave error
    }
    this.hist.push(raw);
    if (this.hist.length > 5) this.hist.shift();
    const voiced = this.hist.filter((x): x is number => x != null).sort((a, b) => a - b);
    if (voiced.length >= 3) {
      const med = voiced[voiced.length >> 1];
      this.lastGood = med;
      this.gap = 0;
      return med;
    }
    // bridge a dropout of up to ~3 frames inside a sung note
    if (this.lastGood != null && this.gap < 3 && rms >= gate) {
      this.gap++;
      return this.lastGood;
    }
    if (rms < gate) this.lastGood = null;
    return null;
  }

  reset() {
    this.hist = [];
    this.lastGood = null;
    this.gap = 0;
  }
}
