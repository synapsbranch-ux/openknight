import { useEffect, useState } from "react";

export function useJson<T>(url: string | null) {
  const [state, setState] = useState<{ data: T | null; error: boolean; loading: boolean }>({ data: null, error: false, loading: !!url });
  useEffect(() => {
    if (!url) return setState({ data: null, error: false, loading: false });
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: T) => live && setState({ data, error: false, loading: false }))
      .catch(() => live && setState({ data: null, error: true, loading: false }));
    return () => { live = false; };
  }, [url]);
  return state;
}
