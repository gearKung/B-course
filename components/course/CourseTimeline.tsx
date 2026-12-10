"use client";

import { Fragment, useState, type ReactNode } from "react";
import PlaceThumb from "@/components/course/PlaceThumb";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from "@/components/ui/icons";
import { btn } from "@/components/ui/toss";
import { logEvent } from "@/lib/analytics";
import { getCategory, placeholderName } from "@/lib/course/categories";
import { addDays, dayNotice, formatCourseDate, nightsLabel, shortCourseDate, todayKst } from "@/lib/course/date";
import { distanceMeters, formatDistance, formatMinutes, TRAVEL_LABELS, walkMinutes, type TravelEstimate } from "@/lib/course/geo";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import { hoursWarning } from "@/lib/course/open-hours";
import {
  buildSchedule,
  dayEndIndex,
  formatClock,
  legBetween,
  legTravel,
  MAX_NIGHTS,
  MAX_STAY,
  MIN_STAY,
  STAY_STEP,
  stayOf,
  stayTimesOf,
  type CourseDays,
  type ScheduleItem,
} from "@/lib/course/schedule";
import { MAX_ALTERNATES, type CourseAction, type CourseState, type CourseStop, type Place } from "@/lib/course/types";

type Props = {
  state: CourseState;
  dispatch: (action: CourseAction) => void;
  /** 코스 위 안내 (예: 지난번 코스 이어서 보기) */
  notice?: ReactNode;
  /** 카드 맨 아래 (컴퓨터: 공유 버튼) */
  footer?: ReactNode;
  /** 빈 코스일 때 "코스 자동으로 짜기" (없으면 버튼을 숨긴다) */
  onAutoBuild?: () => void;
  autoBuilding?: boolean;
  autoError?: string | null;
  /** 자동으로 짤 지역 이름 ("성수·서울숲"). 없으면 아직 동네를 안 고름 → 누르면 지역부터 고른다 */
  regionName?: string;
  /** 여러 날 코스: 칸마다 몇째 날인지 (lib/course/schedule.ts courseDays) */
  days?: CourseDays;
  /** 보고 있는 날 (null = 전체 일정). 하루짜리 코스면 null */
  viewDay?: number | null;
  onViewDay?: (day: number | null) => void;
};

/** 날짜 띠: "1일차 · 12/24(목)" */
export function dayLabel(day: number, date: string | null) {
  return `${day}일차 · ${shortCourseDate(addDays(date ?? todayKst(), day - 1))}`;
}

type Leg = TravelEstimate & { meters: number };

const lastCategory = (p: Place) => p.category.split(" > ").slice(-1)[0];

/** 원래 장소에서 후보까지: "120m · 도보 2분" (멀면 거리만) */
function altDistance(from: Place, to: Place) {
  const m = distanceMeters(from, to);
  return m <= 1000 ? `${formatDistance(m)} · 도보 ${walkMinutes(m)}분` : formatDistance(m);
}

/** 화면 밖을 누르면 닫히는 작은 팝업 (⋯ 메뉴, 머무는 시간) */
function Popover({ onClose, children, className = "", align = "right" }: { onClose: () => void; children: ReactNode; className?: string; align?: "left" | "right" }) {
  return (
    <>
      {/* 상단 메뉴(z-40)·아래 공유 막대 위까지 덮어야 어디를 눌러도 닫힌다 */}
      <button type="button" aria-label="닫기" onClick={onClose} className="fixed inset-0 z-[60] cursor-default" />
      <div className={`absolute ${align === "left" ? "left-0" : "right-0"} top-full z-[61] mt-1 rounded-2xl bg-white p-1.5 shadow-card-hover ring-1 ring-line-soft ${className}`}>{children}</div>
    </>
  );
}

/** 제목 옆 "‹ 2일차 ›" 넘김 버튼 */
const pagerBtn =
  "flex h-8 w-8 items-center justify-center rounded-lg bg-surface text-ink-sub transition-colors hover:bg-brand-soft hover:text-brand disabled:pointer-events-none disabled:opacity-30";

const menuItem = "flex h-10 w-full items-center rounded-xl px-3 text-left text-sm font-medium text-ink-sub hover:bg-surface disabled:pointer-events-none disabled:opacity-30";
/** Plan B 순서 바꾸기 위·아래 버튼 */
const orderBtn =
  "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-ink-sub shadow-sm hover:text-brand disabled:pointer-events-none disabled:opacity-30";

