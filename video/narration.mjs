// Works out when each narration line plays and writes edit/src/narration.json for the editor.
//
// Inputs: narration.json (the script), edit/src/take.json (the recorded take), and one WAV per line in
// edit/public/narration/<id>.wav. The WAVs can come from any text-to-speech tool or from a person reading
// the lines; this script only measures them.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const { lines } = JSON.parse(fs.readFileSync('narration.json'));
const take = JSON.parse(fs.readFileSync('edit/src/take.json'));
const dur = (id) => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `edit/public/narration/${id}.wav`]).toString();
const r = (n) => +n.toFixed(3);

// Cards: lines play one after another. lead = silence before the first line, gap = between lines, tail = after the last.
const CARD = { story: { lead: 0.7, gap: 0.55, tail: 0.7 }, title: { lead: 0.5, gap: 0.4, tail: 0.9 }, outro: { lead: 0.6, gap: 0.4, tail: 5 } };
const cards = {};
for (const [name, c] of Object.entries(CARD)) {
  let at = c.lead;
  const placed = lines.filter((l) => l.card === name).map((l) => { const d = dur(l.id), row = { id: l.id, text: l.text, at: r(at), dur: r(d) }; at += d + c.gap; return row; });
  cards[name] = { seconds: r(at - c.gap + c.tail), lines: placed };
}

// Scenes: lines are anchored to the guide's sentences, in the scene's own (edited) time.
const scenes = {};
let problems = 0;
for (const s of take.scenes) {
  const start = s.pieces[0].start, end = s.pieces.at(-1).end;
  const rel = (t) => { let acc = 0; for (const p of s.pieces) { if (t >= p.end) acc += p.end - p.start; else { if (t > p.start) acc += t - p.start; break; } } return acc; };
  const says = take.says.filter((x) => x.start >= start && x.start < end);
  const cues = take.cues.filter((c) => c.t >= start && c.t < end).map((c) => rel(c.t));
  scenes[s.name] = lines.filter((l) => l.scene === s.name).map((l) => {
    const [kind, n] = l.anchor.split(':'), say = says[+n];
    if (!say) throw new Error(`${l.id}: the scene has no guide sentence ${n}`);
    const at = rel(kind === 'sayEnd' ? say.end : say.start) + l.offset, d = dur(l.id);
    // A line must be over before the next cue, so it never talks across the user.
    const nextCue = cues.find((c) => c > at);
    const over = d > l.max || (nextCue !== undefined && at + d > nextCue - 0.2);
    if (over) { problems++; console.warn(`!! ${l.id} runs ${d.toFixed(2)}s from ${at.toFixed(1)}s: slot ${l.max}s, next cue ${nextCue?.toFixed(1)}`); }
    return { id: l.id, text: l.text, at: r(at), dur: r(d) };
  });
}

fs.writeFileSync('edit/src/narration.json', JSON.stringify({ cards, scenes }, null, 1));
for (const [n, c] of Object.entries(cards)) console.log(`card  ${n.padEnd(20)} ${c.seconds}s  ${c.lines.map((l) => `${l.id}@${l.at}`).join(' ')}`);
for (const [n, ls] of Object.entries(scenes)) console.log(`scene ${n.padEnd(20)} ${ls.map((l) => `${l.id}@${l.at}+${l.dur}`).join(' ')}`);
console.log(problems ? `${problems} line(s) do not fit` : 'every line fits its slot and ends before the next spoken command');
