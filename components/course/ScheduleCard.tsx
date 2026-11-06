"use client";

import { formatDistance, formatMinutes, TRAVEL_LABELS } from "@/lib/course/geo";
import { buildSchedule, formatClock, MAX_STAY, MIN_STAY, STAY_STEP } from "@/lib/course/schedule";
import type { CourseStop, TravelPref } from "@/lib/course/types";

type Props = {
  stops: CourseStop[];
  startTime: string | null;
  travelPref: TravelPref;
  onStartTimeChange: (time: string | null) => void;
  onTravelPrefChange: (pref: TravelPref) => void;
  onStayChange: (key: string, minutes: number) => void;
};

const QUICK_TIMES = ["11:00", "12:00", "14:00", "17:00", "18:00", "19:00"];

const PREFS: { id: TravelPref; label: string }[] = [
  { id: "transit", label: "🚇 대중교통" },
  { id: "car", label: "🚗 자차" },
];

function Clock({ minutes, className = "" }: { minutes: number; className?: string }) {
  const { text, nextDay } = formatClock(minutes);
  return (
    <span className={className}>
      {nextDay && <span className="mr-0.5 text-[10px] font-semibold text-danger">+1일</span>}
      {text}
    </span>
  );
}

/** 시작 시각 + 머무는 시간 + 이동 시간으로 짠 약속 시간표 */
export default function ScheduleCard({ stops, startTime, travelPref, onStartTimeChange, onTravelPrefChange, onStayChange }: Props) {
  const schedule = startTime ? buildSchedule(stops, startTime, travelPref) : null;
  const stepButton =
    "flex h-7 w-7 items-center justify-center rounded-lg bg-white text-base font-bold text-ink-sub shadow-sm transition-colors hover:text-brand disabled:opacity-30";

  return (
    <section id="schedule" className="flex scroll-mt-24 flex-col gap-5 rounded-card bg-white p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-lg font-bold text-ink">약속 시간표</h2>
        <div role="radiogroup" aria-label="이동 수단" className="flex rounded-xl bg-surface p-1">
          {PREFS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={travelPref === p.id}
              onClick={() => onTravelPrefChange(p.id)}
              className={`h-8 rounded-lg px-3 text-xs font-semibold transition-all ${
                travelPref === p.id ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink-sub"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {!schedule ? (
        <div className="flex flex-col gap-3">
          <p className="text-[15px] font-semibold text-ink">몇 시에 만나요?</p>
          <div className="flex flex-wrap items-center gap-2">
            {QUICK_TIMES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onStartTimeChange(t)}
                className="h-9 rounded-full bg-surface px-3.5 text-sm font-semibold text-ink-sub transition-colors hover:bg-brand-soft hover:text-brand"
              >
                {t}
              </button>
            ))}
            <input
              type="time"
              aria-label="직접 입력"
              onChange={(e) => e.target.value && onStartTimeChange(e.target.value)}
              className="h-9 rounded-full bg-surface px-3 text-sm text-ink-sub outline-none ring-brand focus:ring-2"
            />
          </div>
          <p className="text-xs text-ink-muted">시작 시간을 정하면 장소마다 머무는 시간과 이동 시간을 더해 시간표를 짜 드려요.</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-surface-soft px-4 py-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-ink-sub">
              시작
              <input
                type="time"
                value={startTime!}
                onChange={(e) => e.target.value && onStartTimeChange(e.target.value)}
                className="h-9 rounded-lg bg-white px-2 text-[15px] font-bold text-ink outline-none ring-brand focus:ring-2"
              />
            </label>
            <span className="text-sm text-ink-sub">
              → 끝 <Clock minutes={schedule.end} className="font-bold text-ink" />
              <span className="text-ink-muted"> · 총 {formatMinutes(schedule.end - schedule.start)}</span>
            </span>
            <button type="button" onClick={() => onStartTimeChange(null)} className="ml-auto text-xs font-medium text-ink-muted hover:text-ink-sub">
              시간표 지우기
            </button>
          </div>

          <ol className="flex flex-col">
            {schedule.items.map((item, i) => (
              <li key={item.stop.key} className="flex flex-col">
                <div className="flex items-center gap-3">
                  <div className="flex w-14 shrink-0 flex-col items-end leading-tight">
                    <Clock minutes={item.arrive} className="text-[15px] font-bold text-ink" />
                    <span className="text-xs text-ink-muted" title="떠나는 시각">
                      ~<Clock minutes={item.leave} />
                    </span>
                  </div>
                  <span className="flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full bg-brand px-2 text-[13px] font-bold text-white">
                    {i + 1}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-2xl bg-surface-soft px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <span className="truncate text-[15px] font-semibold text-ink">{item.stop.place.name}</span>
                    <span className="flex shrink-0 items-center gap-1.5" aria-label="머무는 시간">
                      <button
                        type="button"
                        className={stepButton}
                        disabled={item.stay <= MIN_STAY}
                        onClick={() => onStayChange(item.stop.key, item.stay - STAY_STEP)}
                        aria-label="머무는 시간 줄이기"
                      >
                        −
                      </button>
                      <span className="w-16 text-center text-[13px] font-semibold text-ink-sub">{formatMinutes(item.stay)}</span>
                      <button
                        type="button"
                        className={stepButton}
                        disabled={item.stay >= MAX_STAY}
                        onClick={() => onStayChange(item.stop.key, item.stay + STAY_STEP)}
                        aria-label="머무는 시간 늘리기"
                      >
                        +
                      </button>
                    </span>
                  </div>
                </div>
                {item.next && (
                  <div className="flex items-center gap-3 py-1.5">
                    <span className="w-14 shrink-0" />
                    <span className="flex w-7 shrink-0 justify-center">
                      <span className="h-6 border-l-2 border-dotted border-line" />
                    </span>
                    <span className="text-xs text-ink-muted">
                      {TRAVEL_LABELS[item.next.mode].icon} {TRAVEL_LABELS[item.next.mode].label} {formatMinutes(item.next.minutes)} ·{" "}
                      {formatDistance(item.next.meters)}
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ol>
          <p className="text-xs text-ink-muted">이동 시간은 거리로 계산한 예상치예요. 가까운 구간은 걷는 게 빠르면 도보로 계산해요.</p>
        </>
      )}
    </section>
  );
}
