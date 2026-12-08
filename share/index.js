// Link previews for shared stories.
//
// Messages, Slack, WhatsApp, Discord and the rest build a link's preview
// from its og: tags without running any script, and the app is one static
// page, so every link to it previewed the same. A story shared from Daylight
// is a link here instead:
//
//   https://<this worker>/<id>?u=<article URL>
//
// where <id> names the story as the feed build does (scripts/cards.mjs). The
// answer is a page whose tags carry the story's headline and its card (the
// story's photo with the headline over it and the Daylight mark in the
// corner), and which sends a person straight on to the story in Daylight.
//
// A story no longer in the feed, or never in it, still previews: with the
// publisher's own headline and photo when its page gives them, else as
// Daylight. Wherever the link leads, it is always into Daylight's reader, so
// this cannot be used to send anyone anywhere else.

const CRAWLER_TTL = 600;          // story details: a build lands every 30 minutes
const CARD_TTL = 7 * 86400;       // a card never changes once drawn

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function validLink(raw) {
  try {
    const u = new URL(raw);
    return /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u.href : null;
  } catch { return null; }
}

async function cached(request, ttl, make) {
  const cache = caches.default;
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await make();
  if (res.ok) {
    const copy = new Response(res.clone().body, res);
    copy.headers.set("Cache-Control", `public, max-age=${ttl}`);
    await cache.put(request, copy);
  }
  return res;
}

async function storyDetails(env, id) {
  try {
    const r = await fetch(`${env.DATA_URL}/s/${id}.json`, { cf: { cacheTtl: CRAWLER_TTL } });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

// The publisher's own tags, for a story the build never drew.
async function publisherTags(link) {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(link, { signal: ctl.signal, redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; DaylightPreview/1.0)", Accept: "text/html" } });
    clearTimeout(timer);
    if (!r.ok || !/text\/html/.test(r.headers.get("content-type") || "")) return null;
    const html = (await r.text()).slice(0, 300000);
    const tag = (p) => html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]+content=["']([^"']+)`, "i"))?.[1]
      || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${p}["']`, "i"))?.[1];
    const decode = (s) => s && s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    const t = decode(tag("og:title") || tag("twitter:title") || html.match(/<title[^>]*>([^<]+)/i)?.[1]);
    if (!t) return null;
    return { t: t.trim().slice(0, 200), d: decode(tag("og:description") || tag("description") || "")?.slice(0, 220),
      o: decode(tag("og:site_name") || "") || new URL(link).hostname.replace(/^www\./, ""), img: validLink(tag("og:image") || tag("twitter:image")) };
  } catch { return null; }
}

function page({ origin, url, app, title, desc, outlet, image, imageAlt, large }) {
  const read = `${app}?read=${encodeURIComponent(url)}`;
  const full = outlet ? `${title} · ${outlet}` : title;
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(full)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Daylight">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc || (outlet ? `From ${outlet}, in Daylight` : "Read it in Daylight"))}">
<meta property="og:url" content="${esc(origin)}">
<meta property="og:image" content="${esc(image)}">
${large ? `<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n` : ""}<meta property="og:image:alt" content="${esc(imageAlt)}">
<meta name="twitter:card" content="${large ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:image" content="${esc(image)}">
<meta name="theme-color" content="#f4eddd">
<meta http-equiv="refresh" content="0; url=${esc(read)}">
<link rel="canonical" href="${esc(read)}">
<style>body{font:17px/1.5 Georgia,serif;background:#f4eddd;color:#2b2723;display:grid;place-items:center;min-height:90vh;margin:0;padding:24px;text-align:center}a{color:#2f5aa8}</style>
</head><body>
<p><a href="${esc(read)}">${esc(title)}</a><br><small>Opening in Daylight…</small></p>
<script>location.replace(${JSON.stringify(read).replace(/</g, "\\u003c")})</script>
</body></html>`;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const app = env.APP_URL || "https://david0524.github.io/daylight/";
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("method not allowed", { status: 405 });

    const card = url.pathname.match(/^\/card\/([0-9a-f]{16}|daylight)\.jpg$/);
    if (card) {
      return cached(new Request(url.origin + url.pathname), CARD_TTL, async () => {
        const r = await fetch(`${env.DATA_URL}/card/${card[1]}.jpg`);
        if (!r.ok) return Response.redirect(`${url.origin}/card/daylight.jpg`, 302);
        return new Response(r.body, { headers: { "Content-Type": "image/jpeg" } });
      });
    }

    const story = url.pathname.match(/^\/([0-9a-f]{16})$/);
    if (!story) return Response.redirect(app, 302);
    const id = story[1];
    const given = validLink(url.searchParams.get("u"));

    const key = new Request(`${url.origin}/${id}?u=${encodeURIComponent(given || "")}`);
    return cached(key, CRAWLER_TTL, async () => {
      const s = await storyDetails(env, id);
      let fields;
      if (s?.u && validLink(s.u)) {
        fields = { url: s.u, title: s.t, desc: s.d, outlet: s.o,
          image: s.c ? `${url.origin}/card/${id}.jpg` : `${url.origin}/card/daylight.jpg`, large: true };
      } else if (given) {
        const p = await publisherTags(given);
        fields = p
          ? { url: given, title: p.t, desc: p.d, outlet: p.o, image: p.img || `${url.origin}/card/daylight.jpg`, large: true }
          : { url: given, title: "A story shared from Daylight", desc: new URL(given).hostname.replace(/^www\./, ""),
              outlet: "", image: `${url.origin}/card/daylight.jpg`, large: true };
      } else {
        return Response.redirect(app, 302);
      }
      const html = page({ origin: url.origin + url.pathname, app, imageAlt: fields.title, ...fields });
      return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    });
  },
};
