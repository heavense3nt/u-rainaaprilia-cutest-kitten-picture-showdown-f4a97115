// Cutest Kitten Picture Showdown — entry #376
// A fully procedural kitten portrait: every pixel is drawn by this file
// with plain Node.js (no dependencies, no network, no external images).
// Deterministic: fixed seed, no clock, no randomness from the environment,
// so two runs produce a byte-identical PNG.
// Output: /output/entry.png — 1024 x 1024 PNG, well under 1 MiB.

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const W = 1024;
export const H = 1024;

// ---------------------------------------------------------------------------
// Deterministic PRNG (mulberry32, fixed seed). No Math.random anywhere.
// ---------------------------------------------------------------------------
let rngState = 20261202;
function rnd(): number {
  rngState |= 0;
  rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function rr(a: number, b: number): number {
  return a + (b - a) * rnd();
}
function pick<T>(arr: T[]): T {
  return arr[Math.floor(rnd() * arr.length)];
}

// ---------------------------------------------------------------------------
// Canvas: an RGBA buffer with alpha-blend drawing primitives.
// ---------------------------------------------------------------------------
type RGB = [number, number, number];

const px = new Uint8Array(W * H * 4);

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function setPx(x: number, y: number, r: number, g: number, b: number, a: number): void {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= W || iy >= H) return;
  const o = (iy * W + ix) * 4;
  const inv = 1 - a;
  px[o] = clamp255(r * a + px[o] * inv);
  px[o + 1] = clamp255(g * a + px[o + 1] * inv);
  px[o + 2] = clamp255(b * a + px[o + 2] * inv);
  px[o + 3] = 255;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function mix3(c1: RGB, c2: RGB, t: number): RGB {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}
function shade(c: RGB, f: number): RGB {
  return [clamp255(c[0] * f), clamp255(c[1] * f), clamp255(c[2] * f)];
}

// Filled ellipse with a soft 1.5px anti-aliased edge.
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1): void {
  const x0 = Math.max(0, Math.floor(cx - rx - 2));
  const x1 = Math.min(W - 1, Math.ceil(cx + rx + 2));
  const y0 = Math.max(0, Math.floor(cy - ry - 2));
  const y1 = Math.min(H - 1, Math.ceil(cy + ry + 2));
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - cy) / ry;
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const d = dx * dx + dy * dy;
      if (d >= 1.09) continue;
      const edge = d <= 1 ? 1 : 1 - (d - 1) / 0.09;
      setPx(x, y, c[0], c[1], c[2], a * edge);
    }
  }
}

function circle(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  ellipse(cx, cy, r, r, c, a);
}

// Ellipse outline (ring) with thickness t.
function ellipseRing(cx: number, cy: number, rx: number, ry: number, t: number, c: RGB, a = 1): void {
  const x0 = Math.max(0, Math.floor(cx - rx - t - 2));
  const x1 = Math.min(W - 1, Math.ceil(cx + rx + t + 2));
  const y0 = Math.max(0, Math.floor(cy - ry - t - 2));
  const y1 = Math.min(H - 1, Math.ceil(cy + ry + t + 2));
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - cy) / ry;
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1 - t / rx || d > 1 + t / rx) continue;
      const edge = 1 - Math.min(1, Math.abs(d - 1) / (t / rx)) * 0.5;
      setPx(x, y, c[0], c[1], c[2], a * Math.max(0.3, edge));
    }
  }
}

// Filled polygon (even-odd scanline fill) with soft edge via 2x supersample.
function poly(points: Array<[number, number]>, c: RGB, a = 1): void {
  let minX = W;
  let maxX = 0;
  let minY = H;
  let maxY = 0;
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const x0 = Math.max(0, Math.floor(minX));
  const x1 = Math.min(W - 1, Math.ceil(maxX));
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(H - 1, Math.ceil(maxY));
  const inside = (x: number, y: number): boolean => {
    let ins = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i];
      const [xj, yj] = points[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
    }
    return ins;
  };
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let hits = 0;
      if (inside(x + 0.25, y + 0.25)) hits++;
      if (inside(x + 0.75, y + 0.25)) hits++;
      if (inside(x + 0.25, y + 0.75)) hits++;
      if (inside(x + 0.75, y + 0.75)) hits++;
      if (hits > 0) setPx(x, y, c[0], c[1], c[2], a * (hits / 4));
    }
  }
}

