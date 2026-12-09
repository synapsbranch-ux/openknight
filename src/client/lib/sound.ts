// Tiny synthesized sounds (WebAudio): no audio assets, so nothing to license.
let ctx: AudioContext | null = null;
export const soundEnabled = () => localStorage.getItem("ok-sound") !== "off";
export const setSoundEnabled = (on: boolean) => localStorage.setItem("ok-sound", on ? "on" : "off");

function tone(freq: number, dur: number, type: OscillatorType = "sine", gain = 0.15, delay = 0) {
  ctx ??= new AudioContext();
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur);
}

export function play(kind: "move" | "capture" | "check" | "end") {
  if (!soundEnabled()) return;
  try {
    if (kind === "move") tone(300, 0.07, "triangle");
    else if (kind === "capture") { tone(180, 0.12, "square", 0.1); tone(120, 0.1, "triangle", 0.15); }
    else if (kind === "check") { tone(520, 0.1, "square", 0.08); tone(660, 0.12, "square", 0.08, 0.09); }
    else { tone(392, 0.2, "sine"); tone(294, 0.35, "sine", 0.15, 0.18); }
  } catch { /* audio unavailable */ }
}
