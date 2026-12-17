// FT copies: matched to their originals by the FT's own id, credited to the
// FT, and taken only from licensees. Offline: no fetches.
import { ftId, findListed } from "../scripts/partners.mjs";
import { PUBLISHERS } from "../scripts/syndicated.mjs";
import { parseFeed } from "../scripts/build-feed.mjs";

let pass = 0, fail = 0;
const check = (name, cond) => { if (cond) { pass++; console.log(`  ok   ${name}`); } else { fail++; console.log(`  FAIL ${name}`); } };

const id = "4dde5305-3c91-4275-b672-f2de32cfc536";
check("the FT's id is read from its URL", ftId(`https://www.ft.com/content/${id.toUpperCase()}?syn-25a6b1a6=1`) === id);
check("other URLs have none", ftId("https://arstechnica.com/x/") === "");

const index = [
  { list: "ars-ft", url: "https://arstechnica.com/tech-policy/2026/12/china-says-donald-trump-and-xi-jinping-agreed-to-cooperate-on-chips/",
    words: ["china", "says", "donald", "trump"], orig: id, at: "2026-12-16T15:00:00Z" },
  { list: "ars-ft", url: "https://arstechnica.com/ai/2026/12/other/", words: ["other", "story", "entirely"], orig: "11111111-2222-3333-4444-555555555555", at: "2026-12-16T15:00:00Z" },
];
// Ars rewrote the headline and ran it days later: matched on the id alone.
const ft = { title: "Xi says China and US agreed to work together on semiconductors", link: `https://www.ft.com/content/${id}`, pubDate: "2026-12-10T08:00:00Z" };
check("an FT story finds its Ars copy by id, whatever the headline", findListed(ft, index).length === 1 && findListed(ft, index)[0].orig === id);
check("an FT story with no copy finds nothing", findListed({ ...ft, link: "https://www.ft.com/content/99999999-0000-0000-0000-000000000000" }, index).length === 0);

const only = PUBLISHERS["ft.com"].only;
check("Ars Technica is an FT licensee", only.test("arstechnica.com"));
check("a site reposting FT stories is not", !only.test("wealthkare.com") && !only.test("cryptobriefing.com"));

const rss = `<rss><channel>
<item><title>China says Donald Trump and Xi Jinping agreed to "cooperate" on chips</title>
<link>https://arstechnica.com/tech-policy/2026/12/china-says-trump-xi-chips/</link>
<dc:creator><![CDATA[Financial Times]]></dc:creator><pubDate>Wed, 16 Dec 2026 15:14:56 +0000</pubDate></item>
<item><title>An Ars story</title><link>https://arstechnica.com/science/2026/12/an-ars-story/</link>
<dc:creator><![CDATA[Jennifer Ouellette]]></dc:creator><pubDate>Wed, 16 Dec 2026 15:14:56 +0000</pubDate></item>
</channel></rss>`;
const [fromFt, own] = parseFeed(rss, 5);
check("Ars's FT pieces are credited to the FT", fromFt.source === "ft.com" && fromFt.origin === "ft.com");
check("...and still read from Ars", fromFt.link.startsWith("https://arstechnica.com/"));
check("Ars's own stories stay Ars's", own.source === "arstechnica.com" && !own.origin);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
