// A Reuters story's full text from radio stations that run the Reuters wire
// on their own WordPress sites (KFGO Fargo, WSAU Wausau). Their REST API
// answers servers and carries each story's whole body, credited "(Reuters)".
// Reuters' own pages refuse cloud servers, so this is how a pasted Reuters
// link reads in full.

const STATIONS = ["https://kfgo.com", "https://wsau.com"];
const STOP = new Set("a an and the of to in on for at by with from as is are was were be after over into its it that this says say said us new".split(" "));

const words = (s) => String(s || "").toLowerCase()
  .replace(/&#8217;|&#8216;|’|‘|'/g, "").replace(/&[#a-z0-9]+;/g, " ")
  .split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w));

function overlap(a, b) {
  const A = new Set(words(a)), B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}

// "/world/us/us-judge-strikes-down-trump-policy-2026-12-18/" → title words and date.
export function reutersSlug(url) {
  const path = new URL(url).pathname.replace(/\/+$/, "");
  const last = path.split("/").pop() || "";
  const m = last.match(/^(.*?)-(\d{4}-\d{2}-\d{2})$/);
  const slug = (m ? m[1] : last).replace(/-idUS[A-Z0-9]+$/i, "");
  return { title: slug.replace(/-/g, " "), date: m ? m[2] : "" };
}

async function search(station, q, after) {
  const u = new URL(`${station}/wp-json/wp/v2/posts`);
  u.searchParams.set("search", q);
  u.searchParams.set("after", after);
  u.searchParams.set("per_page", "8");
  u.searchParams.set("_fields", "title,link,date,content");
  const r = await fetch(u, { headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; DaylightReader/1.0)" } });
  if (!r.ok) return [];
  const list = await r.json().catch(() => []);
  return Array.isArray(list) ? list : [];
}

export async function findWireCopy(url, hint = "") {
  const { title: slugTitle, date } = reutersSlug(url);
  const title = hint || slugTitle;
  const ws = words(title);
  if (ws.length < 3) return null;
  // The four longest words find the story; the date keeps old stories out.
  const q = [...ws].sort((a, b) => b.length - a.length).slice(0, 4).join(" ");
  const base = date ? new Date(`${date}T00:00:00Z`) : new Date();
  const after = new Date(base.getTime() - 3 * 864e5).toISOString().slice(0, 19);
  const lists = await Promise.all(STATIONS.map(s => search(s, q, after).catch(() => [])));
  let best = null;
  for (const post of lists.flat()) {
    const html = post?.content?.rendered || "";
    if (!/\(Reuters\)/.test(html)) continue;
    const score = overlap(title, post?.title?.rendered);
    const size = html.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
    if (score < 0.6 || size < 80) continue;
    if (!best || score > best.score || (score === best.score && size > best.size)) best = { score, size, post };
  }
  if (!best) return null;
  const station = new URL(best.post.link).hostname.replace(/^www\./, "");
  const clean = (s) => s.replace(/&#8217;/g, "’").replace(/&#8216;/g, "‘").replace(/&#8220;/g, "“").replace(/&#8221;/g, "”").replace(/&#8211;/g, "–").replace(/&#038;|&amp;/g, "&");
  return {
    html: best.post.content.rendered,
    title: clean(best.post.title.rendered),
    via: `wire:${station}`,
    published: best.post.date,
  };
}
