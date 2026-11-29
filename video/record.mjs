// Records one take of the Bolo Guide demo in real Chrome.
//
//   TAKE=live  node record.mjs   a person speaks the commands when cued; the microphone is recorded
//   TAKE=chips node record.mjs   dry run: no microphone, commands are sent by clicking the on-screen chips
//
// The script only does what a viewer could do: it moves a visible cursor, taps where the guide's ring is,
// and waits. Everything that happens (what was heard, what the guide said, every tap) is logged with a
// timestamp to work/take/events.json so the edit can be checked against what really occurred.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const LIVE = process.env.TAKE === 'live';
const APP = process.env.APP_URL || 'http://localhost:8090/';
const OUT = path.resolve('work/take');
const SIZE = { width: 1280, height: 720 };
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const t0 = Date.now();
const events = [];
const log = (e) => { events.push({ t: Date.now() - t0, ...e }); console.log(String(Date.now() - t0).padStart(7), JSON.stringify(e).slice(0, 150)); };

const ctx = await chromium.launchPersistentContext(path.resolve('work/profile'), {
  channel: 'chrome', headless: false, viewport: SIZE, deviceScaleFactor: 2,
  recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } },
  // Auto-accept the microphone prompt for this throwaway profile. Speech recognition still uses the real microphone.
  args: ['--use-fake-ui-for-media-stream', '--window-position=40,40', '--window-size=1320,880', '--autoplay-policy=no-user-gesture-required'],
});
await ctx.exposeFunction('__ev', (e) => log(e));

// Recording aids injected into the page: a visible cursor, a "user says" cue, a sync flash, and event hooks.
await ctx.addInitScript(() => {
  const ev = (e) => window.__ev?.(e);
  // Log what the guide says, and when.
  const speak = speechSynthesis.speak.bind(speechSynthesis);
  speechSynthesis.speak = (u) => {
    u.addEventListener('start', () => ev({ type: 'say-start', text: u.text, lang: u.lang, voice: u.voice?.name }));
    u.addEventListener('end', () => ev({ type: 'say-end' }));
    speak(u);
  };
  document.addEventListener('DOMContentLoaded', () => {
    const css = document.createElement('style');
    css.textContent = `
      #__cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; margin: -13px 0 0 -13px; border-radius: 50%; background: rgba(29,36,51,.55);
        border: 3px solid #fff; box-shadow: 0 2px 8px rgba(0,0,0,.45); z-index: 2147483647; pointer-events: none; transition: transform .08s; }
      #__cursor.down { transform: scale(.7); background: rgba(245,124,0,.9); }
      #__cue { position: fixed; left: 40px; bottom: 16px; max-width: 560px; padding: 12px 20px; border-radius: 16px; background: #1d2433; color: #fff;
        font: 600 19px/1.35 system-ui, sans-serif; z-index: 2147483646; box-shadow: 0 8px 24px rgba(29,36,51,.3); }
      #__cue small { display: block; font-weight: 400; font-size: 14px; opacity: .8; }
      #__cue.ok { background: #2e7d32; }
      #__flash { position: fixed; inset: 0; background: rgb(255,0,255); z-index: 2147483647; }`;
    document.head.append(css);
    const c = document.createElement('div'); c.id = '__cursor'; c.style.transform = 'translate(-100px,-100px)'; document.body.append(c);
    // Placed by the recording script, so a real mouse passing over the window does not drag it around.
    window.__cur = (x, y, down) => { c.style.left = x + 'px'; c.style.top = y + 'px'; c.style.transform = ''; c.classList.toggle('down', !!down); };
    // What the microphone heard, as the app shows it.
    new MutationObserver(() => ev({ type: 'heard', text: document.querySelector('#heard').textContent })).observe(document.querySelector('#heard'), { childList: true, characterData: true, subtree: true });
  });
  window.__cue = (hi, en) => {
    document.querySelector('#__cue')?.remove();
    if (!hi) return;
    const d = document.createElement('div'); d.id = '__cue';
    d.innerHTML = '🗣 User says: “' + hi + '”<small>' + en + '</small>';
    document.body.append(d);
  };
  window.__cueOk = () => document.querySelector('#__cue')?.classList.add('ok');
  window.__flash = () => new Promise((done) => {
    const f = document.createElement('div'); f.id = '__flash'; document.body.append(f);
    requestAnimationFrame(() => { ev({ type: 'flash' }); setTimeout(() => { f.remove(); done(); }, 500); });
  });
  // Microphone recording (live takes only), on the same clock as everything else.
  // Pinned to the built-in microphone: a Bluetooth headset connecting mid-take would otherwise leave the
  // recorder holding a dead input while speech recognition (which reopens the mic each time) carries on.
  window.__micStart = async () => {
    await navigator.mediaDevices.getUserMedia({ audio: true }).then((st) => st.getTracks().forEach((t) => t.stop())); // unlocks device labels
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    const builtIn = inputs.find((d) => /built-in|macbook/i.test(d.label) && !/^default/i.test(d.label));
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: builtIn ? { exact: builtIn.deviceId } : undefined, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    const track = stream.getAudioTracks()[0];
    for (const name of ['ended', 'mute', 'unmute']) track.addEventListener(name, () => ev({ type: 'mic-track', event: name }));
    const rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000 });
    const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstart = () => ev({ type: 'mic-start', device: track.label, all: inputs.map((d) => d.label).join(' | ') });
    rec.onerror = (e) => ev({ type: 'mic-error', message: String(e.error || e) });
    // Level meter: one reading every 2 seconds, so a silent recording is noticed at once and not after the take.
    const ac = new AudioContext(), an = ac.createAnalyser(); an.fftSize = 2048; ac.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize); let peak = 0;
    const sample = setInterval(() => { an.getFloatTimeDomainData(buf); for (const v of buf) peak = Math.max(peak, Math.abs(v)); }, 50);
    const report = setInterval(() => { window.__micPeak = peak; ev({ type: 'mic-level', peak: +peak.toFixed(4) }); peak = 0; }, 2000);
    window.__micStop = () => new Promise((done) => {
      clearInterval(sample); clearInterval(report);
      rec.onstop = async () => {
        const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
        let str = ''; for (let i = 0; i < bytes.length; i += 0x8000) str += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        stream.getTracks().forEach((t) => t.stop()); ac.close();
        done(btoa(str));
      };
      rec.state === 'inactive' ? rec.onstop() : rec.stop();
    });
    rec.start(1000);
  };
});

