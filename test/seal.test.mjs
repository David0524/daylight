// Sealed article text: round trip, wrong keys, and the page's copy of the
// key derivation. Offline.
import { readFileSync } from "node:fs";
import { sealKey, seal, unseal } from "../scripts/seal.mjs";
import { findListed, originalKey } from "../scripts/partners.mjs";

let pass = 0, fail = 0;
const check = (name, cond) => { if (cond) { pass++; console.log(`  ok   ${name}`); } else { fail++; console.log(`  FAIL ${name}`); } };

const key = await sealKey("correct horse");
const entry = { type: "article", headline: "H", words: 3, seal: 1, paragraphs: [{ tag: "p", text: "One two three." }] };
const sealed = await seal(entry, key);
check("sealing drops the paragraphs", !("paragraphs" in sealed) && sealed.sealed?.v === 1);
check("no plain text survives", !JSON.stringify(sealed).includes("One two three"));
check("headline and metadata stay readable", sealed.headline === "H" && sealed.words === 3);
const back = await unseal(sealed, key);
check("the same passphrase opens it", back?.paragraphs?.[0]?.text === "One two three." && !back.sealed);
check("another passphrase does not", (await unseal(sealed, await sealKey("wrong"))) === null);
check("no key, no text", (await unseal(sealed, null)) === null);
check("no passphrase, no key", (await sealKey("")) === null);

// index.html opens what the build seals: the same salt and rounds.
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const src = readFileSync(new URL("../scripts/seal.mjs", import.meta.url), "utf8");
for (const name of ["SEAL_SALT", "SEAL_ROUNDS"]) {
  const re = new RegExp(`const ${name} = ([^;]+);`);
  check(`the page's ${name} matches the build's`, re.exec(html)?.[1] === re.exec(src)?.[1]);
}

// Mint's copies are matched by their canonical link, query and case aside.
check("a WSJ story's key is its host and path",
  originalKey("https://www.wsj.com/world/Middle-East/the-u-n-is-about-to-be-leaderless-1a2b?mod=rss") === "wsj.com/world/middle-east/the-u-n-is-about-to-be-leaderless-1a2b");
const index = [
  { list: "mint-wsj", url: "https://www.livemint.com/global/x-1.html", words: ["x"], orig: "wsj.com/world/middle-east/the-u-n-is-about-to-be-leaderless-1a2b", at: "2026-12-18T00:00:00Z" },
  { list: "mint-wsj", url: "https://www.livemint.com/news/y-2.html", words: ["mint", "own", "story", "here"], orig: "", at: "2026-12-18T00:00:00Z" },
];
const item = { title: "Anything at all", link: "https://www.wsj.com/world/middle-east/the-u-n-is-about-to-be-leaderless-1a2b?mod=rss_world", pubDate: "2026-12-18T00:00:00Z" };
check("a WSJ story finds Mint's copy by canonical link", findListed(item, index)[0]?.url === "https://www.livemint.com/global/x-1.html");
check("Mint's own stories are never matched by headline",
  findListed({ title: "Mint own story here", link: "https://www.wsj.com/a/mint-own-story-here-9", pubDate: item.pubDate }, index).length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
