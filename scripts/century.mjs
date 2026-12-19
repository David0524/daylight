// 100 Years Ago Today: the front page of a paper printed on this day a
// century ago, from the Library of Congress's Chronicling America.
//
// The page's scan comes from the Library's image server (IIIF), which can
// also cut out any part of it, and its words from the scan's OCR (ALTO
// XML), which gives each line's height. A headline is a run of tall lines;
// its deck, the smaller lines under it. Each is printed as text with the
// box it sits in on the page, so a tap can show the story as it was set.

const LOC = "https://www.loc.gov/collections/chronicling-america/";

// Papers in the order they are preferred: dailies with a Sunday edition,
// national news on the front, and clean OCR. Any English-language paper
// of the day is the fallback.
const PREFER = [
  "sn83045462", // Evening Star, Washington, D.C.
  "sn84026749", // The Washington Times
  "sn82016181", // The Washington Daily News
  "sn82015313", // The Indianapolis Times
  "sn83045293", // The Milwaukee Leader
  "sn84020645", // The Montgomery Advertiser
];

const attr = (s, k) => { const m = s.match(new RegExp(`\\b${k}="([^"]*)"`)); return m ? m[1] : null; };
const unxml = (s) => String(s || "").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

// OCR's usual misreadings in a headline's type.
const FIX = { Os: "Of", OS: "OF", Tlie: "The", TIIE: "THE", tlie: "the", Iii: "In", "0F": "OF", "T0": "TO" };