function Stepper({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  const btn = "flex h-7 w-7 items-center justify-center rounded-lg bg-white text-base font-bold text-ink-sub shadow-sm hover:text-brand disabled:opacity-30";
  return (
    <span className="flex items-center gap-1.5" aria-label="머무는 시간">
      <button type="button" className={btn} disabled={value <= MIN_STAY} onClick={() => onChange(value - STAY_STEP)} aria-label="머무는 시간 줄이기">
        −
      </button>
      <span className="w-[60px] text-center text-[13px] font-bold text-ink-sub">{formatMinutes(value)}</span>
      <button type="button" className={btn} disabled={value >= MAX_STAY} onClick={() => onChange(value + STAY_STEP)} aria-label="머무는 시간 늘리기">
        +
      </button>
    </span>
  );
}

/**
 * "시간표가 곧 코스": 장소 줄 + 이동 줄로 이루어진 세로 시간표.
 * 시작 시각을 정하면 각 줄에 시각이 채워지고, 안 정하면 순서와 이동 시간만 보인다.
 * 장소 사이 "＋ 여기에 추가", 줄 끌어서 순서 바꾸기(컴퓨터), ⋯ 메뉴(순서·바꾸기·메모·삭제), Plan B 펼치기, 카드의 "📝 메모 추가"(쓴 메모는 Plan B 줄 아래에 메모지 모양, 누르면 고치기).
 */
export default function CourseTimeline({
  state,
  dispatch,
  notice,
  footer,
  onAutoBuild,
  autoBuilding = false,
  autoError = null,
  regionName,
  days,
  viewDay = null,
  onViewDay,
}: Props) {
  const { stops, startTime, date, nights, travelPref, anchorKey, focusedKey } = state;
  /** 그날 미리 알면 좋은 것 (크리스마스이브 예약 등) */
  const dayTip = date ? dayNotice(date) : null;
  const [menuKey, setMenuKey] = useState<string | null>(null);
  const [stayKey, setStayKey] = useState<string | null>(null);
  const [memoKey, setMemoKey] = useState<string | null>(null);
  const [openPlanB, setOpenPlanB] = useState<Set<string>>(new Set());
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  const schedule = startTime ? buildSchedule(stops, startTime, travelPref, nights) : null;
  const itemByKey = new Map<string, ScheduleItem>(schedule?.items.map((it) => [it.stop.key, it]) ?? []);
  /** 정하지 않은 칸("☕ 카페")의 시각 */
  const slotByKey = new Map(schedule?.slots.map((s) => [s.key, s]) ?? []);
  const hasTimes = Boolean(schedule);
  // 도착 시각에 문 닫았을 수 있는 곳 (업종별 보통 영업시간으로 짐작 — lib/course/open-hours.ts). 시작 시각을 정했을 때만.
  // 요일 휴무(월요일 미술관 등)는 코스 날짜 기준 (안 골랐으면 오늘)
  const hourWarnings = new Map(
    (schedule?.items ?? []).flatMap((it) => {
      if (it.overnight) return [];
      const w = hoursWarning(it.stop, it.arrive, it.stay, date);
      return w ? [[it.stop.key, w] as const] : [];
    }),
  );

  /** index 자리에 넣기 (여러 날 코스면 그날 일정으로) */
  const insertAt = (index: number, day?: number) => dispatch({ type: "openPicker", target: { type: "insert", index, ...(day ? { day } : {}) } });

  /** 숙소 입실·퇴실 시각 칸. column: 컴퓨터 오른쪽(세로로 두 줄) / 아니면 휴대폰 이름 아래(가로로).
   *  휴대폰은 글자 16px·높이 36px (아이폰은 16px보다 작은 입력칸을 누르면 화면을 확대한다). 아주 좁은 폰은 시각 칸이 글자 아래로 내려간다 */
  const stayTimes = (key: string, times: { checkIn: string; checkOut: string }, column = false) => (
    <span className={`flex gap-1 text-[12px] font-bold text-brand-strong ${column ? "flex-col items-end" : "flex-wrap items-center gap-x-2"}`}>
      <label className="flex max-w-full flex-wrap items-center gap-1">
        <span className="shrink-0 whitespace-nowrap">입실</span>
        <input
          type="time"
          value={times.checkIn}
          onChange={(e) => e.target.value && dispatch({ type: "setStayTimes", key, checkIn: e.target.value })}
          className="h-9 w-[128px] min-w-0 rounded-lg bg-white px-1.5 text-base font-bold text-ink outline-none ring-brand focus:ring-2 sm:h-7 sm:w-[112px] sm:px-1 sm:text-[12px]"
        />
      </label>
      <label className="flex max-w-full flex-wrap items-center gap-1">
        <span className="shrink-0 whitespace-nowrap">
          퇴실<span className="text-[10px] text-ink-muted">(+1일)</span>
        </span>
        <input
          type="time"
          value={times.checkOut}
          onChange={(e) => e.target.value && dispatch({ type: "setStayTimes", key, checkOut: e.target.value })}
          className="h-9 w-[128px] min-w-0 rounded-lg bg-white px-1.5 text-base font-bold text-ink outline-none ring-brand focus:ring-2 sm:h-7 sm:w-[112px] sm:px-1 sm:text-[12px]"
        />
      </label>
    </span>
  );
  const togglePlanB = (key: string) =>
    setOpenPlanB((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  function legAfter(i: number): Leg | null {
    const here = stops[i]?.place;
    const next = stops[i + 1]?.place;
    if (!here || !next) return null;
    const scheduled = itemByKey.get(stops[i].key)?.next;
    if (scheduled) return scheduled;
    const meters = distanceMeters(here, next);
    return { ...legTravel(meters, travelPref), meters };
  }

  /* ---------- 여러 날 코스: 하루씩 보기 ---------- */
  const multiDay = Boolean(days && days.total > 1);
  /** 보고 있는 날 (전체 일정이면 null) */
  const dayView = multiDay && viewDay !== null ? viewDay : null;
  /** 칸마다 몇째 날인지 (장소는 담은 날에 그대로. 당일 코스는 모두 1일) */
  const dayOf = (key: string) => (multiDay ? (days?.dayOf.get(key) ?? 1) : 1);
  /** 그날 칸 번호들 (코스 전체 순서. 같은 날 칸은 늘 붙어 있다) */
  const indexesOf = (d: number) => stops.flatMap((s, i) => (dayOf(s.key) === d ? [i] : []));
  /** 화면에 그릴 날: 하루씩 보기면 그날만, 전체 일정이면 모든 날 (빈 날도 띠와 "＋ 추가"를 보여 준다) */
  const shownDays = dayView !== null ? [dayView] : multiDay && days ? Array.from({ length: days.total }, (_, k) => k + 1) : [1];
  const dayIndexes = dayView === null ? [] : indexesOf(dayView);
  /** 방금 다른 날로 옮긴 장소 (하루씩 볼 때 어디로 갔는지 알려 준다) */
  const [moved, setMoved] = useState<{ name: string; day: number } | null>(null);
  function moveToDay(stop: CourseStop, delta: 1 | -1) {
    dispatch({ type: "moveStopDay", key: stop.key, delta });
    setMenuKey(null);
    setMoved({ name: stop.place?.name ?? placeholderName(stop.categoryId).name, day: dayOf(stop.key) + delta });
  }
  // 그날 시간 범위 "10:00~19:30" (숙소에서 하루를 마치면 입실 시각까지)
  const dayTimes = dayIndexes.flatMap((i) => {
    const it = itemByKey.get(stops[i].key);
    if (it) return [{ from: it.arrive, to: it.overnight && !it.midDay ? it.arrive : it.leave }];
    const sl = slotByKey.get(stops[i].key);
    return sl ? [{ from: sl.arrive, to: sl.leave }] : [];
  });
  const dayRange = dayTimes.length > 0 ? `${formatClock(dayTimes[0].from).text}~${formatClock(dayTimes[dayTimes.length - 1].to).text}` : null;
  const dayPlaces = dayIndexes.filter((i) => stops[i].place).length;
  /** 그날 미리 알면 좋은 것: 하루씩 볼 때는 보고 있는 날짜 기준 (1일차 크리스마스이브 안내가 2일차에 뜨지 않게) */
  const tipDate = date && dayView !== null ? addDays(date, dayView - 1) : date;
  const viewTip = tipDate ? dayNotice(tipDate) : null;
  function changeDay(day: number | null) {
    setMoved(null);
    onViewDay?.(day);
  }
  /** 아래쪽 "다음 날 보기"로 넘기면 코스 맨 위부터 보이게 */
  function goDay(day: number | null) {
    changeDay(day);
    const top = document.getElementById("course");
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  if (stops.length === 0) {
    // 빈 코스도 장소를 담은 화면과 같은 모양: 1번 칸이 비어 있고, 눌러서 꼭 가고 싶은 곳 하나를 고른다.
    // (예전엔 유형 테스트·큰 파란 버튼이 따로 있었는데, 테스트는 상단 메뉴에 있어 빼고 화면을 하나로 맞췄다)
    return (
      <section id="course" className="scroll-mt-24 rounded-card bg-white p-4 shadow-card sm:p-5">
        <div className="mb-3 flex items-center gap-3">
          <input
            value={state.title}
            onChange={(e) => dispatch({ type: "setTitle", title: e.target.value })}
            placeholder="내 코스"
            aria-label="코스 이름"
            maxLength={40}
            className="min-w-0 flex-1 rounded-lg bg-transparent px-1 py-1 text-lg font-extrabold text-ink outline-none ring-brand placeholder:text-ink focus:bg-surface-soft focus:ring-2"
          />
        </div>
        {dayTip && (
          <p role="note" className="mb-3 rounded-xl bg-brand-soft/70 px-3 py-2 text-[13px] font-semibold text-ink-sub">
            📅 {formatCourseDate(date!)} · {dayTip}
          </p>
        )}
        {notice}

        <ol className="flex flex-col">
          <li className="flex items-stretch gap-2 sm:gap-3">
            <div className="flex w-6 shrink-0 justify-center pt-3.5 sm:w-7">
              <span className="flex h-6 min-w-6 items-center justify-center whitespace-nowrap rounded-full bg-surface px-1.5 text-xs font-extrabold text-ink-muted sm:h-7 sm:min-w-7 sm:text-[13px]">
                1
              </span>
            </div>
            <button
              type="button"
              onClick={() => insertAt(0)}
              className="group flex min-w-0 flex-1 items-center gap-3 rounded-2xl border-2 border-dashed border-brand/40 bg-brand-soft/30 py-3 pl-3 pr-2.5 text-left transition-colors hover:border-brand hover:bg-brand-soft/70 sm:py-3.5 sm:pl-4 sm:pr-3"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[15px] font-extrabold text-ink sm:text-base">첫 장소 · 아직 비어있어요</span>
                <span className="text-[13px] leading-5 text-ink-muted">꼭 가고 싶은 곳 하나를 고르면 근처로 나머지 코스를 채워 드려요</span>
              </span>
              <span className={btn("primary", "sm", "pointer-events-none")}>장소 고르기</span>
            </button>
          </li>
        </ol>

        {onAutoBuild && (
          <div className="ml-8 mt-3 sm:ml-10">
            <button
              type="button"
              onClick={onAutoBuild}
              disabled={autoBuilding}
              className="tap py-1 text-[13px] font-semibold text-ink-muted underline-offset-2 transition-colors hover:text-brand hover:underline disabled:opacity-60"
            >
              {autoBuilding
                ? "코스 짜는 중…"
                : regionName
                  ? `고르기 어렵다면 ${regionName} 인기 장소로 ${nights > 0 ? `${nightsLabel(nights)} 코스 ` : ""}자동으로 짜기 →`
                  : `고르기 어렵다면 동네 고르고 ${nights > 0 ? `${nightsLabel(nights)} 코스` : "코스"} 자동으로 짜기 →`}
            </button>
            {autoError && (
              <p role="status" className="mt-1 text-[13px] text-danger">
                {autoError}
              </p>
            )}
          </div>
        )}
      </section>
    );
  }

  // 시각 칸이 있으면 줄 안쪽 들여쓰기가 늘어난다 (Plan B·메모·추가 버튼 정렬용)
  const indent = hasTimes ? "ml-[74px] sm:ml-[88px]" : "ml-8 sm:ml-10";

  /** 장소 한 줄 + 같은 날 다음 칸까지 이동 줄 (번호·순서는 코스 전체 기준) */
  const renderStop = (stop: CourseStop, i: number) => {
    const item = itemByKey.get(stop.key);
    const slot = slotByKey.get(stop.key);
    const leg = legAfter(i);
    const category = getCategory(stop.categoryId);
    const planBOpen = openPlanB.has(stop.key);
    const alternates = stop.alternates ?? [];
    const focused = stop.key === focusedKey;
    const day = dayOf(stop.key);
    /** 그날 첫 칸·마지막 칸 (하루씩 볼 때는 앞으로·뒤로가 다른 날로 넘어가지 않게) */
    const firstOfDay = i === 0 || dayOf(stops[i - 1].key) !== day;
    const lastOfDay = i === stops.length - 1 || dayOf(stops[i + 1].key) !== day;
    // 영업시간 경고와 고치는 방법: 여는 시각까지 앞 장소에서 더 머물기(2시간 안), 그 시각에 열 것 같은 Plan B
    const warning = hourWarnings.get(stop.key);
    const scheduledIndex = schedule?.items.findIndex((it) => it.stop.key === stop.key) ?? -1;
    const before = scheduledIndex > 0 ? schedule!.items[scheduledIndex - 1] : undefined;
    const gap = warning?.opensAt !== undefined && item ? warning.opensAt - (item.arrive % 1440) : 0;
    const extra = Math.ceil(gap / STAY_STEP) * STAY_STEP;
    const waitFix =
      before && !before.overnight && extra > 0 && extra <= 120 && before.stay + extra <= MAX_STAY
        ? { key: before.stop.key, minutes: before.stay + extra, extra }
        : null;
    const openAlt =
      warning && item ? alternates.find((alt) => !hoursWarning({ place: alt, categoryId: stop.categoryId }, item.arrive, item.stay, date)) : undefined;

    return (
      <Fragment key={stop.key}>
        <li
          className="flex flex-col"
          onDragOver={(e) => {
            if (dragIndex === null) return;
            e.preventDefault();
            setOverIndex(i);
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (dragIndex !== null && dragIndex !== i) dispatch({ type: "moveStop", from: dragIndex, to: i });
            setDragIndex(null);
            setOverIndex(null);
          }}
        >
          {item && item.waitBefore >= 30 && (
            <p className={`pb-1.5 text-xs text-ink-muted ${indent}`}>⏳ 입실까지 {formatMinutes(item.waitBefore)} 여유 — 앞에 볼거리나 장보기를 넣어 보세요</p>
          )}

          <div className="flex items-stretch gap-2 sm:gap-3">
            {hasTimes && (
              <div className="flex w-[42px] shrink-0 flex-col items-end pt-3 leading-tight sm:w-[50px]">
                {item ? (
                  <>
                    <span className="text-sm font-extrabold text-ink sm:text-base">{formatClock(item.arrive).text}</span>
                    {/* 숙소는 자고 나오는 거라 떠나는 시각이 없다 (입실하고 다시 나가면 나가는 시각) */}
                    {(!item.overnight || item.midDay) && <span className="text-xs text-ink-muted">~{formatClock(item.leave).text}</span>}
                  </>
                ) : slot ? (
                  // 정하지 않은 칸도 시간표에 자리를 잡는다 (흐린 글씨로)
                  <>
                    <span className="text-sm font-extrabold text-ink-sub sm:text-base">{formatClock(slot.arrive).text}</span>
                    <span className="text-xs text-ink-muted">~{formatClock(slot.leave).text}</span>
                  </>
                ) : (
                  <span className="text-sm text-ink-muted">—</span>
                )}
              </div>
            )}
            <div className="flex w-6 shrink-0 justify-center pt-3 sm:w-7">
              <span
                className={`flex h-6 min-w-6 items-center justify-center whitespace-nowrap rounded-full px-1.5 text-xs font-extrabold sm:h-7 sm:min-w-7 sm:text-[13px] ${
                  stop.place ? "bg-brand text-white" : "bg-surface text-ink-muted"
                }`}
              >
                {i + 1}
              </span>
            </div>

            <div
              draggable
              onDragStart={(e) => {
                setDragIndex(i);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
              className={`relative flex min-w-0 flex-1 flex-wrap items-center gap-2 rounded-2xl py-2.5 pl-3 pr-1.5 transition-colors sm:gap-3 sm:py-3 sm:pl-4 ${
                item?.overnight ? "bg-[#eef6ff] ring-1 ring-[#cfe3fb]" : stop.place ? "bg-surface-soft" : "border-2 border-dashed border-line bg-white"
              } ${focused ? "ring-2 ring-brand/60" : ""} ${dragIndex === i ? "opacity-40" : ""} ${
                overIndex === i && dragIndex !== null && dragIndex !== i ? "bg-brand-soft ring-2 ring-brand" : ""
              }`}
            >
              {/* 장소 사진 (장소 고르기 목록과 같은 사진, 없으면 업종 그림). 줄을 끌 때 사진이 따로 끌려가지 않게 누름은 줄로 넘긴다 */}
              {stop.place ? (
                <PlaceThumb place={stop.place} className="pointer-events-none h-11 w-11 rounded-xl sm:h-14 sm:w-14" />
              ) : (
                <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface text-2xl sm:h-14 sm:w-14">
                  {placeholderName(stop.categoryId).emoji}
                </span>
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                {stop.place ? (
                  <button
                    type="button"
                    onClick={() => dispatch({ type: "focusStop", key: stop.key })}
                    className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-left"
                  >
                    <span className="text-[15px] font-extrabold text-ink sm:text-base">
                      {item?.overnight && "🏕️ "}
                      {stop.place.name}
                    </span>
                    <span className="text-xs text-ink-muted">{category ? category.label : lastCategory(stop.place)}</span>
                    {stop.key === anchorKey && <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-bold text-white">메인</span>}
                  </button>
                ) : (
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[15px] font-extrabold text-ink sm:text-base">{placeholderName(stop.categoryId).name}</span>
                    <span className="text-xs text-ink-muted">{stop.categoryId === "stay" ? "어디서 묵을지 아직 안 정했어요" : "어디 갈지 아직 안 정했어요"}</span>
                  </span>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                  {/* 휴대폰: 머무는 시간은 이름 아래 줄 맨 앞에 (입실하고 다시 나가는 숙소는 컴퓨터에서도: 오른쪽엔 입실·퇴실이 있어서) */}
                  {hasTimes && (stop.place || slot) && (!item?.overnight || item.midDay) && (
                    <span className={`relative shrink-0 ${item?.midDay ? "" : "sm:hidden"}`}>
                      <button
                        type="button"
                        onClick={() => setStayKey(stayKey === stop.key ? null : stop.key)}
                        className="h-[26px] rounded-full bg-white px-2.5 font-bold text-ink-sub shadow-sm"
                        aria-label="머무는 시간 바꾸기"
                      >
                        {formatMinutes(item?.stay ?? stayOf(stop))} 머물기 ▾
                      </button>
                      {stayKey === stop.key && (
                        <Popover onClose={() => setStayKey(null)} className="p-2" align="left">
                          <Stepper value={item?.stay ?? stayOf(stop)} onChange={(minutes) => dispatch({ type: "setStay", key: stop.key, minutes })} />
                        </Popover>
                      )}
                    </span>
                  )}
                  {stop.place ? (
                    <>
                      {alternates.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => togglePlanB(stop.key)}
                          aria-expanded={planBOpen}
                          className="tap h-[26px] rounded-full border border-line bg-white px-2.5 font-bold text-ink-sub hover:border-brand hover:text-brand"
                        >
                          Plan B {alternates.length}곳 {planBOpen ? "▾" : "▸"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => dispatch({ type: "openPicker", target: { type: "alternate", key: stop.key } })}
                          className="tap h-[26px] rounded-full border border-dashed border-line px-2.5 font-bold text-ink-muted hover:border-brand hover:text-brand"
                        >
                          ＋ Plan B
                        </button>
                      )}
                      {/* 메모: ⋯ 메뉴 안에만 있으면 잘 안 보여서 카드에 바로 둔다. 쓴 메모는 이 줄 아래에 메모지 모양으로 따로 보인다 */}
                      {memoKey !== stop.key && !stop.memo && (
                        <button
                          type="button"
                          onClick={() => setMemoKey(stop.key)}
                          className="tap h-[26px] rounded-full border border-line bg-white px-2.5 font-bold text-ink-sub hover:border-brand hover:text-brand"
                        >
                          📝 메모 추가
                        </button>
                      )}
                      <a
                        href={naverPlaceSearchUrl(stop.place)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hidden font-bold text-[#00843d] hover:underline sm:inline"
                      >
                        영업·웨이팅 확인 ↗
                      </a>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => dispatch({ type: "openPicker", target: { type: "replace", key: stop.key } })}
                      className="h-8 rounded-xl bg-brand-soft px-3 text-[13px] font-bold text-brand-strong hover:bg-brand hover:text-white"
                    >
                      장소 고르기
                    </button>
                  )}
                </div>
              </div>

              {/* 오른쪽: 숙소면 입실·퇴실, 아니면 머무는 시간 (시각을 정했을 때만) */}
              {item?.overnight ? (
                <span className="hidden shrink-0 sm:block">{stayTimes(stop.key, item.overnight, true)}</span>
              ) : (
                hasTimes &&
                (stop.place || slot) && (
                  <span className="hidden shrink-0 sm:block">
                    <Stepper value={item?.stay ?? stayOf(stop)} onChange={(minutes) => dispatch({ type: "setStay", key: stop.key, minutes })} />
                  </span>
                )
              )}

              <span className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setMenuKey(menuKey === stop.key ? null : stop.key)}
                  aria-label={multiDay ? "더보기: 순서 이동, 다른 날로 옮기기, 바꾸기, 메모, 삭제" : "더보기: 순서 이동, 바꾸기, 메모, 삭제"}
                  aria-expanded={menuKey === stop.key}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-white hover:text-ink"
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] fill-current">
                    <circle cx="5" cy="12" r="1.8" />
                    <circle cx="12" cy="12" r="1.8" />
                    <circle cx="19" cy="12" r="1.8" />
                  </svg>
                </button>
                {menuKey === stop.key && (
                  <Popover onClose={() => setMenuKey(null)} className="w-44">
                    {/* 하루씩 볼 때는 그날 안에서만 (다른 날로는 아래 "N일차로" 버튼). 전체 일정에선 날 경계를 넘으면 옆 날로 */}
                    <button
                      type="button"
                      className={menuItem}
                      disabled={i === 0 || (dayView !== null && firstOfDay)}
                      onClick={() => (dispatch({ type: "moveStop", from: i, to: i - 1 }), setMenuKey(null))}
                    >
                      ↑ 앞으로
                    </button>
                    <button
                      type="button"
                      className={menuItem}
                      disabled={i === stops.length - 1 || (dayView !== null && lastOfDay)}
                      onClick={() => (dispatch({ type: "moveStop", from: i, to: i + 1 }), setMenuKey(null))}
                    >
                      ↓ 뒤로
                    </button>
                    {multiDay && days && day < days.total && (
                      <button type="button" className={menuItem.replace("font-medium text-ink-sub", "font-bold text-brand")} onClick={() => moveToDay(stop, 1)}>
                        → {day + 1}일차로 넘기기
                      </button>
                    )}
                    {multiDay && day > 1 && (
                      <button type="button" className={menuItem} onClick={() => moveToDay(stop, -1)}>
                        ← {day - 1}일차로 옮기기
                      </button>
                    )}
                    <button
                      type="button"
                      className={menuItem}
                      onClick={() => (dispatch({ type: "openPicker", target: { type: "replace", key: stop.key } }), setMenuKey(null))}
                    >
                      다른 장소로 바꾸기
                    </button>
                    {stop.place && (
                      <button type="button" className={menuItem} onClick={() => (setMemoKey(stop.key), setMenuKey(null))}>
                        {stop.memo ? "메모 고치기" : "메모 쓰기"}
                      </button>
                    )}
                    {stop.place && (
                      <a href={naverPlaceSearchUrl(stop.place)} target="_blank" rel="noopener noreferrer" className={`${menuItem} sm:hidden`}>
                        영업·웨이팅 확인 ↗
                      </a>
                    )}
                    <button
                      type="button"
                      className={`${menuItem} text-danger hover:bg-danger/10`}
                      onClick={() => (dispatch({ type: "removeStop", key: stop.key }), setMenuKey(null))}
                    >
                      삭제
                    </button>
                  </Popover>
                )}
              </span>

              {/* 휴대폰: 숙소 입실·퇴실은 카드 아래쪽 한 줄을 통째로 (이름 칸은 사진·⋯ 사이라 시각 입력칸이 들어가지 않는다) */}
              {item?.overnight && <div className="min-w-0 basis-full sm:hidden">{stayTimes(stop.key, item.overnight)}</div>}

              {/* 쓴 메모: Plan B 버튼 옆에 두면 길어질 때 버튼 사이에서 어색하게 줄이 바뀌어서, 카드 아래쪽 한 줄을 통째로 쓴다.
                  휴대폰은 이름 칸이 좁아 사진 밑까지 넓게, 컴퓨터는 이름 줄에 맞춘다(사진 56 + 간격 12). 누르면 고친다 */}
              {stop.memo && memoKey !== stop.key && (
                <div className="basis-full sm:pl-[68px]">
                  <button
                    type="button"
                    onClick={() => setMemoKey(stop.key)}
                    aria-label={`메모 고치기: ${stop.memo}`}
                    className="flex w-fit max-w-full items-start gap-1.5 rounded-lg bg-[#fff4d6] px-2.5 py-1.5 text-left text-[13px] font-semibold leading-[19px] text-[#7a5600] hover:bg-[#ffecb8]"
                  >
                    <span aria-hidden="true">📝</span>
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">{stop.memo}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 도착 시각에 문 닫았을 수 있는 곳: 이유 + 바로 고치는 방법 (더 머물기 / Plan B / 대신 고르기) */}
          {warning && item && stop.place && (
            <div role="note" className={`mt-1.5 flex flex-col gap-1.5 rounded-xl bg-[#fff6e5] px-3 py-2 ${indent}`}>
              <span className="text-[13px] font-bold text-[#8a5a00]">⚠ 도착 시각엔 문을 닫았을 수 있어요 · {warning.reason}</span>
              <span className="flex flex-wrap items-center gap-1.5">
                {waitFix && (
                  <button
                    type="button"
                    onClick={() => dispatch({ type: "setStay", key: waitFix.key, minutes: waitFix.minutes })}
                    className="h-7 rounded-lg bg-white px-2.5 text-xs font-bold text-[#8a5a00] shadow-sm hover:text-brand"
                  >
                    앞 장소에서 {formatMinutes(waitFix.extra)} 더 머물기
                  </button>
                )}
                {openAlt && (
                  <button
                    type="button"
                    onClick={() => {
                      logEvent("use_plan_b");
                      dispatch({ type: "useAlternate", key: stop.key, placeId: openAlt.id });
                    }}
                    className="h-7 rounded-lg bg-brand px-2.5 text-xs font-bold text-white hover:bg-brand-strong"
                  >
                    Plan B로 바꾸기: {openAlt.name}
                  </button>
                )}
                {warning.suggest && (
                  <button
                    type="button"
                    onClick={() => {
                      dispatch({ type: "openPicker", target: { type: "replace", key: stop.key } });
                      dispatch({ type: "setPickerCategory", categoryId: warning.suggest! });
                    }}
                    className="h-7 rounded-lg bg-white px-2.5 text-xs font-bold text-[#8a5a00] shadow-sm hover:text-brand"
                  >
                    대신 {getCategory(warning.suggest)?.label ?? "다른 곳"} 고르기
                  </button>
                )}
              </span>
              <span className="text-[11px] text-[#8a5a00]/80">
                업종별 보통 영업시간으로 짐작한 거예요. 정확한 시간은{" "}
                <a href={naverPlaceSearchUrl(stop.place)} target="_blank" rel="noopener noreferrer" className="font-bold underline">
                  네이버 지도에서 확인 ↗
                </a>
              </span>
            </div>
          )}

          {memoKey === stop.key && (
            <div className={`mt-2 flex flex-col gap-1.5 rounded-2xl bg-[#fffaeb] p-2.5 ring-1 ring-[#f5e3a8] ${indent}`}>
              <div className="flex gap-2">
                <input
                  autoFocus
                  value={stop.memo}
                  onChange={(e) => dispatch({ type: "setMemo", key: stop.key, memo: e.target.value })}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && setMemoKey(null)}
                  placeholder="예: 7시 예약, 창가 자리 달라고 하기"
                  maxLength={60}
                  aria-label={`${stop.place?.name ?? "이 장소"} 메모`}
                  className="h-10 min-w-0 flex-1 rounded-xl bg-white px-3 text-base text-ink outline-none ring-brand placeholder:text-ink-muted focus:ring-2 sm:text-sm"
                />
                <button type="button" onClick={() => setMemoKey(null)} className="h-10 shrink-0 rounded-xl bg-brand px-4 text-sm font-bold text-white">
                  완료
                </button>
              </div>
              <div className="flex items-center gap-2 px-1 text-[11.5px] text-ink-muted">
                <span className="flex-1">친구에게 보낸 링크엔 같이 보여요. 모두의 코스에는 공개할지 따로 고를 수 있어요.</span>
                {stop.memo && (
                  <button
                    type="button"
                    onClick={() => (dispatch({ type: "setMemo", key: stop.key, memo: "" }), setMemoKey(null))}
                    className="shrink-0 font-bold text-ink-sub hover:text-danger"
                  >
                    메모 지우기
                  </button>
                )}
              </div>
            </div>
          )}

          {planBOpen && stop.place && alternates.length > 0 && (
            <div className={`mt-2 flex flex-col gap-1.5 rounded-2xl border border-line-soft bg-white p-2.5 ${indent}`}>
              <div className="flex items-center justify-between px-1 text-xs font-extrabold text-ink-sub">
                <span>
                  Plan B<span className="hidden sm:inline"> · 웨이팅·만석이면 바로 바꿔요 · 위아래로 순서 바꾸기</span>
                </span>
                {alternates.length < MAX_ALTERNATES ? (
                  <button
                    type="button"
                    onClick={() => dispatch({ type: "openPicker", target: { type: "alternate", key: stop.key } })}
                    className="font-bold text-brand hover:underline"
                  >
                    ＋ 후보 추가
                  </button>
                ) : (
                  <span className="font-medium text-ink-muted">
                    {alternates.length}/{MAX_ALTERNATES}
                  </span>
                )}
              </div>
              {/* 메인 장소 + 후보를 순서대로. 위·아래 버튼으로 순서를 바꾸고, 맨 위로 올라간 곳이 코스 장소가 된다 */}
              {[stop.place, ...alternates].map((option, j, options) => {
                const isMain = j === 0;
                const move = (to: number) => {
                  if (to === 0) logEvent("use_plan_b");
                  dispatch({ type: "reorderOptions", key: stop.key, from: j, to });
                };
                return (
                  <div
                    key={option.id}
                    className={`flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl px-2.5 py-2 ${isMain ? "bg-brand-soft/60" : "bg-surface-soft"}`}
                  >
                    {isMain && <span className="shrink-0 rounded-md bg-brand px-1.5 py-0.5 text-[10px] font-bold text-white">지금 코스</span>}
                    <a
                      href={naverPlaceSearchUrl(option)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-w-[8rem] flex-1 flex-wrap items-baseline gap-x-2 hover:underline"
                    >
                      <span className="text-[13px] font-bold text-ink">{option.name} ↗</span>
                      {!isMain && <span className="text-[11px] text-ink-muted">{altDistance(stop.place!, option)}</span>}
                    </a>
                    {/* 좁은 화면에선 버튼 묶음이 다음 줄 오른쪽으로 내려간다 (장소 이름이 가려지지 않게) */}
                    <span className="ml-auto flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => move(j - 1)}
                        disabled={isMain}
                        aria-label={j === 1 ? `${option.name} 코스 장소로 올리기` : `${option.name} 위로`}
                        className={orderBtn}
                      >
                        <ChevronLeftIcon className="h-3.5 w-3.5 rotate-90" />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(j + 1)}
                        disabled={j === options.length - 1}
                        aria-label={isMain ? `${option.name} Plan B로 내리기` : `${option.name} 아래로`}
                        className={orderBtn}
                      >
                        <ChevronRightIcon className="h-3.5 w-3.5 rotate-90" />
                      </button>
                      {!isMain && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              logEvent("use_plan_b");
                              dispatch({ type: "useAlternate", key: stop.key, placeId: option.id });
                            }}
                            className="h-7 shrink-0 rounded-lg bg-brand-soft px-2.5 text-xs font-bold text-brand-strong hover:bg-brand hover:text-white"
                          >
                            여기로
                          </button>
                          <button
                            type="button"
                            onClick={() => dispatch({ type: "removeAlternate", key: stop.key, placeId: option.id })}
                            aria-label={`${option.name} 후보 삭제`}
                            className="flex h-7 w-6 shrink-0 items-center justify-center text-ink-muted hover:text-danger"
                          >
                            <CloseIcon className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </li>

        {/* 이동 줄: 같은 날 다음 장소까지 이동 + 그 사이에 넣기 (날이 바뀌면 다음 날 띠·숙소에서 출발 줄로) */}
        {!lastOfDay && (
          <li className="flex items-center gap-2 py-1.5 sm:gap-3" aria-label={`${i + 1}번과 ${i + 2}번 사이`}>
            {hasTimes && <span className="w-[42px] shrink-0 sm:w-[50px]" />}
            <span className="flex w-6 shrink-0 justify-center sm:w-7">
              <span className="h-7 border-l-2 border-dotted border-line" />
            </span>
            <span className="min-w-0 truncate text-[13px] text-ink-sub">
              {leg
                ? `${TRAVEL_LABELS[leg.mode].icon} ${TRAVEL_LABELS[leg.mode].label} ${formatMinutes(leg.minutes)} · ${formatDistance(leg.meters)}`
                : !stop.place || !stops[i + 1]?.place
                  ? "📍 어디로 갈지 정하면 이동 시간이 나와요"
                  : ""}
            </span>
            <button
              type="button"
              onClick={() => insertAt(i + 1, multiDay ? day : undefined)}
              aria-label={`${i + 1}번과 ${i + 2}번 사이에 추가`}
              className="ml-auto h-7 shrink-0 rounded-full border border-dashed border-line bg-white px-3 text-xs font-bold text-ink-muted transition-colors hover:border-brand hover:text-brand"
            >
              ＋ <span className="hidden sm:inline">여기에 </span>추가
            </button>
          </li>
        )}
      </Fragment>
    );
  };

  return (
    <section id="course" className="scroll-mt-24 rounded-card bg-white p-4 shadow-card sm:p-5">
      <div className="mb-3 flex items-center gap-3">
        <input
          value={state.title}
          onChange={(e) => dispatch({ type: "setTitle", title: e.target.value })}
          placeholder="내 코스"
          aria-label="코스 이름"
          maxLength={40}
          className="min-w-0 flex-1 rounded-lg bg-transparent px-1 py-1 text-lg font-extrabold text-ink outline-none ring-brand placeholder:text-ink focus:bg-surface-soft focus:ring-2"
        />
        {multiDay && days && onViewDay ? (
          // 여러 날 코스: 제목 옆에서 하루씩 넘겨 본다 (전체 일정에서 › 누르면 1일차부터)
          <div role="group" aria-label="며칠째 일정 보기" className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => changeDay(dayView === null ? null : dayView - 1)}
              disabled={dayView === null || dayView <= 1}
              aria-label="전날 일정 보기"
              className={pagerBtn}
            >
              <ChevronLeftIcon className="h-4 w-4" />
            </button>
            <span aria-live="polite" className="min-w-[4.75rem] text-center text-[15px] font-extrabold text-ink">
              {dayView === null ? (
                "전체 일정"
              ) : (
                <>
                  {dayView}일차<span className="text-[13px] font-semibold text-ink-muted"> / {days.total}일</span>
                </>
              )}
            </span>
            <button
              type="button"
              onClick={() => changeDay(dayView === null ? 1 : dayView + 1)}
              disabled={dayView !== null && dayView >= days.total}
              aria-label="다음 날 일정 보기"
              className={pagerBtn}
            >
              <ChevronRightIcon className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <span className="hidden shrink-0 text-xs text-ink-muted lg:block">줄을 끌어서 순서를 바꿀 수 있어요</span>
        )}
      </div>
      {multiDay && days && (
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-surface-soft px-3 py-2 text-[13px]">
          <span className="min-w-0 flex-1 font-semibold text-ink-sub">
            {dayView === null
              ? `🗓️ ${nightsLabel(days.total - 1)} 전체 일정`
              : `🗓️ ${dayLabel(dayView, date)}${dayPlaces > 0 ? ` · ${dayPlaces}곳` : ""}${dayRange ? ` · ${dayRange}` : ""}`}
          </span>
          <button type="button" onClick={() => changeDay(dayView === null ? 1 : null)} className="shrink-0 font-bold text-brand hover:underline">
            {dayView === null ? "하루씩 보기" : "전체 일정 보기"}
          </button>
        </div>
      )}
      {viewTip && (
        <p role="note" className="mb-3 rounded-xl bg-brand-soft/70 px-3 py-2 text-[13px] font-semibold text-ink-sub">
          📅 {formatCourseDate(tipDate!)} · {viewTip}
        </p>
      )}
      {hourWarnings.size > 0 && (
        <p role="status" className="mb-3 rounded-xl bg-[#fff6e5] px-3 py-2 text-[13px] font-semibold text-[#8a5a00]">
          ⚠ {hourWarnings.size}곳은 {date ? `${formatCourseDate(date)} ` : ""}도착 시각에 문을 닫았을 수 있어요. 아래 노란 칸에서 바로 고칠 수 있어요.
        </p>
      )}
      {notice}

      {/* 다른 날로 옮긴 장소는 이 날 화면에서 사라지니, 어디로 갔는지 알려 준다 */}
      {moved && dayView !== null && moved.day !== dayView && (
        <p role="status" className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-[#e5f8ee] px-3 py-2 text-[13px] font-semibold text-[#008a3e]">
          ‘{moved.name}’ 장소를 {moved.day}일차로 옮겼어요.
          <button type="button" onClick={() => goDay(moved.day)} className="font-bold underline-offset-2 hover:underline">
            {moved.day}일차 보기 →
          </button>
        </p>
      )}

      {shownDays.map((d) => {
        const dayStops = indexesOf(d);
        const lastIndex = dayStops[dayStops.length - 1];
        /** 그날 밤 숙소 · 전날 밤 숙소 (여기서 아침에 출발) */
        const night = multiDay ? days?.nightOf.get(d) : undefined;
        const prevNight = multiDay && d > 1 ? days?.nightOf.get(d - 1) : undefined;
        const first = dayStops.length > 0 ? stops[dayStops[0]] : undefined;
        const morning = prevNight?.place && first?.place ? legBetween(prevNight.place, first.place, travelPref) : null;
        // 숙소에 입실하고 다시 나간 날: 그날 마지막 장소에서 숙소로 돌아간다
        const last = lastIndex !== undefined ? stops[lastIndex] : undefined;
        const backTo = night && last && night !== last ? night : null;
        const back = backTo?.place && last?.place ? legBetween(last.place, backTo.place, travelPref) : null;
        // 마지막 날이 아닌데 그날 밤 숙소가 없다
        const needsNight = multiDay && days && d < days.total && d <= MAX_NIGHTS && !night;
        /** 한 밤 더 묵을 숙소: 가장 가까운 앞날 숙소 */
        const stayAgain = Array.from({ length: d - 1 }, (_, k) => days?.nightOf.get(d - 1 - k)?.place).find(Boolean) ?? null;
        const compact = dayView === null;
        const legText = (l: Leg) => `${TRAVEL_LABELS[l.mode].icon} ${TRAVEL_LABELS[l.mode].label} ${formatMinutes(l.minutes)}`;
        return (
          <div key={d} role={multiDay ? "group" : undefined} aria-label={multiDay ? `${d}일차 일정` : undefined}>
            {/* 전체 일정: 날마다 띠 */}
            {multiDay && compact && (
              <span
                className={`mb-2 flex w-fit rounded-full px-2.5 py-0.5 text-xs font-extrabold ${indent} ${d % 2 === 1 ? "bg-brand-soft text-brand-strong" : "bg-ink text-white"} ${d > 1 ? "mt-5" : ""}`}
              >
                {dayLabel(d, date)}
              </span>
            )}

            {/* 둘째 날부터: 전날 밤 숙소에서 출발 (퇴실 시각 · 첫 장소까지 이동) */}
            {d > 1 && multiDay && dayStops.length > 0 && (prevNight || !compact) && (
              <p className={`mb-2 text-[13px] text-ink-sub ${indent}`}>
                {prevNight ? (
                  <>
                    🏨 <b className="font-bold text-ink">{prevNight.place?.name ?? "전날 숙소"}</b>에서 출발
                    {hasTimes ? ` · ${stayTimesOf(prevNight).checkOut} 퇴실` : ""}
                    {morning ? ` · ${legText(morning)}` : ""}
                  </>
                ) : (
                  `🌙 ${d - 1}일차 밤 숙소를 아직 안 정했어요`
                )}
              </p>
            )}

            {dayStops.length > 0 && <ol className="flex flex-col">{dayStops.map((i) => renderStop(stops[i], i))}</ol>}

            {/* 입실하고 다시 나간 날: 밤에 숙소로 돌아가기 */}
            {backTo && (
              <p className={`mt-2 text-[13px] text-ink-sub ${indent}`}>
                🌙 <b className="font-bold text-ink">{backTo.place?.name ?? "숙소"}</b> 숙소로 돌아가서 쉬어요{back ? ` · ${legText(back)}` : ""}
              </p>
            )}

            {/* 아직 아무것도 없는 날 */}
            {multiDay && dayStops.length === 0 && (
              <p
                className={`rounded-2xl border-2 border-dashed border-line px-4 text-center text-[13px] leading-5 text-ink-muted ${compact ? "py-3" : "py-6"} ${indent}`}
              >
                {d}일차 일정이 아직 없어요. 아래 ‘＋ {d}일차에 추가’로 장소를 담아 보세요.
              </p>
            )}

            {/* 그날 밤 숙소가 아직 없으면 담기를 권한다 (숙소는 그날 안 어디에 있어도 그날 밤 숙소) */}
            {needsNight && (
              <div className={`mt-3 flex flex-col gap-2 rounded-2xl bg-[#eef6ff] p-3 sm:flex-row sm:items-center ${indent}`}>
                <p className="flex-1 text-[13px] font-semibold text-ink-sub">🏨 {d}일차 밤에 묵을 숙소를 아직 안 정했어요.</p>
                <span className="flex shrink-0 flex-wrap gap-1.5">
                  {stayAgain && (
                    <button
                      type="button"
                      onClick={() => dispatch({ type: "appendPlace", place: stayAgain, categoryId: "stay", day: d })}
                      className="h-9 rounded-[10px] bg-white px-3 text-[13px] font-bold text-brand-strong shadow-sm hover:bg-brand-soft"
                    >
                      {stayAgain.name}에서 한 밤 더
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      dispatch({ type: "openPicker", target: { type: "insert", index: dayEndIndex(stops, d, true), day: d } });
                      dispatch({ type: "setPickerCategory", categoryId: "stay" });
                    }}
                    className="h-9 rounded-[10px] bg-brand px-3 text-[13px] font-bold text-white hover:bg-brand-strong"
                  >
                    {d}일차 숙소 담기
                  </button>
                </span>
              </div>
            )}

            <div className={`mt-3 ${indent}`}>
              <button
                type="button"
                onClick={() => insertAt(dayEndIndex(stops, d), multiDay ? d : undefined)}
                className={`flex w-full items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-line text-sm font-bold text-ink-muted transition-colors hover:border-brand hover:bg-brand-soft/60 hover:text-brand ${compact && multiDay ? "h-10" : "h-12"}`}
              >
                {/* 그날 밤 숙소가 맨 끝에 있으면 숙소 앞에 들어간다 */}＋ {multiDay ? `${d}일차에 추가` : "마지막에 추가"}
              </button>
            </div>
          </div>
        );
      })}

      {/* 하루씩 볼 때: 아래에서도 전날·다음 날로 */}
      {dayView !== null && days && (
        <div className={`mt-3 flex items-center gap-2 ${indent}`}>
          {dayView > 1 && (
            <button type="button" onClick={() => goDay(dayView - 1)} className={btn("gray", "sm")}>
              ← {dayView - 1}일차
            </button>
          )}
          {dayView < days.total && (
            <button type="button" onClick={() => goDay(dayView + 1)} className={btn("weak", "sm", "ml-auto")}>
              {dayView + 1}일차 일정 보기 →
            </button>
          )}
        </div>
      )}

      {footer && <div className="mt-4 border-t border-line-soft pt-4">{footer}</div>}
    </section>
  );
}
