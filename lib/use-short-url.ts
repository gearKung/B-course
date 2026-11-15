"use client";

import { useEffect, useState } from "react";

/**
 * 공유할 긴 주소(/?c=…, /midpoint?p=…)를 짧은 주소(/s/abc12345)로 미리 바꿔 둔다.
 * 휴대폰 공유창(navigator.share)은 버튼을 누른 직후에만 열 수 있어서, 누른 뒤에 짧은 주소를 만들면 창이 안 뜰 수 있다.
 * 그래서 코스가 바뀔 때마다(잠깐 기다렸다가) 미리 만들어 두고, 버튼은 준비된 주소를 바로 쓴다.
 * 저장소가 없거나 실패하면 긴 주소를 그대로 쓴다.
 */

const cache = new Map<string, Promise<string | null>>();

function request(longUrl: string): Promise<string | null> {
  let pending = cache.get(longUrl);
  if (!pending) {
    const { pathname, search } = new URL(longUrl);
    pending = fetch("/api/short", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target: pathname + search }),
    })
      .then(async (res) => (res.ok ? ((await res.json()) as { url?: string }).url ?? null : null))
      .catch(() => null);
    // 실패한 요청은 다음에 다시 시도할 수 있게 지운다
    pending.then((url) => url === null && cache.delete(longUrl));
    cache.set(longUrl, pending);
  }
  return pending;
}

/** 준비된 짧은 주소 (아직 없으면 null → 긴 주소를 쓴다). 주소가 자주 바뀌면 마지막 것만 만든다 */
export function useShortUrl(longUrl: string | null, delayMs = 700) {
  const [ready, setReady] = useState<{ long: string; short: string } | null>(null);

  useEffect(() => {
    if (!longUrl) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void request(longUrl).then((short) => !cancelled && short && setReady({ long: longUrl, short }));
    }, delayMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [longUrl, delayMs]);

  return ready && ready.long === longUrl ? ready.short : null;
}

/**
 * 실제로 공유했을 때 부른다: 미리 만들어 둔 짧은 링크(2일 보관)를 1년 보관으로 늘린다.
 * 같은 내용이면 같은 짧은 주소라 이미 보낸 링크가 바뀌지 않는다. 결과를 기다리지 않는다 (공유 창을 막지 않게)
 */
export function keepShortUrl(longUrl: string) {
  try {
    const { pathname, search } = new URL(longUrl);
    void fetch("/api/short", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target: pathname + search, keep: true }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // 주소가 이상하면 무시 (긴 주소로 공유된 것)
  }
}
