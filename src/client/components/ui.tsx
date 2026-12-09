import { Eye, EyeOff } from "lucide-react";
import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { captured, fmtClock } from "../lib/chess";

export function Logo({ size = 28 }: { size?: number }) {
  return <img src="/logo.svg" width={size} height={size} alt="" />;
}

const HUES = [152, 172, 195, 215, 260, 320, 20, 45];
/** Deterministic default avatar generated from the username (no uploads, no storage). */
export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = HUES[h % HUES.length]!;
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-md font-bold uppercase text-black/80"
      style={{ width: size, height: size, fontSize: size * 0.48, background: `hsl(${hue} 55% 62%)` }}
    >
      {name.slice(0, 1) || "?"}
    </span>
  );
}

export function Modal({ open, onClose, children }: { open: boolean; onClose?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onCancel={onClose}>
      {open && children}
    </dialog>
  );
}

/** Re-renders ~10x/s while `active`; used for clocks (display only, the server is authoritative). */
export function useTick(active: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => set((n) => n + 1), 100);
    return () => clearInterval(t);
  }, [active]);
}

export function Clock({ ms, running }: { ms: number | null; running: boolean }) {
  if (ms === null) return <span className="rounded-md px-3 py-1 font-mono text-lg muted">∞</span>;
  const low = ms < 20_000;
  return (
    <span
      className={`rounded-md px-3 py-1 font-mono text-xl tabular-nums ${
        running ? (low ? "bg-red-500/90 text-white" : "bg-emerald-400 text-black") : "bg-[var(--panel2)]"
      }`}
    >
      {fmtClock(ms)}
    </span>
  );
}

export function PlayerBar(props: {
  name: string;
  rating?: number | null;
  color: "white" | "black";
  fen: string;
  clockMs: number | null;
  running: boolean;
  online?: boolean;
  delta?: number | null;
  tag?: string;
}) {
  const cap = captured(props.fen);
  const mine = props.color === "white" ? cap.byWhite : cap.byBlack;
  const adv = props.color === "white" ? cap.diff : -cap.diff;
  const prefix = props.color === "white" ? "b" : "w";
  return (
    <div className="flex items-center gap-2 py-1">
      <Avatar name={props.name} size={36} />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex items-center gap-2">
          {props.online !== undefined && (
            <span
              title={props.online ? "Connected" : "Disconnected"}
              className={`h-2 w-2 rounded-full ${props.online ? "bg-emerald-400" : "bg-red-500"}`}
            />
          )}
          <span className="truncate font-semibold">{props.name}</span>
          {props.rating != null && <span className="muted text-sm">({props.rating})</span>}
          {props.delta != null && (
            <span className={`text-sm font-semibold ${props.delta >= 0 ? "text-emerald-400" : "text-red-400"}`}>
              {props.delta >= 0 ? "+" : ""}
              {props.delta}
            </span>
          )}
          {props.tag && <span className="muted text-xs">{props.tag}</span>}
        </div>
        <div className="flex h-4 items-center">
          {mine.map((t, i) => (
            <img key={i} src={`/pieces/${prefix}${t.toUpperCase()}.svg`} alt="" className="-mr-1.5 h-4 w-4" />
          ))}
          {adv > 0 && <span className="muted ml-3 text-xs">+{adv}</span>}
        </div>
      </div>
      <Clock ms={props.clockMs} running={props.running} />
    </div>
  );
}

export function MoveList({ moves }: { moves: string[] }) {
  const box = useRef<HTMLDivElement>(null);
  // scroll only the list itself: scrollIntoView would scroll the whole page on mobile
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [moves.length]);
  const rows = [];
  for (let i = 0; i < moves.length; i += 2) rows.push([i / 2 + 1, moves[i], moves[i + 1]] as const);
  return (
    <div ref={box} className="h-40 overflow-y-auto overscroll-contain font-mono text-sm lg:h-auto lg:flex-1" aria-label="Move history">
      {rows.length === 0 && <p className="muted p-2 font-sans">No moves yet.</p>}
      {rows.map(([n, w, b]) => (
        <div key={n} className="grid grid-cols-[2.5rem_1fr_1fr] px-2 py-0.5 odd:bg-[var(--panel2)]">
          <span className="muted">{n}.</span>
          <span>{w}</span>
          <span>{b}</span>
        </div>
      ))}
    </div>
  );
}

/** Board column on the left, panel on the right on desktop; stacked on mobile. */
export function GameLayout({ top, bottom, board, panel }: { top: ReactNode; bottom: ReactNode; board: ReactNode; panel: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-2 py-3 lg:flex-row lg:justify-center lg:gap-6 lg:px-4">
      <div className="mx-auto w-full max-w-[min(100%,calc(100dvh-12rem))] lg:mx-0 lg:w-[min(calc(100vw-26rem),calc(100dvh-12rem))] lg:max-w-none">
        {top}
        {board}
        {bottom}
      </div>
      <aside className="panel flex w-full flex-col overflow-hidden lg:w-72 lg:self-stretch">{panel}</aside>
    </div>
  );
}

/** Password field with a show/hide button, so typos can be spotted. */
export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <input {...props} type={shown ? "text" : "password"} className={`input pr-11 ${props.className ?? ""}`} />
      <button
        type="button"
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center muted hover:text-emerald-400"
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        onClick={() => setShown((v) => !v)}
      >
        {shown ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </span>
  );
}
