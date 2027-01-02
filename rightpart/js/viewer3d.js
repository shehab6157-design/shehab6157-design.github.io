// 3D assembly viewer. The device is built from the scene description in the library
// (positions in millimetres) and every fastener is generated from its part spec,
// so the model shows exactly the screw the data says: an M3 x 10 really is 10 mm long.

import * as T from '../vendor/three/three.bundle.js';
import { t } from './core/i18n.js';
import { headDims, nutDims, washerDims, MATERIALS, sizeLabel, HEADS, DRIVES } from './core/dims.js';
import { resolveCode } from './core/model.js';

const UP = new T.Vector3(0, 1, 0);
const DOWN = new T.Vector3(0, -1, 0);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGL2RenderingContext && c.getContext('webgl2')) || !!c.getContext('webgl');
  } catch { return false; }
}

// ---------- Surfaces drawn in code ----------
// Every texture here is painted on a canvas when the page runs: no image files, no requests.
// Each is at most 256 px, made once per viewer and shared by every material that wants it.
const TEX_SIZE = 256;
/** Repeatable pseudo-random, so a part looks the same on every visit. */
const hash = (i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };

/** Value noise that tiles: a lattice of `cell` random values, smoothed. */
function valueNoise(size, cell, seed) {
  const lat = new Float32Array(cell * cell);
  for (let i = 0; i < lat.length; i++) lat[i] = hash(i + seed * 977);
  const out = new Float32Array(size * size);
  const sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cell, y0 = Math.floor(fy), ty = sm(fy - y0);
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cell, x0 = Math.floor(fx), tx = sm(fx - x0);
      const a = lat[(y0 % cell) * cell + (x0 % cell)], b = lat[(y0 % cell) * cell + ((x0 + 1) % cell)];
      const c = lat[((y0 + 1) % cell) * cell + (x0 % cell)], d = lat[((y0 + 1) % cell) * cell + ((x0 + 1) % cell)];
      out[y * size + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
  }
  return out;
}

