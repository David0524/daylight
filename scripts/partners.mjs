/**
 * Partners' own lists of the stories they republish.
 *
 * Searching for a partner's copy of a story goes through Google News, whose
 * index misses many copies and whose link resolver throttles a runner; a
 * partner that keeps a page listing what it republishes can be read directly.
 * Four lists do, measured from a runner:
 *
 *   Mint      livemint.com/wsj and livemint.com/economist -- WSJ and Economist
 *             stories. Each copy's canonical link is the original's own URL,
 *             so it is matched exactly. Most are marked for Mint's
 *             subscribers (isAccessibleForFree: false) though the page holds
 *             the whole story; those are taken only when the build can seal
 *             them (seal.mjs).
 *   Yahoo     finance.yahoo.com/topic/bloomberg -- Bloomberg's wire as Yahoo
 *             Finance runs it, including stories Google News never shows.
 *   Ars       arstechnica.com/author/financialtimes -- FT stories Ars
 *             Technica runs under licence, about two a week, mostly tech and
 *             business. Google News indexes FT only at ft.com, so this list
 *             is the one way to a free FT copy. Each page names its original
 *             (`syndication_url`), so a copy is matched to its FT story by
 *             the FT's own id rather than by headline, which Ars often
 *             rewrites.
 *
 * Each list holds only the newest couple of dozen, so every build merges what
 * it sees into an index carried forward between builds. Entries are matched
 * on the headline words in the copy's URL; the copy itself must then credit
 * the original and carry the same headline before it is used.
 */
import { extractFromHtml, fetchHtml, hostOf, headlineOverlap } from "./extract.mjs";
import { credits, publisherFor, subscriberOnly } from "./syndicated.mjs";
import { PROVIDERS as MSN, providerFor as msnProvider, msnListing, msnOriginal, msnCopy, searchMsn } from "./msn.mjs";