// Thick line as a chain of circles (round caps).
function thickLine(x1: number, y1: number, x2: number, y2: number, w: number, c: RGB, a = 1): void {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(1, Math.ceil(len / (w * 0.4)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    circle(lerp(x1, x2, t), lerp(y1, y2, t), w / 2, c, a);
  }
}

// Quadratic bezier sampled as thick line segments.
function curve(x1: number, y1: number, cx: number, cy: number, x2: number, y2: number, w: number, c: RGB, a = 1): void {
  const steps = 24;
  let px0 = x1;
  let py0 = y1;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const x = mt * mt * x1 + 2 * mt * t * cx + t * t * x2;
    const y = mt * mt * y1 + 2 * mt * t * cy + t * t * y2;
    thickLine(px0, py0, x, y, w, c, a);
    px0 = x;
    py0 = y;
  }
}

// Arc of a circle (angles in radians), drawn as a thick line.
function arc(cx: number, cy: number, r: number, a0: number, a1: number, w: number, c: RGB, a = 1): void {
  const steps = Math.max(8, Math.ceil(Math.abs(a1 - a0) * r / 6));
  let px0 = cx + r * Math.cos(a0);
  let py0 = cy + r * Math.sin(a0);
  for (let i = 1; i <= steps; i++) {
    const t = a0 + ((a1 - a0) * i) / steps;
    const x = cx + r * Math.cos(t);
    const y = cy + r * Math.sin(t);
    thickLine(px0, py0, x, y, w, c, a);
    px0 = x;
    py0 = y;
  }
}

// Small heart shape from two circles + a triangle.
function heart(cx: number, cy: number, s: number, c: RGB, a = 1): void {
  circle(cx - s * 0.45, cy - s * 0.25, s * 0.55, c, a);
  circle(cx + s * 0.45, cy - s * 0.25, s * 0.55, c, a);
  poly(
    [
      [cx - s * 0.95, cy - s * 0.1],
      [cx + s * 0.95, cy - s * 0.1],
      [cx, cy + s * 1.05],
    ],
    c,
    a,
  );
}

// Five-petal flower.
function flower(cx: number, cy: number, s: number, petal: RGB, center: RGB): void {
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 - Math.PI / 2;
    ellipse(cx + Math.cos(ang) * s * 0.62, cy + Math.sin(ang) * s * 0.62, s * 0.52, s * 0.52, petal);
  }
  circle(cx, cy, s * 0.42, center);
}

// Four-point sparkle (star glint).
function sparkle(cx: number, cy: number, s: number, c: RGB, a = 0.9): void {
  poly(
    [
      [cx, cy - s],
      [cx + s * 0.22, cy - s * 0.22],
      [cx + s, cy],
      [cx + s * 0.22, cy + s * 0.22],
      [cx, cy + s],
      [cx - s * 0.22, cy + s * 0.22],
      [cx - s, cy],
      [cx - s * 0.22, cy - s * 0.22],
    ],
    c,
    a,
  );
}

