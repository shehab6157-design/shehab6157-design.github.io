// Measures the 3D guide's layout in a real headless Chrome.
//   node tools/measure-guide.mjs        (set CHROME=... if it is not found)
//
// Serves the folder, drives Chrome over the DevTools protocol, and checks what the eye would:
// how much of the screen the card covers, that every control is on screen, and that every tag,
// ring and dimension label is whole, inside the free area, clear of the other labels and never
// drawn across a dimension line. Two screen sizes, English and Hebrew, four views each.
// It needs a browser, so it is not part of `node --test`.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.pdf': 'application/pdf' };

const server = createServer(async (req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const path = join(ROOT, normalize(url === '/' ? 'index.html' : url).replace(/^(\.\.[/\\])+/, ''));
  try {
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404).end('no'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const CHROME = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].find((c) => c && existsSync(c));
if (!CHROME) { console.error('No Chrome or Edge found. Set CHROME to the browser path.'); process.exit(2); }
const profile = mkdtempSync(join(tmpdir(), 'rp-measure-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
  '--hide-scrollbars', 'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });

const wsUrl = await new Promise((resolve, reject) => {
  const to = setTimeout(() => reject(new Error('Chrome did not report a debugging port')), 20000);
  let buf = '';
  chrome.stderr.on('data', (d) => {
    buf += d;
    const m = buf.match(/ws:\/\/[^\s]+/);
    if (m) { clearTimeout(to); resolve(m[0]); }
  });
});

const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let msgId = 0;
const waiting = new Map();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++msgId;
  waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const call = (method, params) => send(method, params, sessionId);
await call('Page.enable');
await call('Runtime.enable');

const evalJs = async (expression) => {
  const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'js error');
  return r.result.value;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const PROBE = `(() => {
  const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) }; };
  const vis = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).display !== 'none'; };
  const panel = document.querySelector('#sPanel');
  const dots = document.querySelector('#sDots');
  return {
    screen: { w: innerWidth, h: innerHeight },
    panel: R(panel),
    panelPct: panel ? Math.round((panel.getBoundingClientRect().height / innerHeight) * 100) : null,
    panelScrolls: panel ? panel.scrollHeight > panel.clientHeight + 1 : null,
    panelScrollH: panel ? panel.scrollHeight : null,
    tools: R(document.querySelector('#sTools')),
    toolBtns: [...document.querySelectorAll('#sTools .sbtn')].map((e) => ({ label: e.getAttribute('aria-label'), ...R(e), shown: vis(e) })),
    buttons: [...document.querySelectorAll('#sPanel .btn, #sPanel button')].map((b) => ({ id: b.id || b.textContent.trim().slice(0, 22), ...R(b) })),
    tags: [...document.querySelectorAll('.vtag')].map((e) => ({ text: e.textContent.trim(), ...R(e), shown: vis(e) })),
    rings: [...document.querySelectorAll('.vring')].map((e) => ({ text: e.textContent.trim(), ...R(e), shown: vis(e) })),
    dims: [...document.querySelectorAll('.vdim')].map((e) => ({ text: e.textContent.trim(), ...R(e), shown: vis(e) })),
    dimLines: [...document.querySelectorAll('.vlead path[data-dl]')].map((e) => {
      // Every segment this path draws: the dimension line itself and the two end marks.
      const nums = (e.getAttribute('d').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
      const segs = [];
      for (let i = 0; i + 3 < nums.length; i += 4) segs.push([{ x: nums[i], y: nums[i + 1] }, { x: nums[i + 2], y: nums[i + 3] }]);
      return { k: e.dataset.dl, segs, ...R(e) };
    }),
    free: { top: dots ? Math.round(dots.getBoundingClientRect().bottom) : 0, bottom: panel ? Math.round(panel.getBoundingClientRect().top) : innerHeight },
  };
})()`;

async function at(w, h, lang) {
  await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  const out = { label: `NOVA-1 ${lang} (${w}x${h})` };
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('rightpart.settings', JSON.stringify({ lang: '${lang}' })); addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='*,*::before,*::after{animation:none!important;transition:none!important}';document.head.append(s);})` });
  await call('Page.navigate', { url: `${base}/index.html#/show/NOVA-1/S7` });
  await wait(2600);
  out.step = await evalJs(PROBE);
  await evalJs(`document.querySelector('#sPanel [data-part="100-0234"]')?.click()`);
  await wait(1500);
  out.closeUp = await evalJs(PROBE);
  await evalJs(`document.querySelector('#sAlone')?.click()`);
  await wait(1600);
  out.alone = await evalJs(PROBE);
  // The part turns while it is inspected: check the labels again a third of a turn later.
  await wait(2600);
  out.aloneTurned = await evalJs(PROBE);
  await evalJs(`document.querySelector('#sAlone')?.click(); document.querySelector('#sUnfocus')?.click();`);
  await wait(500);
  await evalJs(`location.hash = '#/show/NOVA-1/S3'`);
  await wait(2200);
  await evalJs(`document.querySelector('#sCodes')?.click()`);
  await wait(900);
  out.codes = await evalJs(PROBE);
  return out;
}

const fails = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); };
const hit = (a, b, pad = 0) => a.left < b.right + pad && b.left < a.right + pad && a.top < b.bottom + pad && b.top < a.bottom + pad;
const inBand = (x, m) => x.top >= m.free.top && x.bottom <= m.free.bottom && x.left >= 0 && x.right <= m.screen.w;

