import { useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiError } from './api';

/** Runs one request at a time and keeps what went wrong as a sentence for the person. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  /** `key` tells several buttons apart. Resolves to whether it worked. */
  const run = async (work: () => Promise<unknown>, key = 'main') => {
    if (running.current) return false;
    running.current = true;
    setBusy(key);
    setError(null);
    try {
      await work();
      return true;
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : 'That didn’t work. Try again.');
      return false;
    } finally {
      running.current = false;
      if (mounted.current) setBusy(null);
    }
  };
  return { busy, error, run, clear: useCallback(() => setError(null), []) };
}

/** For going somewhere after a request: does nothing once the person has left the screen by themselves. */
export function useIfHere() {
  const navigation = useNavigation();
  return (go: () => void) => { if (navigation.isFocused()) go(); };
}

/** Loads something for the screen right away and again on `load`. Keep `work` stable: a new one starts over. */
export function useLoad<V>(work: () => Promise<V>) {
  const [data, setData] = useState<V | null>(null);
  const [problem, setProblem] = useState<ApiError | null>(null);
  const latest = useRef(0);
  const load = useCallback(() => {
    const ask = ++latest.current;
    setProblem(null);
    work().then((v) => { if (ask === latest.current) setData(v); }, (e) => { if (ask === latest.current) setProblem(e as ApiError); });
  }, [work]);
  useEffect(load, [load]);
  return { data, problem, load };
}