// Simple butterfly: two wing pairs + body.
function butterfly(cx: number, cy: number, s: number, wing: RGB, accent: RGB, tilt: number): void {
  const c = Math.cos(tilt);
  const sn = Math.sin(tilt);
  const rot = (dx: number, dy: number): [number, number] => [cx + dx * c - dy * sn, cy + dx * sn + dy * c];
  const [ux1, uy1] = rot(-s * 0.55, -s * 0.75);
  const [ux2, uy2] = rot(-s * 1.15, -s * 0.35);
  const [ux3, uy3] = rot(-s * 0.55, -s * 0.05);
  poly([[ux1, uy1], [ux2, uy2], [ux3, uy3]], wing);
  const [lx1, ly1] = rot(-s * 0.5, s * 0.15);
  const [lx2, ly2] = rot(-s * 1.0, s * 0.75);
  const [lx3, ly3] = rot(-s * 0.35, s * 0.55);
  poly([[lx1, ly1], [lx2, ly2], [lx3, ly3]], accent);
  const [rx1, ry1] = rot(s * 0.55, -s * 0.75);
  const [rx2, ry2] = rot(s * 1.15, -s * 0.35);
  const [rx3, ry3] = rot(s * 0.55, -s * 0.05);
  poly([[rx1, ry1], [rx2, ry2], [rx3, ry3]], wing);
  const [qx1, qy1] = rot(s * 0.5, s * 0.15);
  const [qx2, qy2] = rot(s * 1.0, s * 0.75);
  const [qx3, qy3] = rot(s * 0.35, s * 0.55);
  poly([[qx1, qy1], [qx2, qy2], [qx3, qy3]], accent);
  ellipse(cx, cy, s * 0.16, s * 0.62, [60, 40, 60]);
}

// ---------------------------------------------------------------------------
// PNG encoder (deterministic: filter 0, fixed zlib level, no metadata).
// ---------------------------------------------------------------------------
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 4)] = 0; // filter: none
    raw.set(px.subarray(y * W * 4, (y + 1) * W * 4), y * (1 + W * 4) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Palette — a warm ginger tabby kitten in a sunny room.
// ---------------------------------------------------------------------------
const FUR: RGB = [242, 166, 90];
const FUR_DARK: RGB = [214, 127, 46];
const FUR_LIGHT: RGB = [255, 214, 160];
const CREAM: RGB = [255, 243, 224];
const PINK: RGB = [247, 168, 184];
const NOSE: RGB = [229, 107, 140];
const EYE: RGB = [232, 161, 58];
const EYE_DARK: RGB = [91, 58, 30];
const OUTLINE: RGB = [120, 72, 32];
const BLUSH: RGB = [244, 150, 150];

// ---------------------------------------------------------------------------
// Background: warm sunrise gradient, sun glow, bokeh, faint paw prints.
// ---------------------------------------------------------------------------
function drawBackground(): void {
  const top: RGB = [255, 233, 201];
  const mid: RGB = [255, 209, 158];
  const bot: RGB = [255, 178, 128];
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const c = t < 0.55 ? mix3(top, mid, t / 0.55) : mix3(mid, bot, (t - 0.55) / 0.45);
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      px[o] = c[0];
      px[o + 1] = c[1];
      px[o + 2] = c[2];
      px[o + 3] = 255;
    }
  }
  // Sun glow, top-left.
  for (let r = 420; r > 0; r -= 6) {
    const a = 0.05 * (1 - r / 420);
    circle(180, 150, r, [255, 246, 221], Math.max(0.012, a));
  }
  circle(180, 150, 62, [255, 248, 220], 0.9);
  circle(180, 150, 46, [255, 236, 180], 0.95);
  // Soft bokeh dots, deterministic placement.
  for (let i = 0; i < 26; i++) {
    const x = rr(40, 984);
    const y = rr(40, 500);
    const r = rr(8, 34);
    circle(x, y, r, pick([[255, 255, 255], [255, 220, 170], [255, 190, 200]]), rr(0.05, 0.16));
  }
  // Faint paw prints drifting across the wall.
  const pawPrints: Array<[number, number, number]> = [
    [120, 560, 0.5],
    [220, 640, 0.9],
    [880, 560, -0.6],
    [940, 660, -1.0],
    [820, 180, 0.4],
    [90, 300, -0.3],
  ];
  for (const [cx, cy, rot] of pawPrints) {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const dot = (dx: number, dy: number, rx: number, ry: number) => {
      ellipse(cx + dx * c - dy * s, cy + dx * s + dy * c, rx, ry, [255, 255, 255], 0.1);
    };
    dot(0, 8, 13, 10);
    dot(-14, -8, 6, 8);
    dot(-5, -13, 6, 8);
    dot(5, -13, 6, 8);
    dot(14, -8, 6, 8);
  }
  // Tiny polka dots near the top corners.
  for (let i = 0; i < 40; i++) {
    const x = rr(20, 1004);
    const y = rr(20, 260);
    circle(x, y, rr(2, 4.5), [255, 255, 255], rr(0.15, 0.3));
  }
}

