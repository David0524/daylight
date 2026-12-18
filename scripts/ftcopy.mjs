/**
 * Licensed copies of Financial Times and Economist stories.
 *
 * ft.com and economist.com refuse servers, but both papers license their
 * stories to other publishers, which run them under the original's credit:
 *
 *   FT         Australian Financial Review (afr.com; page data names the
 *              source "Financial Times", marked free), Ars Technica (its FT
 *              feed names the original by URL, free), The Irish Times (Arc
 *              content API; credited "Financial Times", metered).
 *   Economist  Hindustan Times (/theeconomist) and Mint (/economist): each
 *              copy's canonical link is the Economist URL itself, so the
 *              match is exact; marked for subscribers though the page holds
 *              the whole story. AFR / SMH (source "The Economist").
 *
 * Copies are found from each partner's own lists (section pages, news
 * sitemaps, feeds, content API) and from Bing News searched for the headline
 * in several markets. A copy counts only if it credits the original and is the
 * same story: an exact URL match, or headline + standfirst overlap (partners
 * often rewrite headlines).
 *
 * findCopy({ url, title, description, published }, { allowLocked })
 *   -> { html, via, sourceUrl, free, words, delayHours } | null
 * By default only copies the partner itself marks free are returned; pass
 * allowLocked: true to also take copies served whole but marked for
 * subscribers/metered (the caller's sealing policy decides).
 */

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const memo = new Map();

async function get(url, { json = false, timeout = 20000 } = {}) {
  const key = (json ? "j:" : "t:") + url;
  if (memo.has(key)) return memo.get(key);
  const p = (async () => {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, Accept: json ? "application/json" : "text/html,application/xhtml+xml,*/*" }, redirect: "follow", signal: AbortSignal.timeout(timeout) });
      if (!r.ok) return null;
      return json ? await r.json() : await r.text();
    } catch { return null; }
  })();
  memo.set(key, p);
  return p;
}

async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

