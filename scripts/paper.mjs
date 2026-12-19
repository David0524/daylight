/**
 * The morning paper's back pages: the comics, the word of the day, NASA's
 * Astronomy Picture of the Day and the Lichess puzzle of the day.
 *
 * Both live on sites a browser cannot read cross-origin, so the build reads
 * them and publishes paper.json beside feed.json. Each source keeps its last
 * week of entries, dated, so the page can print the one that belongs to its
 * own edition date in the reader's time zone rather than the runner's.
 *
 * The page lays its pages out before the pictures arrive, so every strip
 * carries its width and height, read here from the image file's header.
 *
 * Anything a run cannot reach is carried forward from the last published
 * paper.json, so one bad fetch never empties the comics page.
 *
 *   node scripts/paper.mjs [outDir]       (also called from build-feed.mjs)
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { puzzleLine } from "./chess.mjs";
import { readCentury } from "./century.mjs";

// GoComics refuses scripts and browsers alike from a build runner, but
// answers link previewers, whose job is the og:image this reads.
const UA_PREVIEW = "facebookexternalhit/1.1";
const DATA_BASE = "https://raw.githubusercontent.com/David0524/daylight/data";
// Feeds are read as what this is, a feed reader; some refuse a browser's name.
const UA_READER = "Daylight/1.0 (feed reader; +https://github.com/David0524/daylight)";
const KEEP_DAYS = 8;

const withTimeout = (p, ms, label) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${label} timed out`)), ms))]);

async function get(url, { as = "text", ms = 20000, accept = "*/*", ua = UA_READER } = {}) {
  const r = await withTimeout(fetch(url, { headers: { "User-Agent": ua, Accept: accept }, redirect: "follow" }), ms, url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return as === "buffer" ? Buffer.from(await r.arrayBuffer()) : as === "json" ? r.json() : r.text();
}

