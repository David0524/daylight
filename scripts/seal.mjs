/**
 * Sealed article text: AES-GCM under a key derived from a passphrase.
 *
 * The data branch is public. Text read from a web archive, or from a partner
 * page that marks its copy subscriber-only, is published sealed: the build
 * holds the passphrase as the SEAL_KEY secret, and the page opens the text
 * with the same passphrase, entered once under Saved › Reading sources. Anyone
 * else reading the data branch sees the headline and metadata (which the feed
 * shows anyway) but not the article.
 *
 * index.html carries the same derivation (SEAL_SALT, SEAL_ROUNDS); change both
 * together or every sealed article becomes unreadable.
 */
const SEAL_SALT = "daylight-seal-v1";
const SEAL_ROUNDS = 150000;
const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const b64 = (bytes) => Buffer.from(bytes).toString("base64");
const unb64 = (s) => new Uint8Array(Buffer.from(s, "base64"));

/** An AES-GCM key from the passphrase, or null without one. */
export async function sealKey(pass) {
  if (!pass) return null;
  const base = await subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey({ name: "PBKDF2", salt: enc.encode(SEAL_SALT), iterations: SEAL_ROUNDS, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** The entry with its paragraphs replaced by `sealed`. */
export async function seal(entry, key) {
  const { paragraphs, ...rest } = entry;
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(paragraphs)));
  return { ...rest, sealed: { v: 1, iv: b64(iv), ct: b64(new Uint8Array(ct)) } };
}

/** The entry with its paragraphs restored, or null if the key does not open it. */
export async function unseal(entry, key) {
  if (!key || entry?.sealed?.v !== 1) return null;
  try {
    const pt = await subtle.decrypt({ name: "AES-GCM", iv: unb64(entry.sealed.iv) }, key, unb64(entry.sealed.ct));
    const { sealed, ...rest } = entry;
    return { ...rest, paragraphs: JSON.parse(new TextDecoder().decode(pt)) };
  } catch { return null; }
}
