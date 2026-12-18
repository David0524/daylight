/**
 * Editorial judgement for the feed: what is a story worth showing, which
 * category it belongs in, and how much the day's coverage says it matters.
 *
 * Every rule here was taken from the published feed, not guessed: a "Watch
 * Live" stream page in Politics, "How to watch the game" and betting odds in
 * Sports, a nebula photo and a hire announcement in AI (from The Atlantic's
 * everything-feed), Epstein votes in Finance (from CNBC's top news), MIT Tech
 * Review's newsletter digest, Space.com shopping deals, Longreads' link lists.
 * Each is a card a reader skips, and a card skipped teaches them to skim.
 *
 * index.html carries a copy of JUNK_TITLE, JUNK_URL and the AI topic for its
 * live fallback; test/editorial.test.mjs checks that the copies agree.
 */

// Titles of things that are not stories: streams, listings, betting, podcasts,
// newsletters, puzzles, shopping, galleries, link roundups, staff notices.
export const JUNK_TITLE = new RegExp([
  String.raw`\bwatch live\b|^(watch|listen)\s*(live)?\s*[:|—–-]|\blive ?stream\b`,
  String.raw`\bhow to watch\b|\bwhere to watch\b|\bwhat channel\b|\b(tv|radio)( and radio)? listings\b|\bstreaming guide\b`,
  String.raw`\bodds\b.*\b(pick|prediction|spread|bets?)\b|\b(pick|prediction)s?,.*\bodds\b|\bbest bets?\b|\bparlay\b|\bplayer props\b|\bdfs\b|\bfantasy (football|baseball|basketball|hockey)\b.*\b(rankings|start|sit|waiver)`,
  String.raw`^podcast\b|\bpodcast:|\b(our|the|this week's) podcast\b|\bad[- ]free\b|\bepisode \d+\b`,
  String.raw`^the download:|\bnewsletter\b|^(the )?(morning|evening|weekend|daily) (briefing|edition|report|digest)\b|\bopen thread\b|\bdiscussion (post|thread)\b|\bgift subscriptions?\b|\bgive the gift of\b|\bsubscription discount\b|\bmost rec.d users\b|\bweek in review\b|\bwhat we're reading\b|\blinks for\b`,
  String.raw`\bcrossword\b|\bwordle\b|\bconnections (hints|answers)\b|\bspelling bee\b|\bsudoku\b|\bhoroscope|\bquiz(zes)?\b|\btrivia\b|\badvent calendar\b|\btop \d+ \w+ of the (week|month|year)\b`,
  String.raw`\b\d+\s?(%|percent) off\b|\bdeals? (on|of the day)\b|\bblack friday\b|\bcyber monday\b|\bprime day\b|\bpromo codes?\b|\bcoupon codes?\b|\bgift guide\b`,
  String.raw`\bphotos? of the (day|week)\b|\bpictures of the (day|week)\b|^(in pictures|photos)\s*[:|—–-]`,
  String.raw`^best of 20\d\d:.*\bpicks\b|\bto join the atlantic\b|\bjoins? (our|the) (staff|masthead)\b`,
  String.raw`^sponsored\b|\(sponsored\)|\bsponsored content\b|\bpaid post\b|\bpartner content\b`,
].join("|"), "i");

// Paths publishers file those same things under.
export const JUNK_URL = /\/(videos?|audio|podcasts?|newsletters?|coupons|shopping|crosswords?|puzzles|quiz(zes)?|galler(y|ies)|sponsored|paid-post|partner-content|press-releases?|betting|picks)\//i;

// Feed <category> labels that mark an item as not editorial.
const JUNK_TAG = /^(sponsored|sponsored content|press release|partner content|paid post|advertorial|podcasts?|video|deals|shopping|commerce|coupons)$/i;

// NYT's live pages are a stream of timestamped posts that no route returns
// as a story (Jina and the crawler copies both come back empty).
// The Hill's "The 120" is its video section; its "watch live" pages hold a
// player and nothing else.
const UNREADABLE = /^https?:\/\/(www\.)?(nytimes\.com\/(live|athletic\/live-blogs)\/|thehill\.com\/the-120\/)|[/-]watch-live[-/]/i;

