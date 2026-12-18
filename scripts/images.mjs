/**
 * The pictures, charts and graphics inside a story, put back between its
 * paragraphs.
 *
 * The text comes from whichever route read it (the page's own container,
 * Readability, JSON-LD, Jina's Markdown), each of which drops the pictures.
 * So the pictures are found separately, each with the paragraph it follows on
 * the page, and placed after that paragraph in the text. A picture whose
 * neighbours are not both in the story -- a sidebar's, a related link's, a
 * footer's -- has nowhere to go and is left out; so are logos, icons,
 * portraits of the author and tracking pixels.
 *
 * Plain functions over any DOM (linkedom here, DOMParser in the page):
 * index.html carries a copy of everything between the markers below, and
 * test/images.test.mjs checks that the two stay the same.
 */

// ── shared with index.html: begin ──
const IMG_JUNK_RE = /(^|[^a-z])(logo|avatar|icon|headshot|byline|author|badge|sprite|emoji|profile|mugshot|spinner|loader|placeholder|blank|spacer|pixel|1x1|transparent|tracking|beacon|sponsor|advert|banner|button|thumb)([^a-z]|$)/i;
const IMG_BOX_RE = /(^|[^a-z])(related|recirc|promo|teaser|newsletter|outbrain|taboola|advert|ad-slot|ad-container|sponsor|social|share|author|byline|avatar|logo|nav|menu|footer|sidebar|comment|most-popular|popular|trending|recommend|more-from|read-more|read-next|up-next|signup|subscribe|paywall|video-player|(article|content|story|post)-card|more-to-discover|discover-more|explore-more|more-stories)([^a-z]|$)/i;
const IMG_TRACKER_RE = /(google-analytics|googletagmanager|doubleclick|scorecardresearch|quantserve|facebook\.com\/tr|chartbeat|parsely|omtrdc|demdex|pixel\.|\/collect\?|\/beacon)/i;
const imgNorm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const imgClean = (s) => String(s || "").replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\s+/g, " ").trim();

/** The name a picture goes by whatever size or CDN serves it. */
function imageKey(src) {
  try {
    const u = new URL(src);
    // Image CDNs that carry the original's address in the path or query.
    const inner = u.searchParams.get("url") || u.searchParams.get("src");
    if (inner && /^https?:/.test(inner)) return imageKey(inner);
    const last = decodeURIComponent(u.pathname).split("/").filter(Boolean).pop() || "";
    return last.toLowerCase().replace(/\.(jpe?g|png|webp|gif|avif)$/, "")
      .replace(/[-_](\d{2,5}x\d{2,5}|\d{2,5}w|scaled|large|medium|small|full|original)$/g, "") || u.pathname;
  } catch { return String(src || ""); }
}

/** The largest candidate in a srcset, by its width or density. */
function largestInSrcset(set) {
  let best = "", bestW = -1;
  for (const part of String(set || "").split(/,\s+(?=\S)/)) {
    const [u, d] = part.trim().split(/\s+/);
    if (!u) continue;
    const w = /w$/.test(d || "") ? parseFloat(d) : /x$/.test(d || "") ? parseFloat(d) * 1000 : 1;
    // Beyond about 2000px is a print-size original: slow on a phone, no sharper.
    const score = w > 2400 ? 2400 - w / 100 : w;
    if (score > bestW) { best = u; bestW = score; }
  }
  return best;
}

