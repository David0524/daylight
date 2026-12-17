// Link-preview cards: one 1200×630 picture per story, the story's own photo
// with its headline set over it and the Daylight mark in the corner.
//
// Messages, Slack, WhatsApp and the rest build a preview from a link's
// og:image without running any script, so a link to the app alone always
// showed the same generic preview. The share worker (share/) answers a
// shared link with that story's card; this renders the cards, once per
// build, beside the feed.
//
//   node scripts/cards.mjs dist
//
// Writes dist/card/<id>.jpg and dist/s/<id>.json (headline, standfirst,
// outlet, link) for every story in dist/feed.json, plus dist/card/daylight.jpg
// for links that are not in the feed. <id> is the same hash of the canonical
// URL that names the article files, so the app can name a story's card
// without asking anyone.
//
// Needs Chrome: CHROME_PATH, else the Chromium Playwright installed. Without
// one it writes the JSON and skips the pictures rather than failing the build.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { canonicalUrl, articleId } from "./build-feed.mjs";

const OUT_DIR = process.argv[2] || "dist";
const ROOT = new URL("..", import.meta.url);
const LIMIT = Number(process.env.CARD_LIMIT || 600);
const W = 1200, H = 630;

const OUTLETS = {
  "nytimes.com": "The New York Times", "bbc.co.uk": "BBC News", "bbc.com": "BBC News",
  "washingtonpost.com": "The Washington Post", "wsj.com": "The Wall Street Journal",
  "cnbc.com": "CNBC", "theguardian.com": "The Guardian", "npr.org": "NPR", "cbsnews.com": "CBS News",
  "fortune.com": "Fortune", "engadget.com": "Engadget", "marketwatch.com": "MarketWatch",
  "bloomberg.com": "Bloomberg", "ft.com": "Financial Times", "techcrunch.com": "TechCrunch",
  "aljazeera.com": "Al Jazeera", "latimes.com": "Los Angeles Times", "politico.com": "Politico",
  "theatlantic.com": "The Atlantic", "thehill.com": "The Hill", "independent.co.uk": "The Independent",
  "newyorker.com": "The New Yorker", "technologyreview.com": "MIT Technology Review",
  "economist.com": "The Economist", "apnews.com": "AP News", "reuters.com": "Reuters",
  "axios.com": "Axios", "theverge.com": "The Verge", "arstechnica.com": "Ars Technica",
  "wired.com": "Wired", "nature.com": "Nature", "science.org": "Science",
  "space.com": "Space.com", "universetoday.com": "Universe Today",
  "planetary.org": "The Planetary Society", "esa.int": "ESA",
  "smithsonianmag.com": "Smithsonian", "jstor.org": "JSTOR Daily", "historyextra.com": "HistoryExtra",
  "archaeology.org": "Archaeology", "publicdomainreview.org": "The Public Domain Review",
};
export const outletName = (link, source) => {
  let host = String(source || "");
  try { host = new URL(link).hostname; } catch {}
  host = host.replace(/^(www|edition|amp|m)\./, "");
  return OUTLETS[host] || OUTLETS[host.split(".").slice(-2).join(".")] || host;
};

const clean = (s, n) => {
  const t = String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : t;
};

/** Every story the app can show, once each, keyed by its id. */
export function storiesIn(feed) {
  const out = new Map();
  const add = (link, title, desc, image, source) => {
    if (!link || !title) return;
    const id = articleId(canonicalUrl(link));
    if (!out.has(id)) out.set(id, { id, link, title, desc, image, source });
  };
  for (const cat of feed.categoryOrder || Object.keys(feed.categories || {}))
    for (const i of feed.categories?.[cat] || []) add(i.link, i.title, i.desc, i.image, i.source);
  for (const p of Object.values(feed.papers || {}))
    for (const i of p.items || []) add(i.link, i.title, i.desc, i.image, i.source);
  for (const s of feed.deep || [])
    for (const d of s.items || []) add(d.url, d.title, d.desc || d.dek, d.image, d.source);
  return [...out.values()];
}

// ── The card ─────────────────────────────────────────────────────────────────

const b64 = (path) => readFileSync(new URL(path, ROOT)).toString("base64");
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// The paper grain the app uses, at card scale.
const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='240'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .3 0 0 0 0 .25 0 0 0 0 .18 0 0 0 .55 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.2'/%3E%3C/svg%3E")`;

function template() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: M; font-weight: 700; src: url(data:font/woff2;base64,${b64("fonts/michelangelus-bold.woff2")}) format("woff2"); }
@font-face { font-family: M; font-weight: 700; font-style: italic; src: url(data:font/woff2;base64,${b64("fonts/michelangelus-bolditalic.woff2")}) format("woff2"); }
@font-face { font-family: P; src: url(data:font/woff2;base64,${b64("fonts/paper-mono.woff2")}) format("woff2"); }
* { margin: 0; box-sizing: border-box; }
html, body { width: ${W}px; height: ${H}px; overflow: hidden; }
body { position: relative; font-family: M, Georgia, serif; -webkit-font-smoothing: antialiased; }
#photo { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
#shade { position: absolute; inset: 0;
  background: linear-gradient(to top, rgb(22 19 15 / .94) 0%, rgb(22 19 15 / .82) 30%, rgb(22 19 15 / .35) 58%, rgb(22 19 15 / 0) 78%),
              linear-gradient(to bottom, rgb(22 19 15 / .28), rgb(22 19 15 / 0) 26%); }
#mark { position: absolute; top: 40px; left: 44px; width: 84px; height: 84px; border-radius: 20px;
  background: #f5efe3 url(data:image/png;base64,${b64("icons/icon-192.png")}) center / 100% no-repeat;
  box-shadow: 0 0 0 1px rgb(0 0 0 / .08), 0 6px 22px rgb(0 0 0 / .28); }
