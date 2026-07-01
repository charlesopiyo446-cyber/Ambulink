/**
 * AMBULINK launcher-icon generator — zero external dependencies.
 *
 * Renders the app icon (emergency-red rounded square / circle + white medical
 * cross, the universal ambulance/emergency-medical symbol) and writes PNGs for
 * every Android density, plus the adaptive-icon foreground + the adaptive XML.
 * Uses only Node built-ins (zlib for PNG compression), so nothing to install.
 *
 *   node scripts/generate-icon.js
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// ── Brand ────────────────────────────────────────────────────────────────────
const RED = [0xDC, 0x26, 0x26, 0xFF];      // emergency red — matches app primary (#DC2626)
const WHITE = [0xFF, 0xFF, 0xFF, 0xFF];    // medical cross
const SS = 4;                               // supersample factor (anti-aliasing)

const RES = path.resolve(__dirname, '../android/app/src/main/res');
const LEGACY = { 'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192 };
const ADAPTIVE = { 'mdpi': 108, 'hdpi': 162, 'xhdpi': 216, 'xxhdpi': 324, 'xxxhdpi': 432 };

// ── tiny RGBA canvas ───────────────────────────────────────────────────────────
function canvas(w, h) { return { w, h, buf: new Uint8Array(w * h * 4) }; }
function setPx(c, x, y, [r, g, b, a]) {
  if (x < 0 || y < 0 || x >= c.w || y >= c.h) return;
  const i = (y * c.w + x) * 4;
  // alpha-over composite onto existing pixel
  const sa = a / 255, da = c.buf[i + 3] / 255, oa = sa + da * (1 - sa);
  if (oa === 0) { c.buf[i] = c.buf[i+1] = c.buf[i+2] = c.buf[i+3] = 0; return; }
  c.buf[i]   = Math.round((r * sa + c.buf[i]   * da * (1 - sa)) / oa);
  c.buf[i+1] = Math.round((g * sa + c.buf[i+1] * da * (1 - sa)) / oa);
  c.buf[i+2] = Math.round((b * sa + c.buf[i+2] * da * (1 - sa)) / oa);
  c.buf[i+3] = Math.round(oa * 255);
}

// rounded-rectangle fill (radius in px); shape='circle' for the round icon
function fillBg(c, color, shape) {
  const { w, h } = c, r = Math.round(w * 0.22), cx = w / 2, cy = h / 2, rad = w / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let inside;
    if (shape === 'circle') {
      inside = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= rad * rad;
    } else {
      const px = x + 0.5, py = y + 0.5;
      const dx = Math.max(r - px, px - (w - r), 0);
      const dy = Math.max(r - py, py - (h - r), 0);
      inside = (dx === 0 || dy === 0) ? true : (dx * dx + dy * dy <= r * r);
    }
    if (inside) setPx(c, x, y, color);
  }
}

// centered medical cross (two overlapping bars), size = fraction of canvas
function drawCross(c, color, frac, thickFrac) {
  const { w, h } = c, cx = w / 2, cy = h / 2;
  const half = (w * frac) / 2, t = (w * thickFrac) / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = Math.abs(x + 0.5 - cx), dy = Math.abs(y + 0.5 - cy);
    const inV = dx <= t && dy <= half;   // vertical bar
    const inH = dy <= t && dx <= half;   // horizontal bar
    if (inV || inH) setPx(c, x, y, color);
  }
}

// box-downsample SSx → 1x for smooth edges
function downsample(big, factor) {
  const w = big.w / factor, h = big.h / factor, out = canvas(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < factor; sy++) for (let sx = 0; sx < factor; sx++) {
      const i = ((y * factor + sy) * big.w + (x * factor + sx)) * 4;
      const pa = big.buf[i + 3];
      r += big.buf[i] * pa; g += big.buf[i + 1] * pa; b += big.buf[i + 2] * pa; a += pa;
    }
    const n = factor * factor, oi = (y * w + x) * 4;
    out.buf[oi + 3] = Math.round(a / n);
    if (a > 0) { out.buf[oi] = Math.round(r / a); out.buf[oi+1] = Math.round(g / a); out.buf[oi+2] = Math.round(b / a); }
  }
  return out;
}

// ── PNG encoder (RGBA, only built-in zlib) ─────────────────────────────────────
const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function encodePNG(c) {
  const sig = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(c.w, 0); ihdr.writeUInt32BE(c.h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8-bit RGBA
  const raw = Buffer.alloc(c.h * (c.w * 4 + 1));
  for (let y = 0; y < c.h; y++) { raw[y * (c.w * 4 + 1)] = 0; c.buf.subarray(y * c.w * 4, (y + 1) * c.w * 4).forEach((v, i) => raw[y * (c.w * 4 + 1) + 1 + i] = v); }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// ── render helpers ─────────────────────────────────────────────────────────────
function renderLauncher(size, shape) {
  const big = canvas(size * SS, size * SS);
  fillBg(big, RED, shape);
  drawCross(big, WHITE, 0.52, 0.165);
  return downsample(big, SS);
}
function renderForeground(size) {
  // transparent bg; cross sized for the adaptive safe zone (~inner 66%)
  const big = canvas(size * SS, size * SS);
  drawCross(big, WHITE, 0.40, 0.125);
  return downsample(big, SS);
}
function write(file, c) { fs.writeFileSync(file, encodePNG(c)); console.log('  wrote', path.relative(RES, file), `${c.w}x${c.h}`); }

// ── generate ────────────────────────────────────────────────────────────────────
console.log('Generating AMBULINK launcher icons →', RES);
for (const [dpi, size] of Object.entries(LEGACY)) {
  const dir = path.join(RES, `mipmap-${dpi}`); fs.mkdirSync(dir, { recursive: true });
  write(path.join(dir, 'ic_launcher.png'), renderLauncher(size, 'square'));
  write(path.join(dir, 'ic_launcher_round.png'), renderLauncher(size, 'circle'));
}
for (const [dpi, size] of Object.entries(ADAPTIVE)) {
  const dir = path.join(RES, `mipmap-${dpi}`); fs.mkdirSync(dir, { recursive: true });
  write(path.join(dir, 'ic_launcher_foreground.png'), renderForeground(size));
}

// adaptive XML (Android 8+) + background colour
const anydpi = path.join(RES, 'mipmap-anydpi-v26'); fs.mkdirSync(anydpi, { recursive: true });
const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`;
fs.writeFileSync(path.join(anydpi, 'ic_launcher.xml'), adaptiveXml);
fs.writeFileSync(path.join(anydpi, 'ic_launcher_round.xml'), adaptiveXml);
console.log('  wrote mipmap-anydpi-v26/ic_launcher{,_round}.xml');

const valuesDir = path.join(RES, 'values'); fs.mkdirSync(valuesDir, { recursive: true });
const colorsFile = path.join(valuesDir, 'colors.xml');
let colors = fs.existsSync(colorsFile) ? fs.readFileSync(colorsFile, 'utf8') : '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n</resources>\n';
if (!colors.includes('ic_launcher_background')) {
  colors = colors.replace('</resources>', '    <color name="ic_launcher_background">#DC2626</color>\n</resources>');
  fs.writeFileSync(colorsFile, colors);
  console.log('  added color ic_launcher_background to values/colors.xml');
} else {
  console.log('  ic_launcher_background already present in colors.xml');
}
console.log('Done.');
