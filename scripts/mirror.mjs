/**
 * The paper's own copies of its pictures, for the page turn.
 *
 * A page is turned on the phone's graphics chip, from a picture of the page
 * (see TURN and SNAP in index.html). A picture may go into that only if its
 * server lets other sites read it (CORS); many news and comics servers
 * don't. So the build keeps a copy of each picture whose server refuses,
 * shrunk to the size the paper prints it, on the data branch (which lets
 * anyone read it), and mirror.json says which copy is which picture.
 *
 * Pictures are matched by imageKey (scripts/images.mjs, also in the page),
 * the name a picture goes by whatever size its server is asked for, so a
 * picture the page asks for larger still finds its copy.
 *
 *   node scripts/mirror.mjs dist        (also run by build-feed.mjs)
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { imageKey } from "./images.mjs";

const ORIGIN = "https://david0524.github.io";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const FIELDS = /^(image|img|src|full|thumbnail|thumb|poster)$/i;

/** The name both the build and the page give a picture. */
export function mirrorKey(src) {
  try { const u = new URL(src); return `${u.host}|${imageKey(src)}`; } catch { return null; }
}

/** Every picture address in some data, by the fields pictures go in. */
export function pictures(data, out = new Set()) {
  const walk = (o, k) => {
    if (typeof o === "string") { if (FIELDS.test(k || "") && /^https?:\/\//.test(o)) out.add(o); }
    else if (Array.isArray(o)) for (const v of o) walk(v, k);
    else if (o && typeof o === "object") for (const [kk, v] of Object.entries(o)) walk(v, kk);
  };
  walk(data);
  return out;
}

/** Whether a page on the paper's own site may read a response. */
export const readable = (headers) => {
  const a = headers.get("access-control-allow-origin");
  return a === "*" || a === ORIGIN;
};

export async function buildMirror(dir, { log = console.log, max = 1500, workers = 10, ms = 15000 } = {}) {
  let sharp;
  try { sharp = (await import("sharp")).default; } catch { log("mirror: sharp is not installed; no copies made"); return null; }
  const urls = new Set();
  for (const f of ["paper.json", "feed.json", "articles.json"]) {
    const p = join(dir, f);
    if (existsSync(p)) { try { pictures(JSON.parse(readFileSync(p, "utf8")), urls); } catch {} }
  }
  // One per picture, whatever sizes it is asked for in.
  const byKey = new Map();
  for (const u of urls) { const k = mirrorKey(u); if (k && !byKey.has(k)) byKey.set(k, u); }
  const todo = [...byKey].slice(0, max);
  mkdirSync(join(dir, "m"), { recursive: true });
  const map = {};
  let open = 0, copied = 0, failed = 0;
  const one = async ([key, url]) => {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "image/avif,image/webp,image/*,*/*;q=0.8", Origin: ORIGIN }, redirect: "follow", signal: AbortSignal.timeout(ms) });
      if (!r.ok) { failed++; return; }
      if (readable(r.headers)) { open++; await r.body?.cancel(); return; }
      const buf = Buffer.from(await r.arrayBuffer());
      const jpg = await sharp(buf, { animated: false }).rotate().flatten({ background: "#ffffff" })
        .resize({ width: 900, height: 1400, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 74, mozjpeg: true }).toBuffer();
      const name = `m/${createHash("sha1").update(key).digest("hex").slice(0, 16)}.jpg`;
      writeFileSync(join(dir, name), jpg);
      map[key] = name;
      copied++;
    } catch { failed++; }
  };
  const q = [...todo];
  await Promise.all(Array.from({ length: workers }, async () => { while (q.length) await one(q.shift()); }));
  writeFileSync(join(dir, "mirror.json"), JSON.stringify(map));
  log(`mirror: ${copied} pictures copied, ${open} readable where they are, ${failed} unreachable (of ${byKey.size})`);
  return map;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  await buildMirror(process.argv[2] || "dist");
}
