/**
 * How the app does with a pasted link: each URL in a list is pasted into
 * Search in the real page and read live, as a reader would, and the outcome
 * (words, seconds, the method log) is reported. Run by the "Paste survey"
 * workflow with the repository's Jina key loaded into the page the way the
 * Reader key field stores it, so it measures what a reader with a key gets.
 *
 *   node research/paste-survey.mjs <urls.txt> [base-url]
 *
 * CHROME_PATH picks the browser; JINA_API_KEY, if set, is put in the page,
 * and WORKER_BASE as its fetch service.
 */
import { readFileSync } from "node:fs";
const pw = await import("playwright-core").catch(() => import("playwright"));
const urls = readFileSync(process.argv[2], "utf8").split("\n").map(s => s.trim()).filter(s => s && !s.startsWith("#"));
const base = process.argv[3] || "http://localhost:8080/";
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, proxy });
const ctx = await browser.newContext({ serviceWorkers: "block", ignoreHTTPSErrors: !!proxy, viewport: { width: 420, height: 900 } });
const key = process.env.JINA_API_KEY || "";
if (key) await ctx.addInitScript(k => localStorage.setItem("jinaKey", JSON.stringify(k)), key);
// WORKER_BASE, if set, is the fetch service saved in the page (the app's
// Fetch service field). It accepts only the app's own site, so survey that.
if (process.env.WORKER_BASE) await ctx.addInitScript(w => localStorage.setItem("workerBase", JSON.stringify(w)), process.env.WORKER_BASE);

const rows = [];
async function one(u) {
  const p = await ctx.newPage();
  const t0 = Date.now();
  const row = { url: u };
  try {
    await p.goto(base);
    await p.waitForSelector("#searchInput", { state: "attached", timeout: 30000 });
    await p.evaluate(u => { const i = document.getElementById("searchInput"); i.value = u;
      i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); }, u);
    // Done when the reader shows text, or the page says it could not.
    await p.waitForFunction(() => document.querySelector(".reader-p") || /Couldn.t (extract|load)|METHOD LOG/i.test(document.body.innerText), null, { timeout: 120000 });
    await p.waitForTimeout(300);
    row.words = Number(((await p.$eval(".reader-readtime", e => e.textContent).catch(() => "")).match(/([\d,]+) words/) || [, "0"])[1].replace(/,/g, ""));
    // A video, radio, gallery or puzzle story: its text is what its page has.
    row.media = await p.evaluate(() => /A (video|radio) story|A gallery|A puzzle/.test(document.querySelector(".reader-meta-pill")?.textContent || "")).catch(() => false);
    // The app's own badge: a ✓ means it judged the read complete, which a
    // genuinely short story (an Axios local item) can be under 150 words.
    row.sure = await p.evaluate(() => (document.querySelector(".reader-meta-pill")?.textContent || "").includes("✓")).catch(() => false);
    row.pics = await p.$$eval(".reader-figure img", els => els.length).catch(() => 0);
    if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/${rows.length + 1}.png`, fullPage: true }).catch(() => {});
    row.log = await p.evaluate(() => (document.body.innerText.match(/METHOD LOG([\s\S]*?)(←|$)/) || [, ""])[1].replace(/\s+/g, " ").trim().slice(0, 300));
  } catch (e) { row.error = e.message.split("\n")[0].slice(0, 100); }
  row.s = Math.round((Date.now() - t0) / 1000);
  await p.close();
  rows.push(row);
  console.log(`${row.words >= 150 ? "ok  " : row.media && row.words ? "ok* " : row.sure && row.words >= 60 ? "ok~ " : "MISS"} ${String(row.s).padStart(3)}s ${String(row.words ?? "").padStart(5)}w ${String(row.pics ?? 0).padStart(2)}pic  ${u.slice(0, 90)}  ${row.error || (row.words >= 150 || row.media ? "" : row.log)}`);
}
const queue = [...urls];
await Promise.all(Array.from({ length: Number(process.env.PASTE_CONCURRENCY) || 2 }, async () => { while (queue.length) await one(queue.shift()); }));
const ok = rows.filter(r => r.words >= 150 || r.media && r.words).length;
const short = rows.filter(r => !(r.words >= 150 || r.media && r.words) && r.sure && r.words >= 60).length;
console.log(`\n${ok}/${rows.length} read in full (+${short} short stories marked complete by the app — check by hand), ${rows.filter(r => r.pics).length} with pictures (${rows.reduce((n, r) => n + (r.pics || 0), 0)} in all)`);
await browser.close();
