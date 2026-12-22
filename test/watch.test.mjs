// The Dow Jones watch list: what the build keeps looking for copies of, and
// what the page does with it. Run: node test/watch.test.mjs
import { readFileSync } from "node:fs";
import { canonicalUrl } from "../scripts/build-feed.mjs";
import { watchFeeds, mergeWatch, watchDue } from "../scripts/watch.mjs";

let pass = 0, fail = 0;
const check = (name, cond) => { cond ? (pass++, console.log(`  ok   ${name}`))
                                     : (fail++, console.log(`  FAIL ${name}`)); };
const now = Date.parse("2026-12-22T15:00:00Z"), H = 3600e3;
const at = (h) => new Date(now - h * H).toISOString();
const story = (n, h, more = {}) => ({ title: `Story ${n}`, link: `https://www.wsj.com/tech/story-${n}-0f9bf93c`, desc: "d", image: "", pubDate: at(h), ...more });

console.log("Dow Jones watch list:");
const feeds = watchFeeds(JSON.parse(readFileSync(new URL("../sources.json", import.meta.url), "utf8")));
check("takes the Dow Jones feeds, each once", feeds.length >= 5 && new Set(feeds).size === feeds.length);
check("includes the sections only watched", feeds.some(u => u.endsWith("/RSSOpinion")));
check("includes WSJ's Technology feed", feeds.some(u => u.endsWith("/RSSWSJD")));

const list = mergeWatch([story("a", 30), story("old", 24 * 8), story("b", 5, { a: "stale", am: 1 })],
  [story("b", 5, { link: story("b", 5).link + "?mod=rss_Technology", _author: "A Reporter", _content: "x" }),
   story("c", 1), { ...story("x", 1), link: "https://example.com/story" }], canonicalUrl, now);
check("keeps a story that left the feed, newest first", list.map(i => i.title).join() === "Story c,Story b,Story a");
check("carries the author and nothing internal", list[1].author === "A Reporter" && !("_content" in list[1]) && !("a" in list[1]) && !("am" in list[1]));
check("survives a missing last list", mergeWatch(null, [story("a", 1)], canonicalUrl, now).length === 1);
check("a new story is due", watchDue(story("a", 1), undefined, now));
check("a fresh miss is retried hourly", !watchDue(story("a", 5), { at: now - 0.5 * H }, now) && watchDue(story("a", 5), { at: now - 1.1 * H }, now));
check("an older one every eight hours", !watchDue(story("a", 50), { at: now - 5 * H }, now) && watchDue(story("a", 50), { at: now - 8.1 * H }, now));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