// ---------------------------------------------------------------------------
// Rug: big round woven rug with rings and stitch dashes.
// ---------------------------------------------------------------------------
function drawRug(): void {
  ellipse(512, 892, 440, 132, [226, 114, 91]);
  ellipse(512, 888, 440, 132, [238, 138, 112]);
  ellipseRing(512, 888, 400, 118, 5, [201, 91, 71], 0.8);
  ellipseRing(512, 888, 330, 96, 4, [255, 214, 160], 0.55);
  ellipseRing(512, 888, 250, 72, 4, [201, 91, 71], 0.6);
  // Stitch dashes around the outer ring.
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const x = 512 + Math.cos(a) * 415;
    const y = 888 + Math.sin(a) * 124;
    const x2 = 512 + Math.cos(a + 0.06) * 415;
    const y2 = 888 + Math.sin(a + 0.06) * 124;
    thickLine(x, y, x2, y2, 4, [255, 230, 200], 0.7);
  }
  // Soft shadow where the kitten sits.
  ellipse(512, 872, 300, 62, [120, 60, 40], 0.18);
}

// ---------------------------------------------------------------------------
// Tail: curled up on the kitten's right, tapering, with tabby bands.
// ---------------------------------------------------------------------------
function drawTail(): void {
  // Tapering tail built from circles along a curl.
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const x = lerp(700, 858, t) + Math.sin(t * 2.4) * 26;
    const y = lerp(800, 600, t) - Math.sin(t * Math.PI) * 30;
    const r = lerp(46, 30, t);
    pts.push([x, y, r]);
  }
  for (const [x, y, r] of pts) circle(x, y, r, FUR);
  // Fluffy tip.
  circle(858, 600, 40, FUR_LIGHT, 0.9);
  circle(852, 592, 26, CREAM, 0.8);
  // Tabby bands across the tail.
  const bands: Array<[number, number, number]> = [
    [742, 756, 44],
    [790, 700, 40],
    [828, 648, 36],
  ];
  for (const [x, y, r] of bands) {
    arc(x, y, r, -0.4, 1.1, 12, FUR_DARK, 0.85);
    arc(x, y, r, Math.PI - 0.4, Math.PI + 1.1, 12, FUR_DARK, 0.85);
  }
  // Fur tuft strokes along the tail edge.
  for (let i = 0; i < 60; i++) {
    const t = rnd();
    const x = lerp(700, 858, t) + Math.sin(t * 2.4) * 26 + rr(-40, 40);
    const y = lerp(800, 600, t) - Math.sin(t * Math.PI) * 30 + rr(-34, 34);
    thickLine(x, y, x + rr(-8, 8), y + rr(-10, 4), 2.5, FUR_DARK, 0.35);
  }
}

// ---------------------------------------------------------------------------
// Body: plump sitting body, cream belly, back stripes, fur texture.
// ---------------------------------------------------------------------------
function drawBody(): void {
  ellipse(512, 706, 238, 205, FUR);
  // Back stripes (visible on the shoulders).
  arc(512, 700, 210, Math.PI * 1.15, Math.PI * 1.45, 14, FUR_DARK, 0.8);
  arc(512, 700, 210, Math.PI * 1.55, Math.PI * 1.85, 14, FUR_DARK, 0.8);
  arc(512, 716, 178, Math.PI * 1.2, Math.PI * 1.5, 12, FUR_DARK, 0.7);
  // Cream belly.
  ellipse(512, 772, 148, 128, CREAM);
  ellipse(512, 792, 108, 92, [255, 250, 238]);
  // Fur texture: short strokes following the body curve.
  for (let i = 0; i < 420; i++) {
    const a = rr(0, Math.PI * 2);
    const rx = rr(120, 232);
    const ry = rr(90, 198);
    const x = 512 + Math.cos(a) * rx;
    const y = 706 + Math.sin(a) * ry;
    const len = rr(6, 14);
    const ang = a + Math.PI / 2 + rr(-0.4, 0.4);
    thickLine(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len, 2.2, pick([FUR_DARK, FUR_LIGHT, [255, 190, 120]]), 0.35);
  }
}