function canvasOf(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

/**
 * A grey tile for roughnessMap: 1 leaves the material's own roughness, less makes it glossier.
 * `streak` stretches the noise along one axis, which is what brushed metal looks like.
 */
function grainTexture(size, cell, depth, seed, streak = 1) {
  const n = valueNoise(size, cell, seed);
  const m = streak > 1 ? valueNoise(size, Math.max(2, Math.round(cell / streak)), seed + 31) : null;
  const c = canvasOf(size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    let v = n[i];
    if (m) v = 0.45 * v + 0.55 * m[i];
    const grey = Math.round(255 * (1 - depth + depth * v));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = grey;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.colorSpace = T.LinearSRGBColorSpace; // read as numbers, not as colour
  return t;
}

/** A normal map of the moulded, slightly pebbled face that plastic comes out of a tool with. */
function mouldNormalTexture(size, cell, amp, seed) {
  const n = valueNoise(size, cell, seed);
  const at = (x, y) => n[((y + size) % size) * size + ((x + size) % size)];
  const c = canvasOf(size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * amp, dy = (at(x, y + 1) - at(x, y - 1)) * amp;
    const len = Math.hypot(dx, dy, 1);
    const i = (y * size + x) * 4;
    img.data[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
    img.data[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
    img.data[i + 2] = Math.round((1 / len) * 0.5 * 255 + 127.5);
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.colorSpace = T.LinearSRGBColorSpace;
  return t;
}

/**
 * A normal map of one thread: crest, flank, root, flank, as a 60 degree ISO profile.
 * One tile is one pitch, and the ridge shifts a whole tile across the width, so wrapping it once
 * around a shank and repeating it (length / pitch) times up the axis draws a real helix. The same
 * tile serves every pitch and every diameter: the geometry's own UVs set how often it repeats.
 */
function threadNormalTexture(size) {
  const c = canvasOf(size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const FLANK = Math.tan(Math.PI / 6); // half of the 60 degree included angle
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      let t = (v - u) % 1; if (t < 0) t += 1;
      // crest 1/8, flank down 3/8, root 1/8, flank up 3/8
      const slope = t < 0.125 ? 0 : t < 0.5 ? -FLANK : t < 0.625 ? 0 : FLANK;
      const ny = -slope;
      const len = Math.hypot(ny, 1);
      const i = (y * size + x) * 4;
      img.data[i] = 128;
      img.data[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.colorSpace = T.LinearSRGBColorSpace;
  return t;
}

/**
 * Surface coordinates in real length: one unit of texture space is UV_MM millimetres. A grain is
 * then the same size on a chip and on a cover, fine enough to show only when the part is near,
 * instead of being stretched to fit whatever face it lands on.
 */
const UV_MM = 16;
/** A box, plain or rounded: three.js maps each of its six sides 0..1, so scale by that side's size. */
function realBoxUV(geo, w, h, d) {
  const uv = geo.attributes.uv, per = uv.count / 6;
  const span = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x, -x, +y, -y, +z, -z
  for (let i = 0; i < uv.count; i++) {
    const [su, sv] = span[Math.min(5, Math.floor(i / per))];
    uv.setXY(i, (uv.getX(i) * su) / UV_MM, (uv.getY(i) * sv) / UV_MM);
  }
  return geo;
}
/** A flat shape or an extrusion: three.js maps these one unit to the millimetre already. */
function realFlatUV(geo) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / UV_MM, uv.getY(i) / UV_MM);
  return geo;
}

// ---------- Materials ----------
function makeMaterials() {
  const cache = new Map();
  const tex = new Map();
  /** Each tile is painted once and then shared; `repeat` is part of the tile, so it must not vary. */
  const sharedTex = (key, make, rx, ry) => {
    if (!tex.has(key)) { const t = make(); t.repeat.set(rx, ry); tex.set(key, t); }
    return tex.get(key);
  };
  // A faint grain in the roughness, stretched a little, so metal stops reading as one flat surface.
  const grain = () => sharedTex('grain', () => grainTexture(TEX_SIZE, 48, 0.2, 3, 4), 3, 3);
  // The finer, rounder grain of a painted or moulded face, with a shallow bump to go with it.
  const mould = () => sharedTex('mould', () => grainTexture(TEX_SIZE, 26, 0.26, 7), 2, 2);
  const mouldN = () => sharedTex('mouldN', () => mouldNormalTexture(TEX_SIZE, 26, 3.2, 7), 2, 2);
  const thread = () => sharedTex('thread', () => threadNormalTexture(TEX_SIZE), 1, 1);
  const std = (key, o) => {
    if (!cache.has(key)) cache.set(key, new T.MeshStandardMaterial(o));
    return cache.get(key);
  };
  /** A metal face: its own colour and roughness, with the shared grain on top. */
  const metalFace = (key, o) => std(key, { ...o, roughnessMap: grain() });
  /** A moulded face: the shared grain and a shallow moulded bump. */
  const mouldFace = (key, o) => std(key, { ...o, roughnessMap: mould(), normalMap: mouldN(), normalScale: new T.Vector2(0.3, 0.3) });
  return {
    cache,
    tex,
    metal(code) {
      const c = MATERIALS[code]?.color;
      if (code === 'nylon') return mouldFace('nylon', { color: 0xf3eee1, roughness: 0.62, metalness: 0 });
      if (code === 'black-oxide') return metalFace('bo', { color: 0x2c3036, roughness: 0.42, metalness: 0.75 });
      const col = c ? mix(c[0], c[1], 0.38) : '#c4cad2';
      return metalFace('m-' + code, { color: col, roughness: code === 'brass-ni' ? 0.26 : 0.3, metalness: 1 });
    },
    /** The shank of a screw, stud or standoff: the same metal with the thread cut into it. */
    threaded(code) {
      const base = this.metal(code);
      return std('th-' + code, { color: base.color.getHex(), roughness: Math.min(0.55, base.roughness + 0.1), metalness: base.metalness, roughnessMap: grain(), normalMap: thread(), normalScale: new T.Vector2(1.15, 1.15) });
    },
    sheet: () => metalFace('sheet', { color: 0xc4cad3, roughness: 0.48, metalness: 0.55 }),
    dark: () => metalFace('dark', { color: 0x1c2026, roughness: 0.5, metalness: 0.4 }),
    paint: () => mouldFace('paint', { color: 0xe6e9ee, roughness: 0.62, metalness: 0.05 }),
    plastic: (c = 0x22262b) => mouldFace('pl-' + c, { color: c, roughness: 0.6, metalness: 0 }),
    pcb: () => mouldFace('pcb', { color: 0x1d7a4a, roughness: 0.55, metalness: 0.05 }),
    chip: () => mouldFace('chip', { color: 0x1a1d22, roughness: 0.45, metalness: 0.1 }),
    ivory: () => mouldFace('ivory', { color: 0xf1ede2, roughness: 0.5, metalness: 0 }),
    glass: () => std('glass', { color: 0x0f1a26, roughness: 0.12, metalness: 0.2, emissive: 0x0b2440, emissiveIntensity: 0.35 }),
    psu: () => metalFace('psu', { color: 0xaeb6bf, roughness: 0.38, metalness: 0.85 }),
    copper: () => metalFace('cu', { color: 0xd9b48a, roughness: 0.3, metalness: 1 }),
    /** The inside of a drive recess: seen from within, so only its back faces are drawn. */
    cavity: () => std('cavity', { color: 0x15181c, roughness: 0.78, metalness: 0.35, side: T.BackSide }),
    /** Materials a generic model names: a key below, or a colour such as "#ff7a1a". */
    named(m) {
      const N = {
        alu: { color: 0xc8cdd3, roughness: 0.34, metalness: 0.9 },
        'alu-black': { color: 0x2b2e33, roughness: 0.42, metalness: 0.65 },
        steel: { color: 0xb9bfc6, roughness: 0.3, metalness: 1 },
        rubber: { color: 0x1a1c1f, roughness: 0.92, metalness: 0 },
        'plastic-black': { color: 0x202327, roughness: 0.62, metalness: 0 },
        'plastic-grey': { color: 0x8b939c, roughness: 0.58, metalness: 0 },
        'plastic-white': { color: 0xeef0f2, roughness: 0.55, metalness: 0 },
        belt: { color: 0x121416, roughness: 0.85, metalness: 0 },
        wood: { color: 0xc9a46b, roughness: 0.82, metalness: 0 },
        brass: { color: 0xd9b25c, roughness: 0.3, metalness: 1 },
        'acrylic-orange': { color: 0xff7a1a, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.42, depthWrite: false },
        // Clear acrylic is see-through by plain blending, both faces drawn, so the far edges of a
        // block show through its near ones. Real refraction (transmission) is not used: on this
        // see-through canvas three.js fills whatever lies behind the part with white, and it draws
        // the whole scene a second time on every frame.
        'acrylic-clear': { color: 0xdfeefa, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false, side: T.DoubleSide, envMapIntensity: 2.5 },
        'led-green': { color: 0x2bd46b, roughness: 0.3, metalness: 0, emissive: 0x2bd46b, emissiveIntensity: 1.4 },
        'led-blue': { color: 0x5b7bff, roughness: 0.3, metalness: 0, emissive: 0x5b7bff, emissiveIntensity: 1.6 },
        laser: { color: 0x7a5cff, roughness: 0.2, metalness: 0, emissive: 0x8f6bff, emissiveIntensity: 3 },
        burn: { color: 0x3b2614, roughness: 0.9, metalness: 0 },
        warning: { color: 0xf5c518, roughness: 0.5, metalness: 0 },
      };
      if (typeof m === 'string' && /^#[0-9a-f]{6}$/i.test(m)) return metalFace('c-' + m, { color: m, roughness: 0.5, metalness: 0.1 });
      if (m === 'pcb') return this.pcb();
      const o = N[m] || N['plastic-grey'];
      if (o.transparent) return std('n-' + m, o); // acrylic is polished: no grain, no moulded face
      return (o.metalness ?? 0) >= 0.5 ? metalFace('n-' + m, o) : mouldFace('n-' + m, o);
    },
  };
}
function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

function stripeTexture(colors, angle = true) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = colors[0]; g.fillRect(0, 0, 64, 64);
  g.fillStyle = colors[1];
  if (angle) {
    g.beginPath(); g.moveTo(0, 0); g.lineTo(28, 0); g.lineTo(64, 36); g.lineTo(64, 64); g.lineTo(36, 64); g.lineTo(0, 28); g.closePath(); g.fill();
  } else g.fillRect(0, 0, 64, 26);
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

// ---------- Fastener geometry (local: bearing face at y = 0, tip toward -y) ----------
function hexShape(af, hole) {
  const R = af / Math.sqrt(3);
  const s = new T.Shape();
  for (let i = 0; i < 6; i++) { const a = (Math.PI / 3) * i; s[i ? 'lineTo' : 'moveTo'](R * Math.cos(a), R * Math.sin(a)); }
  s.closePath();
  if (hole) { const h = new T.Path(); h.absarc(0, 0, hole, 0, Math.PI * 2, true); s.holes.push(h); }
  return s;
}
function ringShape(ro, ri) {
  const s = new T.Shape(); s.absarc(0, 0, ro, 0, Math.PI * 2, false);
  const h = new T.Path(); h.absarc(0, 0, ri, 0, Math.PI * 2, true); s.holes.push(h);
  return s;
}
function extrudeY(shape, depth, bevel = 0) {
  const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 28 });
  g.rotateX(-Math.PI / 2); // extrusion axis +z -> +y
  return realFlatUV(g);
}

/**
 * The outlines a driver cuts into a head, and how deep each one goes, as a share of the head height.
 * Pozidriv is a Phillips cross plus four fine lines at 45 degrees, the same marks js/draw.js draws,
 * so the two can be told apart at a glance. `fit` is the widest an outline may reach on this head:
 * a wider one is drawn smaller, so the head keeps its own shape. The slot here is the closed one a
 * hex head takes; on every other head a slot is cut right across (slottedHead).
 */
function driveCuts(drive, dk, size, k, fit = Infinity) {
  const r = dk / 2;
  const cuts = [];
  const poly = (pts, depth) => cuts.push({ pts, depth });
  if (drive === 'phillips' || drive === 'pozidriv') {
    const a = r * 0.62, w = r * 0.17;
    poly([[-a, -w], [-w, -w], [-w, -a], [w, -a], [w, -w], [a, -w], [a, w], [w, w], [w, a], [-w, a], [-w, w], [-a, w]], k * 0.55);
    if (drive === 'pozidriv') {
      // Four fine lines at 45 degrees, clear of the cross: a tick must start beyond the cross's
      // own corner at that angle, or the two outlines meet and neither can be cut cleanly.
      const tw = w * 0.26;
      const r0 = w * 2.6, r1 = Math.max(w * 3.2, a * 0.78);
      for (let i = 0; i < 4; i++) {
        const ang = Math.PI / 4 + (i * Math.PI) / 2;
        const c = Math.cos(ang), sn = Math.sin(ang);
        poly([[c * r0 - sn * tw, sn * r0 + c * tw], [c * r1 - sn * tw, sn * r1 + c * tw], [c * r1 + sn * tw, sn * r1 - c * tw], [c * r0 + sn * tw, sn * r0 - c * tw]], k * 0.22);
      }
    }
  } else if (drive === 'torx') {
    const R = r * 0.5, ri = r * 0.34, pts = [];
    for (let i = 0; i < 60; i++) { const t = (i / 60) * Math.PI * 2; const rr = (R + ri) / 2 + ((R - ri) / 2) * Math.cos(6 * t); pts.push([rr * Math.cos(t), rr * Math.sin(t)]); }
    poly(pts, k * 0.55);
  } else if (drive === 'hex') {
    const af = Math.min(parseFloat(size) || r * 0.7, r * 1.4), R = af / Math.sqrt(3), pts = [];
    for (let i = 0; i < 6; i++) { const a = (Math.PI / 3) * i; pts.push([R * Math.cos(a), R * Math.sin(a)]); }
    poly(pts, k * 0.62);
  } else if (drive === 'slotted') {
    const w = r * 0.1;
    poly([[-r * 0.95, -w], [r * 0.95, -w], [r * 0.95, w], [-r * 0.95, w]], k * 0.42);
  }
  if (!cuts.length) return null;
  let outer = Math.max(...cuts.flatMap((c) => c.pts.map(([x, y]) => Math.hypot(x, y))));
  if (outer > fit) {
    const s = fit / outer;
    for (const c of cuts) c.pts = c.pts.map(([x, y]) => [x * s, y * s]);
    outer = fit;
  }
  return { cuts, outer };
}

const shapeOf = (pts) => { const s = new T.Shape(); pts.forEach(([x, y], i) => s[i ? 'lineTo' : 'moveTo'](x, y)); s.closePath(); return s; };
const holeOf = (pts) => { const h = new T.Path(); [...pts].reverse().forEach(([x, y], i) => h[i ? 'lineTo' : 'moveTo'](x, y)); h.closePath(); return h; };
/** How many flats a turned head is drawn with. The face set into it uses the same corners. */
const HEAD_SEG = 36;
/** A flat outline with the very corners a lathe or a cylinder of `seg` sides has, so the two meet with no gap. */
const rimShape = (rad, seg) => shapeOf(Array.from({ length: seg }, (_, i) => { const a = (i / seg) * Math.PI * 2; return [rad * Math.sin(a), -rad * Math.cos(a)]; }));

/**
 * The flat face around the recess, with the driver's outlines cut out of it, and the cavity under
 * each outline. The cavity is drawn from the inside (back faces only), so looking into a head shows
 * its walls and its floor rather than a mark painted on the top.
 */
function driveRecess(rec, rad, y, mats, faceMat, seg = HEAD_SEG) {
  const g = new T.Group();
  const face = rimShape(rad, seg);
  for (const c of rec.cuts) face.holes.push(holeOf(c.pts));
  const plate = new T.Mesh(realFlatUV(new T.ShapeGeometry(face, 10)), faceMat);
  plate.geometry.rotateX(-Math.PI / 2);
  plate.position.y = y;
  plate.castShadow = false;
  g.add(plate);
  for (const c of rec.cuts) {
    const geo = new T.ExtrudeGeometry(shapeOf(c.pts), { depth: c.depth, bevelEnabled: false, curveSegments: 10 });
    geo.rotateX(-Math.PI / 2); // the same turn as the face, so an outline always sits under its own hole
    const m = new T.Mesh(geo, mats.cavity());
    m.position.y = y - c.depth;
    m.castShadow = false;
    g.add(m);
  }
  return g;
}

// A head is a profile turned round the axis: [radius, height] from the axis outward, the top at k
// and the bearing face at 0. Its width and height are the dk and k of the data, whatever is cut
// into it. A recess needs a flat land to open in, so the top stays flat out to `land`; from there
// the shoulder is the head's own.
/** How far out a head can stay flat and still look like itself, as a share of its radius. */
const LAND_MAX = { pan: 0.72, button: 0.74, socket: 0.9, cheese: 0.85 };
function headProfile(head, dk, k, d, land = 0) {
  const r = dk / 2;
  const L = Math.min(land, r * (LAND_MAX[head] ?? LAND_MAX.pan));
  const pts = [];
  if (head === 'button') {
    if (L > 0) pts.push([0, k]);
    const n = L > 0 ? 8 : 10; // a shorter arc needs fewer steps to look as round
    for (let i = 0; i <= n; i++) { const a = (i / n) * (Math.PI / 2); pts.push([L + (r - L) * Math.sin(a), k * Math.cos(a)]); }
    pts.push([d / 2, 0]);
  } else if (head === 'socket') pts.push([0, k], [r * 0.9, k], [r, k * 0.9], [r, 0], [d / 2, 0]);
  else if (head === 'cheese') pts.push([0, k], [r * 0.85, k], [r, k * 0.85], [r, 0], [d / 2, 0]);
  else pts.push([0, k], [Math.max(r * 0.5, L), k], [r * 0.82, k * 0.88], [r * 0.97, k * 0.55], [r, k * 0.15], [r, 0], [d / 2, 0]);
  return pts;
}
/** A profile turned round the axis. */
function turned(pts) {
  // Lathe needs the profile from the axis outward; reverse so the normals face out.
  const v = pts.map(([x, y]) => new T.Vector2(Math.max(0.001, x), y)).reverse();
  return new T.LatheGeometry(v, HEAD_SEG);
}
/**
 * A turned head with a recess: the flat top is the face the recess is cut into, and the lathe
 * starts a hair inside the edge of that flat, so the shoulder still rounds over the way it does
 * on a head with nothing cut into it.
 */
function recessedHead(pts, rec, mats, mat) {
  const g = new T.Group();
  const top = pts[0][1];
  let i = 0;
  while (i + 1 < pts.length && pts[i + 1][1] >= top - 1e-9) i++;
  const flat = pts[i][0];
  const rad = flat - Math.min(0.08, flat * 0.06);
  const lathe = new T.Mesh(turned([[rad, top], ...pts.slice(i)]), mat);
  lathe.castShadow = true;
  g.add(lathe, driveRecess(rec, rad, top, mats, mat));
  return g;
}
/** The part of a triangle where f >= 0, f being linear over it. Corners are arrays of numbers. */
function clipTri(tri, f) {
  const out = [];
  for (let i = 0; i < 3; i++) {
    const a = tri[i], b = tri[(i + 1) % 3], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push(a.map((v, k) => v + (b[k] - v) * t)); }
  }
  return out;
}
/**
 * A head with a slot cut right across it, rim to rim, the way a slotted screw is made. The head is
 * turned whole, then everything above the floor of the slot and inside its width is cut away, and
 * the two walls and the floor the cutter leaves are put in. `pts` is the whole profile from the
 * axis outward; the same point twice in a row keeps a sharp edge sharp.
 */
function slottedHead(pts, w, depth, mat, mats) {
  const g = new T.Group();
  const yFloor = pts[0][1] - depth;
  // A ring at the floor of the slot, so the head divides there and nowhere else.
  const prof = [];
  let floorR = 0;
  pts.forEach((p, i) => {
    prof.push(p);
    const q = pts[i + 1];
    if (q && p[1] > yFloor && q[1] < yFloor) {
      floorR = p[0] + ((q[0] - p[0]) * (p[1] - yFloor)) / (p[1] - q[1]);
      prof.push([floorR, yFloor]);
    } else if (p[1] === yFloor && !floorR) floorR = p[0];
  });
  const src = turned(prof);
  if (!(floorR > w)) { const m = new T.Mesh(src, mat); m.castShadow = true; g.add(m); return g; }
  const P = src.attributes.position, N = src.attributes.normal, U = src.attributes.uv, I = src.index;
  const corner = (i) => [P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i), U.getX(i), U.getY(i)];
  const EPS = 1e-6;
  const keep = [];        // corners of the triangles that stay
  const edge = [[], []];  // where each wall of the slot meets the head
  for (let t = 0; t < I.count; t += 3) {
    const tri = [corner(I.getX(t)), corner(I.getX(t + 1)), corner(I.getX(t + 2))];
    if (tri.every((v) => v[1] <= yFloor + EPS)) { keep.push(...tri); continue; }
    [1, -1].forEach((side, s) => {
      const part = clipTri(tri, (v) => side * v[2] - w);
      for (let k = 1; k + 1 < part.length; k++) keep.push(part[0], part[k], part[k + 1]);
      for (const v of part) if (Math.abs(side * v[2] - w) < EPS) edge[s].push([v[0], v[1]]);
    });
  }
  const head = new T.BufferGeometry();
  head.setAttribute('position', new T.Float32BufferAttribute(keep.flatMap((v) => v.slice(0, 3)), 3));
  head.setAttribute('normal', new T.Float32BufferAttribute(keep.flatMap((v) => v.slice(3, 6)), 3));
  head.setAttribute('uv', new T.Float32BufferAttribute(keep.flatMap((v) => v.slice(6, 8)), 2));
  const hm = new T.Mesh(head, mat);
  hm.castShadow = true;
  g.add(hm);
  // The cut itself: two walls and a floor, seen from inside the slot like any other recess.
  const pos = [], idx = [];
  edge.forEach((pts2, s) => {
    const side = s ? -1 : 1, base = pos.length / 3;
    const turn = ([x, y]) => Math.atan2(Math.max(0, y - yFloor), x);
    const round = [...pts2].sort((a, b) => turn(a) - turn(b));
    pos.push(0, yFloor, side * w);
    for (const [x, y] of round) pos.push(x, y, side * w);
    for (let i = 1; i < round.length; i++) idx.push(base, base + (s ? i + 1 : i), base + (s ? i : i + 1));
  });
  const fl = pos.length / 3;
  pos.push(0, yFloor, 0);
  for (let i = 0; i < HEAD_SEG; i++) { const a = (i / HEAD_SEG) * Math.PI * 2; pos.push(floorR * Math.sin(a), yFloor, floorR * Math.cos(a)); }
  for (let i = 0; i < HEAD_SEG; i++) idx.push(fl, fl + 1 + ((i + 1) % HEAD_SEG), fl + 1 + i);
  const cut = new T.BufferGeometry();
  cut.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  cut.setIndex(idx);
  cut.computeVertexNormals();
  g.add(new T.Mesh(cut, mats.cavity()));
  return g;
}

function buildFastener(part, mats) {
  const sp = part.spec || {};
  const g = new T.Group();
  const mat = mats.metal(sp.material);
  const d = sp.d || 3;
  const add = (geo, m = mat) => { const mesh = new T.Mesh(geo, m); mesh.castShadow = true; g.add(mesh); return mesh; };
  /**
   * A threaded length. The thread is a normal map of one pitch, and the cylinder's own UVs repeat
   * it once per pitch of real length, so an M3 x 0.5 really shows twenty turns over 10 mm.
   */
  const threaded = (len, y0) => {
    const geo = new T.CylinderGeometry(d / 2, d / 2, len, 24, 1);
    const turns = Math.max(1, Math.round(len / (sp.pitch || 0.5)));
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * turns);
    uv.needsUpdate = true;
    const m = add(geo, mats.threaded(sp.material));
    m.position.y = y0 - len / 2;
    return m;
  };
  if (part.category === 'screw') {
    const { dk, k } = headDims(sp.head, d);
    const r = dk / 2;
    const sunk = sp.head === 'countersunk', hexHead = sp.head === 'hex';
    // Nothing below changes the head's width or height: a recess is cut into the head the data
    // describes, and the land left around it is taken from the flat the head already has.
    if (sp.drive === 'slotted' && !hexHead) {
      g.add(slottedHead(sunk ? [[0, 0], [r, 0], [r, 0], [d / 2, -k]] : headProfile(sp.head, dk, k, d), r * 0.1, k * 0.42, mat, mats));
    } else {
      const edge = Math.max(0.12, dk * 0.03);
      const landMax = sunk || hexHead ? r : r * (LAND_MAX[sp.head] ?? LAND_MAX.pan);
      const rec = driveCuts(sp.drive, dk, sp.driveSize, k, landMax - edge);
      if (hexHead) {
        const R = dk / Math.sqrt(3);
        add(new T.CylinderGeometry(R, R, k, 6, 1, !!rec)).position.y = k / 2;
        if (rec) {
          g.add(driveRecess(rec, R, k, mats, mat, 6));
          const under = add(new T.ShapeGeometry(rimShape(R, 6)));
          under.geometry.rotateX(Math.PI / 2);
        }
      } else if (sunk) {
        add(new T.CylinderGeometry(r, d / 2, k, rec ? HEAD_SEG : 32, 1, !!rec)).position.y = -k / 2;
        if (rec) g.add(driveRecess(rec, r, 0, mats, mat));
      } else if (rec) g.add(recessedHead(headProfile(sp.head, dk, k, d, rec.outer + edge), rec, mats, mat));
      else add(turned(headProfile(sp.head, dk, k, d)));
    }
    const shank = sunk ? sp.length - k : sp.length;
    threaded(shank, sunk ? -k : 0);
  } else if (part.category === 'nut') {
    const { af, m } = nutDims(d, sp.variant);
    const s = sp.af || af, h = sp.m || m;
    const metalH = sp.variant === 'nyloc' ? h * 0.72 : h;
    add(extrudeY(hexShape(s, d / 2), metalH, 0.12));
    if (sp.variant === 'nyloc') {
      const cap = add(new T.CylinderGeometry(s * 0.47, s * 0.5, h - metalH, 6), mat); cap.position.y = metalH + (h - metalH) / 2;
      const ny = add(new T.CylinderGeometry(s * 0.36, s * 0.36, h - metalH + 0.02, 24), mats.plastic(0x5b8def)); ny.position.y = metalH + (h - metalH) / 2;
    }
  } else if (part.category === 'washer') {
    const w = washerDims(d, sp.variant);
    const id = sp.id || w.id, od = sp.od || w.od, t = sp.t || w.t;
    let shape;
    if (sp.variant === 'star-ext') {
      shape = new T.Shape();
      const N = 18;
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2, a1 = ((i + 0.85) / N) * Math.PI * 2;
        const R = i % 2 ? od / 2 * 0.74 : od / 2;
        shape[i ? 'lineTo' : 'moveTo'](R * Math.cos(a0), R * Math.sin(a0));
        shape.lineTo(R * Math.cos(a1), R * Math.sin(a1));
      }
      shape.closePath();
      const h = new T.Path(); h.absarc(0, 0, id / 2, 0, Math.PI * 2, true); shape.holes.push(h);
    } else shape = ringShape(od / 2, id / 2);
    add(extrudeY(shape, t), sp.material === 'nylon' ? mats.metal('nylon') : mat);
  } else if (part.category === 'standoff') {
    const s = sp.af || 5.5;
    add(extrudeY(hexShape(s, d / 2 * 0.95), sp.length || 10, 0.15));
    if (sp.gender !== 'F-F') threaded(sp.maleLength || 6, 0);
  }
  return g;
}

