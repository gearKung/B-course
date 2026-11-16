import NaverPhoto from "@/components/ui/NaverPhoto";
import { formatDistance, formatMinutes, TRAVEL_LABELS } from "@/lib/course/geo";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import { formatClock, type Schedule } from "@/lib/course/schedule";
import type { Place, PlacePhoto } from "@/lib/course/types";

const lastCategory = (p: Place) => p.category.split(" > ").slice(-1)[0];

/**
 * 미리 짜 둔 코스의 시간표 (글램핑·크리스마스 페이지). 장소를 누르면 네이버 지도로 간다.
 * 이틀에 걸친 코스(글램핑 1박)만 "첫째 날·둘째 날"을 붙인다
 */
export default function ScheduleList({ schedule, photos }: { schedule: Schedule; photos: Record<string, PlacePhoto> }) {
  const multiDay = schedule.items.some((item) => item.day === 2);
  return (
    <ol className="flex flex-col">
      {schedule.items.map((item, i) => {
        const photo = photos[item.stop.place.id];
        return (
          <li key={item.stop.key} className="flex flex-col">
            {multiDay && (i === 0 || schedule.items[i - 1].day !== item.day) && (
              <span
                className={`mb-2 w-fit rounded-full px-2.5 py-0.5 text-xs font-bold ${item.day === 1 ? "bg-brand-soft text-brand" : "bg-ink text-white"} ${i > 0 ? "mt-2" : ""}`}
              >
                {item.day === 1 ? "첫째 날" : "둘째 날"}
              </span>
            )}
            <div className="flex gap-3">
              <span className="w-12 shrink-0 pt-1 text-right text-[15px] font-bold text-ink">{formatClock(item.arrive).text}</span>
              <a
                href={naverPlaceSearchUrl(item.stop.place)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-w-0 flex-1 items-start gap-3 rounded-2xl bg-surface-soft px-3 py-2.5 transition-colors hover:bg-brand-soft/60"
              >
                {photo && <NaverPhoto photo={photo} alt={item.stop.place.name} className="h-14 w-14 shrink-0 rounded-xl" />}
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[15px] font-bold text-ink">
                      {item.overnight && "🏕️ "}
                      {item.stop.place.name}
                    </span>
                    <span className="text-xs text-ink-muted">{lastCategory(item.stop.place)}</span>
                  </span>
                  {item.overnight && (
                    <span className="text-[13px] text-ink-sub">
                      입실 {item.overnight.checkIn} · 다음 날 퇴실 {item.overnight.checkOut}
                    </span>
                  )}
                  {item.stop.memo && <span className="text-[13px] text-ink-sub">📝 {item.stop.memo}</span>}
                  {item.stop.alternates && item.stop.alternates.length > 0 && (
                    <span className="text-[13px] text-ink-sub">
                      <b className="font-semibold">Plan B</b> {item.stop.alternates.map((a) => a.name).join(", ")}
                    </span>
                  )}
                </span>
              </a>
            </div>
            {item.next && (
              <span className="py-1.5 pl-[60px] text-xs text-ink-muted">
                {TRAVEL_LABELS[item.next.mode].icon} {TRAVEL_LABELS[item.next.mode].label} {formatMinutes(item.next.minutes)} ·{" "}
                {formatDistance(item.next.meters)}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
