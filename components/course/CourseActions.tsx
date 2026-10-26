"use client";

import { useState } from "react";
import { naverAppRouteUrl, naverWebRouteUrl } from "@/lib/course/naver-links";
import { filledStops } from "@/lib/course/reducer";
import { buildShareUrl } from "@/lib/course/share";
import type { CourseState } from "@/lib/course/types";

type Props = {
  state: CourseState;
  onTitleChange: (title: string) => void;
};

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/** 코스 공유 링크 + 네이버 지도 길찾기 */
export default function CourseActions({ state, onTitleChange }: Props) {
  const [toast, setToast] = useState<string | null>(null);
  const places = filledStops(state.stops).map((s) => s.place);
  const canRoute = places.length >= 2;

  function flash(message: string) {
    setToast(message);
    setTimeout(() => setToast(null), 2000);
  }

  async function handleShare() {
    const url = buildShareUrl(window.location.origin, state);
    const title = state.title || `${places[0]?.name ?? ""} 코스`;
    const text = `${title}\n${places.map((p, i) => `${i + 1}. ${p.name}`).join("\n")}`;

    if (navigator.share && isMobile()) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      flash("링크를 복사했어요. 카카오톡에 붙여넣어 공유하세요!");
    } catch {
      window.prompt("아래 링크를 복사해 공유하세요", url);
    }
  }

  function handleRoute() {
    const webUrl = naverWebRouteUrl(places);
    if (!webUrl) return;
    if (!isMobile()) {
      window.open(webUrl, "_blank", "noopener,noreferrer");
      return;
    }
    const appUrl = naverAppRouteUrl(places, window.location.origin);
    if (!appUrl) return;
    // 앱이 없으면 페이지가 그대로 보이므로 웹 길찾기로 대체
    const fallback = setTimeout(() => {
      if (document.visibilityState === "visible") window.location.href = webUrl;
    }, 1500);
    document.addEventListener("visibilitychange", () => clearTimeout(fallback), { once: true });
    window.location.href = appUrl;
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <input
        value={state.title}
        onChange={(e) => onTitleChange(e.target.value)}
        placeholder="코스 이름 (예: 우리의 첫 연말 데이트)"
        maxLength={40}
        className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 outline-none placeholder:font-normal placeholder:text-zinc-400 focus:border-rose-400 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
      />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleShare}
          disabled={places.length === 0}
          className="rounded-lg bg-[#FEE500] px-3 py-3 text-sm font-semibold text-[#191919] transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          코스 공유하기
        </button>
        <button
          type="button"
          onClick={handleRoute}
          disabled={!canRoute}
          className="rounded-lg bg-[#03C75A] px-3 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          네이버 지도로 경로 보기
        </button>
      </div>
      <p className="text-center text-[11px] text-zinc-400">
        {toast ?? (canRoute ? "모바일에선 네이버 지도 앱에서 경유지까지 도보 경로로 열려요" : "장소를 2곳 이상 담으면 경로를 볼 수 있어요")}
      </p>
    </div>
  );
}
