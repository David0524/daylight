// 100 Years Ago Today: headlines and decks read from a page's OCR.
import { parseAlto, tidy } from "../scripts/century.mjs";
let fails = 0, passes = 0;
const check = (name, ok) => { if (ok) passes++; else { fails++; console.log("FAIL", name); } };

const S = (t, wc = 0.95) => `<String CONTENT="${t}" WC="${wc}"/>`;
const line = (y, h, words, wc) => `<TextLine HPOS="100" VPOS="${y}" WIDTH="2000" HEIGHT="${h}">${words.split(" ").map(w => S(w, wc)).join("")}</TextLine>`;
const block = (x, y, lines) => `<TextBlock HPOS="${x}" VPOS="${y}" WIDTH="2400" HEIGHT="9000">${lines.join("")}</TextBlock>`;
const body = (y0, n) => Array.from({ length: n }, (_, i) => line(y0 + i * 110, 100, "the quick brown fox jumps over"));
const alto = `<alto><Layout><Page WIDTH="20000" HEIGHT="26000">
  ${block(100, 900, [line(900, 1300, "The Evening Star.", 0.4)])}
  ${block(100, 3000, [line(3000, 420, "TEN NEW CRUISERS"), line(3450, 420, "ASKED WHILE THREE"), line(3900, 420, "STILL AWAIT FUNDS"),
    line(4400, 180, "Butler Bill, Approved by"), line(4600, 180, "President, Is Seen as"), line(4800, 160, "Compromise Plan."),
    line(5000, 160, "OPPONENTS OF MEASURE"), ...body(5300, 30)])}
  ${block(3000, 3000, [line(3000, 280, "FALL-DOHENY JUROR REVEALS"), line(3300, 270, "Majority Convinced From First That"),
    line(3600, 260, "Loan Was Friendly Matter."), ...body(3900, 30)])}
  ${block(6000, 3000, [line(3000, 420, "XQZ JJJ", 0.3), ...body(3500, 30)])}
  ${block(100, 9000, [line(9000, 420, "BANDIT SLAIN AND"), line(9450, 420, "ROBBED IN HOLDUPS"), ...body(9900, 30)])}
</Page></Layout></alto>`;

const r = parseAlto(alto);
const heads = r.heads.map(h => h.head);
check("the big headlines are read", heads.includes("TEN NEW CRUISERS ASKED WHILE THREE STILL AWAIT FUNDS") && heads.includes("BANDIT SLAIN AND ROBBED IN HOLDUPS"));
check("the nameplate is not a headline", !heads.some(h => /Evening Star/.test(h)));
check("unreadable type is left out", !heads.some(h => /XQZ/.test(h)));
const cru = r.heads.find(h => /CRUISERS/.test(h.head));
check("the deck under it, up to its full stop", cru?.deck === "Butler Bill, Approved by President, Is Seen as Compromise Plan.");
const fall = r.heads.find(h => /FALL-DOHENY/.test(h.head));
check("a headline ends where its capitals do", fall?.head === "FALL-DOHENY JUROR REVEALS" && /^Majority Convinced/.test(fall.deck));
check("biggest type first", r.heads[0].size >= 3 && /CRUISERS/.test(r.heads[0].head));
check("a story's box ends above the next headline in its column", cru && cru.box[1] + cru.box[3] < 9000 / 26000 + 0.01);
check("boxes are fractions of the page", r.heads.every(h => h.box.every(v => v >= 0 && v <= 1)));

check("tidy: dollars", tidy("Grocers Lose S3OO") === "Grocers Lose $300" && tidy("SIOO,OOO Loan") === "$100,000 Loan");
check("tidy: TD is TO", tidy("WANTS TD STEP DOWN") === "WANTS TO STEP DOWN");
check("tidy: stray marks and broken sums", tidy("ACTION ' DUE") === "ACTION DUE" && tidy("$25,-000,000") === "$25,000,000" && tidy("Measure.Back") === "Measure. Back");
check("tidy: leaves real words alone", tidy("BILL OFFERED IN HOUSE") === "BILL OFFERED IN HOUSE" && tidy("ST. ELIZABETH’S") === "ST. ELIZABETH’S");
console.log(`${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
