// The build's article extraction and licensed-copy matching, against synthetic
// pages built to the same structure as the real ones (no publisher text is
// committed). Run: node test/extract.test.mjs
import { readFileSync } from "node:fs";
import { extractFromHtml, extractFromFragment, translateUrl, siteFor, riddleBlocks, isConsentPage } from "../scripts/extract.mjs";
import { findInIndex } from "../scripts/licensed.mjs";
import { credits, publisherFor, storyKeys, sameStory } from "../scripts/syndicated.mjs";
import { articleId, canonicalUrl, parseFeed } from "../scripts/build-feed.mjs";
import { markdownToHtml } from "../scripts/jina.mjs";

let pass = 0, fail = 0;
const check = (name, cond) => { cond ? (pass++, console.log(`  ok   ${name}`))
                                     : (fail++, console.log(`  FAIL ${name}`)); };

const para = (n) => `Paragraph ${n} reports a specific development in the story, with enough detail and context to be worth reading on its own.`;
const paras = (n, from = 1) => Array.from({ length: n }, (_, i) => `<p>${para(i + from)}</p>`).join("");
const page = (head, body) => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;

console.log("NYT layout:");
const nytHead = `<title>A Headline - The New York Times</title>` +
  ld({ "@type": "NewsArticle", headline: "A Headline", isAccessibleForFree: false,
       author: [{ name: "Jane Roe" }, { name: "John Doe" }], datePublished: "2026-10-05T04:00:00Z",
       image: [{ url: "https://static01.nyt.com/x.jpg" }] });
const nytBody = `<header><h1>A Headline</h1><p>The standfirst repeated above the story.</p></header>
  <section name="articleBody">
    <div data-testid="companionColumn-0"><div>${paras(4)}</div></div>
    <div data-testid="inline-interactive"><p>Map label</p><p>Source: Health ministry</p></div>
    <div data-testid="companionColumn-1"><div>${paras(4, 5)}</div></div>
    <p>Jane Roe is the East Africa bureau chief for The New York Times, based in Nairobi.</p>
  </section><p>Advertisement</p>`;
const nyt = extractFromHtml(page(nytHead, nytBody), "https://www.nytimes.com/2026/10/05/world/a.html");
check("reads the story from the article body", nyt && nyt.paragraphs.length === 8);
check("drops inline graphics' labels", !nyt.paragraphs.some(p => /Map label|Source:/.test(p.text)));
check("drops the author bio", !nyt.paragraphs.some(p => /bureau chief/.test(p.text)));
check("takes byline, date and image from JSON-LD",
  nyt.author === "Jane Roe, John Doe" && nyt.date.startsWith("2026-10-05") && nyt.image.endsWith("x.jpg"));
check("strips the site name from the headline", nyt.headline === "A Headline");
check("a whole NYT page is not a preview, despite the paid flag", nyt.partial === false);
const cut = extractFromHtml(page(nytHead, nytBody + `<div data-testid="optimistic-truncator-noscript"></div>`),
  "https://www.nytimes.com/2026/10/05/world/a.html");
check("the truncated NYT page is marked as a preview", cut && cut.partial === true);

console.log("\ngeneric pages (Readability):");
const generic = page(`<title>Story | Example News</title><meta property="og:title" content="Story">`,
  `<nav><ul><li><a href="/">Home</a></li><li><a href="/w">World</a></li></ul></nav>
   <main><div class="story"><h1>Story</h1><p>By Sam Smith</p><p>Published 4 October 2026</p>
   ${paras(6)}<p>Advertisement</p>${paras(3, 7)}<h2>Related</h2></div></main>
   <footer><p>Copyright 2026 Example News. All rights reserved. Terms and privacy.</p></footer>`);
const g = extractFromHtml(generic, "https://example.com/news/story");
check("finds all nine paragraphs", g && g.paragraphs.filter(p => p.tag === "p").length === 9);
check("drops the byline and dateline rows", !g.paragraphs.some(p => /^By Sam|^Published/.test(p.text)));
check("drops ad markers and a trailing section heading",
  !g.paragraphs.some(p => /^Advertisement$|^Related$/.test(p.text)));