const strip = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? strip(m[1]).trim() : "";
};
function decode(str) {
  return String(str || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => d === "149" ? "•" : String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&hellip;/g, "…").replace(/&mdash;/g, "—").replace(/&ndash;/g, "–")
    .replace(/&lsquo;/g, "‘").replace(/&rsquo;/g, "’").replace(/&ldquo;/g, "“").replace(/&rdquo;/g, "”")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
const text = (html) => decode(String(html || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
const items = (xml) => [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map(m => m[2]);
const isoDay = (d) => new Date(d).toISOString().slice(0, 10);

// ── Image sizes ─────────────────────────────────────────────────────────────
// Width and height from the first bytes of a PNG, GIF, JPEG or WebP.
export function imageSize(b) {
  if (!b || b.length < 24) return null;
  if (b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.toString("ascii", 0, 3) === "GIF") return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    const kind = b.toString("ascii", 12, 16);
    if (kind === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (kind === "VP8L") { const n = b.readUInt32LE(21); return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 }; }
    if (kind === "VP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    return null;
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

async function sized(entry) {
  if (!entry?.img) return null;
  if (entry.w && entry.h) return entry;
  try {
    const dim = imageSize(await get(entry.img, { as: "buffer", accept: "image/*" }));
    return dim?.w && dim?.h ? { ...entry, ...dim } : null;
  } catch { return null; }
}

// ── Comics ──────────────────────────────────────────────────────────────────
// `kind` says how a source is read. Strips (wide, a row of panels) and panels
// (one square drawing) are laid out differently on the page.
export const COMICS = [
  // Daily newspaper strips, as GoComics publishes them. Read from each day's
  // own page, whose og:image is the strip.
  { id: "calvinandhobbes", name: "Calvin and Hobbes", by: "Bill Watterson", kind: "gocomics", shape: "strip" },
  { id: "peanuts", name: "Peanuts", by: "Charles M. Schulz", kind: "gocomics", shape: "strip" },
  { id: "garfield", name: "Garfield", by: "Jim Davis", kind: "gocomics", shape: "strip" },
  { id: "pearlsbeforeswine", name: "Pearls Before Swine", by: "Stephan Pastis", kind: "gocomics", shape: "strip" },
  // The New Yorker's daily cartoon on the news: the editorial cartoon.
  { id: "newyorker", name: "The Daily Cartoon", by: "The New Yorker", kind: "rss", shape: "panel",
    feed: "https://www.newyorker.com/feed/cartoons/daily-cartoon", credit: (b) => text(tag(b, "dc:creator")) },
  // xkcd is published under CC BY-NC 2.5.
  { id: "xkcd", name: "xkcd", by: "Randall Munroe", kind: "xkcd", shape: "any" },
  { id: "smbc", name: "Saturday Morning Breakfast Cereal", by: "Zach Weinersmith", kind: "rss", shape: "any",
    feed: "https://www.smbc-comics.com/comic/rss" },
  { id: "explosm", name: "Cyanide & Happiness", by: "Explosm", kind: "rss", shape: "any",
    feed: "https://explosm.net/rss.xml" },
  { id: "poorlydrawnlines", name: "Poorly Drawn Lines", by: "Reza Farazmand", kind: "rss", shape: "any",
    feed: "https://poorlydrawnlines.com/feed/" },
  { id: "pbf", name: "The Perry Bible Fellowship", by: "Nicholas Gurewitch", kind: "rss", shape: "any",
    feed: "https://pbfcomics.com/feed/" },
];

// A feed item's picture: a media tag, or the first real image in its HTML.
function feedImage(b) {
  const media = b.match(/<media:(?:thumbnail|content)[^>]+url=["']([^"']+)["']/i)?.[1]
    || b.match(/<enclosure[^>]+type=["']image[^"']*["'][^>]+url=["']([^"']+)["']/i)?.[1]
    || b.match(/<enclosure[^>]+url=["']([^"']+)["'][^>]+type=["']image/i)?.[1];
  if (media) return decode(media);
  const html = decode(strip(tag(b, "content:encoded") || tag(b, "description") || tag(b, "content")));
  for (const m of html.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi)) {
    const src = m[1];
    if (/^https?:\/\//.test(src) && !/(feedburner|pixel|gravatar|emoji|share|button|logo)/i.test(src)) return src;
  }
  return "";
}

async function readRss(c) {
  const xml = await get(c.feed, { accept: "application/rss+xml, application/xml, text/xml, */*" });
  const out = [];
  for (const b of items(xml).slice(0, 10)) {
    const img = feedImage(b);
    const date = tag(b, "pubDate") || tag(b, "published") || tag(b, "updated");
    if (!img || !date || !Number.isFinite(Date.parse(date))) continue;
    const link = decode(tag(b, "link") || b.match(/<link[^>]+href=["']([^"']+)/i)?.[1] || "");
    const title = text(tag(b, "title")).replace(/^Daily Cartoon:\s*/i, "").replace(/^Comic for [\d.]+\s*-\s*/i, "")
      .replace(/^Saturday Morning Breakfast Cereal\s*-\s*/i, "");
    out.push({ date: isoDay(date), at: new Date(date).toISOString(), title, img, link, ...(c.credit ? { by: c.credit(b) } : {}) });
  }
  return out;
}

async function readXkcd() {
  const latest = await get("https://xkcd.com/info.0.json", { as: "json" });
  const nums = [latest.num, latest.num - 1, latest.num - 2];
  const all = await Promise.all(nums.map(n => n === latest.num ? latest : get(`https://xkcd.com/${n}/info.0.json`, { as: "json" }).catch(() => null)));
  return all.filter(Boolean).map(x => ({
    date: `${x.year}-${String(x.month).padStart(2, "0")}-${String(x.day).padStart(2, "0")}`,
    title: x.safe_title || x.title, img: x.img, alt: x.alt, link: `https://xkcd.com/${x.num}/`,
  }));
}

async function readGoComics(c) {
  const out = [];
  // Today's and the two days before, by the runner's clock: whichever day
  // the page's edition falls on, its strip is among them.
  for (let back = 0; back < 3; back++) {
    const d = new Date(Date.now() - back * 864e5);
    const ymd = d.toISOString().slice(0, 10);
    const url = `https://www.gocomics.com/${c.id}/${ymd.replace(/-/g, "/")}`;
    try {
      const html = await get(url, { accept: "text/html", ua: UA_PREVIEW });
      const img = decode(html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i)?.[1]
        || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image/i)?.[1] || "");
      // The site's own card, not a strip, when the day has none.
      if (!img || /social|logo|default|og-image/i.test(img)) continue;
      out.push({ date: ymd, title: c.name, img, link: url });
    } catch {}
  }
  return out;
}

async function readComic(c) {
  const list = c.kind === "xkcd" ? await readXkcd() : c.kind === "gocomics" ? await readGoComics(c) : await readRss(c);
  const cutoff = isoDay(Date.now() - KEEP_DAYS * 864e5);
  const recent = list.filter(e => e.date >= cutoff).slice(0, 4);
  // A page is about as tall as it is twice wide; a comic much taller than
  // that (xkcd's long ones) cannot be printed legibly, so it waits for the
  // next one.
  return (await Promise.all(recent.map(sized))).filter(e => e && e.h / e.w <= 2.2);
}

// ── Word of the day ─────────────────────────────────────────────────────────
// Merriam-Webster's feed: the word, how it is said, its part of speech, the
// definition, an example, and the "Did you know?" note.
export function parseWords(xml) {
  return items(xml).slice(0, 10).map(b => {
    const word = text(tag(b, "title"));
    const date = tag(b, "pubDate");
    const html = decode(strip(tag(b, "description")));
    const head = html.match(/<strong>\s*([^<]+?)\s*<\/strong>\s*•\s*([^•]*?)\s*•\s*<em>([^<]+)<\/em>/i);
    const paras = [...html.matchAll(/<p>([\s\S]*?)<\/p>/gi)].map(m => text(m[1])).filter(Boolean);
    // The definition is the first paragraph of the entry; the headword line
    // (word • \\say\\ • noun) sits in front of it in the same block.
    const defHtml = html.match(/<\/em>\s*<br\s*\/?>\s*<p>([\s\S]*?)<\/p>/i)?.[1] || "";
    const def = text(defHtml) || (paras.find(p => !/^Merriam-Webster's Word of the Day/i.test(p) && !p.startsWith("//") && !/^See the entry/i.test(p) && !/^Examples?:/i.test(p)) || "")
      .replace(/^.*?•.*?•\s*\S+\s*/, "");
    const usage = (paras.find(p => p.startsWith("//")) || "").replace(/^\/\/\s*/, "");
    const exIdx = html.search(/<strong>\s*Examples?:/i);
    const example = exIdx >= 0 ? text(html.slice(exIdx).match(/<p>([\s\S]*?)<\/p>/i)?.[1] || "") : "";
    const dykIdx = html.search(/<strong>\s*Did you know\?/i);
    const didYouKnow = dykIdx >= 0 ? text(html.slice(dykIdx).match(/<p>([\s\S]*?)<\/p>/i)?.[1] || "") : "";
    return {
      date: date ? new Date(date).toISOString().slice(0, 10) : "",
      word,
      say: head ? text(head[2]).replace(/^\\|\\$/g, "") : "",
      pos: head ? text(head[3]) : "",
      short: text(tag(b, "merriam:shortdef")),
      def, usage, example, didYouKnow,
      link: decode(tag(b, "link")),
    };
  }).filter(w => w.word && w.date && w.def);
}

// ── Astronomy Picture of the Day ───────────────────────────────────────────
// NASA's own feed of the last month's pictures. A day whose picture is a
// video (no image file) is left out; the paper simply has no sky page then.
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
export function parseApod(xml) {
  return items(xml).map(it => {
    const link = text(strip(tag(it, "link")));
    const m = link.match(/apod-(\d{4})-([a-z]+)-(\d{1,2})/);
    const hd = text(strip(tag(it, "apod:hdurl")));
    if (!m || !/\.(jpe?g|png|gif|webp)$/i.test(hd)) return null;
    const date = `${m[1]}-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    // NASA's resizer serves the print size; the full file is for the zoom.
    const print = hd.replace("/content/dam/", "/dynamicimage/assets/") + "?w=1200&h=1200&fit=clip";
    return {
      date, title: text(strip(tag(it, "title"))), link,
      text: text(strip(tag(it, "apod:explanation"))).replace(/^Explanation:\s*/i, "")
        .replace(/\s*Tomorrow's picture:.*$/is, "").replace(/\s+--\s+/g, "\u2009—\u2009").replace(/--/g, "—"),
      credit: text(strip(tag(it, "apod:credit"))).replace(/\s*;?\s*h\/t:.*$/i, ""),
      img: print, full: hd,
    };
  }).filter(Boolean);
}

// ── The Lichess puzzle of the day ────────────────────────────────────────────
// The position to solve and its answer, worked out move by move (scripts/
// chess.mjs) so the page can show the board after each.
async function readPuzzle() {
  const d = JSON.parse(await get("https://lichess.org/api/puzzle/daily", { accept: "application/json" }));
  const p = d.puzzle, mate = (p.themes || []).some(t => /^mate/.test(t));
  const line = puzzleLine(p.fen, p.solution, { mate });
  const players = d.game?.players || [];
  return {
    date: isoDay(Date.now()), id: p.id, rating: p.rating, themes: p.themes || [],
    fen: p.fen, lastMove: p.lastMove, toPlay: line.toPlay, steps: line.steps,
    game: d.game?.id, white: players.find(x => x.color === "white")?.name, black: players.find(x => x.color === "black")?.name,
  };
}

async function published() {
  try {
    const r = await withTimeout(fetch(`${DATA_BASE}/paper.json`, { headers: { "Cache-Control": "no-cache" } }), 20000, "paper.json");
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

export async function buildPaper(log = console.log) {
  const prev = await published();
  const comics = {};
  await Promise.all(COMICS.map(async (c) => {
    let got = [];
    try { got = await readComic(c); } catch (e) { log(`    ${c.id}: ${e.message}`); }
    // Carried forward: entries the last build had that this one could not
    // reach, while they are still recent.
    const cutoff = isoDay(Date.now() - KEEP_DAYS * 864e5);
    const old = (prev?.comics?.[c.id]?.items || []).filter(e => e.date >= cutoff && !got.some(g => g.img === e.img));
    const all = [...got, ...old].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
    if (all.length) comics[c.id] = { name: c.name, by: c.by, shape: c.shape, items: all };
    log(`    ${c.id.padEnd(18)} ${got.length} read${old.length ? `, ${old.length} carried` : ""}`);
  }));

  let words = [];
  try { words = parseWords(await get("https://www.merriam-webster.com/wotd/feed/rss2", { accept: "application/rss+xml, */*" })); }
  catch (e) { log(`    word of the day: ${e.message}`); }
  if (!words.length) words = prev?.words || [];
  log(`    word of the day: ${words[0]?.word || "none"}`);

  // Kept a week, by date, like the comics.
  const cutoff = isoDay(Date.now() - KEEP_DAYS * 864e5);
  const keep = (got, old, same) => [...got, ...(old || []).filter(o => o.date >= cutoff && !got.some(g => same(g, o)))]
    .filter(e => e.date >= cutoff).sort((a, b) => b.date.localeCompare(a.date)).slice(0, KEEP_DAYS);

  let apod = [];
  try {
    const got = await Promise.all(parseApod(await get("https://science.nasa.gov/feed/apod-basic/", { accept: "application/rss+xml, */*", ua: UA_PREVIEW })).slice(0, 3).map(sized));
    apod = got.filter(Boolean);
  } catch (e) { log(`    astronomy picture: ${e.message}`); }
  apod = keep(apod, prev?.apod, (a, b) => a.date === b.date);
  log(`    astronomy picture: ${apod[0] ? `${apod[0].date} ${apod[0].title}` : "none"}`);

  let chess = [];
  try { chess = [await readPuzzle()]; } catch (e) { log(`    chess puzzle: ${e.message}`); }
  chess = keep(chess, prev?.chess, (a, b) => a.date === b.date || a.id === b.id);
  log(`    chess puzzle: ${chess[0] ? `${chess[0].date} #${chess[0].id}` : "none"}`);

  // 100 Years Ago Today: the front page printed on this day in the year
  // a century back, for today's edition and tomorrow's (the paper's day
  // runs on Eastern time, and a build can come before or after midnight).
  let century = [];
  const etNow = Date.now() - 5 * 3600e3;
  for (const ahead of [0, 1]) {
    const date = isoDay(etNow + ahead * 864e5);
    if ((prev?.century || []).some(c => c.date === date)) continue;
    const printed = `${+date.slice(0, 4) - 100}${date.slice(4)}`;
    try {
      const got = await readCentury(printed, get);
      if (got) century.push({ date, ...got });
      log(`    100 years ago: ${printed} ${got ? `${got.paper}, ${got.heads.length} headlines` : "no paper"}`);
    } catch (e) { log(`    100 years ago ${printed}: ${e.message}`); }
  }
  century = keep(century, prev?.century, (a, b) => a.date === b.date);

  // Kept in the order the page should print them.
  const ordered = Object.fromEntries(COMICS.filter(c => comics[c.id]).map(c => [c.id, comics[c.id]]));
  return { generatedAt: new Date().toISOString(), comics: ordered, words, apod, chess, century };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const out = process.argv[2] || "dist";
  mkdirSync(out, { recursive: true });
  const paper = await buildPaper();
  writeFileSync(join(out, "paper.json"), JSON.stringify(paper));
  console.log(`  paper.json: ${Object.keys(paper.comics).length} comics, ${paper.words.length} words`);
}
