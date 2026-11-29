// The Bolo Guide demo, told as a story: a narrated opening, the three recorded scenes with a narrator
// over them, and a narrated close.
//
// - The footage and its timings come from one recorded take (../build.mjs writes take.json and public/take.mp4).
// - The narrator's lines and timings come from ../narration.mjs (narration.json, public/narration/*.wav).
// - Nothing in the footage is sped up or reordered. The only cuts inside a scene remove long waits before a spoken command.
// - While the narrator speaks, the footage's own sound (the guide's Hindi voice) is lowered, never removed.
//   The narrator never speaks over the user's spoken commands.
import React from "react";
import { AbsoluteFill, Easing, Series, interpolate, staticFile, useCurrentFrame } from "remotion";
import { Audio, Video } from "@remotion/media";
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import take from "./take.json";
import narration from "./narration.json";

export const FPS = 30;
const FADE = 15;
const f = (seconds: number) => Math.round(seconds * FPS);
type Line = { id: string; text: string; at: number; dur: number };
type Scene = (typeof take.scenes)[number];
const sceneFrames = (s: Scene) => s.pieces.reduce((n, p) => n + f(p.end - p.start), 0);
const CARDS = { story: f(narration.cards.story.seconds), title: f(narration.cards.title.seconds), outro: f(narration.cards.outro.seconds) };
export const totalFrames = CARDS.story + CARDS.title + CARDS.outro + take.scenes.reduce((n, s) => n + sceneFrames(s), 0) - FADE * (take.scenes.length + 2);

const INK = "#1d2433", SAFFRON = "#f57c00", PAPER = "#fff7ec", MUTED = "#5d6679";
const FONT = '-apple-system, "Helvetica Neue", "Kohinoor Devanagari", "Noto Sans Devanagari", sans-serif';
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = { ...clamp, easing: Easing.bezier(0.16, 1, 0.3, 1) } as const;

// Fades and lifts its children in, starting at frame `at` of the current scene.
const Rise: React.FC<{ at: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ at, children, style }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ ...style, opacity: interpolate(frame, [at, at + 14], [0, 1], ease), translate: `0px ${interpolate(frame, [at, at + 14], [28, 0], ease)}px` }}>
      {children}
    </div>
  );
};

// ---------- narration: the audio, and captions that light up word by word ----------

// Splits a line into short pages (at punctuation, or after 7 words) and gives every word a start time.
// ponytail: word times are spread across the clip by character count, not measured. Close enough to follow;
// use forced alignment if the highlight ever needs to be frame-exact.
const pagesOf = (line: Line) => {
  const words = line.text.split(" ");
  const total = line.text.length;
  let chars = 0;
  const timed = words.map((w) => { const at = line.at + (line.dur * chars) / total; chars += w.length + 1; return { w, at }; });
  const pages: { w: string; at: number }[][] = [[]];
  for (const t of timed) {
    pages.at(-1)!.push(t);
    const n = pages.at(-1)!.length;
    if ((/[.?!,:]$/.test(t.w) && n >= 3) || n >= 7) pages.push([]);
  }
  return pages.filter((p) => p.length);
};

