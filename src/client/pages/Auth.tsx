import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useConfig } from "../App";
import { PasswordInput } from "../components/ui";
import { authClient } from "../lib/auth";

/** Only same-origin paths are allowed as post-login destinations (no open redirect). */
function safePath(next: string | null) {
  if (!next) return "/";
  try {
    const u = new URL(next, location.origin);
    return u.origin === location.origin && /^\/(?![\\/])/.test(next) ? u.pathname + u.search + u.hash : "/";
  } catch {
    return "/";
  }
}

export function Auth({ mode }: { mode: "login" | "register" }) {
  const nav = useNavigate();
  const cfg = useConfig();
  const [params] = useSearchParams();
  const next = params.get("next");
  const dest = safePath(next);
  const [f, setF] = useState({ username: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const reg = mode === "register";
  const qs = next ? `?next=${encodeURIComponent(next)}` : "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    const res = reg
      ? await authClient.signUp.email({ email: f.email, password: f.password, name: f.username, username: f.username })
      : f.username.includes("@")
        ? await authClient.signIn.email({ email: f.username, password: f.password })
        : await authClient.signIn.username({ username: f.username, password: f.password });
    setBusy(false);
    if (res.error) return setErr(res.error.message ?? "Something went wrong.");
    nav(dest, { replace: true });
  }

  return (
    <form onSubmit={submit} className="panel mx-auto mt-10 flex w-[min(92vw,24rem)] flex-col gap-3 p-6">
      <h1 className="text-xl font-bold">{reg ? "Create your account" : "Sign in"}</h1>
      {reg && !cfg.allowRegistration && <p className="text-sm text-amber-400">Registration is disabled on this server.</p>}
      <label className="text-sm">
        {reg ? "Username" : "Username or email"}
        <input className="input mt-1" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} required autoComplete="username"
          {...(reg ? { minLength: 3, maxLength: 30, pattern: "[A-Za-z0-9_.]+", title: "Letters, numbers, _ and ." } : {})} />
      </label>
      {reg && (
        <label className="text-sm">
          Email
          <input className="input mt-1" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required autoComplete="email" />
        </label>
      )}
      <label className="text-sm">
        Password
        <PasswordInput className="mt-1" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={8} autoComplete={reg ? "new-password" : "current-password"} />
      </label>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      <button className="btn btn-primary" disabled={busy || (reg && !cfg.allowRegistration)}>{reg ? "Sign up" : "Sign in"}</button>
      <p className="muted text-center text-sm">
        {reg ? <>Already have an account? <Link className="text-emerald-400" to={`/login${qs}`}>Sign in</Link></> : <>New here? <Link className="text-emerald-400" to={`/register${qs}`}>Create an account</Link></>}
      </p>
    </form>
  );
}
