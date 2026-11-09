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
  /** 숙소(1박) 입실·퇴실 시각 변경 */
  onStayTimesChange: (key: string, times: { checkIn?: string; checkOut?: string }) => void;
};

const QUICK_TIMES = ["11:00", "12:00", "14:00", "17:00", "18:00", "19:00"];

const PREFS: { id: TravelPref; label: string }[] = [
  { id: "transit", label: "🚇 대중교통" },
  { id: "car", label: "🚗 자차" },
];

/** hideDay: 1박 2일처럼 "첫째 날/둘째 날" 구분이 이미 있으면 "+1일" 표시를 생략 */
function Clock({ minutes, className = "", hideDay = false }: { minutes: number; className?: string; hideDay?: boolean }) {
  const { text, nextDay } = formatClock(minutes);
  return (
    <span className={className}>
      {nextDay && !hideDay && <span className="mr-0.5 text-[10px] font-semibold text-danger">+1일</span>}
      {text}
    </span>
  );
}

/** 시작 시각 + 머무는 시간 + 이동 시간으로 짠 약속 시간표 */
export default function ScheduleCard({
  stops,
  startTime,
  travelPref,
  onStartTimeChange,
  onTravelPrefChange,
  onStayChange,
  onStayTimesChange,
}: Props) {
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
              {schedule.overnight ? (
                // 1박 2일은 "총 26시간"보다 둘째 날 끝나는 시각이 알기 쉽다
                <>
                  → 끝 둘째 날 <Clock minutes={schedule.end} hideDay className="font-bold text-ink" />
                  <span className="text-ink-muted"> · 1박 2일</span>
                </>
              ) : (
                <>
                  → 끝 <Clock minutes={schedule.end} className="font-bold text-ink" />
                  <span className="text-ink-muted"> · 총 {formatMinutes(schedule.end - schedule.start)}</span>
                </>
              )}
            </span>
            <button type="button" onClick={() => onStartTimeChange(null)} className="ml-auto text-xs font-medium text-ink-muted hover:text-ink-sub">
              시간표 지우기
            </button>
          </div>

          <ol className="flex flex-col">
            {schedule.items.map((item, i) => (
              <li key={item.stop.key} className="flex flex-col">
                {/* 1박 2일이면 날짜 구분 */}
                {schedule.overnight && (i === 0 || schedule.items[i - 1].day !== item.day) && (
                  <span className={`mb-2 w-fit rounded-full px-2.5 py-0.5 text-xs font-bold ${item.day === 1 ? "bg-brand-soft text-brand" : "bg-ink text-white"} ${i > 0 ? "mt-2" : ""}`}>
                    {item.day === 1 ? "첫째 날" : "둘째 날"}
                  </span>
                )}
                {item.waitBefore >= 30 && (
                  <div className="flex items-center gap-3 pb-1.5">
                    <span className="w-14 shrink-0" />
                    <span className="w-7 shrink-0" />
                    <span className="text-xs text-ink-muted">⏳ 입실까지 {formatMinutes(item.waitBefore)} 여유 — 앞에 볼거리나 장보기를 넣어 보세요</span>
                  </div>
                )}
                <div className="flex items-center gap-3">
                  <div className="flex w-14 shrink-0 flex-col items-end leading-tight">
                    <Clock minutes={item.arrive} hideDay={schedule.overnight} className="text-[15px] font-bold text-ink" />
                    {!item.overnight && (
                      <span className="text-xs text-ink-muted" title="떠나는 시각">
                        ~<Clock minutes={item.leave} hideDay={schedule.overnight} />
                      </span>
                    )}
                  </div>
                  <span className="flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full bg-brand px-2 text-[13px] font-bold text-white">
                    {i + 1}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-2xl bg-surface-soft px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <span className="truncate text-[15px] font-semibold text-ink">
                      {item.overnight && <span className="mr-1">🏕️</span>}
                      {item.stop.place.name}
                    </span>
                    {item.overnight ? (
                      // 숙소: 머무는 시간 대신 입실·퇴실 시각
                      <span className="flex shrink-0 flex-wrap items-center gap-2 text-[13px] text-ink-sub">
                        <label className="flex items-center gap-1">
                          입실
                          <input
                            type="time"
                            value={item.overnight.checkIn}
                            onChange={(e) => e.target.value && onStayTimesChange(item.stop.key, { checkIn: e.target.value })}
                            className="h-8 rounded-lg bg-white px-1.5 text-[13px] font-semibold text-ink outline-none ring-brand focus:ring-2"
                          />
                        </label>
                        <label className="flex items-center gap-1">
                          다음 날 퇴실
                          <input
                            type="time"
                            value={item.overnight.checkOut}
                            onChange={(e) => e.target.value && onStayTimesChange(item.stop.key, { checkOut: e.target.value })}
                            className="h-8 rounded-lg bg-white px-1.5 text-[13px] font-semibold text-ink outline-none ring-brand focus:ring-2"
                          />
                        </label>
                      </span>
                    ) : (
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
                    )}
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
