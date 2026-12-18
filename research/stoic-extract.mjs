// Builds paper/stoic.json, the Stoic passages the morning paper's Almanac
// prints one of each day. Run once by hand; the output is committed.
//
//   node research/stoic-extract.mjs <pg15877.txt> <pg10661.txt> > paper/stoic.json
//
// Sources, both public domain and both George Long's translations, from
// Project Gutenberg, so every passage is the translator's own words rather
// than a quotation remembered or paraphrased:
//   · #15877  Thoughts of Marcus Aurelius Antoninus (the Meditations)
//   · #10661  A Selection from the Discourses of Epictetus with the Encheiridion
//             (only the Encheiridion is used: it is numbered and self-contained)
//
// Passages too short to stand alone or too long for a page are left out, as
// are the first book of the Meditations (debts to teachers, not counsel) and
// anything that leans on a footnote to make sense.
import { readFileSync } from "node:fs";

const [medPath, epiPath] = process.argv.slice(2);
const read = (p) => readFileSync(p, "utf8").replace(/\r\n?/g, "\n");
const ROMAN = (s) => {
  const v = { I: 1, V: 5, X: 10, L: 50, C: 100 };
  let n = 0;
  for (let i = 0; i < s.length; i++) n += v[s[i]] < (v[s[i + 1]] || 0) ? -v[s[i]] : v[s[i]];
  return n;
};

// Long's notes are indented blocks under the passage; his markers are [A]..[F].
function clean(lines) {
  const out = [];
  let inNote = false;
  for (const line of lines) {
    if (/^\s{3,}\[[A-Z]\]/.test(line)) { inNote = true; continue; }
    if (inNote && (/^\s{3,}\S/.test(line) || !line.trim())) { if (!line.trim()) inNote = false; continue; }
    inNote = false;
    out.push(line);
  }
  return out.join("\n")
    .replace(/\[[A-Z]\]/g, "")
    .split(/\n\s*\n/)
    .map(p => p.replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map(p => p
      // Greek glosses after a word, "opinion ([Greek: hupolaepsis])", are left out.
      .replace(/\s*\(\[Greek:[^\]]*\]\)/g, "").replace(/\s*\[Greek:[^\]]*\]/g, "")
      // Long marks words he supplied in square brackets; print them plainly.
      .replace(/\[([^\]]+)\]/g, "$1")
      .replace(/_([^_]+)_/g, "$1")
      .replace(/\s+([,.;:])/g, "$1"));
}

function meditations(text) {
  const body = text.slice(text.indexOf("\n\n\nI.\n"), text.indexOf("\nINDEXES."));
  const lines = body.split("\n");
  const passages = [];
  let book = 0, num = 0, buf = [];
  const flush = () => {
    if (book > 1 && buf.length) passages.push({ book, num, paras: clean(buf) });
    buf = [];
  };
  for (const line of lines) {
    const head = line.match(/^([IVX]+)\.\s*$/);
    if (head) { flush(); book = ROMAN(head[1]); num = 1; continue; }
    const sec = line.match(/^(\d+)\. (.*)$/);
    if (sec && book && Number(sec[1]) === num + 1) { flush(); num = Number(sec[1]); buf.push(sec[2]); continue; }
    buf.push(line);
  }
  flush();
  return passages.map(p => ({
    text: p.paras.join("\n\n"),
    work: "Meditations",
    where: `Book ${toRoman(p.book)}, ${p.num}`,
    author: "Marcus Aurelius",
  }));
}

function encheiridion(text) {
  const start = text.lastIndexOf("THE ENCHEIRIDION, OR MANUAL.");
  const body = text.slice(start, text.indexOf("*** END OF THE PROJECT"));
  const parts = body.split(/\n([IVXLC]+)\.\n/);
  const out = [];
  for (let i = 1; i < parts.length; i += 2) {
    const paras = clean(parts[i + 1].split("\n"));
    out.push({ text: paras.join("\n\n"), work: "Encheiridion", where: `${ROMAN(parts[i])}`, author: "Epictetus" });
  }
  return out;
}

function toRoman(n) {
  return [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]].reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, "");
}

const words = (t) => t.split(/\s+/).length;
const keep = (p) => {
  const w = words(p.text);
  return w >= 25 && w <= 240
    // Not a note on a manuscript, nor a passage that is mostly a quotation.
    && !/\b(corrupt|the text|MSS?\.|Gataker|Schultz|Casaubon)\b/.test(p.text)
    && !/^["“]/.test(p.text)
    && !/See (the )?(note|Life)/.test(p.text);
};

const all = [
  ...meditations(read(medPath)),
  ...encheiridion(read(epiPath)),
].filter(keep);

process.stdout.write(JSON.stringify({
  translator: "George Long",
  source: "Project Gutenberg #15877 and #10661 (public domain)",
  passages: all,
}, null, 0).replace(/\},\{/g, "},\n{") + "\n");
console.error(`${all.length} passages`);