const split = page(`<title>Split</title>`, `<article><h1>Split</h1>
  <div class="block">${paras(3)}</div><figure><img src="a.jpg"><figcaption>A caption that runs long enough to look like prose to a naive extractor.</figcaption></figure>
  <div class="block">${paras(3, 4)}</div><figure><img src="b.jpg"></figure><div class="block">${paras(4, 7)}</div></article>`);
const sp = extractFromHtml(split, "https://www.bbc.co.uk/news/articles/x");
check("keeps every block of a story split around photos", sp && sp.paragraphs.filter(p => p.tag !== "img").length === 10);
check("and the photos between them", sp && sp.paragraphs.filter(p => p.tag === "img").length === 2);
// A page that preloads the next story (Kanebridge): the next one is longer,
// but the page's JSON-LD says which story the page is for.
const mine = Array.from({ length: 14 }, (_, i) => `This page's own story, sentence ${i + 1}, says something particular about the subject at hand.`);
const next = paras(14, 50);
const preload = extractFromHtml(page(
  `<title>Mine</title><script type="application/ld+json">${JSON.stringify({ "@type": "NewsArticle", headline: "Mine", articleBody: mine.join("\n\n") })}</script>`,
  `<h1>Mine</h1><div class="teaser">${mine[0].slice(0, 40)}…</div><article><h2>Next story</h2>${next}</article>`),
  "https://kanebridgenews.com/mine/");
check("a preloaded next story never stands in for the page's own", preload && preload.paragraphs[0].text.startsWith("This page's own story") && !preload.paragraphs.some(p => p.text.startsWith("Paragraph 5")));
check("captions are not body text", !sp.paragraphs.some(p => p.tag !== "img" && /caption/.test(p.text)));

const ldOnly = page(`<title>Walled</title>` + ld({ "@type": "NewsArticle", headline: "Walled",
  articleBody: Array.from({ length: 12 }, (_, i) => para(i + 1)).join("\n") }),
  `<article><h1>Walled</h1><p>${para(1)}</p><p>Subscribe to continue reading.</p></article>`);
const lo = extractFromHtml(ldOnly, "https://example.org/walled");
check("prefers JSON-LD articleBody when the page is cut short", lo && lo.paragraphs.length === 12);

check("rejects a page with no article", extractFromHtml(page("<title>x</title>", "<p>Short.</p>"), "https://e.com/a") === null);

console.log("\nnewswire copy:");
const wire = page(`<title>Deal | Morningstar</title>`, `<div class="mdc-article-body"><p>By A Reporter</p>
  ${paras(3)}<p>Write to A Reporter at a.reporter@wsj.com</p><p>(END) Dow Jones Newswires</p>
  <p>October 05, 2026 03:13 ET (07:13 GMT)</p><p>Copyright (c) 2026 Dow Jones &amp; Company, Inc.</p>
  <p>The articles, information, and content displayed on this webpage may include materials prepared by third parties.</p></div>`);
const w = extractFromHtml(wire, "https://www.morningstar.com/news/dow-jones/20261005773/deal", { minWords: 50 });
check("a short wire story is accepted from a licensed copy", w && w.paragraphs.length === 3);
check("the sign-off, terminator and disclaimers are cut",
  !w.paragraphs.some(p => /Write to|Dow Jones|third parties/.test(p.text)));

console.log("\nfeed content:");
const frag = extractFromFragment(paras(8), "https://www.politico.com/news/2026/10/04/x",
  { title: "Feed Story", author: "Pat Lee", date: "2026-10-04T10:00:00Z", image: "https://p.com/i.jpg" });
check("reads the article from a feed's content:encoded", frag && frag.paragraphs.length === 8);
check("with the feed item's own metadata", frag.headline === "Feed Story" && frag.author === "Pat Lee");
const rss = `<rss><channel><item><title>Feed Story</title><link>https://www.politico.com/news/2026/10/04/x</link>
  <pubDate>${new Date().toUTCString()}</pubDate><dc:creator>Pat Lee</dc:creator>
  <description>Short summary.</description><content:encoded><![CDATA[${paras(12)}]]></content:encoded></item></channel></rss>`;
const [item] = parseFeed(rss, 5);
check("the feed parser keeps full content for the article step", item._content?.includes("Paragraph 12"));
check("and the author", item._author === "Pat Lee");