// ---------------------------------------------------------------------------
// Head: big round head, triangle ears, forehead stripes, cheek fluff.
// ---------------------------------------------------------------------------
function drawHead(): void {
  // Ears (behind the head circle).
  poly([[344, 330], [398, 168], [492, 306]], FUR);
  poly([[532, 306], [626, 168], [680, 330]], FUR);
  // Ear outline tufts.
  thickLine(344, 330, 398, 168, 6, FUR_DARK, 0.5);
  thickLine(680, 330, 626, 168, 6, FUR_DARK, 0.5);
  // Inner ears.
  poly([[372, 308], [404, 212], [462, 296]], PINK);
  poly([[562, 296], [620, 212], [652, 308]], PINK);
  poly([[388, 292], [406, 236], [440, 284]], [244, 130, 150]);
  poly([[584, 284], [618, 236], [636, 292]], [244, 130, 150]);
  // Head.
  circle(512, 428, 198, FUR);
  // Cheek fluff: scalloped circles on both sides.
  for (const [cx, cy] of [[330, 480], [342, 520], [694, 480], [682, 520]] as Array<[number, number]>) {
    circle(cx, cy, 34, FUR);
  }
  // Forehead tabby stripes.
  thickLine(470, 252, 462, 300, 13, FUR_DARK, 0.85);
  thickLine(512, 244, 512, 296, 13, FUR_DARK, 0.85);
  thickLine(554, 252, 562, 300, 13, FUR_DARK, 0.85);
  // Fur texture on the head.
  for (let i = 0; i < 260; i++) {
    const a = rr(0, Math.PI * 2);
    const r = rr(120, 192);
    const x = 512 + Math.cos(a) * r;
    const y = 428 + Math.sin(a) * r;
    const len = rr(5, 12);
    const ang = a + Math.PI / 2 + rr(-0.4, 0.4);
    thickLine(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len, 2.2, pick([FUR_DARK, FUR_LIGHT]), 0.32);
  }
  // Chin fluff under the head.
  circle(470, 606, 26, CREAM, 0.9);
  circle(512, 614, 28, CREAM, 0.9);
  circle(554, 606, 26, CREAM, 0.9);
}

