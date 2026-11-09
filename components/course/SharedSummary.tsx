"use client";

import { distanceMeters, formatDistance, formatMinutes, TRAVEL_LABELS } from "@/lib/course/geo";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import { droppedWaypoints, openNaverRoute } from "@/lib/course/open-route";
import { filledStops } from "@/lib/course/reducer";
import { buildSchedule, formatClock, legTravel } from "@/lib/course/schedule";
import type { CourseState } from "@/lib/course/types";

type Props = {
  state: CourseState;
  /** "이 코스 고쳐 쓰기": 아래 편집 영역으로 이동 */
  onEdit: () => void;
  /** 내 코스(이 브라우저)에 저장 */
  onSave: () => void;
  saved: boolean;
};

/**
 * 공유 링크로 들어온 사람에게 먼저 보여주는 읽기용 요약.
 * "몇 시에 어디로, 다음은 어디로, 막히면 어디로(Plan B)"만 한눈에 보이게 하고, 편집은 아래에서.
 */
export default function SharedSummary({ state, onEdit, onSave, saved }: Props) {
  const stops = filledStops(state.stops);
  if (stops.length === 0) return null;
  const places = stops.map((s) => s.place);
  const schedule = state.startTime ? buildSchedule(state.stops, state.startTime, state.travelPref) : null;
  const total = places.slice(1).reduce((sum, p, i) => sum + distanceMeters(places[i], p), 0);
  const dropped = droppedWaypoints(places);

  return (
    <section className="flex flex-col gap-5 rounded-card bg-white p-5 shadow-card ring-2 ring-brand/20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-ink">코스 한눈에 보기</h2>
        <span className="rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink-sub">
          {stops.length}곳{total > 0 && ` · 총 ${formatDistance(total)}`}
          {schedule &&
            (schedule.overnight
              ? ` · 1박 2일 · ${formatClock(schedule.start).text} ~ 둘째 날 ${formatClock(schedule.end).text}`
              : ` · ${formatClock(schedule.start).text}~${formatClock(schedule.end).text}`)}
        </span>
      </div>

      <ol className="flex flex-col">
        {stops.map((stop, i) => {
          const item = schedule?.items[i];
          const next = places[i + 1];
          const leg = item?.next ?? (next ? { ...legTravel(distanceMeters(stop.place, next), state.travelPref), meters: distanceMeters(stop.place, next) } : null);
          return (
            <li key={stop.key} className="flex flex-col">
              {schedule?.overnight && item && (i === 0 || schedule.items[i - 1].day !== item.day) && (
                <span className={`mb-2 w-fit rounded-full px-2.5 py-0.5 text-xs font-bold ${item.day === 1 ? "bg-brand-soft text-brand" : "bg-ink text-white"} ${i > 0 ? "mt-2" : ""}`}>
                  {item.day === 1 ? "첫째 날" : "둘째 날"}
                </span>
              )}
              <div className="flex gap-3">
                <div className="flex w-12 shrink-0 flex-col items-end pt-1 leading-tight">
                  {item && <span className="text-[15px] font-bold text-ink">{formatClock(item.arrive).text}</span>}
                </div>
                <span className="mt-1 flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full bg-brand px-2 text-[13px] font-bold text-white">
                  {i + 1}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1 rounded-2xl bg-surface-soft px-3 py-2.5">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[15px] font-bold text-ink">{stop.place.name}</span>
                    <span className="text-xs text-ink-muted">{stop.place.category.split(" > ").slice(-1)[0]}</span>
                  </span>
                  {item?.overnight && (
                    <span className="text-[13px] font-semibold text-ink-sub">
                      🏕️ 입실 {item.overnight.checkIn} · 다음 날 퇴실 {item.overnight.checkOut}
                    </span>
                  )}
                  {stop.memo && <span className="text-[13px] text-ink-sub">📝 {stop.memo}</span>}
                  {stop.alternates && stop.alternates.length > 0 && (
                    <span className="text-[13px] text-ink-sub">
                      <b className="font-semibold">Plan B</b>{" "}
                      {stop.alternates.map((alt, j) => (
                        <span key={alt.id}>
                          {j > 0 && ", "}
                          <a href={naverPlaceSearchUrl(alt)} target="_blank" rel="noopener noreferrer" className="hover:text-naver hover:underline">
                            {alt.name}
                          </a>
                        </span>
                      ))}
                    </span>
                  )}
                  <a
                    href={naverPlaceSearchUrl(stop.place)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-fit text-xs font-semibold text-naver hover:underline"
                  >
                    영업·웨이팅 확인 ↗
                  </a>
                </div>
              </div>
              {leg && (
                <div className="flex items-center gap-3 py-1.5">
                  <span className="w-12 shrink-0" />
                  <span className="flex w-7 shrink-0 justify-center">
                    <span className="h-5 border-l-2 border-dotted border-line" />
                  </span>
                  <span className="text-xs text-ink-muted">
                    {TRAVEL_LABELS[leg.mode].icon} {TRAVEL_LABELS[leg.mode].label} {formatMinutes(leg.minutes)} · {formatDistance(leg.meters)}
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <div className="flex flex-col gap-2 sm:flex-row">
        {places.length >= 2 && (
          <button
            type="button"
            onClick={() => openNaverRoute(places)}
            className="h-12 flex-1 rounded-2xl bg-naver text-[15px] font-bold text-white transition-opacity hover:opacity-90"
          >
            네이버 지도로 경로 보기
          </button>
        )}
        <button
          type="button"
          onClick={onSave}
          disabled={saved}
          className="h-12 flex-1 rounded-2xl bg-brand-soft text-[15px] font-bold text-brand transition-colors hover:bg-brand hover:text-white disabled:bg-surface disabled:text-ink-muted"
        >
          {saved ? "내 코스에 저장됨 ✓" : "내 코스에 저장"}
        </button>
        <button
          type="button"
          onClick={onEdit}
          className="h-12 flex-1 rounded-2xl bg-surface text-[15px] font-bold text-ink-sub transition-colors hover:bg-line-soft"
        >
          고쳐서 쓰기
        </button>
      </div>
      {dropped > 0 && (
        <p className="-mt-2 text-center text-xs text-ink-muted">네이버 지도는 경유지를 5곳까지만 지원해 뒤쪽 {dropped}곳은 경로에서 빠져요</p>
      )}
    </section>
  );
}
