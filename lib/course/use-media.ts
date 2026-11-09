"use client";

import { useSyncExternalStore } from "react";

/** Tailwind lg(1024px) 이상인지. 서버 렌더링 때는 모바일(false)로 보고, 화면이 뜬 뒤 실제 폭으로 맞춘다 */
const DESKTOP_QUERY = "(min-width: 1024px)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function useIsDesktop() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}
