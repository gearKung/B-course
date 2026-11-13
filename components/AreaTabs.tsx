"use client";

import { Children, useEffect, useState, type ReactNode } from "react";

/**
 * 동네 탭: 고른 탭의 내용만 보여준다 (크리스마스 페이지처럼 동네 8곳이 길게 이어지면 휴대폰에서 너무 길다).
 * 고르지 않은 탭의 내용도 hidden으로 화면에서만 숨겨 HTML에는 남긴다 → 검색엔진은 모든 동네 내용을 그대로 읽는다.
 * 주소 끝이 #탭id(예: /christmas#jamsil)면 그 탭을 열고, 탭을 바꾸면 주소 끝도 바꿔 링크로 보낼 수 있게 한다.
 */
export default function AreaTabs({ tabs, label, children }: { tabs: { id: string; label: string }[]; label: string; children: ReactNode }) {
  const panels = Children.toArray(children);
  const [active, setActive] = useState(tabs[0]?.id);

  useEffect(() => {
    const fromHash = () => {
      // 탭 id는 영문(동네 id)이라 디코딩하지 않는다 (깨진 "%" 주소에서 decodeURIComponent가 오류를 내지 않게)
      const id = window.location.hash.slice(1);
      if (!tabs.some((t) => t.id === id)) return;
      setActive(id);
      // 휴대폰에선 탭 줄이 옆으로 길어 뒤쪽 탭(해운대·서면)이 화면 밖에 있을 수 있다 → 고른 탭을 보이게
      requestAnimationFrame(() => document.getElementById(`tab-${id}`)?.scrollIntoView({ inline: "center", block: "nearest" }));
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [tabs]);

  function choose(id: string) {
    setActive(id);
    window.history.replaceState(null, "", `#${id}`);
  }

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label={label} className="scrollbar-none -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={t.id === active}
            aria-controls={`panel-${t.id}`}
            onClick={() => choose(t.id)}
            className={`h-10 shrink-0 rounded-full px-4 text-sm font-bold transition-colors ${
              t.id === active ? "bg-ink text-white" : "bg-white text-ink-sub shadow-sm hover:bg-brand-soft hover:text-brand"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t, i) => (
        <div key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={t.id !== active}>
          {panels[i]}
        </div>
      ))}
    </div>
  );
}
