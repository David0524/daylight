// The Send to Daylight bookmark: its code must be valid in a page, and what it
// packs must decode the way the app's openSentPage expects.
// Run: node test/send.test.mjs
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import vm from "node:vm";
import { parseHTML } from "linkedom";

let pass = 0, fail = 0;
const check = (name, cond, why = "") => { cond ? (pass++, console.log(`  ok   ${name}`))
                                     : (fail++, console.log(`  FAIL ${name} ${why}`)); };

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const fnSrc = html.match(/function sendBookmarkletSource\(app\) \{[\s\S]*?\}\)\(\)`;\n\}\n/)[0];
const sendBookmarkletSource = new Function(`${fnSrc}; return sendBookmarkletSource;`)();

console.log("Send to Daylight bookmark:");
const app = "https://david0524.github.io/daylight/";
const src = sendBookmarkletSource(app).replace(/\n\s*/g, "");
let compiled = true;
try { new vm.Script(src); } catch (e) { compiled = false; console.log(e.message); }
check("compiles as one line", compiled);
check("goes to the app", src.includes(JSON.stringify(app)));
check("fits in a bookmark", ("javascript:" + encodeURIComponent(src)).length < 4000);

// Run it on a page and capture where it sends the browser.
const { window, document } = parseHTML(`<!doctype html><html><head><title>A story</title>
  <meta property="og:title" content="A story"><script type="application/ld+json">{"@type":"NewsArticle"}</script>
  <script>var tracker = 1;</script><style>p{}</style></head>
  <body><nav><button>Menu</button></nav><article><h1>A story</h1><p>Pünktlich — the first paragraph.</p>
  <img src="https://cdn.example.com/a.jpg"></article><script>alert(1)</script></body></html>`);
let opened = null;
const popup = { closed: false, location: { set href(v) { opened = v; } } };
const sandbox = {
  window: { open: () => popup, CompressionStream: globalThis.CompressionStream },
  document, location: { href: "https://news.example.com/2026/story" },
  Response, Blob, TextEncoder, btoa, CompressionStream: globalThis.CompressionStream,
};
await vm.runInNewContext(src, sandbox);
check("opens the app with the page after #page=", opened && opened.startsWith(app + "#page=g"), opened?.slice(0, 60));
const code = opened.split("#page=")[1];
check("uses only characters safe in an address", /^[gp][A-Za-z0-9_-]+$/.test(code));
const data = JSON.parse(gunzipSync(Buffer.from(code.slice(1).replace(/-/g, "+").replace(/_/g, "/"), "base64")).toString());
check("carries the article's address", data.u === "https://news.example.com/2026/story");
check("keeps the text, accents included", data.h.includes("Pünktlich — the first paragraph."));
check("keeps pictures and metadata", data.h.includes("cdn.example.com/a.jpg") && data.h.includes("og:title") && data.h.includes("application/ld+json"));
check("drops the page's scripts and buttons", !data.h.includes("alert(1)") && !data.h.includes("tracker") && !data.h.includes("<button"));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