console.log("\nlicensed copies:");
const at = new Date().toISOString();
const index = [
  { list: "dow-jones", id: "202610051385", url: "https://m/1", title: "Dow Jones Top Company Headlines at 5 AM ET: Shionogi to Acquire IntraBio", at },
  { list: "dow-jones", id: "20261005773", url: "https://m/2", title: "Shionogi to Acquire IntraBio for $2 Billion", at },
  { list: "dow-jones", id: "20261005990", url: "https://m/3", title: "Shionogi to Acquire IntraBio for $2 Billion — Update", at },
  { list: "marketwatch", id: "2026100537", url: "https://m/4", title: "My wife never went back to work after raising -2-", at },
  { list: "marketwatch", id: "2026100536", url: "https://m/5", title: "My wife never went back to work after raising our kids. Do I have to share my savings?", at },
];
const hit = (title, lists = ["dow-jones"]) => findInIndex({ title, pubDate: at }, index, lists)?.url;
check("matches a headline, preferring the latest update", hit("Shionogi to Acquire IntraBio for $2 Billion") === "https://m/3");
check("never matches a headlines digest", hit("Dow Jones Top Company Headlines at 5 AM ET") === undefined);
check("never matches a continuation part", hit("My wife never went back to work after raising our kids. Do I have to share my savings?", ["marketwatch"]) === "https://m/5");
check("a short headline inside a long one is not a match", hit("Shionogi Shares Rise") === undefined);
check("ignores copies from days apart",
  findInIndex({ title: "Shionogi to Acquire IntraBio for $2 Billion", pubDate: "2026-09-01T00:00:00Z" }, index, ["dow-jones"]) === null);

console.log("\nsyndicated copies must credit the original:");
const copyPage = (body) => page(`<title>Copy</title>`, `<article><h1>Copy</h1>${body}</article>`);
const judge = (orig, html, url) => {
  const art = extractFromHtml(html, url);
  return art ? credits(html, art, publisherFor(orig), url) : null;
};
check("Bloomberg's dateline credits a Yahoo copy",
  judge("https://www.bloomberg.com/news/articles/x", copyPage(`<p>(Bloomberg) -- ${para(1)}</p>${paras(6, 2)}`), "https://finance.yahoo.com/news/x.html") === true);
check("Kanebridge's Dow Jones licence line credits its WSJ copy",
  judge("https://www.wsj.com/business/x", copyPage(`${paras(6)}<footer>Copyright 2020, Dow Jones &amp; Company, Inc. All Rights Reserved Worldwide.</footer>`), "https://kanebridgenews.com/x/") === true);
check("a byline crediting Bloomberg News credits a trade paper's copy",
  judge("https://www.bloomberg.com/news/articles/x", page(`<title>Copy</title>`, `<article><h1>Copy</h1><div class="field--name-field-byline"><a>Kevin Crowley</a> | Bloomberg News</div>${paras(6)}</article>`), "https://www.ttnews.com/articles/x") === true);
check("a story that only cites Bloomberg is not a copy",
  judge("https://www.bloomberg.com/news/articles/x", copyPage(`<p>According to Bloomberg, ${para(1)}</p>${paras(6, 2)}`), "https://example-news.com/x") === false);
check("WSJ's sign-off credits a Livemint copy",
  judge("https://www.wsj.com/world/x", copyPage(`${paras(6)}<p>Write to A Reporter at a.reporter@wsj.com</p>`), "https://www.livemint.com/global/x.html") === true);
check("the news service line credits an NYT copy",
  judge("https://www.nytimes.com/2026/10/05/world/x.html", copyPage(`${paras(6)}<p>This article originally appeared in The New York Times.</p>`), "https://www.seattletimes.com/x") === true);
check("an outlet's own report on the same news is not an NYT copy",
  judge("https://www.nytimes.com/2026/10/05/world/x.html", copyPage(`${paras(6)}<p>The New York Times first reported the deal.</p>`), "https://www.cbsnews.com/x") === false);

console.log("\nre-headlined copies must tell the same story:");
const chevron = { title: "Chevron Names Gustavson CFO as Oil Giant Eyes CEO Succession",
  desc: "Chevron Corp. named New Energies president Jeff Gustavson as chief financial officer, part of a major leadership reshuffle." };
