// politico.js — the full text of a POLITICO story (politico.com / politico.eu)
// from open channels, for the worker's /politico route. POLITICO's site turns
// servers away, but it publishes its stories in full in several RSS feeds
// (directly and through Feedly's public cache of them), and licenses them to
// Yahoo News and MSN, whose pages name the original POLITICO address.
//
//   import { findPoliticoCopy } from './politico.js';
//   const r = await findPoliticoCopy('https://www.politico.com/news/2026/12/18/...');
//   // r = { html, via, title } | null
//
// Order of channels:
//   1. rss.politico.com full-text feeds (content:encoded)
//   2. Feedly's public stream cache of POLITICO's full-text feeds (adds ~4-8 weeks of
//      history and the politicopicks "top stories" feed, which is full text but not
//      reachable directly; politico.eu feeds for .eu links)
//   3. Yahoo News (POLITICO syndicates there; page carries <link rel=canonical> = politico URL)
//   4. MSN (found through Bing News RSS; JSON detail carries sourceHref = politico URL)

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const MIN_TEXT = 1200; // chars of plain text to count as a full story

export const FULL_TEXT_FEEDS = [
  'politics-news', 'congress', 'white-house', 'whitehouse', 'elections', 'magazine', 'magazine-news',
].map(n => `https://rss.politico.com/${n}.xml`);

// Feeds whose Feedly copies carry full text.
export const FEEDLY_FULL_FEEDS_COM = [
  'https://www.politico.com/rss/politicopicks.xml',
  'https://rss.politico.com/politics-news.xml',
  'http://www.politico.com/rss/congress.xml',
  'https://rss.politico.com/congress.xml',
  'https://rss.politico.com/white-house.xml',
  'http://www.politico.com/rss/whitehouse.xml',
  'http://www.politico.com/p/pages/rss/elections.xml',
  'http://www.politico.com/rss/magazine.xml',
];
export const FEEDLY_FULL_FEEDS_EU = [
  'https://www.politico.eu/feed/',
  'http://www.europeanvoice.com/feed/',
  'http://www.politico.eu/section/politics/feed/',
  'http://www.politico.eu/section/foreign-affairs/feed/',
  'http://www.politico.eu/section/brexit/feed/',
  'https://www.politico.eu/country/united-kingdom/feed/',
  'https://www.politico.eu/tag/war-in-ukraine/feed/',
  'https://www.politico.eu/section/sustainability/feed/',
  'http://www.politico.eu/section/technology/feed/',
  'http://www.politico.eu/section/energy/feed/',
  'https://www.politico.eu/section/defense/feed/',
  'https://www.politico.eu/section/opinion/feed/',
  'https://www.politico.eu/newsletter/brussels-playbook/feed/',
  'https://www.politico.eu/newsletter/london-playbook/feed/',
];
// Summary-only feeds, read through Feedly only to learn a story's headline (for the Yahoo/MSN search).
const FEEDLY_TITLE_FEEDS = [
  'https://www.politico.com/rss/donald-trump.xml', 'http://www.politico.com/rss/defense.xml',
  'http://www.politico.com/rss/healthcare.xml', 'http://www.politico.com/rss/energy.xml',
  'https://rss.politico.com/technology.xml', 'http://www.politico.com/rss/economy.xml',
  'http://www.politico.com/rss/politicoinfluence.xml', 'https://rss.politico.com/trade.xml',
];

