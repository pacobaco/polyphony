import re
from music21 import note
def parse_abc_lyrics(path):
    """Return list (per X: tune) of per-note syllables [(text, syllabic) or None]"""
    tunes=[]; cur=None; lines=open(path).read().splitlines()
    pending_notes=None
    for ln in lines:
        if ln.startswith('X:'):
            cur=[]; tunes.append(cur); continue
        if cur is None or not ln.strip() or ln.startswith('%'): continue
        if re.match(r'^[A-Za-z]:', ln) and not ln.startswith('w:'): continue
        if ln.startswith('w:'):
            syl=[]
            for tok in ln[2:].split():
                parts=re.findall(r'[^-]+-?|-', tok)
                for p in parts:
                    if p in ('_','*'): syl.append('_'); continue
                    if p=='-': continue
                    hy=p.endswith('-'); t=p.rstrip('-').replace('~',' ')
                    syl.append((t,hy))
            # assign to pending notes
            out=[]; prevhy=False; i=0
            for k in range(pending_notes):
                s=syl[i] if i<len(syl) else None; i+=1
                if s is None or s=='_': out.append(None); continue
                t,hy=s
                syllabic = ('middle' if hy else 'end') if prevhy else ('begin' if hy else 'single')
                out.append((t,syllabic)); prevhy=hy
            cur.extend(out); pending_notes=0
            continue
        # music line
        m=re.sub(r'"[^"]*"','',ln)
        m=re.sub(r'![^!]*!','',m)
        notes=re.findall(r'(-)?([\^_=]*)([A-Ga-gz])',m)
        # count non-rest notes, excluding ones after a tie
        cnt=0; prev_tie=False
        toks=re.findall(r'[\^_=]*[A-Ga-gz][,\']*[0-9/]*|-',m)
        for t in toks:
            if t=='-': prev_tie=True; continue
            if t[-1:] and re.sub(r'[\^_=]','',t)[0]=='z': prev_tie=False; continue
            if not prev_tie: cnt+=1
            else: cur.append(None) if False else None
            prev_tie=False
        if pending_notes: cur.extend([None]*pending_notes)
        pending_notes=cnt
    return tunes
