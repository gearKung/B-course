"use client";

import RangeCalendar from "@/components/course/RangeCalendar";
import RegionPicker from "@/components/course/RegionPicker";
import Sheet from "@/components/ui/Sheet";
import { btn, chip, segment, segmentItem } from "@/components/ui/toss";
import { formatCourseRange, nightsLabel, shortCourseRange, todayKst } from "@/lib/course/date";
import { PROVINCES, randomHotspot, resolveRegionCenter } from "@/lib/course/regions";
import { MAX_NIGHTS } from "@/lib/course/schedule";
import type { RegionSelection, TravelPref } from "@/lib/course/types";

export type ControlSheet = "region" | "time" | null;

type Props = {
  region: RegionSelection;
  onRegionChange: (region: RegionSelection) => void;
  /** 지역 시트에서 "~에서 만나기"를 눌렀을 때 (동네를 골라야 누를 수 있다) */
  onRegionConfirm: () => void;
  startTime: string | null;
  onStartTimeChange: (time: string | null) => void;
  /** 코스 날짜 "YYYY-MM-DD". null이면 오늘 (영업시간 경고가 그날 요일 기준이 된다) */
  date: string | null;
  /** 묵는 밤 수 (0 = 당일) */
  nights: number;
  /** 숙소 칸으로 정해진 밤 수 (설정보다 많으면 이쪽을 보여 준다) */
  scheduledNights: number;
  onDaysChange: (date: string | null, nights: number) => void;
  travelPref: TravelPref;
  onTravelPrefChange: (pref: TravelPref) => void;
  /** "3곳 · 총 5.4km · 14:00~18:29" (코스가 있을 때) */
  summary: string | null;
  savedCount: number;
  onOpenSaved: () => void;
  /** 저장 버튼: 없으면(빈 코스) 숨김 */
  save: { label: string; disabled: boolean; onClick: () => void } | null;
  onReset: (() => void) | null;
  /** 열린 시트 (빈 코스에서 "자동으로 짜기"를 누르면 지역 시트를 연다 — CourseBuilder가 관리) */
  sheet: ControlSheet;
  onSheetChange: (sheet: ControlSheet) => void;
};

const QUICK_TIMES = ["10:00", "11:00", "12:00", "14:00", "17:00", "18:00", "19:00"];

const PREFS: { id: TravelPref; label: string }[] = [
  { id: "transit", label: "대중교통" },
  { id: "car", label: "자차" },
];

const Chevron = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 fill-none stroke-ink-muted stroke-2">
    <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const pill = "flex h-11 min-w-0 items-center gap-1.5 rounded-xl px-3 text-sm font-bold transition-colors sm:px-3.5";

/** 설정 줄 날짜 글자: "오늘 11/30(월) 14:00" / "12/24(목)~12/26(토) 2박 3일" */
function whenLabel(date: string | null, nights: number, startTime: string | null) {
  const today = todayKst();
  const range = shortCourseRange(date, nights);
  const day = (date ?? today) === today && nights === 0 ? `오늘 ${range}` : range;
  return [day, nights > 0 ? nightsLabel(nights) : null, startTime].filter(Boolean).join(" · ");
}

