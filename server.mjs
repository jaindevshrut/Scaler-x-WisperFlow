// Serves the app and, when REAL_PHONE=1, bridges the page to a real Android emulator or USB phone through adb.
// Node stdlib only. Without REAL_PHONE the server never touches adb and the page uses its built-in practice phone.
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';

const PORT = process.env.PORT || 8080;
const REAL = process.env.REAL_PHONE === '1';
// In Docker the adb *server* runs on the host (ADB_HOST); run bare on the host and adb finds it by itself.
const ADB_ARGS = [
  ...(process.env.ADB_HOST ? ['-H', process.env.ADB_HOST, '-P', process.env.ADB_PORT || '5037'] : []),
  ...(process.env.ANDROID_SERIAL ? ['-s', process.env.ANDROID_SERIAL] : []),
];

const adb = (args, { timeout = 10000, encoding = 'utf8' } = {}) =>
  new Promise((resolve, reject) =>
    execFile('adb', [...ADB_ARGS, ...args], { timeout, encoding, maxBuffer: 64 << 20 }, (err, out) => (err ? reject(err) : resolve(out))));

// Only whole numbers in a sane range ever reach the shell: nothing the browser sends is passed through as text.
const px = (v) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 0 || n > 20000) throw new Error('bad number');
  return String(n);
};

const unxml = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c));

// The screen as a flat list of nodes: text, description, class, [x1,y1,x2,y2], clickable.
// This is the same information Android's AccessibilityService gives the production app.
async function uiNodes() {
  for (let attempt = 0; attempt < 3; attempt++) {
    const xml = await adb(['exec-out', 'uiautomator', 'dump', '/dev/tty'], { timeout: 15000 }).catch(() => '');
    const nodes = [];
    for (const [tag] of xml.matchAll(/<node [^>]*>/g)) {
      const a = Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], unxml(m[2])]));
      const b = (a.bounds?.match(/\d+/g) || []).map(Number);
      if (b.length === 4) nodes.push({ t: a.text, d: a['content-desc'], c: a.class, id: a['resource-id'], b, k: a.clickable === 'true', on: a.checked === 'true' });
    }
    if (nodes.length) return nodes; // empty = the screen was mid-animation; try again
  }
  return [];
}

// Read-only values the guide uses to know whether a step really worked.
const VALUES = {
  brightness: ['shell', 'settings', 'get', 'system', 'screen_brightness'],
  font: ['shell', 'settings', 'get', 'system', 'font_scale'],
  wifi: ['shell', 'settings', 'get', 'global', 'wifi_on'],
  volume: ['shell', 'cmd', 'media_session', 'volume', '--stream', '2', '--get'],
};

const routes = {
  'GET /api/device': async () => {
    if (!REAL) return { ok: false, reason: 'off' };
    const state = await adb(['get-state'], { timeout: 4000 }).catch((e) => String(e.stderr || e.message));
    return state.trim() === 'device' ? { ok: true } : { ok: false, reason: state.trim().split('\n').pop() };
  },
  'GET /api/screen': () => adb(['exec-out', 'screencap', '-p'], { encoding: 'buffer' }),
  'GET /api/ui': async () => ({ nodes: await uiNodes() }),
  'GET /api/value': async (q) => {
    if (!VALUES[q.key]) throw new Error('bad key');
    return { value: (await adb(VALUES[q.key])).trim() };
  },
  'POST /api/tap': async (q) => (await adb(['shell', 'input', 'tap', px(q.x), px(q.y)]), {}),
  'POST /api/swipe': async (q) => (await adb(['shell', 'input', 'swipe', px(q.x1), px(q.y1), px(q.x2), px(q.y2), px(q.ms ?? 300)]), {}),
  // Always lands on the top of the Settings app, whatever was open before.
  'POST /api/settings': async () => (await adb(['shell', 'am', 'start', '-W', '--activity-clear-task', '-a', 'android.settings.SETTINGS']), {}),
  'POST /api/home': async () => (await adb(['shell', 'input', 'keyevent', 'KEYCODE_HOME']), {}),
};

const STATIC = { '/': ['index.html', 'text/html; charset=utf-8'], '/index.html': ['index.html', 'text/html; charset=utf-8'], '/intent.js': ['intent.js', 'text/javascript; charset=utf-8'] };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
  try {
    if (req.method === 'GET' && STATIC[url.pathname]) {
      const [file, type] = STATIC[url.pathname];
      return send(200, await readFile(new URL(file, import.meta.url)), type);
    }
    const route = routes[`${req.method} ${url.pathname}`];
    if (!route) return send(404, '{"error":"not found"}');
    if (!REAL && url.pathname !== '/api/device') return send(403, '{"error":"REAL_PHONE is not set"}');
    let q = Object.fromEntries(url.searchParams);
    if (req.method === 'POST') {
      let raw = '';
      for await (const chunk of req) { raw += chunk; if (raw.length > 2000) throw new Error('too big'); }
      q = JSON.parse(raw || '{}');
    }
    const out = await route(q);
    Buffer.isBuffer(out) ? send(200, out, 'image/png') : send(200, JSON.stringify(out));
  } catch (e) {
    send(500, JSON.stringify({ error: String(e.message || e).slice(0, 200) }));
  }
}).listen(PORT, () => console.log(`Bolo Guide on :${PORT} (real phone mode ${REAL ? 'ON' : 'off'})`));
