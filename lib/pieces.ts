export type VoiceId = "soprano" | "alto" | "tenor" | "bass";

export const VOICES: { id: VoiceId; name: string; short: string; range: string }[] = [
  { id: "soprano", name: "Soprano", short: "S", range: "C4–A5" },
  { id: "alto", name: "Alto", short: "A", range: "G3–E5" },
  { id: "tenor", name: "Tenor", short: "T", range: "C3–A4" },
  { id: "bass", name: "Bass", short: "B", range: "E2–E4" },
];

export type PieceMeta = {
  id: string;
  title: string;
  composer: string;
  dates: string;
  era: string;
  language: string;
  minutes: string;
  blurb: string;
  lyricsNote: string;
  source: string;
  sourceUrl: string;
  edition: string;
  license: string;
  licenseUrl?: string;
};

const MUSIC21 = "https://github.com/cuthbertLab/music21/tree/master/music21/corpus";

export const PIECES: PieceMeta[] = [
  {
    id: "ein-feste-burg",
    title: "Ein feste Burg ist unser Gott",
    composer: "J. S. Bach",
    dates: "BWV 80.8 · c. 1730",
    era: "Baroque chorale",
    language: "German",
    minutes: "~1 min",
    blurb: "Luther's great hymn in Bach's four-part setting. Clear phrases, each ending on a fermata.",
    lyricsNote: "Words (verse 1) appear under the soprano line, as in the source edition.",
    source: "music21 corpus · bach/bwv80.8.mxl",
    sourceUrl: `${MUSIC21}/bach`,
    edition: "Bach chorale edition by Margaret Greentree (jsbchorales.net), distributed with music21",
    license: "Music public domain; encoding redistributed in the music21 corpus with the encoder's permission",
    licenseUrl: "https://github.com/cuthbertLab/music21/blob/master/music21/corpus/license.txt",
  },
  {
    id: "o-haupt",
    title: "O Haupt voll Blut und Wunden",
    composer: "J. S. Bach",
    dates: "BWV 244.62 · St Matthew Passion, 1727",
    era: "Baroque chorale",
    language: "German",
    minutes: "~1 min",
    blurb: "The Passion Chorale. Slow, expressive and perfect for working on tuning and breath.",
    lyricsNote: "Words (verse 1 as given in the source) appear under the soprano line.",
    source: "music21 corpus · bach/bwv244.62.mxl",
    sourceUrl: `${MUSIC21}/bach`,
    edition: "Bach chorale edition by Margaret Greentree (jsbchorales.net), distributed with music21",
    license: "Music public domain; encoding redistributed in the music21 corpus with the encoder's permission",
    licenseUrl: "https://github.com/cuthbertLab/music21/blob/master/music21/corpus/license.txt",
  },
  {
    id: "wachet-auf",
    title: "Wachet auf, ruft uns die Stimme",
    composer: "J. S. Bach",
    dates: "BWV 140.7 · 1731",
    era: "Baroque chorale",
    language: "German",
    minutes: "~1.5 min",
    blurb: "Nicolai's 'King of Chorales' in Bach's closing harmonization. Longer lines and a wide soprano range.",
    lyricsNote: "Words (as given in the source) appear under the soprano line.",
    source: "music21 corpus · bach/bwv140.7.mxl",
    sourceUrl: `${MUSIC21}/bach`,
    edition: "Bach chorale edition by Margaret Greentree (jsbchorales.net), distributed with music21",
    license: "Music public domain; encoding redistributed in the music21 corpus with the encoder's permission",
    licenseUrl: "https://github.com/cuthbertLab/music21/blob/master/music21/corpus/license.txt",
  },
  {
    id: "mille-regrets",
    title: "Mille regrets",
    composer: "Josquin des Prez",
    dates: "c. 1520 · from a 1549 manuscript",
    era: "Renaissance chanson",
    language: "Middle French",
    minutes: "~3 min",
    blurb: "Josquin's famous lament in four independent voices. Real polyphony: every part has the words.",
    lyricsNote: "Every voice carries its own text underlay from the source.",
    source: "music21 corpus · josquin/milleRegrets.abc",
    sourceUrl: `${MUSIC21}/josquin`,
    edition: "ABC transcription © 1999 Laura E. Conrad (voices: Superius, Contratenor, Tenor, Bassus)",
    license: "GNU General Public License v2 or later (as stated in the source file)",
    licenseUrl: "https://www.gnu.org/licenses/old-licenses/gpl-2.0.html",
  },
];

export function getPiece(id: string) {
  return PIECES.find((p) => p.id === id);
}

export type NoteEvent = { t: number; d: number; m: number; l: string | null; f: boolean };
export type PartData = { id: VoiceId; name: string; notes: NoteEvent[] };
export type Phrase = { start: number; end: number; text: string };
export type PieceData = {
  id: string;
  bpm: number;
  total: number;
  timeSig: string;
  parts: PartData[];
  phrases: Phrase[];
};
