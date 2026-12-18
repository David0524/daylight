// The morning paper's build side: image sizes read from file headers, and
// Merriam-Webster's word of the day parsed from its feed.
import assert from "node:assert/strict";
import { imageSize, parseWords } from "../scripts/paper.mjs";

// PNG: 740 x 300
const png = Buffer.alloc(32);
Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
png.writeUInt32BE(740, 16); png.writeUInt32BE(300, 20);
assert.deepEqual(imageSize(png), { w: 740, h: 300 });

// GIF: 640 x 200
const gif = Buffer.alloc(32); gif.write("GIF89a", 0, "ascii"); gif.writeUInt16LE(640, 6); gif.writeUInt16LE(200, 8);
assert.deepEqual(imageSize(gif), { w: 640, h: 200 });

// JPEG: an APP0 segment, then SOF0 with 480 x 1200 (height first)
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0xb0, 0x01, 0xe0, 0x03, 0, 0, 0, 0, 0, 0, 0, 0]);
assert.deepEqual(imageSize(jpg), { w: 480, h: 1200 });

// WebP (VP8X): 684 x 770
const webp = Buffer.alloc(32); webp.write("RIFF", 0, "ascii"); webp.write("WEBP", 8, "ascii"); webp.write("VP8X", 12, "ascii");
webp.writeUIntLE(683, 24, 3); webp.writeUIntLE(769, 27, 3);
assert.deepEqual(imageSize(webp), { w: 684, h: 770 });
assert.equal(imageSize(Buffer.from("not an image at all, plainly")), null);

const feed = `<rss><channel><item><title><![CDATA[telegenic]]></title>
<link><![CDATA[https://www.merriam-webster.com/word-of-the-day/telegenic-2026-12-17]]></link>
<description><![CDATA[<font size="-1"><p><strong><font color="#000066">Merriam-Webster's Word of the Day for December 17, 2026 is:</font></strong></p>
<p><strong>telegenic</strong> &#149; \\tel-uh-JEN-ik\\&nbsp; &#149; <em>adjective</em><br />
<p>Someone or something described as <em>telegenic</em> is well-suited to the medium of television.</p>
<p>// Her favorite actor is so <em>telegenic</em> that he can make a bad series enjoyable.</p>
<p><a href="https://www.merriam-webster.com/dictionary/telegenic">See the entry ></a></p></p>
<p><strong>Examples:</strong><br /><p>"A telegenic host." — Someone, <em>A Paper</em>, 1 Dec. 2026</p></p>
<p><strong>Did you know?</strong><br /><p>Telegenic debuted in the 1930s.</p></p></font>]]></description>
<pubDate>Thu, 17 Dec 2026 00:00:01 -0500</pubDate><merriam:shortdef><![CDATA[tending to look good on television]]></merriam:shortdef></item></channel></rss>`;
const [w] = parseWords(feed);
assert.equal(w.word, "telegenic");
assert.equal(w.date, "2026-12-17");
assert.equal(w.say, "tel-uh-JEN-ik");
assert.equal(w.pos, "adjective");
assert.equal(w.def, "Someone or something described as telegenic is well-suited to the medium of television.");
assert.equal(w.usage, "Her favorite actor is so telegenic that he can make a bad series enjoyable.");
assert.match(w.example, /^"A telegenic host\."/);
assert.equal(w.didYouKnow, "Telegenic debuted in the 1930s.");
assert.equal(w.short, "tending to look good on television");

console.log("paper: ok");
