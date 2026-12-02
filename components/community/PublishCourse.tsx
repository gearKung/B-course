"use client";

import Link from "next/link";
import { useState } from "react";
import CoverPicker, { type CoverChoice } from "@/components/community/CoverPicker";
import Sheet from "@/components/ui/Sheet";
import { btn, chip, sectionDesc } from "@/components/ui/toss";
import { logEvent } from "@/lib/analytics";
import { NICKNAME_MAX, rememberMyPost, themeOf, TITLE_MAX, USER_THEMES, type CommunityTheme } from "@/lib/community";
import { nightsLabel } from "@/lib/course/date";
import { filledStops } from "@/lib/course/reducer";
import { resolveRegionCenter } from "@/lib/course/regions";
import { buildSchedule, isStayStop } from "@/lib/course/schedule";
import { encodeCourse } from "@/lib/course/share";
import type { CourseState } from "@/lib/course/types";

const NICKNAME_KEY = "bcourse:nickname:v1";

/** 코스 날짜·숙소로 테마 짐작 (올리는 사람이 바꿀 수 있다) */
function guessTheme(state: CourseState, nights: number): CommunityTheme {
  const places = filledStops(state.stops).map((s) => s.place);
  if (places.some((p) => /글램핑|캠핑/.test(p.category))) return "glamping";
  if (nights > 0) return "trip";
  if (state.date && /-12-(2[0-5])$/.test(state.date)) return "christmas";
  return "date";
}

/**
 * 코스 아래 "모두의 코스에 올리기": 이름·닉네임·테마·대표 사진을 정해 올리면 /courses 게시판에 보이고 조회수로 순위가 정해진다.
 * 대표 사진은 직접 올리거나 코스 장소 사진 중에서 고른다. 메모는 기본으로 빼고, 고르면 같이 올린다 (예약자 이름 등이 들어가기 쉬워서).
 * 올린 코스를 지울 수 있는 열쇠는 이 브라우저에 보관한다
 */