// ---------- Big parts ----------
/** How far a machined edge is broken. Small enough to read as a chamfer, not as a rounded toy. */
const EDGE = 0.55;
/**
 * A box. The big ones get their sharp edges broken, which is what catches the light on a real
 * chassis or cover; the small ones (chips, blades, strips) stay plain, and do not take shadows,
 * because a shadow map this size only stripes them. The outer size and the position never change.
 */
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const thin = Math.min(w, h, d), wide = Math.max(w, h, d);
  const big = thin >= 2.2 && wide >= 16;
  const r = big ? Math.min(EDGE, thin / 2.6) : 0;
  const m = new T.Mesh(realBoxUV(r > 0.06 ? new T.RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d), w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = big;
  return m;
}
/**
 * A plate with holes in it. The outline is drawn in by the bevel and the holes are let out by it,
 * so the plate keeps the width, height and thickness it was asked for.
 */
function plateWithHoles(w, h, t, holes, mat) {
  const b = Math.min(0.4, t / 3);
  const s = new T.Shape();
  const iw = w / 2 - b, ih = h / 2 - b;
  s.moveTo(-iw, -ih); s.lineTo(iw, -ih); s.lineTo(iw, ih); s.lineTo(-iw, ih); s.closePath();
  for (const ho of holes) {
    const p = new T.Path();
    if (ho.r) p.absarc(ho.x, ho.y, ho.r + b, 0, Math.PI * 2, true);
    else {
      const hw = ho.w / 2 + b, hh = ho.h / 2 + b;
      p.moveTo(ho.x - hw, ho.y - hh); p.lineTo(ho.x - hw, ho.y + hh); p.lineTo(ho.x + hw, ho.y + hh); p.lineTo(ho.x + hw, ho.y - hh); p.closePath();
    }
    s.holes.push(p);
  }
  const g = new T.ExtrudeGeometry(s, { depth: Math.max(0.05, t - 2 * b), bevelEnabled: b > 0.02, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 32 });
  // The bevel adds to both faces, so centre what was actually made rather than what was asked for.
  g.computeBoundingBox();
  g.translate(0, 0, -(g.boundingBox.min.z + g.boundingBox.max.z) / 2);
  const m = new T.Mesh(realFlatUV(g), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function buildChassis(o, mats) {
  const g = new T.Group();
  const [W, PT, D] = o.plate;
  const base = mats.sheet();
  const sheet = base.clone(); // walls: shown see-through while building, so the inside stays visible
  g.userData.wallMat = sheet;
  const mark = (m) => { m.userData.xray = true; return m; };
  g.add(box(W, PT, D, base, 0, PT / 2, 0));
  const rear = o.rear;
  const rz = -D / 2 + rear.t / 2;
  const wall = plateWithHoles(W, rear.h, rear.t, [{ x: rear.fan[0], y: rear.fan[1] - (PT + rear.h / 2), r: rear.fan[2] }, { x: rear.inlet[0], y: rear.inlet[1] - (PT + rear.h / 2), w: 27, h: 19 }], sheet);
  wall.position.set(0, PT + rear.h / 2, rz);
  g.add(mark(wall));
  // fan guard bars
  for (const a of [0, Math.PI / 2]) { const bar = box(rear.fan[2] * 2, 1.2, 1, sheet); bar.rotation.z = a; bar.position.set(rear.fan[0], rear.fan[1], rz); g.add(mark(bar)); }
  // power inlet
  const inletOut = box(31, 23, 4, mats.chip(), rear.inlet[0], rear.inlet[1], rz - rear.t / 2 - 2);
  g.add(inletOut, box(26, 18, 18, mats.chip(), rear.inlet[0], rear.inlet[1], rz + rear.t / 2 + 9));
  for (const dx of [-6, 0, 6]) { const pin = new T.Mesh(new T.CylinderGeometry(1, 1, 3, 10), mats.metal('brass')); pin.rotation.x = Math.PI / 2; pin.position.set(rear.inlet[0] + dx, rear.inlet[1] + (dx ? -2 : 3), rz - rear.t / 2 - 4.5); g.add(pin); }
  // front frame with display window and bosses
  const fr = o.front;
  const frame = plateWithHoles(W, fr.h, fr.t, [{ x: fr.window[2], y: fr.window[3] - (PT + fr.h / 2), w: fr.window[0], h: fr.window[1] }], sheet);
  frame.position.set(0, PT + fr.h / 2, fr.z);
  g.add(mark(frame));
  for (const [x, y] of fr.bosses) {
    const b = new T.Mesh(new T.CylinderGeometry(2.8, 2.8, fr.boss, 18), sheet);
    b.rotation.x = Math.PI / 2; b.position.set(x, y, fr.z + fr.t / 2 + fr.boss / 2); b.castShadow = true; g.add(mark(b));
  }
  for (const z of o.flanges) g.add(mark(box(W, 1.5, 12, sheet, 0, PT + rear.h - 0.75, z)));
  // earth stud with thread
  const [sx, sy, sz] = o.stud;
  const studGeo = new T.CylinderGeometry(2, 2, 12, 24, 1);
  { const uv = studGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 17); uv.needsUpdate = true; }
  const stud = new T.Mesh(studGeo, mats.threaded('steel'));
  stud.position.set(sx, sy + 6, sz); stud.castShadow = true; g.add(stud);
  // earth symbol plate
  const sym = earthSymbolTexture();
  const decal = new T.Mesh(new T.PlaneGeometry(12, 12), new T.MeshStandardMaterial({ map: sym, transparent: true, roughness: 0.6 }));
  decal.rotation.x = -Math.PI / 2; decal.position.set(sx + 12, PT + 0.05, sz); g.add(decal);
  return g;
}

function earthSymbolTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#1F9D55'; x.beginPath(); x.arc(64, 64, 60, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#fff'; x.lineWidth = 9; x.lineCap = 'round';
  x.beginPath(); x.moveTo(64, 22); x.lineTo(64, 66); x.moveTo(34, 66); x.lineTo(94, 66); x.moveTo(44, 82); x.lineTo(84, 82); x.moveTo(54, 98); x.lineTo(74, 98); x.stroke();
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}

function buildPSU(o, mats) {
  const g = new T.Group();
  const [w, h, d] = o.size;
  g.add(box(w, h, d, mats.psu()));
  for (let i = 0; i < 9; i++) g.add(box(4, 0.4, d * 0.7, mats.chip(), -w / 2 + 12 + i * 8, h / 2 + 0.1, 0));
  for (const fx of o.flanges) g.add(box(8, 1.5, d, mats.psu(), fx - o.pos[0], -h / 2 + 0.75, 0));
  g.add(box(5, 12, 22, mats.plastic(0x2e7d32), w / 2 + 2.5, h / 2 - 12, 9));
  const lbl = labelTexture(['POWER SUPPLY 24 V', '150 W  (fictional)'], 256, 96, '#f4f4f4');
  const plane = new T.Mesh(new T.PlaneGeometry(40, 15), new T.MeshStandardMaterial({ map: lbl, roughness: 0.7 }));
  plane.rotation.x = -Math.PI / 2; plane.position.set(-14, h / 2 + 0.3, 8); g.add(plane);
  return g;
}

function buildPCB(o, mats) {
  const g = new T.Group();
  const [w, t, d] = o.size;
  const board = box(w, t, d, mats.pcb()); g.add(board);
  const top = t / 2;
  g.add(box(14, 1.4, 14, mats.chip(), -10, top + 0.7, 0));
  g.add(box(7, 1.1, 5, mats.chip(), 18, top + 0.55, 14), box(7, 1.1, 5, mats.chip(), 28, top + 0.55, 14), box(9, 1.2, 9, mats.chip(), 22, top + 0.6, -20));
  const hs = new T.Group();
  for (let i = 0; i < 7; i++) hs.add(box(1.2, 11, 20, mats.metal('aluminium'), -7 + i * 2.4, 5.5, 0));
  hs.add(box(18, 1.5, 20, mats.metal('aluminium'), 0, 0.75, 0));
  hs.position.set(-36, top, -14); g.add(hs);
  for (const x of [-30, -40]) { const c = new T.Mesh(new T.CylinderGeometry(4, 4, 10, 20), mats.plastic(0x1b3a6b)); c.position.set(x, top + 5, 22); c.castShadow = true; g.add(c); }
  g.add(box(8, 6, 10, mats.ivory(), -48, top + 3, -30)); // J1
  g.add(box(26, 3, 5, mats.ivory(), 0, top + 1.5, 38), box(26, 1, 2, mats.chip(), 0, top + 3.3, 39.5)); // J3
  g.add(box(7, 5, 5, mats.ivory(), 44, top + 2.5, -35)); // J5
  const silk = labelTexture(['MCB-1  rev C', 'J1        J3        J5'], 256, 64, null, '#e8f5ec');
  const s = new T.Mesh(new T.PlaneGeometry(44, 11), new T.MeshBasicMaterial({ map: silk, transparent: true }));
  s.rotation.x = -Math.PI / 2; s.position.set(20, top + 0.02, 28); g.add(s);
  return g;
}

function buildFan(o, mats) {
  const g = new T.Group();
  const [w, h, d] = o.size;
  const frame = plateWithHoles(w, h, d, [{ x: 0, y: 0, r: w * 0.46 }, ...[[-25, -25], [25, -25], [-25, 25], [25, 25]].map(([x, y]) => ({ x, y, r: 1.7 }))], mats.plastic(0x23272c));
  g.add(frame);
  const hub = new T.Mesh(new T.CylinderGeometry(10, 10, d * 0.8, 28), mats.plastic(0x2b3036)); hub.rotation.x = Math.PI / 2; g.add(hub);
  const blades = new T.Group();
  for (let i = 0; i < 7; i++) { const b = box(17, 2, d * 0.5, mats.plastic(0x2f343a)); b.position.set(18, 0, 0); b.rotation.x = 0.5; const p = new T.Group(); p.add(b); p.rotation.z = (i / 7) * Math.PI * 2; blades.add(p); }
  g.add(blades);
  g.userData.blades = blades;
  // airflow arrow on the top edge, pointing out of the device (toward -z)
  const arrow = new T.Group();
  const shaft = new T.Mesh(new T.CylinderGeometry(0.8, 0.8, 9, 10), mats.plastic(0xffffff)); shaft.rotation.x = Math.PI / 2;
  const tip = new T.Mesh(new T.CylinderGeometry(0, 2.2, 4, 12), mats.plastic(0xffffff)); tip.rotation.x = -Math.PI / 2; tip.position.z = -6.4;
  arrow.add(shaft, tip); arrow.position.set(0, h / 2 + 1.2, 0); g.add(arrow);
  return g;
}

function buildDisplay(o, mats) {
  const g = new T.Group();
  const [w, h, d] = o.size;
  g.add(box(w, h, d * 0.6, mats.sheet(), 0, 0, -d * 0.2));
  g.add(box(w - 4, h - 4, d * 0.4, mats.glass(), 0, 0, d * 0.3));
  for (const [x, y] of o.ears) g.add(box(12, 10, 1, mats.sheet(), x, y - o.pos[1], -d / 2 + 0.5));
  return g;
}

function buildBezel(o, mats) {
  const [w, h, d] = o.size;
  const [ww, wh, wx, wy] = o.window;
  const m = plateWithHoles(w, h, d, [{ x: wx, y: wy, w: ww, h: wh }], mats.dark());
  const g = new T.Group(); g.add(m);
  return g;
}

function buildCover(o, mats) {
  const g = new T.Group();
  const [w, h, d] = o.size;
  const t = o.t;
  g.add(box(w, t, d, mats.paint(), 0, h / 2 - t / 2, 0));
  g.add(box(t, h, d, mats.paint(), -w / 2 + t / 2, 0, 0), box(t, h, d, mats.paint(), w / 2 - t / 2, 0, 0));
  for (let i = 0; i < 8; i++) for (const sx of [-1, 1]) g.add(box(0.6, 2, 24, mats.dark(), sx * (w / 2 + 0.05), -h / 2 + 30 + i * 6, -40));
  return g;
}

function curveFrom(points) {
  return new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
}

function buildCable(o, mats) {
  const g = new T.Group();
  const curve = curveFrom(o.points);
  let mat;
  if (o.stripe) {
    const tex = stripeTexture([o.color, o.stripe], true);
    tex.repeat.set(2, 10);
    mat = new T.MeshStandardMaterial({ map: tex, roughness: 0.5 });
  } else mat = new T.MeshStandardMaterial({ color: o.color || '#333', roughness: 0.55 });
  const tube = new T.Mesh(new T.TubeGeometry(curve, 48, o.radius || 1.2, 10, false), mat);
  tube.castShadow = true; g.add(tube);
  if (o.ring) {
    const r = new T.Mesh(extrudeY(ringShape(o.ring.od / 2, o.ring.id / 2), o.ring.t), mats.copper());
    r.position.set(...o.ring.at); r.castShadow = true; g.add(r);
  }
  g.userData.curve = curve;
  return g;
}

function buildRibbon(o) {
  const curve = curveFrom(o.points);
  const N = 40;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t);
    let side = new T.Vector3().crossVectors(tan, UP);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize().multiplyScalar(o.width / 2);
    pos.push(p.x - side.x, p.y - side.y, p.z - side.z, p.x + side.x, p.y + side.y, p.z + side.z);
    uv.push(0, t, 1, t);
    if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: o.color, roughness: 0.45, metalness: 0.2, side: T.DoubleSide }));
  m.castShadow = true;
  const g = new T.Group(); g.add(m);
  g.userData.curve = curve;
  return g;
}

// ---------- Generic models: any product drawn from simple shapes in the library ----------
const DEG = Math.PI / 180;
/** Cross-section of an aluminium extrusion (20 × 20 per cell) with its slots. */
function profileShape(cells) {
  const w = 20, h = 20 * cells, slot = 6.2, depth = 4.2;
  const s = new T.Shape();
  const pts = [];
  // Walk round the outline, cutting a slot in the middle of every 20 mm face.
  const edge = (x0, y0, x1, y1, nx, ny) => {
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.round(len / 20);
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
    for (let i = 0; i < n; i++) {
      const c = i * 20 + 10;
      const a = c - slot / 2, b = c + slot / 2;
      pts.push([x0 + ux * (i * 20), y0 + uy * (i * 20)]);
      pts.push([x0 + ux * a, y0 + uy * a]);
      pts.push([x0 + ux * a - nx * depth, y0 + uy * a - ny * depth]);
      pts.push([x0 + ux * b - nx * depth, y0 + uy * b - ny * depth]);
      pts.push([x0 + ux * b, y0 + uy * b]);
    }
  };
  edge(-w / 2, -h / 2, w / 2, -h / 2, 0, -1);
  edge(w / 2, -h / 2, w / 2, h / 2, 1, 0);
  edge(w / 2, h / 2, -w / 2, h / 2, 0, 1);
  edge(-w / 2, h / 2, -w / 2, -h / 2, -1, 0);
  pts.forEach(([x, y], i) => s[i ? 'lineTo' : 'moveTo'](x, y));
  s.closePath();
  const hole = new T.Path();
  for (let k = 0; k < cells; k++) { const c = new T.Path(); c.absarc(0, -h / 2 + 10 + k * 20, 2.1, 0, Math.PI * 2, true); s.holes.push(c); }
  void hole;
  return s;
}

