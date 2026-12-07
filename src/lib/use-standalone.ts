"use client";

import { useSyncExternalStore } from "react";

const STANDALONE_QUERY = "(display-mode: standalone)";
const serverSnapshot = () => false;

function subscribe(onChange: () => void) {
  const mediaQuery = window.matchMedia(STANDALONE_QUERY);
  mediaQuery.addEventListener("change", onChange);
  window.addEventListener("appinstalled", onChange);
  return () => {
    mediaQuery.removeEventListener("change", onChange);
    window.removeEventListener("appinstalled", onChange);
  };
}

function getSnapshot() {
  return (
    window.matchMedia(STANDALONE_QUERY).matches ||
    ("standalone" in window.navigator &&
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

/** Totoo lang kapag bukas ang app bilang naka-install na PWA, hindi sa browser tab. */
export function useStandalone() {
  return useSyncExternalStore(subscribe, getSnapshot, serverSnapshot);
}
