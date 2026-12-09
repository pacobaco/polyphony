import json, os, re, sys, copy
from abclyr import parse_abc_lyrics
from music21 import converter, note as m21note, corpus, bar, metadata, note, expressions, tempo, stream
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
VOICES = ['soprano','alto','tenor','bass']
NAMES = ['Soprano','Alto','Tenor','Bass']

PIECES = [
 dict(id='mille-regrets', src='josquin/milleRegrets', title='Mille regrets', composer='Josquin des Prez', bpm=112, opus=True,
      orig=['Superius','Contratenor','Tenor','Bassus']),
 dict(id='ein-feste-burg', src='bach/bwv80.8', title='Ein feste Burg ist unser Gott', composer='J. S. Bach', bpm=76),
 dict(id='o-haupt', src='bach/bwv244.62', title='O Haupt voll Blut und Wunden', composer='J. S. Bach', bpm=66),
 dict(id='wachet-auf', src='bach/bwv140.7', title='Wachet auf, ruft uns die Stimme', composer='J. S. Bach', bpm=80),
]

def repeat_end(s):
    p = s.parts[0]
    for m in p.getElementsByClass('Measure'):
        if isinstance(m.rightBarline, bar.Repeat) and m.rightBarline.direction == 'end':
            return m.offset + m.duration.quarterLength
    return None

for P in PIECES:
    if P.get('opus'):
        path = str(corpus.getWork(P['src']))
        src = open(path).read()
        fixed = re.sub(r'"[^"]*"', '', src)
        fixed = re.sub(r'H(?=[\^_=]*[A-Ga-g])', '', fixed)
        o = converter.parse(fixed, format='abc')
        lyr = parse_abc_lyrics(path)
        for sc, ly in zip(o.scores, lyr):
            ns = list(sc.parts[0].recurse().getElementsByClass('Note'))
            assert len(ns) == len(ly), (len(ns), len(ly))
            for n, l in zip(ns, ly):
                if l: n.addLyric(l[0]); n.lyrics[-1].syllabic = l[1]
            for cs in list(sc.recurse().getElementsByClass('ChordSymbol')): cs.activeSite.remove(cs)
        last = [list(sc.parts[0].recurse().getElementsByClass('Note'))[-1] for sc in o.scores]
        for n in last: n.expressions.append(expressions.Fermata())
        s = o.mergeScores()
        s = s.makeNotation()
    else:
        s = corpus.parse(P['src'])
    L = None if P.get('opus') else repeat_end(s)
    if L:
        s = s.expandRepeats()
        # drop the clef/key/time restatements that expandRepeats leaves at the seam
        from music21 import clef as m21clef, key as m21key, meter as m21meter
        for p in s.parts:
            last = {}
            for m in p.getElementsByClass('Measure'):
                for cls in (m21clef.Clef, m21key.KeySignature, m21meter.TimeSignature):
                    for el in list(m.getElementsByClass(cls)):
                        k = cls.__name__
                        sig = el.ratioString if k == 'TimeSignature' else (el.sharps if k == 'KeySignature' else el.name)
                        if last.get(k) == sig and m.offset > 0:
                            m.remove(el)
                        last[k] = sig
    # lyrics: one verse, pass-aware
    for p in s.parts:
        for n in p.recurse().notes:
            off = n.getOffsetInHierarchy(s)
            want = 1
            if L and L <= off < 2 * L:
                want = 2
            keep = [l for l in n.lyrics if (l.number or 1) == want]
            if not keep and not (L and off < 2 * L) and n.lyrics:
                keep = [sorted(n.lyrics, key=lambda l: l.number or 1)[0]]
            n.lyrics = []
            for l in keep:
                l2 = copy.deepcopy(l); l2.number = 1
                n.lyrics.append(l2)
    s.metadata = metadata.Metadata()
    s.metadata.title = P['title']
    s.metadata.composer = P['composer']
    for i, p in enumerate(s.parts):
        p.partName = NAMES[i] if not P.get('orig') else f"{NAMES[i]} ({P['orig'][i]})"
        p.partAbbreviation = NAMES[i][0]
        p.id = VOICES[i]
    # remove existing tempo marks
    for t in list(s.recurse().getElementsByClass(tempo.MetronomeMark)):
        t.activeSite.remove(t)
    s.write('musicxml', fp=os.path.join(OUT, P['id'] + '.musicxml'))

    parts = []
    for i, p in enumerate(s.parts):
        flat = p.stripTies().flatten()
        notes = []
        for n in flat.notes:
            if not n.isNote: continue
            lyr = n.lyrics[0] if n.lyrics else None
            text = None
            if lyr is not None and lyr.text:
                text = lyr.text + ('-' if lyr.syllabic in ('begin','middle') else '')
            notes.append(dict(t=float(n.offset), d=float(n.duration.quarterLength), m=n.pitch.midi,
                              l=text, f=any(isinstance(e, expressions.Fermata) for e in n.expressions)))
        parts.append(dict(id=VOICES[i], name=NAMES[i], notes=notes))
    total = float(s.highestTime)
    # phrases: soprano fermatas or punctuation
    sop = parts[0]['notes']
    ends = []
    for n in sop:
        punct = n['l'] and re.search(r'[,;:.!?]$', n['l'].rstrip('-'))
        if n['f'] or (P.get('opus') and punct):
            ends.append(n['t'] + n['d'])
    ends = sorted(set(e for e in ends if e < total - 0.01)) + [total]
    # merge tiny phrases (<6 quarters) for opus
    ts = s.recurse().getElementsByClass('TimeSignature')[0]
    phrases = []; start = 0.0
    for e in ends:
        if e - start < 6 and e != total: continue
        phrases.append(dict(start=start, end=e)); start = e
    barq = 4.0 if ts.ratioString in ('4/4','2/2') else ts.barDuration.quarterLength
    split = []
    for ph in phrases:
        a, b = ph['start'], ph['end']
        while b - a > 40:
            mid = a + (b - a) / 2
            cut = round(mid / barq) * barq
            starts = []
            prev = None
            for n in sop:
                if n['l']:
                    if a + 8 < n['t'] < b - 8 and not (prev and prev.endswith('-')):
                        starts.append(n['t'])
                    prev = n['l']
            if starts:
                cut = min(starts, key=lambda t: (abs(t - mid) + (0 if abs(t / barq - round(t / barq)) < 1e-6 else 3)))
            split.append(dict(start=a, end=cut)); a = cut
        split.append(dict(start=a, end=b))
    phrases = split
    if len(phrases) > 1 and phrases[-1]['end'] - phrases[-1]['start'] < 4:
        last = phrases.pop(); phrases[-1]['end'] = last['end']
    for ph in phrases:
        words = [n['l'] for n in sop if ph['start'] <= n['t'] < ph['end'] and n['l']]
        txt = ''
        for w in words: txt += w[:-1] if w.endswith('-') else w + ' '
        ph['text'] = txt.strip()
    data = dict(id=P['id'], bpm=P['bpm'], total=total, timeSig=ts.ratioString, parts=parts, phrases=phrases)
    json.dump(data, open(os.path.join(OUT, P['id'] + '.json'), 'w'), separators=(',', ':'))
    print(P['id'], total, len(phrases), [ (min(x['m'] for x in pp['notes']), max(x['m'] for x in pp['notes'])) for pp in parts])
    for ph in phrases: print('   ', ph['start'], ph['end'], ph['text'][:70])
