import { useEffect, useState } from 'react';

/** useState that survives a reload. Falls back to memory when storage is blocked. */
export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved ? (JSON.parse(saved) as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* private browsing: keep going without saving */
    }
  }, [key, value]);
  return [value, setValue] as const;
}
