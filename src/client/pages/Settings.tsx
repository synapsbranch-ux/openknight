import { useState } from "react";
import { Avatar } from "../components/ui";
import { authClient, useMe } from "../lib/auth";

export function SettingsPage() {
  const { me, name } = useMe();
  const [username, setUsername] = useState(name);
  const [pw, setPw] = useState({ current: "", next: "" });
  const [msg, setMsg] = useState<{ k: string; text: string; ok: boolean } | null>(null);
  const say = (k: string, text: string, ok: boolean) => setMsg({ k, text, ok });

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 px-4 py-8">
      <div className="flex items-center gap-3">
        <Avatar name={name} size={48} />
        <div>
          <h1 className="text-xl font-bold">{name}</h1>
          <p className="muted text-sm">Rating {me?.rating}</p>
        </div>
      </div>

      <form
        className="panel flex flex-col gap-2 p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await authClient.updateUser({ username, displayUsername: username, name: username });
          say("profile", r.error?.message ?? "Username updated.", !r.error);
        }}
      >
        <h2 className="font-semibold">Profile</h2>
        <label className="text-sm">Username
          <input className="input mt-1" value={username} onChange={(e) => setUsername(e.target.value)} minLength={3} maxLength={30} pattern="[A-Za-z0-9_.]+" required />
        </label>
        <button className="btn btn-primary">Save</button>
        {msg?.k === "profile" && <p role="status" className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.text}</p>}
      </form>

      <form
        className="panel flex flex-col gap-2 p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await authClient.changePassword({ currentPassword: pw.current, newPassword: pw.next, revokeOtherSessions: true });
          say("password", r.error?.message ?? "Password changed.", !r.error);
          if (!r.error) setPw({ current: "", next: "" });
        }}
      >
        <h2 className="font-semibold">Change password</h2>
        <input className="input" type="password" placeholder="Current password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
        <input className="input" type="password" placeholder="New password (min. 8 characters)" autoComplete="new-password" minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required />
        <button className="btn btn-primary">Change password</button>
        {msg?.k === "password" && <p role="status" className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.text}</p>}
      </form>
    </div>
  );
}
