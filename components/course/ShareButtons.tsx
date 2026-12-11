"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Sheet from "@/components/ui/Sheet";
import { btn } from "@/components/ui/toss";
import { placeholderName } from "@/lib/course/categories";
import { addDays, formatCourseRange, nightsLabel, shortCourseDate, todayKst } from "@/lib/course/date";
import { MAX_WAYPOINTS } from "@/lib/course/naver-links";
import { droppedWaypoints, openNaverRoute } from "@/lib/course/open-route";
import { filledStops } from "@/lib/course/reducer";
import { buildSchedule, courseDays, formatClock } from "@/lib/course/schedule";
import { buildShareUrl } from "@/lib/course/share";
import type { CourseState } from "@/lib/course/types";
import { logEvent } from "@/lib/analytics";
import { keepShortUrl, useShortUrl } from "@/lib/use-short-url";
import { KAKAO_JS_KEY, loadKakaoSdk, shareCourseToKakao } from "@/lib/kakao-share";

type Props = {
  state: CourseState;
  /** 공유 링크의 주소. 접속 중인 주소(localhost, 미리보기 도메인 등)가 아니라 대표 도메인을 쓴다 */
  siteUrl: string;
  /** inline: 시간표 카드 아래(컴퓨터) / bar: 화면 아래 고정 막대(휴대폰, 카카오톡·링크만) / tools: 휴대폰 코스 카드 안의 경로 보기·사진 저장 */
  variant: "inline" | "bar" | "tools";
};

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

const KakaoIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 shrink-0 fill-current">
    <path d="M12 3C6.48 3 2 6.58 2 11c0 2.85 1.86 5.35 4.66 6.77l-.95 3.49c-.08.31.27.56.54.38l4.16-2.76c.52.07 1.05.12 1.59.12 5.52 0 10-3.58 10-8S17.52 3 12 3z" />
  </svg>
);

