// Turns a recorded take (work/take) into the editor's inputs: edit/public/take.mp4 and edit/src/take.json.
//
// - Finds the magenta sync flash in the screen recording to line the event log up with the video.
// - The guide's voice: a browser's speech output cannot be captured, so it is re-rendered from the log of
//   what the app said, with the same system voice the app used, each sentence fitted to its logged start and end.
// - Live takes: the microphone recording carries the user's voice. It is silenced while the guide is speaking,
//   so the guide is heard once (the clean render) and not a second time as an echo from the speakers.
// - Long waits between a cue and the user's first word are cut out. Nothing is sped up.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const TAKE = path.resolve('work/take'), PUB = path.resolve('edit/public'), TMP = path.resolve('work/build');
fs.mkdirSync(PUB, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { maxBuffer: 1 << 28, ...opts });
const ff = (...args) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const dur = (f) => +run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString();

const { live, events } = JSON.parse(fs.readFileSync(path.join(TAKE, 'events.json')));
const screen = path.join(TAKE, 'screen.webm');
const FPS_IN = 25;
const total = dur(screen);

// 1. Sync: the first magenta frame in the video is the moment the 'flash' event was logged.
const raw = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', screen, '-t', '12', '-vf', 'crop=8:8:100:800,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
let flashFrame = -1;
for (let i = 0; i < raw.length / 3; i++) if (raw[3 * i] > 200 && raw[3 * i + 1] < 80 && raw[3 * i + 2] > 200) { flashFrame = i; break; }
if (flashFrame < 0) throw new Error('sync flash not found in the recording');
const offset = events.find((e) => e.type === 'flash').t / 1000 - flashFrame / FPS_IN; // video time = event time - offset
const vt = (t) => +(t / 1000 - offset).toFixed(3);
console.log(`sync: flash at frame ${flashFrame} (${(flashFrame / FPS_IN).toFixed(2)}s), log is ${offset.toFixed(3)}s ahead of the video`);

// 2. The log, in video time.
const says = [];
for (const e of events) {
  if (e.type === 'say-start') says.push({ start: vt(e.t), end: null, text: e.text, voice: e.voice });
  if (e.type === 'say-end' && says.length && says.at(-1).end === null) says.at(-1).end = vt(e.t);
}
const spoken = says.filter((s) => s.end !== null);
const cues = events.filter((e) => e.type === 'cue').map((e) => ({ t: vt(e.t), hi: e.hi, en: e.en }));
const heard = events.filter((e) => e.type === 'heard').map((e) => ({ t: vt(e.t), text: e.text.replace(/[“”]/g, '') }));
const marks = events.filter((e) => e.type === 'scene').map((e) => ({ name: e.name, t: vt(e.t) }));
const error = events.find((e) => e.type === 'error');
if (error) console.warn('!! the take logged an error:', error.message);

// 3. Scenes, with long silent waits removed (cue shown, nobody has spoken yet).
const waits = !live ? [] : cues.flatMap((c) => {
  const first = heard.find((h) => h.t > c.t);
  return first && first.t - c.t > 5 ? [{ from: +(c.t + 1.2).toFixed(3), to: +(first.t - 2).toFixed(3) }] : [];
});
const scenes = marks.slice(0, -1).map((m, i) => {
  const start = Math.max(0, +(m.t - 0.2).toFixed(3)), end = +(marks[i + 1].t - 0.1).toFixed(3);
  const pieces = [];
  let at = start;
  for (const w of waits.filter((w) => w.from > start && w.to < end)) { pieces.push({ start: at, end: w.from }); at = w.to; }
  pieces.push({ start: at, end });
  return { name: m.name, pieces };
});

// 4. The guide's voice, re-rendered from the log.
const inputs = [], filters = [];
spoken.forEach((s, i) => {
  const aiff = path.join(TMP, `say${i}.aiff`);
  run('say', ['-v', s.voice || 'Lekha', '-o', aiff, s.text]);
  const tempo = Math.min(1.3, Math.max(0.75, dur(aiff) / (s.end - s.start)));
  inputs.push('-i', aiff);
  filters.push(`[${i}:a]atempo=${tempo.toFixed(3)},adelay=${Math.round(s.start * 1000)}:all=1[a${i}]`);
});
const guide = path.join(TMP, 'guide.wav');
ff(...inputs, '-filter_complex', `${filters.join(';')};${spoken.map((_, i) => `[a${i}]`).join('')}amix=inputs=${spoken.length}:normalize=0,loudnorm=I=-17:TP=-1.5:LRA=11,apad=whole_dur=${total}[out]`,
  '-map', '[out]', '-t', String(total), '-ar', '48000', '-ac', '2', guide);

// 5. Live: the user's voice from the microphone, silent while the guide speaks.
const audio = path.join(TMP, 'audio.wav');
let micInfo = null;
if (live) {
  const micStart = vt(events.find((e) => e.type === 'mic-start').t);
  const levels = events.filter((e) => e.type === 'mic-level').map((e) => e.peak);
  micInfo = { device: events.find((e) => e.type === 'mic-start').device, startedAt: micStart, peakMax: Math.max(...levels), silentReadings: levels.filter((p) => p < 0.0008).length, readings: levels.length };
  console.log('microphone:', JSON.stringify(micInfo));
  const gate = spoken.map((s) => `between(t,${(s.start - 0.05).toFixed(2)},${(s.end + 0.2).toFixed(2)})`).join('+');
  const mic = path.join(TMP, 'mic.wav');
  ff('-i', path.join(TAKE, 'mic.webm'), '-af', `adelay=${Math.round(micStart * 1000)}:all=1,apad=whole_dur=${total},highpass=f=80,afftdn=nf=-28,volume=0:enable='${gate}',loudnorm=I=-17:TP=-1.5:LRA=11`,
    '-t', String(total), '-ar', '48000', '-ac', '2', mic);
  ff('-i', guide, '-i', mic, '-filter_complex', '[0:a][1:a]amix=inputs=2:normalize=0,alimiter=limit=0.95[out]', '-map', '[out]', '-ar', '48000', '-ac', '2', audio);
} else fs.copyFileSync(guide, audio);

// 6. One clean, seekable file for the editor.
ff('-i', screen, '-i', audio, '-map', '0:v', '-map', '1:a', '-r', '30', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-g', '30', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', path.join(PUB, 'take.mp4'));

const take = { live, mic: micInfo, duration: +dur(path.join(PUB, 'take.mp4')).toFixed(3), scenes, waitsRemoved: waits, cues, heard, says: spoken, error: error?.message || null };
fs.writeFileSync(path.resolve('edit/src/take.json'), JSON.stringify(take, null, 1));
const len = (s) => s.pieces.reduce((n, p) => n + p.end - p.start, 0);
console.log('scenes:', scenes.map((s) => `${s.name} ${len(s).toFixed(1)}s in ${s.pieces.length} piece(s)`).join(' | '), `| waits removed: ${waits.map((w) => (w.to - w.from).toFixed(1) + 's').join(', ') || 'none'}`);
console.log('wrote edit/public/take.mp4 and edit/src/take.json');