export function isJunk(item) {
  if (JUNK_TITLE.test(item.title || "")) return true;
  if (UNREADABLE.test(item.link || "")) return true;
  try { if (JUNK_URL.test(new URL(item.link).pathname + "/")) return true; } catch { return true; }
  return (item._tags || []).some(t => JUNK_TAG.test(t.trim()));
}

// Topics for feeds that cover more than their category: The Atlantic's
// everything-feed in AI, a top-news feed in Finance. Word-bounded, so "AI" is
// not found inside "campaign" -- the substring test it replaces put a Linux
// browser story in AI that way.
export const TOPICS = {
  ai: /\b(AI|A\.I\.|artificial intelligence|machine learning|deep learning|LLMs?|large language models?|chatbots?|ChatGPT|GPT-?\d\w*|OpenAI|Anthropic|Claude|Gemini|DeepMind|Copilot|Mistral|Llama|xAI|Grok|Perplexity|Hugging ?Face|neural (net|network)s?|generative|deepfakes?|superintelligence|AGI|data cent(er|re)s?|Nvidia|GPUs?|frontier (model|lab)s?|AI agents?|agentic)\b/i,
  finance: /\b(markets?|stocks?|shares|equit(y|ies)|bonds?|yields?|treasur(y|ies)|Fed|Federal Reserve|central bank|rates?|inflation|recession|earnings|profits?|revenue|investors?|investing|Wall Street|Nasdaq|S&P|Dow|banks?|banking|lenders?|loans?|credit|debt|economy|economic|GDP|jobs report|payrolls|unemployment|tariffs?|dollar|currenc(y|ies)|yen|euro|crypto|bitcoin|stablecoins?|IPOs?|mergers?|acquisitions?|buyouts?|deals?|funds?|hedge|private equity|valuations?|oil|gold|commodit(y|ies)|mortgages?|housing|401\(k\)|retirement|savings|taxes|budget|deficit|prices?|trade|exports?|imports?|rally|sell-?off|bull|bear|volatility|BoE|ECB|Bank of (England|Japan))\b/i,
};

export const onTopic = (item, topic) =>
  !topic || topic.test(`${item.title} ${String(item.desc || "").slice(0, 240)}`);

