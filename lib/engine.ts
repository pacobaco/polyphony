"use client";
import * as Tone from "tone";
import type { PieceData, VoiceId } from "./pieces";
import { midiToHz } from "./pitch";

const PPQ = 192;
export const ticks = (q: number) => `${Math.round(q * PPQ)}i`;

type VoiceChain = {
  synth: Tone.PolySynth;
  channel: Tone.Channel;
  part: Tone.Part | null;
  sampler: Tone.Sampler | null;
  samplerKey: string;
  pending: Promise<void> | null;
  tone: Tone.Filter;
};

export type SoundKind = "choir" | "synth";
export type Vowel = "aah" | "ooh";

/**
 * Choir samples: FluidR3 GM "Choir Aahs" / "Voice Oohs" (MIT, Frank Wen), rendered one note every
 * minor third (C2–C6) and served from /samples/choir/<vowel>/. Each section loads only the notes
 * its part needs. It is one mixed-choir sample set; sections differ by range, a small detune and
 * a per-section tone filter (see SECTION).
 */
const SAMPLE_NOTES = [36, 39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84];
const FILE_NAMES: Record<number, string> = { 0: "C", 3: "Ds", 6: "Fs", 9: "A" };
const sampleFile = (m: number) => `${FILE_NAMES[m % 12]}${Math.floor(m / 12) - 1}.mp3`;
/** One fetch + decode per sample file, shared by all four sections. */
const bufferCache = new Map<string, Promise<Tone.ToneAudioBuffer | null>>();
function sharedBuffer(url: string) {
  let b = bufferCache.get(url);
  if (!b) {
    b = new Tone.ToneAudioBuffer().load(url).catch(() => null);
    bufferCache.set(url, b);
  }
  return b;
}

const SECTION: Record<VoiceId, { cents: number; cutoff: number; vol: number }> = {
  soprano: { cents: 4, cutoff: 6500, vol: -3 },
  alto: { cents: -3, cutoff: 5000, vol: -2 },
  tenor: { cents: 3, cutoff: 4200, vol: -2 },
  bass: { cents: -4, cutoff: 3000, vol: 0 },
};

/** Soft "oo" choir-ish voice: detuned triangles, gentle attack, vibrato, low-pass, shared hall reverb. */
function makeVoice(dest: Tone.ToneAudioNode, pan: number) {
  const synth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: "fattriangle", count: 3, spread: 14 },
    envelope: { attack: 0.09, decay: 0.25, sustain: 0.85, release: 0.35 },
  });
  synth.maxPolyphony = 8;
  const vib = new Tone.Vibrato({ frequency: 5.2, depth: 0.06 });
  const filt = new Tone.Filter({ type: "lowpass", frequency: 1900, Q: 0.6 });
  const channel = new Tone.Channel({ volume: -6, pan });
  synth.chain(vib, filt, channel, dest);
  synth.volume.value = -10;
  const tone = new Tone.Filter({ type: "lowpass", frequency: 5000, Q: 0.5 }).connect(channel);
  return { synth, channel, tone };
}

export class Engine {
  voices = new Map<VoiceId, VoiceChain>();
  cue: Tone.Synth;
  reverb: Tone.Reverb;
  master: Tone.Volume;
  data: PieceData | null = null;
  sound: SoundKind = "choir";
  vowel: Vowel = "aah";
  private stopId: number | null = null;
  onEnd: (() => void) | null = null;

  constructor() {
    this.master = new Tone.Volume(-4).toDestination();
    this.reverb = new Tone.Reverb({ decay: 3.2, wet: 0.28 }).connect(this.master);
    const pans: Record<VoiceId, number> = { soprano: -0.35, alto: -0.12, tenor: 0.12, bass: 0.35 };
    (Object.keys(pans) as VoiceId[]).forEach((id) => {
      const { synth, channel, tone } = makeVoice(this.reverb, pans[id]);
      tone.frequency.value = SECTION[id].cutoff;
      this.voices.set(id, { synth, channel, part: null, sampler: null, samplerKey: "", pending: null, tone });
    });
    this.cue = new Tone.Synth({
      oscillator: { type: "sine" },
      envelope: { attack: 0.01, decay: 0.3, sustain: 0.6, release: 0.5 },
    }).connect(this.master);
    this.cue.volume.value = -6;
    Tone.getTransport().PPQ = PPQ;
  }

  async unlock() {
    await Tone.start();
  }

  get context() {
    return Tone.getContext().rawContext as AudioContext;
  }