// Spacing, and the misreadings OCR makes of old headline type: a dollar
// sign read as S, noughts as O and ones as I in a sum, TO as TD, a stray
// bracket at the end of a line.
export function tidy(t) {
  return t.replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").replace(/([—-])\s+/g, "$1").replace(/\s+—/g, "—")
    .replace(/\bS([IO\d][IO\d,.]{2,})\b/g, (m, n) => /\d/.test(n) || /^[IO,]+$/.test(n) ? "$" + n.replace(/O/g, "0").replace(/I/g, "1") : m)
    .replace(/\bTD\b/g, "TO")
    .replace(/\s+['‘’`]+(?=\s|$)/g, "").replace(/,-(\d)/g, ",$1").replace(/([a-z])\.([A-Z][a-z])/g, "$1. $2")
    .replace(/[)\]]$/, m => /[(\[]/.test(t) ? m : "").replace(/^[|'•\s]+/, "").trim();
}

/** Headlines and decks from a page's ALTO XML, with their boxes as
 *  fractions of the page. */
export function parseAlto(xml) {
  const page = xml.match(/<Page\b([^>]*)>/);
  const PW = +attr(page?.[1] || "", "WIDTH") || 0, PH = +attr(page?.[1] || "", "HEIGHT") || 0;
  const lines = [];
  const blocks = [];
  for (const bm of xml.matchAll(/<TextBlock\b([^>]*)>([\s\S]*?)<\/TextBlock>/g)) {
    const b = { x: +attr(bm[1], "HPOS"), y: +attr(bm[1], "VPOS"), w: +attr(bm[1], "WIDTH"), h: +attr(bm[1], "HEIGHT"), lines: [] };
    for (const lm of bm[2].matchAll(/<TextLine\b([^>]*)>([\s\S]*?)<\/TextLine>/g)) {
      const words = [...lm[2].matchAll(/<String\b([^>]*?)\/?>/g)].map(s => ({
        t: unxml(attr(s[1], "CONTENT")), wc: +(attr(s[1], "WC") ?? 1), sub: unxml(attr(s[1], "SUBS_CONTENT")), st: attr(s[1], "SUBS_TYPE"),
      })).filter(w => w.t);
      if (!words.length) continue;
      const l = { x: +attr(lm[1], "HPOS"), y: +attr(lm[1], "VPOS"), w: +attr(lm[1], "WIDTH"), h: +attr(lm[1], "HEIGHT"), words, b };
      b.lines.push(l); lines.push(l);
    }
    blocks.push(b);
  }
  if (!lines.length || !PW || !PH) return { heads: [] };
  const hs = lines.map(l => l.h).sort((a, c) => a - c);
  const med = hs[hs.length >> 1];
  const say = (l) => l.words.map(w => w.st === "HypPart1" ? w.sub : w.st === "HypPart2" ? "" : (FIX[w.t] || w.t)).filter(Boolean).join(" ");
  const caps = (l) => { const t = l.words.map(w => w.t).join(""); const up = t.replace(/[^A-Z]/g, "").length, lo = t.replace(/[^a-z]/g, "").length; return up > lo * 3; };
  const conf = (ls) => { const ws = ls.flatMap(l => l.words); return ws.reduce((s, w) => s + w.wc, 0) / (ws.length || 1); };

  // Runs of headline type inside each block, then the deck under each.
  const heads = [];
  for (const b of blocks) {
    const L = b.lines;
    for (let i = 0; i < L.length; i++) {
      if (L[i].h < med * 2) continue;
      if (i > 0 && L[i - 1].h >= med * 2) continue;       // not the start of a run
      // A headline is set in one face: where the type turns from capitals
      // to upper and lower case (or back), the deck begins.
      let j = i; while (j + 1 < L.length && L[j + 1].h >= med * 2 && caps(L[j + 1]) === caps(L[i])) j++;
      const run = L.slice(i, j + 1);
      let k = j; const deck = [];
      while (k + 1 < L.length && L[k + 1].h >= med * 1.35 && deck.length < 4
             && (!deck.length || caps(L[k + 1]) === caps(deck[0])) && !/[.!?]$/.test(say(deck[deck.length - 1] || { words: [] }))) deck.push(L[++k]);
      heads.push({ run, deck, b, size: run.reduce((s, l) => s + l.h, 0) / run.length });
      i = j;
    }
  }
  const out = [];
  for (const h of heads) {
    const text = tidy(h.run.map(say).join(" "));
    const letters = text.replace(/[^A-Za-z]/g, "").length;
    // The nameplate, folio lines and anything the OCR could not read are
    // left out: a headline is mostly letters and mostly read with confidence.
    if (letters < 10 || letters / text.length < 0.7 || conf(h.run) < 0.8) continue;
    if (/\b(EDITION|PAGES|CENTS)\b/.test(text) && h.run.length === 1) continue;
    const top = Math.min(...h.run.map(l => l.y));
    const x0 = Math.min(h.b.x, ...h.run.map(l => l.x)), x1 = Math.max(h.b.x + h.b.w, ...h.run.map(l => l.x + l.w));
    // The story runs down from its headline to the next one below in its
    // column, or a column's length at most.
    const below = heads.filter(o => o !== h).map(o => ({ y: Math.min(...o.run.map(l => l.y)), x0: o.b.x, x1: o.b.x + o.b.w }))
      .filter(o => o.y > top + med * 3 && o.x0 < x1 - med && o.x1 > x0 + med).map(o => o.y);
    const bottom = Math.min(PH, top + PH * 0.42, ...below.map(y => y - med * 0.5));
    const deckOk = h.deck.length && conf(h.deck) >= 0.85;
    out.push({
      head: text,
      deck: deckOk ? tidy(h.deck.map(say).join(" ")) : "",
      size: Math.round((h.size / med) * 10) / 10,
      box: [x0 / PW, Math.max(0, top - med) / PH, (x1 - x0) / PW, Math.max(med * 6, bottom - top + med) / PH].map(v => Math.round(Math.min(1, v) * 1e4) / 1e4),
    });
  }
  // Biggest type first; across one size, top to bottom, left to right.
  out.sort((a, c) => (c.size >= 3) - (a.size >= 3) || a.box[1] - c.box[1] || a.box[0] - c.box[0]);
  return { width: PW, height: PH, heads: out.slice(0, 14) };
}

const titleCase = (s) => s.replace(/\b([a-z])([a-z']*)/g, (m, a, b, i) =>
  (i > 0 && /^(of|the|and|a|an|in|on|at|for|to)$/.test(m)) ? m : a.toUpperCase() + b);

/** The page of a paper printed on `printed` (YYYY-MM-DD), or null. */
export async function readCentury(printed, get) {
  const u = `${LOC}?dl=page&start_date=${printed}&end_date=${printed}&searchType=advanced&fo=json&c=150`;
  const j = JSON.parse(await get(u, { accept: "application/json" }));
  const fronts = (j.results || []).filter(r => /[?&]sp=1$/.test(r.id) && r.date === printed && (r.language || []).includes("english"));
  const lccn = (r) => (r.id.match(/resource\/([^/]+)\//) || [])[1];
  fronts.sort((a, b) => {
    const pa = PREFER.indexOf(lccn(a)), pb = PREFER.indexOf(lccn(b));
    return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb);
  });
  for (const r of fronts.slice(0, 3)) {
    const svc = (r.image_url || []).map(s => (s.match(/iiif\/(service:[^/]+)\//) || [])[1]).find(Boolean);
    if (!svc) continue;
    const iiif = `https://tile.loc.gov/image-services/iiif/${svc}`;
    const alto = `https://tile.loc.gov/storage-services/${svc.replace(/:/g, "/")}.xml`;
    let parsed;
    try { parsed = parseAlto(await get(alto, { accept: "application/xml", ms: 45000 })); } catch { continue; }
    if (parsed.heads.length < 3) continue;
    // "Image 1 of Evening star (Washington, D.C.), December 19, 1926"
    const m = (r.title || "").match(/^Image \d+ of (.+?) \(([^)]*)\)/);
    const name = titleCase((m?.[1] || (r.partof_title || [""])[0] || "").replace(/^the /i, "The "));
    return {
      printed, paper: name, place: m?.[2] || "", lccn: lccn(r),
      url: r.id.replace(/^http:/, "https:"), iiif,
      w: parsed.width, h: parsed.height, heads: parsed.heads,
    };
  }
  return null;
}