const page = ctx.pages()[0] || (await ctx.newPage());
const sleep = (ms) => page.waitForTimeout(ms);
const $text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent || '', sel);
const speaking = () => page.evaluate(() => document.querySelector('#mic').classList.contains('speaking'));
const quiet = async () => { while (await speaking()) await sleep(150); };

// ---------- a visible cursor that moves like a hand, not a teleport ----------
let cur = { x: 640, y: 420 };
async function glide(x, y) {
  const n = Math.max(12, Math.round(Math.hypot(x - cur.x, y - cur.y) / 22));
  for (let i = 1; i <= n; i++) {
    const k = i / n, e = k * k * (3 - 2 * k), px = cur.x + (x - cur.x) * e, py = cur.y + (y - cur.y) * e;
    await page.mouse.move(px, py);
    await show(px, py, held);
    await sleep(12);
  }
  cur = { x, y };
}
let held = false;
const show = (x, y, down) => page.evaluate(([a, b, d]) => window.__cur?.(a, b, d), [x, y, down]);
async function press() { held = true; await show(cur.x, cur.y, true); await page.mouse.down(); }
async function release() { await page.mouse.up(); held = false; await show(cur.x, cur.y, false); }
async function tap(x, y, what) { await glide(x, y); await sleep(300); await press(); await sleep(90); await release(); log({ type: 'tap', what, x: Math.round(x), y: Math.round(y) }); }
async function tapSel(sel, what) { const b = await page.locator(sel).first().boundingBox(); await tap(b.x + b.width / 2, b.y + b.height / 2, what || sel); }

// ---------- where is the guide's ring right now? ----------
const ringBox = () => page.evaluate(() => {
  const el = document.body.classList.contains('real') ? (document.querySelector('#ring').hidden ? null : document.querySelector('#ring')) : document.querySelector('.target');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
// On a real phone the old ring stays for a second after a tap, so "the ring is there" is not enough:
// wait until the caption has moved on from the step we last tapped, and the guide has stopped talking.
let lastTapped = '';
async function waitRing(ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const box = await ringBox();
    if (box && (await $text('#capSub')) !== lastTapped && !(await speaking())) return box;
    await sleep(200);
  }
  throw new Error('no new ring appeared after: ' + lastTapped);
}
async function waitCaption(re, ms = 45000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (re.test(await $text('#capSub'))) return; await sleep(200); }
  throw new Error('caption never matched ' + re + ' (last: ' + (await $text('#capSub')) + ')');
}
// Tap the ring `times` times, each time waiting for the guide to finish speaking and move the ring.
async function followRing(times) {
  for (let i = 0; i < times; i++) {
    const box = await waitRing();
    const cap = await $text('#capSub');
    await sleep(500);
    await tap(box.x + box.w / 2, box.y + box.h / 2, 'ring: ' + cap.slice(0, 40));
    lastTapped = cap;
  }
}

