"use client";

import { useState, type ReactNode } from "react";
import { ProviderMark, type LoginProvider } from "@/components/auth/LoginButtons";
import CoverPicker from "@/components/community/CoverPicker";
import { btn, chip } from "@/components/ui/toss";
import { nameProblem, NICKNAME_MAX, themeOf, TITLE_MAX, USER_THEMES, type CommunityTheme } from "@/lib/community";
import { nightsLabel } from "@/lib/course/date";
import { filledStops } from "@/lib/course/reducer";
import { resolveRegionCenter } from "@/lib/course/regions";
import { buildSchedule, courseDays, formatClock } from "@/lib/course/schedule";
import type { CourseSnapshot, RegionSelection } from "@/lib/course/types";
import type { ShareSettings } from "@/lib/my-courses";

/** 로그인한 사람 (/api/auth/me). displayName: 정해 둔 표시 이름 / suggestedName: 처음일 때 칸에 넣어 둘 이름 */
export type ShareUser = { nickname: string; provider: LoginProvider; providerLabel: string; displayName: string | null; suggestedName: string };

/** 공개 설정 창에 필요한 코스 정보: 장소·대표 사진 후보·시간표·메모 수·지역 이름·묵는 밤 */
export function describeCourse(course: CourseSnapshot, region: RegionSelection) {
  const places = filledStops(course.stops);
  const schedule = course.startTime ? buildSchedule(course.stops, course.startTime, course.travelPref ?? "transit", course.nights ?? 0) : null;
  // 묵는 밤: 고른 기간과 코스의 날 수(장소를 담은 마지막 날, 그날 밤 숙소가 있으면 다음 날까지) 중 큰 쪽
  const nights = Math.max(course.nights ?? 0, courseDays(course.stops, course.nights ?? 0).endDay - 1);
  const area = region.hotspotId ? resolveRegionCenter(region.provinceId, region.hotspotId).name : null;
  // 대표 사진 후보: 코스 장소 (같은 숙소를 두 번 담았으면 한 번만)
  const coverPlaces = [...new Map(places.map((s) => [s.place.id, { place: s.place, categoryId: s.categoryId }])).values()];
  const memoCount = places.filter((s) => s.memo.trim()).length;
  // "12:00~18:36" (여러 날이면 "12:00 ~ 3일차 16:15")
  const timeRange = schedule
    ? schedule.overnight
      ? `${formatClock(schedule.start).text} ~ ${schedule.nights + 1}일차 ${formatClock(schedule.end).text}`
      : `${formatClock(schedule.start).text}~${formatClock(schedule.end).text}`
    : "";
  return { places, schedule, nights, area, coverPlaces, memoCount, timeRange };
}

/** 코스 날짜·숙소로 테마 짐작 (공개하는 사람이 바꿀 수 있다) */
function guessTheme(course: CourseSnapshot, info: ReturnType<typeof describeCourse>): CommunityTheme {
  if (info.places.some((s) => /글램핑|캠핑/.test(s.place.category))) return "glamping";
  if (info.nights > 0) return "trip";
  if (course.date && /-12-(2[0-5])$/.test(course.date)) return "christmas";
  if (course.date && /-(12-(2[6-9]|3[01])|01-01)$/.test(course.date)) return "yearend";
  return "date";
}

/** 처음 공개할 때 미리 채워 둘 값 (이름·테마는 코스에서 짐작, 메모는 끄고 시간표는 켠다) */
export function defaultShareSettings(course: CourseSnapshot, region: RegionSelection): ShareSettings {
  const info = describeCourse(course, region);
  return {
    title: course.title.trim() || `${info.area ?? info.places[0]?.place.name ?? ""} ${info.nights > 0 ? nightsLabel(info.nights) : "데이트"} 코스`.trim(),
    theme: guessTheme(course, info),
    coverPlaceId: info.coverPlaces[0]?.place.id ?? null,
    includeMemos: false,
    includeTimes: true,
  };
}

const input = "h-12 w-full rounded-xl bg-surface px-4 text-base sm:text-[15px] font-semibold text-ink outline-none ring-brand placeholder:font-normal placeholder:text-ink-muted focus:ring-2";

/**
 * 모두의 코스 공개 설정: 코스 이름·표시 이름·테마·대표 사진과 공개 범위(시간표·메모).
 * 코스 만들기 화면의 "모두의 코스에 올리기"와 "내 코스" 화면의 "공개 설정"이 같이 쓴다. 처음 값은 initial (바뀌면 key로 새로 그린다)
 */
