import { TIME_CONTROLS, type TimeControlId } from "../../shared/game";

export function TimeControlPicker({ value, onChange }: { value: TimeControlId; onChange: (v: TimeControlId) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Time control">
      {TIME_CONTROLS.map((t) => (
        <button
          key={t.id}
          role="radio"
          aria-checked={value === t.id}
          onClick={() => onChange(t.id)}
          className={`rounded-lg border px-3 py-2 text-left transition ${
            value === t.id ? "border-emerald-500 bg-emerald-500/15" : "border-[var(--line)] bg-[var(--panel2)] hover:border-emerald-700"
          }`}
        >
          <div className="font-semibold">{t.label}</div>
          <div className="muted text-xs">{t.kind}</div>
        </button>
      ))}
    </div>
  );
}

export type ColorChoice = "white" | "black" | "random";
export function ColorPicker({ value, onChange }: { value: ColorChoice; onChange: (v: ColorChoice) => void }) {
  const opts: { id: ColorChoice; label: string }[] = [
    { id: "white", label: "White" },
    { id: "random", label: "Random" },
    { id: "black", label: "Black" },
  ];
  return (
    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Color">
      {opts.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`rounded-lg border px-3 py-2 font-semibold transition ${
            value === o.id ? "border-emerald-500 bg-emerald-500/15" : "border-[var(--line)] bg-[var(--panel2)] hover:border-emerald-700"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