/** 카카오톡 공유 · 링크 복사 · 네이버 지도 경로 · 코스 사진 저장 */
export default function ShareButtons({ state, siteUrl, variant }: Props) {
  const [toast, setToast] = useState<string | null>(null);
  const [kakao, setKakao] = useState<KakaoSdk | null>(null);
  const places = filledStops(state.stops).map((s) => s.place);
  const canRoute = places.length >= 2;
  const dropped = droppedWaypoints(places);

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
    setTimeout(() => setToast(null), 2200);
  }

  // 카톡·메신저에 보낼 주소는 짧은 링크(/s/…)로. 미리 만들어 두고, 아직 없으면 긴 주소를 그대로 쓴다
  const longUrl = places.length > 0 ? buildShareUrl(siteUrl, state) : null;
  const shortUrl = useShortUrl(longUrl);

  function shareContent() {
    const long = longUrl ?? buildShareUrl(siteUrl, state);
    const url = shortUrl ?? long;
    const title = state.title || `${places[0]?.name ?? ""} 코스`;
    // "15:00 2. 카페 어니언 (Plan B: 카페 레이어드, 블루보틀)" — 시간표를 짰을 때만 시각을 붙인다
    const schedule = state.startTime ? buildSchedule(state.stops, state.startTime, state.travelPref, state.nights) : null;
    // 아직 정하지 않은 칸도 순서대로 ("13:40 2. ☕ 카페 (아직 안 정함)"). 빈 숙소 칸은 시각 없이
    const itemByKey = new Map(schedule?.items.map((it) => [it.stop.key, it]) ?? []);
    const slotByKey = new Map(schedule?.slots.map((s) => [s.key, s]) ?? []);
    const lines = state.stops.map((stop, i) => {
      const at = itemByKey.get(stop.key)?.arrive ?? slotByKey.get(stop.key)?.arrive;
      const time = at !== undefined ? `${formatClock(at).text} ` : "";
      if (!stop.place) {
        const { emoji, name } = placeholderName(stop.categoryId);
        return `${time}${i + 1}. ${emoji} ${name} (아직 안 정함)`;
      }
      const planB = stop.alternates?.length ? ` (Plan B: ${stop.alternates.map((a) => a.name).join(", ")})` : "";
      return `${time}${i + 1}. ${stop.place.name}${planB}`;
    });
    // 날짜를 골랐으면 제목 아래에 "12월 7일(월)" / "12월 24일(목) ~ 12월 26일(토) · 2박 3일"
    const nights = Math.max(state.nights, schedule?.nights ?? 0);
    const days = nights > 0 ? nightsLabel(nights) : null;
    const when = state.date ? `\n${[formatCourseRange(state.date, nights), days].filter(Boolean).join(" · ")}` : days ? `\n${days}` : "";
    return { url, long, title, text: `${title}${when}\n${lines.join("\n")}` };
  }

  /** 짧은 링크로 보냈으면 1년 보관으로 늘린다 (미리 만들어 둔 것은 2일 뒤 사라짐) */
  function keepShared({ url, long }: { url: string; long: string }) {
    if (url !== long) keepShortUrl(long);
  }

  function handleKakao() {
    if (!kakao) return;
    logEvent("share_kakao", { places: places.length });
    const { url, long, title } = shareContent();
    keepShared({ url, long });
    // 미리보기 이미지는 코스 내용이 담긴 긴 주소(?c=)로 만든다 (app/og/route.tsx)
    const imageUrl = `${siteUrl.replace(/\/+$/, "")}/og${new URL(long).search}`;
    try {
      shareCourseToKakao(kakao, { title, description: places.map((p) => p.name).join(" → "), url, imageUrl });
    } catch {
      flash("카카오톡 공유를 열지 못했어요. 링크 복사로 공유해주세요");
    }
  }

  async function handleLink() {
    logEvent("share_link", { places: places.length });
    const { url, long, title, text } = shareContent();
    keepShared({ url, long });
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

  // 인스타그램 스토리용 세로 사진 (app/og/route.tsx의 format=story). 휴대폰은 공유 창(앨범 저장·인스타), 컴퓨터는 파일로 저장.
  // 여러 날 코스는 한 장에 다 담기 어려워서 하루씩(&day=2) 고르거나 모든 날을 한 번에 여러 장으로 저장한다
  const days = courseDays(state.stops, state.nights);
  /** 사진으로 저장할 수 있는 날: 장소를 담은 날만 (이름은 고르는 창에 미리 보여 준다) */
  const photoDays =
    days.total > 1
      ? Array.from({ length: days.total }, (_, k) => k + 1).flatMap((day) => {
          const names = state.stops.flatMap((s) => (s.place && days.dayOf.get(s.key) === day ? [s.place.name] : []));
          return names.length > 0 ? [{ day, names }] : [];
        })
      : [];
  /** 만드는 중인 사진: "course"(코스 한 장) / "day-2" / "all" */
  const [savingImage, setSavingImage] = useState<string | null>(null);
  const [pickDay, setPickDay] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);

  function handleImage() {
    // 장소를 담은 날이 이틀 이상이면 어느 날을 저장할지 고른다
    if (photoDays.length > 1) {
      setPickError(null);
      setPickDay(true);
      return;
    }
    void saveImages([null], "course");
  }

  /** list: 저장할 날 (null = 코스 전체 한 장) */
  async function saveImages(list: (number | null)[], what: string) {
    if (savingImage) return;
    setSavingImage(what);
    setPickError(null);
    logEvent("save_image", { places: places.length, images: list.length, day: list.length === 1 ? (list[0] ?? 0) : -1 });
    try {
      const { long, title } = shareContent();
      const baseName = title.replace(/[\\/:*?"<>|]/g, "").slice(0, 40) || "코스";
      // v: 그림 모양을 바꿀 때마다 올린다 (같은 주소면 CDN이 예전 그림을 최대 7일 보여 준다)
      const files = await Promise.all(
        list.map(async (day) => {
          const res = await fetch(`/og${new URL(long).search}&format=story&v=3${day ? `&day=${day}` : ""}`);
          if (!res.ok) throw new Error("image");
          return new File([await res.blob()], `${baseName}${day ? ` ${day}일차` : ""}.png`, { type: "image/png" });
        }),
      );
      if (isMobile() && navigator.canShare?.({ files })) {
        try {
          await navigator.share({ files, title });
          setPickDay(false);
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
        }
      }
      // 여러 장이면 조금씩 띄워 내려받는다 (한꺼번에 누르면 브라우저가 일부를 막는다)
      files.forEach((file, k) =>
        setTimeout(() => {
          const href = URL.createObjectURL(file);
          const a = document.createElement("a");
          a.href = href;
          a.download = file.name;
          a.click();
          setTimeout(() => URL.revokeObjectURL(href), 1000);
        }, k * 400),
      );
      setPickDay(false);
      flash(files.length > 1 ? `코스 사진 ${files.length}장을 저장했어요. 인스타그램 스토리에 올려 보세요!` : "코스 사진을 저장했어요. 인스타그램 스토리에 올려 보세요!");
    } catch {
      const message = "사진을 만들지 못했어요. 잠시 후 다시 시도해주세요";
      if (pickDay) setPickError(message);
      else flash(message);
    } finally {
      setSavingImage(null);
    }
  }

  function handleRoute() {
    if (!canRoute) {
      flash("장소를 2곳 이상 담으면 경로를 볼 수 있어요");
      return;
    }
    if (dropped > 0) flash(`네이버 지도는 경유지를 ${MAX_WAYPOINTS}곳까지만 지원해 뒤쪽 ${dropped}곳은 빠져요`);
    logEvent("open_route", { places: places.length });
    openNaverRoute(places);
  }

  const bar = variant === "bar";
  const tools = variant === "tools";
  const base = `flex items-center justify-center gap-1.5 rounded-2xl font-bold transition-opacity hover:opacity-90 disabled:opacity-40 ${bar ? "h-12 text-sm" : "h-12 text-[15px]"}`;
  const routeButton = (label: string, extra: string) => (
    <button type="button" onClick={handleRoute} disabled={places.length === 0} className={`${base} ${extra} bg-[#00843d] text-white`}>
      {label}
    </button>
  );

  return (
    <div className={`relative ${tools ? "mt-4" : ""}`}>
      {toast && (
        <p
          role="status"
          className={`absolute left-1/2 z-10 w-max max-w-[90vw] -translate-x-1/2 rounded-xl bg-ink/90 px-3 py-2 text-center text-xs font-medium text-white ${bar ? "bottom-full mb-2" : "-top-12"}`}
        >
          {toast}
        </p>
      )}
      {tools ? (
        // 휴대폰: 코스 카드 안(투표 아래)에 경로 보기 · 사진 저장. 글자가 길어 한 줄에 하나씩
        <div className="flex flex-col gap-2">
          {routeButton("네이버 지도로 경로 보기", "w-full")}
          <button
            type="button"
            onClick={handleImage}
            disabled={places.length === 0 || Boolean(savingImage)}
            className={`${base} w-full bg-surface text-ink-sub`}
          >
            {savingImage ? "사진 만드는 중…" : "📷 코스 사진으로 저장"}
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          {KAKAO_JS_KEY && (
            <button type="button" onClick={handleKakao} disabled={places.length === 0 || !kakao} className={`${base} flex-1 bg-[#FEE500] text-[#191919]`}>
              <KakaoIcon />
              {bar ? "카카오톡 공유" : "카카오톡으로 공유"}
            </button>
          )}
          <button type="button" onClick={handleLink} disabled={places.length === 0} className={`${base} flex-1 bg-surface text-ink-sub`}>
            링크 복사
          </button>
          {/* 휴대폰 아래 고정 막대는 보내기 두 개만 (경로·사진은 코스 카드 안 tools) */}
          {!bar && routeButton("네이버 지도 경로", "flex-1")}
        </div>
      )}
      {variant === "inline" && (
        <button
          type="button"
          onClick={handleImage}
          disabled={places.length === 0 || Boolean(savingImage)}
          className="mt-2 flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl text-sm font-semibold text-ink-sub transition-colors hover:bg-surface disabled:opacity-40"
        >
          {savingImage ? "사진 만드는 중…" : "📷 인스타 스토리용 사진으로 저장"}
        </button>
      )}

      {/* 여러 날 코스: 어느 날을 사진으로 저장할지 (휴대폰 아래 고정 막대 안에서 열려도 화면 전체를 덮게 body에 그린다) */}
      {pickDay &&
        createPortal(
          <Sheet title="어느 날 코스를 저장할까요?" onClose={() => !savingImage && setPickDay(false)}>
            <p className="mb-3 text-[13px] leading-5 text-ink-sub">여러 날 일정은 한 장에 다 담기 어려워서, 하루씩 사진 한 장으로 만들어요.</p>
            <ul className="flex flex-col gap-2">
              {photoDays.map(({ day, names }) => (
                <li key={day}>
                  <button
                    type="button"
                    onClick={() => void saveImages([day], `day-${day}`)}
                    disabled={Boolean(savingImage)}
                    className="flex w-full items-center gap-3 rounded-2xl bg-surface-soft px-4 py-3 text-left transition-colors hover:bg-brand-soft/60 disabled:opacity-60"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[15px] font-bold text-ink">
                        {day}일차 <span className="text-[13px] font-semibold text-ink-muted">· {shortCourseDate(addDays(state.date ?? todayKst(), day - 1))}</span>
                      </span>
                      <span className="truncate text-[13px] text-ink-sub">{names.join(" → ")}</span>
                    </span>
                    <span className="shrink-0 text-[13px] font-bold text-brand">{savingImage === `day-${day}` ? "만드는 중…" : `${names.length}곳 · 저장`}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => void saveImages(photoDays.map((d) => d.day), "all")}
              disabled={Boolean(savingImage)}
              className={btn("primary", "lg", "mt-3 w-full")}
            >
              {savingImage === "all" ? "사진 만드는 중…" : `모든 날 한 번에 저장 (${photoDays.length}장)`}
            </button>
            {pickError && (
              <p role="status" className="mt-2 text-[13px] text-danger">
                {pickError}
              </p>
            )}
          </Sheet>,
          document.body,
        )}
    </div>
  );
}