export const LISTINGS = [
  // Mint's section pages link its own stories as well; reading each new
  // entry's canonical link (`originalId`) sorts the copies from the rest.
  { list: "mint-wsj", page: "https://www.livemint.com/wsj", original: /(^|\.)wsj\.com$/, via: "Mint (WSJ)",
    link: /(?:https:\/\/www\.livemint\.com)?(\/[a-z0-9-]+\/(?:[a-z0-9-]+\/)?([a-z0-9-]+)-(\d{12,})\.html)/g,
    url: (m) => `https://www.livemint.com${m[1]}`, slug: (m) => m[2], originalId: true },
  { list: "mint-economist", page: "https://www.livemint.com/economist", original: /(^|\.)economist\.com$/,
    via: "Mint (The Economist)",
    link: /(?:https:\/\/www\.livemint\.com)?(\/[a-z0-9-]+\/(?:[a-z0-9-]+\/)?([a-z0-9-]+)-(\d{12,})\.html)/g,
    url: (m) => `https://www.livemint.com${m[1]}`, slug: (m) => m[2], originalId: true },
  { list: "yahoo-bloomberg", page: "https://finance.yahoo.com/topic/bloomberg/", original: /(^|\.)bloomberg\.com$/,
    via: "Yahoo Finance (Bloomberg)",
    link: /https:\/\/finance\.yahoo\.com\/(?:[a-z0-9-]+\/)*articles\/([a-z0-9-]+)-(\d{6,})\.html/g,
    url: (m) => m[0] },
  // Kanebridge's front page mixes its own stories with WSJ's; the Dow Jones
  // copyright line on a page is what marks a WSJ one.
  { list: "kanebridge-wsj", page: "https://kanebridgenews.com/", original: /(^|\.)wsj\.com$/, via: "Kanebridge News (WSJ)",
    link: /https:\/\/kanebridgenews\.com\/([a-z0-9]+(?:-[a-z0-9]+){3,})\/?(?=["'<\s])/g,
    url: (m) => `https://kanebridgenews.com/${m[1]}/` },
  // MSN runs Dow Jones stories whole and free under licence; each names its
  // original, so it is matched exactly (msn.mjs).
  ...MSN.filter(p => p.profile).map(p => ({ list: p.list, original: p.host, via: `MSN (${p.name})`,
    read: () => msnListing(p), originalOf: (url) => msnOriginal(url, p, originalKey), originalId: true })),
  { list: "ars-ft", page: "https://arstechnica.com/author/financialtimes/feed/", original: /(^|\.)ft\.com$/,
    via: "Ars Technica (FT)",
    link: /<link>(https:\/\/arstechnica\.com\/[a-z-]+\/\d{4}\/\d{2}\/([a-z0-9-]+)\/)<\/link>/g,
    url: (m) => m[1], slug: (m) => m[2], originalId: true },
];

// The FT's id for a story: the UUID in ft.com/content/<id>.
export const ftId = (url) => (String(url || "").match(/ft\.com\/content\/([0-9a-f-]{36})/i) || [])[1]?.toLowerCase() || "";

// A story's key for exact matching: the FT's id, or host and path.
export function originalKey(url) {
  const id = ftId(url);
  if (id) return id;
  try { const u = new URL(url); return (hostOf(url) + u.pathname).replace(/\/$/, "").toLowerCase(); } catch { return ""; }
}

// The original a partner's page says it republishes: Ars Technica writes it
// into the page's data as syndication_url, Mint as the canonical link.
async function originalOf(url, spec) {
  const got = await fetchHtml(url, "browser", 20000).catch(() => ({}));
  if (!got.html) return null;
  const m = got.html.match(/"syndication_url"\s*:\s*"([^"]+)"/) ||
            got.html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ||
            got.html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i);
  const orig = m ? m[1].replace(/\\\//g, "/") : "";
  // null: the page did not answer, ask again; "": it names no original.
  return orig && spec.original.test(hostOf(orig)) ? originalKey(orig) : "";
}
// Pages read per list per build to find their originals, newest first; the
// rest wait for the next build.
const ORIGINALS_PER_BUILD = 40;
const INDEX_DAYS = 4;
// Ars runs FT stories days after the FT does, and a story stays in a
// month-long category for weeks; its entries are kept long enough to match.
const KEEP_DAYS = { "ars-ft": 30 };

const slugWords = (slug) => slug.split("-").filter(Boolean);
const words = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
  .replace(/[’']/g, "").replace(/&/g, " and ").split(/[^a-z0-9]+/).filter(Boolean);

async function listing(spec) {
  const got = await fetchHtml(spec.page, "browser", 25000).catch(() => ({}));
  if (!got.html) throw new Error(`http ${got.status || "failed"}`);
  const out = new Map();
  for (const m of got.html.matchAll(spec.link)) {
    const url = spec.url(m);
    const slug = spec.slug ? spec.slug(m) : m[1];
    if (spec.list === "kanebridge-wsj" && /^(advertise|about|contact|privacy|terms|subscribe|category|tag|author)/.test(slug)) continue;
    if (!out.has(url)) out.set(url, { list: spec.list, url, words: slugWords(slug), at: new Date().toISOString() });
  }
  return [...out.values()];
}

/** Merge the partners' current lists into the carried-forward index. */
export async function refreshListings(prev = [], log = () => {}) {
  const byUrl = new Map((Array.isArray(prev) ? prev : []).map(e => [e.url, e]));
  for (const spec of LISTINGS) {
    try {
      const got = spec.read ? await spec.read() : await listing(spec);
      // An entry keeps the time it was first seen, which is about when the
      // partner published it.
      got.forEach(e => { if (!byUrl.has(e.url)) byUrl.set(e.url, e); });
      // Where the partner names its original, each new entry is read once
      // for it; an entry whose page did not answer is asked again next build.
      let named = 0;
      if (spec.originalId) {
        // What the list shows now first, then older entries newest first.
        const onPage = new Set(got.map(e => e.url));
        const todo = [...byUrl.values()].filter(e => e.list === spec.list && e.orig === undefined)
          .sort((a, b) => onPage.has(b.url) - onPage.has(a.url) || (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
          .slice(0, ORIGINALS_PER_BUILD);
        for (const e of todo) {
          const id = spec.originalOf ? await spec.originalOf(e.url) : await originalOf(e.url, spec);
          if (id !== null) { e.orig = id; if (id) named++; }
        }
      }
      log(`    ${String(got.length).padStart(3)}  ${spec.list}${spec.originalId ? ` (${named} newly matched to their originals)` : ""}`);
    } catch (e) { log(`    miss  ${spec.list} (${e.message})`); }
  }
  return [...byUrl.values()].filter(e =>
    (Date.parse(e.at) || 0) > Date.now() - (KEEP_DAYS[e.list] || INDEX_DAYS) * 864e5);
}

/**
 * The listed copy of `item`, by the headline words in its URL. Mint's URLs
 * carry the whole headline, Yahoo's its first five or so words; either way
 * nearly every word in the URL must be in the story's headline, and the copy's
 * own headline must then match before it is read.
 */
export function findListed(item, index) {
  const host = hostOf(item.link);
  const specs = LISTINGS.filter(s => s.original.test(host)).map(s => s.list);
  if (!specs.length) return [];
  const title = String(item.title || "").replace(/^opinion\s*\|\s*/i, "");
  const T = new Set(words(title));
  const pub = Date.parse(item.pubDate || "") || Date.now();
  // A copy that names its original is matched on that alone.
  const id = originalKey(item.link);
  const exact = id ? index.filter(e => specs.includes(e.list) && e.orig === id) : [];
  if (exact.length) return exact.slice(0, 1);
  return index
    .filter(e => specs.includes(e.list) && e.words.length >= 3 && e.orig === undefined)
    .filter(e => Math.abs((Date.parse(e.at) || pub) - pub) < 3 * 864e5)
    .map(e => ({ e, cover: e.words.filter(w => T.has(w)).length / e.words.length }))
    .filter(x => x.cover >= 0.8)
    .sort((a, b) => b.cover - a.cover || b.e.words.length - a.e.words.length)
    .slice(0, 2)
    .map(x => x.e);
}

// `sealing`: the build can publish text sealed (see seal.mjs), so a copy the
// partner marks subscriber-only -- Mint puts the whole of it in the page and
// hides it with script -- is taken, marked to be sealed.
export async function listedCopy(item, { index = [], sealing = false, log = () => {} } = {}) {
  const title = String(item.title || "").replace(/^opinion\s*\|\s*/i, "");
  let found = findListed(item, index);
  // MSN's copy is free and whole: looked for by headline when the index
  // missed it, and tried first.
  const onMsn = msnProvider(item.link);
  if (onMsn && !found.some(e => e.list === onMsn.list)) {
    const hit = await searchMsn(item, originalKey).catch(() => null);
    if (hit) { index.push(hit); found = [hit, ...found]; }
  }
  const isMsn = (e) => e.list.startsWith("msn-");
  found.sort((a, b) => isMsn(b) - isMsn(a));
  const pub = publisherFor(item.link);
  for (const e of found) {
    if (isMsn(e)) {
      const got = await msnCopy(e, item, originalKey).catch(err => ({ why: err.message }));
      if (!got.art) { log(`listed:${e.list}:${got.why}`); continue; }
      log(`listed:${e.list}:${got.art.words}w`);
      return { type: "article", ...got.art, source: got.url, via: `MSN (${onMsn.name})` };
    }
    if (!pub) continue;
    const spec = LISTINGS.find(s => s.list === e.list);
    let got = await fetchHtml(e.url, "browser", 20000).catch(() => ({}));
    if (!got.html) { log(`listed:${e.list}:http${got.status || "-"}`); continue; }
    const locked = subscriberOnly(got.html);
    if (locked && !sealing) { log(`listed:${e.list}:subscriber-only`); continue; }
    const art = extractFromHtml(got.html, got.url || e.url);
    if (!art || art.partial || art.words < 150) { log(`listed:${e.list}:${art ? art.words + "w" : "unreadable"}`); continue; }
    // A copy matched by the original's own id may carry the partner's headline.
    if (!e.orig && headlineOverlap(title, art.headline || "") < 0.6) { log(`listed:${e.list}:another story`); continue; }
    if (!credits(got.html, art, pub, got.url || e.url)) { log(`listed:${e.list}:uncredited`); continue; }
    log(`listed:${e.list}:${art.words}w${locked ? "(sealed)" : ""}`);
    return { type: "article", ...art, source: got.url || e.url, via: spec.via, ...(locked ? { seal: 1 } : {}) };
  }
  return null;
}

// ── Partner feeds ───────────────────────────────────────────────────────────
//
// A partner's list read as a feed in its own right, for a tab that shows the
// original's stories as partners publish them openly: Bloomberg's tab lists
// the Bloomberg stories Yahoo Finance runs, and WSJ's tab adds the WSJ stories
// Mint and Kanebridge make free. Each copy is checked once -- free, credited
// to the original, readable -- and the verdict is kept in the index, so a
// build fetches only what is new on the lists.

// Bump when the checks below change, so copies turned down under the old
// ones are looked at again.
const CHECK_VERSION = 1;

export const PARTNER_FEEDS = {
  "yahoo-bloomberg": { lists: ["yahoo-bloomberg"], origin: "bloomberg.com" },
  "wsj-free": { lists: ["mint-wsj", "kanebridge-wsj"], origin: "wsj.com" },
  // The Economist's stories as Mint runs them, about a week later.
  "economist": { lists: ["mint-economist"], origin: "economist.com" },
};

const metaContent = (html, prop) =>
  (html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']*)["']`, "i")) ||
   html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${prop}["']`, "i")) || [])[1] || "";
const unescape = (t) => t.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x27;/g, "'");

async function check(entry, origin, via, sealing = false) {
  const pub = publisherFor(`https://www.${origin}/x`);
  const got = await fetchHtml(entry.url, "browser", 20000).catch(() => ({}));
  entry.checked = new Date().toISOString();
  entry.cv = CHECK_VERSION;
  if (!got.html) { entry.ok = false; entry.why = `http${got.status || "-"}`; delete entry.checked; return null; }
  const locked = subscriberOnly(got.html);
  if (locked && !sealing) { entry.ok = false; entry.why = "subscriber-only"; return null; }
  const art = extractFromHtml(got.html, got.url || entry.url);
  if (!art || art.partial || art.words < 150) { entry.ok = false; entry.why = art ? `${art.words}w` : "unreadable"; return null; }
  if (!credits(got.html, art, pub, got.url || entry.url)) { entry.ok = false; entry.why = "uncredited"; return null; }
  const when = Date.parse(art.date) || Date.parse(entry.at);
  entry.ok = true;
  if (locked) entry.why = "subscriber-only"; else delete entry.why;
  entry.item = {
    title: art.headline,
    desc: unescape(metaContent(got.html, "og:description") || metaContent(got.html, "description")).slice(0, 300),
    image: art.image || "",
    pubDate: new Date(when).toISOString(),
  };
  return { type: "article", ...art, source: got.url || entry.url, via, ...(locked ? { seal: 1 } : {}) };
}

/**
 * The items of a partner feed, newest first, and the text of any copy read
 * while checking it (keyed by URL), so the article step need not read it again.
 */
// Pages read per partner feed per build; the rest wait for the next build.
const CHECKS_PER_BUILD = 60;

export async function partnerFeed(name, index, { log = () => {}, limit = 30, sealing = false } = {}) {
  const feed = PARTNER_FEEDS[name];
  if (!feed) return { items: [], texts: new Map() };
  const texts = new Map();
  const entries = index.filter(e => feed.lists.includes(e.list))
    .sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
  let fresh = 0;
  for (const e of entries) {
    // A subscriber-only copy turned down is looked at again once it can be sealed.
    const recheck = sealing && e.why === "subscriber-only" && !e.ok;
    if (e.checked && e.cv === CHECK_VERSION && !recheck) continue;
    if (fresh >= CHECKS_PER_BUILD) continue;
    // A link on the list's page that names no original is Mint's own story.
    if (e.orig === "") { e.ok = false; e.why = "not a copy"; e.checked = new Date().toISOString(); e.cv = CHECK_VERSION; continue; }
    const spec = LISTINGS.find(s => s.list === e.list);
    const art = await check(e, feed.origin, spec.via, sealing);
    fresh++;
    if (art) texts.set(e.url, art);
  }
  const items = entries.filter(e => e.ok && e.item?.title)
    .map(e => ({ ...e.item, link: e.url, source: feed.origin, origin: feed.origin }))
    .sort((a, b) => (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0))
    .slice(0, limit);
  const rejected = entries.filter(e => e.ok === false).reduce((m, e) => (m[e.why] = (m[e.why] || 0) + 1, m), {});
  log(`    ${String(items.length).padStart(3)}  partner:${name} (${fresh} checked this build; turned down: ${JSON.stringify(rejected)})`);
  return { items, texts };
}
