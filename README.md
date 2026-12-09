# Polyphony

**Learn your choir part, phrase by phrase.** A sister site of [Cantus](https://cantus.sagadoglabs.com), by [Saga Dog Labs](https://sagadoglabs.com).

Live: https://polyphony.sagadoglabs.com

## What it does

- Pick a piece and your voice part (Soprano, Alto, Tenor, Bass).
- Your part plays loud, the other voices soft. Solo, mute or rebalance any voice.
- Practise phrase by phrase: loop a phrase, slow the tempo (40–120%), and hear your starting pitch before each entry.
- **Sing-back:** turn on the mic and your pitch is detected in the browser (YIN, Web Audio API). A live trace shows your voice against the target notes, and each pass gets a score (percentage of the phrase sung within 50 cents; optional octave folding).
- The score for your part (or the full score) is engraved with OpenSheetMusicDisplay and follows playback. Lyrics show under the notes wherever the source has them.

Playback uses **sampled choir voices** by default (Tone.js `Sampler`), with a switch back to the original synth tones. Sing-back gates out room noise, band-limits the mic signal before pitch detection, repairs octave jumps and smooths the pitch over a few frames; a "No headphones" option turns on the browser's echo cancelling. No API keys, no server-side audio, nothing is uploaded.

### Choir samples

- Source: the Fluid (R3) GM SoundFont by Frank Wen (MIT license), presets "Choir Aahs" and "Voice Oohs", rendered with FluidSynth by `scripts/render_choir.py`. License text: `LICENSES/choir-samples.txt` (also served at `/samples/choir/LICENSE.txt`).
- 17 notes per vowel (C2–C6, every minor third), mono 64 kbps MP3, 7.6 s each, about 60 KB per note and 1 MB per vowel.
- Lazy-loaded: nothing is fetched until you press Play, and then only the notes the current piece's four parts need (about 12 files, 0.7 MB). Each file is fetched and decoded once and shared by all sections.
- There is no freely licensed per-section (S/A/T/B) choir set, so all four sections use the same mixed-choir samples; they differ by their ranges, a few cents of detune and a per-section tone filter.

## Pieces and sources

| Piece | Source | Edition / encoder | License |
| --- | --- | --- | --- |
| J. S. Bach, *Ein feste Burg ist unser Gott*, BWV 80.8 | music21 corpus `bach/bwv80.8.mxl` | Margaret Greentree (jsbchorales.net) | Music public domain; encoding redistributed in the music21 corpus with the encoder's permission ([corpus license note](https://github.com/cuthbertLab/music21/blob/master/music21/corpus/license.txt)) |
| J. S. Bach, *O Haupt voll Blut und Wunden*, BWV 244.62 | music21 corpus `bach/bwv244.62.mxl` | Margaret Greentree | as above |
| J. S. Bach, *Wachet auf, ruft uns die Stimme*, BWV 140.7 | music21 corpus `bach/bwv140.7.mxl` | Margaret Greentree | as above |
| Josquin des Prez, *Mille regrets* | music21 corpus `josquin/milleRegrets.abc` | ABC transcription © 1999 Laura E. Conrad, from a 1549 manuscript | GPL v2 or later (see `LICENSES/mille-regrets.txt`) |

`scripts/build_pieces.py` converts the corpus files into `public/pieces/*.musicxml` (for engraving) and `public/pieces/*.json` (note events and phrases for playback and scoring). For the Bach chorales, repeats are written out with the second-verse words from the source on the repeat; phrases follow the fermatas. For *Mille regrets*, the ABC text underlay is attached to each voice and phrases follow the punctuation of the superius text. No notes were added or changed.

CPDL (cpdl.org) was the first choice for Renaissance repertoire, but its files could not be fetched from the build machine, so all data comes from the music21 corpus.

## Develop

```bash
npm install
npm run dev
# regenerate data (needs python + music21):
python -m venv .venv && .venv/bin/pip install music21
.venv/bin/python scripts/build_pieces.py public/pieces
node scripts/brand.mjs   # emblem, icons, OG card
```