function buildModel(o, mats) {
  const g = new T.Group();
  const geoCache = new Map();
  const put = (mesh, sh) => {
    mesh.castShadow = true; mesh.receiveShadow = true;
    if (sh.p) mesh.position.set(...sh.p);
    if (sh.r) mesh.rotation.set(sh.r[0] * DEG, sh.r[1] * DEG, sh.r[2] * DEG);
    g.add(mesh);
    return mesh;
  };
  for (const sh of o.shapes || []) {
    const mat = mats.named(sh.m);
    if (sh.t === 'box') put(new T.Mesh(realBoxUV(new T.BoxGeometry(...sh.s), ...sh.s), mat), sh);
    else if (sh.t === 'cyl') {
      const d2 = sh.d2 ?? sh.d;
      put(new T.Mesh(new T.CylinderGeometry(d2 / 2, sh.d / 2, sh.h, sh.seg || 28), mat), sh);
    } else if (sh.t === 'torus') put(new T.Mesh(new T.TorusGeometry(sh.R, sh.tube, 10, 28), mat), sh);
    else if (sh.t === 'profile') {
      const cells = sh.size === '2040' ? 2 : 1;
      const key = `${cells}-${sh.len}`;
      if (!geoCache.has(key)) {
        const geo = new T.ExtrudeGeometry(profileShape(cells), { depth: sh.len, bevelEnabled: false, curveSegments: 10 });
        geo.translate(0, 0, -sh.len / 2);
        geoCache.set(key, realFlatUV(geo));
      }
      const mesh = new T.Mesh(geoCache.get(key), mat);
      // The extrusion runs along z; turn it to the axis the data asks for. "up" says where the 40 mm side points.
      if (sh.axis === 'x') mesh.rotation.set(0, Math.PI / 2, sh.up === 'z' ? Math.PI / 2 : 0);
      else if (sh.axis === 'y') mesh.rotation.set(Math.PI / 2, 0, 0);
      else if (sh.up === 'x') mesh.rotation.set(0, 0, Math.PI / 2);
      put(mesh, { ...sh, r: null });
    } else if (sh.t === 'bar') {
      // A straight bar from a to b with a w × h cross-section (a belt, a rod).
      const a = new T.Vector3(...sh.a), b = new T.Vector3(...sh.b);
      const len = a.distanceTo(b);
      const bw = sh.w || 6, bh = sh.h || 1.6;
      const mesh = new T.Mesh(realBoxUV(new T.BoxGeometry(bw, bh, len), bw, bh, len), mat);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), b.clone().sub(a).normalize());
      mesh.castShadow = true; mesh.receiveShadow = true;
      g.add(mesh);
    } else if (sh.t === 'label') {
      const tex = labelTexture(sh.text, 512, Math.round(512 * (sh.s[1] / sh.s[0])), sh.bg ?? '#ffffff', sh.fg);
      const mesh = new T.Mesh(new T.PlaneGeometry(sh.s[0], sh.s[1]), new T.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
      put(mesh, sh);
    }
  }
  return g;
}

function labelTexture(lines, w = 512, h = 208, bg = '#ffffff', fg = '#111111') {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = '#333'; x.lineWidth = 4; x.strokeRect(2, 2, w - 4, h - 4); }
  x.fillStyle = fg || '#111';
  const fs = Math.floor(h / (lines.length + 1.6));
  lines.forEach((l, i) => { x.font = `${i ? 500 : 800} ${i ? fs * 0.82 : fs}px system-ui, Arial, sans-serif`; x.fillText(l, w * 0.05, fs * 1.15 + i * fs * 1.12); });
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function buildLabel(o) {
  const tex = labelTexture(o.text, 512, 208);
  const m = new T.Mesh(new T.PlaneGeometry(o.size[0], o.size[1]), new T.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
  const n = new T.Vector3(...(o.normal || [0, 0, 1]));
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), n);
  const g = new T.Group(); g.add(m);
  return g;
}

// ---------- Viewer ----------
const THUMB_KINDS = new Set(['model', 'chassis', 'psu', 'pcb', 'fan', 'display', 'bezel', 'cover']);

