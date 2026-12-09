import { Chess, type Square } from "chess.js";
import { useMemo, useState } from "react";
import { Chessboard } from "react-chessboard";

const PIECES = ["wK", "wQ", "wR", "wB", "wN", "wP", "bK", "bQ", "bR", "bB", "bN", "bP"];
// Piece art: cburnett set (GPLv2+), see THIRD_PARTY_NOTICES.md
const pieces = Object.fromEntries(
  PIECES.map((p) => [p, () => <img src={`/pieces/${p}.svg`} alt="" draggable={false} style={{ width: "100%", height: "100%" }} />]),
);

const LIGHT = "#dfe7dc";
const DARK = "#5f8f70";

export interface BoardProps {
  fen: string;
  orientation: "white" | "black";
  /** Which color the local user may move right now (null = board is read-only). */
  movable: "white" | "black" | null;
  lastMove?: { from: string; to: string } | null;
  onMove: (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => void;
}

export function Board({ fen, orientation, movable, lastMove, onMove }: BoardProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  const chess = useMemo(() => new Chess(fen), [fen]);
  const myTurn = movable !== null && (chess.turn() === "w" ? "white" : "black") === movable;

  const targets = useMemo(
    () => (selected && myTurn ? chess.moves({ square: selected as Square, verbose: true }) : []),
    [chess, selected, myTurn],
  );

  const styles = useMemo(() => {
    const s: Record<string, React.CSSProperties> = {};
    if (lastMove) {
      s[lastMove.from] = { background: "rgba(250, 204, 21, 0.38)" };
      s[lastMove.to] = { background: "rgba(250, 204, 21, 0.5)" };
    }
    if (chess.inCheck()) {
      const king = chess.board().flat().find((p) => p && p.type === "k" && p.color === chess.turn());
      if (king) s[king.square] = { background: "radial-gradient(circle, rgba(239,68,68,.95) 0%, rgba(239,68,68,.45) 45%, transparent 75%)" };
    }
    if (selected) s[selected] = { ...s[selected], background: "rgba(52, 211, 153, 0.55)" };
    for (const m of targets) {
      s[m.to] = {
        ...s[m.to],
        background: m.captured
          ? "radial-gradient(circle, transparent 58%, rgba(16,24,20,.35) 60%)"
          : "radial-gradient(circle, rgba(16,24,20,.35) 22%, transparent 24%)",
      };
    }
    return s;
  }, [lastMove, chess, selected, targets]);

  function tryMove(from: string, to: string): boolean {
    const legal = chess.moves({ square: from as Square, verbose: true }).filter((m) => m.to === to);
    if (!legal.length) return false;
    setSelected(null);
    if (legal[0]!.isPromotion()) {
      setPromo({ from, to });
      return false; // snap back until a piece is chosen
    }
    onMove(from, to);
    return true;
  }

  const ownPiece = (sq: string) => {
    const p = chess.get(sq as Square);
    return p && (p.color === "w" ? "white" : "black") === movable ? p : null;
  };

  return (
    <div className="relative w-full select-none touch-manipulation">
      <Chessboard
        options={{
          position: fen,
          boardOrientation: orientation,
          pieces,
          allowDragging: myTurn,
          canDragPiece: ({ piece }) => myTurn && piece.pieceType[0] === (movable === "white" ? "w" : "b"),
          animationDurationInMs: 150,
          lightSquareStyle: { backgroundColor: LIGHT },
          darkSquareStyle: { backgroundColor: DARK },
          squareStyles: styles,
          boardStyle: { borderRadius: 6, overflow: "hidden", boxShadow: "0 8px 30px rgba(0,0,0,.35)" },
          dropSquareStyle: { boxShadow: "inset 0 0 0 3px rgba(52,211,153,.9)" },
          onPieceDrop: ({ sourceSquare, targetSquare }) => (targetSquare ? tryMove(sourceSquare, targetSquare) : false),
          onSquareClick: ({ square }) => {
            if (!myTurn) return;
            if (selected && selected !== square && tryMove(selected, square)) return;
            setSelected(ownPiece(square) && selected !== square ? square : null);
          },
          onPieceClick: ({ square }) => {
            if (!myTurn || !square) return;
            if (selected && selected !== square && tryMove(selected, square)) return;
            setSelected(ownPiece(square) && selected !== square ? square : null);
          },
        }}
      />
      {promo && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/55 rounded" onClick={() => setPromo(null)}>
          <div className="panel flex gap-2 p-3" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Choose promotion piece">
            {(["q", "r", "b", "n"] as const).map((t) => (
              <button
                key={t}
                className="btn !p-1 h-16 w-16 sm:h-20 sm:w-20"
                aria-label={`Promote to ${t}`}
                onClick={() => {
                  onMove(promo.from, promo.to, t);
                  setPromo(null);
                }}
              >
                <img src={`/pieces/${movable === "white" ? "w" : "b"}${t.toUpperCase()}.svg`} alt="" className="h-full w-full" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