// ---------------------------------------------------------------------------
// Face: huge amber eyes, pink nose, little "w" mouth, blush, whiskers.
// ---------------------------------------------------------------------------
function drawFace(): void {
  // Eye whites are skipped on purpose: big amber eyes read cuter.
  for (const ex of [442, 582]) {
    // Eye outline + amber iris.
    ellipse(ex, 432, 40, 48, EYE_DARK);
    ellipse(ex, 432, 35, 43, EYE);
    // Radial iris shading: darker rim, lighter centre.
    ellipse(ex, 432, 28, 35, [240, 178, 80]);
    ellipse(ex, 436, 20, 26, [250, 200, 110]);
    // Pupil: tall oval, slightly upward (looking up = extra cute).
    ellipse(ex, 428, 11, 24, [43, 26, 14]);
    // Highlights: big main glint + small secondary.
    circle(ex - 12, 414, 10, [255, 255, 255], 0.95);
    circle(ex + 12, 448, 5, [255, 255, 255], 0.85);
    // Upper lash line.
    arc(ex, 432, 42, Math.PI * 1.08, Math.PI * 1.92, 6, OUTLINE, 0.9);
    // Tiny lashes.
    for (let k = -1; k <= 1; k++) {
      const a = Math.PI * 1.25 + k * 0.22;
      const x1 = ex + Math.cos(a) * 40;
      const y1 = 432 + Math.sin(a) * 46;
      thickLine(x1, y1, x1 + Math.cos(a) * 10, y1 + Math.sin(a) * 10 - 4, 3.5, OUTLINE, 0.9);
    }
  }
  // Blush.
  ellipse(392, 512, 30, 18, BLUSH, 0.55);
  ellipse(632, 512, 30, 18, BLUSH, 0.55);
  // Nose: soft rounded triangle.
  poly([[494, 496], [530, 496], [512, 520]], NOSE);
  circle(494, 496, 8, NOSE);
  circle(530, 496, 8, NOSE);
  circle(512, 514, 9, NOSE);
  circle(505, 500, 4, [255, 180, 200], 0.8);
  // Mouth: little "w" (two curves from the nose down).
  curve(512, 520, 512, 538, 492, 540, 5, OUTLINE, 0.9);
  curve(512, 520, 512, 538, 532, 540, 5, OUTLINE, 0.9);
  // Whiskers: three per side, gently curved.
  for (const side of [-1, 1]) {
    const bx = 512 + side * 96;
    curve(bx, 496, bx + side * 70, 488, bx + side * 150, 470, 3, [255, 250, 240], 0.85);
    curve(bx, 514, bx + side * 72, 514, bx + side * 152, 500, 3, [255, 250, 240], 0.85);
    curve(bx, 530, bx + side * 68, 540, bx + side * 146, 534, 3, [255, 250, 240], 0.85);
  }
}

// ---------------------------------------------------------------------------
// Front paws, collar with bell, and toe beans.
// ---------------------------------------------------------------------------
function drawPawsAndCollar(): void {
  // Collar (drawn before paws so paws overlap its bottom edge).
  arc(512, 640, 150, Math.PI * 0.15, Math.PI * 0.85, 26, [217, 56, 78]);
  arc(512, 640, 150, Math.PI * 0.15, Math.PI * 0.85, 26, [232, 74, 96], 0.0);
  // Collar stitch dots.
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI * (0.18 + (0.64 * i) / 12);
    circle(512 + Math.cos(a) * 150, 640 + Math.sin(a) * 150, 3, [255, 220, 220], 0.8);
  }
  // Gold bell hanging at the centre.
  thickLine(512, 788, 512, 800, 4, [120, 72, 32]);
  circle(512, 818, 26, [246, 196, 83]);
  circle(512, 812, 16, [255, 222, 130], 0.9);
  circle(512, 836, 6, [120, 72, 32]);
  // Little heart tag on the collar.
  heart(588, 762, 15, [255, 255, 255], 0.95);
  heart(588, 762, 10, NOSE, 0.95);
  // Front paws.
  ellipse(418, 858, 66, 44, FUR);
  ellipse(606, 858, 66, 44, FUR);
  ellipse(418, 848, 52, 30, FUR_LIGHT, 0.7);
  ellipse(606, 848, 52, 30, FUR_LIGHT, 0.7);
  // Toe beans: three little pink ovals on each paw.
  for (const pxc of [418, 606]) {
    for (const dx of [-24, 0, 24]) {
      ellipse(pxc + dx, 872, 9, 13, PINK, 0.95);
    }
    ellipse(pxc, 852, 13, 9, PINK, 0.9);
  }
}