/** 코스 위 한 줄 설정: 지역(필수) · 날짜(하루·기간)·시각 · 이동 수단 · 저장/초기화 */
export default function ControlBar({
  region,
  onRegionChange,
  onRegionConfirm,
  startTime,
  onStartTimeChange,
  date,
  nights,
  scheduledNights,
  onDaysChange,
  travelPref,
  onTravelPrefChange,
  summary,
  savedCount,
  onOpenSaved,
  save,
  onReset,
  sheet,
  onSheetChange,
}: Props) {
  const province = PROVINCES.find((p) => p.id === region.provinceId) ?? PROVINCES[0];
  const center = resolveRegionCenter(region.provinceId, region.hotspotId);
  const chosen = region.hotspotId !== null;
  const regionLabel = chosen ? `${province.name} · ${center.name}` : "어디서 만나요?";
  const shownNights = Math.max(nights, scheduledNights);
  const start = date ?? todayKst();
  const close = () => onSheetChange(null);

  return (
    <div className="flex flex-col gap-2 rounded-card bg-white p-3 shadow-card sm:flex-row sm:flex-wrap sm:items-center">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={() => onSheetChange("region")}
          className={`${pill} flex-1 justify-between sm:flex-none sm:justify-start ${
            chosen ? "bg-surface text-ink hover:bg-line-soft" : "bg-brand-soft text-brand-strong ring-2 ring-inset ring-brand/40 hover:bg-[#d6e9ff]"
          }`}
          aria-label={chosen ? `지역 바꾸기: ${regionLabel}` : "만날 지역 고르기"}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-none stroke-brand stroke-2">
              <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="12" cy="10" r="2.5" />
            </svg>
            <span className="truncate">{regionLabel}</span>
          </span>
          <Chevron />
        </button>
        {/* 고르기 어려우면 바로 아무 동네나 (시트를 열지 않고). 그림만 있으면 무슨 버튼인지 몰라서 글자로 */}
        <button
          type="button"
          onClick={() => onRegionChange(randomHotspot(region.provinceId, region.hotspotId))}
          aria-label={`${province.name}에서 랜덤으로 동네 고르기`}
          className="flex h-11 shrink-0 items-center justify-center rounded-xl bg-surface px-3.5 text-sm font-bold text-ink-sub transition-colors hover:bg-line-soft hover:text-ink"
        >
          랜덤 지역
        </button>
      </div>

      {/* 휴대폰: 날짜 글자(1박 이상·시각)가 길면 이동 수단을 다음 줄로 내려 날짜가 잘리지 않게. 내려간 이동 수단은 줄을 꽉 채운다 */}
      <div className="flex min-w-0 flex-wrap items-center gap-2 sm:flex-nowrap">
        <button
          type="button"
          onClick={() => onSheetChange("time")}
          className={`${pill} max-w-full flex-[1_0_auto] justify-between bg-surface text-ink hover:bg-line-soft sm:flex-none sm:justify-start`}
          aria-label={`날짜와 시작 시각 정하기: ${whenLabel(date, shownNights, startTime)}`}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-none stroke-brand stroke-2">
              <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
              <path d="M3.5 10h17M8 3v4M16 3v4" strokeLinecap="round" />
            </svg>
            <span className="truncate">{whenLabel(date, shownNights, startTime)}</span>
          </span>
          <Chevron />
        </button>
        <div role="radiogroup" aria-label="이동 수단" className={`${segment} flex-[1_0_auto] sm:flex-none`}>
          {PREFS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={travelPref === p.id}
              onClick={() => onTravelPrefChange(p.id)}
              // 줄을 꽉 채울 땐 반반, 날짜 옆에 붙을 땐 글자 폭보다 좁아지지 않게
              className={segmentItem(travelPref === p.id, "h-9 min-w-[max-content] flex-1 sm:flex-none")}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:ml-auto">
        {summary && <span className="text-[13px] font-medium text-ink-sub">{summary}</span>}
        <span className="ml-auto flex items-center gap-1 sm:ml-0">
          {savedCount > 0 && (
            <button type="button" onClick={onOpenSaved} className={btn("ghost", "sm")}>
              내 코스 {savedCount}
            </button>
          )}
          {save && (
            <button type="button" onClick={save.onClick} disabled={save.disabled} className={btn("weak", "sm", "disabled:bg-transparent disabled:opacity-100 disabled:text-ink-muted")}>
              {save.label}
            </button>
          )}
          {onReset && (
            <button type="button" onClick={onReset} className={btn("ghost", "sm", "text-ink-muted")}>
              초기화
            </button>
          )}
        </span>
      </div>

      {sheet === "region" && (
        <Sheet title="어디서 만나요?" onClose={close}>
          <p className="-mt-2 mb-4 text-[13px] text-ink-muted">동네를 골라야 그 근처로 코스를 짜 드려요. 고민되면 &lsquo;랜덤 지역 고르기&rsquo;를 눌러 보세요.</p>
          <RegionPicker value={region} onChange={onRegionChange} />
          <button
            type="button"
            disabled={!chosen}
            onClick={() => {
              onRegionConfirm();
              close();
            }}
            className={btn("primary", "xl", "mt-6 w-full")}
          >
            {chosen ? `${center.name}에서 만나기` : "동네를 골라 주세요"}
          </button>
        </Sheet>
      )}

      {sheet === "time" && (
        <Sheet title="언제 만나요?" onClose={close}>
          {/* 날짜: 고르면 그날 쉬는 곳(월요일 미술관·화요일 경복궁 등)과 해 지는 시각까지 맞춰 알려 준다. 기간을 고르면 1박 이상 코스 */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[15px] font-bold text-ink">
              {formatCourseRange(start, nights)}
              <span className="ml-1.5 text-brand">{nightsLabel(nights)}</span>
            </p>
            {(date !== null || nights > 0) && (
              <button type="button" onClick={() => onDaysChange(null, 0)} className={btn("gray", "sm", "h-8")}>
                오늘 당일로
              </button>
            )}
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="며칠 가요?">
            {Array.from({ length: Math.min(MAX_NIGHTS, 3) + 1 }, (_, n) => (
              <button key={n} type="button" aria-pressed={nights === n} onClick={() => onDaysChange(date, n)} className={chip(nights === n, "h-8 px-3 text-[13px]")}>
                {nightsLabel(n)}
              </button>
            ))}
          </div>
          <RangeCalendar start={start} nights={nights} onChange={(d, n) => onDaysChange(d, n)} />
          {nights > 0 && (
            <p className="mt-2 rounded-xl bg-brand-soft/70 px-3 py-2 text-[13px] text-ink-sub">
              🏨 밤마다 숙소를 하나씩 담으면 날짜별로 나눠 시간표를 짜 드려요. 같은 숙소에 묵으면 그 숙소를 한 번 더 담으면 돼요.
            </p>
          )}

          <h3 className="mb-1 mt-7 text-[15px] font-bold text-ink">{nights > 0 ? "첫날 시작 시각" : "시작 시각"}</h3>
          <p className="mb-3 text-[13px] text-ink-muted">장소마다 머무는 시간과 이동 시간을 더해 시간표를 짜 드려요.</p>
          <div className="flex flex-wrap gap-2">
            {QUICK_TIMES.map((t) => (
              <button key={t} type="button" aria-pressed={t === startTime} onClick={() => onStartTimeChange(t)} className={chip(t === startTime, "h-10 px-4")}>
                {t}
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-3 text-sm font-semibold text-ink-sub">
              직접 입력
              <input
                type="time"
                value={startTime ?? ""}
                onChange={(e) => e.target.value && onStartTimeChange(e.target.value)}
                className="h-10 rounded-xl bg-surface px-3 text-base font-bold text-ink outline-none ring-brand focus:ring-2 sm:text-[15px]"
              />
            </label>
            {startTime && (
              <button type="button" onClick={() => onStartTimeChange(null)} className="text-[13px] font-medium text-ink-muted hover:text-ink-sub">
                시각 지우기 (순서만 보기)
              </button>
            )}
          </div>
          <button type="button" onClick={close} className={btn("primary", "xl", "mt-6 w-full")}>
            완료
          </button>
        </Sheet>
      )}
    </div>
  );
}
