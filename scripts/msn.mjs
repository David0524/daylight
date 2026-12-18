/**
 * Dow Jones on MSN: The Wall Street Journal, MarketWatch and Barron's.
 *
 * Dow Jones licenses these papers' stories to Microsoft's MSN, which publishes
 * them whole and free, credited to the paper. MSN's pages are built from a
 * public JSON service (assets.msn.com), the same one msn.com's own pages read,
 * and each story there names its original (`sourceHref`), so a copy is
 * matched to its story exactly, by URL.
 *
 * Two ways to a copy:
 *   - a paper's provider page on MSN, newest first: read every build and
 *     merged into the partner index carried between builds (partners.mjs);
 *   - Bing News, searched by headline, for a story that came and went from
 *     that page between builds, or whose paper has no page read here. Bing
 *     names the source "<paper> on MSN" and links the copy.
 */
import { msnBodyWithPictures } from "./images.mjs";
import { extractFromHtml, hostOf, headlineOverlap } from "./extract.mjs";

// The key msn.com's own pages send with every request to this service.
const APIKEY = "0QfOX3Vn51YCzitbLaRkTTBadtWpgTN8NZLW0C1SEM";
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// Each paper as MSN names it, and its provider page where one is read.
export const PROVIDERS = [
  { list: "msn-wsj", host: /(^|\.)wsj\.com$/, name: "The Wall Street Journal", search: "Wall Street Journal",
    profile: "vid-y572a3ryyddhuiujs0xe2j4m4b6c3n2fp5hnux4jpsdand8h09ys" },
  { list: "msn-marketwatch", host: /(^|\.)marketwatch\.com$/, name: "MarketWatch", search: "MarketWatch",
    profile: "vid-r0r09b3muc6xnf5tv2est5f5ukjbkk67i9svrhyu3jy2pskkbems" },
  { list: "msn-barrons", host: /(^|\.)barrons\.com$/, name: "Barron's", search: "Barron's" },
];
export const providerFor = (url) => PROVIDERS.find(p => p.host.test(hostOf(url)));

async function getJson(url, timeout = 20000) {
  const r = await fetch(url, { headers: { "User-Agent": BROWSER, Accept: "application/json" }, signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`http ${r.status}`);
  return r.json();
}

export const msnUrl = (id) => `https://www.msn.com/en-us/news/other/x/ar-${id}`;
const idOf = (url) => (String(url).match(/\/ar-([A-Za-z0-9]{6,})/) || [])[1] || "";
const sameName = (a, b) => String(a || "").replace(/[’']/g, "'").toLowerCase() === b.replace(/[’']/g, "'").toLowerCase();

/** A story on MSN: its text, its provider and the original it names. */
export async function msnStory(id) {
  return getJson(`https://assets.msn.com/content/view/v2/Detail/en-us/${encodeURIComponent(id)}`);
}

/** A paper's newest stories on MSN, as partner-index entries. */
export async function msnListing(p) {
  const j = await getJson(`https://assets.msn.com/service/news/feed/pages/providerfullpage?market=en-us&query=newest` +
    `&CommunityProfileId=${p.profile}&timeOut=2000&apikey=${APIKEY}`, 25000);
  const cards = (j.sections || []).flatMap(s => s.cards || []).flatMap(c => c.subCards?.length ? c.subCards : [c]);
  const at = new Date().toISOString();
  return cards.filter(c => c.type === "article" && c.id)
    .map(c => ({ list: p.list, url: msnUrl(c.id), title: c.title || "", words: [], at }));
}

/** The original an MSN story names, if it is the paper's: null if MSN did not answer. */
export async function msnOriginal(url, p, originalKey) {
  const s = await msnStory(idOf(url)).catch(() => null);
  if (!s) return null;
  return sameName(s.provider?.name, p.name) && p.host.test(hostOf(s.sourceHref || "")) ? originalKey(s.sourceHref) : "";
}

// Bing News is asked at most this often per build.
const SEARCHES_PER_BUILD = 60;
let searches = 0;

/** Bing News's link to the MSN copy of a story, found by its headline. */
export async function searchMsn(item, originalKey) {
  const p = providerFor(item.link);
  if (!p) return null;
  const title = String(item.title || "").replace(/^opinion\s*\|\s*/i, "");
  // The whole headline first; then its first words alone, since Bing at times
  // answers a long query with nothing.
  for (const q of [`"${p.search}" ${title}`, title.split(/\s+/).slice(0, 8).join(" ")]) {
    if (searches >= SEARCHES_PER_BUILD) return null;
    searches++;
    const hit = await bingNews(q, item, title, p, originalKey);
    if (hit) return hit;
  }
  return null;
}

async function bingNews(q, item, title, p, originalKey) {
  const r = await fetch(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss`,
    { headers: { "User-Agent": BROWSER }, signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!r?.ok) return null;
  const xml = (await r.text()).replace(/&amp;/g, "&");
  const want = originalKey(item.link);
  const unescape = (t) => t.replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');
  for (const it of xml.split("<item>").slice(1)) {
    const src = unescape((it.match(/<News:Source>([^<]*)/) || [])[1] || "").trim();
    if (!sameName(src, `${p.name} on MSN`)) continue;
    const id = idOf(decodeURIComponent((it.match(/[?&]url=([^&<]+)/) || [])[1] || ""));
    if (!id) continue;
    const t = unescape((it.match(/<title>([^<]*)/) || [])[1] || "");
    if (headlineOverlap(title, t) < 0.5) continue;
    // MSN's copy names its original; only the story's own copy will do.
    const orig = await msnOriginal(msnUrl(id), p, originalKey);
    if (orig && orig === want) return { list: p.list, url: msnUrl(id), title: t, words: [], at: new Date().toISOString(), orig };
  }
  return null;
}

/** The text of an MSN copy, checked against the story it is meant to be. */
export async function msnCopy(entry, item, originalKey) {
  const p = providerFor(item.link);
  const s = await msnStory(idOf(entry.url));
  if (!p || !sameName(s.provider?.name, p.name)) return { why: "another provider" };
  if (originalKey(s.sourceHref || "") !== originalKey(item.link)) return { why: "another story" };
  const hero = (s.imageResources || [])[0]?.url || "";
  const html = `<!doctype html><html><head><title>${String(s.title || "").replace(/</g, "&lt;")}</title>` +
    (/^https:/.test(hero) ? `<meta property="og:image" content="${hero.replace(/"/g, "&quot;")}">` : "") + `</head>` +
    `<body><article>${msnBodyWithPictures(s)}</article><!-- ${" ".repeat(500)} --></body></html>`;
  // A video's page carries a paragraph or two beside the video: kept, as a
  // video story, when that is what the text says it is.
  let art = extractFromHtml(html, entry.url, { minWords: 100 });
  if (!art) { const v = extractFromHtml(html, entry.url, { minWords: 25 }); if (v?.media === "video") art = v; }
  if (!art) return { why: "unreadable" };
  return {
    art: { ...art, headline: s.title || art.headline, author: (s.authors || []).map(a => a.name).filter(Boolean).join(", "),
           date: s.publishedDateTime || "", image: art.image || hero },
    url: s.seo?.canonicalUrl || entry.url,
  };
}
