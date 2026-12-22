/**
 * The Dow Jones watch list: every WSJ, Barron's and MarketWatch story their
 * feeds carried in the last week, whether or not it made the cut.
 *
 * These papers are readable only as licensed copies, which can appear hours or
 * days after the original. A story that missed the cut used to be unknown to
 * the build: no copy was ever looked for, and its link, pasted into the app,
 * gave an error instead of the feed's own summary. The list is published as
 * watch.json, and copies found for it as a/<id>.json like any other story's.
 */
import { licensedRule } from "./licensed.mjs";

export const WATCH_DAYS = 7;
const WATCH_MAX = 800;
const HOUR = 3600e3;

/** The Dow Jones feeds named anywhere in sources.json, and the sections only
 *  watched (`watch`), each once. */
export function watchFeeds(sources) {
  const urls = [...Object.values(sources.categories || {}), ...Object.values(sources.papers || {})]
    .flatMap(c => c.feeds || []).concat(sources.watch || []).map(f => typeof f === "string" ? f : f.url);
  return [...new Set(urls)].filter(u => /^https:\/\/feeds\.content\.dowjones\.io\//.test(u));
}

/** This build's stories merged over the last list's, newest first. */
export function mergeWatch(prev, found, canonicalUrl, now = Date.now()) {
  const byKey = new Map();
  for (const i of [...(Array.isArray(prev) ? prev : []), ...found]) {
    const age = now - Date.parse(i?.pubDate || "");
    if (!i?.link || !licensedRule(i.link) || !(age > -6 * HOUR && age <= WATCH_DAYS * 24 * HOUR)) continue;
    const author = i._author || i.author;
    byKey.set(canonicalUrl(i.link), {
      title: i.title, link: i.link, desc: i.desc || "", image: i.image || "", pubDate: i.pubDate,
      ...(author ? { author } : {}),
    });
  }
  return [...byKey.values()].sort((a, b) => Date.parse(b.pubDate) - Date.parse(a.pubDate)).slice(0, WATCH_MAX);
}

/**
 * Whether to look for a copy again: hourly on a story's first day, when most
 * copies appear, and every eight hours after that.
 */
export function watchDue(item, miss, now = Date.now()) {
  if (!miss) return true;
  const fresh = now - Date.parse(item.pubDate) < 24 * HOUR;
  return now - (miss.at || 0) >= (fresh ? 1 : 8) * HOUR;
}
