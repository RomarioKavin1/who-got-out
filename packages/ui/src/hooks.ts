import { type DependencyList, useCallback, useEffect, useRef, useState } from "react";

export type Loadable<T> = { state: "loading" } | { state: "ready"; value: T } | { state: "failed"; message: string };

/** What to tell people. Messages we wrote are shown; anything else is our bug, so it goes to the console. */
export function messageOf(e: unknown): string {
  const { message } = (e ?? {}) as { message?: unknown };
  if (e instanceof TypeError && /fetch|network|load failed/i.test(e.message)) {
    return "Couldn't reach Stellar's public data. Check your connection and try again.";
  }
  if (e instanceof Error && ![TypeError, ReferenceError, RangeError, SyntaxError].some((bug) => e instanceof bug)) return e.message;
  console.error(e);
  return typeof message === "string" && !(e instanceof Error) ? message : "Something went wrong here. Try again.";
}

/** Loads something and reloads when `deps` change. Late answers to old questions are dropped. */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, deps: DependencyList): [Loadable<T>, () => void] {
  const [result, setResult] = useState<Loadable<T>>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    const abort = new AbortController();
    setResult({ state: "loading" });
    latest.current(abort.signal).then(
      (value) => abort.signal.aborted || setResult({ state: "ready", value }),
      (e) => abort.signal.aborted || setResult({ state: "failed", message: messageOf(e) }),
    );
    return () => abort.abort();
  }, [...deps, attempt]);
  return [result, useCallback(() => setAttempt((n) => n + 1), [])];
}