export function createViewer(container, { app, device, onPick, mode = 'step', hotspots = false, autoRotate = false, preserve = false, insets: insets0 = null } = {}) {
  if (!webglAvailable()) return null;
  const scn = device.scene;
  if (!scn) return null;
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: preserve });
  } catch { return null; }
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.75 : 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', t('3D model of the {device}. Drag to turn, pinch or scroll to zoom.', { device: device.name }));
  canvas.setAttribute('role', 'img');
  canvas.tabIndex = 0;
  container.prepend(canvas);

  const scene = new T.Scene();
  const pmrem = new T.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new T.RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.85;

  const camera = new T.PerspectiveCamera(32, 1, 5, 6000);
  const controls = new T.OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.minDistance = 12; // close enough to read one screw
  controls.maxDistance = 1400;
  controls.screenSpacePanning = true;

  scene.add(new T.HemisphereLight(0xffffff, 0x8a94a3, 0.55));
  const key = new T.DirectionalLight(0xffffff, 1.7);
  key.position.set(220, 420, 260);
  key.castShadow = true;
  key.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -240, right: 240, top: 240, bottom: -240, near: 50, far: 1200 });
  key.shadow.bias = -0.00015;
  key.shadow.normalBias = 0.55; // in millimetres: keeps a screw's own shadow off its own face
  key.shadow.radius = 4;
  scene.add(key);
  const fill = new T.DirectionalLight(0xdfe8ff, 0.5); fill.position.set(-300, 180, -220); scene.add(fill);
  const ground = new T.Mesh(new T.PlaneGeometry(3000, 3000), new T.ShadowMaterial({ opacity: 0.16 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; scene.add(ground);

  const mats = makeMaterials();
  const steps = device.instructions?.steps || [];
  const stepIndex = new Map(steps.map((s, i) => [s.id, i]));
  const root = new T.Group();
  scene.add(root);

  /** items: one per movable thing { obj, node, stepIdx, base, final: {pos, quat}, offset: Vector3, spinAxis, order, partId, label } */
  const items = [];
  const groups = []; // per scene object: { obj, nodes: [...], stepIdx, partId, labelEl }

  for (const o of scn.objects) {
    const r = o.code ? resolveCode(app.index, o.code) : null;
    const part = r?.part || null;
    const sIdx = o.base ? -1 : stepIndex.has(o.step) ? stepIndex.get(o.step) : -1;
    const entry = { obj: o, nodes: [], stepIdx: sIdx, part, base: !!o.base };
    const tag = (node) => { node.traverse((c) => { c.userData.pickId = o.id; }); node.userData.pickId = o.id; };
    if (o.kind === 'fastener' && part) {
      const dir = new T.Vector3(...o.dir).normalize();
      const q = new T.Quaternion().setFromUnitVectors(DOWN, dir);
      for (const at of o.at) {
        const node = buildFastener(part, mats);
        node.quaternion.copy(q);
        node.position.set(...at);
        tag(node);
        root.add(node);
        const off = dir.clone().multiplyScalar(-(o.from || 40));
        items.push({ node, entry, final: { pos: node.position.clone(), quat: node.quaternion.clone() }, offset: off, spin: dir.clone(), turns: Math.min(4, (o.from || 40) / 12), order: o.order || 0 });
        entry.nodes.push(node);
      }
    } else {
      let node;
      if (o.kind === 'chassis') node = buildChassis(o, mats);
      else if (o.kind === 'psu') node = buildPSU(o, mats);
      else if (o.kind === 'pcb') node = buildPCB(o, mats);
      else if (o.kind === 'fan') node = buildFan(o, mats);
      else if (o.kind === 'display') node = buildDisplay(o, mats);
      else if (o.kind === 'bezel') node = buildBezel(o, mats);
      else if (o.kind === 'cover') node = buildCover(o, mats);
      else if (o.kind === 'cable') node = buildCable(o, mats);
      else if (o.kind === 'ribbon') node = buildRibbon(o);
      else if (o.kind === 'label') node = buildLabel(o);
      else if (o.kind === 'tie') node = new T.Group();
      else if (o.kind === 'model') node = buildModel(o, mats);
      else continue;
      if (o.pos && !['cable', 'ribbon', 'tie'].includes(o.kind)) node.position.set(...o.pos);
      tag(node);
      root.add(node);
      entry.nodes.push(node);
      const off = new T.Vector3(...(Array.isArray(o.from) ? o.from : [0, o.from || 0, 0]));
      items.push({ node, entry, final: { pos: node.position.clone(), quat: node.quaternion.clone() }, offset: off, order: o.order || 0 });
      if (o.kind === 'fan') entry.blades = node.userData.blades;
    }
    groups.push(entry);
  }
  // Cable ties: small rings around the nearest cable, square to it.
  for (const entry of groups.filter((e) => e.obj.kind === 'tie')) {
    const curves = groups.filter((e) => e.nodes[0]?.userData.curve).map((e) => e.nodes[0].userData.curve);
    const parent = entry.nodes[0];
    for (const at of entry.obj.at) {
      const p = new T.Vector3(...at);
      let best = null, bt = 0, bd = Infinity;
      for (const c of curves) for (let i = 0; i <= 60; i++) { const q = c.getPoint(i / 60); const dd = q.distanceToSquared(p); if (dd < bd) { bd = dd; best = c; bt = i / 60; } }
      const ring = new T.Mesh(new T.TorusGeometry(2.4, 0.55, 8, 20), mats.ivory());
      if (best) { const tan = best.getTangent(bt); ring.position.copy(best.getPoint(bt)); ring.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), tan.normalize()); } else ring.position.copy(p);
      ring.userData.pickId = entry.obj.id;
      parent.add(ring);
    }
  }

  // Size the light, the shadows and the zoom limits to the product: a laser frame is much bigger than a console.
  root.updateMatrixWorld(true);
  const sceneSphere = new T.Box3().setFromObject(root).getBoundingSphere(new T.Sphere());
  {
    const R = Math.max(240, sceneSphere.radius * 1.05);
    Object.assign(key.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 10, far: R * 2 + 1400 });
    key.shadow.camera.updateProjectionMatrix();
    key.position.copy(sceneSphere.center).add(new T.Vector3(220, 420, 260).normalize().multiplyScalar(Math.max(547, R + 420)));
    key.target.position.copy(sceneSphere.center);
    scene.add(key.target);
    controls.maxDistance = Math.max(1400, sceneSphere.radius * 7);
    camera.far = Math.max(6000, sceneSphere.radius * 16);
  }

  // Per-object highlight materials (clone on first highlight).
  const highlightOn = (entry, on, level = 1) => {
    if (on && level <= 0) on = false;
    for (const n of entry.nodes) n.traverse((c) => {
      if (!c.isMesh || !c.material || !('emissive' in c.material)) return;
      if (on && !c.userData.ownMat) { c.material = c.material.clone(); c.userData.ownMat = true; c.userData.baseEmissive = c.material.emissive.getHex(); c.userData.baseEI = c.material.emissiveIntensity; }
      if (!c.userData.ownMat) return;
      if (on) { c.material.emissive.setHex(0x2f6bff); c.material.emissiveIntensity = (entry.obj.kind === 'fastener' || entry.obj.kind === 'tie' ? 0.55 : 0.12) * level; }
      else { c.material.emissive.setHex(c.userData.baseEmissive); c.material.emissiveIntensity = c.userData.baseEI; }
    });
  };
  const ghostOn = (entry, on) => {
    for (const n of entry.nodes) n.traverse((c) => {
      if (!c.isMesh || !c.material) return;
      if (on && !c.userData.ghostMat) { c.userData.solidMat = c.material; c.userData.ghostMat = new T.MeshBasicMaterial({ color: 0x7f8ea3, transparent: true, opacity: 0.12, depthWrite: false }); }
      if (c.userData.ghostMat) c.material = on ? c.userData.ghostMat : c.userData.solidMat;
      c.castShadow = !on;
    });
  };

  // ---------- Labels ----------
  const labelLayer = document.createElement('div');
  if (hotspots) labelLayer.className = 'vhots'; else labelLayer.setAttribute('aria-hidden', 'true');
  container.append(labelLayer);
  let labels = [];
  const setLabels = (entries) => {
    labelLayer.innerHTML = '';
    const list = entries.filter((e) => e.part);
    if (hotspots) list.sort((a, b) => (a.obj.order || 0) - (b.obj.order || 0));
    labels = list.map((e, i) => {
      let el;
      const n = e.obj.kind === 'fastener' ? e.obj.at.length : 1;
      if (hotspots) {
        // Numbered spots in the order the parts go in: 1 is where to start.
        el = document.createElement('button');
        el.type = 'button';
        el.className = `vhot${i === 0 ? ' start' : ''}`;
        el.textContent = String(i + 1);
        el.setAttribute('aria-label', `${i + 1}. ${n > 1 ? `${n} × ` : ''}${e.part.name}`);
        el.addEventListener('click', (ev) => { ev.stopPropagation(); onPick?.(e.part, e); });
      } else {
        el = document.createElement('div');
        el.className = 'vlabel';
        el.textContent = e.obj.kind === 'fastener' ? `${n}× ${sizeLabel(e.part) || e.part.id}` : e.part.name.split(',')[0];
      }
      labelLayer.append(el);
      const center = new T.Vector3();
      if (e.obj.kind === 'fastener') {
        const dir = new T.Vector3(...e.obj.dir).normalize();
        // Numbered spots sit on the first screw (where to start); plain labels in the middle of the group.
        if (hotspots) center.set(...e.obj.at[0]);
        else { e.obj.at.forEach((a) => center.add(new T.Vector3(...a))); center.multiplyScalar(1 / e.obj.at.length); }
        center.addScaledVector(dir, -8);
      }
      else if (e.obj.pos) center.set(...e.obj.pos);
      else if (e.obj.points) center.set(...e.obj.points[Math.floor(e.obj.points.length / 2)]);
      return { el, center, entry: e };
    });
  };
  // ---------- Code tags, instance rings, leader lines and dimensions ----------
  // One layer over the canvas: a tag carries a part's code and size, a ring marks another place of
  // the same part, a leader line joins the two, and dimension lines annotate a part on its own.
  const over = document.createElement('div');
  over.className = 'vover';
  over.setAttribute('aria-hidden', 'true');
  const lead = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  lead.setAttribute('class', 'vlead');
  over.append(lead);
  container.append(over);
  let tags = [];      // { el, anchor: Vector3, leader: boolean, node: the place it names, if one }
  let rings = [];     // { el, anchor: Vector3 }
  let dimLines = [];  // { el, kind: 'axial' | 'across' | 'name', ... }: marks described on the part's own axis
  let dimPlace = null; // the one place the dimension marks belong to
  let codeTags = false;
  let compactTags = false; // the tags of this overlay have dropped their size line to fit
  let viewWas = '';        // what the tags pointed at, and where, the last time they were placed
  let settleTags = false;  // seat the tags anew on the next frame
  let restTimer = 0;
  let leadWas = '';
  let flags = new Map(); // partId -> 'critical' | 'warning': the integrity check's own colours

  const clearOverlay = () => {
    for (const x of [...tags, ...rings, ...dimLines]) x.el.remove();
    tags = []; rings = []; dimLines = []; dimPlace = null;
    compactTags = false; viewWas = ''; settleTags = false;
    clearTimeout(restTimer);
    lead.replaceChildren();
    leadWas = '';
  };
  const sevClass = (partId) => { const s = flags.get(partId); return s === 'critical' ? ' bad' : s === 'warning' ? ' warn' : ''; };
  const makeTag = (part, anchor, { leader = false, count = '', node = null } = {}) => {
    const el = document.createElement('div');
    el.className = `vtag${sevClass(part.id)}${leader ? ' led' : ''}`;
    const b = document.createElement('b'); b.dir = 'ltr'; b.textContent = part.id; el.append(b);
    const size = sizeLabel(part);
    if (size) { const s = document.createElement('span'); s.dir = 'ltr'; s.textContent = size; el.append(s); }
    if (count) { const c = document.createElement('em'); c.textContent = count; el.append(c); }
    over.append(el);
    tags.push({ el, anchor, leader, node, partId: part.id });
  };
  const makeRing = (anchor, count, partId) => {
    const el = document.createElement('div');
    el.className = `vring${sevClass(partId)}`;
    el.textContent = count;
    over.append(el);
    rings.push({ el, anchor });
  };
  const centreOf = (node) => new T.Box3().setFromObject(node).getCenter(new T.Vector3());
  /** The separate places of one scene object: its nodes, or, for cable ties, the rings inside its one node. */
  const placesOf = (e) => (e.obj.kind === 'tie' && e.nodes[0]?.children.length ? e.nodes[0].children : e.nodes);

  /**
   * The head and how it is driven, from the part's own record: "Button head" / "Hex socket 2 mm".
   * A size that is only a number is a key size, so the drive is named with it and it cannot be
   * read as a height. A size that names its own drive (PH1, T10) stands alone.
   */
  const headName = (sp) => {
    const size = sp.driveSize || '';
    // The size is kept whole and left-to-right inside right-to-left text ("2 mm", not "mm 2").
    const whole = size ? `\u2068${size}\u2069` : '';
    const drive = !size || /^\d/.test(size) ? [DRIVES[sp.drive]?.label, whole].filter(Boolean).join(' ') : whole;
    return [HEADS[sp.head]?.label, drive].filter(Boolean);
  };

  /**
   * Dimension marks for one part, from its own record: a value the record does not carry is left out.
   * Each mark is described on the part's own axis (y = 0 at the bearing face, the tip toward -y);
   * where it lands on screen is worked out on every frame, so it is right from any side.
   *   axial  - a length along the axis, drawn beside the part
   *   across - a diameter, drawn across the part as it is seen, just past one of its ends
   *   name   - the head, named on a leader line: its height comes from the standard, not from the record
   */
  const buildDims = (part, place) => {
    const sp = part.spec || {};
    const mm = (v) => t('{n} mm', { n: v });
    const add = (kind, lines, o) => {
      const text = [].concat(lines).filter(Boolean);
      if (!text.length) return;
      const el = document.createElement('div');
      el.className = `vdim${kind === 'name' ? ' nm' : ''}`;
      el.dir = 'auto';
      el.dataset.dim = String(dimLines.length);
      text.forEach((line, i) => { const x = document.createElement(i ? 'span' : 'b'); x.textContent = line; el.append(x); });
      over.append(el);
      dimLines.push({ el, kind, ...o });
    };
    const d = sp.d;
    const thread = sp.thread || (d != null ? `M${d}` : '');
    if (part.category === 'screw') {
      const { dk, k } = headDims(sp.head, d || 3);
      const sunk = sp.head === 'countersunk';
      if (sp.length != null) add('axial', sp.lengthLabel || mm(sp.length), { y0: -sp.length, y1: 0, r: dk / 2, side: 1 });
      if (d != null) add('across', thread, { y: -(sp.length ?? 6), r: d / 2, end: -1 });
      if (sp.head) add('name', headName(sp), { y: sunk ? -k / 2 : k / 2, top: sunk ? 0 : k, r: sunk ? (dk + d) / 4 : dk / 2, side: -1 });
    } else if (part.category === 'nut') {
      const n = nutDims(d || 3, sp.variant);
      const R = (sp.af || n.af) / Math.sqrt(3);
      if (sp.m != null) add('axial', mm(sp.m), { y0: 0, y1: sp.m, r: R, side: 1 });
      if (d != null) add('across', thread, { y: sp.m ?? n.m, r: d / 2, rim: R, end: 1 });
    } else if (part.category === 'washer') {
      const wd = washerDims(d || 3, sp.variant);
      if (sp.t != null) add('axial', mm(sp.t), { y0: 0, y1: sp.t, r: (sp.od ?? wd.od) / 2, side: 1 });
      if (sp.od != null) add('across', mm(sp.od), { y: sp.t ?? wd.t, r: sp.od / 2, end: 1 });
    } else if (part.category === 'standoff') {
      const R = (sp.af || 5.5) / Math.sqrt(3);
      const male = sp.gender !== 'F-F' && sp.maleLength != null ? sp.maleLength : null;
      if (sp.length != null) add('axial', mm(sp.length), { y0: 0, y1: sp.length, r: R, side: 1 });
      if (male != null) add('axial', mm(male), { y0: -male, y1: 0, r: R, side: -1 });
      if (d != null) add('across', thread, male != null ? { y: -male, r: d / 2, end: -1 } : { y: sp.length ?? 10, r: d / 2, rim: R, end: 1 });
    }
    dimPlace = dimLines.length ? place : null;
  };

  const v = new T.Vector3();
  /** Where a world point lands on screen, and whether it is in front of the camera. */
  const toScreen = (p, w, h) => { v.copy(p).project(camera); return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, on: v.z <= 1 }; };
  /** The free area: what the page's own panels leave, less the strip the tool buttons stand in. */
  const band = () => {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    const rtl = document.documentElement.dir === 'rtl';
    const end = insets.end || 56;
    return { x0: rtl ? end : 8, x1: rtl ? w - 8 : w - end, y0: insets.top + 6, y1: h - insets.bottom - 6, w, h };
  };
  /** Is a label of this half-size, centred here, whole inside the free area and clear of everything already placed? */
  const clear = (x, y, hw, hh, placed, b, gap = 4) => x - hw >= b.x0 && x + hw <= b.x1 && y - hh >= b.y0 && y + hh <= b.y1
    && !placed.some((q) => Math.abs(q.x - x) < q.hw + hw + gap && Math.abs(q.y - y) < q.hh + hh + gap);
  /**
   * The clear place nearest to where a label wants to be, looked for over the whole free area, so
   * the answer never depends on luck: either a place where the label overlaps nothing, or null when
   * the free area truly has no room left for it. `worse` marks places to take only if nothing else is clear.
   */
  const nearestClear = (x, y, hw, hh, placed, b, gap = 4, worse = null) => {
    if (b.x1 - b.x0 < 2 * hw || b.y1 - b.y0 < 2 * hh) return null;
    const STEP = 8;
    const run = (lo, hi) => { const out = []; for (let v = lo; v < hi; v += STEP) out.push(v); out.push(hi); return out; };
    const xs = run(b.x0 + hw, b.x1 - hw), ys = run(b.y0 + hh, b.y1 - hh);
    let best = null, bestD = Infinity, bestWorse = false;
    for (const gy of ys) for (const gx of xs) {
      let d = (gx - x) ** 2 + (gy - y) ** 2;
      if (d >= bestD) continue;
      if (!clear(gx, gy, hw, hh, placed, b, gap)) continue;
      const bad = !!(worse && worse(gx, gy));
      if (bad) { d += 1e7; if (d >= bestD) continue; }
      best = { x: gx, y: gy }; bestD = d; bestWorse = bad;
    }
    if (!best) return null;
    // The grid is coarse: slide the last few pixels toward the wanted place, so the label moves smoothly with the part.
    const ok = (px, py) => clear(px, py, hw, hh, placed, b, gap) && (bestWorse || !(worse && worse(px, py)));
    for (let k = 0; k < STEP && Math.abs(best.x - x) >= 1 && ok(best.x + Math.sign(x - best.x), best.y); k++) best.x += Math.sign(x - best.x);
    for (let k = 0; k < STEP && Math.abs(best.y - y) >= 1 && ok(best.x, best.y + Math.sign(y - best.y)); k++) best.y += Math.sign(y - best.y);
    return best;
  };
  /** Does the line from (fx, fy) to (ex, ey) pass through a box given by its middle and half-size? */
  const lineHitsBox = ({ fx, fy, ex, ey }, b, pad = 2) => {
    let t0 = 0, t1 = 1;
    const dx = ex - fx, dy = ey - fy;
    for (const [p, q] of [[-dx, fx - (b.x - b.hw - pad)], [dx, b.x + b.hw + pad - fx], [-dy, fy - (b.y - b.hh - pad)], [dy, b.y + b.hh + pad - fy]]) {
      if (p === 0) { if (q < 0) return false; continue; }
      const k = q / p;
      if (p < 0) { if (k > t1) return false; if (k > t0) t0 = k; } else { if (k < t0) return false; if (k < t1) t1 = k; }
    }
    return t0 <= t1;
  };
  /** Do two lines cross? */
  const linesCross = (a, b) => {
    const side = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
    return side(a.fx, a.fy, a.ex, a.ey, b.fx, b.fy) !== side(a.fx, a.fy, a.ex, a.ey, b.ex, b.ey)
      && side(b.fx, b.fy, b.ex, b.ey, a.fx, a.fy) !== side(b.fx, b.fy, b.ex, b.ey, a.ex, a.ey);
  };
  /** The box a place covers on screen. */
  const screenBox = (node, w, h) => {
    const bx = new T.Box3().setFromObject(node);
    if (bx.isEmpty()) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const s = toScreen(new T.Vector3(i & 1 ? bx.max.x : bx.min.x, i & 2 ? bx.max.y : bx.min.y, i & 4 ? bx.max.z : bx.min.z), w, h);
      if (!s.on) return null;
      x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
    }
    return { x0, y0, x1, y1 };
  };
  const placeOverlay = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    lead.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const draw = [];
    const r = (n) => Math.round(n * 10) / 10;
    const bb = band();
    const rtl = document.documentElement.dir === 'rtl';
    // The numbered spots are down already: a tag never covers one.
    const spots = labels.filter((l) => l.el.style.display !== 'none').map((l) => {
      const half = Math.max(17, (l.el.offsetWidth || 34) / 2);
      return { x: parseFloat(l.el.style.left) || 0, y: parseFloat(l.el.style.top) || 0, hw: half + 3, hh: Math.max(17, (l.el.offsetHeight || 34) / 2) + 3, r: half, partId: l.entry.part.id };
    });
    // A label's size is measured once and kept: a hidden label would measure as nothing, and reading
    // sizes every frame makes the browser lay the page out again each time. A tag has two sizes: whole,
    // and compact (the size line left out).
    const sizeOf = (it, small = false) => {
      if (!it.sz || it.szW !== w) {
        const el = it.el, shown = el.style.display, was = el.classList.contains('compact');
        el.style.display = '';
        el.classList.remove('compact');
        const full = { hw: el.offsetWidth / 2, hh: el.offsetHeight / 2 };
        el.classList.add('compact');
        const less = { hw: el.offsetWidth / 2, hh: el.offsetHeight / 2 };
        el.classList.toggle('compact', was);
        el.style.display = shown;
        if (!full.hw || !full.hh) return { hw: 38, hh: small ? 13 : 20 };   // not laid out yet: a careful guess, never kept
        it.sz = { full, less }; it.szW = w;
      }
      return small ? it.sz.less : it.sz.full;
    };
    // A ring marks another place of the picked part. It stays on that place: where it would not be
    // whole and clear there it is left out, never slid onto somewhere it does not belong.
    const ringSeats = [];
    for (const ring of rings) {
      const s = toScreen(ring.anchor, w, h);
      const { hw, hh } = sizeOf(ring);
      ring.seat = null;
      if (!s.on || s.x <= bb.x0 || s.x >= bb.x1 || s.y <= bb.y0 || s.y >= bb.y1) continue;
      // Kept whole by moving it less than half its own size, so it still stands on its place.
      const x = Math.max(bb.x0 + hw, Math.min(bb.x1 - hw, s.x)), y = Math.max(bb.y0 + hh, Math.min(bb.y1 - hh, s.y));
      if (!clear(x, y, hw, hh, spots.concat(ringSeats), bb)) continue;
      ring.seat = { x, y, hw, hh };
      ringSeats.push(ring.seat);
    }
    // A tag may also stand in the strip the tool buttons are in, below the buttons: on a small phone
    // that strip is a third of the width. The buttons themselves are one more thing to keep clear of.
    // (Rings and dimension marks keep to the narrower area.)
    const strip = insets.end || 56;
    const tb = insets.endBottom ? { ...bb, x0: 8, x1: w - 8 } : bb;
    const buttons = insets.endBottom ? [{ x: rtl ? strip / 2 : w - strip / 2, y: insets.endBottom / 2, hw: strip / 2, hh: insets.endBottom / 2 }] : [];
    /**
     * What a code tag points at. Where its part carries a numbered spot, that spot: the number is
     * the part's own mark, so "3" and its code read as one, also where two parts share a place
     * (a washer under a screw head) and their spots stand side by side. Else the part itself.
     */
    const aimOf = (tag) => {
      const own = focused ? null : spots.find((q) => q.partId === tag.partId) || null;
      if (own) return { x: own.x, y: own.y, on: true, own };
      return { ...toScreen(tag.anchor, w, h), own: null };
    };
    /** The line from a part, or from the rim of its numbered spot, to the nearest edge of its tag. */
    const lineTo = (s, at) => {
      let fx = s.x, fy = s.y;
      if (s.own) { const d = Math.hypot(at.x - s.x, at.y - s.y) || 1; fx = s.x + ((at.x - s.x) / d) * (s.own.r + 1); fy = s.y + ((at.y - s.y) / d) * (s.own.r + 1); }
      return { fx, fy, ex: Math.max(at.x - at.hw, Math.min(at.x + at.hw, fx)), ey: Math.max(at.y - at.hh, Math.min(at.y + at.hh, fy)) };
    };
    /** Would that line run behind the number of another part? */
    const crossesSpot = (s, at) => {
      const { fx, fy, ex, ey } = lineTo(s, at);
      const dx = ex - fx, dy = ey - fy, len2 = dx * dx + dy * dy;
      return spots.some((q) => {
        if (q === s.own) return false;
        const k = len2 ? Math.max(0, Math.min(1, ((q.x - fx) * dx + (q.y - fy) * dy) / len2)) : 0;
        return Math.hypot(fx + dx * k - q.x, fy + dy * k - q.y) < q.r;
      });
    };
    /** Would a tag here tangle with the tags already seated: its line behind one of them or across its line, or the tag on that line? */
    const tangles = (s, at, seated) => {
      const ln = lineTo(s, at);
      return seated.some((o) => lineHitsBox(ln, o.at) || lineHitsBox(o.line, at) || linesCross(ln, o.line));
    };
    /**
     * The places to try around what a tag points at, with the tag's size and that thing's box. The
     * place the tag had a moment ago comes first: a tag stays where it is, beside its number, until
     * that place is taken, so it does not hop about while the view turns. Then the places nearest first.
     */
    const around = (tag, s, small, fresh) => {
      const { hw, hh } = sizeOf(tag, small);
      const box = s.own ? { x0: s.x - s.own.r, y0: s.y - s.own.r, x1: s.x + s.own.r, y1: s.y + s.own.r }
        : (tag.node && screenBox(tag.node, w, h)) || { x0: s.x - 10, y0: s.y - 10, x1: s.x + 10, y1: s.y + 10 };
      const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, rx = (box.x1 - box.x0) / 2;
      const mid = (tb.x0 + tb.x1) / 2;
      // Lean away from the middle of the free area when the part is off to one side; else toward the reading end.
      const sx = Math.abs(cx - mid) > 40 ? Math.sign(cx - mid) : (rtl ? -1 : 1);
      const lean = Math.min(rx, 44) + 14;
      const onPart = (px, py) => px + hw > box.x0 && px - hw < box.x1 && py + hh > box.y0 && py - hh < box.y1;
      const pts = [];
      const k = fresh ? null : tag.keep;
      if (k && k.small === small && !onPart(s.x + k.dx, s.y + k.dy)) pts.push({ x: s.x + k.dx, y: s.y + k.dy, near: true, kept: true });
      for (const off of [14, 38, 64, 92]) for (const [x, y] of [
        [cx + sx * lean, box.y0 - off - hh], [cx - sx * lean, box.y0 - off - hh],
        [cx + sx * lean, box.y1 + off + hh], [cx - sx * lean, box.y1 + off + hh],
        [cx + sx * (rx + off + hw), cy], [cx - sx * (rx + off + hw), cy],
      ]) pts.push({ x, y, near: off <= 38 });
      return { hw, hh, onPart, pts, cx, cy };
    };
    /**
     * Where one leader tag goes: the first of those places that is clear and whose line runs behind
     * no other number and tangles with no other tag; else the clear place nearest to what it points
     * at, anywhere in the free area, untangled if there is one; else null.
     */
    const seat = (s, a, placed, gap, seated) => {
      const { hw, hh } = a;
      const messy = (px, py) => { const at = { x: px, y: py, hw, hh }; return crossesSpot(s, at) || tangles(s, at, seated); };
      for (const c of a.pts) if (clear(c.x, c.y, hw, hh, placed, tb, gap) && !messy(c.x, c.y)) return { x: c.x, y: c.y, hw, hh, near: c.near };
      const near = nearestClear(a.cx, a.cy, hw, hh, placed, tb, gap, (px, py) => a.onPart(px, py) || messy(px, py));
      return near ? { ...near, hw, hh, near: false } : null;
    };
    /**
     * Seat every leader tag around what is already down, or say how many could not be seated.
     * `fresh` forgets where the tags were. Nothing is drawn yet.
     */
    const seatAll = (small, fixed, gap = 4, fresh = false) => {
      const placed = fixed.slice(), seats = new Map(), seated = [];
      let failed = 0;
      const todo = [];
      for (const tag of tags) {
        const s = aimOf(tag);
        if (!s.on) continue;
        const a = around(tag, s, small, fresh);
        const free = (c) => clear(c.x, c.y, a.hw, a.hh, fixed, tb, gap);
        todo.push({ tag, s, a, stays: a.pts[0]?.kept && free(a.pts[0]) ? 1 : 0, open: a.pts.filter((c) => !c.kept && free(c)).length });
      }
      // First the tags that can stay where they are; then the tag with the fewest places to choose
      // from, so another does not take its only good one.
      todo.sort((p, q) => q.stays - p.stays || p.open - q.open);
      for (const { tag, s, a } of todo) {
        const at = seat(s, a, placed, gap, seated);
        if (at) { placed.push(at); seats.set(tag, { s, at }); seated.push({ at, line: lineTo(s, at) }); } else failed++;
      }
      return { seats, failed };
    };
    const fixed = spots.concat(ringSeats, buttons);
    // While the view moves, each tag keeps its place beside its number and the tags stay whole or
    // compact, so nothing hops or flickers. Once the view has been still for a moment, and at once
    // when a number appears or goes, the tags are seated anew with nothing remembered: the same
    // view always ends in the same picture, however it was reached.
    const aims = tags.map((tag) => { const s = aimOf(tag); return s.on ? `${Math.round(s.x)},${Math.round(s.y)}` : '-'; }).join(' ');
    const view = `${spots.map((q) => q.partId).join(' ')}|${aims}|${Math.round(tb.x0)},${Math.round(tb.y0)},${Math.round(tb.x1)},${Math.round(tb.y1)}`;
    if (view !== viewWas) {
      if (view.split('|')[0] !== viewWas.split('|')[0]) settleTags = true;
      viewWas = view;
      clearTimeout(restTimer);
      if (tags.length) restTimer = setTimeout(() => { settleTags = true; dirty = true; }, 350);
    }
    const anew = settleTags;
    settleTags = false;
    if (anew) compactTags = false;
    // Whole tags while they all fit. Where the free area is too small for that (a small phone, a tall
    // card), every tag drops its size line and they are seated again. They go back to whole only
    // when there is room to spare, so they do not flicker between the two as the view turns.
    // Tags that stay where they were must not cost another tag its place: if one is left without, they are all seated anew.
    const laid = (small) => { const l = seatAll(small, fixed, 4, anew); if (!l.failed || anew) return l; const again = seatAll(small, fixed, 4, true); return again.failed < l.failed ? again : l; };
    let lay = compactTags && seatAll(false, fixed, 14, true).failed ? null : laid(false);
    compactTags = !lay || lay.failed > 0;
    if (compactTags) lay = laid(true);
    // The part picked for a close-up always keeps its tag: it is seated before the rings, and a ring it would cover gives way.
    if (lay.failed && focused && ringSeats.length) {
      lay = seatAll(compactTags, spots.concat(buttons), 4, true);
      for (const ring of rings) if (ring.seat && [...lay.seats.values()].some(({ at }) => Math.abs(at.x - ring.seat.x) < at.hw + ring.seat.hw + 4 && Math.abs(at.y - ring.seat.y) < at.hh + ring.seat.hh + 4)) ring.seat = null;
    }
    for (const tag of tags) {
      tag.el.classList.toggle('compact', compactTags);
      let got = lay.seats.get(tag);
      if (!got && focused) {
        // No room at all (the free area is smaller than the tag): as near its part as it can be kept on screen.
        const s = aimOf(tag);
        if (s.on) { const { hw, hh } = sizeOf(tag, compactTags); got = { s, at: { x: Math.max(bb.x0 + hw, Math.min(bb.x1 - hw, s.x)), y: Math.max(bb.y0 + hh, Math.min(bb.y1 - hh, s.y - 40)), hw, hh } }; }
      }
      // A tag with no clear place is left out, not laid over another tag or a numbered spot.
      tag.el.style.display = got ? '' : 'none';
      tag.keep = got && got.at.near ? { dx: got.at.x - got.s.x, dy: got.at.y - got.s.y, small: compactTags } : null;
      if (!got) continue;
      const { s, at } = got;
      tag.el.style.left = `${r(at.x)}px`;
      tag.el.style.top = `${r(at.y)}px`;
      const { fx, fy, ex, ey } = lineTo(s, at);
      if (Math.hypot(ex - fx, ey - fy) > 3) draw.push(`<path d="M${r(fx)} ${r(fy)}L${r(ex)} ${r(ey)}" class="ld"/>`);
      if (!s.own) draw.push(`<circle cx="${r(fx)}" cy="${r(fy)}" r="4" class="ldot"/>`);
    }
    for (const ring of rings) {
      ring.el.style.display = ring.seat ? '' : 'none';
      if (!ring.seat) continue;
      ring.el.style.left = `${r(ring.seat.x)}px`;
      ring.el.style.top = `${r(ring.seat.y)}px`;
    }
    if (dimLines.length && dimPlace) {
      const mw = dimPlace.matrixWorld;
      const O = (y) => new T.Vector3(0, y, 0).applyMatrix4(mw);              // a point on the part's own axis
      const axisW = new T.Vector3(0, 1, 0).transformDirection(mw);            // along the part, from the tip to the head
      const viewW = camera.position.clone().sub(O(0)).normalize();
      const acrossW = new T.Vector3().crossVectors(axisW, viewW);             // across the part, as it is seen right now
      const sin = acrossW.length();                                           // 1 from the side, 0 looking down the axis
      const cos = Math.abs(axisW.dot(viewW));
      if (sin < 1e-3) acrossW.set(1, 0, 0).applyQuaternion(camera.quaternion); else acrossW.normalize();
      const S = (p) => toScreen(p, w, h);
      const c = S(O(0)), c1 = S(O(0).add(acrossW)), cu = S(O(1));
      let nx = c1.x - c.x, ny = c1.y - c.y;
      const npx = Math.hypot(nx, ny) || 1;                                     // pixels per millimetre across the part
      nx /= npx; ny /= npx;
      // The part's axis on screen, from tip to head; straight up when it points at the eye.
      let ux = cu.x - c.x, uy = cu.y - c.y;
      const ul = Math.hypot(ux, uy);
      if (ul > 0.05 * npx) { ux /= ul; uy /= ul; } else { ux = -ny; uy = nx; if (uy > 0) { ux = -ux; uy = -uy; } }
      // The side the main length goes on: under the part, or, for a part standing upright, away from the tool buttons.
      const s0 = Math.abs(ny) > 0.3 ? (ny > 0 ? 1 : -1) : ((nx < 0) !== rtl ? 1 : -1);
      const boxes = [];
      const clampBox = (x, y, hw, hh) => ({ x: Math.max(bb.x0 + hw, Math.min(bb.x1 - hw, x)), y: Math.max(bb.y0 + hh, Math.min(bb.y1 - hh, y)), hw, hh });
      const hit = (p, q) => Math.abs(p.x - q.x) < p.hw + q.hw + 4 && Math.abs(p.y - q.y) < p.hh + q.hh + 4;
      const out = (dx, dy, hw, hh) => 7 + Math.abs(dx) * hw + Math.abs(dy) * hh;   // from a line to the middle of a label beside it
      dimLines.forEach((dm, k) => {
        const hw = (dm.el.offsetWidth || 60) / 2, hh = (dm.el.offsetHeight || 20) / 2;
        let ok = true, lx = 0, ly = 0, dx = 0, dy = 0, from = null;
        if (dm.kind === 'axial') {
          const A = S(O(dm.y0)), B = S(O(dm.y1));
          // Seen nearly end-on a length cannot be shown: better no mark than one that misleads.
          ok = A.on && B.on && sin > 0.3;
          if (ok) {
            dx = nx * s0 * dm.side; dy = ny * s0 * dm.side;
            const off = dm.r * npx + 14;
            const a2 = { x: A.x + dx * off, y: A.y + dy * off }, b2 = { x: B.x + dx * off, y: B.y + dy * off };
            draw.push(`<path d="M${r(A.x + dx * (off - 11))} ${r(A.y + dy * (off - 11))}L${r(a2.x)} ${r(a2.y)}M${r(B.x + dx * (off - 11))} ${r(B.y + dy * (off - 11))}L${r(b2.x)} ${r(b2.y)}" class="dx"/>`);
            draw.push(`<path data-dl="${k}" d="M${r(a2.x)} ${r(a2.y)}L${r(b2.x)} ${r(b2.y)}M${r(a2.x - dx * 5)} ${r(a2.y - dy * 5)}L${r(a2.x + dx * 5)} ${r(a2.y + dy * 5)}M${r(b2.x - dx * 5)} ${r(b2.y - dy * 5)}L${r(b2.x + dx * 5)} ${r(b2.y + dy * 5)}" class="dl"/>`);
            lx = (a2.x + b2.x) / 2 + dx * out(dx, dy, hw, hh); ly = (a2.y + b2.y) / 2 + dy * out(dx, dy, hw, hh);
          }
        } else if (dm.kind === 'across') {
          const C0 = O(dm.y);
          const E1 = S(C0.clone().addScaledVector(acrossW, dm.r)), E2 = S(C0.clone().addScaledVector(acrossW, -dm.r));
          ok = E1.on && E2.on && Math.hypot(E2.x - E1.x, E2.y - E1.y) >= 6;
          if (ok) {
            // Just past that end of the part, along its axis as it is seen.
            dx = ux * dm.end; dy = uy * dm.end;
            const shift = (dm.rim ?? dm.r) * npx * cos + 13;
            const e1 = { x: E1.x + dx * shift, y: E1.y + dy * shift }, e2 = { x: E2.x + dx * shift, y: E2.y + dy * shift };
            draw.push(`<path d="M${r(E1.x + dx * 3)} ${r(E1.y + dy * 3)}L${r(e1.x)} ${r(e1.y)}M${r(E2.x + dx * 3)} ${r(E2.y + dy * 3)}L${r(e2.x)} ${r(e2.y)}" class="dx"/>`);
            draw.push(`<path data-dl="${k}" d="M${r(e1.x)} ${r(e1.y)}L${r(e2.x)} ${r(e2.y)}M${r(e1.x - dx * 5)} ${r(e1.y - dy * 5)}L${r(e1.x + dx * 5)} ${r(e1.y + dy * 5)}M${r(e2.x - dx * 5)} ${r(e2.y - dy * 5)}L${r(e2.x + dx * 5)} ${r(e2.y + dy * 5)}" class="dl"/>`);
            lx = (e1.x + e2.x) / 2 + dx * out(dx, dy, hw, hh); ly = (e1.y + e2.y) / 2 + dy * out(dx, dy, hw, hh);
          }
        } else {
          // The head's name goes where a wide label fits: past the top of the head when the part stands
          // upright on screen, beside the head (across from the length) when it lies flat.
          const beyond = Math.abs(uy) >= Math.abs(ux) || sin <= 0.3;
          if (beyond) { dx = ux; dy = uy; from = S(O(dm.top)); }
          else { dx = -nx * s0; dy = -ny * s0; from = S(O(dm.y).addScaledVector(acrossW, -dm.r * s0)); }
          ok = from.on;
          const reach = 20 + (beyond ? dm.r * npx * cos : 0);
          lx = from.x + dx * (reach + out(dx, dy, hw, hh) - 7); ly = from.y + dy * (reach + out(dx, dy, hw, hh) - 7);
        }
        dm.el.style.display = ok ? '' : 'none';
        if (!ok) return;
        // Beside its own mark; pushed further out, then sideways, only to stay clear of the other labels.
        let box = clampBox(lx, ly, hw, hh);
        for (let i = 0; i < 10 && boxes.some((q) => hit(box, q)); i++) box = clampBox(box.x + dx * 8, box.y + dy * 8, hw, hh);
        for (let i = 0; i < 10 && boxes.some((q) => hit(box, q)); i++) box = clampBox(box.x - dy * 10, box.y + dx * 10, hw, hh);
        boxes.push(box);
        dm.el.style.left = `${r(box.x)}px`;
        dm.el.style.top = `${r(box.y)}px`;
        if (from) {
          const ex = Math.max(box.x - hw, Math.min(box.x + hw, from.x)), ey = Math.max(box.y - hh, Math.min(box.y + hh, from.y));
          if (Math.hypot(ex - from.x, ey - from.y) > 3) draw.push(`<path data-ld="${k}" d="M${r(from.x)} ${r(from.y)}L${r(ex)} ${r(ey)}" class="ld"/>`);
          draw.push(`<circle cx="${r(from.x)}" cy="${r(from.y)}" r="3.5" class="ldot"/>`);
        }
      });
    }
    // Only touch the DOM when the drawing actually changed: this runs on every rendered frame.
    const svg = draw.join('');
    if (svg !== leadWas) { lead.innerHTML = svg; leadWas = svg; }
  };

  const placeLabels = () => {
    const w = container.clientWidth, h = container.clientHeight;
    const placed = [];
    const since = anim ? performance.now() - anim.t0 : 0;
    for (const l of labels) {
      v.copy(l.center).project(camera);
      let x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
      // While the parts fly in, each number appears when its part has landed.
      const waiting = holdLabels || (anim && (anim.doneAt?.get(l.entry) ?? anim.end) > since);
      const hidden = v.z > 1 || focused || waiting || y > h - insets.bottom + 8 || y < insets.top - 8;
      l.el.style.display = hidden ? 'none' : '';
      if (hidden) continue;
      const lw = l.el.offsetWidth || 90;
      // Nudge labels apart so two never cover each other.
      for (let k = 0; k < 6; k++) {
        const clash = placed.find((p) => Math.abs(p.y - y) < 24 && Math.abs(p.x - x) < (p.w + lw) / 2 + 4);
        if (!clash) break;
        y = clash.y + (y >= clash.y ? 26 : -26);
      }
      placed.push({ x, y, w: lw });
      l.el.style.left = `${x}px`;
      l.el.style.top = `${y}px`;
    }
  };

  // ---------- State ----------
  let current = mode === 'overview' ? Infinity : 0;
  let focused = null; // entries shown alone, close up
  let focusPred = null;
  let focusNode = null; // the one place the camera flew to
  let inspecting = null; // partId shown on its own with its dimensions
  let turn = null; // { node }: a fastener turning about its own axis while it is shown alone
  const hiddenKids = []; // places hidden inside a node that holds several, while one of them is shown alone
  const restoreKids = () => { for (const k of hiddenKids) k.visible = true; hiddenKids.length = 0; };
  let holdLabels = false;
  let playTimer = 0;
  let fade = null; // { t0, entries }: the step's highlight fading out after the parts have landed
  let insets = { top: insets0?.top || 0, bottom: insets0?.bottom || 0, end: insets0?.end || 0, endBottom: insets0?.endBottom || 0 }; // px covered by the page's own panels and buttons
  const TURN_SPEED = 0.8;
  controls.autoRotateSpeed = TURN_SPEED;
  const spin = (on) => { controls.autoRotateSpeed = TURN_SPEED; controls.autoRotate = !!on && !reduce && current === Infinity; dirty = true; };
  // A hand on the model stops whatever was turning by itself.
  controls.addEventListener('start', () => { if (controls.autoRotate) controls.autoRotate = false; turn = null; });
  let exploded = false;
  let ghost = false;
  let anim = null;
  let camAnim = null;
  let dirty = true;
  let raf = 0;
  let running = true;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  /** The enclosure's walls are see-through inside a step so the work can be seen; one object can be asked for solid. */
  const applyWalls = (solid = null) => {
    for (const e of groups) {
      const wm = e.nodes[0]?.userData.wallMat;
      if (!wm) continue;
      const xr = current !== Infinity && e !== solid;
      wm.transparent = xr; wm.opacity = xr ? 0.2 : 1; wm.depthWrite = !xr; wm.needsUpdate = true;
    }
  };
  /** The plain backdrop behind a part shown alone: white, black and clear parts all stand out on it. */
  const stage = (on) => {
    container.classList.toggle('alone', !!on);
    if (on) container.style.setProperty('--stage-y', `${Math.round((insets.top + (container.clientHeight || 0) - insets.bottom) / 2)}px`);
  };

  const applyVisibility = () => {
    focused = null;
    fade = null;
    turn = null;
    restoreKids();
    stage(false);
    for (const e of groups) {
      const visible = e.base || e.stepIdx <= current || ghost;
      const isGhost = !e.base && e.stepIdx > current && ghost;
      for (const n of e.nodes) n.visible = visible;
      ghostOn(e, isGhost);
      highlightOn(e, current !== Infinity && e.stepIdx === current);
    }
    for (const it of items) {
      const pos = it.final.pos.clone();
      if (exploded && current === Infinity && !it.entry.base) pos.add(it.offset.clone().multiplyScalar(0.9));
      it.node.position.copy(pos);
      it.node.quaternion.copy(it.final.quat);
    }
    applyWalls();
    setLabels(current === Infinity ? [] : groups.filter((e) => e.stepIdx === current));
    rebuildOverlay();
    dirty = true;
  };

  /** Tags for the step's parts, or, once a part is picked, that part's tag, rings and leader line. */
  function rebuildOverlay() {
    if (inspecting) return; // the dimension marks own the layer
    clearOverlay();
    root.updateMatrixWorld(true);
    if (focused) {
      const part = focused.find((e) => e.part)?.part;
      const nodes = focused.flatMap((e) => placesOf(e));
      if (!part) return;
      nodes.forEach((node, i) => {
        const count = nodes.length > 1 ? t('{k} of {n}', { k: i + 1, n: nodes.length }) : '';
        if (node === focusNode || nodes.length === 1) makeTag(part, centreOf(node), { leader: true, count, node });
        else makeRing(centreOf(node), count, part.id);
      });
      return;
    }
    // Codes belong to a step. Over the whole product they would be a pile of twenty or more tags.
    if (!codeTags || current === Infinity) return;
    // One tag per part of the step, on one real place of it and joined to it by a line: a tag in
    // the middle of four screws names none of them.
    const seen = new Set();
    for (const e of groups) {
      if (e.stepIdx !== current || !e.part || seen.has(e.part.id)) continue;
      const place = placesOf(e)[0];
      if (!place) continue;
      seen.add(e.part.id);
      makeTag(e.part, centreOf(place), { leader: true });
    }
  }

  // ---------- Framing ----------
  // The page may cover the top and bottom of the view with its own panels: the model is framed in what is left.
  const visFrac = () => { const h = container.clientHeight || 1; return Math.min(1, Math.max(0.3, (h - insets.top - insets.bottom) / h)); };
  const applyOffset = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    const dy = Math.round((insets.bottom - insets.top) / 2);
    if (dy) camera.setViewOffset(w, h, 0, dy, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };
  /** Corners of every visible mesh of these nodes, in world space. */
  const cornersOf = (nodes) => {
    const pts = [];
    const b = new T.Box3();
    for (const n of nodes) {
      if (!n.visible) continue;
      n.traverseVisible((c) => {
        if (!c.isMesh || !c.geometry) return;
        if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
        b.copy(c.geometry.boundingBox);
        for (let i = 0; i < 8; i++) pts.push(new T.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(c.matrixWorld));
      });
    }
    return pts;
  };
  /** Where to aim and how far back along dir the camera must be for all these points to fit the visible part of the view. */
  const fitPoints = (pts, dir, cam, { frac = 1, margin = 1.12, minR = 0 } = {}) => {
    const fw = dir.clone().negate().normalize();
    let up = new T.Vector3(0, 1, 0);
    if (Math.abs(fw.dot(up)) > 0.98) up = new T.Vector3(0, 0, -1);
    const rt = new T.Vector3().crossVectors(fw, up).normalize();
    const uv = new T.Vector3().crossVectors(rt, fw).normalize();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of pts) {
      const x = p.dot(rt), y = p.dot(uv), z = p.dot(fw);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const center = rt.clone().multiplyScalar((x0 + x1) / 2).addScaledVector(uv, (y0 + y1) / 2).addScaledVector(fw, (z0 + z1) / 2);
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    const tv = (tan * frac) / margin, th = (tan * cam.aspect) / margin;
    const q = new T.Vector3();
    let d = minR / Math.min(tv, th);
    for (const p of pts) {
      q.copy(p).sub(center);
      const z = q.dot(fw);
      d = Math.max(d, Math.abs(q.dot(rt)) / th - z, Math.abs(q.dot(uv)) / tv - z);
    }
    return { center, dist: d };
  };
  const clampDist = (d) => Math.min(controls.maxDistance * 0.98, Math.max(controls.minDistance + 10, d));

  // Frame the parts of the current step (or the whole device) from the direction given in the data.
  const fitted = (camDef) => {
    const def = camDef || scn.overview;
    const focus = current === Infinity ? groups : groups.filter((e) => e.stepIdx === current);
    root.updateMatrixWorld(true);
    const pts = cornersOf(focus.flatMap((e) => e.nodes));
    if (!pts.length) return def;
    const dir = new T.Vector3(...def.pos).sub(new T.Vector3(...def.target)).normalize();
    const { center, dist } = fitPoints(pts, dir, camera, current === Infinity ? { frac: visFrac(), minR: 120 } : { frac: visFrac(), margin: hotspots ? 1.3 : 1.12, minR: hotspots ? 85 : 55 });
    return { pos: center.clone().addScaledVector(dir, clampDist(dist)).toArray(), target: center.toArray() };
  };

  const flyTo = (camDef, instant = false) => {
    const pos = new T.Vector3(...(camDef?.pos || scn.overview.pos));
    const tgt = new T.Vector3(...(camDef?.target || scn.overview.target));
    if (instant || reduce) { camera.position.copy(pos); controls.target.copy(tgt); controls.update(); dirty = true; return; }
    camAnim = { t0: performance.now(), dur: 900, p0: camera.position.clone(), t0v: controls.target.clone(), p1: pos, t1: tgt };
  };

  const playStep = () => {
    holdLabels = false;
    dirty = true;
    if (current === Infinity || reduce) return;
    const its = items.filter((it) => it.entry.stepIdx === current).sort((a, b) => a.order - b.order);
    if (!its.length) return;
    fade = null;
    for (const e of groups) if (e.stepIdx === current) highlightOn(e, true);
    const orders = [...new Set(its.map((i) => i.order))];
    const t0 = performance.now();
    const per = 850, gap = 220;
    anim = { t0, its: its.map((it) => {
      const oi = orders.indexOf(it.order);
      const sameOrder = its.filter((x) => x.order === it.order);
      const k = sameOrder.indexOf(it);
      return { it, start: oi * (per + 150) + k * 90, dur: per };
    }) };
    anim.end = Math.max(...anim.its.map((a) => a.start + a.dur)) + gap;
    anim.doneAt = new Map();
    for (const a of anim.its) anim.doneAt.set(a.it.entry, Math.max(anim.doneAt.get(a.it.entry) || 0, a.start + a.dur));
    for (const a of anim.its) { a.it.node.position.copy(a.it.final.pos).add(a.it.offset); }
  };

  const tick = (now) => {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    if (camAnim) {
      const k = Math.min(1, (now - camAnim.t0) / camAnim.dur);
      const e = ease(k);
      camera.position.lerpVectors(camAnim.p0, camAnim.p1, e);
      controls.target.lerpVectors(camAnim.t0v, camAnim.t1, e);
      if (k >= 1) camAnim = null;
      dirty = true;
    }
    if (controls.update()) dirty = true;
    if (turn) { turn.node.rotateY(Math.min(0.05, ((now - (turn.at || now)) / 1000) * 0.55)); turn.at = now; dirty = true; }
    if (anim) {
      const el = now - anim.t0;
      for (const a of anim.its) {
        const k = Math.max(0, Math.min(1, (el - a.start) / a.dur));
        const e = easeOut(k);
        a.it.node.position.copy(a.it.final.pos).addScaledVector(a.it.offset, 1 - e);
        a.it.node.quaternion.copy(a.it.final.quat);
        if (a.it.spin && k < 1) {
          const qs = new T.Quaternion().setFromAxisAngle(a.it.spin, (1 - e) * a.it.turns * Math.PI * 2);
          a.it.node.quaternion.premultiply(qs);
        }
      }
      if (el > anim.end) {
        anim = null;
        for (const it of items) if (it.entry.stepIdx === current) { it.node.position.copy(it.final.pos); it.node.quaternion.copy(it.final.quat); }
        if (hotspots && !focused) fade = { t0: now, entries: groups.filter((e) => e.stepIdx === current) };
      }
      dirty = true;
    }
    if (fade) {
      const k = Math.min(1, (now - fade.t0) / 1400);
      for (const e of fade.entries) highlightOn(e, k < 1, 1 - easeOut(k));
      if (k >= 1) fade = null;
      dirty = true;
    }
    if (current === Infinity && !exploded && !reduce) for (const e of groups) if (e.blades) { e.blades.rotation.z -= 0.22; dirty = true; }
    if (dirty) { renderer.render(scene, camera); placeLabels(); placeOverlay(); dirty = false; }
  };

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.9 ? 44 : 32;
    applyOffset();
    camera.updateProjectionMatrix();
    dirty = true;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  // ---------- Picking ----------
  const ray = new T.Raycaster();
  const ndc = new T.Vector2();
  const tip = document.createElement('div');
  tip.className = 'vtip hidden';
  container.append(tip);
  const pick = (ev) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(root.children, true).filter((h) => isVisible(h.object) && h.object.material !== h.object.userData.ghostMat && !(h.object.userData.xray && current !== Infinity));
    const hit = hits[0];
    if (!hit) return null;
    const id = hit.object.userData.pickId;
    const entry = groups.find((g) => g.obj.id === id);
    if (!entry) return null;
    const places = placesOf(entry);
    let node = null;
    for (let o = hit.object; o && !node; o = o.parent) if (places.includes(o)) node = o;
    return { entry, node, x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const isVisible = (o) => { while (o) { if (!o.visible) return false; o = o.parent; } return true; };
  const showTip = (p) => {
    if (!p) { tip.classList.add('hidden'); return; }
    const name = p.entry.part ? p.entry.part.name : p.entry.obj.label || p.entry.obj.id;
    tip.innerHTML = '';
    const a = document.createElement('div'); a.textContent = name;
    tip.append(a);
    if (p.entry.part) { const c = document.createElement('div'); c.className = 'c'; c.textContent = p.entry.part.id + (p.entry.stepIdx >= 0 ? ` · ${t('step {n}', { n: p.entry.stepIdx + 1 })}` : ''); tip.append(c); }
    tip.style.left = `${p.x}px`; tip.style.top = `${p.y}px`;
    tip.classList.remove('hidden');
  };
  let down = null;
  let hoverT = 0;
  let lastTap = { t: 0, x: 0, y: 0 };
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
    down = null;
    // Two taps in the same spot zoom in; the second one is not a pick.
    const now = performance.now();
    if (now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 28) {
      lastTap = { t: 0, x: 0, y: 0 };
      showTip(null);
      api.zoomBy(0.62);
      return;
    }
    lastTap = { t: now, x: e.clientX, y: e.clientY };
    const p = pick(e);
    showTip(p);
    if (p?.entry.part) onPick?.(p.entry.part, p.entry, p.node);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || down) return;
    const now = performance.now();
    if (now - hoverT < 70) return;
    hoverT = now;
    const p = pick(e);
    canvas.style.cursor = p?.entry.part ? 'pointer' : '';
    showTip(p);
  });
  canvas.addEventListener('pointerleave', () => showTip(null));

  const onVis = () => {
    if (document.hidden) { running = false; cancelAnimationFrame(raf); }
    else if (!running) { running = true; dirty = true; raf = requestAnimationFrame(tick); }
  };
  document.addEventListener('visibilitychange', onVis);

  /**
   * Show one part close up: the camera flies to one place of it and stops when that one fills about
   * a third of the view. Everything else turns to glass; the other places keep a ring and a count.
   * A part can be fitted in more than one step: the places of the step on screen come first (or of
   * the step whose place the worker tapped), and "k of n" counts only those.
   */
  const focusOn = (pred, hint = null) => {
    const shown = (e) => e.base || e.stepIdx <= current;
    const list = groups.filter((e) => shown(e) && pred(e));
    if (!list.length) return false;
    const wantStep = hint?.entry && list.includes(hint.entry) ? hint.entry.stepIdx : current;
    const here = list.filter((e) => e.stepIdx === wantStep);
    const own = here.length ? here : list;
    clearTimeout(playTimer); // a fly-in still waiting to start would pull the part out of the close-up
    restoreKids();
    stage(false);
    inspecting = null;
    turn = null;
    ground.visible = true;
    anim = null;
    fade = null;
    holdLabels = false;
    for (const it of items) { it.node.position.copy(it.final.pos); it.node.quaternion.copy(it.final.quat); }
    for (const e of groups) {
      const mine = own.includes(e);
      for (const n of e.nodes) n.visible = shown(e);
      ghostOn(e, !mine && shown(e));
      highlightOn(e, false);
    }
    applyWalls();
    focused = own;
    focusPred = pred;
    spin(false);
    root.updateMatrixWorld(true);
    const nodes = own.flatMap((e) => placesOf(e));
    // The place that was tapped; else the one the hint's object starts with; else the nearest to the eye.
    focusNode = hint?.node && nodes.includes(hint.node) ? hint.node
      : hint?.entry && own.includes(hint.entry) ? placesOf(hint.entry)[0]
        : nodes.reduce((best, n) => (centreOf(n).distanceTo(camera.position) < centreOf(best).distanceTo(camera.position) ? n : best), nodes[0]);
    // margin 3: the part fills about a third of what the panels leave visible.
    const { center, dist } = fitPoints(cornersOf([focusNode]), dir0(), camera, { frac: visFrac(), margin: 3, minR: 3 });
    flyTo({ pos: center.clone().addScaledVector(dir0(), clampDist(dist)).toArray(), target: center.toArray() });
    rebuildOverlay();
    dirty = true;
    return true;
  };
  const dir0 = () => camera.position.clone().sub(controls.target).normalize();
  /** How much smaller than the free area the part must be drawn for its labels to fit beside it. */
  const labelMargin = () => {
    const b = band();
    const room = Math.min(Math.max(80, b.y1 - b.y0), Math.max(80, b.x1 - b.x0));
    return Math.min(3.4, Math.max(1.3, room / Math.max(56, room - 2 * 92)));
  };
  /**
   * From where to look at a part shown alone. A screw or standoff is seen from the side, a little
   * from its head, so its length can be read; a nut or washer is seen on its face. The eye swings
   * the short way round from where it already is.
   */
  const viewDirFor = (e, place) => {
    const cur = dir0();
    if (e.obj.kind !== 'fastener') return cur;
    const axis = new T.Vector3(0, 1, 0).transformDirection(place.matrixWorld); // from the tip to the head
    let side = cur.clone().addScaledVector(axis, -cur.dot(axis));
    if (side.lengthSq() < 0.04) side = new T.Vector3(0, 1, 0).cross(axis);
    if (side.lengthSq() < 0.04) side = new T.Vector3(1, 0, 0).cross(axis);
    side.normalize();
    const flat = e.part.category === 'nut' || e.part.category === 'washer';
    return side.multiplyScalar(flat ? 0.55 : 0.9).addScaledVector(axis, flat ? 0.84 : 0.42).normalize();
  };

  /**
   * The part on its own, large, with the dimensions its record carries. One place of it is shown,
   * and nothing else. A fastener turns slowly about its own axis, so its marks stay still and every
   * side of it comes round; anything else is walked around.
   */
  const inspectOn = (partId, { keepView = false } = {}) => {
    const list = groups.filter((e) => e.part?.id === partId);
    const all = list.flatMap((e) => placesOf(e));
    // The place the worker was looking at, if it is one of this part's; else its first place.
    const place = all.includes(focusNode) ? focusNode : all[0];
    if (!place) return false;
    const entry = list.find((e) => placesOf(e).includes(place));
    clearTimeout(playTimer);
    anim = null;
    fade = null;
    holdLabels = false;
    restoreKids();
    if (!keepView) for (const it of items) { it.node.position.copy(it.final.pos); it.node.quaternion.copy(it.final.quat); }
    for (const e of groups) { for (const n of e.nodes) n.visible = false; ghostOn(e, false); highlightOn(e, false); }
    for (let o = place; o && o !== root; o = o.parent) o.visible = true;
    if (place.parent && place.parent !== root) for (const sib of place.parent.children) if (sib !== place && sib.visible) { sib.visible = false; hiddenKids.push(sib); }
    applyWalls(entry); // a wall that is see-through in the product is solid when it is the thing being looked at
    ground.visible = false;
    focused = list;
    focusPred = null;
    focusNode = place;
    inspecting = partId;
    setLabels([]);
    clearOverlay();
    stage(true);
    root.updateMatrixWorld(true);
    const dir = keepView ? dir0() : viewDirFor(entry, place);
    // Large, but with room left for the dimension labels beside it.
    const { center, dist } = fitPoints(cornersOf([place]), dir, camera, { frac: visFrac(), margin: labelMargin(), minR: 2 });
    flyTo({ pos: center.clone().addScaledVector(dir, clampDist(dist)).toArray(), target: center.toArray() });
    buildDims(entry.part, place);
    // With "reduce motion" nothing turns.
    const own = entry.obj.kind === 'fastener';
    if (!keepView) {
      turn = own && !reduce ? { node: place } : null;
      controls.autoRotate = !own && !reduce;
      controls.autoRotateSpeed = 0.55;
    }
    dirty = true;
    return true;
  };

  applyVisibility();
  flyTo(fitted(current === Infinity ? scn.overview : scn.cameras?.[steps[0]?.id]), true);
  spin(autoRotate);
  raf = requestAnimationFrame(tick);

  const api = {
    /** Fly to a part (by id) or a scene object (by its id) and show it alone. */
    focus(partId, hint = null) { return focusOn((e) => e.part?.id === partId || e.obj.id === partId, hint); },
    /** Is this part drawn in the 3D model at all? */
    has(partId) { return groups.some((e) => e.part?.id === partId && placesOf(e).length > 0); },
    clearFocus() {
      if (!focused) return;
      focusPred = null;
      focusNode = null;
      inspecting = null;
      ground.visible = true;
      applyVisibility();
      flyTo(fitted(current === Infinity ? scn.overview : scn.cameras?.[steps[current]?.id] || scn.overview));
      spin(autoRotate);
    },
    get focused() { return !!focused; },
    /** Show this part on its own, large and turning, with its recorded dimensions. */
    inspect(partId) { return inspectOn(partId); },
    get inspecting() { return inspecting; },
    /** Back from the inspect view to the part in its place. */
    endInspect() {
      const id = inspecting;
      if (!id) return;
      const place = focusNode;
      inspecting = null;
      ground.visible = true;
      controls.autoRotate = false;
      // Back to the same place it was lifted from.
      focusOn((e) => e.part?.id === id, { entry: groups.find((e) => placesOf(e).includes(place)), node: place });
    },
    /** A code tag on every part of the current step at once. */
    setCodeTags(on) { codeTags = !!on; rebuildOverlay(); dirty = true; },
    get codeTags() { return codeTags; },
    /** What the integrity check found, per part: its tag and ring take the warning colours. */
    setFlags(map) { flags = map instanceof Map ? map : new Map(Object.entries(map || {})); rebuildOverlay(); dirty = true; },
    /** Zoom in (k < 1) or out (k > 1) about the point the camera looks at. */
    zoomBy(k) {
      // A zoom asked for while the camera is still flying lands the flight first, so it is not undone.
      if (camAnim) { camera.position.copy(camAnim.p1); controls.target.copy(camAnim.t1); camAnim = null; }
      const dir = camera.position.clone().sub(controls.target);
      const want = Math.min(controls.maxDistance, Math.max(controls.minDistance, dir.length() * k));
      camera.position.copy(controls.target).addScaledVector(dir.normalize(), want);
      controls.update();
      dirty = true;
    },
    setAutoRotate(on) { autoRotate = on; spin(on); },
    /** A picture of what is on screen now (for product cards), at most maxWidth pixels wide. */
    capture(type = 'image/webp', quality = 0.86, maxWidth = 0) {
      renderer.render(scene, camera);
      if (!maxWidth || canvas.width <= maxWidth) return canvas.toDataURL(type, quality);
      const c2 = document.createElement('canvas');
      c2.width = maxWidth;
      c2.height = Math.round((canvas.height * maxWidth) / canvas.width);
      c2.getContext('2d').drawImage(canvas, 0, 0, c2.width, c2.height);
      return c2.toDataURL(type, quality);
    },
    setStep(stepId, { animate = true, instantCamera = false } = {}) {
      showTip(null);
      current = stepId == null ? Infinity : stepIndex.get(stepId) ?? 0;
      anim = null;
      focusPred = null;
      focusNode = null;
      inspecting = null;
      ground.visible = true;
      clearTimeout(playTimer);
      holdLabels = animate && !reduce && current !== Infinity;
      applyVisibility();
      spin(autoRotate);
      flyTo(fitted(current === Infinity ? scn.overview : scn.cameras?.[stepId] || scn.overview), instantCamera);
      if (animate) playTimer = setTimeout(playStep, instantCamera ? 50 : 450);
    },
    /** Keep the model clear of the page's own panels and buttons (px from each edge of the view). */
    setInsets(top = 0, bottom = 0, { refit = true, end = insets.end, endBottom = insets.endBottom } = {}) {
      const big = Math.abs(insets.top - top) > 24 || Math.abs(insets.bottom - bottom) > 24;
      if (Math.abs(insets.top - top) < 2 && Math.abs(insets.bottom - bottom) < 2 && insets.end === end && insets.endBottom === endBottom) { dirty = true; return; }
      insets = { top, bottom, end, endBottom };
      applyOffset();
      dirty = true;
      if (!refit || !big) return;
      if (inspecting) inspectOn(inspecting, { keepView: true });
      else if (focused && focusPred) focusOn(focusPred, { entry: groups.find((e) => placesOf(e).includes(focusNode)), node: focusNode });
      else if (!focused) flyTo(fitted(current === Infinity ? scn.overview : scn.cameras?.[steps[current]?.id] || scn.overview));
    },
    /** 3D pictures of single parts on a clear background, for part lists: Map(partId -> PNG data URL). */
    thumbnails({ width = 168, height = 120 } = {}) {
      const out = new Map();
      const dpr = renderer.getPixelRatio();
      const W = Math.round(width * dpr), H = Math.round(height * dpr);
      if (canvas.width < W || canvas.height < H) return out;
      const v4 = () => ({ x: 0, y: 0, z: 0, w: 0, copy(o) { this.x = o.x; this.y = o.y; this.z = o.z; this.w = o.w; return this; } });
      const vp = renderer.getViewport(v4()), sc = renderer.getScissor(v4()), scOn = renderer.getScissorTest();
      const vis = new Map();
      root.traverse((o) => vis.set(o, o.visible));
      const groundOn = ground.visible;
      ground.visible = false;
      const cam = new T.PerspectiveCamera(30, width / height, 1, 20000);
      const dir = new T.Vector3(0.62, 0.55, 1).normalize();
      const pic = document.createElement('canvas');
      pic.width = W; pic.height = H;
      const g2 = pic.getContext('2d');
      renderer.setScissorTest(true);
      renderer.setViewport(0, 0, width, height);
      renderer.setScissor(0, 0, width, height);
      try {
        for (const e of groups) {
          if (!e.part || out.has(e.part.id) || !THUMB_KINDS.has(e.obj.kind)) continue;
          for (const g of groups) for (const n of g.nodes) n.visible = g === e;
          ghostOn(e, false);
          highlightOn(e, false);
          for (const it of items) if (it.entry === e) { it.node.position.copy(it.final.pos); it.node.quaternion.copy(it.final.quat); }
          root.updateMatrixWorld(true);
          const pts = cornersOf(e.nodes);
          if (!pts.length) continue;
          const { center: c, dist: d } = fitPoints(pts, dir, cam, { margin: 1.1, minR: 3 });
          cam.position.copy(c).addScaledVector(dir, d);
          cam.near = Math.max(0.5, d / 40);
          cam.far = d * 4 + 600;
          cam.lookAt(c);
          cam.updateProjectionMatrix();
          renderer.render(scene, cam);
          g2.clearRect(0, 0, W, H);
          g2.drawImage(canvas, 0, canvas.height - H, W, H, 0, 0, W, H);
          out.set(e.part.id, pic.toDataURL('image/png'));
        }
      } finally {
        renderer.setScissorTest(scOn);
        renderer.setScissor(sc.x, sc.y, sc.z, sc.w);
        renderer.setViewport(vp.x, vp.y, vp.z, vp.w);
        for (const [o, on] of vis) o.visible = on;
        ground.visible = groundOn;
        if (focused) { const f = focused; for (const e of groups) ghostOn(e, !f.includes(e) && (e.base || e.stepIdx <= current)); } else applyVisibility();
        renderer.render(scene, camera);
      }
      return out;
    },
    play: playStep,
    setExploded(on) { exploded = on; applyVisibility(); if (current === Infinity) flyTo(fitted(scn.overview)); },
    setGhost(on) { ghost = on; applyVisibility(); },
    resetView() { flyTo(fitted(current === Infinity ? scn.overview : scn.cameras?.[steps[current]?.id] || scn.overview)); },
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      clearTimeout(playTimer);
      clearTimeout(restTimer);
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      controls.dispose();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        for (const m of ms) { m.map?.dispose(); m.normalMap?.dispose(); m.roughnessMap?.dispose(); m.dispose(); }
        if (o.userData.ghostMat) o.userData.ghostMat.dispose();
      });
      for (const t of mats.tex.values()) t.dispose();
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      canvas.remove(); labelLayer.remove(); over.remove(); tip.remove();
    },
  };
  return api;
}
