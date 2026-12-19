import { useEffect, useState } from "react";
import { liveQuery } from "dexie";

/** Thin wrapper around Dexie's built-in `liveQuery` (re-runs `querier` whenever the underlying IndexedDB tables it reads change, e.g. as the outbox drains) -- avoids pulling in the separate `dexie-react-hooks` package for just this one hook. */
export function useLiveQuery<T>(querier: () => Promise<T>, deps: unknown[], initial: T): T {
  const [value, setValue] = useState<T>(initial);

  useEffect(() => {
    const subscription = liveQuery(querier).subscribe({
      next: setValue,
      error: () => {
        // Swallow -- a transient IndexedDB read failure shouldn't crash the
        // screen; the next change event will retry.
      },
    });
    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return value;
}
