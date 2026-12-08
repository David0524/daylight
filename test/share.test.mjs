// A shared link names its story by id (index.html), and the build names the
// story's card by id (scripts/cards.mjs): the two must agree, or every
// preview falls back to the generic card.
import { readFileSync } from "node:fs";
import { canonicalUrl, articleId } from "../scripts/build-feed.mjs";
import { largeImage, outletName } from "../scripts/cards.mjs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const grab = (name) => { const a = script.indexOf(`function ${name}(`); return script.slice(a, script.indexOf("\n}\n", a) + 3); };
const app = await import("data:text/javascript;base64," + Buffer.from(
  grab("canonicalUrl") + grab("articleId") + "export { canonicalUrl, articleId };").toString("base64"));

let pass = 0, fail = 0;
const check = (name, cond) => { if (cond) { pass++; console.log(`  ok   ${name}`); } else { fail++; console.log(`  FAIL ${name}`); } };

const links = [
  "https://www.nytimes.com/2026/12/08/world/asia/china-subway-train-attacks.html?smid=nytcore-ios-share",
  "https://www.bbc.co.uk/news/articles/c4g0xyz?at_medium=RSS&at_campaign=rss",
  "https://www.theatlantic.com/photography/2026/12/day-8/689631/?utm_source=feed",
];
for (const l of links) check(`same id in app and build: ${new URL(l).hostname}`, app.articleId(app.canonicalUrl(l)) === articleId(canonicalUrl(l)));
check("tracking parameters do not change the id", articleId(canonicalUrl(links[0])) === articleId(canonicalUrl(links[0].split("?")[0])));
check("BBC thumbnails are asked for at full size",
  largeImage("https://ichef.bbci.co.uk/ace/standard/240/cpsprodpb/a97e/live/x.jpg") === "https://ichef.bbci.co.uk/ace/standard/1024/cpsprodpb/a97e/live/x.jpg");
check("outlets get their full names", outletName("https://www.nytimes.com/x") === "The New York Times" && outletName("https://phys.org/x") === "phys.org");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
