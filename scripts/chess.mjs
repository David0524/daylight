/**
 * Just enough chess for a printed puzzle: read a FEN, play UCI moves on it,
 * and write each move in standard notation (Nf3, exd5, O-O, e8=Q+) with the
 * board after it. No search and no full legality: Lichess has already
 * checked the moves. Attack detection gives the check marks; the last move
 * of a mating puzzle is marked mate by the caller.
 */

const FILES = "abcdefgh";
const sq = (s) => ({ f: FILES.indexOf(s[0]), r: Number(s[1]) - 1 });
const name = (f, r) => FILES[f] + (r + 1);

export function parseFen(fen) {
  const [placement, turn, castling = "-", ep = "-"] = fen.trim().split(/\s+/);
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));   // board[r][f]
  placement.split("/").forEach((row, i) => {
    let f = 0;
    for (const c of row) {
      if (/\d/.test(c)) f += Number(c);
      else board[7 - i][f++] = c;
    }
  });
  return { board, turn, castling, ep };
}

export function toFen(pos) {
  const rows = [];
  for (let r = 7; r >= 0; r--) {
    let row = "", gap = 0;
    for (let f = 0; f < 8; f++) {
      const p = pos.board[r][f];
      if (!p) { gap++; continue; }
      if (gap) { row += gap; gap = 0; }
      row += p;
    }
    rows.push(row + (gap || ""));
  }
  return `${rows.join("/")} ${pos.turn} ${pos.castling || "-"} ${pos.ep || "-"} 0 1`;
}

const white = (p) => p === p.toUpperCase();
const clone = (pos) => ({ ...pos, board: pos.board.map(r => r.slice()) });

/** Can the piece on (f, r) reach (tf, tr), ignoring pins? */
function reaches(board, f, r, tf, tr) {
  const p = board[r][f];
  if (!p) return false;
  const k = p.toLowerCase(), df = tf - f, dr = tr - r;
  const clear = (sf, sr) => {
    for (let x = f + sf, y = r + sr; x !== tf || y !== tr; x += sf, y += sr) if (board[y][x]) return false;
    return true;
  };
  if (k === "n") return (Math.abs(df) === 1 && Math.abs(dr) === 2) || (Math.abs(df) === 2 && Math.abs(dr) === 1);
  if (k === "k") return Math.max(Math.abs(df), Math.abs(dr)) === 1;
  if (k === "p") { const dir = white(p) ? 1 : -1; return dr === dir && Math.abs(df) === 1; }   // attacks only
  const straight = df === 0 || dr === 0, diag = Math.abs(df) === Math.abs(dr);
  if ((k === "r" && !straight) || (k === "b" && !diag) || (k === "q" && !straight && !diag) || (!df && !dr)) return false;
  return clear(Math.sign(df), Math.sign(dr));
}

function inCheck(board, whiteKing) {
  let kf = -1, kr = -1;
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) if (board[r][f] === (whiteKing ? "K" : "k")) { kf = f; kr = r; }
  if (kf < 0) return false;
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const p = board[r][f];
    if (p && white(p) !== whiteKing && reaches(board, f, r, kf, kr)) return true;
  }
  return false;
}

/** Play one UCI move: the new position and the move in standard notation. */
export function play(pos, uci) {
  const from = sq(uci.slice(0, 2)), to = sq(uci.slice(2, 4)), promo = uci[4];
  const b = pos.board, p = b[from.r][from.f];
  if (!p) throw new Error(`no piece on ${uci.slice(0, 2)}`);
  const k = p.toLowerCase(), target = b[to.r][to.f];
  const enPassant = k === "p" && from.f !== to.f && !target;
  const capture = !!target || enPassant;
  let san;
  if (k === "k" && Math.abs(to.f - from.f) === 2) san = to.f > from.f ? "O-O" : "O-O-O";
  else if (k === "p") san = (capture ? FILES[from.f] + "x" : "") + name(to.f, to.r) + (promo ? "=" + promo.toUpperCase() : "");
  else {
    // Another piece of the same kind that could also go there: say which.
    const rivals = [];
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++)
      if ((f !== from.f || r !== from.r) && b[r][f] === p && reaches(b, f, r, to.f, to.r)) rivals.push({ f, r });
    let dis = "";
    if (rivals.length) {
      if (!rivals.some(x => x.f === from.f)) dis = FILES[from.f];
      else if (!rivals.some(x => x.r === from.r)) dis = String(from.r + 1);
      else dis = name(from.f, from.r);
    }
    san = k.toUpperCase() + dis + (capture ? "x" : "") + name(to.f, to.r);
  }

  const next = clone(pos), nb = next.board;
  nb[to.r][to.f] = promo ? (white(p) ? promo.toUpperCase() : promo) : p;
  nb[from.r][from.f] = null;
  if (enPassant) nb[from.r][to.f] = null;
  if (san.startsWith("O-O")) {
    const rf = to.f > from.f ? 7 : 0, nf = to.f > from.f ? 5 : 3;
    nb[from.r][nf] = nb[from.r][rf]; nb[from.r][rf] = null;
  }
  next.turn = pos.turn === "w" ? "b" : "w";
  next.ep = k === "p" && Math.abs(to.r - from.r) === 2 ? name(from.f, (from.r + to.r) / 2) : "-";
  if (inCheck(nb, next.turn === "w")) san += "+";
  return { pos: next, san };
}

/**
 * A Lichess puzzle as the paper prints it: the position to solve (after the
 * opponent's last move), who is to play, and the answer move by move.
 */
export function puzzleLine(fen, solution, { mate = false } = {}) {
  let pos = parseFen(fen);
  const steps = [];
  for (const uci of solution) {
    const { pos: next, san } = play(pos, uci);
    steps.push({ uci, san, fen: toFen(next) });
    pos = next;
  }
  if (mate && steps.length) steps.at(-1).san = steps.at(-1).san.replace(/\+?$/, "#");
  return { toPlay: parseFen(fen).turn === "w" ? "white" : "black", steps };
}
