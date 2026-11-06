"use client";

import { useEffect, type ReactNode } from "react";
import { CloseIcon } from "@/components/ui/icons";

type Props = {
  title: string;
  onClose: () => void;
  /** ESC 처리. 없으면 닫기 (상세 → 목록처럼 한 단계 뒤로 갈 때 사용) */
  onEscape?: () => void;
  /** md: 일반 모달 / lg: 지도+목록 2단을 담는 넓은 모달 */
  size?: "md" | "lg";
  /** 제목 아래 고정 영역 (탭 등) */
  toolbar?: ReactNode;
  bodyClassName?: string;
  children: ReactNode;
};

const WIDTH = {
  md: "md:max-w-xl md:max-h-[86dvh]",
  lg: "md:max-w-3xl lg:max-w-5xl md:max-h-[88dvh] lg:h-[88dvh]",
};

/** 모바일은 바텀시트, md 이상은 중앙 모달. 배경 스크롤 잠금 + ESC */
export default function Sheet({ title, onClose, onEscape, size = "md", toolbar, bodyClassName = "", children }: Props) {
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") (onEscape ?? onClose)();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onEscape]);

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[100] flex items-end justify-center md:items-center md:p-6">
      <button type="button" aria-label="닫기" onClick={onClose} className="absolute inset-0 animate-fade-in bg-black/40" />

      <div className={`relative flex max-h-[92dvh] w-full animate-sheet-up flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl md:rounded-[24px] ${WIDTH[size]}`}>
        <div aria-hidden="true" className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-line-soft md:hidden" />

        <header className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4 md:px-6 md:pt-6">
          <h2 className="text-xl font-bold text-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="flex h-9 w-9 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink">
            <CloseIcon className="h-5 w-5" />
          </button>
        </header>

        {toolbar && <div className="shrink-0 px-5 pt-4 md:px-6">{toolbar}</div>}

        <div className={`flex-1 overflow-y-auto overscroll-contain px-5 pb-8 pt-4 md:px-6 ${bodyClassName}`}>{children}</div>
      </div>
    </div>
  );
}
