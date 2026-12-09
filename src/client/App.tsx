import { Code2, LogOut, Moon, Settings, Sun, Trophy, Volume2, VolumeX } from "lucide-react";
import { createContext, useContext, useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Avatar, Logo } from "./components/ui";
import { authClient, useMe } from "./lib/auth";
import { socket } from "./lib/socket";
import { setSoundEnabled, soundEnabled } from "./lib/sound";
import { Auth } from "./pages/Auth";
import { Computer } from "./pages/Computer";
import { Friend } from "./pages/Friend";
import { Game } from "./pages/Game";
import { Home } from "./pages/Home";
import { Join } from "./pages/Join";
import { Leaderboard } from "./pages/Leaderboard";
import { Online } from "./pages/Online";
import { Profile } from "./pages/Profile";
import { SettingsPage } from "./pages/Settings";

export interface AppConfig { appName: string; tagline: string; allowRegistration: boolean; sourceUrl: string }
const defaultConfig: AppConfig = { appName: "OpenKnight", tagline: "Your game. Your rules. Your server.", allowRegistration: true, sourceUrl: "https://github.com/synapsbranch-ux/openknight" };


const ConfigCtx = createContext<AppConfig>(defaultConfig);
export const useConfig = () => useContext(ConfigCtx);

/** Gate for pages that need a signed-in user; remembers where to come back to. */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { me, loading } = useMe();
  const loc = useLocation();
  if (loading) return <p className="muted p-8 text-center">Loading…</p>;
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <>{children}</>;
}

function Header() {
  const { me, name } = useMe();
  const cfg = useConfig();
  const nav = useNavigate();
  const [dark, setDark] = useState(document.documentElement.classList.contains("dark"));
  const [sound, setSound] = useState(soundEnabled());
  return (
    <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[var(--bg)]/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-3">
        <Link to="/" className="flex items-center gap-2 font-bold tracking-tight">
          <Logo /> <span className="hidden sm:inline">{cfg.appName}</span>
        </Link>
        <nav className="ml-3 flex items-center gap-1 text-sm">
          <Link to="/leaderboard" className="btn !border-transparent !bg-transparent !px-2">
            <Trophy size={16} /> <span className="hidden sm:inline">Leaderboard</span>
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <button
            className="btn !border-transparent !bg-transparent !px-2"
            aria-label={sound ? "Mute sounds" : "Enable sounds"}
            onClick={() => { setSoundEnabled(!sound); setSound(!sound); }}
          >
            {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <button
            className="btn !border-transparent !bg-transparent !px-2"
            aria-label="Toggle light/dark theme"
            onClick={() => {
              const next = !dark;
              document.documentElement.classList.toggle("dark", next);
              localStorage.setItem("ok-theme", next ? "dark" : "light");
              setDark(next);
            }}
          >
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          {me ? (
            <>
              <Link to={`/profile/${me.username ?? name}`} className="btn !border-transparent !bg-transparent !px-2" title="Profile" aria-label={name}>
                <Avatar name={name} size={24} /> <span className="hidden sm:inline">{name}</span>
              </Link>
              <Link to="/settings" className="btn !border-transparent !bg-transparent !px-2" aria-label="Settings"><Settings size={18} /></Link>
              <button className="btn !border-transparent !bg-transparent !px-2" aria-label="Sign out" onClick={async () => { await authClient.signOut(); nav("/"); }}>
                <LogOut size={18} />
              </button>
            </>
          ) : (
            <Link to="/login" className="btn btn-primary">Sign in</Link>
          )}
        </div>
      </div>
    </header>
  );
}

function Footer() {
  const cfg = useConfig();
  return (
    <footer className="muted mt-auto py-6 text-center text-xs">
      <a className="inline-flex items-center gap-1 hover:text-emerald-400" href={cfg.sourceUrl} target="_blank" rel="noreferrer">
        <Code2 size={14} /> Source code (AGPL-3.0)
      </a>
      <span className="mx-2">·</span>
      {cfg.appName} — {cfg.tagline}
    </footer>
  );
}

export function App() {
  const [cfg, setCfg] = useState(defaultConfig);
  const { me, loading } = useMe();
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  // the socket carries the session it was opened with: drop it whenever the signed-in user changes or signs out
  useEffect(() => {
    if (loading) return;
    socket.disconnect();
    if (me) socket.connect(); // fresh handshake carrying the current session
  }, [me?.id, loading]);
  useEffect(() => {
    fetch("/api/config").then((r) => r.json()).then((c: AppConfig) => { setCfg(c); document.title = c.appName; }).catch(() => {});
  }, []);
  return (
    <ConfigCtx.Provider value={cfg}>
      <div className="flex min-h-dvh flex-col">
        <Header />
        <main className="flex-1">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Auth mode="login" />} />
            <Route path="/register" element={<Auth mode="register" />} />
            <Route path="/play/computer" element={<Computer />} />
            <Route path="/play/friend" element={<RequireAuth><Friend /></RequireAuth>} />
            <Route path="/play/online" element={<RequireAuth><Online /></RequireAuth>} />
            <Route path="/join/:code?" element={<RequireAuth><Join /></RequireAuth>} />
            <Route path="/game/:id" element={<RequireAuth><Game /></RequireAuth>} />
            <Route path="/profile/:username" element={<Profile />} />
            <Route path="/leaderboard" element={<Leaderboard />} />
            <Route path="/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />
            <Route path="*" element={<p className="p-8 text-center muted">Page not found.</p>} />
          </Routes>
        </main>
        <Footer />
      </div>
    </ConfigCtx.Provider>
  );
}
