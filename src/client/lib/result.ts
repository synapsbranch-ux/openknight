import { RESULT_REASONS } from "../../shared/game";

export function resultText(result: string | null, reason: string | null, me: "white" | "black" | null) {
  if (!result) return "Game over";
  const why = reason ? ` ${RESULT_REASONS[reason] ?? reason}` : "";
  if (result === "1/2-1/2") return `Draw${why}`;
  const winner = result === "1-0" ? "white" : "black";
  const head = me ? (winner === me ? "You won" : "You lost") : `${winner === "white" ? "White" : "Black"} won`;
  return `${head}${why}`;
}
