// Draws the paper textures in textures/ at full Retina resolution.
//
// Safari renders an SVG noise filter used as a background at screen-point
// resolution and stretches it, so on an iPhone the grain came out soft
// however large the SVG tile was. These are real pixels instead: each tile
// is drawn at three device pixels to the CSS pixel and shown at a third of
// its size.
//
//   grain   fine tooth of the sheet: clumped specks, light and dark
//   fibers  short pulp fibres lying in the sheet, some darker, some lighter
//
// Both tile seamlessly. Each comes in two inks: "paper" (the cream sheet)
// and "night" (dim and dark). The pixels are stored as a small palette of
// tints, so a tile of noise stays small.
//
//   node scripts/paper-texture.mjs        writes textures/*.png
import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

const OUT = new URL("../textures/", import.meta.url);
mkdirSync(OUT, { recursive: true });

// Each tile is drawn as signed "tone": negative darkens the sheet, positive
// lightens it. The browser draws it; Node quantises and writes the PNG.
const DRAW = {
  grain: { size: 384, fn: `(W) => {
    // Seeded so a rebuild draws the same sheet.
    let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    // Every device pixel its own speck, as the tooth of paper is far finer
    // than a screen pixel: noise that is clumped or softened reads as a
    // low-resolution picture blown up. The sum of three draws bunches the
    // values towards "no change", so most pixels are faint and a few strong.
    const tone = new Float32Array(W * W);
    for (let i = 0; i < W * W; i++) tone[i] = ((rnd() + rnd() + rnd()) / 3 - 0.5) * 2.6;
    // Here and there a darker fleck one or two device pixels across.
    for (let i = 0; i < W * W / 90; i++) {
      const x = Math.floor(rnd() * W), y = Math.floor(rnd() * W), v = -0.6 - rnd() * 0.4;
      tone[y * W + x] = v; if (rnd() < 0.35) tone[y * W + (x + 1) % W] = v * 0.7;
    }
    return Array.from(tone, t => Math.max(-1, Math.min(1, t)));
  }` },
  fibers: { size: 1080, fn: `(W) => {
    let s = 987; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    const c = new OffscreenCanvas(W, W), g = c.getContext("2d");
    g.fillStyle = "rgb(128,128,128)"; g.fillRect(0, 0, W, W);
    g.lineCap = "round";
    const fibre = (dark) => {
      // A gently bent fibre, 8 to 40 CSS px long, a third to two thirds of
      // a CSS px wide. Drawn at every wrap offset so it crosses the seams.
      const x = rnd() * W, y = rnd() * W, a = rnd() * Math.PI * 2;
      const len = (8 + rnd() ** 2 * 32) * 3, bend = (rnd() - 0.5) * len * 0.3;
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      const mx = (x + ex) / 2 - Math.sin(a) * bend, my = (y + ey) / 2 + Math.cos(a) * bend;
      const t = 0.18 + rnd() * 0.32;
      g.strokeStyle = dark ? \`rgba(0,0,0,\${t})\` : \`rgba(255,255,255,\${t})\`;
      g.lineWidth = 1 + rnd() * 1.1;
      for (const ox of [-W, 0, W]) for (const oy of [-W, 0, W]) {
        g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(mx + ox, my + oy, ex + ox, ey + oy); g.stroke();
      }
    };
    for (let i = 0; i < 260; i++) fibre(rnd() < 0.55);
    // A few specks of bark and pulp, as unbleached paper has.
    for (let i = 0; i < 40; i++) {
      const x = rnd() * W, y = rnd() * W, r = 0.8 + rnd() * 1.6;
      g.fillStyle = \`rgba(0,0,0,\${0.25 + rnd() * 0.3})\`;
      for (const ox of [-W, 0, W]) for (const oy of [-W, 0, W]) { g.beginPath(); g.ellipse(x + ox, y + oy, r * (1 + rnd()), r, rnd() * 3, 0, 7); g.fill(); }
    }
    const d = g.getImageData(0, 0, W, W).data, tone = new Float32Array(W * W);
    for (let i = 0; i < W * W; i++) tone[i] = (d[i * 4] - 128) / 128;
    return Array.from(tone);
  }` },
};

// Inks: the colour a darkening and a lightening tone is drawn in, and how
// strong the strongest tone is. Paper's shadows are warm brown, its
// highlights a little brighter than the sheet; at night the sheet is dark,
// so shadows are near black and the lights are a warm white, kept fainter.
const INKS = {
  paper: { dark: [82, 62, 36], light: [255, 252, 244], grain: [0.16, 0.22], fibers: [0.15, 0.18] },
  night: { dark: [0, 0, 0],    light: [255, 244, 222], grain: [0.26, 0.08], fibers: [0.18, 0.06] },
  // Matte mode's etched glass: the same per-pixel tooth in neutral grey,
  // laid over the whole screen and held still while the page scrolls under
  // it, as the anti-glare etch of a Kindle or nano-texture glass is.
  etch:  { dark: [0, 0, 0],    light: [255, 255, 255], grain: [0.07, 0.09] },
};
const LEVELS = 15;  // tints on each side of "no change"

function png(W, idx, palette) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr.set([8, 3, 0, 0, 0], 8);
  const raw = Buffer.alloc((W + 1) * W);
  for (let y = 0; y < W; y++) raw.set(idx.subarray(y * W, y * W + W), y * (W + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr),
    chunk("PLTE", Buffer.from(palette.flatMap(p => p.slice(0, 3)))), chunk("tRNS", Buffer.from(palette.map(p => p[3]))),
    chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage();
for (const [name, { size, fn }] of Object.entries(DRAW)) {
  const tone = await page.evaluate(`(${fn})(${size})`);
  for (const [ink, spec] of Object.entries(INKS)) {
    if (!spec[name]) continue;
    const [maxDark, maxLight] = spec[name];
    // Palette: 0 is clear, then LEVELS darkening tints, then LEVELS lightening.
    const palette = [[0, 0, 0, 0]];
    for (let i = 1; i <= LEVELS; i++) palette.push([...spec.dark, Math.round(255 * maxDark * i / LEVELS)]);
    for (let i = 1; i <= LEVELS; i++) palette.push([...spec.light, Math.round(255 * maxLight * i / LEVELS)]);
    const idx = new Uint8Array(size * size);
    for (let i = 0; i < idx.length; i++) {
      const t = tone[i], q = Math.min(LEVELS, Math.round(Math.abs(t) * LEVELS));
      idx[i] = q === 0 ? 0 : t < 0 ? q : LEVELS + q;
    }
    const file = new URL(`${ink}-${name}.png`, OUT);
    const buf = png(size, idx, palette);
    writeFileSync(file, buf);
    console.log(`${ink}-${name}.png  ${size}px  ${(buf.length / 1024).toFixed(0)} KB`);
  }
}
await browser.close();
