"use client";

import Link from "next/link";
import { useState } from "react";

export type RegionTab = { id: string; name: string; spots: { id: string; name: string }[] };

const chip =
  "inline-flex h-9 items-center rounded-full bg-surface px-3.5 text-sm font-semibold text-ink-sub transition-colors hover:bg-brand-soft hover:text-brand";

/**
 * 시·도 탭을 고르면 그 지역 동네만 보여준다 (예전엔 동네 버튼 70여 개가 한꺼번에 깔려 어수선했다).
 * 고르지 않은 탭의 링크도 hidden으로 화면에만 숨겨 HTML에는 남긴다 → 검색엔진은 모든 지역 페이지 링크를 그대로 읽는다.
 */
export default function RegionTabs({ regions }: { regions: RegionTab[] }) {
  const [active, setActive] = useState(regions[0]?.id);

  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label="지역 고르기" className="scrollbar-none -mx-5 flex gap-1.5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
        {regions.map((r) => (
          <button
            key={r.id}
            type="button"
            role="tab"
            id={`region-tab-${r.id}`}
            aria-selected={r.id === active}
            aria-controls={`region-panel-${r.id}`}
            onClick={() => setActive(r.id)}
            className={`h-9 shrink-0 rounded-full px-4 text-sm font-bold transition-colors ${
              r.id === active ? "bg-ink text-white" : "text-ink-sub hover:bg-surface"
            }`}
          >
            {r.name}
          </button>
        ))}
      </div>

      {regions.map((r) => (
        <div key={r.id} role="tabpanel" id={`region-panel-${r.id}`} aria-labelledby={`region-tab-${r.id}`} hidden={r.id !== active} className="flex flex-col gap-2">
          <ul className="flex flex-wrap gap-2">
            {r.spots.map((h) => (
              <li key={h.id}>
                <Link href={`/area/${r.id}/${h.id}`} prefetch={false} className={chip}>
                  {h.name.replace(/·/g, " ")} 데이트
                </Link>
              </li>
            ))}
          </ul>
          <Link href={`/area/${r.id}`} prefetch={false} className="w-fit py-1.5 text-sm font-bold text-brand hover:underline">
            {r.name} 데이트 코스 전체 보기 →
          </Link>
        </div>
      ))}
    </div>
  );
}