// ---------- the "user speaks" moment ----------
// Live: show the cue, then wait until the app shows it understood. Dry run: click the matching chip instead.
async function userSays(hi, en, chipText, understood) {
  await quiet();
  log({ type: 'cue', hi, en });
  if (LIVE) {
    await page.evaluate(([h, e]) => window.__cue(h, e), [hi, en]);
    await understood(60000);
    await page.evaluate(() => window.__cueOk());
    await sleep(900);
    await page.evaluate(() => window.__cue(null));
  } else {
    await sleep(400);
    await tapSel(`#chips button:has-text("${chipText}")`, 'chip: ' + chipText);
    await understood(20000);
  }
}
const taskStarted = async (ms) => { lastTapped = ''; await page.waitForFunction(() => [...document.querySelectorAll('#chips button')].some((b) => b.textContent.includes('दोबारा')), null, { timeout: ms }); };
const done = () => waitCaption(/^Done!/);

// =============================== the take ===============================
try {
  await page.goto(APP);
  await page.waitForFunction(() => document.body.classList.contains('real') && document.querySelector('#realImg').naturalWidth > 0, null, { timeout: 15000 });
  await sleep(1500);
  await page.evaluate(() => window.__flash());
  await page.mouse.move(cur.x, cur.y); await show(cur.x, cur.y, false);
  if (LIVE) {
    await page.evaluate(() => window.__micStart());
    await sleep(4500); // two level readings
    const levels = events.filter((e) => e.type === 'mic-level').map((e) => e.peak);
    if (!levels.some((p) => p > 0.0008)) throw new Error('microphone is silent (levels ' + JSON.stringify(levels) + '): stopping before the take');
  }
  await sleep(800);

  // ---- Scene 1: real Android phone, guided taps: "make the text bigger" ----
  log({ type: 'scene', name: 'real-font' });
  if (LIVE) { await tapSel('#mic', 'mic on'); await sleep(500); }
  await userSays('अक्षर बड़े करो', 'Make the text bigger', 'अक्षर', taskStarted);
  await followRing(3);
  await done(); await quiet(); await sleep(1500);

  // ---- Scene 2: real Android phone, hands-free: "turn on Wi-Fi", then "you do it" ----
  log({ type: 'scene', name: 'real-wifi' });
  await userSays('वाई-फाई चालू करो', 'Turn on the Wi-Fi', 'वाई-फाई', taskStarted);
  await waitRing();
  await sleep(400);
  await userSays('आप कर दो', 'You do it', 'आप कर दो', (ms) => waitCaption(/happen by itself/, ms));
  await done(); await quiet(); await sleep(1500);

  // ---- Scene 3: the built-in practice phone: wrong tap, "tell me again", and a slider ----
  log({ type: 'scene', name: 'practice-brightness' });
  await tapSel('#modeBtn', 'switch to practice phone');
  await sleep(1200);
  await userSays('ब्राइटनेस कम करो', 'Reduce the brightness', 'ब्राइटनेस', taskStarted);
  await waitRing();
  await sleep(400);
  await tapSel('.app >> nth=2', 'wrong tap: Camera');          // on purpose: the guide should correct this
  await waitCaption(/Not that one/); await sleep(300); await quiet(); await sleep(500);
  await followRing(1);                                          // Settings
  await waitRing();
  await userSays('दोबारा बताओ', 'Tell me again', 'दोबारा', async (ms) => { await page.waitForFunction(() => /दोबारा/.test(document.querySelector('#heard').textContent), null, { timeout: ms }); await sleep(500); });
  await quiet();
  await followRing(1);                                          // Display
  await waitRing();
  await sleep(500);
  // drag the brightness slider to the left, like a finger
  const sl = await page.locator('#br').boundingBox();
  const v = await page.evaluate(() => +document.querySelector('#br').value);
  const y = sl.y + sl.height / 2, from = sl.x + 8 + (sl.width - 16) * (v / 100), to = sl.x + sl.width * 0.22;
  await glide(from, y); await sleep(300); await press(); await sleep(150);
  await glide(to, y); await sleep(200); await release();
  log({ type: 'drag', what: 'brightness slider' });
  await done(); await quiet(); await sleep(2500);
  log({ type: 'scene', name: 'end' });
} catch (e) {
  log({ type: 'error', message: String(e.message || e) });
} finally {
  if (LIVE) {
    const b64 = await page.evaluate(() => window.__micStop?.()).catch(() => null);
    if (b64) fs.writeFileSync(path.join(OUT, 'mic.webm'), Buffer.from(b64, 'base64'));
  }
  const video = page.video();
  await ctx.close();
  if (video) fs.renameSync(await video.path(), path.join(OUT, 'screen.webm'));
  fs.writeFileSync(path.join(OUT, 'events.json'), JSON.stringify({ t0, live: LIVE, events }, null, 1));
  console.log('saved to', OUT, fs.readdirSync(OUT).join(', '));
}
