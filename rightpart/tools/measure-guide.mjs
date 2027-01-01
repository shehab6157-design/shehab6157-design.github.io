// Measures the 3D guide's layout in a real headless Chrome.
//   node tools/measure-guide.mjs        (set CHROME=... if it is not found)
//
// Serves the folder, drives Chrome over the DevTools protocol, and checks what the eye would:
// how much of the screen the card covers, that every control is on screen, and that every tag,
// ring and dimension label is whole, inside the free area, clear of the other labels and never
// drawn across a dimension line. It also checks that each dimension label stands by its own mark,
// that a code tag never covers a numbered spot, that the whole product shows no code tags, that a
// part used in two steps is counted for the step on screen, and that no part code is cut short.
// The code tags are measured again after the view is dragged round and zoomed out and in: they are
// placed anew whenever the view moves, so one look at rest proves little.
// Two screen sizes, English and Hebrew. Each run starts a new page and checks which language it is
// really in: a run that only says "Hebrew" proves nothing about Hebrew.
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
    spots: [...document.querySelectorAll('.vhot')].filter(vis).map((e) => ({ text: e.textContent.trim(), ...R(e) })),
    // Each dimension label with the distance from its box to every mark: its own must be the nearest.
    dimPairs: [...document.querySelectorAll('.vdim')].filter(vis).map((el) => {
      const b = el.getBoundingClientRect();
      const dist = (p) => {
        const n = (p.getAttribute('d').match(/-?\\d+(?:\\.\\d+)?/g) || []).map(Number);
        let best = Infinity;
        for (let i = 0; i <= 10; i++) { const x = n[0] + ((n[2] - n[0]) * i) / 10, y = n[1] + ((n[3] - n[1]) * i) / 10; best = Math.min(best, Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom))); }
        return Math.round(best);
      };
      const marks = [...document.querySelectorAll('.vlead path[data-dl], .vlead path[data-ld]')].map((p) => ({ k: p.dataset.dl ?? p.dataset.ld, d: dist(p) }));
      const own = marks.find((m) => m.k === el.dataset.dim);
      return { text: el.textContent.trim(), own: own ? own.d : null, nearest: marks.length ? Math.min(...marks.map((m) => m.d)) : null };
    }),
    cutCodes: [...document.querySelectorAll('#sPanel .pcode, #sPanel .psize, #sPanel .code')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim()),
    codesButtonHidden: !!document.querySelector('#sCodes')?.hidden,
    stage: !!document.querySelector('#s3d')?.classList.contains('alone'),
  };
})()`;

// A place on the model to start a drag from: on the 3D canvas itself, in the free area, clear of
// the numbered spots and the tool buttons, with room for the whole drag on screen.
const dragStart = (dx, dy) => `(() => {
  const d = document.querySelector('#sDots').getBoundingClientRect(), p = document.querySelector('#sPanel').getBoundingClientRect();
  const boxes = [...document.querySelectorAll('.vhot, #sTools .sbtn')].map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0);
  const free = (x, y) => !boxes.some((b) => x > b.left - 8 && x < b.right + 8 && y > b.top - 8 && y < b.bottom + 8) && document.elementFromPoint(x, y)?.tagName === 'CANVAS';
  for (let y = Math.round(p.top) - 16; y > d.bottom + 12; y -= 10) for (let x = 16; x < innerWidth - 16; x += 10) {
    const ex = x + (${dx}), ey = y + (${dy});
    if (ex < 8 || ex > innerWidth - 8 || ey < d.bottom + 6 || ey > p.top - 6) continue;
    if (free(x, y)) return { x, y };
  }
  return null;
})()`;
/** Drag the model with the mouse, as a finger would turn it. Returns false when there was nowhere to start. */
async function drag(dx, dy) {
  const from = await evalJs(dragStart(dx, dy));
  if (!from) return false;
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 8; i++) await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + (dx * i) / 8, y: from.y + (dy * i) / 8, button: 'left', buttons: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: from.x + dx, y: from.y + dy, button: 'left', buttons: 0, clickCount: 1 });
  return true;
}
// The view is moved like this while the codes are shown, and the labels measured after every move.
const MOVES = [['drag', -70, 0], ['drag', -70, 10], ['zoom', 'out'], ['drag', 140, 20], ['drag', 90, -20], ['zoom', 'in'], ['zoom', 'in'], ['drag', -60, 10], ['zoom', 'out'], ['drag', -100, -10]];

let langScript = null;
async function at(w, h, lang) {
  await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  const out = { label: `NOVA-1 ${lang} (${w}x${h})` };
  // The language is read when a page starts. So each run starts a new page: moving from one step's
  // address to another's inside the same page would keep the language of the run before.
  if (langScript) await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: langScript });
  langScript = (await call('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('rightpart.settings', JSON.stringify({ lang: '${lang}' })); } catch { /* a blank page has no storage */ } addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='*,*::before,*::after{animation:none!important;transition:none!important}';document.head.append(s);})` })).identifier;
  await call('Page.navigate', { url: 'about:blank' });
  await call('Page.navigate', { url: `${base}/index.html#/show/NOVA-1/S7` });
  await wait(2600);
  out.pageLang = await evalJs(`document.documentElement.lang + ' ' + (document.documentElement.dir || 'ltr')`);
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
  // The same step from other angles and distances.
  out.codesMoved = [];
  for (const [kind, a, b] of MOVES) {
    const done = kind === 'drag' ? await drag(a, b) : await evalJs(`(() => { const b = document.querySelector('#sTools [data-zoom="${a}"]'); if (b) b.click(); return !!b; })()`);
    await wait(650);
    out.codesMoved.push({ move: kind === 'drag' ? `dragged ${a},${b}` : `zoomed ${a}`, done, m: await evalJs(PROBE) });
  }
  await evalJs(`document.querySelector('#sTools [data-zoom="reset"]')?.click()`);
  await wait(900);
  // The whole product: the codes stay switched on, but none are shown there.
  await evalJs(`document.querySelector('#sDots [data-go="-1"]')?.click()`);
  await wait(1600);
  out.whole = await evalJs(PROBE);
  // A part fitted in two steps (100-0234 in steps 7 and 9): step 9 counts its own six.
  await evalJs(`location.hash = '#/show/NOVA-1/S9'`);
  await wait(2400);
  await evalJs(`document.querySelector('#sCodes[aria-pressed="true"]')?.click(); document.querySelector('#sPanel [data-part="100-0234"]')?.click()`);
  await wait(1500);
  out.closeUp9 = await evalJs(PROBE);
  // A light part alone (the top cover) stands on the stage.
  await evalJs(`document.querySelector('#sUnfocus')?.click()`);
  await wait(600);
  await evalJs(`document.querySelector('#sPanel [data-part="200-1003"]')?.click()`);
  await wait(1400);
  await evalJs(`document.querySelector('#sAlone')?.click()`);
  await wait(1500);
  out.coverAlone = await evalJs(PROBE);
  // "As required" parts (step 5): their codes whole, also in the longer Hebrew wording.
  await evalJs(`document.querySelector('#sAlone')?.click(); document.querySelector('#sUnfocus')?.click(); location.hash = '#/show/NOVA-1/S5'`);
  await wait(2000);
  out.step5 = await evalJs(PROBE);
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
  // A code tag never covers a numbered spot: the spots say where to start.
  for (const x of tagsIn) for (const sp of m.spots) if (hit(x, sp)) fails.push(`${name}: tag "${x.text}" covers numbered spot ${sp.text}`);
  // Each dimension label stands by its own mark, nearer to it than to any other.
  for (const d of m.dimPairs) {
    ok(d.own != null, `${name}: dimension label "${d.text}" has no mark of its own`);
    if (d.own != null) ok(d.own <= d.nearest + 2 && d.own <= 30, `${name}: dimension label "${d.text}" is ${d.own}px from its own mark (the nearest mark is ${d.nearest}px away)`);
  }
  for (const c of m.cutCodes) fails.push(`${name}: the code "${c}" is cut short`);
  if (railClear) for (const b of m.toolBtns) {
    console.log(`    tool "${b.label}" y ${b.top}..${b.bottom} ${b.bottom <= m.panel.top ? 'clear' : 'UNDER THE CARD'}`);
    ok(b.bottom <= m.panel.top, `${name}: tool button "${b.label}" is covered by the card`);
  }
};