const keys = storyKeys(chevron);
check("names come from the summary, the subject from both", ["Chevron", "Jeff", "Gustavson", "Energies"].every(k => keys.includes(k)));
check("title-cased headline words are not names", !keys.includes("Eyes") && !keys.includes("Giant"));
check("accented names are kept whole", storyKeys({ title: "Brazil Assets Surge", desc: "Brazilian assets rose as Flávio Bolsonaro led." }).includes("Flávio"));
const copyOf = (h, t) => ({ headline: h, paragraphs: [{ text: t }] });
check("the wire version under its own headline is the same story",
  sameStory(chevron, copyOf("Chevron taps Jeff Gustavson as finance chief", "Chevron Corp. named Jeff Gustavson, who runs its New Energies unit, chief financial officer.")));
check("another story about the same company is not",
  !sameStory(chevron, copyOf("Chevron lifts Permian output", "Chevron Corp. said Permian production rose as the oil giant ramps up drilling.")));
check("figures with % and $ are matched literally",
  sameStory({ title: "Kuwait Oil Output at 75% of Prewar", desc: "Kuwait is pumping oil at 75% of the level before the Iran war, with $2 billion of crude in tankers off the Strait of Hormuz." },
            copyOf("Kuwait pumps at 75% of prewar levels", "Kuwait is pumping 75% of its prewar oil as tankers worth $2 billion wait near the Strait of Hormuz after the Iran war.")));
check("too few names to tell is never a match", !sameStory({ title: "The Existential Imperative to Borrow", desc: "More yield-insensitive issuance." }, copyOf("x", "More yield-insensitive issuance.")));

console.log("\nrouting and ids:");
check("NYT goes through the translation proxy first", siteFor("https://www.nytimes.com/x").routes[0] === "translate");
check("an unknown site is read directly", siteFor("https://blog.example.net/p").routes[0] === "direct");
check("translation proxy URL", translateUrl("https://www.nytimes.com/2026/10/05/a.html?x=1") ===
  "https://www-nytimes-com.translate.goog/2026/10/05/a.html?x=1&_x_tr_sl=auto&_x_tr_tl=en&_x_tr_hl=en&_x_tr_pto=wapp");

// The page computes the same id to find an article's file.
const script = readFileSync(new URL("../index.html", import.meta.url), "utf8").match(/<script>([\s\S]*)<\/script>/)[1];
const fn = script.slice(script.indexOf("function articleId(key) {"), script.indexOf("const PREBUILT_ARTICLE_CACHE"));
const page_ = await import("data:text/javascript;base64," + Buffer.from(fn + "\nexport { articleId };").toString("base64"));
const key = canonicalUrl("https://www.wsj.com/world/x-1a2b3c4d?mod=rss_worldnews");
check("the page and the build agree on article ids", page_.articleId(key) === articleId(key) && /^[0-9a-f]{16}$/.test(articleId(key)));


// A JSON-LD body run together ("U.S." abbreviations, paragraphs with no space
// between them) keeps every word when regrouped.
{
  const body = Array.from({ length: 14 }, (_, i) => `The U.S. Navy said on Dec. ${i + 1} that vessel ${i} was struck near the coast.`).join("");
  const html = `<!doctype html><html><head><script type="application/ld+json">${JSON.stringify({ "@type": "NewsArticle", headline: "H", articleBody: body })}</script></head><body><h1>H</h1><p>Short.</p><!-- ${"pad ".repeat(150)} --></body></html>`;
  const art = extractFromHtml(html, "https://example.org/story");
  const text = art?.paragraphs.map(p => p.text).join(" ") || "";
  check("a run-together JSON-LD body loses no words", art && art.words === 14 * 15);
  check("...and keeps U.S. whole", /The U\.S\. Navy said on Dec\. 1 that/.test(text) && !/^S\. /.test(art.paragraphs[0].text));
}

