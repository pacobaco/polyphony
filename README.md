# Polyphony

**Learn your choir part, phrase by phrase.** A sister site of [Cantus](https://cantus.sagadoglabs.com), by [Saga Dog Labs](https://sagadoglabs.com).

Live: https://polyphony.sagadoglabs.com

## What it does

- Pick a piece and your voice part (Soprano, Alto, Tenor, Bass).
- Your part plays loud, the other voices soft. Solo, mute or rebalance any voice.
- Practise phrase by phrase: loop a phrase, slow the tempo (40–120%), and hear your starting pitch before each entry.
- **Sing-back:** turn on the mic and your pitch is detected in the browser (YIN, Web Audio API). A live trace shows your voice against the target notes, and each pass gets a score (percentage of the phrase sung within 50 cents; optional octave folding).
- The score for your part (or the full score) is engraved with OpenSheetMusicDisplay and follows playback. Lyrics show under the notes wherever the source has them.

Playback is synthesized with Tone.js. No API keys, no server-side audio, nothing is uploaded.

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