const Captions: React.FC<{ lines: Line[]; variant: "bar" | "hero" }> = ({ lines, variant }) => {
  const t = useCurrentFrame() / FPS;
  const line = lines.find((l) => t >= l.at - 0.05 && t <= l.at + l.dur + 0.35);
  if (!line) return null;
  const pages = pagesOf(line);
  let page = pages[0];
  for (const p of pages) if (t >= p[0].at) page = p;
  const pop = interpolate(t, [page[0].at, page[0].at + 0.18], [0, 1], ease);
  const words = page.map(({ w, at }, i) => {
    const next = page[i + 1]?.at ?? Infinity;
    const state = t >= next ? "said" : t >= at ? "now" : "next";
    return (
      <span key={i} style={{ color: state === "now" ? SAFFRON : "#fff", opacity: state === "next" ? 0.45 : 1 }}>
        {w}{" "}
      </span>
    );
  });
  if (variant === "hero")
    return (
      <div style={{ position: "absolute", left: 150, top: 0, bottom: 0, width: 1000, display: "flex", alignItems: "center", fontFamily: FONT }}>
        <div style={{ fontSize: 98, fontWeight: 800, lineHeight: 1.14, opacity: pop, translate: `0px ${(1 - pop) * 26}px` }}>{words}</div>
      </div>
    );
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 30, display: "flex", justifyContent: "center", fontFamily: FONT }}>
      <div style={{ background: "#2b3550", border: "2px solid rgba(255,255,255,.14)", borderRadius: 26, padding: "16px 36px", fontSize: 48, fontWeight: 700, lineHeight: 1.2, maxWidth: 1500, textAlign: "center", boxShadow: "0 12px 30px rgba(29,36,51,.22)", opacity: pop, scale: String(0.96 + 0.04 * pop) }}>
        {words}
      </div>
    </div>
  );
};

const Narration: React.FC<{ lines: Line[]; variant: "bar" | "hero" }> = ({ lines, variant }) => (
  <>
    {lines.map((l) => (
      <Audio key={l.id} name={`narration ${l.id}`} src={staticFile(`narration/${l.id}.wav`)} from={f(l.at)} />
    ))}
    <Captions lines={lines} variant={variant} />
  </>
);

// ---------- the opening story ----------

const MENU = ["Network & internet", "Connected devices", "Apps", "Notifications", "Sound & vibration", "Modes", "Display & touch", "Wallpaper & style", "Storage", "Battery", "Security & privacy", "Location", "Accessibility", "Passwords & accounts", "Digital Wellbeing", "System", "About phone"];

// A drawn phone that acts out the story: a glaring screen, then a wall of English menus, then a microphone.
const StoryPhone: React.FC<{ lines: Line[] }> = ({ lines }) => {
  const t = useCurrentFrame() / FPS;
  const [, menus, mic] = lines.map((l) => l.at);
  const show = (from: number, to: number) => interpolate(t, [from - 0.25, from + 0.25, to - 0.25, to + 0.25], [0, 1, 1, 0], clamp);
  const glow = show(0, menus), list = show(menus, mic), ask = interpolate(t, [mic - 0.25, mic + 0.25], [0, 1], clamp);
  const pulse = 1 + 0.08 * Math.sin((t - mic) * 7);
  return (
    <div style={{ position: "absolute", right: 210, top: 150, width: 390, height: 780, borderRadius: 60, background: "#0c0f17", border: "12px solid #2a3348", overflow: "hidden", boxShadow: `0 0 ${150 * glow}px ${40 * glow}px rgba(255,255,255,${0.5 * glow})`, fontFamily: FONT }}>
      <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: glow, display: "grid", placeItems: "center" }}>
        <div style={{ textAlign: "center", color: INK }}>
          <div style={{ fontSize: 84, fontWeight: 300 }}>9:07</div>
          <div style={{ fontSize: 26, color: MUTED }}>Sunday night</div>
        </div>
      </div>
      <div style={{ position: "absolute", inset: 0, background: "#f2f4f8", opacity: list, padding: "26px 24px" }}>
        <div style={{ fontSize: 30, color: INK, marginBottom: 14 }}>Settings</div>
        <div style={{ position: "absolute", left: 24, right: 24, top: 82, bottom: 0, overflow: "hidden" }}>
          <div style={{ translate: `0px ${-(t - menus) * 62}px` }}>
            {MENU.map((m) => (
              <div key={m} style={{ background: "#fff", borderRadius: 14, padding: "13px 16px", marginBottom: 9, fontSize: 19, color: MUTED }}>{m}</div>
            ))}
          </div>
        </div>
      </div>
      <div style={{ position: "absolute", inset: 0, opacity: ask, display: "grid", placeItems: "center" }}>
        <div style={{ width: 170, height: 170, borderRadius: 85, background: SAFFRON, display: "grid", placeItems: "center", fontSize: 84, scale: String(pulse), boxShadow: "0 0 0 26px rgba(245,124,0,.18)" }}>🎤</div>
      </div>
    </div>
  );
};