// Service pieces are useful but rarely what someone opens a news app for, so
// they sink below the day's reporting rather than leave the feed.
// Live blogs, likewise: the event matters, but a running log reads poorly
// in the reader, so another outlet's account of it should lead.
const SERVICE = /^(how to|here's how|here are)\b|\b(tips|hacks)\b|^\d+ (ways|things|tips|reasons)\b|\bwhat to know\b|\beverything (you need|we know)\b|\brumors?\b|^live\b|\blive updates\b|\blive blog\b/i;

// ── Coverage ────────────────────────────────────────────────────────────────
// How many outlets are reporting the same event, measured over every item the
// build fetched, not only those that make the cut: five papers on one story
// is the strongest signal there is that a reader wants it, and it is the one
// the old recency-first ranking ignored until the page's Top Stories.
// The rule matches the page's clusterStories: shared uncommon words, weighted
// by rarity, at least one of them in a headline.

const STOP = new Set(("about after again against amid among another around because been before being between both could " +
  "does doing during each every first from have having here into just last later least like make many more most much " +
  "must never next only other over says said says some still such than that their them then there these they this those " +
  "three through under until upon very want what when where which while whose will with would year years your news " +
  "report reports new week today could should after says amid over just make makes made".split(" ")));

export function storyTerms(text) {
  const words = String(text || "").replace(/[’']s\b/g, "").toLowerCase().match(/[a-z][a-z0-9]+(?:-[a-z0-9]+)*/g) || [];
  return new Set(words
    .map(w => (w.length > 4 && w.endsWith("s") && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w))
    .filter(w => w.length >= 4 && !STOP.has(w)));
}

// For each item, the indices of every item reporting the same event (itself
// included); an item's coverage is the number of outlets among them.
export function eventGroups(items, hostOf, threshold = 1.8) {
  const n = items.length;
  const terms = items.map(i => storyTerms(`${i.title} ${String(i.desc || "").slice(0, 200)}`));
  const heads = items.map(i => storyTerms(i.title));
  const df = new Map();
  terms.forEach(t => t.forEach(w => df.set(w, (df.get(w) || 0) + 1)));
  const common = Math.max(6, Math.round(n * 0.04));
  const norm = Math.log(Math.max(n, 3));
  const same = (i, j) => {
    let score = 0, shared = 0, inHead = 0, bothHeads = 0;
    for (const w of terms[i]) {
      if (!terms[j].has(w) || df.get(w) > common) continue;
      score += Math.log(n / df.get(w)) / norm; shared++;
      if (heads[i].has(w) || heads[j].has(w)) inHead++;
      if (heads[i].has(w) && heads[j].has(w)) bothHeads++;
    }
    if (bothHeads >= 4) score = Math.max(score, threshold);
    return shared >= 2 && inHead >= 1 && score >= threshold;
  };
  const groups = items.map((_, i) => [i]);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (same(i, j)) { groups[i].push(j); groups[j].push(i); }
  }
  return groups;
}

export function coverageCounts(items, hostOf) {
  return eventGroups(items, hostOf).map(g => new Set(g.map(k => items[k].origin || hostOf(items[k].link))).size);
}

// The cut for one category. Coverage lifts an event; it must not let one
// event fill the section, since the page shows an event once, with the other
// reports beneath it -- ten Epstein-veto items would have become one entry
// and left Politics short. So each further report of an event already picked
// is pushed down, behind the other stories, rather than dropped.
//
// `taken` holds what earlier sections picked: the page shows an event in the
// first section that has it, so a report of an event another section holds
// would be hidden there and leave this section short.
export function pickDiverse(items, score, { cap = 24, perOutlet = 3, outletOf, sameEvent = () => [], taken = new Set() } = {}) {
  const left = items.map(i => ({ i, s: score(i) }));
  const picked = [], outlets = {}, events = new Map();
  while (picked.length < cap && left.length) {
    let best = -1, bestScore = -Infinity;
    left.forEach((c, k) => {
      if ((outlets[outletOf(c.i)] || 0) >= perOutlet) return;
      const repeats = sameEvent(c.i).reduce((m, o) => m + (o !== c.i && (events.has(o) || taken.has(o)) ? 1 : 0), 0);
      const s = c.s - 30 * repeats;
      if (s > bestScore) { bestScore = s; best = k; }
    });
    if (best < 0) break;
    const [{ i }] = left.splice(best, 1);
    picked.push(i);
    events.set(i, true);
    taken.add(i);
    outlets[outletOf(i)] = (outlets[outletOf(i)] || 0) + 1;
  }
  return picked;
}

// ── Ranking ─────────────────────────────────────────────────────────────────

// A category's freshness half-life follows its shelf life: news halves every
// six hours, a two-week category every two days, a month-long one every four.
// With one six-hour half-life for everything, a month of essays was ranked by
// masthead alone -- recency had decayed to nothing for all of them.
export const halfLifeHours = (maxAgeDays = 2) => Math.max(6, maxAgeDays * 3);

export function editorialScore(item, { halfLife = 6, isQuality = () => false, isWire = () => false, hostOf } = {}) {
  const t = new Date(item.pubDate).getTime();
  const hours = Number.isFinite(t) ? Math.max(0, (Date.now() - t) / 3600000) : Infinity;
  const recency = Number.isFinite(hours) ? 55 * Math.pow(0.5, hours / halfLife) : 0;
  const h = item.origin || hostOf(item.link);
  const quality = (isQuality(h) ? 18 : 0) + (isWire(h) ? 7 : 0);
  const raw = Number(item.engagement) || 0;
  const engagement = raw > 0 ? Math.min(20, (Math.log10(raw + 1) / 3) * 20) : 0;
  const coverage = item.cv > 1 ? 12 * Math.log2(item.cv) : 0;
  const service = SERVICE.test(item.title || "") ? -10 : 0;
  return recency + quality + engagement + coverage + service;
}