  load(data: PieceData) {
    this.stop();
    this.data = data;
    for (const p of data.parts) {
      const v = this.voices.get(p.id);
      if (!v) continue;
      v.part?.dispose();
      const events = p.notes.map((n) => ({ time: ticks(n.t), dur: n.d, hz: midiToHz(n.m) }));
      const id = p.id;
      v.part = new Tone.Part((time, ev: { dur: number; hz: number }) => {
        const secs = Tone.Time(ticks(ev.dur)).toSeconds();
        const sampler = this.sound === "choir" ? v.sampler : null;
        if (sampler && sampler.loaded) {
          const hz = ev.hz * Math.pow(2, SECTION[id].cents / 1200);
          sampler.triggerAttackRelease(hz, Math.max(0.08, secs * 0.97), time);
        } else {
          v.synth.triggerAttackRelease(ev.hz, Math.max(0.05, secs * 0.96), time);
        }
      }, events).start(0);
    }
  }

  /**
   * Choose choir samples or the synth. For the choir, (lazily) load just the sample notes each
   * section needs for the loaded piece; resolves when they are ready.
   */
  async setSound(kind: SoundKind, vowel: Vowel) {
    this.sound = kind;
    this.vowel = vowel;
    if (kind !== "choir" || !this.data) return;
    const waits: Promise<void>[] = [];
    for (const p of this.data.parts) {
      const v = this.voices.get(p.id);
      if (!v || !p.notes.length) continue;
      const lo = Math.min(...p.notes.map((n) => n.m));
      const hi = Math.max(...p.notes.map((n) => n.m));
      const need = SAMPLE_NOTES.filter((m) => m >= lo - 2 && m <= hi + 2);
      // always include the nearest sample outside the range so edge notes shift ≤ 1.5 semitones
      const below = [...SAMPLE_NOTES].reverse().find((m) => m <= lo);
      const above = SAMPLE_NOTES.find((m) => m >= hi);
      if (below !== undefined && !need.includes(below)) need.unshift(below);
      if (above !== undefined && !need.includes(above)) need.push(above);
      const key = `${vowel}:${need.join(",")}`;
      if (v.samplerKey === key) {
        if (v.pending) waits.push(v.pending);
        continue;
      }
      v.sampler?.dispose();
      v.sampler = null;
      v.samplerKey = key;
      const id = p.id;
      v.pending = Promise.all(need.map((m) => sharedBuffer(`/samples/choir/${vowel}/${sampleFile(m)}`))).then((bufs) => {
        if (v.samplerKey !== key) return; // superseded by a newer choice
        const urls: Record<string, Tone.ToneAudioBuffer> = {};
        need.forEach((m, i) => {
          const b = bufs[i];
          if (b) urls[Tone.Frequency(m, "midi").toNote()] = b;
        });
        if (!Object.keys(urls).length) return; // offline: stay on the synth
        v.sampler = new Tone.Sampler({ urls, attack: 0.03, release: 0.45, curve: "exponential", volume: SECTION[id].vol }).connect(v.tone);
        v.pending = null;
      });
      waits.push(v.pending);
    }
    await Promise.all(waits);
  }

  setBpm(bpm: number) {
    Tone.getTransport().bpm.value = bpm;
  }

  setGains(g: Record<VoiceId, number>) {
    for (const [id, v] of this.voices) {
      const gain = g[id] ?? 0;
      v.channel.mute = gain <= 0.001;
      v.channel.volume.rampTo(gain <= 0.001 ? -60 : Tone.gainToDb(gain), 0.08);
    }
  }

  /** Quarter-note position of the transport. */
  position() {
    return Tone.getTransport().ticks / PPQ;
  }

  isPlaying() {
    return Tone.getTransport().state === "started";
  }

  /** Play a short pitch reference (the singer's first note), then resolve. */
  async playCue(midi: number, beats = 2) {
    const secs = (60 / Tone.getTransport().bpm.value) * beats;
    this.cue.triggerAttackRelease(midiToHz(midi), Math.max(0.6, secs * 0.85));
    await new Promise((r) => setTimeout(r, Math.max(800, secs * 1000)));
  }

  play(start: number, end: number, loop: boolean) {
    const tr = Tone.getTransport();
    tr.stop();
    if (this.stopId !== null) {
      tr.clear(this.stopId);
      this.stopId = null;
    }
    tr.loop = loop;
    tr.loopStart = ticks(start);
    tr.loopEnd = ticks(end);
    if (!loop) {
      this.stopId = tr.scheduleOnce(() => {
        Tone.getDraw().schedule(() => {
          this.stop();
          this.onEnd?.();
        }, Tone.now());
      }, ticks(end));
    }
    tr.start("+0.05", ticks(start));
  }

  stop() {
    const tr = Tone.getTransport();
    tr.stop();
    if (this.stopId !== null) {
      tr.clear(this.stopId);
      this.stopId = null;
    }
    for (const v of this.voices.values()) {
      v.synth.releaseAll();
      v.sampler?.releaseAll();
    }
  }
}
