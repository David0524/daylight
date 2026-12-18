/**
 * The Wall Street Journal on MSN.
 *
 * Dow Jones licenses WSJ stories to Microsoft's MSN, which publishes them
 * whole and free, credited "The Wall Street Journal". MSN's pages are built
 * from a public JSON service (assets.msn.com), the same one msn.com's own
 * pages read, and each story there names its WSJ original (`sourceHref`), so
 * a copy is matched to its WSJ story exactly, by URL.
 *
 * Two ways to a copy:
 *   - the WSJ provider's page on MSN, newest first: read every build and
 *     merged into the partner index carried between builds (partners.mjs);
 *   - Bing News, searched by headline, for a story that came and went from
 *     that page between builds. Bing names its source "The Wall Street Journal
 *     on MSN" and links the copy.
 */
import { extractFromHtml, hostOf, headlineOverlap } from "./extract.mjs";

// The key msn.com's own pages send with every request to this service.
const APIKEY = "0QfOX3Vn51YCzitbLaRkTTBadtWpgTN8NZLW0C1SEM";
const WSJ_PROFILE = "vid-y572a3ryyddhuiujs0xe2j4m4b6c3n2fp5hnux4jpsdand8h09ys";
const WSJ_PROVIDER = "AAynGx";
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async function getJson(url, timeout = 20000) {
  const r = await fetch(url, { headers: { "User-Agent": BROWSER, Accept: "application/json" }, signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`http ${r.status}`);
  return r.json();
}

export const msnUrl = (id) => `https://www.msn.com/en-us/news/other/x/ar-${id}`;
const idOf = (url) => (String(url).match(/\/ar-([A-Za-z0-9]{6,})/) || [])[1] || "";

/** A story on MSN: its text, its provider and the original it names. */
export async function msnStory(id) {
  return getJson(`https://assets.msn.com/content/view/v2/Detail/en-us/${encodeURIComponent(id)}`);
}

/** The WSJ provider's newest stories on MSN, as partner-index entries. */
export async function msnListing() {
  const j = await getJson(`https://assets.msn.com/service/news/feed/pages/providerfullpage?market=en-us&query=newest` +
    `&CommunityProfileId=${WSJ_PROFILE}&timeOut=2000&apikey=${APIKEY}`, 25000);
  const cards = (j.sections || []).flatMap(s => s.cards || []).flatMap(c => c.subCards?.length ? c.subCards : [c]);
  const at = new Date().toISOString();
  return cards.filter(c => c.type === "article" && c.id)
    .map(c => ({ list: "msn-wsj", url: msnUrl(c.id), title: c.title || "", words: [], at }));
}

/** The original an MSN story names, if it is a WSJ story: null if MSN did not answer. */
export async function msnOriginal(url, originalKey) {
  const s = await msnStory(idOf(url)).catch(() => null);
  if (!s) return null;
  return s.provider?.id === WSJ_PROVIDER && /(^|\.)wsj\.com$/.test(hostOf(s.sourceHref || "")) ? originalKey(s.sourceHref) : "";
}

// Bing News is asked at most this often per build.
const SEARCHES_PER_BUILD = 60;
let searches = 0;

/** Bing News's link to the MSN copy of a WSJ story, found by its headline. */
export async function searchMsn(item, originalKey) {
  const title = String(item.title || "").replace(/^opinion\s*\|\s*/i, "");
  // The whole headline first; then its first words alone, since Bing at times
  // answers a long query with nothing.
  for (const q of [`"Wall Street Journal" ${title}`, title.split(/\s+/).slice(0, 8).join(" ")]) {
    if (searches >= SEARCHES_PER_BUILD) return null;
    searches++;
    const hit = await bingNews(q, item, title, originalKey);
    if (hit) return hit;
  }
  return null;
}

async function bingNews(q, item, title, originalKey) {
  const r = await fetch(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss`,
    { headers: { "User-Agent": BROWSER }, signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!r?.ok) return null;
  const xml = await r.text();
  const want = originalKey(item.link);
  for (const it of xml.split("<item>").slice(1)) {
    const src = (it.match(/<News:Source>([^<]*)/) || [])[1] || "";
    if (!/^The Wall Street Journal on MSN$/i.test(src.trim())) continue;
    const link = decodeURIComponent((it.replace(/&amp;/g, "&").match(/[?&]url=([^&<]+)/) || [])[1] || "");
    const id = idOf(link);
    if (!id) continue;
    const t = (it.match(/<title>([^<]*)/) || [])[1] || "";
    if (headlineOverlap(title, t.replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')) < 0.5) continue;
    // MSN's copy names its original; only the story's own copy will do.
    const orig = await msnOriginal(msnUrl(id), originalKey);
    if (orig && orig === want) return { list: "msn-wsj", url: msnUrl(id), title: t, words: [], at: new Date().toISOString(), orig };
  }
  return null;
}

/** The text of an MSN copy, checked against the story it is meant to be. */
export async function msnCopy(entry, item, originalKey) {
  const s = await msnStory(idOf(entry.url));
  if (s.provider?.id !== WSJ_PROVIDER) return { why: "another provider" };
  if (originalKey(s.sourceHref || "") !== originalKey(item.link)) return { why: "another story" };
  const html = `<!doctype html><html><head><title>${String(s.title || "").replace(/</g, "&lt;")}</title></head>` +
    `<body><article>${s.body || ""}</article><!-- ${" ".repeat(500)} --></body></html>`;
  // A video's page carries a paragraph or two beside the video: kept, as a
  // video story, when that is what the text says it is.
  let art = extractFromHtml(html, entry.url, { minWords: 100 });
  if (!art) { const v = extractFromHtml(html, entry.url, { minWords: 25 }); if (v?.media === "video") art = v; }
  if (!art) return { why: "unreadable" };
  const hero = (s.imageResources || [])[0]?.url || "";
  return {
    art: { ...art, headline: s.title || art.headline, author: (s.authors || []).map(a => a.name).filter(Boolean).join(", "),
           date: s.publishedDateTime || "", image: art.image || hero },
    url: s.seo?.canonicalUrl || entry.url,
  };
}
