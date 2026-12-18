/**
 * What the public web archives hold for the stories every other route misses.
 *
 *   node research/archive-survey.mjs [perHost]
 *
 * Reads articles.json from the data branch, takes the newest misses per walled
 * host, and for each asks the Wayback Machine (latest capture, raw) and
 * archive.today (newest snapshot) how much article text they keep.
 */
import { extractFromHtml, fetchHtml } from "../scripts/extract.mjs";

const per = Number(process.argv[2] || 6);
const RAW = "https://raw.githubusercontent.com/David0524/daylight/data";
const arts = await (await fetch(`${RAW}/articles.json`)).json();
const feed = await (await fetch(`${RAW}/feed.json`)).json();
const items = [...Object.values(feed.categories).flat(), ...Object.values(feed.papers || {}).flatMap(p => p.items)];
const key = (u) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*/, "").replace(/\/$/, "");
const hosts = ["wsj.com", "economist.com", "ft.com", "nytimes.com", "washingtonpost.com"];
const picks = {};
for (const i of items) {
  const h = hosts.find(x => i.link.includes(x)); if (!h) continue;
  const e = arts[key(i.link)];
  if (e && !e.miss && !e.partial) continue;
  (picks[h] ||= new Map()).set(key(i.link), i.link.replace(/[?#].*/, ""));
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const words = (html, u) => { const a = html ? extractFromHtml(html, u, { minWords: 60 }) : null; return a ? `${a.words}w${a.partial ? "P" : ""}` : "none"; };

async function wayback(u) {
  try {
    const r = await fetch(`https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(u)}&output=json&limit=-3&fl=timestamp,statuscode`, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) return `cdx:${r.status}`;
    const rows = (await r.json()).slice(1);
    if (!rows.length) return "wb:0";
    const out = [];
    for (const [ts, sc] of rows.reverse().slice(0, 2)) {
      let got;
      for (let t = 0; t < 3; t++) {
        got = await fetchHtml(`https://web.archive.org/web/${ts}id_/${u}`, "browser", 40000).catch(e => ({ status: e.name }));
        if (got.html || (got.status && got.status < 500 && got.status !== 429)) break;
        await sleep(8000);
      }
      out.push(`${ts.slice(4, 12)}(${sc}):${got.html ? words(got.html, u) : got.status}`);
    }
    return "wb " + out.join(" ");
  } catch (e) { return `wb:${e.name}`; }
}

async function archiveToday(u) {
  const out = [];
  for (const base of ["https://archive.ph", "https://archive.is"]) {
    try {
      const got = await fetchHtml(`${base}/newest/${u}`, "browser", 30000);
      out.push(`${base.slice(8)}:${got.html ? `${got.status} ${words(got.html, u)} ${/captcha|challenge/i.test(got.html.slice(0, 3000)) ? "captcha" : ""}` : got.status}`);
      if (got.html) break;
    } catch (e) { out.push(`${base.slice(8)}:${e.name}`); }
  }
  return out.join(" ");
}

for (const [h, m] of Object.entries(picks)) {
  console.log(`\n== ${h}: ${m.size} misses`);
  for (const u of [...m.values()].slice(0, per)) {
    const [w, a] = [await wayback(u), await archiveToday(u)];
    console.log(`  ${u.replace(/^https:\/\/www\./, "").slice(0, 70)}\n      ${w}\n      ${a}`);
  }
}
