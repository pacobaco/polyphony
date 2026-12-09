"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Engine, SoundKind, Vowel } from "@/lib/engine";
import { SingSmoother } from "@/lib/singback";
import { VOICES, type PieceData, type PieceMeta, type VoiceId, type NoteEvent } from "@/lib/pieces";
import { midiName } from "@/lib/pitch";
import { Score, type ScoreHandle } from "./Score";
import { trackSchola } from "@/lib/schola";

type Mix = Record<VoiceId, number>;
type Sample = { q: number; m: number | null };

const presetMix = (mine: VoiceId): Mix => ({
  soprano: mine === "soprano" ? 1 : 0.32,
  alto: mine === "alto" ? 1 : 0.32,
  tenor: mine === "tenor" ? 1 : 0.32,
  bass: mine === "bass" ? 1 : 0.32,
});

function noteAt(notes: NoteEvent[], q: number) {
  for (const n of notes) {
    if (n.t <= q && q < n.t + n.d) return n;
    if (n.t > q) break;
  }
  return null;
}

function fmtQ(q: number, bpm: number) {
  const s = Math.max(0, Math.round((q * 60) / bpm));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function Trainer({ meta }: { meta: PieceMeta }) {
  const [data, setData] = useState<PieceData | null>(null);
  const [xml, setXml] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [voice, setVoice] = useState<VoiceId>("soprano");
  const [mix, setMix] = useState<Mix>(presetMix("soprano"));
  const [solo, setSolo] = useState<VoiceId[]>([]);
  const [mute, setMute] = useState<VoiceId[]>([]);
  const [tempo, setTempo] = useState(100);
  const [phrase, setPhrase] = useState(0); // -1 = whole piece
  const [loop, setLoop] = useState(true);
  const [cue, setCue] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [cueing, setCueing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [sing, setSing] = useState(false);
  const [guide, setGuide] = useState(true);
  const [fold, setFold] = useState(true);
  const [micErr, setMicErr] = useState<string | null>(null);
  const [sound, setSound] = useState<SoundKind>("choir");
  const [vowel, setVowel] = useState<Vowel>("aah");
  const [soundLoading, setSoundLoading] = useState(false);
  const [noHeadphones, setNoHeadphones] = useState(false);
  const smoother = useRef(new SingSmoother());
  const [now, setNow] = useState(0);
  const [live, setLive] = useState<{ m: number | null; target: number | null }>({ m: null, target: null });
  const [result, setResult] = useState<{ score: number; cents: number; voiced: number } | null>(null);

  const engine = useRef<Engine | null>(null);
  const score = useRef<ScoreHandle>(null);
  const raf = useRef<number | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const samples = useRef<Sample[]>([]);
  const mic = useRef<{ stream: MediaStream; analyser: AnalyserNode; buf: Float32Array<ArrayBuffer> } | null>(null);
  const lastQ = useRef(0);
  const tick = useRef(0);

  // remember the singer's part
  useEffect(() => {
    const saved = (typeof window !== "undefined" && localStorage.getItem("polyphony:voice")) as VoiceId | null;
    const fromUrl = new URLSearchParams(window.location.search).get("part") as VoiceId | null;
    const v = [fromUrl, saved].find((x) => x && VOICES.some((vv) => vv.id === x)) as VoiceId | undefined;
    if (v) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read saved part after hydration
      setVoice(v);
      setMix(presetMix(v));
    }
    const snd = localStorage.getItem("polyphony:sound");
    if (snd === "synth") setSound("synth");
    else if (snd === "ooh") setVowel("ooh");
  }, []);

  useEffect(() => {
    let off = false;
    Promise.all([
      fetch(`/pieces/${meta.id}.json`).then((r) => r.json()),
      fetch(`/pieces/${meta.id}.musicxml`).then((r) => r.text()),
    ])
      .then(([d, x]) => {
        if (off) return;
        setData(d);
        setXml(x);
      })
      .catch(() => setErr("Couldn’t load this piece."));
    return () => {
      off = true;
    };
  }, [meta.id]);

  const partIndex = useMemo(() => (data ? data.parts.findIndex((p) => p.id === voice) : 0), [data, voice]);
  const myNotes = useMemo(() => data?.parts[partIndex]?.notes ?? [], [data, partIndex]);
  const range = useMemo(() => {
    if (!data) return { start: 0, end: 0 };
    if (phrase < 0) return { start: 0, end: data.total };
    const p = data.phrases[Math.min(phrase, data.phrases.length - 1)];
    return { start: p.start, end: p.end };
  }, [data, phrase]);
  const entry = useMemo(() => myNotes.find((n) => n.t >= range.start - 1e-6 && n.t < range.end) ?? null, [myNotes, range]);
  const phraseNotes = useMemo(
    () => myNotes.filter((n) => n.t + n.d > range.start && n.t < range.end),
    [myNotes, range],
  );

  const gains = useMemo(() => {
    const g = {} as Mix;
    for (const v of VOICES) {
      let x = mix[v.id];
      if (solo.length && !solo.includes(v.id)) x = 0;
      if (mute.includes(v.id)) x = 0;
      if (sing && v.id === voice) x = guide ? x * 0.22 : 0;
      g[v.id] = x;
    }
    return g;
  }, [mix, solo, mute, sing, guide, voice]);

  useEffect(() => {
    engine.current?.setGains(gains);
  }, [gains]);

  const bpm = data ? (data.bpm * tempo) / 100 : 80;
  useEffect(() => {
    engine.current?.setBpm(bpm);
  }, [bpm]);

  const ensureEngine = useCallback(async () => {
    if (!engine.current) {
      const { Engine } = await import("@/lib/engine");
      engine.current = new Engine();
    }
    await engine.current.unlock();
    if (data && engine.current.data !== data) engine.current.load(data);
    if (sound === "choir") setSoundLoading(true);
    await engine.current.setSound(sound, vowel);
    setSoundLoading(false);
    engine.current.setBpm(bpm);
    engine.current.setGains(gains);
    return engine.current;
  }, [data, bpm, gains, sound, vowel]);

  const chooseSound = (v: string) => {
    const kind: SoundKind = v === "synth" ? "synth" : "choir";
    const vw: Vowel = v === "ooh" ? "ooh" : "aah";
    setSound(kind);
    setVowel(vw);
    localStorage.setItem("polyphony:sound", v);
    const e = engine.current;
    if (e) {
      if (kind === "choir") setSoundLoading(true);
      void e.setSound(kind, vw).then(() => setSoundLoading(false));
    }
  };

  const stopLoop = () => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
  };

  const finishPass = useCallback(() => {
    const s = samples.current;
    if (!s.length) return;
    let total = 0, hits = 0, voiced = 0, cents = 0;
    for (const x of s) {
      const n = noteAt(myNotes, x.q);
      if (!n) continue;
      total++;
      if (x.m == null) continue;
      voiced++;
      let diff = (x.m - n.m) * 100;
      if (fold) diff = ((((diff + 600) % 1200) + 1200) % 1200) - 600;
      cents += Math.abs(diff);
      if (Math.abs(diff) <= 50) hits++;
    }
    if (total > 10) {
      const pct = Math.round((hits / total) * 100);
      setResult({ score: pct, cents: voiced ? Math.round(cents / voiced) : 0, voiced: Math.round((voiced / total) * 100) });
      // Schola Saga progress (no-op unless signed in at schola.sagadoglabs.com)
      trackSchola("polyphony", {
        kind: "singback",
        piece: meta.id,
        pieceTitle: meta.title,
        segment: phrase < 0 ? "all" : phrase,
        score: pct / 100,
        mastered: pct >= 70,
        meta: { part: voice, total: data?.phrases.length ?? null, voiced: Math.round((voiced / total) * 100) },
      });
    }
  }, [myNotes, fold, meta.id, meta.title, phrase, voice, data]);

  const draw = useCallback(
    (q: number) => {
      const cv = canvas.current;
      if (!cv) return;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      const dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const notes = phraseNotes;
      if (!notes.length) return;
      const lo = Math.min(...notes.map((n) => n.m)) - 3;
      const hi = Math.max(...notes.map((n) => n.m)) + 3;
      const x = (t: number) => ((t - range.start) / (range.end - range.start)) * w;
      const y = (m: number) => h - ((m - lo) / (hi - lo)) * h;
      // grid lines per semitone
      ctx.strokeStyle = "rgba(212,169,79,0.10)";
      ctx.lineWidth = 1;
      for (let m = Math.ceil(lo); m <= hi; m++) {
        ctx.beginPath(); ctx.moveTo(0, y(m)); ctx.lineTo(w, y(m)); ctx.stroke();
      }
      ctx.fillStyle = "rgba(232,212,160,0.55)";
      ctx.font = "11px system-ui, sans-serif";
      ctx.fillText(midiName(hi - 3), 4, y(hi - 3) - 4);
      ctx.fillText(midiName(lo + 3), 4, y(lo + 3) - 4);
      // target notes
      const band = h / (hi - lo);
      for (const n of notes) {
        ctx.fillStyle = "rgba(212,169,79,0.38)";
        ctx.fillRect(x(n.t) + 1, y(n.m) - band / 2, Math.max(2, x(n.t + n.d) - x(n.t) - 2), band);
      }
      // sung trace
      for (const s of samples.current) {
        if (s.m == null || s.q < range.start || s.q > range.end) continue;
        const n = noteAt(myNotes, s.q);
        let m = s.m;
        if (fold && n) m = n.m + (((((m - n.m) + 6) % 12) + 12) % 12) - 6;
        const ok = n && Math.abs(m - n.m) <= 0.5;
        ctx.fillStyle = ok ? "#7ee0a1" : "#9cc3ff";
        ctx.beginPath(); ctx.arc(x(s.q), y(m), 2.2, 0, Math.PI * 2); ctx.fill();
      }
      // playhead
      if (q >= range.start && q <= range.end) {
        ctx.strokeStyle = "#f1cf86"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x(q), 0); ctx.lineTo(x(q), h); ctx.stroke();
      }
    },
    [phraseNotes, range, myNotes, fold],
  );

  useEffect(() => {
    draw(-1);
  }, [draw, sing]);

  const frame = useCallback(() => {
    const e = engine.current;
    if (!e) return;
    const q = e.position();
    if (q + 0.5 < lastQ.current && sing) {
      finishPass();
      samples.current = [];
    }
    lastQ.current = q;
    score.current?.seek(q);
    let m: number | null = null;
    if (sing && mic.current) {
      const { analyser, buf } = mic.current;
      analyser.getFloatTimeDomainData(buf);
      m = smoother.current.push(buf, e.context.sampleRate);
      samples.current.push({ q, m });
      draw(q);
    }
    if (++tick.current % 6 === 0) {
      setNow(q);
      if (sing) setLive({ m, target: noteAt(myNotes, q)?.m ?? null });
    }
  }, [sing, draw, finishPass, myNotes]);

  const frameRef = useRef(frame);
  useEffect(() => {
    frameRef.current = frame;
  }, [frame]);

  const startLoop = useCallback(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    const step = () => {
      frameRef.current();
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, []);

  const stop = useCallback(() => {
    engine.current?.stop();
    stopLoop();
    setPlaying(false);
    if (sing) finishPass();
  }, [sing, finishPass]);

  useEffect(() => () => {
    engine.current?.stop();
    stopLoop();
    mic.current?.stream.getTracks().forEach((t) => t.stop());
  }, []);

  const openMic = async (e: Engine) => {
    if (mic.current) return true;
    try {
      // With headphones keep the raw signal; without, let the browser cancel the choir's echo.
      const clean = noHeadphones;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: clean, noiseSuppression: clean, autoGainControl: false },
      });
      const ctx = e.context;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      src.connect(analyser);
      mic.current = { stream, analyser, buf: new Float32Array(analyser.fftSize) };
      setMicErr(null);
      return true;
    } catch {
      setMicErr("Microphone access was blocked. Allow the mic in your browser to use sing-back.");
      return false;
    }
  };

  const play = async () => {
    if (!data) return;
    if (playing) return stop();
    const e = await ensureEngine();
    if (sing && !(await openMic(e))) return;
    samples.current = [];
    smoother.current.reset();
    setResult(null);
    lastQ.current = range.start;
    score.current?.seek(range.start);
    if (cue && entry) {
      setCueing(true);
      await e.playCue(entry.m, 2);
      setCueing(false);
    }
    e.onEnd = () => {
      stopLoop();
      setPlaying(false);
      if (sing) finishPass();
    };
    e.play(range.start, range.end, loop && phrase >= 0);
    setPlaying(true);
    startLoop();
  };

  const pickVoice = (v: VoiceId) => {
    setVoice(v);
    setMix(presetMix(v));
    setSolo([]);
    setMute([]);
    localStorage.setItem("polyphony:voice", v);
    const url = new URL(window.location.href);
    url.searchParams.set("part", v);
    window.history.replaceState(null, "", url);
  };

  const choosePhrase = (i: number) => {
    if (playing) stop();
    setPhrase(i);
    samples.current = [];
    setResult(null);
    if (data) score.current?.seek(i < 0 ? 0 : data.phrases[i].start);
  };

  const toggle = (list: VoiceId[], set: (v: VoiceId[]) => void, v: VoiceId) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  if (err) return <p className="notice">{err}</p>;

  const ph = data && phrase >= 0 ? data.phrases[phrase] : null;
  const progress = data ? Math.min(1, Math.max(0, (now - range.start) / (range.end - range.start || 1))) : 0;

  return (
    <div className="trainer">
      <section className="panel voices" aria-label="Choose your part">
        <h2>Your part</h2>
        <div className="voice-pick">
          {VOICES.map((v) => (
            <button key={v.id} className={`voice-btn ${voice === v.id ? "on" : ""}`} onClick={() => pickVoice(v.id)} aria-pressed={voice === v.id}>
              <span className="vb-letter">{v.short}</span>
              <span className="vb-name">{v.name}</span>
            </button>
          ))}
        </div>
        <div className="mixer" aria-label="Mixer">
          {VOICES.map((v) => (
            <div key={v.id} className={`mix-row ${voice === v.id ? "mine" : ""}`}>
              <span className="mix-name">{v.name}</span>
              <input
                type="range" min={0} max={100} value={Math.round(mix[v.id] * 100)}
                aria-label={`${v.name} volume`}
                onChange={(e) => setMix({ ...mix, [v.id]: Number(e.target.value) / 100 })}
              />
              <button className={`chip ${solo.includes(v.id) ? "on" : ""}`} onClick={() => toggle(solo, setSolo, v.id)} aria-pressed={solo.includes(v.id)} title="Solo">S</button>
              <button className={`chip ${mute.includes(v.id) ? "on" : ""}`} onClick={() => toggle(mute, setMute, v.id)} aria-pressed={mute.includes(v.id)} title="Mute">M</button>
            </div>
          ))}
          <button className="link-btn" onClick={() => { setMix(presetMix(voice)); setSolo([]); setMute([]); }}>Reset balance</button>
        </div>
      </section>

      <section className="panel transport" aria-label="Practice controls">
        <div className="phrase-head">
          <h2>{ph ? `Phrase ${phrase + 1} of ${data!.phrases.length}` : "Whole piece"}</h2>
          <div className="phrase-nav">
            <button className="chip" disabled={!data || phrase <= 0} onClick={() => choosePhrase(phrase - 1)} aria-label="Previous phrase">◀</button>
            <button className="chip" disabled={!data || phrase < 0 || phrase >= (data?.phrases.length ?? 0) - 1} onClick={() => choosePhrase(phrase + 1)} aria-label="Next phrase">▶</button>
          </div>
        </div>
        <p className="phrase-text">{ph?.text ? `“${ph.text}”` : ph ? "(no words in this phrase)" : meta.title}</p>
        <div className="play-row">
          <button className="play" onClick={play} disabled={!data || cueing}>
            {cueing ? "♪ Your note…" : playing ? "■ Stop" : sing ? "● Sing" : "▶ Play"}
          </button>
          <div className="meter" aria-hidden>
            <div className="meter-fill" style={{ width: `${progress * 100}%` }} />
          </div>
          <span className="time">{data ? fmtQ(Math.max(0, now - range.start), bpm) : "–"}</span>
        </div>
        <div className="opts">
          <label className="opt"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} disabled={phrase < 0} /> Loop phrase</label>
          <label className="opt"><input type="checkbox" checked={cue} onChange={(e) => setCue(e.target.checked)} /> Starting pitch {entry ? `(${midiName(entry.m)})` : ""}</label>
          <label className="opt tempo">
            Tempo {tempo}% <small>({Math.round(bpm)} bpm)</small>
            <input type="range" min={40} max={120} step={5} value={tempo} onChange={(e) => setTempo(Number(e.target.value))} aria-label="Tempo" />
          </label>
          <label className="opt sound">
            Voices
            <select
              value={sound === "synth" ? "synth" : vowel}
              onChange={(e) => chooseSound(e.target.value)}
              aria-label="Voice sound"
            >
              <option value="aah">Choir samples · “ah”</option>
              <option value="ooh">Choir samples · “oo”</option>
              <option value="synth">Synth tones</option>
            </select>
            {soundLoading && <small className="loading-note">Loading choir…</small>}
          </label>
        </div>
        <div className="mode-row">
          <button className={`mode ${!sing ? "on" : ""}`} onClick={() => { if (playing) stop(); setSing(false); }}>Listen &amp; learn</button>
          <button className={`mode ${sing ? "on" : ""}`} onClick={() => { if (playing) stop(); setSing(true); if (phrase < 0) setPhrase(0); }}>Sing-back 🎤</button>
        </div>
        {sing && (
          <div className="sing">
            <canvas ref={canvas} className="trace" aria-label="Pitch trace: gold bars are your notes, dots are your voice" />
            <div className="sing-stats">
              <span>Target <b>{live.target != null ? midiName(live.target) : "–"}</b></span>
              <span>You <b>{live.m != null ? midiName(live.m) : "–"}</b></span>
              {result && (
                <span className="score-badge">Score <b>{result.score}%</b> · avg {result.cents}¢ off · voiced {result.voiced}%</span>
              )}
            </div>
            <div className="opts">
              <label className="opt"><input type="checkbox" checked={guide} onChange={(e) => setGuide(e.target.checked)} /> Quiet guide on my part</label>
              <label className="opt"><input type="checkbox" checked={fold} onChange={(e) => setFold(e.target.checked)} /> Any octave counts</label>
              <label className="opt">
                <input
                  type="checkbox"
                  checked={noHeadphones}
                  onChange={(e) => {
                    setNoHeadphones(e.target.checked);
                    // reopen the mic with the new setting next time
                    mic.current?.stream.getTracks().forEach((t) => t.stop());
                    mic.current = null;
                  }}
                  disabled={playing}
                /> No headphones (echo cancelling)
              </label>
            </div>
            <p className="hint">Headphones work best, so the mic hears only you. Room noise is gated out and your pitch is smoothed over a few frames. A note counts as in tune within 50 cents.</p>
            {micErr && <p className="notice">{micErr}</p>}
          </div>
        )}
      </section>

      <section className="panel phrases" aria-label="Phrases">
        <h2>Phrases</h2>
        <ol className="phrase-list">
          <li>
            <button className={`phrase-chip ${phrase < 0 ? "on" : ""}`} onClick={() => choosePhrase(-1)}>Whole piece</button>
          </li>
          {data?.phrases.map((p, i) => (
            <li key={i}>
              <button className={`phrase-chip ${phrase === i ? "on" : ""}`} onClick={() => choosePhrase(i)}>
                <span className="pc-num">{i + 1}</span> {p.text || "—"}
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel score-panel" aria-label="Score">
        <div className="score-head">
          <h2>{showAll ? "Full score" : `${VOICES.find((v) => v.id === voice)?.name} part`}</h2>
          <label className="opt"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show all parts</label>
        </div>
        <Score ref={score} xml={xml} visiblePart={showAll ? -1 : partIndex} />
        <p className="hint">{meta.lyricsNote}</p>
      </section>
    </div>
  );
}
