/**
 * Jina Reader, as a fallback for pages the runner cannot fetch itself.
 *
 * Three ways it fails, all of which used to leave the build with nothing:
 *   - a key that has run out answers 402 to every call, which is worse than
 *     sending no key at all -- so the first 402 drops it for the rest of the run
 *   - anonymous use is limited to 20 requests a minute, so anonymous calls are
 *     paced instead of fired in parallel
 *   - Jina blocks anonymous access to a whole domain for a while when others
 *     abuse it (nytimes.com was blocked for an hour at a time) -- the block is
 *     remembered so the rest of that domain's stories skip straight past it
 */
import { hostOf } from "./extract.mjs";

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export function createJina(key, log = () => {}) {
  let keyOk = !!key;
  let last = 0;
  const blocked = new Set();

  async function pace() {
    if (keyOk) return;
    const wait = last + 3300 - Date.now();
    last = Math.max(Date.now(), last + 3300);
    if (wait > 0) await sleep(wait);
  }

  /** Raw HTML of a page as Jina's browser rendered it, or null. */
  async function html(url, { ua, selector } = {}) {
    const host = hostOf(url);
    if (blocked.has(host) && !keyOk) return null;
    for (let attempt = 0; attempt < 2; attempt++) {
      await pace();
      const headers = { Accept: "text/html", "X-Return-Format": "html", "X-Timeout": "20" };
      if (ua) headers["X-User-Agent"] = ua;
      // Only the article container, where the site has one: a fraction of the
      // page, which is what a keyed account is billed for.
      if (selector) headers["X-Target-Selector"] = selector;
      if (keyOk) headers.Authorization = `Bearer ${key}`;
      let r;
      try {
        r = await fetch(`https://r.jina.ai/${url}`, { headers, signal: AbortSignal.timeout(45000) });
      } catch { return null; }
      if ((r.status === 402 || r.status === 401) && keyOk) {
        keyOk = false;
        log("    jina key refused (out of balance?) -- continuing anonymously");
        attempt--; continue;
      }
      if (r.status === 429) { await sleep(15000); continue; }
      if (r.status === 403 || r.status === 451) {
        const body = await r.text().catch(() => "");
        if (/AbuseAlleviation|blocked/i.test(body)) blocked.add(host);
        return null;
      }
      if (!r.ok) return null;
      return r.text();
    }
    return null;
  }

  /**
   * The page as Jina's Markdown, turned back into simple HTML for the
   * extractor. Jina's Markdown mode gets past some bot walls its HTML mode
   * does not (Science News' Cloudflare check). Null on failure.
   */
  async function markdown(url, { ua } = {}) {
    const host = hostOf(url);
    if (blocked.has(host) && !keyOk) return null;
    await pace();
    const headers = { Accept: "text/plain", "X-Return-Format": "markdown", "X-Timeout": "20" };
    if (ua) headers["X-User-Agent"] = ua;
    if (keyOk) headers.Authorization = `Bearer ${key}`;
    try {
      const r = await fetch(`https://r.jina.ai/${url}`, { headers, signal: AbortSignal.timeout(45000) });
      return r.ok ? markdownToHtml(await r.text()) : null;
    } catch { return null; }
  }

  /** URLs from Jina's search. Needs a working key; empty without one. */
  async function search(q) {
    if (!keyOk) return [];
    try {
      const r = await fetch(`https://s.jina.ai/?q=${encodeURIComponent(q)}`, {
        headers: { Authorization: `Bearer ${key}`, Accept: "application/json", "X-Respond-With": "no-content" },
        signal: AbortSignal.timeout(45000),
      });
      if (r.status === 402 || r.status === 401) { keyOk = false; return []; }
      if (!r.ok) return [];
      return ((await r.json())?.data || []).map(h => String(h.url || "")).filter(Boolean);
    } catch { return []; }
  }

  /** Whether Jina refused this host for anonymous use during this run. */
  const isBlocked = (url) => !keyOk && blocked.has(hostOf(url));

  return { html, markdown, search, isBlocked, get keyOk() { return keyOk; } };
}

const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = (t) => esc(t)
  .replace(/!\[[^\]]*\]\([^)]*\)/g, "")                                  // images
  .replace(/\[([^\]]*)\]\(([^)\s]*)(?:\s+"[^"]*")?\)/g, '<a href="$2">$1</a>')  // links
  .replace(/(\*\*|__)(.+?)\1/g, "$2").replace(/(^|\W)[*_](\S.*?\S|\S)[*_](?=\W|$)/g, "$1$2");