/** A usable https address for an <img>, or "". */
function imageSrc(img, base) {
  const pic = img.parentElement?.tagName?.toLowerCase() === "picture" ? img.parentElement : null;
  const sets = [img.getAttribute("data-srcset"), img.getAttribute("srcset"),
    ...(pic ? [...pic.querySelectorAll("source")].filter(s => !/svg/.test(s.getAttribute("type") || ""))
      .map(s => s.getAttribute("data-srcset") || s.getAttribute("srcset")) : [])];
  const cands = [...sets.map(largestInSrcset),
    img.getAttribute("data-src"), img.getAttribute("data-lazy-src"), img.getAttribute("data-original"),
    img.getAttribute("data-url"), img.getAttribute("data-hi-res-src"), img.getAttribute("src")];
  // A lazy loader's placeholder often sits in src with the picture in <noscript>.
  const ns = img.parentElement?.querySelector?.("noscript");
  const nsm = ns && /<img[^>]+src=["']([^"']+)/i.exec(ns.textContent || ns.innerHTML || "");
  if (nsm) cands.push(nsm[1].replace(/&amp;/g, "&"));
  for (const c of cands) {
    if (!c || /^data:|^blob:|^about:/i.test(c.trim())) continue;
    let u;
    try { u = new URL(c.trim(), base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    u.protocol = "https:";
    const h = u.href;
    if (/\.svg(\?|$)/i.test(u.pathname) || IMG_JUNK_RE.test(u.pathname) || IMG_TRACKER_RE.test(h)) continue;
    return h;
  }
  return "";
}

/** A chart embedded as a frame, as a picture of it, or null. */
function chartFrame(el) {
  const src = el.getAttribute("src") || el.getAttribute("data-src") || "";
  let m = /^(?:https?:)?\/\/datawrapper\.dwcdn\.net\/([A-Za-z0-9]{5})(?:\/\d+)?/.exec(src);
  if (m) return `https://datawrapper.dwcdn.net/${m[1]}/full.png`;
  m = /flo\.uri\.sh\/(visualisation|story)\/(\d+)/.exec(src) ||
      /^(visualisation|story)\/(\d+)$/.exec(el.getAttribute("data-src") || "");
  if (m) return `https://public.flourish.studio/${m[1]}/${m[2]}/thumbnail`;
  return null;
}

function inJunkBox(el, stop) {
  for (let n = el, i = 0; n && n !== stop && i < 10; n = n.parentElement, i++) {
    const tag = n.tagName?.toLowerCase();
    if (["nav", "aside", "footer", "header", "form", "button"].includes(tag)) return true;
    // A picture that is a link to another page is a teaser for it.
    if (tag === "a") {
      const href = n.getAttribute("href") || "";
      if (href && !/\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(href) && !/^#/.test(href)) return true;
    }
    // Utility classes that carry values ("[--col-top-sidebar-xl:...]",
    // "lg:grid-cols-[1fr_300px]") describe layout, not what a box holds.
    const cls = `${n.getAttribute?.("class") || ""} ${n.getAttribute?.("id") || ""} ${n.getAttribute?.("data-component") || ""}`
      .split(/\s+/).filter(t => !/[\[\]:]/.test(t)).join(" ");
    if (cls.trim() && IMG_BOX_RE.test(cls)) return true;
  }
  return false;
}

const tooSmall = (img) => ["width", "height"].some(a => {
  const v = parseInt(img.getAttribute(a) || "", 10);
  return v > 0 && v < 200;
});

/** Whether a block sits in a caption or credit box (by real class names). */
function inCaptionBox(el) {
  for (let n = el, i = 0; n && i < 6; n = n.parentElement, i++) {
    const cls = (n.getAttribute?.("class") || "").split(/\s+/).filter(t => !/[\[\]:]/.test(t)).join(" ");
    if (/caption|credit/i.test(cls)) return true;
  }
  return false;
}

/**
 * Every picture in the page, in order, each with the text of the block before
 * it and after it: [{ src, text, before, after }].
 */
function pageFigures(root, base) {
  const out = [];
  const els = [...root.querySelectorAll("p, h2, h3, h4, blockquote, li, figure, img, iframe, .flourish-embed")];
  let last = "", pending = [];
  for (const el of els) {
    const tag = el.tagName.toLowerCase();
    const inFig = el.closest("figure");
    if (tag === "figure" || tag === "img" || tag === "iframe" || el.classList?.contains("flourish-embed")) {
      if (tag !== "figure" && inFig) continue;               // taken with its figure
      if (inJunkBox(el, root)) continue;
      const frame = tag === "figure" ? el.querySelector("iframe, .flourish-embed") : (tag === "img" ? null : el);
      const img = tag === "figure" ? el.querySelector("img") : tag === "img" ? el : null;
      let src = frame ? chartFrame(frame) : null;
      if (!src && img && !tooSmall(img)) {
        const label = `${img.getAttribute("class") || ""} ${img.getAttribute("alt") || ""} ${img.getAttribute("id") || ""}`;
        if (!IMG_JUNK_RE.test(label)) src = imageSrc(img, base);
      }
      if (!src) continue;
      // Screen-reader labels ("Image caption,") and placeholder frame titles.
      const cap = tag === "figure" ? imgClean(el.querySelector("figcaption")?.textContent).replace(/^(image caption|caption|image|photo)\s*[,:]\s*/i, "") : "";
      const alt = imgClean(img?.getAttribute("alt") || frame?.getAttribute("title") || frame?.getAttribute("aria-label") || "")
        .replace(/^(interactive|visual|embedded|flourish|datawrapper)\b.{0,40}\b(content|chart|graphic|visuali[sz]ation)$/i, "");
      const fig = { src, text: (cap || (alt.length >= 20 && !/\.(jpe?g|png|webp)$/i.test(alt) ? alt : "")).slice(0, 500), before: last, after: "" };
      out.push(fig); pending.push(fig);
      continue;
    }
    if (inFig) continue;                                      // a caption's own paragraphs
    const wrap = el.parentElement?.closest?.("blockquote, li");
    if (wrap) continue;
    const t = imgClean(el.textContent);
    if (t.length < 20) continue;
    // A caption set apart from its picture (NPR's) captions it; it is not
    // the text that follows.
    if (inCaptionBox(el)) {
      const f = pending[pending.length - 1];
      if (f && !f.text) f.text = t.slice(0, 500);
      continue;
    }
    for (const f of pending) f.after = t;
    pending = [];
    last = t;
  }
  return out;
}

/** Which of `paragraphs` holds a block of page text, by index, or -1. */
function paragraphHolding(keys, text, end) {
  const n = imgNorm(text);
  if (n.length < 12) return -1;
  // The whole block, or for a long one its opening and its close, in one
  // paragraph (which may hold several of the page's).
  const head = n.slice(0, 150), tail = n.slice(-150);
  const hits = keys.map((k, i) => k.includes(head) && k.includes(tail) ? i : -1).filter(i => i >= 0);
  if (hits.length) return end ? hits[hits.length - 1] : hits[0];
  // Reworded at the edges by the route that read it: its middle will do.
  const mid = n.slice(Math.floor(n.length / 2) - 40, Math.floor(n.length / 2) + 40);
  return n.length >= 120 ? keys.findIndex(k => k.includes(mid)) : -1;
}

/**
 * The paragraphs with the page's pictures placed between them. `hero` is the
 * picture shown above the headline, not repeated in the text.
 */
function withFigures(paragraphs, figures, hero) {
  if (!figures.length || !paragraphs.length) return paragraphs;
  if (paragraphs.some(p => p.tag === "img")) return paragraphs;    // already has them
  const keys = paragraphs.map(p => imgNorm(p.text));
  const seen = new Set(hero ? [imageKey(hero)] : []);
  const after = new Map();
  let placed = 0;
  for (const f of figures) {
    const k = imageKey(f.src);
    if (seen.has(k)) continue;
    const at = paragraphHolding(keys, f.before, true);
    if (at < 0) continue;
    // The block after the picture must be the story's too: what follows the
    // last paragraph is the page's, not the story's.
    const next = f.after ? paragraphHolding(keys, f.after, false) : -1;
    if (next < 0 || next < at) continue;
    seen.add(k);
    if (!after.has(at)) after.set(at, []);
    after.get(at).push({ tag: "img", src: f.src, text: f.text });
    if (++placed >= 40) break;
  }
  if (!placed) return paragraphs;
  const out = paragraphs.flatMap((p, i) => [p, ...(after.get(i) || [])]);
  // A caption the text route kept as a line of its own: beside its picture,
  // or anywhere at all when it repeats a caption word for word (the caption
  // may add a credit: "Teyana Taylor attends... (Cindy Ord, Getty Images)").
  const cap = (q) => q?.tag === "img" && q.text ? imgNorm(q.text) : null;
  const caps = out.map(cap).filter(Boolean);
  const bare = out.filter(q => q.tag === "img" && q.text).map(q => imgNorm(q.text.replace(/\s*\([^()]*\)\s*$/, "")));
  const repeats = (t) => bare.includes(t) || caps.some(c => c === t || t.length >= 30 && c.startsWith(t));
  return out.filter((p, i) => p.tag === "img" || !p.text ||
    !([out[i - 1], out[i + 1]].some(q => cap(q) && cap(q) === imgNorm(p.text)) || repeats(imgNorm(p.text))));
}

/**
 * Pictures in Jina's Markdown, each with the lines around it: a picture alone
 * on its line, or one that is a link to its own larger version.
 */
function markdownFigures(md) {
  const lines = String(md || "").split("\n");
  const out = [];
  let last = "", pending = [];
  const IMG = /^\s*(?:\[\s*)?!\[([^\]]*)\]\((https?:\/\/[^)\s]+)(?:\s+"[^"]*")?\)(?:\]\((https?:\/\/[^)\s]+)\))?\s*$/;
  for (const line of lines) {
    const m = IMG.exec(line);
    if (m) {
      const [, alt, raw, link] = m;
      if (link && !/\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(link) && imageKey(link) !== imageKey(raw)) continue;
      let src = "";
      try { const u = new URL(raw); u.protocol = "https:"; src = u.href; } catch {}
      if (!src || /\.svg(\?|$)/i.test(src) || IMG_TRACKER_RE.test(src) || IMG_JUNK_RE.test(new URL(src).pathname) || IMG_JUNK_RE.test(alt)) continue;
      const a = imgClean(alt.replace(/^image\s*\d*\s*:?\s*/i, ""));
      const fig = { src, text: a.length >= 20 ? a.slice(0, 500) : "", before: last, after: "" };
      out.push(fig); pending.push(fig);
      continue;
    }
    const t = imgClean(line.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_#>`]/g, ""));
    if (t.length < 20) continue;
    for (const f of pending) f.after = t;
    pending = [];
    last = t;
  }
  return out;
}
/**
 * An MSN story's body with its pictures in it. MSN's body names each picture
 * by id (<img data-document-id="cms/api/amp/image/AA…">); the address and
 * caption are in the story's imageResources.
 */
function msnBodyWithPictures(story) {
  const res = new Map((story?.imageResources || []).map(r => [r.cmsId, r]));
  const esc = (t) => String(t || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  return String(story?.body || "").replace(/<img\b[^>]*data-document-id="(cms\/api\/amp\/image\/(AA[0-9A-Za-z]+))"[^>]*>/g, (_, cms, id) => {
    const r = res.get(cms) || {};
    const src = /^https:\/\//.test(r.url || "") ? r.url : `https://img-s-msn-com.akamaized.net/tenant/amp/entityid/${id}.img`;
    // The caption, unless it only repeats the headline; then the credit.
    const cap = [r.caption && r.caption !== story.title && r.caption !== r.title ? r.caption : "", r.attribution ? `(${r.attribution})` : ""]
      .filter(Boolean).join(" ");
    return `<figure><img src="${esc(src)}" width="${Number(r.width) || 1280}">${cap ? `<figcaption>${esc(cap)}</figcaption>` : ""}</figure>`;
  });
}
// ── shared with index.html: end ──

export { msnBodyWithPictures, imageKey, largestInSrcset, imageSrc, chartFrame, pageFigures, withFigures, markdownFigures };