export default function PublishCourse({ state }: { state: CourseState }) {
  const places = filledStops(state.stops);
  const schedule = state.startTime ? buildSchedule(state.stops, state.startTime, state.travelPref) : null;
  const nights = Math.max(state.nights, schedule?.nights ?? places.filter(isStayStop).length);
  const area = state.region.hotspotId ? resolveRegionCenter(state.region.provinceId, state.region.hotspotId).name : null;
  // 대표 사진 후보: 코스 장소 (같은 숙소를 두 번 담았으면 한 번만)
  const coverPlaces = [...new Map(places.map((s) => [s.place.id, { place: s.place, categoryId: s.categoryId }])).values()];
  const memoCount = places.filter((s) => s.memo.trim()).length;

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [nickname, setNickname] = useState("");
  const [theme, setTheme] = useState<CommunityTheme>("date");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [postedId, setPostedId] = useState<string | null>(null);
  const [cover, setCover] = useState<CoverChoice | null>(null);
  const [includeMemos, setIncludeMemos] = useState(false);

  function start() {
    setTitle(state.title.trim() || `${area ?? places[0]?.place.name ?? ""} ${nights > 0 ? nightsLabel(nights) : "데이트"} 코스`.trim());
    try {
      setNickname(localStorage.getItem(NICKNAME_KEY) ?? "");
    } catch {
      // 저장소를 못 쓰면 빈칸
    }
    setTheme(guessTheme(state, nights));
    setCover(coverPlaces[0] ? { kind: "place", placeId: coverPlaces[0].place.id } : null);
    setIncludeMemos(false);
    setError(null);
    setPostedId(null);
    setOpen(true);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          course: encodeCourse({ ...state, nights }),
          title,
          nickname,
          theme,
          region: state.region.hotspotId ? `${state.region.provinceId}.${state.region.hotspotId}` : null,
          includeMemos,
          coverPlaceId: cover?.kind === "place" ? cover.placeId : undefined,
          coverImage: cover?.kind === "upload" ? cover.data : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; token?: string | null; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error ?? "코스를 올리지 못했어요. 잠시 후 다시 시도해 주세요");
      if (data.token) rememberMyPost(data.id, data.token, title);
      try {
        localStorage.setItem(NICKNAME_KEY, nickname.trim());
      } catch {
        // 무시
      }
      setPostedId(data.id);
      logEvent("community_publish", { places: places.length, theme, nights, cover: cover?.kind ?? "none", memos: includeMemos });
    } catch (err) {
      setError(err instanceof Error ? err.message : "코스를 올리지 못했어요");
    } finally {
      setBusy(false);
    }
  }

  const input = "h-12 w-full rounded-xl bg-surface px-4 text-[15px] font-semibold text-ink outline-none ring-brand placeholder:font-normal placeholder:text-ink-muted focus:ring-2";

  return (
    <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-line-soft bg-surface-soft p-4 sm:flex-row sm:items-center">
      <div className="flex flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-bold text-ink">🏆 모두의 코스에 올리기</span>
        <span className={sectionDesc}>다른 사람들이 보고 따라 할 수 있게 공개해요. 많이 볼수록 인기 순위에 올라가요.</span>
      </div>
      <button type="button" onClick={start} disabled={places.length < 2} className={btn("dark", "md", "sm:w-auto")}>
        {places.length < 2 ? "2곳 이상 담으면 올릴 수 있어요" : "코스 올리기"}
      </button>

      {open && (
        <Sheet title={postedId ? "코스를 올렸어요" : "모두의 코스에 올리기"} onClose={() => setOpen(false)}>
          {postedId ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <span className="text-5xl" aria-hidden="true">
                🎉
              </span>
              <p className="text-lg font-bold text-ink">{title}</p>
              <p className="text-sm text-ink-sub">이제 누구나 볼 수 있어요. 많이 볼수록 순위가 올라가요.</p>
              <div className="mt-3 flex w-full flex-col gap-2">
                <Link href={`/courses/${postedId}`} className={btn("primary", "xl", "w-full")}>
                  올린 코스 보기
                </Link>
                <Link href="/courses" className={btn("gray", "xl", "w-full")}>
                  모두의 코스 둘러보기
                </Link>
              </div>
            </div>
          ) : (
            <form
              className="flex flex-col gap-5"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <label className="flex flex-col gap-2">
                <span className="text-sm font-bold text-ink">코스 이름</span>
                <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={TITLE_MAX} required minLength={2} className={input} placeholder="예: 성수 비 오는 날 실내 데이트" />
              </label>
              <label className="flex flex-col gap-2">
                <span className="text-sm font-bold text-ink">
                  닉네임 <span className="font-normal text-ink-muted">(안 쓰면 익명)</span>
                </span>
                <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={NICKNAME_MAX} className={input} placeholder="익명" />
              </label>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-bold text-ink">테마</span>
                <div className="flex flex-wrap gap-1.5">
                  {USER_THEMES.map((id) => {
                    const t = themeOf(id);
                    return (
                      <button key={id} type="button" aria-pressed={theme === id} onClick={() => setTheme(id)} className={chip(theme === id)}>
                        {t.emoji} {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-bold text-ink">
                  대표 사진 <span className="font-normal text-ink-muted">(직접 올리거나 장소 사진 중에서 고르기)</span>
                </span>
                <CoverPicker places={coverPlaces} value={cover} onChange={setCover} />
              </div>
              <div className="rounded-xl bg-surface-soft px-4 py-3 text-[13px] leading-5 text-ink-sub ring-1 ring-inset ring-line-soft">
                <p className="font-semibold text-ink">{places.map((s) => s.place.name).join(" → ")}</p>
                <p className="mt-1">{[area, `${places.length}곳`, nightsLabel(nights)].filter(Boolean).join(" · ")}</p>
                {memoCount > 0 ? (
                  <label className="mt-2.5 flex cursor-pointer items-start gap-2.5 border-t border-line-soft pt-2.5">
                    <input
                      type="checkbox"
                      checked={includeMemos}
                      onChange={(e) => setIncludeMemos(e.target.checked)}
                      className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#3182f6]"
                    />
                    <span>
                      <span className="font-bold text-ink">메모도 같이 올리기</span> (메모 {memoCount}개)
                      <span className="block text-xs text-ink-muted">예약자 이름·연락처처럼 남에게 보이면 안 되는 내용은 지우고 올려 주세요.</span>
                    </span>
                  </label>
                ) : (
                  <p className="mt-1 text-xs text-ink-muted">장소에 메모를 쓰면 메모도 같이 올릴 수 있어요.</p>
                )}
              </div>
              <p className="text-xs leading-5 text-ink-muted">
                올린 코스와 사진은 누구나 볼 수 있어요. 이름·메모에 연락처·주소·광고는 쓸 수 없고, 다른 사람 얼굴이나 남의 사진은 올리지 말아 주세요. 신고가 3번 쌓이면 숨겨지고, 이 브라우저에서 올린 코스는 직접 지울 수 있어요.
              </p>
              {error && (
                <p role="alert" className="text-sm font-semibold text-danger">
                  {error}
                </p>
              )}
              <button type="submit" disabled={busy || title.trim().length < 2} className={btn("primary", "xl", "w-full")}>
                {busy ? "올리는 중… (장소 사진도 같이 담고 있어요)" : "올리기"}
              </button>
            </form>
          )}
        </Sheet>
      )}
    </div>
  );
}