// A video page with a caption is recognised as such.
{
  const html = `<!doctype html><html><head><title>Bird</title></head><body><article>
    <p>Turkey vultures survive on rotting flesh and neutralize deadly pathogens with remarkably strong stomach acid, which they can also use in defence.</p>
    <p>Disgusting? Yes. But also the reason landscapes are not filled with carcasses. Watch the video to find out more about how they do it.</p>
    </article><!-- ${"pad ".repeat(150)} --></body></html>`;
  const v = extractFromHtml(html, "https://example.org/v", { minWords: 30 });
  check("a caption around a video is kept whole and labelled a video", v?.media === "video" && !v.partial);
  check("an ordinary story is not", !extractFromHtml(`<!doctype html><html><body><article>${paras(8)}</article></body></html>`, "https://example.org/s")?.media);
}

// Jina's Markdown: the article is the longest run of prose, menus and a
// newsletter box around and inside it notwithstanding.
{
  const md = ["Title: A story", "", "Markdown Content:", "", "*   [Home](https://x.org/)", "*   [World](https://x.org/w)", "",
    "[Sign in](https://x.org/s) [Subscribe](https://x.org/sub)", "",
    para(1), "", para(2), "", "### Sign up for our newsletter", "", "Every Thursday.", "", "Email Sign up", "",
    para(3), "", ...Array.from({ length: 6 }, (_, i) => para(i + 4) + "\n"), "*   [Related one](https://x.org/r1)", "",
    "Some footer text with no sentence end"].join("\n");
  const art = extractFromHtml(markdownToHtml(md), "https://example.org/md");
  const text = art?.paragraphs.map(p => p.text).join(" ") || "";
  check("Markdown: the article opens at its first paragraph", art?.paragraphs[0]?.text === para(1));
  check("Markdown: the newsletter box does not cut it short", text.includes(para(9)));
  check("Markdown: menus are left out", !/Home|Subscribe|Related one/.test(text));
}

// A photo gallery reads as its captions.
{
  const cap = (n) => `<figure><img src="p${n}.jpg"><figcaption>Object ${n} of the time capsule, a hand-written letter from a schoolchild describing life in the city. Photograph: Jane Doe/Museum</figcaption></figure>`;
  const html = `<!doctype html><html><head><title>Gallery</title></head><body><main>${Array.from({ length: 8 }, (_, i) => cap(i + 1)).join("")}</main><!-- ${"pad ".repeat(150)} --></body></html>`;
  const g = extractFromHtml(html, "https://www.theguardian.com/culture/gallery/2026/dec/19/x");
  check("a gallery reads as its captions", g?.media === "gallery" && g.paragraphs.length === 8 && !g.partial);
  check("...without the photo credits", g && !g.paragraphs.some(p => /Photograph:/.test(p.text)));
}

// A radio piece's page, a line or two beside the player, is no story yet.
{
  const html = `<!doctype html><html><head><title>Remembering</title></head><body><div class="audio-module"></div><div id="storytext">
    <p>The artist, writer and filmmaker died this month at the age of 69, leaving behind decades of influential work across comics and film.</p>
    </div><!-- ${"pad ".repeat(150)} --></body></html>`;
  check("an NPR page with only the audio is kept and labelled audio", extractFromHtml(html, "https://www.npr.org/2026/12/18/nx-s1-1/remembering")?.media === "audio");
}

// A cartoon gallery in Jina's Markdown: the pictures, each with its credit.
{
  const pic = (n) => `![Image ${n}: political cartoon](https://www.example.com/dims/?url=https%3A%2F%2Fstatic.example.com%2Fc${n}.jpg)`;
  const md = ["Title: The week in cartoons", "", "Markdown Content:", "# The week in cartoons", "",
    "Every week political cartoonists throughout the country and across the political spectrum apply their ink-stained skills to capture the foibles of politics.", "",
    "2026-12-17T08:37-0500 2026-12-17T08:39-0500", "", pic(1), "",
    ...[2, 3, 4, 5].flatMap(n => ["2026-12-17T08:37-0500 2026-12-17T08:40-0500", "", pic(n), "", `## Cartoonist ${n} - Daily Paper`, ""]),
    "![Image 9](https://sync.tracker.example/profiles?at=20)", ""].join("\n");
  const g = extractFromHtml(markdownToHtml(md) + `<!-- ${"pad ".repeat(150)} -->`, "https://www.politico.com/gallery/2026/12/18/x");
  const pics = g?.paragraphs.filter(p => p.tag === "img") || [];
  check("a cartoon gallery keeps its pictures", g?.media === "gallery" && pics.length === 5);
  check("...each with its own credit", pics[1]?.text === "Cartoonist 2 - Daily Paper" && pics[0]?.text === "" && /c2\.jpg$/.test(decodeURIComponent(pics[1].src)));
  check("...and the lead text before them", g?.paragraphs[0]?.tag === "p");
}

