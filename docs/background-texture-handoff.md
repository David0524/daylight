# Handoff: Daylight's background texture

How Daylight draws its paper, so another project can reuse it. Everything
below is self-contained: the generator script is included in full at the end,
and the five PNG tiles it makes are in this repository under `textures/`
(`david0524/daylight`, branch `main`).

## What it looks like

The app background is a sheet of paper, not a flat colour. Three layers sit
on the page colour (`--bg`), all scrolling with the content:

| Layer | What it is | Tile (CSS px) | Source |
|---|---|---|---|
| fibres | short bent pulp fibres, dark and light, plus a few bark specks | 360 × 360 | `textures/*-fibers.png`, 1080 px |
| grain | per-device-pixel tooth, mostly faint, a few strong dark flecks | 128 × 128 | `textures/*-grain.png`, 384 px |
| mottle | very soft, large blotches so the sheet is never flat | 640 × 640 | inline SVG `feTurbulence` |

On the **Day** theme a fourth layer, the **matte etch**, sits *over* the whole
screen (text and photos included) and does *not* scroll: the page moves under
it, like anti-glare glass on a Kindle.

Each texture comes in two "inks", because a dark speck on cream and a dark
speck on near-black need different colours and strengths:

- `paper-*` for the cream Day sheet: shadows warm brown `rgb(82,62,36)`,
  highlights warm white `rgb(255,252,244)`.
- `night-*` for the Dim and Dark themes: shadows black, highlights a fainter
  warm white `rgb(255,244,222)`.
- `etch-grain` for the matte overlay: neutral black/white, very weak.

The **Light** theme deliberately has no texture (`--grain`, `--fibers`,
`--mottle` all `none`): it is the clean sheet.

## The decisions that matter (and why)

1. **Real pixels, not SVG noise, for anything fine.** Safari renders an SVG
   filter used as a CSS background at point resolution and stretches it, so on
   an iPhone the grain came out soft however big the SVG tile was. The grain
   and fibres are therefore PNGs drawn at **3 device pixels per CSS pixel** and
   shown at a third of their size (`background-size` = PNG size / 3). The
   mottle stays SVG because it is soft by nature.
2. **One speck per device pixel, no blur.** An earlier version blurred the
   noise and quantised it to seven tints; that clumped it into blobs a few
   pixels across, which read as a low-res image blown up (fixed in `aa7e3f7`).
   Now each pixel is the mean of three random draws (so most are faint, a few
   strong), plus a sprinkle of darker 1–2 px flecks.
3. **Small files via a palette PNG.** Tone is signed (−1 darkens, +1
   lightens) and quantised to 15 levels each side of "no change". The PNG is
   8-bit indexed with a `tRNS` alpha chunk: index 0 is clear, 1–15 are the dark
   ink at rising alpha, 16–30 the light ink. Result: grain 89 KB, fibres 36 KB.
4. **Seeded and seamless.** Both generators use a fixed LCG seed, so a rebuild
   gives identical tiles. Fibres and specks are drawn at all nine wrap offsets
   so they cross tile edges without a seam.
5. **No live filters, no blend modes.** Every layer is a plain background
   image or a plain translucent overlay, so scrolling costs nothing. The matte
   overlay is `pointer-events: none` and sits at a huge `z-index`.
6. **The paper scrolls with the content** (`background-attachment: local` on
   the scroll container), as a real page would; the etch does not.

## The CSS

Theme tokens (Day shown; Dim/Dark swap to the `night-*` tiles and a white,
fainter mottle — see the mottle note below):

```css
:root {
  --bg: oklch(95.5% 0.024 86);                       /* cream sheet */
  --grain:  url("textures/paper-grain.png?v=2");
  --fibers: url("textures/paper-fibers.png?v=2");
  --mottle: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='640' height='640'%3E%3Cfilter id='m'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.006' numOctaves='2' seed='7' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .55 0 0 0 0 .42 0 0 0 0 .22 0 0 0 1.1 -.5'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23m)' opacity='.16'/%3E%3C/svg%3E");
}
body.dim, body.dark {
  --grain:  url("textures/night-grain.png?v=2");
  --fibers: url("textures/night-fibers.png?v=2");
  /* same SVG, colour matrix '0 0 0 0 1  0 0 0 0 .95  0 0 0 0 .85  0 0 0 1.1 -.5', opacity .06 */
}
body.light { --grain: none; --fibers: none; --mottle: none; }
```

Mottle: the `feColorMatrix` sets RGB to a fixed ink (warm brown on Day, warm
white at night) and makes alpha `1.1 × noise − 0.5`, so only the noise peaks
show; the rect's `opacity` (.16 Day, .06 night) sets the overall strength.

The layers, on the scrolling element (Daylight's is `.scroll-area`, over a
container whose `background-color` is `var(--bg)`):

```css
.scroll-area {
  background-image: var(--fibers), var(--grain), var(--mottle);
  background-size: 360px 360px, 128px 128px, 640px 640px;
  background-attachment: local, local, local;
}
/* Cards of lighter stock reuse just the grain: */
.card { background-color: var(--card); background-image: var(--grain); background-size: 128px 128px; }
```

The matte etch (Day only; Daylight toggles `body.matte` whenever the theme is
Day):

```css
body.matte { --veil: oklch(92% 0.02 85 / 0.05); --etch-opacity: 0.9; }
.matte-surface { display: none; }
body.matte .matte-surface {
  display: block; position: absolute; inset: 0; z-index: 2147483000; pointer-events: none;
  background: url("textures/etch-grain.png?v=1") 0 0 / 128px 128px, var(--veil);
  opacity: var(--etch-opacity);
}
```

```html
<!-- last child of the app frame, after all content -->
<div class="matte-surface" aria-hidden="true"></div>
```

Matte also lowers contrast and desaturates (ink ~12:1 instead of 18:1, photos
`filter: saturate(.72) contrast(.9) brightness(1.02)`, a 0.5 px text-shadow
for ink spread, glass bars made flat). Those are Daylight design choices, not
part of the texture; take them or leave them.

## Reusing it

- **Just the look:** copy the five PNGs from `textures/` and the CSS above.
  Adjust `background-size` only in proportion (PNG px ÷ 3), or the per-pixel
  sharpness is lost.
- **Different colours or strength:** edit `INKS` in the script and rerun. Each
  ink is `{ dark: [r,g,b], light: [r,g,b], grain: [maxDarkAlpha, maxLightAlpha],
  fibers: [...] }`. An ink without a `fibers` key gets no fibre tile.
- **Offline / PWA:** Daylight's service worker precaches the tiles
  (`sw.js`). Bump the `?v=` query when a tile changes so caches refresh.
- **Generating:** needs Node and Playwright with Chromium (the browser does
  the drawing, Node writes the PNG with zlib; no image library). Set
  `CHROME_PATH` to use a specific Chromium. Run `node paper-texture.mjs`; it
  writes into `../textures/` relative to the script.

## Where it lives in Daylight

- `index.html` — tokens (`:root`, `body.light/.dim/.dark`), the Matte block,
  `.scroll-area`, `.matte-surface`, and `applyTheme()` which toggles
  `body.matte` on Day.
- `scripts/paper-texture.mjs` — the generator (below).
- `textures/` — `paper-grain`, `paper-fibers`, `night-grain`, `night-fibers`,
  `etch-grain`.
- `sw.js` — precache list.
- History: `7ea7cab` (paper scrolls with page), `97cad53` (Retina PNGs replace
  SVG grain), `aa7e3f7` (per-pixel specks), `25ba871` / `9b086c4` (matte etch,
  now fixed to Day).

## The generator, in full

```js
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
```