// ---------------------------------------------------------------------------
// Yarn ball with a loose strand the kitten's paw touches.
// ---------------------------------------------------------------------------
function drawYarn(): void {
  const cx = 800;
  const cy = 878;
  // Shadow.
  ellipse(cx, cy + 62, 86, 18, [120, 60, 40], 0.2);
  // Ball.
  circle(cx, cy, 80, [232, 74, 111]);
  circle(cx, cy, 80, [240, 90, 125], 0.0);
  // Wound strands: arcs at several angles.
  for (let i = 0; i < 9; i++) {
    const a0 = rr(0, Math.PI * 2);
    const sweep = rr(1.2, 2.6);
    arc(cx, cy, rr(28, 76), a0, a0 + sweep, 7, pick([[201, 51, 85], [255, 120, 150], [170, 40, 70]]), 0.85);
  }
  // Highlight.
  ellipse(cx - 28, cy - 30, 26, 18, [255, 170, 195], 0.55);
  // Loose strand curling from the ball to the kitten's right paw.
  curve(742, 830, 690, 800, 660, 838, 7, [232, 74, 111]);
  curve(660, 838, 640, 862, 648, 880, 7, [232, 74, 111]);
}

// ---------------------------------------------------------------------------
// Props: plush mouse toy, rug flowers, butterflies, floating hearts.
// ---------------------------------------------------------------------------
function drawProps(): void {
  // Plush mouse on the left of the rug.
  ellipse(238, 884, 52, 38, [176, 176, 190]);
  circle(206, 852, 20, [176, 176, 190]);
  circle(206, 852, 11, PINK);
  circle(268, 850, 20, [176, 176, 190]);
  circle(268, 850, 11, PINK);
  circle(252, 876, 4, [40, 40, 50]);
  curve(286, 890, 330, 910, 318, 936, 5, [150, 150, 165]);
  // Rug flowers.
  flower(168, 912, 22, [255, 255, 255], [246, 196, 83]);
  flower(892, 934, 20, [255, 190, 200], [255, 220, 90]);
  flower(928, 872, 16, [255, 255, 255], [232, 74, 111]);
  flower(120, 856, 15, [255, 220, 150], [217, 56, 78]);
  // Butterflies.
  butterfly(196, 268, 34, [255, 190, 210], [232, 120, 170], -0.5);
  butterfly(836, 296, 28, [190, 220, 255], [120, 160, 240], 0.45);
  butterfly(880, 180, 20, [255, 230, 150], [240, 180, 60], 0.3);
  // Floating hearts.
  heart(300, 176, 20, [255, 120, 150], 0.9);
  heart(726, 148, 16, [255, 150, 170], 0.85);
  heart(868, 470, 14, [255, 120, 150], 0.8);
  heart(150, 420, 12, [255, 170, 190], 0.75);
  // Sparkles.
  sparkle(340, 250, 14, [255, 255, 255], 0.9);
  sparkle(690, 240, 11, [255, 255, 255], 0.85);
  sparkle(790, 420, 12, [255, 255, 255], 0.8);
  sparkle(240, 330, 9, [255, 240, 180], 0.9);
  sparkle(920, 600, 10, [255, 255, 255], 0.8);
}

// ---------------------------------------------------------------------------
// Vignette: gentle darkening at the corners so the kitten pops.
// ---------------------------------------------------------------------------
function drawVignette(): void {
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const dx = (x - 512) / 512;
      const dy = (y - 512) / 512;
      const d = dx * dx + dy * dy;
      if (d > 0.72) {
        const a = Math.min(0.16, (d - 0.72) * 0.35);
        setPx(x, y, 120, 50, 20, a);
        setPx(x + 1, y, 120, 50, 20, a);
        setPx(x, y + 1, 120, 50, 20, a);
        setPx(x + 1, y + 1, 120, 50, 20, a);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Main: paint the scene and write the PNG.
// ---------------------------------------------------------------------------
function main(): void {
  drawBackground();
  drawRug();
  drawTail();
  drawBody();
  drawHead();
  drawFace();
  drawPawsAndCollar();
  drawYarn();
  drawProps();
  drawVignette();
  const out = process.env.MAKEFUN_OUTPUT ?? "/output/entry.png";
  mkdirSync(dirname(out), { recursive: true });
  const png = encodePNG();
  writeFileSync(out, png);
  // eslint-disable-next-line no-console
  console.log(`wrote ${out} (${png.length} bytes, ${W}x${H})`);
}

main();
