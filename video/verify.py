"""Check the finished video's audio against what should be in it.

    work/venv/bin/python verify.py out/bolo-guide-story.mp4 edit/src/take.json edit/src/narration.json

Three kinds of line are checked, each by transcribing only its own stretch of the final audio with Whisper:
  narrator  every narration line, in English, where the edit places it
  user      every spoken command, in Hindi, between its cue and the guide's answer
  guide     every sentence the app spoke, in Hindi. Sentences the narrator talks over are lowered on purpose,
            so those are reported separately and not expected to transcribe cleanly.

Whisper's small model loses its place on long Hindi audio (a different stretch each run) but is steady on one
sentence, which is why each line gets its own clip. Scores are overlap with the expected text: 1.00 = all found.
"""
import difflib, json, re, subprocess, sys, unicodedata
import numpy as np
from faster_whisper import WhisperModel

video, take, narr = sys.argv[1], json.load(open(sys.argv[2])), json.load(open(sys.argv[3]))
FPS, FADE = 30, 15
fr = lambda sec: round(sec * FPS)

# Mirror the edit's timeline: story, title, the scenes, outro, each overlapping the previous by one cross-fade.
frames = [("story", fr(narr["cards"]["story"]["seconds"])), ("title", fr(narr["cards"]["title"]["seconds"]))]
frames += [(s["name"], sum(fr(p["end"] - p["start"]) for p in s["pieces"])) for s in take["scenes"]]
frames += [("outro", fr(narr["cards"]["outro"]["seconds"]))]
start, at = {}, 0
for i, (name, n) in enumerate(frames):
    start[name] = (at - FADE * i) / FPS
    at += n

def rel(scene, t):
    """Take time -> seconds since the scene began in the edit (long waits may have been cut out)."""
    acc = 0.0
    for p in scene["pieces"]:
        if t >= p["end"]:
            acc += p["end"] - p["start"]
        else:
            acc += max(0.0, t - p["start"])
            break
    return acc

pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True, check=True).stdout
audio = np.frombuffer(pcm, dtype=np.float32)
print(f"audio: {len(audio) / 16000:.1f}s, peak {np.abs(audio).max():.2f}")
model = WhisperModel("small", device="cpu", compute_type="int8")

def heard(a, b, lang):
    clip = audio[max(0, int((a - 0.2) * 16000)):int((b + 0.2) * 16000)]
    if len(clip) < 4000 or np.abs(clip).max() < 0.01:
        return ""
    prompt = "यह बातचीत हिंदी में है। सेटिंग्स, डिस्प्ले, ब्राइटनेस, वाई-फाई।" if lang == "hi" else "Bolo Guide, Wi-Fi, Android, Settings."
    parts, _ = model.transcribe(clip, language=lang, condition_on_previous_text=False, initial_prompt=prompt)
    return " ".join(p.text.strip() for p in parts)

def score(want, got, lang):
    if lang == "en":  # by words
        w, g = [re.sub(r"[^a-z0-9]", "", x) for x in want.lower().split()], [re.sub(r"[^a-z0-9]", "", x) for x in got.lower().split()]
    else:  # by characters, ignoring nukta dots and punctuation
        clean = lambda s: [c for c in unicodedata.normalize("NFD", s).replace("़", "") if c.isalnum()]
        w, g = clean(want), clean(got)
    if not w or not g:
        return 0.0
    return sum(m.size for m in difflib.SequenceMatcher(None, w, g).get_matching_blocks()) / len(w)

rows = []  # (final start, final end, kind, language, expected text)
for card in ("story", "title", "outro"):
    for l in narr["cards"][card]["lines"]:
        rows.append((start[card] + l["at"], start[card] + l["at"] + l["dur"], "narrator", "en", l["text"]))
for s in take["scenes"]:
    s0, s1, base = s["pieces"][0]["start"], s["pieces"][-1]["end"], start[s["name"]]
    lines = narr["scenes"].get(s["name"], [])
    for l in lines:
        rows.append((base + l["at"], base + l["at"] + l["dur"], "narrator", "en", l["text"]))
    says = [x for x in take["says"] if s0 <= x["start"] < s1]
    for x in says:
        a, b = rel(s, x["start"]), rel(s, x["end"])
        covered = any(l["at"] < b and l["at"] + l["dur"] > a for l in lines)
        rows.append((base + a - 0.3, base + b + 0.6, "guide (lowered)" if covered else "guide", "hi", x["text"]))
    for c in take["cues"]:
        if s0 <= c["t"] < s1:
            nxt = min([x["start"] for x in says if x["start"] > c["t"]] or [c["t"] + 8])
            rows.append((base + rel(s, c["t"]) - 0.3, base + rel(s, nxt) + 0.2, "user", "hi", c["hi"]))

tally = {}
print("\n   score   window          who              expected  ->  heard")
for a, b, kind, lang, text in sorted(rows):
    got = heard(a, b, lang)
    sc = score(text, got, lang)
    ok = sc >= (0.7 if lang == "en" else 0.55)
    t = tally.setdefault(kind, [0, 0]); t[0] += ok; t[1] += 1
    flag = "ok " if ok else ("-- " if kind == "guide (lowered)" else "LOW")
    print(f"{flag} {sc:4.2f}  {a:6.1f}-{b:6.1f}s  {kind:15}  {text[:40]:40} -> {got[:58]}")
print()
for kind, (ok, n) in tally.items():
    note = "  (lowered under the narrator on purpose; not expected to pass)" if kind == "guide (lowered)" else ""
    print(f"{kind:16} {ok}/{n} found{note}")