const Dark: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ background: INK, color: "#fff", fontFamily: FONT }}>
    <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 22, background: SAFFRON }} />
    {children}
  </AbsoluteFill>
);

const Story: React.FC = () => (
  <Dark>
    <StoryPhone lines={narration.cards.story.lines} />
    <Narration lines={narration.cards.story.lines} variant="hero" />
  </Dark>
);

const Title: React.FC = () => (
  <Dark>
    <AbsoluteFill style={{ padding: "0 150px", justifyContent: "center" }}>
      <Rise at={3} style={{ fontSize: 148, fontWeight: 800, lineHeight: 1.05, whiteSpace: "nowrap" }}>
        बोलो गाइड <span style={{ color: SAFFRON }}>Bolo Guide</span>
      </Rise>
      <Rise at={14} style={{ fontSize: 64, fontWeight: 600, marginTop: 34, color: "#f3e7d6" }}>
        Say it. See where to tap. Hear what to do.
      </Rise>
    </AbsoluteFill>
    <Narration lines={narration.cards.title.lines} variant="bar" />
  </Dark>
);

const Outro: React.FC = () => {
  const n = narration.cards.outro.lines[0];
  const at = (part: number) => f(n.at + n.dur * part);
  return (
    <Dark>
      <AbsoluteFill style={{ padding: "0 150px 120px", justifyContent: "center" }}>
        <Rise at={at(0)} style={{ fontSize: 110, fontWeight: 800, marginBottom: 30 }}>
          बोलो गाइड <span style={{ color: SAFFRON }}>Bolo Guide</span>
        </Rise>
        <Rise at={at(0.12)} style={{ fontSize: 58, fontWeight: 700, lineHeight: 1.35 }}>
          One command: <span style={{ color: SAFFRON }}>docker compose up</span>
        </Rise>
        <Rise at={at(0.3)} style={{ fontSize: 58, fontWeight: 700, lineHeight: 1.35 }}>No API keys. Real speech in, spoken Hindi out.</Rise>
        <Rise at={at(0.48)} style={{ fontSize: 58, fontWeight: 700, lineHeight: 1.35, color: "#f3e7d6" }}>
          Next: an Android app that draws the ring on the phone itself.
        </Rise>
        <Rise at={f(n.at + n.dur + 0.5)} style={{ fontSize: 27, marginTop: 44, color: "#aeb6c6", lineHeight: 1.4 }}>
          {take.live
            ? `Recorded in one take in Chrome. The commands are the developer’s voice, recognised live. A script moved the cursor, tapping only where the guide’s ring pointed. The guide’s voice is re-rendered from the app’s speech log with the same system voice, because a browser’s speech cannot be captured directly, and is lowered while the narrator speaks. The narrator is a synthetic voice. ${take.waitsRemoved.length ? "Long waits before a command are cut; nothing is sped up." : "Each scene is one continuous cut; nothing is sped up."}`
            : "DRY RUN, not for submission: commands were sent with on-screen chips, and the guide’s voice is re-rendered from the app’s speech log."}
        </Rise>
      </AbsoluteFill>
      <Narration lines={[n]} variant="bar" />
    </Dark>
  );
};

// ---------- the recorded scenes ----------

const LABELS: Record<string, { n: string; title: string; sub: string }> = {
  "real-font": { n: "1", title: "A real Android phone", sub: "the guide finds and rings the actual button" },
  "real-wifi": { n: "2", title: "Hands-free", sub: "say “Aap kar do” and it finishes the task itself" },
  "practice-brightness": { n: "3", title: "It forgives mistakes", sub: "a wrong tap, “tell me again”, a slider" },
};

