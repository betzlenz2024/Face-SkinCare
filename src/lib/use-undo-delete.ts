"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type PendingDelete = { id: string; title: string } | null;

/**
 * Inaalis agad ang row, at may ilang segundo ang user para magbago ng isip.
 * Isa lang ang nakabinbin sa isang pagkakataon: kapag may bagong binura,
 * isinasagawa agad ang luma para hindi mawala sa radar ang alinman.
 */
export function useUndoDelete(commit: (id: string) => void | Promise<void>, timeoutMs = 5000) {
  const [pending, setPending] = useState<PendingDelete>(null);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const pendingRef = useRef<PendingDelete>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  }, [commit]);

  const store = useCallback((next: PendingDelete) => {
    pendingRef.current = next;
    setPending(next);
  }, []);

  const stopTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const requestDelete = useCallback(
    (id: string, title: string) => {
      stopTimer();
      const previous = pendingRef.current;
      if (previous && previous.id !== id) void commitRef.current(previous.id);

      store({ id, title });
      setHiddenIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
      timer.current = setTimeout(() => {
        store(null);
        void commitRef.current(id);
      }, timeoutMs);
    },
    [stopTimer, store, timeoutMs],
  );

  const undo = useCallback(() => {
    stopTimer();
    const current = pendingRef.current;
    store(null);
    if (current) setHiddenIds((ids) => ids.filter((id) => id !== current.id));
  }, [stopTimer, store]);

  // Umalis man ang user, natuloy pa rin ang binura niya.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      const current = pendingRef.current;
      if (current) void commitRef.current(current.id);
    },
    [],
  );

  return { pending, hiddenIds, requestDelete, undo };
}