try {
  for (const [w, h, lang] of [[390, 844, 'en'], [360, 640, 'en'], [390, 844, 'he'], [360, 640, 'he']]) {
    const r = await at(w, h, lang);
    console.log(`\n===== ${r.label}: the page runs in "${r.pageLang}" =====`);
    ok(r.pageLang === (lang === 'he' ? 'he rtl' : 'en ltr'), `${r.label}: the page is in "${r.pageLang}", not in ${lang}: this run measured the wrong language`);
    report(`${r.label} step card`, r.step);
    report(`${r.label} close-up`, r.closeUp, { cap: 45, needTags: 1 });
    report(`${r.label} see it alone`, r.alone, { cap: 45, needDims: 3 });
    report(`${r.label} see it alone, turned`, r.aloneTurned, { cap: 45, needDims: 3 });
    report(`${r.label} show codes, step 3`, r.codes, { needTags: 3, railClear: true });
    r.codesMoved.forEach(({ move, done, m }, i) => {
      const name = `${r.label} show codes, step 3, view moved ${i + 1} (${move})`;
      ok(done, `${name}: the move could not be made`);
      // Every part of this step has one numbered spot: where the spot is on screen, its code is too.
      report(name, m, { needTags: Math.min(3, m.spots.length) });
      ok(m.tags.length === 3, `${name}: ${m.tags.length} code tags exist, expected 3`);
    });
    // The view really moved: else the checks above measured the same picture ten times.
    ok(new Set(r.codesMoved.map(({ m }) => JSON.stringify(m.spots.map((sp) => [sp.left, sp.top])))).size >= 6, `${r.label} show codes: dragging and zooming did not move the view`);
    report(`${r.label} whole product, codes on`, r.whole);
    ok(r.whole.tags.filter((x) => x.shown).length === 0, `${r.label}: the whole product shows ${r.whole.tags.filter((x) => x.shown).length} code tags (expected none)`);
    ok(r.whole.codesButtonHidden, `${r.label}: the codes button is offered on the whole product`);
    report(`${r.label} close-up in step 9`, r.closeUp9, { cap: 45, needTags: 1 });
    ok(r.closeUp9.tags.some((x) => x.shown && /(?:of|מתוך)\D*6\D*$/.test(x.text)), `${r.label}: step 9 does not count its own six places: ${JSON.stringify(r.closeUp9.tags.map((x) => x.text))}`);
    report(`${r.label} top cover alone`, r.coverAlone, { cap: 45 });
    ok(r.coverAlone.stage, `${r.label}: a part shown alone is not on the stage backdrop`);
    report(`${r.label} step 5 card`, r.step5);
  }
  // A failed run also ends with an error code, so a script or a tired eye cannot take it for a pass.
  if (fails.length) { console.log('\n' + fails.length + ' FAILURES:\n  ' + fails.join('\n  ')); process.exitCode = 1; }
  else console.log('\nAll layout checks pass.');
} finally {
  ws.close();
  chrome.kill();
  server.close();
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}