// A Riddle crossword reads as its clues, with the answers kept to the end.
{
  const data = { blocks: [{ type: "Crosswords", content: { crosswords: {
    hints: [{ clue: "Colour of the original candy canes (5)", direction: "down" }, { clue: "Made on Christmas Eve (6)", direction: "across" }],
    words: [{ text: "WHITE", direction: "down" }, { text: "TOFFEE", direction: "across" }] } } },
    { type: "GuessIt", content: { guessIt: { title: "WHO AM I?", hints: [{ text: "I was born on Nevis" }], acceptableAnswers: [{ answer: "Alexander Hamilton" }] } } },
    { type: "SingleChoice", content: { title: "<h1>When was the <em>crack</em> added?</h1>", quizItems: [{ title: "1820" }, { title: "1860" }] } }] };
  const b = riddleBlocks(data), t = b.map(x => x.text);
  check("a crossword gives its clues across then down", t.indexOf("1. Made on Christmas Eve (6)") < t.indexOf("1. Colour of the original candy canes (5)"));
  check("...and its answers only at the end", t.at(-1) === "Across 1: TOFFEE · Down 1: WHITE · Alexander Hamilton" && b.at(-2).text === "Answers");
  check("a who-am-I gives its clues", t.includes("WHO AM I?") && t.includes("Clue 1: I was born on Nevis"));
  check("a quiz question loses its markup", t.includes("1. When was the crack added?") && t.includes("• 1860"));
}

console.log("\nprivacy-consent notice served in place of the story:");
{
  // Shaped like the opt-out page CNBC began serving on joining a new parent
  // company: no article container, a footer, and a page of consent text.
  const notice = [
    "This site is now part of Example Media. By continuing, you agree to our Terms and acknowledge that our updated Privacy Policy applies to your data.",
    "We and our partners also use tools on this site to run the service, personalize what you see, and for analytics and advertising purposes.",
    "Your Privacy Choices Continue",
    "Residents (or authorized agents) of states listed in our Privacy Policy may opt out of targeted advertising, selling, or sharing occurring on this site by using the toggle below.",
    "If you opt-out, you may continue to see advertising, including ads based on information processed before you opted out of it.",
    "You may also enable a universal tool such as the Global Privacy Control, which we will honour as if you had used the toggle on this site.",
  ].map(t => `<p>${t}</p>`).join("");
  const head = `<title>Amazon strikes a deal</title><meta property="og:title" content="Amazon strikes a deal">`;
  const body = `<main><div class="consent">${notice}</div></main>
    <footer><p>Data is a real-time snapshot *Data is delayed at least 15 minutes. Global Business and Financial News.</p></footer>`;
  const got = extractFromHtml(page(head, body), "https://www.cnbc.com/2026/12/21/amazon-deal.html");
  check("a consent page is not taken for the article", got === null);
  const withStory = extractFromHtml(page(head, `<div class="ArticleBody-articleBody">${paras(8)}</div>${body}`),
    "https://www.cnbc.com/2026/12/21/amazon-deal.html");
  check("the story beside a consent banner is still read", withStory && withStory.paragraphs.length === 8);
  // A story about privacy law may quote one such line; that alone is prose.
  const about = extractFromHtml(page(`<title>Privacy</title>`, `<article>${paras(5)}<p>Under the new rule, a universal opt-out preference signal such as the Global Privacy Control must be honoured by every site that sells data.</p>${paras(3, 6)}</article>`),
    "https://example.com/2026/12/21/privacy.html");
  check("a story quoting one opt-out line keeps it", about && about.paragraphs.some(p => /Global Privacy Control/.test(p.text)));
  check("a stored consent page is recognised for re-reading",
    isConsentPage([...notice.matchAll(/<p>(.*?)<\/p>/g)].map(m => ({ tag: "p", text: m[1] }))) &&
    !isConsentPage([{ tag: "p", text: para(1) }, { tag: "p", text: para(2) }]));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
