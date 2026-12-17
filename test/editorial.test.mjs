// The build's editorial rules: what counts as a story, which category it is
// on topic for, how coverage is measured and how one category is cut. Every
// junk and topic case is a headline from a real build.
import { readFileSync } from "node:fs";
import { isJunk, JUNK_TITLE, JUNK_URL, TOPICS, onTopic, eventGroups, pickDiverse, halfLifeHours, editorialScore }
  from "../scripts/editorial.mjs";

let pass = 0, fail = 0;
const check = (name, cond) => { if (cond) { pass++; console.log(`  ok   ${name}`); } else { fail++; console.log(`  FAIL ${name}`); } };
const item = (title, link = "https://www.example.com/2026/12/17/story", extra = {}) => ({ title, link, ...extra });

console.log("not stories:");
for (const [title, link] of [
  ["Watch Live: Lutnick testifies at Senate hearing on Nvidia scandal"],
  ["WATCH LIVE: Commerce Secretary Howard Lutnick testifies to Senate amid Nvidia scandal"],
  ["Spurs vs. Bulls: How to watch the game, who's starting, who's out"],
  ["Indiana vs. BYU prediction, pick, odds, spread: Reigning champs carry a grievance into CFP"],
  ["Sports TV and radio listings for D.C. region"],
  ["“The Argument” podcast, ad free: What Marx got wrong about capitalism"],
  ["The Download: AI’s year in 10 charts and China’s grip on rare earths"],
  ["Best of 2026: All Our Number Five Story Picks"],
  ["Evan Gershkovich to Join The Atlantic"],
  ["Wednesday discussion post"],
  ["Give the Gift of Independent Tech Journalism"],
  ["This immersive star projector gets you closer to space — now 20% off in this Walmart deal"],
  ["Satellites spot hidden wildfires in the Amazon | Space photo of the day for Dec. 17, 2026"],
  ["An ordinary headline", "https://www.theatlantic.com/press-releases/2026/12/x/"],
]) check(title.slice(0, 60), isJunk(item(title, link)));
check("an item the feed labels Sponsored", isJunk(item("The Space Industry’s Next Giant Leap Starts at Purdue", undefined, { _tags: ["Sponsored", "SN Focus"] })));
check("an item the feed labels Press Release", isJunk(item("Moog to Provide Cruise Stage Thrusters", undefined, { _tags: ["Press Release", "Moog"] })));

console.log("\nstories, kept:");
for (const [title, link] of [
  ["CGI Agrees to Buy French IT Services Firm Aubay in $1 Billion Deal", "https://www.wsj.com/business/deals/cgi-aubay-1"],
  ["State-sponsored hackers breached the Treasury, officials say"],
  ["Spotify signs a $250 million podcast deal with a comedian"],
  ["Bond coupons climb as Treasury yields jump"],
  ["Sony delays its next console", "https://www.theverge.com/games/123/sony-console"],
  ["House overrides Trump's veto of bill to release more Epstein files"],
  ["Live updates: House overrides Trump veto on Epstein bill"],
]) check(title.slice(0, 60), !isJunk(item(title, link)));

console.log("\ntopics:");
const ai = (t) => onTopic({ title: t }, TOPICS.ai);
check("AI story is AI", ai("These 10 charts show what changed in AI in 2026"));
check("Nvidia chip story is AI", ai("Lutnick Says Indictment Coming Over Nvidia Scandal"));
check("'campaign' does not contain AI", !ai("The campaign to push Northstar web browser into Linux distributions"));
check("a nebula photo is not AI", !ai("A Swirling Star-Forming Region"));
check("a superconductor is not AI", !ai("A newly discovered material superconducts at a record-breaking 0°C"));
const fin = (t) => onTopic({ title: t }, TOPICS.finance);
check("rates story is finance", fin("Bank of England holds rates steady at 4%"));
check("a veto vote is not finance", !fin("House votes to override Trump veto of Epstein files bill"));

console.log("\ncoverage and the cut:");
const host = (l) => new URL(l).hostname.replace(/^www\./, "");
const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
const pool = [
  item("House votes to override Trump veto of Epstein files bill", "https://www.cnbc.com/a", { pubDate: ago(1) }),
  item("House overrides Trump's veto of bill to release more Epstein files", "https://www.cbsnews.com/b", { pubDate: ago(1) }),
  item("House votes to override Trump’s veto of Epstein bill in stunning rebuke", "https://www.washingtonpost.com/c", { pubDate: ago(1) }),
  item("How every House member voted on overriding Trump’s veto of Epstein bill", "https://www.washingtonpost.com/d", { pubDate: ago(1) }),
  item("Federal prisons are at a breaking point, the head of the system says", "https://www.npr.org/e", { pubDate: ago(5) }),
  item("Most do not support right to own AR-15-style rifles, poll finds", "https://www.washingtonpost.com/f", { pubDate: ago(4) }),
  ...Array.from({ length: 30 }, (_, k) => item(`Unrelated filler headline number ${k} about gardening weather`, `https://www.filler${k}.com/x`, { pubDate: ago(20) })),
];
const groups = eventGroups(pool, host);
check("four Epstein-veto reports are one event", groups[0].length === 4);
check("the prisons story stands alone", groups[4].length === 1);
pool.forEach((p, k) => { p.cv = new Set(groups[k].map(j => host(pool[j].link))).size; p._same = groups[k].map(j => pool[j]); });
const score = (i) => editorialScore(i, { hostOf: host, isQuality: () => true });
const cut = pickDiverse(pool.slice(0, 6), score, { cap: 4, outletOf: (i) => host(i.link), sameEvent: (i) => i._same });
check("coverage lifts the event to the top", cut[0].title.includes("Epstein"));
check("one event does not fill the section", cut.filter(i => i.title.includes("Epstein")).length <= 2);
check("the cut still fills to its cap", cut.length === 4);

console.log("\nshelf life:");
check("news halves every six hours", halfLifeHours(2) === 6);
check("a month-long category halves every few days", halfLifeHours(30) >= 72);
const essay = { title: "An essay", link: "https://aeon.co/x", pubDate: ago(72) };
check("a three-day-old essay still has freshness on its own clock",
  editorialScore(essay, { halfLife: halfLifeHours(30), hostOf: host }) > editorialScore(essay, { halfLife: 6, hostOf: host }) + 15);

console.log("\nthe page's copies match:");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const lit = (name) => html.match(new RegExp(`const ${name} = (/.*/[a-z]*);`))?.[1];
check("JUNK_TITLE", lit("JUNK_TITLE") === JUNK_TITLE.toString());
check("JUNK_URL", lit("JUNK_URL") === JUNK_URL.toString());
check("AI topic", lit("AI_TOPIC") === TOPICS.ai.toString());

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
