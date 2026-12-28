import { useEffect, useState } from "react";

const kept = new Map<string, unknown>();

/**
 * useState that remembers its last value while the app is open. Coming back to
 * a screen shows what was there at once, and the screen refreshes it as usual.
 */
export function useKept<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => kept.has(key) ? kept.get(key) as T : initial);
  useEffect(() => { kept.set(key, value); }, [key, value]);
  return [value, setValue] as const;
}

type Known = { name?: string; track?: string };

/** Names we already have, so the next screen can print them while it loads. */
export const remember = (id: string, known: Known) => { kept.set(`known:${id}`, { ...recall(id), ...known }); };
export const recall = (id?: string) => (kept.get(`known:${id}`) ?? {}) as Known;
