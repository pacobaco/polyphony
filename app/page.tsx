import Link from "next/link";
import { PIECES, VOICES } from "@/lib/pieces";

export default function Home() {
  return (
    <main className="home">
      <section className="hero">
        <div className="hero-staff" aria-hidden />
        <p className="kicker">Saga Dog Labs · choir part trainer</p>
        <h1>Polyphony</h1>
        <p className="lede">
          Learn your line in the choir. Pick a piece and your part, hear yourself loud and the other voices soft, loop
          a phrase, slow it down, get your starting note, then sing it back and see your pitch against the score.
        </p>
        <div className="hero-voices">
          {VOICES.map((v) => (
            <span key={v.id} className="hv"><b>{v.short}</b> {v.name}</span>
          ))}
        </div>
      </section>

      <section className="library">
        <h2>Pieces</h2>
        <div className="cards">
          {PIECES.map((p) => (
            <article key={p.id} className="card">
              <p className="kicker">{p.era} · {p.language}</p>
              <h3><Link href={`/piece/${p.id}`}>{p.title}</Link></h3>
              <p className="card-meta">{p.composer} · {p.dates} · {p.minutes}</p>
              <p className="card-blurb">{p.blurb}</p>
              <div className="card-parts">
                {VOICES.map((v) => (
                  <Link key={v.id} href={`/piece/${p.id}?part=${v.id}`} className="part-link" title={`Learn the ${v.name} part`}>
                    {v.short}
                  </Link>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="how">
        <h2>How it works</h2>
        <ol>
          <li><b>Choose your part.</b> Your line plays at full volume; the other three sit underneath. Solo, mute or rebalance any voice.</li>
          <li><b>Work phrase by phrase.</b> Loop one phrase, drop the tempo to 40%, and hear your starting pitch before each entry.</li>
          <li><b>Sing it back.</b> Turn on the mic (headphones help). Pitch is detected right in your browser, nothing is uploaded, and you get a score for each pass.</li>
        </ol>
      </section>

      <section className="sources">
        <h2>Sources &amp; editions</h2>
        <ul>
          {PIECES.map((p) => (
            <li key={p.id}>
              <b>{p.title}</b> ({p.composer}): {p.edition}. Source: <a href={p.sourceUrl} rel="noopener">{p.source}</a>.{" "}
              License: {p.licenseUrl ? <a href={p.licenseUrl} rel="noopener">{p.license}</a> : p.license}.
            </li>
          ))}
        </ul>
        <p className="hint">Playback uses sampled choir voices from the Fluid R3 SoundFont by Frank Wen (MIT license), with a synth option. Scores are engraved with OpenSheetMusicDisplay.</p>
      </section>
    </main>
  );
}
