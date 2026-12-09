import { useEffect, useState } from "react";
import { io } from "socket.io-client";

// One shared connection, opened lazily once the user is signed in.
export const socket = io({ autoConnect: false });

export type Reply<T = object> = ({ ok: true } & T) | { ok: false; error: string; message: string; gameId?: string };

/** Promisified emit with a timeout so the UI never hangs on a dead connection. */
export function call<T = object>(event: string, data: unknown = {}): Promise<Reply<T>> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ ok: false, error: "timeout", message: "Server did not respond." }), 8000);
    socket.emit(event, data, (r: Reply<T>) => {
      clearTimeout(t);
      resolve(r);
    });
  });
}

export function useConnected(enabled: boolean) {
  const [connected, setConnected] = useState(socket.connected);
  useEffect(() => {
    if (!enabled) return;
    const up = () => setConnected(true);
    const down = () => setConnected(false);
    socket.on("connect", up);
    socket.on("disconnect", down);
    if (!socket.connected) socket.connect();
    setConnected(socket.connected);
    return () => {
      socket.off("connect", up);
      socket.off("disconnect", down);
    };
  }, [enabled]);
  return connected;
}
