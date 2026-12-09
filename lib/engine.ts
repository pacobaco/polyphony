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
  return { synth, channel };
}

export class Engine {
  voices = new Map<VoiceId, VoiceChain>();
  cue: Tone.Synth;
  reverb: Tone.Reverb;
  master: Tone.Volume;
  data: PieceData | null = null;
  private stopId: number | null = null;
  onEnd: (() => void) | null = null;

  constructor() {
    this.master = new Tone.Volume(-4).toDestination();
    this.reverb = new Tone.Reverb({ decay: 3.2, wet: 0.28 }).connect(this.master);
    const pans: Record<VoiceId, number> = { soprano: -0.35, alto: -0.12, tenor: 0.12, bass: 0.35 };
    (Object.keys(pans) as VoiceId[]).forEach((id) => {
      const { synth, channel } = makeVoice(this.reverb, pans[id]);
      this.voices.set(id, { synth, channel, part: null });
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
      v.part = new Tone.Part((time, ev: { dur: number; hz: number }) => {
        const secs = Tone.Time(ticks(ev.dur)).toSeconds();
        v.synth.triggerAttackRelease(ev.hz, Math.max(0.05, secs * 0.96), time);
      }, events).start(0);
    }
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
    for (const v of this.voices.values()) v.synth.releaseAll();
  }
}
