// Makes the app icons (PNG) from the logo: a rounded pink triangle on a dark plum background.
//   node tools/make_icons.js
// → icons/icon-192.png, icons/icon-512.png, icons/icon-maskable-512.png, icons/apple-touch-icon.png (180)
// No library needed: the picture is computed pixel by pixel, then saved as PNG (zlib is built into Node).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', 'icons');
fs.mkdirSync(OUT, { recursive: true });

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const PINK_A = hex('#ff4f74');     // the same 2 colors as the logo of the site
const PINK_B = hex('#e5489f');
const BG_IN = hex('#3a1430');      // background: a soft glow in the middle…
const BG_OUT = hex('#160a13');     // …darker at the edges (= the site's dark background)
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Distance from a point to a segment
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
// Inside the triangle (a, b, c)?
function inside(px, py, t) {
  const s = (p, q, r) => (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1]);
  const pt = [px, py];
  const d1 = s(pt, t[0], t[1]), d2 = s(pt, t[1], t[2]), d3 = s(pt, t[2], t[0]);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

/* One icon. "zoom" = how big the triangle is (the maskable icon keeps it inside the safe circle). */
function draw(size, zoom) {
  const px = Buffer.alloc(size * size * 4);
  const c = size / 2;
  const R = size * 0.36 * zoom;                // triangle "radius"
  const round = size * 0.06 * zoom;            // rounded corners
  const cy = c + R * 0.12;                     // a bit lower: looks centered
  // Inner triangle (the rounded one = every point within "round" of it)
  const r = R - round * 2;
  const tri = [[c, cy - r], [c + r * 0.866, cy + r * 0.5], [c - r * 0.866, cy + r * 0.5]];
  const SS = 4;                                // 4 × 4 samples per pixel = smooth edges
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let cover = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const X = x + (sx + 0.5) / SS, Y = y + (sy + 0.5) / SS;
          const d = inside(X, Y, tri) ? 0 : Math.min(
            segDist(X, Y, ...tri[0], ...tri[1]), segDist(X, Y, ...tri[1], ...tri[2]), segDist(X, Y, ...tri[2], ...tri[0]));
          if (d <= round) cover += 1;
        }
      }
      cover /= SS * SS;
      const bg = mix(BG_IN, BG_OUT, Math.min(1, Math.hypot(x - c, y - c * 0.9) / (size * 0.72)));
      const tGrad = Math.max(0, Math.min(1, ((x - (c - R)) + (y - (cy - R))) / (4 * R)));
      // the triangle: gradient + a light top edge (a little 3D)
      let fg = mix(PINK_A, PINK_B, tGrad);
      fg = mix(fg, [255, 255, 255], Math.max(0, 0.18 - (y - (cy - R)) / (R * 6)));
      const col = mix(bg, fg, cover);
      const i = (y * size + x) * 4;
      px[i] = Math.round(col[0]); px[i + 1] = Math.round(col[1]); px[i + 2] = Math.round(col[2]); px[i + 3] = 255;
    }
  }
  return png(size, px);
}

// ---- PNG writing ----
const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4);
  head[8] = 8; head[9] = 6; head[10] = 0; head[11] = 0; head[12] = 0;   // 8 bit, RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ]);
}

[['icon-192.png', 192, 1], ['icon-512.png', 512, 1], ['icon-maskable-512.png', 512, 0.78], ['apple-touch-icon.png', 180, 1]]
  .forEach(([name, size, zoom]) => {
    fs.writeFileSync(path.join(OUT, name), draw(size, zoom));
    console.log('made', name);
  });