// ---------- helpers ----------
// A Cloudflare worker on the free plan may make 50 requests per call; the
// lookup stops asking at BUDGET and the later channels simply find nothing.
const BUDGET = 45;
let left = BUDGET;
async function get(url, { json = false, timeout = 15000, tries = 2 } = {}) {
  for (let a = 0; a < tries; a++) {
    if (left-- <= 0) return null;
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
      if (r.status === 429 || r.status >= 500) { const ra = +r.headers.get('retry-after') || 0; await new Promise(s => setTimeout(s, Math.min(4000, Math.max(ra * 1000, 700 * (a + 1))))); continue; }
      if (!r.ok) return null;
      return json ? await r.json() : await r.text();
    } catch { await new Promise(s => setTimeout(s, 300)); }
  }
  return null;
}
const decode = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
const textLen = html => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().length;
const norm = t => (t || '').toLowerCase().replace(/&#x27;|&#39;|[’‘']/g, "'").replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// key: host-less path without trailing slash, query, and POLITICO's trailing -0NNNNNNN id
export function storyKey(u) {
  try {
    const x = new URL(String(u).trim());
    let p = x.pathname.replace(/\/+$/, '').toLowerCase();
    p = p.replace(/^\/amp\//, '/');
    const host = x.hostname.replace(/^www\./, '');
    return { host, path: p, slugKey: p.replace(/-0\d{6,9}$/, '') };
  } catch { return null; }
}
function sameStory(a, b) {
  const x = storyKey(a), y = storyKey(b);
  if (!x || !y) return false;
  if (!/politico\.(com|eu)$/.test(x.host) || !/politico\.(com|eu)$/.test(y.host)) return false;
  return x.path === y.path || x.slugKey === y.slugKey;
}
function slugWords(u) {
  const k = storyKey(u); if (!k) return '';
  const last = k.slugKey.split('/').filter(Boolean).pop() || '';
  return last.replace(/-/g, ' ');
}
function titleSimilar(a, b) {
  const A = new Set(norm(a).split(' ').filter(w => w.length > 2)), B = new Set(norm(b).split(' ').filter(w => w.length > 2));
  if (!A.size || !B.size) return false;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size) >= 0.8;
}
const firstOk = promises => new Promise(res => {
  let left = promises.length; if (!left) return res(null);
  for (const p of promises) p.then(v => { if (v) res(v); else if (--left === 0) res(null); }, () => { if (--left === 0) res(null); });
});

// ---------- 1. rss.politico.com ----------
async function fromPoliticoRss(url) {
  return firstOk(FULL_TEXT_FEEDS.map(async f => {
    const xml = await get(f); if (!xml) return null;
    for (const it of xml.split(/<item[\s>]/).slice(1)) {
      const link = decode((it.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '').trim();
      const guid = decode((it.match(/<guid[^>]*>([\s\S]*?)<\/guid>/) || [])[1] || '').trim();
      if (!sameStory(url, link) && !sameStory(url, guid)) continue;
      const body = (it.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/) || [])[1];
      if (!body) continue;
      const html = decode(body);
      if (textLen(html) < MIN_TEXT) continue;
      const title = decode((it.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').trim();
      return { html, via: `rss:${f}`, title };
    }
    return null;
  }));
}

// ---------- 2. Feedly ----------
function urlDate(u) {
  const m = String(u).match(/\/(20\d\d)\/(\d\d)\/(\d\d)\//);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
}
const feedlyCache = new Map(); // Feedly rate-limits bursts (HTTP 429); cache streams for 3 minutes
async function feedlyStream(feed, params) {
  const q = new URLSearchParams({ streamId: 'feed/' + feed, count: '50', ...params });
  const key = q.toString(), hit = feedlyCache.get(key);
  if (hit && Date.now() - hit.t < 180e3) return hit.p;
  const p = get(`https://cloud.feedly.com/v3/streams/contents?${q}`, { json: true, tries: 2 }).then(d => {
    if (!d?.items) feedlyCache.delete(key); // don't remember failures
    return d?.items || [];
  });
  feedlyCache.set(key, { t: Date.now(), p });
  return p;
}
async function fromFeedly(url, titles) {
  const isEu = /politico\.eu/.test(url);
  const feeds = isEu ? FEEDLY_FULL_FEEDS_EU : FEEDLY_FULL_FEEDS_COM;
  const d = urlDate(url);
  const windows = [{}];
  if (d && Date.now() - d > 2 * 86400e3) windows.push({ ranked: 'oldest', newerThan: String(d - 36 * 3600e3) });
  const scan = async (feed, w, full) => {
    for (const i of await feedlyStream(feed, w)) {
      const href = i.alternate?.[0]?.href || i.originId || '';
      if (!sameStory(url, href.split('?')[0])) continue;
      if (i.title) titles.add(i.title);
      const html = i.content?.content || '';
      if (full && textLen(html) >= MIN_TEXT) return { html, via: `feedly:${feed}`, title: i.title };
    }
    return null;
  };
  const jobs = [];
  for (const f of feeds) for (const w of windows) jobs.push(scan(f, w, true));
  const r = await firstOk(jobs);
  if (r || isEu || titles.size) return r;
  // headline only, from summary feeds
  await Promise.all(FEEDLY_TITLE_FEEDS.flatMap(f => windows.map(w => scan(f, w, false))));
  return null;
}

// ---------- title discovery via Bing News ----------
async function bingNews(q, mkt) {
  const xml = await get(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss${mkt ? '&setmkt=' + mkt : ''}`);
  if (!xml) return [];
  return xml.split('<item>').slice(1).map(it => {
    const raw = decode((it.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
    let link = raw; const m = raw.match(/[?&]url=([^&]+)/); if (m) link = decodeURIComponent(m[1]);
    return { title: decode((it.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').trim(), link, source: decode((it.match(/<News:Source>([\s\S]*?)<\/News:Source>/) || [])[1] || '') };
  });
}

// ---------- 3. Yahoo News ----------
function yahooBody(page) {
  const i = page.indexOf('data-article-body="true"'); if (i < 0) return null;
  const seg = page.slice(i);
  const parts = [];
  const re = /<(p|h2|h3|blockquote)\b([^>]*)>([\s\S]*?)<\/\1>/g; let m;
  // stop at the end of the article container (first "read more"/footer marker)
  const end = seg.search(/data-testid="(?:article-footer|related)|class="[^"]*caas-readmore|<footer/);
  const body = end > 0 ? seg.slice(0, end) : seg;
  while ((m = re.exec(body))) {
    if (/sec:footer|text-muted/.test(m[2])) continue;
    const t = m[3].replace(/<(?!\/?(a|em|strong|i|b)\b)[^>]+>/g, '')
      .replace(/<a\b[^>]*?href="([^"]*)"[^>]*>/g, '<a href="$1">').trim();
    if (t && !/sec:footer/.test(m[3])) parts.push(`<${m[1]}>${t}</${m[1]}>`);
  }
  return parts.join('\n');
}
async function yahooArticle(yurl, url, tl) {
  const page = await get(yurl); if (!page) return null;
  const canon = (page.match(/<link rel="canonical" href="([^"]+)"/) || [])[1] || '';
  const isPolitico = /"provider":\{"name":"Politico"|\\"provider\\":\{\\"name\\":\\"Politico\\"|profiles\.yahoo\.com\/brands\/politico/.test(page);
  const head = decode((page.match(/<meta property="og:title" content="([^"]+)"/) || [])[1] || '');
  if (!(sameStory(url, canon) || (isPolitico && tl.some(t => titleSimilar(head, t))))) return null;
  const html = yahooBody(page);
  if (!html || textLen(html) < MIN_TEXT) return null;
  return { html, via: `yahoo:${yurl}`, title: head };
}
async function yahooSearch(q) {
  const page = await get(`https://news.search.yahoo.com/search?p=${encodeURIComponent(q)}`);
  if (!page) return [];
  const out = new Set();
  for (const m of page.matchAll(/RU=(https?(?:%3a|:)(?:%2f%2f|\/\/)[^/"]*yahoo\.com[^"]*?)\/RK=/gi)) {
    const u = decodeURIComponent(m[1]).split('?')[0];
    if (/\/(news|politics)\/.*(articles\/[a-z0-9-]+-\d{6,}|-\d{9})\.html$/.test(u)) out.add(u);
  }
  return [...out];
}
async function fromYahoo(url, titles, bing) {
  const tl = [...titles];
  const tried = new Set();
  const tryList = async list => {
    for (const y of list) {
      if (tried.has(y) || tried.size >= 6) continue; tried.add(y);
      const r = await yahooArticle(y, url, tl);
      if (r) return r;
    }
    return null;
  };
  // a) Yahoo copies that Bing News indexes (query "site:yahoo.com <title>")
  const fromBing = bing.filter(it => /^https:\/\/(www|news)\.yahoo\.com\/.*\.html/.test(it.link) && tl.some(t => titleSimilar(it.title, t))).map(it => it.link.split('?')[0]);
  let r = await tryList(fromBing); if (r) return r;
  // b) Yahoo's news sitemap (last ~2 days, headlines) and the POLITICO brand page
  // (Yahoo's news sitemap is twenty large files: too much work for a worker.)
  const c = [];
  const brand = await get('https://profiles.yahoo.com/brands/politico/');
  if (brand) for (const m of brand.matchAll(/"headline":"((?:[^"\\]|\\.)*)"[^{}]*?"url":"(https:\/\/www\.yahoo\.com\/[^"]+\.html)"/g))
    if (tl.some(t => titleSimilar(JSON.parse(`"${m[1]}"`), t))) c.push(m[2]);
  r = await tryList(c); if (r) return r;
  // c) Yahoo News search (answers some clients with a bot wall; harmless if so)
  const qs = tl.length ? [`"${tl[0]}"`] : [`${slugWords(url)} politico`];
  for (const q of qs) { r = await tryList(await yahooSearch(q)); if (r) return r; }
  return null;
}

// ---------- 4. MSN ----------
async function msnDetail(id, url, tl) {
  for (const mkt of ['en-us', 'en-gb', 'en-xl']) {
    const d = await get(`https://assets.msn.com/content/view/v2/Detail/${mkt}/${id}`, { json: true });
    if (!d?.body) continue;
    const ok = sameStory(url, d.sourceHref || '') || (/politico/i.test(d.provider?.name || '') && tl.some(t => titleSimilar(d.title, t)));
    if (!ok) return null;
    if (textLen(d.body) < MIN_TEXT) return null;
    return { html: d.body, via: `msn:${id}`, title: d.title };
  }
  return null;
}
async function fromMsn(url, titles, bing) {
  const tl = [...titles];
  const ids = [];
  const sw = new Set(norm(slugWords(url)).split(' ').filter(w => w.length > 2));
  const score = it => {
    if (tl.some(t => titleSimilar(it.title, t))) return 2;
    const w = norm(it.title).split(' ').filter(x => x.length > 2);
    return w.length ? w.filter(x => sw.has(x)).length / w.length : 0;
  };
  const cands = [];
  for (const it of bing) {
    const m = it.link.match(/msn\.com\/.*\/ar-([A-Za-z0-9]+)/);
    if (m && /politico/i.test(it.source) && !cands.some(c => c.id === m[1])) cands.push({ id: m[1], s: score(it) });
  }
  cands.sort((a, b) => b.s - a.s);
  for (const c of cands) if (c.s > 0.3) ids.push(c.id);
  for (const id of ids.slice(0, 6)) { const r = await msnDetail(id, url, tl); if (r) return r; }
  return null;
}

// ---------- main ----------
export async function findPoliticoCopy(url) {
  left = BUDGET;
  const k = storyKey(url);
  if (!k || !/politico\.(com|eu)$/.test(k.host)) return null;
  url = String(url).trim().split('#')[0].split('?')[0];
  const titles = new Set();

  const rss = /politico\.com/.test(url) ? await fromPoliticoRss(url) : null;
  if (rss) return rss;
  const fd = await fromFeedly(url, titles);
  if (fd) return fd;

  // Bing News: learn the headline(s), then look for Yahoo and MSN copies.
  const sw = slugWords(url);
  let bing = (await Promise.all([bingNews(`${sw} politico`), bingNews(`${sw} politico msn`), bingNews(sw)])).flat();
  const swSet = new Set(norm(sw).split(' ').filter(w => w.length > 2));
  const slugMatch = t => { const w = norm(t).split(' ').filter(x => x.length > 2); return w.length && swSet.size && w.filter(x => swSet.has(x)).length / Math.min(w.length, swSet.size) >= 0.85; };
  const learn = items => { for (const it of items) if (it.title && (sameStory(url, it.link) || (/politico/i.test(it.source) && slugMatch(it.title)))) titles.add(it.title.replace(/\s*(\.\.\.|…)$/, '')); };
  learn(bing);
  const tl = [...titles].slice(0, 2);
  const more = await Promise.all(tl.flatMap(t => { const plain = t.replace(/[’‘'"“”$]/g, ' ').replace(/\s+/g, ' ').trim(); return [bingNews(t), bingNews(`site:yahoo.com ${t}`), bingNews(`${plain} yahoo`), bingNews(`${t} politico msn`)]; }));
  bing = bing.concat(...more);
  learn(bing);

  const [y, m] = await Promise.all([fromYahoo(url, titles, bing), fromMsn(url, titles, bing)]);
  const c = [y, m].filter(Boolean).sort((a, b) => textLen(b.html) - textLen(a.html));
  return c[0] || null;
}

export default findPoliticoCopy;