/** Jina's Markdown (its "Title:" header, then the page) as plain HTML. */
export function markdownToHtml(md) {
  const title = (md.match(/^Title:\s*(.+)$/m) || [])[1] || "";
  const body = md.split(/^Markdown Content:\s*$/m).pop();
  const out = [];
  // A picture on its own line, and the line or heading under it that names
  // it: a gallery's frames and their credits.
  let fig = -1;
  for (const block of body.split(/\n\s*\n/)) {
    const lines = block.split("\n").map(l => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const pic = lines.length === 1 && lines[0].match(/^!\[[^\]]*\]\((https:[^)\s]+)\)$/);
    if (pic) {
      if (!/\.(jpe?g|png|webp|gif)(?=$|[?&#%])/i.test(decodeURIComponent(pic[1]))) continue;
      out.push(`<figure><img src="${esc(pic[1]).replace(/"/g, "&quot;")}"></figure>`); fig = out.length - 1; continue;
    }
    if (lines.every(l => /^[\dT:+\- ]{10,}$/.test(l))) continue;          // a frame's timestamps
    if (fig >= 0) {
      const cap = lines.join(" ").replace(/^#+\s*/, "");
      fig = -1;
      if (cap.length < 300 && !/\]\(/.test(cap)) {
        out[out.length - 1] = out[out.length - 1].replace("</figure>", `<figcaption>${inline(cap)}</figcaption></figure>`);
        continue;
      }
    }
    if (/^(#{1,6})\s/.test(lines[0]) && lines.length === 1) { out.push(`<h2>${inline(lines[0].replace(/^#+\s*/, ""))}</h2>`); continue; }
    if (lines.every(l => /^([*+-]|\d+\.)\s/.test(l))) {
      out.push(`<ul>${lines.map(l => `<li>${inline(l.replace(/^([*+-]|\d+\.)\s+/, ""))}</li>`).join("")}</ul>`); continue;
    }
    if (lines.every(l => /^>/.test(l))) { out.push(`<blockquote>${inline(lines.map(l => l.replace(/^>\s?/, "")).join(" "))}</blockquote>`); continue; }
    if (/^[=-]{3,}$/.test(lines[lines.length - 1]) && lines.length === 2) { out.push(`<h2>${inline(lines[0])}</h2>`); continue; }
    // Menus and link lists: mostly link text.
    const text = lines.join(" ");
    const linked = [...text.matchAll(/\[([^\]]*)\]\(/g)].reduce((n, m) => n + m[1].length, 0);
    const plain = text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1");
    if (linked > plain.length * 0.5) continue;
    out.push(`<p>${inline(text)}</p>`);
  }
  // The article is the longest run of prose: paragraphs of sentences, with
  // at most five other blocks (subheads, a newsletter box) between any two.
  const prose = (h) => { const t = h.replace(/<[^>]+>/g, ""); return /^<p>/.test(h) && t.split(/\s+/).length >= 20 && /[.!?]["'”’)]?$/.test(t.trim()) ? t.split(/\s+/).length : 0; };
  let best = [0, -1, 0], start = -1, words = 0, gap = 0;
  out.forEach((h, i) => {
    const w = prose(h);
    if (w) { if (start < 0) start = i; words += w; gap = 0; if (words > best[2]) best = [start, i, words]; }
    else if (start >= 0 && ++gap > 5) { start = -1; words = 0; gap = 0; }
  });
  let kept = best[1] >= 0 ? out.slice(best[0], best[1] + 1) : out;
  // A gallery: its pictures are the story, with whatever text comes before.
  const figs = out.filter(h => h.startsWith("<figure>"));
  if (figs.length >= 4 && best[2] < 150) {
    const first = out.findIndex(h => h.startsWith("<figure>"));
    const lead = out.slice(0, first).filter(h => /^<p>/.test(h) && h.replace(/<[^>]+>/g, "").split(/\s+/).length >= 20);
    kept = [...lead.slice(-2), ...figs];
  }
  return `<!doctype html><html><head><title>${esc(title)}</title></head><body><article>${kept.join("\n")}</article></body></html>`;
}
