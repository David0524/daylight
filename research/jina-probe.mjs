/**
 * What Jina Reader returns for a few links, with the repository's key: its
 * Markdown (length, opening, ending) and the page's HTML through it (the
 * JSON-LD articleBody and its length). For working out why a pasted link
 * does not read. Run by the "Paste survey" workflow in probe mode.
 *
 *   node research/jina-probe.mjs <url> [<url>...]
 */
const key = process.env.JINA_API_KEY || "";
const auth = key ? { Authorization: `Bearer ${key}` } : {};
const words = (t) => (String(t).match(/\S+/g) || []).length;
for (const url of process.argv.slice(2).flatMap(a => a.split(/\s+/)).filter(Boolean)) {
  console.log(`\n=== ${url}`);
  // ENGINES: Jina's rendering engines to compare (X-Engine), for the Markdown.
  const engines = (process.env.ENGINES || "").split(",").filter(Boolean).map(e => ["markdown", e]);
  for (const [mode, engine] of [["markdown"], ["html"], ...engines]) {
    try {
      const r = await fetch(`https://r.jina.ai/${encodeURIComponent(url)}`, {
        headers: { ...auth, Accept: mode === "html" ? "text/html" : "text/plain", "X-Return-Format": mode, ...(engine ? { "X-Engine": engine } : {}) },
        signal: AbortSignal.timeout(60000) });
      const t = await r.text();
      console.log(`-- ${mode}${engine ? ` (engine ${engine})` : ""}: HTTP ${r.status}, ${t.length} chars, ${words(t)} words`);
      if (mode === "markdown") {
        const body = t.split(/^Markdown Content:\s*$/m).pop();
        const lines = body.split("\n").map(l => l.trim()).filter(l => l.length > 60 && !/^[*\[!#]/.test(l));
        console.log("   head:", t.slice(0, 300).replace(/\s+/g, " "));
        lines.slice(0, 4).forEach(l => console.log("   + " + l.slice(0, 160)));
        console.log("   ...");
        lines.slice(-4).forEach(l => console.log("   - " + l.slice(0, 160)));
      } else {
        const bodies = [...t.matchAll(/"articleBody"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].map(m => { try { return JSON.parse(`"${m[1]}"`); } catch { return ""; } });
        console.log(`   JSON-LD articleBody: ${bodies.map(words).join(", ") || "none"}; isAccessibleForFree false: ${/isAccessibleForFree"?\s*:\s*"?false/i.test(t)}`);
        const flags = ["paywall", "piano", "tp-modal", "meter", "subscribe", "data-paywall", "gateway", "regwall", "incapsula", "datadome", "captcha", "cf-chl"]
          .filter(f => t.toLowerCase().includes(f));
        console.log("   markers:", flags.join(" "));
      }
    } catch (e) { console.log(`-- ${mode}: ${e.message}`); }
  }
}