#text { position: absolute; left: 56px; right: 64px; bottom: 50px; color: #fbf7ee; }
#outlet { font-family: P, ui-monospace, monospace; font-size: 22px; letter-spacing: .1em; text-transform: uppercase;
  color: #f1dfb8; margin-bottom: 16px; }
#title { font-weight: 700; font-size: var(--fs, 62px); line-height: 1.08; letter-spacing: -.005em;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden;
  text-wrap: balance; text-shadow: 0 1px 18px rgb(0 0 0 / .35); }
/* No usable photo: the story set on Daylight's paper instead. */
body.paper { background: #f4eddd ${GRAIN}; background-size: 240px 240px; }
body.paper #photo, body.paper #shade { display: none; }
body.paper #mark { box-shadow: 0 0 0 1.5px rgb(43 39 35 / .14); }
body.paper #text { color: #2b2723; bottom: 60px; }
body.paper #outlet { color: #2f5aa8; }
body.paper #title { text-shadow: none; -webkit-line-clamp: 4; }
body.home #title { font-style: italic; font-size: 120px; }
</style></head><body><img id="photo" alt=""><div id="shade"></div><div id="mark"></div>
<div id="text"><div id="outlet"></div><div id="title"></div></div></body></html>`;
}

// Feeds often carry a thumbnail of a picture the CDN serves at any size.
export function largeImage(url) {
  const u = String(url || "");
  return u
    .replace(/(ichef\.bbci\.co\.uk\/(?:ace\/)?(?:standard|ws|news))\/\d+\//, "$1/1024/")
    // Not where the URL is signed (the Guardian's s=): a changed width fails.
    .replace(/([?&](?:w|width))=\d+/, (m, k) => (/[?&]s=/.test(u) ? m : `${k}=1200`));
}

// Long headlines step down so four lines still hold them.
const titleSize = (t, paper) => {
  const n = t.length;
  if (paper) return n > 120 ? 60 : n > 80 ? 68 : 80;
  return n > 110 ? 50 : n > 70 ? 56 : 64;
};

async function render(page, story) {
  const title = clean(story.title, 160);
  const outlet = outletName(story.link, story.source);
  await page.evaluate(({ title, outlet, image, fs, fsPaper }) => {
    document.body.className = "";
    document.getElementById("title").textContent = title;
    document.getElementById("outlet").textContent = outlet;
    const img = document.getElementById("photo");
    img.removeAttribute("src");
    const paper = () => { document.body.className = "paper"; document.body.style.setProperty("--fs", fsPaper + "px"); };
    document.body.style.setProperty("--fs", fs + "px");
    if (!image) { paper(); return; }
    return new Promise(done => {
      const t = setTimeout(() => { paper(); done(); }, 8000);
      img.onload = () => {
        clearTimeout(t);
        // A thumbnail blown up to 1200 wide looks worse than no photo at all.
        if (img.naturalWidth < 560 || img.naturalHeight < 300) paper();
        done();
      };
      img.onerror = () => { clearTimeout(t); paper(); done(); };
      img.src = image;
    });
  }, { title, outlet, image: largeImage(story.image), fs: titleSize(title, false), fsPaper: titleSize(title, true) });
  return page.screenshot({ type: "jpeg", quality: 82 });
}

async function launch() {
  let pw;
  try { pw = await import("playwright-core"); } catch { try { pw = await import("playwright"); } catch { return null; } }
  const chromium = pw.chromium || pw.default?.chromium;
  try {
    return await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  } catch (e) { console.warn(`  cards: no browser (${String(e.message).split("\n")[0]})`); return null; }
}

async function main() {
  const t0 = Date.now();
  const feed = JSON.parse(readFileSync(join(OUT_DIR, "feed.json"), "utf8"));
  const stories = storiesIn(feed).slice(0, LIMIT);
  mkdirSync(join(OUT_DIR, "s"), { recursive: true });
  mkdirSync(join(OUT_DIR, "card"), { recursive: true });

  const browser = await launch();
  let made = 0, paper = 0;
  if (browser) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const html = template();
    const pages = await Promise.all(Array.from({ length: 4 }, async () => {
      const p = await ctx.newPage();
      await p.setContent(html);
      await p.evaluate(() => document.fonts.ready);
      return p;
    }));
    // The card for anything not in the feed: the mark and the name.
    await pages[0].evaluate(() => {
      document.body.className = "paper home";
      document.getElementById("outlet").textContent = "The news, to read";
      document.getElementById("title").textContent = "Daylight";
    });
    writeFileSync(join(OUT_DIR, "card", "daylight.jpg"), await pages[0].screenshot({ type: "jpeg", quality: 86 }));

    const queue = [...stories];
    await Promise.all(pages.map(async (page) => {
      for (let s; (s = queue.shift());) {
        try {
          writeFileSync(join(OUT_DIR, "card", `${s.id}.jpg`), await render(page, s));
          s.card = 1; made++;
          if (await page.evaluate(() => document.body.classList.contains("paper"))) paper++;
        } catch (e) { console.warn(`  cards: ${s.id} ${String(e.message).split("\n")[0]}`); }
      }
    }));
    await browser.close();
  }

  for (const s of stories) {
    writeFileSync(join(OUT_DIR, "s", `${s.id}.json`), JSON.stringify({
      t: clean(s.title, 200), d: clean(s.desc, 220), o: outletName(s.link, s.source), u: s.link, ...(s.card ? { c: 1 } : {}),
    }));
  }
  console.log(`  cards: ${made}/${stories.length} rendered (${paper} on paper, no usable photo) in ${Math.round((Date.now() - t0) / 1000)}s`);
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) await main();