const report = (name, m, { cap = null, needTags = 0, needDims = 0, railClear = false } = {}) => {
  console.log(`\n### ${name}`);
  console.log(`  card ${m.panelPct}% (top ${m.panel.top}, h ${m.panel.h}) scrolls=${m.panelScrolls} | free band ${m.free.top}..${m.free.bottom} | screen ${m.screen.w}x${m.screen.h}`);
  if (cap != null) {
    ok(m.panelPct <= cap, `${name}: card is ${m.panelPct}% of the screen, over the ${cap}% cap`);
    ok(m.panelScrolls === false, `${name}: card needs scrolling (content ${m.panelScrollH} > ${m.panel.h})`);
  }
  for (const b of m.buttons) if (b.bottom > m.screen.h || b.top < 0) fails.push(`${name}: button "${b.id}" is off screen (y ${b.top}..${b.bottom} of ${m.screen.h})`);

  const tagsIn = m.tags.filter((x) => x.shown);
  const dimsIn = m.dims.filter((x) => x.shown);
  for (const x of [...tagsIn, ...m.rings.filter((r) => r.shown)]) console.log(`    ${x.text.length > 24 ? 'tag' : 'mark'} "${x.text}" y ${x.top}..${x.bottom} x ${x.left}..${x.right} ${inBand(x, m) ? 'in band' : 'OUT OF BAND'}`);
  for (const x of dimsIn) console.log(`    dim "${x.text}" y ${x.top}..${x.bottom} x ${x.left}..${x.right} ${inBand(x, m) ? 'in band' : 'OUT OF BAND'}`);

  if (needTags) ok(tagsIn.filter((x) => inBand(x, m)).length >= needTags, `${name}: only ${tagsIn.filter((x) => inBand(x, m)).length} of ${needTags} tags sit in the free band`);
  if (needDims) {
    ok(dimsIn.length >= needDims, `${name}: ${dimsIn.length} dimension labels shown, expected ${needDims}`);
    for (const x of dimsIn) ok(inBand(x, m), `${name}: dimension label "${x.text}" is outside the free band`);
  }
  // No label of any kind overlaps another.
  const all = [...tagsIn, ...m.rings.filter((r) => r.shown), ...dimsIn];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    if (hit(all[i], all[j])) fails.push(`${name}: "${all[i].text}" overlaps "${all[j].text}"`);
  }
  // A dimension label must not be drawn across any dimension line or its end marks.
  const crosses = (box, [p, q]) => {
    for (let i = 0; i <= 24; i++) {
      const x = p.x + ((q.x - p.x) * i) / 24, y = p.y + ((q.y - p.y) * i) / 24;
      if (x > box.left && x < box.right && y > box.top && y < box.bottom) return true;
    }
    return false;
  };
  for (const d of dimsIn) for (const l of m.dimLines) for (const sg of l.segs) {
    if (crosses(d, sg)) fails.push(`${name}: dimension label "${d.text}" is drawn across a dimension line (label ${d.left}..${d.right}/${d.top}..${d.bottom}, segment ${JSON.stringify(sg)})`);
  }
  if (m.tools) for (const x of tagsIn) if (hit(x, m.tools)) fails.push(`${name}: tag "${x.text}" sits under the tool buttons`);
  if (railClear) for (const b of m.toolBtns) {
    console.log(`    tool "${b.label}" y ${b.top}..${b.bottom} ${b.bottom <= m.panel.top ? 'clear' : 'UNDER THE CARD'}`);
    ok(b.bottom <= m.panel.top, `${name}: tool button "${b.label}" is covered by the card`);
  }
};

try {
  for (const [w, h, lang] of [[390, 844, 'en'], [360, 640, 'en'], [390, 844, 'he'], [360, 640, 'he']]) {
    const r = await at(w, h, lang);
    report(`${r.label} step card`, r.step);
    report(`${r.label} close-up`, r.closeUp, { cap: 45, needTags: 1 });
    report(`${r.label} see it alone`, r.alone, { cap: 45, needDims: 3 });
    report(`${r.label} see it alone, turned`, r.aloneTurned, { cap: 45, needDims: 3 });
    report(`${r.label} show codes, step 3`, r.codes, { needTags: 3, railClear: true });
  }
  if (fails.length) console.log('\n' + fails.length + ' FAILURES:\n  ' + fails.join('\n  '));
  else console.log('\nAll layout checks pass.');
} finally {
  ws.close();
  chrome.kill();
  server.close();
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}
