// Pictures and charts kept between a story's paragraphs, on synthetic pages.
// Run: node test/images.test.mjs
import { readFileSync } from "node:fs";
import { parseHTML } from "linkedom";
import { extractFromHtml } from "../scripts/extract.mjs";
import { pageFigures, withFigures, markdownFigures, imageKey, largestInSrcset } from "../scripts/images.mjs";

let pass = 0, fail = 0;
const check = (name, cond, why = "") => { cond ? (pass++, console.log(`  ok   ${name}`))
                                     : (fail++, console.log(`  FAIL ${name} ${why}`)); };

const para = (n) => `Paragraph ${n} reports a specific development in the story, with enough detail and context to be worth reading on its own.`;
const P = (n) => `<p>${para(n)}</p>`;
const page = (body, head = "") => `<!doctype html><html><head>${head}<meta property="og:image" content="https://cdn.example.com/img/hero-shot-1200x800.jpg"></head><body>${body}</body></html>`;

console.log("Pictures in the page:");
{
  const html = page(`<header><img src="/logo.png" width="120" height="40"></header>
    <article>${P(1)}${P(2)}
      <figure><img src="https://cdn.example.com/img/hero-shot.jpg"><figcaption>The hero again.</figcaption></figure>
      ${P(3)}
      <figure><picture><source type="image/webp" srcset="https://cdn.example.com/img/crowd-400.webp 400w, https://cdn.example.com/img/crowd-1600.webp 1600w"><img src="data:image/gif;base64,R0lGOD" alt=""></picture>
        <figcaption>Crowds gathered outside the courthouse on Tuesday. Photo: Jane Doe/AP</figcaption></figure>
      ${P(4)}
      <div class="related-stories"><a href="/other-story"><img src="https://cdn.example.com/img/teaser.jpg" width="600" height="400"></a></div>
      ${P(5)}
      <p><img src="https://cdn.example.com/img/author-headshot.jpg"></p>
      <iframe src="https://datawrapper.dwcdn.net/AbC12/4/" title="Prices have risen for five straight months"></iframe>
      ${P(6)}${P(7)}${P(8)}
    </article>
    <aside><img src="https://cdn.example.com/img/sidebar-ad.jpg"></aside>
    <footer>${P(99)}<img src="https://cdn.example.com/img/footer.jpg"></footer>`);
  const art = extractFromHtml(html, "https://news.example.com/2026/story");
  const imgs = art.paragraphs.filter(p => p.tag === "img");
  check("a picture and a chart are kept", imgs.length === 2);
  const at = (src) => art.paragraphs.findIndex(p => p.src === src);
  const crowd = at("https://cdn.example.com/img/crowd-1600.webp");
  check("the largest size is taken from <picture>", crowd > 0);
  check("each sits after the paragraph it follows on the page", art.paragraphs[crowd - 1].text === para(3) && art.paragraphs[crowd + 1].text === para(4), JSON.stringify(art.paragraphs.slice(crowd-1,crowd+2)));
  check("its caption is kept", art.paragraphs[crowd].text.startsWith("Crowds gathered"));
  const chart = at("https://datawrapper.dwcdn.net/AbC12/full.png");
  check("a Datawrapper chart becomes its picture, titled", chart > 0 && /five straight months/.test(art.paragraphs[chart].text));
  check("the hero picture is not repeated", at("https://cdn.example.com/img/hero-shot.jpg") < 0);
  check("teasers, logos, headshots, sidebars and footers are left out",
    !imgs.some(p => /teaser|logo|headshot|sidebar|footer/.test(p.src)));
  check("the word count is the text's alone", art.words === 8 * para(1).split(" ").length);
}

console.log("Text from another route:");
{
  // The text came from JSON-LD, its paragraphs grouped differently from the page's.
  const doc = parseHTML(page(`<article>${P(1)}${P(2)}<figure><img src="https://cdn.example.com/a/chart.png" width="800"></figure>${P(3)}</article>`)).document;
  const figs = pageFigures(doc.body, "https://news.example.com/x");
  const ps = [{ tag: "p", text: `${para(1)} ${para(2)}` }, { tag: "p", text: para(3) }];
  const out = withFigures(ps, figs, "");
  check("a picture follows the paragraph that holds its neighbour", out.length === 3 && out[1].tag === "img");
  check("one that matches nothing in the text is left out",
    withFigures([{ tag: "p", text: para(40) }, { tag: "p", text: para(41) }], figs, "").length === 2);
  const small = parseHTML(page(`<article>${P(1)}<img src="https://cdn.example.com/a/dot.png" width="1" height="1">${P(2)}</article>`)).document;
  check("a tracking pixel is not a picture", pageFigures(small.body, "https://x.example.com/").length === 0);
}

{
  // NPR: the caption is a block of its own after the picture.
  const html = page(`<article>${P(1)}<div class="bucketwrap image"><img src="https://cdn.example.com/n/walk.jpg" width="1200">
    <div class="credit-caption"><div class="caption"><p>A player controls the ball during the second half of a game.</p></div></div></div>${P(2)}${P(3)}${P(4)}${P(5)}${P(6)}${P(7)}</article>`);
  const art = extractFromHtml(html, "https://www.npr.org/2026/12/17/x/story");
  const i = art.paragraphs.findIndex(p => p.tag === "img");
  check("a caption set apart from its picture is its caption, not the next paragraph",
    i === 1 && /controls the ball/.test(art.paragraphs[1].text) && art.paragraphs[2].text === para(2));
}

console.log("Markdown:");
{
  const md = [para(1), "", "![Crowds gathered outside the courthouse on Tuesday](https://cdn.example.com/m/crowd.jpg)", "", para(2),
    "", "[![](https://cdn.example.com/m/teaser.jpg)](https://news.example.com/another-story)", "", para(3),
    "", "![logo](https://cdn.example.com/m/logo.png)", para(4)].join("\n");
  const figs = markdownFigures(md);
  check("a picture alone on its line is found, with its neighbours",
    figs.length === 1 && figs[0].before === para(1) && figs[0].after === para(2) && /Crowds/.test(figs[0].text));
  const out = withFigures([1, 2, 3, 4].map(n => ({ tag: "p", text: para(n) })), figs, "");
  check("and placed between them", out[1].tag === "img" && out[2].text === para(2));
  const dup = withFigures([{ tag: "p", text: para(1) }, { tag: "p", text: "_Crowds gathered outside the courthouse on Tuesday_" }, { tag: "p", text: para(2) }], figs, "");
  check("a caption also kept as a line of text appears once", dup.length === 3 && dup[1].tag === "img");
}

console.log("Helpers:");
check("sizes of one picture share a key", imageKey("https://a.com/x/photo-1024x683.jpg?w=5") === imageKey("https://b.com/y/photo.jpg"));
check("the largest srcset entry wins", largestInSrcset("a.jpg 320w, b.jpg 1280w, c.jpg 640w") === "b.jpg");

console.log("The page's copy:");
{
  const between = (s) => s.slice(s.indexOf("// ── shared with index.html: begin ──"), s.indexOf("// ── shared with index.html: end ──"));
  const mine = between(readFileSync(new URL("../scripts/images.mjs", import.meta.url), "utf8"));
  const theirs = between(readFileSync(new URL("../index.html", import.meta.url), "utf8"));
  check("index.html carries the same code", mine.length > 1000 && mine === theirs);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
