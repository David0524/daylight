// The front page groups reports of one event and ranks events across
// sections for Top Stories. Lifts that block (and the ranking it leans on)
// out of index.html and runs it on headlines from a real build.
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const slice = (startMarker, endMarker) => {
  const a = script.indexOf(startMarker);
  const b = script.indexOf(endMarker, a);
  if (a === -1 || b === -1) throw new Error(`markers not found: ${startMarker}`);
  return script.slice(a, b);
};
const src = [
  slice("const QUALITY_DOMAINS = new Set([", "// Non-English TLD patterns"),
  slice("function isQualitySource(url) {", "function redditImage"),
  slice("const MAX_AGE_DAYS", "// ── Ranking"),
  slice("const WIRE_SERVICES", "function sourceDomain(url) {"),
  "function sourceDomain(u) { try { return new URL(u).hostname.replace(/^www\\./, ''); } catch { return ''; } }",
  slice("// ── Front page: one event, one place", "// ── end front page"),
  "export { clusterStories, pickTopStories, publisherName, orderSection };",
].join("\n");
const { clusterStories, pickTopStories, publisherName, orderSection } =
  await import("data:text/javascript;base64," + Buffer.from(src).toString("base64"));

let pass = 0, fail = 0;
const check = (name, cond) => { if (cond) { pass++; console.log(`  ok   ${name}`); } else { fail++; console.log(`  FAIL ${name}`); } };
const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
let n = 0;
const story = (cat, source, title, extra = {}) =>
  ({ _cat: cat, source, title, link: `https://www.${source}/story-${++n}`, pubDate: ago(1), a: "x", ...extra });

// Headlines from the 2026-12-08 build, plus unrelated stories around them.
const items = [
  story("World", "wsj.com", "U.S. Accuses Chinese Executive of Helping Megaspeed Divert Nvidia Chips", { am: 1, a: undefined }),
  story("World", "bbc.co.uk", "Executive linked to Megaspeed charged with diverting Nvidia chips worth billions to China"),
  story("World", "nytimes.com", "Eisenkot Said to Reach Coalition Deal in Israel With Key Ultra-Orthodox Party"),
  story("World", "bbc.co.uk", "Alexandria Ocasio-Cortez to run for Senate in 2028"),
  story("Technology", "engadget.com", "DOJ charges exec who worked with Megaspeed for allegedly redirecting NVIDIA chips to China"),
  story("Technology", "cnbc.com", "Anthropic restricts Claude AI models from being used to break cryptography"),
  story("Technology", "techcrunch.com", "Anthropic bans use of Claude to research vulnerabilities in widely used encryption"),
  story("Business", "nytimes.com", "U.S. Charges Executive With Helping Megaspeed Divert Nvidia Chips to China", { image: "https://x/y.jpg" }),
  story("Business", "fortune.com", "DOJ charges three tech executives in Nvidia chip smuggling scheme involving Megaspeed"),
  story("Politics", "npr.org", "Alexandria Ocasio-Cortez says she will run for U.S. Senate"),
  story("Politics", "nytimes.com", "Incoming Democrats Flex Their Muscle in Congress, Demanding Changes"),
  story("Science", "phys.org", "New research highlights Antarctic penguins' vulnerability to climate change"),
  story("Science", "npr.org", "Trump cut funding for an Arctic climate report. Scientists produced it anyway"),
  story("Science", "livescience.com", "Fearsome Velociraptor may actually be 4 different dinosaur species, study suggests"),
  story("Sports", "bbc.co.uk", "Klitschko predicts victory for 'powerhouse' Joshua"),
  story("Ideas", "longreads.com", "Is This Working?"),
];
const clusters = clusterStories(items);
const clusterOf = (title) => clusters.find(c => c.items.some(i => i.title.startsWith(title)));

console.log("same event, different words:");
const nvidia = clusterOf("U.S. Accuses Chinese Executive");
check("all five Megaspeed reports group together", nvidia.items.length === 5);
check("AOC reports from BBC and NPR group together", clusterOf("Alexandria Ocasio-Cortez to run").items.length === 2);
check("both Anthropic encryption reports group together", clusterOf("Anthropic restricts").items.length === 2);

console.log("\ndifferent events stay apart:");
check("Eisenkot stands alone", clusterOf("Eisenkot").items.length === 1);
check("penguins and the Arctic report stay apart (shared 'climate' is not an event)", clusterOf("New research highlights").items.length === 1);
check("Democrats in Congress is not the AOC story", clusterOf("Incoming Democrats").items.length === 1);

console.log("\nrepresentative and Top Stories:");
check("an event is shown in a version that opens in full, not WSJ's summary", nvidia.rep.source !== "wsj.com" && !nvidia.rep.am);
const top = pickTopStories(clusters, 5);
check("the most widely reported event leads", top[0] === nvidia);
check("Top Stories draws from more than one section", new Set(top.map(c => c.rep._cat)).size >= 3);
const perCat = top.reduce((m, c) => (m[c.rep._cat] = (m[c.rep._cat] || 0) + 1, m), {});
check("no section supplies more than two Top Stories", Object.values(perCat).every(v => v <= 2));
check("a lone story from the last section can still make Top Stories when nothing outranks it",
  pickTopStories([{ items: [items[15]], sources: new Set(["longreads.com"]), rep: items[15] }], 5).length === 1);

console.log("\nsection order:");
const one = (item, sources = [item.source]) => ({ items: [item], sources: new Set(sources), rep: item });
const odds = one(story("Sports", "cbssports.com", "A minute-old preview", { pubDate: ago(0) }));
const feature = one(story("Sports", "washingtonpost.com", "The day's best feature", { pubDate: ago(5), image: "https://x/y.jpg" }));
const shut = one(story("Sports", "nytimes.com", "Opens to a summary only", { pubDate: ago(0), a: undefined, am: 1 }));
const wide = one(story("Sports", "bbc.co.uk", "Widely reported", { pubDate: ago(6), cv: 5 }));
const order = orderSection([odds, shut, feature, wide], "Sports");
check("the most widely reported event leads its section", order[0] === wide);
check("a story that opens to a summary goes below ones that open in full", order.indexOf(shut) === 3);
check("nothing is dropped", order.length === 4);
const sameOutlet = [1, 2, 3].map(k => one(story("World", "bbc.co.uk", `BBC story ${k}`, { pubDate: ago(k * 0.1) })));
const other = one(story("World", "npr.org", "NPR story", { pubDate: ago(1.5) }));
const mixed = orderSection([...sameOutlet, other], "World");
check("one outlet does not take the first three places", mixed.slice(0, 3).includes(other));

console.log("\npublisher names:");
check("known outlets get their short names", publisherName("nytimes.com") === "NYT" && publisherName("www.bbc.co.uk") === "BBC");
check("unknown outlets fall back to the domain", publisherName("phys.org") === "phys.org");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