export default function ShareForm({
  course,
  region,
  initial,
  user,
  submitLabel,
  busy,
  busyLabel = "공개하는 중…",
  error,
  onSubmit,
  onLogout,
  footer,
}: {
  course: CourseSnapshot;
  region: RegionSelection;
  initial: ShareSettings;
  user: ShareUser;
  submitLabel: string;
  busy: boolean;
  busyLabel?: string;
  error: string | null;
  onSubmit: (settings: ShareSettings, displayName: string) => void;
  onLogout?: () => void;
  /** 맨 아래 덧붙일 것 (예: 공개 끄기) */
  footer?: ReactNode;
}) {
  const info = describeCourse(course, region);
  const [title, setTitle] = useState(initial.title);
  /** 표시 이름 (작성자로 보이는 이름). 정해 둔 이름이 있으면 그걸, 처음이면 로그인 닉네임(가려진 이름이면 빈칸) */
  const [displayName, setDisplayName] = useState(user.suggestedName);
  const [theme, setTheme] = useState<CommunityTheme>(initial.theme);
  /** 대표 사진으로 쓸 장소 id (고른 장소가 코스에서 빠졌으면 첫 장소) */
  const [cover, setCover] = useState<string | null>(
    info.coverPlaces.some((c) => c.place.id === initial.coverPlaceId) ? initial.coverPlaceId : (info.coverPlaces[0]?.place.id ?? null),
  );
  const [includeMemos, setIncludeMemos] = useState(initial.includeMemos);
  /** 시간표(몇 시에 어디)도 공개할지. 시작 시각을 정한 코스만 고를 수 있다 (정하지 않았으면 값만 그대로 둔다) */
  const [includeTimes, setIncludeTimes] = useState(initial.includeTimes);

  // 표시 이름을 적는 동안 바로 알려 준다 (빈칸일 땐 조용히, 버튼만 막는다)
  const nameInput = displayName.trim();
  const nameError = nameInput.length === 0 ? "" : nameProblem(nameInput);

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ title, theme, coverPlaceId: cover, includeMemos, includeTimes }, displayName);
      }}
    >
      <label className="flex flex-col gap-2">
        <span className="text-sm font-bold text-ink">코스 이름</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={TITLE_MAX} required minLength={2} className={input} placeholder="예: 성수 비 오는 날 실내 데이트" />
      </label>
      <div className="flex flex-col gap-2">
        <label htmlFor="display-name" className="text-sm font-bold text-ink">
          표시 이름 <span className="font-normal text-ink-muted">(작성자로 보여요)</span>
        </label>
        <input
          id="display-name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          maxLength={NICKNAME_MAX}
          required
          className={input}
          placeholder="예: 성수데이트러"
          aria-describedby="display-name-help"
        />
        <p id="display-name-help" className={`text-xs leading-5 ${nameError ? "font-semibold text-danger" : "text-ink-muted"}`}>
          {nameError ||
            (user.displayName
              ? "바꾸면 예전에 공개한 코스에도 새 이름이 보여요. 같은 이름은 한 사람만 쓸 수 있어요."
              : "실명 대신 별명을 써도 돼요. 한 번 정하면 다음부터 자동으로 들어가요. 같은 이름은 한 사람만 쓸 수 있어요.")}
        </p>
        {/* 어느 계정으로 들어왔는지는 본인만 본다 */}
        <p className="flex items-center gap-1.5 text-xs text-ink-muted">
          <ProviderMark provider={user.provider} />
          {user.providerLabel} 계정으로 로그인됨
          {onLogout && (
            <>
              <span aria-hidden="true">·</span>
              <button type="button" onClick={onLogout} className="font-medium underline-offset-2 hover:text-ink-sub hover:underline">
                로그아웃
              </button>
            </>
          )}
        </p>
      </div>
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
          대표 사진 <span className="font-normal text-ink-muted">(코스 장소 사진 중에서 고르기)</span>
        </span>
        <CoverPicker places={info.coverPlaces} value={cover} onChange={setCover} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-bold text-ink">
          공개 범위 <span className="font-normal text-ink-muted">(나중에 내 코스에서 바꿀 수 있어요)</span>
        </span>
        <div className="rounded-xl bg-surface-soft px-4 py-3 text-[13px] leading-5 text-ink-sub ring-1 ring-inset ring-line-soft">
          <p className="font-semibold text-ink">{info.places.map((s) => s.place.name).join(" → ")}</p>
          <p className="mt-1">{[info.area, `${info.places.length}곳`, nightsLabel(info.nights)].filter(Boolean).join(" · ")}</p>
          {/* 시간표: 시간을 안 정하는 사람도 있어서 고르게 한다 (끄면 장소 순서와 이동 시간만) */}
          {info.schedule ? (
            <label className="mt-2.5 flex cursor-pointer items-start gap-2.5 border-t border-line-soft pt-2.5">
              <input type="checkbox" checked={includeTimes} onChange={(e) => setIncludeTimes(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#3182f6]" />
              <span>
                <span className="font-bold text-ink">시간표도 공개하기</span> ({info.timeRange})
                <span className="block text-xs text-ink-muted">끄면 몇 시에 어디 가는지는 빼고, 장소 순서와 이동 시간만 보여요.</span>
              </span>
            </label>
          ) : (
            <p className="mt-1 text-xs text-ink-muted">시작 시각을 정하지 않아 장소 순서와 이동 시간만 보여요.</p>
          )}
          {info.memoCount > 0 ? (
            <label className="mt-2.5 flex cursor-pointer items-start gap-2.5 border-t border-line-soft pt-2.5">
              <input type="checkbox" checked={includeMemos} onChange={(e) => setIncludeMemos(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#3182f6]" />
              <span>
                <span className="font-bold text-ink">메모도 공개하기</span> (메모 {info.memoCount}개)
                <span className="block text-xs text-ink-muted">예약자 이름·연락처처럼 남에게 보이면 안 되는 내용은 지우고 공개해 주세요. 끄면 메모는 나만 봐요.</span>
              </span>
            </label>
          ) : (
            <p className="mt-1 text-xs text-ink-muted">장소에 메모를 쓰면 메모도 공개할지 고를 수 있어요. 고르기 전엔 나만 봐요.</p>
          )}
        </div>
      </div>
      <p className="text-xs leading-5 text-ink-muted">
        공개한 코스와 사진, 표시 이름은 누구나 볼 수 있어요. 이름·메모에 연락처·주소·광고는 쓸 수 없어요. 로그인한 서로 다른 3명이 신고하면 숨겨져요. 공개는 내 코스에서 언제든 끄거나 범위를 바꿀 수
        있고, 코스를 고쳐 저장하면 공개된 코스에도 바로 반영돼요.
      </p>
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy || title.trim().length < 2 || !nameInput || Boolean(nameError)} className={btn("primary", "xl", "w-full")}>
        {busy ? busyLabel : submitLabel}
      </button>
      {footer}
    </form>
  );
}
