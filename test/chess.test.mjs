// The chess helper that writes a Lichess puzzle's answer for the paper.
import { puzzleLine, parseFen, toFen } from "../scripts/chess.mjs";
let fails = 0, passes = 0;
const check = (name, ok) => { if (ok) passes++; else { fails++; console.log("FAIL", name); } };
const san = (fen, moves, o) => puzzleLine(fen, moves, o).steps.map(s => s.san).join(" ");

check("a real puzzle: captures, check", san("1rb4r/2k3bp/2pn2p1/p4p2/2B1p3/N3BP2/PP4PP/1R1R2K1 w - - 0 1", ["d1d6", "c7d6", "e3f4", "d6e7", "f4b8"]) === "Rxd6 Kxd6 Bf4+ Ke7 Bxb8");
check("mate is marked mate", san("r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 0 1", ["f3f7"], { mate: true }) === "Qxf7#");
check("castling both ways", san("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", ["e1g1", "e8c8"]) === "O-O O-O-O");
check("which rook: by file", san("4k3/8/8/8/8/8/8/R6R w - - 0 1", ["a1d1"]) === "Rad1");
check("which rook: by rank", san("4k3/8/8/8/R7/8/8/R6K w - - 0 1", ["a1a2"]) === "R1a2");
check("no need to say which", san("4k3/8/8/8/8/8/8/R3K2R w - - 0 1", ["a1d1"]) === "Rd1");
check("promotion with check", san("4k3/P7/8/8/8/8/8/4K3 w - - 0 1", ["a7a8q"]) === "a8=Q+");
check("en passant", san("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", ["e5d6"]) === "exd6");
check("en passant takes the pawn", toFen(parseFen(puzzleLine("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", ["e5d6"]).steps[0].fen)).startsWith("4k3/8/3P4/8/8/8/8/4K3 b"));
check("black to play", puzzleLine("4k3/8/8/8/8/8/8/4K2R b - - 0 1", ["e8d7"]).toPlay === "black");
console.log(`${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