// One compact line in the empty strip above the app, so it never covers the footage.
const SceneLabel: React.FC<{ name: string }> = ({ name }) => {
  const l = LABELS[name];
  if (!l) return null;
  return (
    <Rise at={8} style={{ position: "absolute", left: 84, top: 22, display: "flex", alignItems: "center", gap: 18, fontFamily: FONT, background: "#fff", borderRadius: 40, padding: "10px 30px 10px 10px", boxShadow: "0 10px 28px rgba(29,36,51,.16)", whiteSpace: "nowrap" }}>
      <div style={{ width: 56, height: 56, borderRadius: 28, background: SAFFRON, color: "#fff", fontSize: 34, fontWeight: 800, display: "grid", placeItems: "center", flex: "none" }}>{l.n}</div>
      <div style={{ fontSize: 34, fontWeight: 800, color: INK }}>{l.title}</div>
      <div style={{ fontSize: 27, color: MUTED }}>{l.sub}</div>
    </Rise>
  );
};

// One piece of footage. Its own sound dips to a quarter while a narration line plays, with a short ramp either side.
const Footage: React.FC<{ start: number; offset: number; lines: Line[] }> = ({ start, offset, lines }) => {
  const frame = useCurrentFrame() + offset; // frames since the scene began
  const RAMP = 9;
  const volume = lines.reduce((v, l) => Math.min(v, interpolate(frame, [f(l.at) - RAMP, f(l.at), f(l.at + l.dur), f(l.at + l.dur) + RAMP], [1, 0.24, 0.24, 1], clamp)), 1);
  return <Video src={staticFile("take.mp4")} trimBefore={f(start)} volume={volume} />;
};

const RecordedScene: React.FC<{ scene: Scene }> = ({ scene }) => {
  const lines: Line[] = (narration.scenes as Record<string, Line[]>)[scene.name] ?? [];
  let offset = 0;
  return (
    <AbsoluteFill style={{ background: PAPER }}>
      {/* The app is shown slightly smaller and pinned to the top, leaving a strip underneath for the narrator's captions. */}
      <AbsoluteFill style={{ scale: "0.86", transformOrigin: "50% 0%" }}>
        <Series>
          {scene.pieces.map((p, i) => {
            const frames = f(p.end - p.start), el = (
              <Series.Sequence key={i} name={`${scene.name} piece ${i + 1}`} durationInFrames={frames}>
                <Footage start={p.start} offset={offset} lines={lines} />
              </Series.Sequence>
            );
            offset += frames;
            return el;
          })}
        </Series>
      </AbsoluteFill>
      <SceneLabel name={scene.name} />
      <Narration lines={lines} variant="bar" />
    </AbsoluteFill>
  );
};

export const Demo: React.FC = () => (
  <AbsoluteFill style={{ background: PAPER }}>
    <TransitionSeries name="Bolo Guide demo">
      <TransitionSeries.Sequence name="Story" durationInFrames={CARDS.story}>
        <Story />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition presentation={fade()} timing={linearTiming({ durationInFrames: FADE })} />
      <TransitionSeries.Sequence name="Title" durationInFrames={CARDS.title}>
        <Title />
      </TransitionSeries.Sequence>
      {take.scenes.map((s) => (
        <React.Fragment key={s.name}>
          <TransitionSeries.Transition presentation={fade()} timing={linearTiming({ durationInFrames: FADE })} />
          <TransitionSeries.Sequence name={s.name} durationInFrames={sceneFrames(s)}>
            <RecordedScene scene={s} />
          </TransitionSeries.Sequence>
        </React.Fragment>
      ))}
      <TransitionSeries.Transition presentation={fade()} timing={linearTiming({ durationInFrames: FADE })} />
      <TransitionSeries.Sequence name="Outro" durationInFrames={CARDS.outro}>
        <Outro />
      </TransitionSeries.Sequence>
    </TransitionSeries>
  </AbsoluteFill>
);
