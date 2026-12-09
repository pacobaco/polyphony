# Renders the choir samples in public/samples/choir from FluidR3_GM.sf2 (needs fluidsynth + ffmpeg;
# apt install fluidsynth fluid-soundfont-gm). Output goes to ./out/<vowel>/; copy into public/samples/choir/.
import struct, subprocess, os
def vlq(n):
    out = [n & 0x7f]; n >>= 7
    while n: out.insert(0, (n & 0x7f) | 0x80); n >>= 7
    return bytes(out)
def midi(prog, note, secs, vel=90):
    tpq = 480  # 120 bpm -> 960 ticks/s
    ev = b""
    ev += vlq(0) + bytes([0xC0, prog])
    ev += vlq(0) + bytes([0xB0, 91, 0]) + vlq(0) + bytes([0xB0, 93, 0])  # no reverb/chorus send
    ev += vlq(0) + bytes([0x90, note, vel])
    ev += vlq(int(secs * 960)) + bytes([0x80, note, 0])
    ev += vlq(960 * 2) + bytes([0xFF, 0x2F, 0])
    trk = b"MTrk" + struct.pack(">I", len(ev)) + ev
    return b"MThd" + struct.pack(">IHHH", 6, 0, 1, tpq) + trk
NAMES = ["C","Cs","D","Ds","E","F","Fs","G","Gs","A","As","B"]
os.makedirs("wav", exist_ok=True); os.makedirs("out", exist_ok=True)
for vowel, prog in [("aah", 52), ("ooh", 53)]:
    os.makedirs(f"out/{vowel}", exist_ok=True)
    for note in range(36, 85, 3):
        nm = f"{NAMES[note % 12]}{note // 12 - 1}"
        open("n.mid", "wb").write(midi(prog, note, 6.5))
        subprocess.run(["fluidsynth", "-ni", "-q", "-R", "0", "-C", "0", "-g", "1.0", "-r", "48000", "-F", f"wav/{vowel}-{nm}.wav", "/usr/share/sounds/sf2/FluidR3_GM.sf2", "n.mid"], check=True, capture_output=True)
        # mono, trim, gentle fade, normalize to a common level, 64 kbps mp3
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"wav/{vowel}-{nm}.wav", "-af",
            "pan=mono|c0=0.5*c0+0.5*c1,atrim=0:7.6,afade=t=out:st=6.9:d=0.7,loudnorm=I=-20:TP=-2:LRA=7",
            "-ar", "44100", "-b:a", "64k", f"out/{vowel}/{nm}.mp3"], check=True)
        print(vowel, nm, os.path.getsize(f"out/{vowel}/{nm}.mp3"))
