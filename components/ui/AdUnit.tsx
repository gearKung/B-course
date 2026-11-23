"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/** 애드센스 게시자 ID (app/layout.tsx의 광고 스크립트, public/ads.txt와 같은 값) */
const AD_CLIENT = "ca-pub-1238689707570494";
/** 광고 단위 "본문 옆" (반응형 디스플레이 광고) */
export const AD_SLOT_CONTENT = "9058242022";

/**
 * 애드센스 광고 한 칸. 광고 스크립트는 app/layout.tsx에서 사이트 전체에 한 번 불러오고, 여기선 칸을 놓고 채워 달라고만 한다.
 * - 페이지를 옮겨 다닐 때마다 칸이 새로 생기므로 화면에 붙을 때 한 번 채워 달라고 한다 (이미 채워진 칸은 다시 부르지 않는다)
 * - 광고가 없거나 차단되면(data-ad-status="unfilled") 칸과 "광고" 글자를 숨긴다 (app/globals.css의 .ad-slot)
 * - 버튼을 많이 누르는 화면(코스 만들기·투표·테스트)에는 두지 않는다: 실수로 광고를 누르게 되는 배치는 애드센스 정책 위반
 */
export default function AdUnit({ slot = AD_SLOT_CONTENT, className = "" }: { slot?: string; className?: string }) {
  const ref = useRef<HTMLModElement>(null);

  useEffect(() => {
    const ins = ref.current;
    // 개발 모드에선 화면이 두 번 붙었다 떨어져서, 이미 처리된 칸이면 넘어간다
    if (!ins || ins.dataset.adsbygoogleStatus) return;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // 광고 차단기 등으로 실패해도 페이지는 그대로
    }
  }, []);

  return (
    <div className={`ad-slot flex flex-col gap-1 ${className}`}>
      <span className="text-[11px] text-ink-muted">광고</span>
      <ins
        ref={ref}
        className="adsbygoogle"
        style={{ display: "block" }}
        data-ad-client={AD_CLIENT}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}