// ── text matching ───────────────────────────────────────────────────────────
const STOP = new Set("the a an and or of to in on for at by with from as is are was were be been its it his her their our your this that these those but not no into over after before about than more most new says say said will would can could may might has have had how why what who when where which while just also out up down off us".split(" "));
const norm = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").toLowerCase();
const words = (s) => norm(s).replace(/'s\b/g, "").replace(/[^a-z0-9$%. -]+/g, " ").replace(/(\D)\.|\.(\D|$)/g, "$1 $2").split(/[\s-]+/).filter(w => w.length > 1 && !STOP.has(w));
const stem = (w) => w.replace(/(ies|es|s|ing|ed)$/, "");
const bag = (s) => new Set(words(s).map(stem));
function overlap(a, b) {
  const A = bag(a), B = bag(b);
  if (!A.size || !B.size) return { n: 0, r: 0 };
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return { n, r: n / Math.min(A.size, B.size) };
}
/** Same story? Headlines alike, or standfirsts alike, or both moderately. */
function sameStory(target, cand) {
  const t = overlap(target.title, cand.title);
  const d = target.description && cand.description ? overlap(target.description, cand.description) : { n: 0, r: 0 };
  const all = overlap(`${target.title} ${target.description || ""}`, `${cand.title} ${cand.description || ""}`);
  if (t.n >= 3 && t.r >= 0.6) return true;
  if (d.n >= 5 && d.r >= 0.6) return true;
  if (all.n >= 5 && all.r >= 0.45 && t.n >= 2) return true;
  // The original's opening lines (as Bing News quotes them) against the
  // copy's: survives a rewritten headline and standfirst.
  if (target.lead && cand.text) {
    // Partners sometimes add their own opening, so the original's lines are
    // looked for anywhere in the copy, a short stretch at a time.
    const span = Math.max(1000, target.lead.length * 3);
    for (let at = 0; at < cand.text.length; at += 200) {
      const l = overlap(target.lead, cand.text.slice(at, at + span));
      if (l.n >= 6 && l.r >= 0.6) return true;
      if (at > 20000) break;
    }
  }
  return false;
}

/** The original's first lines, from Bing News's entry for it. */
async function leadOf(target) {
  for (const mkt of ["en-gb", "en-us"]) {
    const x = await get(`https://www.bing.com/news/search?q=${encodeURIComponent(`"${target.title}"`)}&format=rss&setmkt=${mkt}`);
    for (const m of (x || "").matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      let link = decode((m[1].match(/<link>([^<]+)/) || [])[1] || "");
      const u = link.match(/[?&]url=([^&]+)/); if (u) link = decodeURIComponent(u[1]);
      if (canonUrl(link.replace(/[?#].*$/, "")) !== canonUrl(target.url)) continue;
      const d = textOf((m[1].match(/<description>([^<]*)/) || [])[1] || "");
      if (d) return d;
    }
  }
  return "";
}
const slugWords = (u) => { try { return new URL(u).pathname.split("/").pop().replace(/\.html$|\.cms$/, "").replace(/-?\d{6,}$/, "").replace(/-/g, " "); } catch { return ""; } };
const canonUrl = (u) => { try { const x = new URL(u); return (x.hostname.replace(/^www\./, "") + x.pathname).replace(/\/$/, "").toLowerCase(); } catch { return ""; } };

// ── html helpers ────────────────────────────────────────────────────────────
const decode = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const textOf = (html) => decode(String(html || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const countWords = (html) => textOf(html).split(" ").filter(Boolean).length;
/** Keep only p / h2 / h3 / blockquote / ul / li / em / strong / a; drop the rest. */
function clean(html) {
  return String(html || "")
    .replace(/<(script|style|figure|aside|iframe|noscript|x-placeholder)[\s\S]*?<\/\1>/gi, "")
    .replace(/<x-placeholder[^>]*\/?>/gi, "")
    .replace(/<(\/?)(p|h2|h3|blockquote|ul|ol|li|em|strong|i|b)(\s[^>]*)?>/gi, "<$1$2>")
    .replace(/<a\s[^>]*href="([^"]*)"[^>]*>/gi, '<a href="$1">')
    .replace(/<(?!\/?(p|h2|h3|blockquote|ul|ol|li|em|strong|i|b|a)\b)[^>]+>/gi, "")
    .replace(/<p>\s*<\/p>/g, "").trim();
}
const meta = (html, prop) => decode((html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']*)["']`, "i")) ||
  html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${prop}["']`, "i")) || [])[1] || "");
const canonicalOf = (html) => decode((html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) || html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i) || [])[1] || "");
function ldArticle(html) {
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[1]); } catch { continue; }
    for (const o of [j, ...(Array.isArray(j) ? j : []), ...(j["@graph"] || [])]) if (o && o.articleBody) return o;
  }
  return null;
}
const freeFlag = (html) => { const m = html.match(/"isAccessibleForFree"\s*:\s*"?(true|false)"?/i); return m ? m[1].toLowerCase() === "true" : null; };
// The JSON string value that follows `"key":` at index i of the page.
function jsonStringAt(html, key, from = 0) {
  const i = html.indexOf(`"${key}":"`, from);
  if (i < 0) return null;
  try { return JSON.parse(html.slice(i + key.length + 3).match(/^"(?:[^"\\]|\\.)*"/)[0]); } catch { return null; }
}

// ── partners ────────────────────────────────────────────────────────────────
// Each `read(url, target)` returns a verified copy or null.

// Nine's mastheads (AFR, SMH, The Age): the page's data names its sources.
async function readNine(url, target, origin) {
  const html = await get(url);
  if (!html) return null;
  const src = (html.match(/"sources":\[([^\]]*)\]/) || [])[1] || "";
  const want = origin === "ft" ? /financial[- ]times/i : /economist/i;
  if (!want.test(src) && !(origin === "econ" && /"byline":"The Economist"/.test(html))) return null;
  const at = html.indexOf('"asset":{');
  const body = jsonStringAt(html, "body", at > 0 ? at : 0);
  if (!body) return null;
  const cand = { title: jsonStringAt(html, "headline", at) || meta(html, "og:title"), description: jsonStringAt(html, "about", at) || meta(html, "og:description"), text: textOf(body) };
  if (!sameStory(target, cand)) return null;
  const host = new URL(url).hostname.replace(/^www\./, "");
  return { html: clean(body), via: `${{ "afr.com": "Australian Financial Review", "smh.com.au": "Sydney Morning Herald", "theage.com.au": "The Age" }[host] || host} (${origin === "ft" ? "FT" : "The Economist"})`,
    sourceUrl: url, free: freeFlag(html) === true, date: (html.match(/"firstPublished":"([^"]+)"/) || [])[1] };
}

// Hindustan Times and Mint (HT Media): canonical link is the Economist's URL.
async function readHtMedia(url, target) {
  const html = await get(url);
  if (!html) return null;
  if (canonUrl(canonicalOf(html)) !== canonUrl(target.url)) return null;
  const ld = ldArticle(html);
  let body = "";
  // Paragraphs of the story body as the page renders them.
  // Only paragraphs that belong to the story (found in its articleBody), so
  // related-story blurbs and app pitches on the page are left out.
  const ldText = ld ? norm(textOf(ld.articleBody)).replace(/\s+/g, " ") : "";
  const start = html.search(/class="[^"]*(storyDetails|storyParagraph|articleBody|mainArea)[^"]*"/);
  if (start > 0) {
    const paras = [...html.slice(start).matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map(m => m[1])
      .filter(p => { const t = norm(textOf(p)).replace(/\s+/g, " "); return t.length > 30 && (!ldText || ldText.includes(t.slice(0, 60))); });
    body = paras.map(p => `<p>${clean(p)}</p>`).join("");
  }
  if (ld && countWords(body) < 0.8 * ld.articleBody.split(/\s+/).length) {
    body = ld.articleBody.split(/\n+|(?<=[.?!”])\s{2,}/).map(p => `<p>${esc(p.trim())}</p>`).join("");
  }
  const host = new URL(url).hostname.replace(/^www\./, "");
  return { html: body, via: `${host.includes("livemint") ? "Mint" : "Hindustan Times"} (The Economist)`, sourceUrl: url,
    free: ld?.isAccessibleForFree === true || ld?.isAccessibleForFree === "True" || freeFlag(html) === true, date: ld?.datePublished };
}

// The Irish Times (Arc XP): stories credited to the Financial Times.
async function irishTimesFt(target) {
  const q = encodeURIComponent(JSON.stringify({ query: 'credits.by.org:"Financial Times"', size: 100, offset: 0 }));
  const j = await get(`https://www.irishtimes.com/pf/api/v3/content/fetch/story-feed-query?query=${q}&_website=irishtimes`, { json: true, timeout: 30000 });
  for (const e of j?.content_elements || []) {
    const cand = { title: e.headlines?.basic, description: e.subheadlines?.basic || e.description?.basic,
      text: (e.content_elements || []).filter(c => c.type === "text").slice(0, 4).map(c => textOf(c.content)).join(" ") };
    if (!sameStory(target, cand)) continue;
    const html = (e.content_elements || []).map(c =>
      c.type === "text" ? `<p>${clean(c.content)}</p>` :
      c.type === "header" ? `<h2>${clean(c.content)}</h2>` :
      c.type === "list" ? `<ul>${(c.items || []).map(i => `<li>${clean(i.content)}</li>`).join("")}</ul>` : "").join("");
    const code = e.content_restrictions?.content_code || "";
    return { html, via: "The Irish Times (FT)", sourceUrl: `https://www.irishtimes.com${e.canonical_url}`, free: code === "free", date: e.first_publish_date };
  }
  return null;
}

// Ars Technica's FT feed: each item's page names its FT original by URL.
async function arsFt(target) {
  const x = await get("https://arstechnica.com/author/financialtimes/feed/");
  if (!x) return null;
  const id = (target.url.match(/content\/([0-9a-f-]{36})/) || [])[1];
  for (const m of x.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const it = m[1];
    const link = (it.match(/<link>([^<]+)/) || [])[1];
    const title = decode((it.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1]);
    const description = textOf((it.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/) || [])[1]);
    const content0 = (it.match(/<content:encoded><!\[CDATA\[([\s\S]*?)\]\]><\/content:encoded>/) || [])[1] || "";
    const likely = sameStory(target, { title, description, text: textOf(content0) });
    if (!likely && !id) continue;
    const page = likely || overlap(target.title, title).n >= 2 ? await get(link) : null;
    if (!page) continue;
    const syn = (page.match(/"syndication_url"\s*:\s*"([^"]+)"/) || [])[1]?.replace(/\\\//g, "/") || "";
    if (!(id && syn.includes(id)) && !(likely && /financial times/i.test(page))) continue;
    const content = (it.match(/<content:encoded><!\[CDATA\[([\s\S]*?)\]\]><\/content:encoded>/) || [])[1] || "";
    return { html: clean(content), via: "Ars Technica (FT)", sourceUrl: link, free: true, date: (it.match(/<pubDate>([^<]+)/) || [])[1] };
  }
  return null;
}

// Nine mastheads' own lists: the news sitemap (newest two days) and the
// section pages where AFR runs its "From the Financial Times" stories.
const NINE_PAGES = {
  "afr.com": ["world", "world/north-america", "world/europe", "world/asia", "world/uk", "world/middle-east", "technology", "companies", "markets", "policy/economy", "wealth", "work-and-careers"],
  "smh.com.au": ["business", "world", "business/markets", "business/the-economy"],
};
async function nineSitemap(site, target, origin) {
  const brand = site.split(".")[0];
  const sources = [`https://www.${site}/sitemaps/news/brands/${brand}`, ...(NINE_PAGES[site] || []).map(p => `https://www.${site}/${p}`)];
  const pages = await Promise.all(sources.map(u => get(u)));
  const seen = new Map();
  for (const x of pages) {
    for (const m of (x || "").matchAll(/<loc>([^<]+)<\/loc>[\s\S]*?<news:title>([^<]*)<\/news:title>/g)) seen.set(m[1], decode(m[2]));
    for (const m of (x || "").matchAll(/href="(\/[a-z0-9/-]+-20\d{6}-p[0-9a-z]{5})(?:\.html)?"[^>]*>([^<]{8,})</g))
      if (!seen.has(`https://www.${site}${m[1]}`)) seen.set(`https://www.${site}${m[1]}`, decode(m[2]));
  }
  const score = (t) => Math.max(overlap(target.title, t).n, overlap(target.description || "", t).n - 1, overlap(target.lead || "", t).n - 1);
  const cands = [...seen].map(([url, title]) => ({ url, title, s: score(title) }))
    .filter(c => c.s >= 2).sort((a, b) => b.s - a.s).slice(0, 6);
  for (const c of cands) { const got = await readNine(c.url, target, origin); if (got) return got; }
  return null;
}

// A section page listing a partner's Economist copies (HT, Mint).
const LISTS = {
  ht: { pages: ["", "/page-2", "/page-3", "/page-4"].map(p => `https://www.hindustantimes.com/theeconomist${p}`), link: /https:\/\/www\.hindustantimes\.com\/[a-z-]+\/[a-z0-9-]+-10\d{12,}\.html/g },
  mint: { pages: ["", "/page-2", "/page-3"].map(p => `https://www.livemint.com/economist${p}`), link: /(?:https:\/\/www\.livemint\.com)?\/[a-z-]+\/(?:[a-z0-9-]+\/)?[a-z0-9-]+-11\d{12,}\.html/g },
};
const canonCache = new Map(); // partner page -> its canonical (economist URL)
async function listedEconomist(target, { deep = true } = {}) {
  const tslug = slugWords(target.url) + " " + target.title;
  const links = [];
  for (const [name, l] of Object.entries(LISTS)) {
    const pages = await Promise.all(l.pages.map(p => get(p)));
    for (const h of pages) for (const m of (h || "").matchAll(l.link)) {
      const u = m[0].startsWith("http") ? m[0] : `https://www.livemint.com${m[0]}`;
      if (!links.some(x => x.u === u)) links.push({ u, name, s: overlap(tslug, slugWords(u)).r });
    }
  }
  links.sort((a, b) => b.s - a.s);
  // Pages whose slug resembles the target's first; then, if asked, every
  // page on the lists (each page's canonical is remembered for later calls).
  const likely = links.filter(l => l.s >= 0.5).slice(0, 6);
  for (const l of likely) { const got = await readHtMedia(l.u, target); if (got) return got; }
  if (!deep) return null;
  const want = canonUrl(target.url);
  const rest = links.filter(l => !likely.includes(l));
  await pool(rest.filter(l => !canonCache.has(l.u)), 6, async (l) => {
    const h = await get(l.u); canonCache.set(l.u, h ? canonUrl(canonicalOf(h)) : "");
  });
  for (const l of rest) if (canonCache.get(l.u) === want) { const got = await readHtMedia(l.u, target); if (got) return got; }
  return null;
}

// Bing News, searched for the headline in several markets: partner copies
// that the lists above no longer hold.
const SEARCH_HOSTS = {
  "afr.com": (u, t, o) => readNine(u, t, o), "smh.com.au": (u, t, o) => readNine(u, t, o), "theage.com.au": (u, t, o) => readNine(u, t, o),
  "hindustantimes.com": (u, t, o) => o === "econ" ? readHtMedia(u, t) : null, "livemint.com": (u, t, o) => o === "econ" ? readHtMedia(u, t) : null,
};
async function searched(target, origin) {
  const queries = [`"${target.title}"`, target.title];
  const seen = new Set();
  for (const q of queries) {
    for (const mkt of ["en-au", "en-in", "en-gb", "en-us"]) {
      const x = await get(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&setmkt=${mkt}`);
      for (const m of (x || "").matchAll(/<item>([\s\S]*?)<\/item>/g)) {
        let link = decode((m[1].match(/<link>([^<]+)/) || [])[1] || "");
        const u = link.match(/[?&]url=([^&]+)/); if (u) link = decodeURIComponent(u[1]);
        let host; try { host = new URL(link).hostname.replace(/^www\./, ""); } catch { continue; }
        const read = SEARCH_HOSTS[host];
        if (!read || seen.has(link)) continue; seen.add(link);
        const title = decode((m[1].match(/<title>([^<]*)/) || [])[1] || "");
        if (overlap(target.title, title).n < 2 && overlap(target.description || "", title).n < 3 && overlap(target.lead || "", title).n < 3) continue;
        const got = await read(link.replace(/\?.*$/, ""), target, origin);
        if (got) return got;
      }
    }
  }
  return null;
}

// ── entry point ─────────────────────────────────────────────────────────────
export async function findCopy({ url, title, description = "", published } = {}, { allowLocked = false, deep = true } = {}) {
  const host = (() => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } })();
  const origin = /(^|\.)ft\.com$/.test(host) ? "ft" : /(^|\.)economist\.com$/.test(host) ? "econ" : null;
  if (!origin || !title) return null;
  const target = { url: url.replace(/[?#].*$/, ""), title: decode(title), description: textOf(description) };
  target.lead = await leadOf(target).catch(() => "");
  const routes = origin === "ft"
    ? [() => arsFt(target), () => nineSitemap("afr.com", target, "ft"), () => irishTimesFt(target), () => searched(target, "ft")]
    : [() => listedEconomist(target, { deep }), () => nineSitemap("afr.com", target, "econ"), () => nineSitemap("smh.com.au", target, "econ"), () => searched(target, "econ")];
  let locked = null;
  for (const route of routes) {
    let got = null;
    try { got = await route(); } catch { got = null; }
    if (!got || countWords(got.html) < 150) continue;
    const words = countWords(got.html);
    const delayHours = published && got.date ? Math.round((Date.parse(got.date) - Date.parse(published)) / 36e5 * 10) / 10 : null;
    const out = { html: got.html, via: got.via, sourceUrl: got.sourceUrl, free: !!got.free, words, delayHours };
    if (out.free) return out;
    locked = locked || out;
  }
  return allowLocked ? locked : null;
}
export const _internals = { leadOf, readNine, nineSitemap, overlap, sameStory, irishTimesFt, listedEconomist, searched };
