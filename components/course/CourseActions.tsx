"use client";

import { useEffect, useState } from "react";
import { distanceMeters, TRAVEL_LABELS } from "@/lib/course/geo";
import { naverAppRouteUrl, naverWebRouteUrl, type RouteMode } from "@/lib/course/naver-links";
import { filledStops } from "@/lib/course/reducer";
import { buildShareUrl } from "@/lib/course/share";
import type { CourseState } from "@/lib/course/types";
import { KAKAO_JS_KEY, loadKakaoSdk, shareCourseToKakao } from "@/lib/kakao-share";

type Props = {
  state: CourseState;
  /** 공유 링크의 주소. 접속 중인 주소(localhost, 미리보기 도메인 등)가 아니라 대표 도메인을 쓴다 */
  siteUrl: string;
  onTitleChange: (title: string) => void;
};

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

const ROUTE_MODES: RouteMode[] = ["walk", "transit", "car"];
/** 모든 구간이 이 거리 이하면 길찾기 기본값을 도보로 */
const WALKABLE_LEG_METERS = 1200;

/** 카카오톡 공유 + 링크 공유 + 네이버 지도 길찾기(도보/대중교통/자차) */
export default function CourseActions({ state, siteUrl, onTitleChange }: Props) {
  const [toast, setToast] = useState<string | null>(null);
  const [kakao, setKakao] = useState<KakaoSdk | null>(null);
  const places = filledStops(state.stops).map((s) => s.place);
  const canRoute = places.length >= 2;

  const longestLeg = places.slice(1).reduce((max, p, i) => Math.max(max, distanceMeters(places[i], p)), 0);
  const [pickedMode, setRouteMode] = useState<RouteMode | null>(null);
  const routeMode = pickedMode ?? (longestLeg <= WALKABLE_LEG_METERS ? "walk" : "transit");

  // 클릭 즉시 공유 팝업을 띄울 수 있도록 SDK를 미리 로드
  useEffect(() => {
    if (!KAKAO_JS_KEY) return;
    let cancelled = false;
    loadKakaoSdk()
      .then((sdk) => !cancelled && setKakao(sdk))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  function flash(message: string) {
    setToast(message);
    setTimeout(() => setToast(null), 2000);
  }

  function shareContent() {
    const url = buildShareUrl(siteUrl, state);
    const title = state.title || `${places[0]?.name ?? ""} 코스`;
    const text = `${title}\n${places.map((p, i) => `${i + 1}. ${p.name}`).join("\n")}`;
    return { url, title, text };
  }

  function handleKakaoShare() {
    if (!kakao) return;
    const { url, text } = shareContent();
    try {
      shareCourseToKakao(kakao, { text, url });
    } catch {
      flash("카카오톡 공유를 열지 못했어요. 링크 복사로 공유해주세요");
    }
  }

  async function handleShare() {
    const { url, title, text } = shareContent();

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
      flash("링크를 복사했어요. 메신저에 붙여넣어 공유하세요!");
    } catch {
      window.prompt("아래 링크를 복사해 공유하세요", url);
    }
  }

  function handleRoute() {
    const webUrl = naverWebRouteUrl(places, routeMode);
    if (!webUrl) return;
    if (!isMobile()) {
      window.open(webUrl, "_blank", "noopener,noreferrer");
      return;
    }
    const appUrl = naverAppRouteUrl(places, window.location.origin, routeMode);
    if (!appUrl) return;
    // 앱이 없으면 페이지가 그대로 보이므로 웹 길찾기로 대체
    const fallback = setTimeout(() => {
      if (document.visibilityState === "visible") window.location.href = webUrl;
    }, 1500);
    document.addEventListener("visibilitychange", () => clearTimeout(fallback), { once: true });
    window.location.href = appUrl;
  }

  const routeHint = !canRoute
    ? "장소를 2곳 이상 담으면 경로를 볼 수 있어요"
    : routeMode === "transit"
      ? places.length > 2
        ? "대중교통은 경유지를 지원하지 않아 처음→마지막 장소 경로로 열려요"
        : "네이버 지도에서 대중교통 경로로 열려요"
      : `모바일에선 네이버 지도 앱에서 경유지까지 ${TRAVEL_LABELS[routeMode].label} 경로로 열려요`;

  return (
    <div className="flex flex-col gap-3">
      <input
        value={state.title}
        onChange={(e) => onTitleChange(e.target.value)}
        placeholder="코스 이름 (예: 주말 성수 데이트)"
        maxLength={40}
        className="h-12 rounded-2xl bg-surface px-4 text-[15px] font-semibold text-ink outline-none ring-brand placeholder:font-normal placeholder:text-ink-muted focus:bg-white focus:ring-2"
      />

      {KAKAO_JS_KEY && (
        <button
          type="button"
          onClick={handleKakaoShare}
          disabled={places.length === 0 || !kakao}
          className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-[#FEE500] text-base font-bold text-[#191919] transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 fill-current">
            <path d="M12 3C6.48 3 2 6.58 2 11c0 2.85 1.86 5.35 4.66 6.77l-.95 3.49c-.08.31.27.56.54.38l4.16-2.76c.52.07 1.05.12 1.59.12 5.52 0 10-3.58 10-8S17.52 3 12 3z" />
          </svg>
          카카오톡으로 공유
        </button>
      )}
      <button
        type="button"
        onClick={handleShare}
        disabled={places.length === 0}
        className={`h-14 rounded-2xl text-base font-bold transition-colors disabled:opacity-40 ${
          KAKAO_JS_KEY ? "bg-surface text-ink-sub hover:bg-line-soft" : "bg-brand text-white hover:bg-brand-strong"
        }`}
      >
        {KAKAO_JS_KEY ? "링크 복사 · 다른 앱으로 공유" : "코스 공유하기"}
      </button>

      <div className="mt-2 flex flex-col gap-2">
        <div role="radiogroup" aria-label="길찾기 이동 수단" className="grid grid-cols-3 rounded-2xl bg-surface p-1">
          {ROUTE_MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={routeMode === mode}
              onClick={() => setRouteMode(mode)}
              className={`h-9 rounded-xl text-sm font-semibold transition-all ${
                routeMode === mode ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink-sub"
              }`}
            >
              {TRAVEL_LABELS[mode].icon} {TRAVEL_LABELS[mode].label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={handleRoute}
          disabled={!canRoute}
          className="h-14 rounded-2xl bg-naver text-base font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          네이버 지도로 경로 보기
        </button>
      </div>
      <p className="text-center text-xs text-ink-muted" aria-live="polite">
        {toast ?? routeHint}
      </p>
    </div>
  );
}
