"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import NaverMap, { type MapStop } from "@/components/map/NaverMap";
import NaverPhoto from "@/components/ui/NaverPhoto";
import { btn } from "@/components/ui/toss";
import { getCategory, placeholderName } from "@/lib/course/categories";
import { addDays, shortCourseDate } from "@/lib/course/date";
import { distanceMeters, formatDistance, formatMinutes, TRAVEL_LABELS } from "@/lib/course/geo";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import { resolveRegionCenter } from "@/lib/course/regions";
import { buildSchedule, courseDays, formatClock, legTravel, type ScheduleItem } from "@/lib/course/schedule";
import type { CourseSnapshot, Place, PlacePhoto, TravelPref } from "@/lib/course/types";
import { useIsDesktop } from "@/lib/course/use-media";
import { usePlacePhotos } from "@/lib/course/use-place-info";

type Props = {
  course: CourseSnapshot;
  /** 장소 옆에 붙일 사진 (장소 id → 사진) */
  photos?: Record<string, PlacePhoto>;
  /** 카드 맨 위 (배지·제목·설명) */
  header?: ReactNode;
  /** 카드 맨 아래 (이 코스로 시작하기 등) */
  actions?: ReactNode;
  /** 맨 아래 작은 안내 */
  footnote?: ReactNode;
  /** 코스에 이동 수단이 없을 때 (글램핑은 자차) */
  defaultPref?: TravelPref;
  /** 장소 이름 위 작은 글씨 (stop key → "점심", "카페") */
  stepLabels?: Record<string, string>;
  /** side: 넓은 화면에선 오른쪽에 지도 고정 / below: 폭이 좁은 페이지(테스트 결과)라 늘 아래에 눌러서 펼치기 */
  mapLayout?: "side" | "below";
  /** photos에 없는 장소는 화면에서 사진을 찾아 붙인다 (예전에 올린 코스·테스트 결과처럼 사진을 안 담아 둔 코스) */
  loadMissingPhotos?: boolean;
};

const ROW_PHOTO = "h-12 w-12 shrink-0 rounded-xl sm:h-14 sm:w-14";

/** 담아 둔 사진이 없는 장소: 사진을 찾아서 있으면 붙이고, 없으면 칸을 비운다 */
function FetchedPhoto({ place }: { place: Place }) {
  const { value, loading } = usePlacePhotos(place);
  if (loading) return <span aria-hidden="true" className={`${ROW_PHOTO} animate-pulse bg-surface`} />;
  return value?.[0] ? <NaverPhoto photo={value[0]} alt={place.name} className={ROW_PHOTO} /> : null;
}

const lastCategory = (p: Place) => p.category.split(" > ").slice(-1)[0];

/** 화면에 보일 때 한 번 true (숨은 탭 안의 지도는 그리지 않는다: 크기가 0이라 깨지고 지도 사용량만 는다) */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !ref.current) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setSeen(true);
        io.disconnect();
      }
    }, { rootMargin: "200px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}

/**
 * 미리 짜 둔 코스를 코스 만들기 화면(내 코스)과 같은 모양으로 보여 준다: 시각 · 번호 · 장소 줄 · 이동 줄 + 오른쪽 지도.
 * 글램핑·크리스마스·연말·데이트 유형 테스트·모두의 코스가 같이 쓴다. 고치려면 "이 코스로 시작하기"로 코스 만들기 화면에 연다
 */
export default function CourseView({
  course,
  photos = {},
  header,
  actions,
  footnote,
  defaultPref = "transit",
  stepLabels = {},
  mapLayout = "side",
  loadMissingPhotos = false,
}: Props) {
  const pref = course.travelPref ?? defaultPref;
  const schedule = useMemo(() => (course.startTime ? buildSchedule(course.stops, course.startTime, pref, course.nights ?? 0) : null), [course, pref]);
  const itemByKey = useMemo(() => new Map<string, ScheduleItem>(schedule?.items.map((it) => [it.stop.key, it]) ?? []), [schedule]);
  const filled = course.stops.filter((s): s is typeof s & { place: Place } => s.place !== null);
  /** 정하지 않은 칸("☕ 카페")의 시각 */
  const slotByKey = useMemo(() => new Map(schedule?.slots.map((s) => [s.key, s]) ?? []), [schedule]);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [openPlanB, setOpenPlanB] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const isDesktop = useIsDesktop() && mapLayout === "side";
  const [mapRef, mapSeen] = useSeen<HTMLDivElement>();

  const mapStops: MapStop[] = useMemo(
    // 번호는 코스 순서 그대로 (정하지 않은 칸도 번호를 차지한다)
    () => course.stops.flatMap((s, n) => (s.place ? [{ key: s.key, order: n + 1, place: s.place, isAnchor: s.key === course.anchorKey }] : [])),
    [course],
  );
  const center = filled[0]?.place ?? resolveRegionCenter("seoul", null);
  const hasTimes = Boolean(schedule);
  const indent = hasTimes ? "ml-[74px] sm:ml-[88px]" : "ml-8 sm:ml-10";
  const dayText = (day: number) => (course.date ? `${day}일차 · ${shortCourseDate(addDays(course.date, day - 1))}` : `${day}일차`);
  // 여러 날 코스: 칸마다 몇째 날인지 (장소는 담은 날에 그대로, 숙소는 그날 안 어디에 있어도 그날 밤 숙소)
  const days = useMemo(() => courseDays(course.stops, course.nights ?? 0), [course]);
  const multiDay = days.endDay > 1;
  const dayOf = (key: string) => days.dayOf.get(key) ?? 1;
  /** 날이 바뀌는 줄 위에 "2일차 · 12/25(목)" 띠 */
  const dayBand = (n: number) => {
    const row = course.stops[n];
    const day = dayOf(row.key);
    if (!multiDay || (n > 0 && dayOf(course.stops[n - 1].key) === day)) return null;
    return (
      <span
        className={`mb-2 w-fit rounded-md px-2 py-[3px] text-xs font-bold ${indent} ${day % 2 === 1 ? "bg-brand-soft text-brand-strong" : "bg-ink text-white"} ${n > 0 ? "mt-2" : ""}`}
      >
        {dayText(day)}
      </span>
    );
  };

  function legAfter(i: number) {
    const here = filled[i];
    const next = filled[i + 1];
    if (!here || !next) return null;
    const scheduled = itemByKey.get(here.key)?.next;
    if (scheduled) return scheduled;
    const meters = distanceMeters(here.place, next.place);
    return { ...legTravel(meters, pref), meters };
  }

  const map = (className: string) => (
    <NaverMap className={className} stops={mapStops} focusedKey={focusedKey} onFocus={setFocusedKey} center={center} />
  );

  return (
    <div ref={mapRef} className={`flex flex-col gap-3 ${mapLayout === "side" ? "lg:flex-row lg:items-start lg:gap-4" : ""}`}>
      <section className="min-w-0 flex-1 rounded-card bg-white p-4 shadow-card sm:p-5">
        {header && <div className="mb-4 flex flex-col gap-1.5">{header}</div>}

        <ol className="flex flex-col">
          {course.stops.map((row, n) => {
            const nextRow = course.stops[n + 1];
            // 숙소에 입실하고 다시 나간 날의 끝: 밤에 숙소로 돌아간다 (다음 날 아침은 그 숙소에서 출발)
            const night = days.nightOf.get(dayOf(row.key));
            const backToNight = Boolean(nextRow && night && night.key !== row.key && dayOf(nextRow.key) !== dayOf(row.key));
            // 줄 사이 이동: 두 장소 사이면 이동 시간, 정하지 않은 칸이 끼면 안내만
            const connector = (leg: ReturnType<typeof legAfter>) =>
              nextRow ? (
                <li className="flex items-center gap-2 py-1.5 sm:gap-3" aria-label={`${n + 1}번에서 ${n + 2}번까지 이동`}>
                  {hasTimes && <span className="w-[42px] shrink-0 sm:w-[50px]" />}
                  <span className="flex w-6 shrink-0 justify-center sm:w-7">
                    <span className="h-7 border-l-2 border-dotted border-line" />
                  </span>
                  <span className="min-w-0 truncate text-[13px] text-ink-sub">
                    {backToNight
                      ? `🌙 ${night?.place?.name ?? "숙소"} 숙소로 돌아가서 쉬어요`
                      : leg && row.place && nextRow.place
                      ? `${TRAVEL_LABELS[leg.mode].icon} ${TRAVEL_LABELS[leg.mode].label} ${formatMinutes(leg.minutes)} · ${formatDistance(leg.meters)}`
                      : !row.place || !nextRow.place
                        ? "📍 어디로 갈지 정하면 이동 시간이 나와요"
                        : ""}
                  </span>
                </li>
              ) : null;

            if (!row.place) {
              // 정하지 않은 칸: 점선 카드 + 종류 그림 + 시간표 자리
              const slot = slotByKey.get(row.key);
              const { emoji, name } = placeholderName(row.categoryId);
              return (
                <Fragment key={row.key}>
                  <li className="flex flex-col">
                    {dayBand(n)}
                    <div className="flex items-stretch gap-2 sm:gap-3">
                      {hasTimes && (
                        <div className="flex w-[42px] shrink-0 flex-col items-end pt-3 leading-tight sm:w-[50px]">
                          {slot && (
                            <>
                              <span className="text-sm font-extrabold text-ink-sub sm:text-base">{formatClock(slot.arrive).text}</span>
                              <span className="text-xs text-ink-muted">~{formatClock(slot.leave).text}</span>
                            </>
                          )}
                        </div>
                      )}
                      <div className="flex w-6 shrink-0 justify-center pt-3 sm:w-7">
                        <span className="flex h-6 min-w-6 items-center justify-center whitespace-nowrap rounded-full bg-surface px-1.5 text-xs font-extrabold text-ink-muted sm:h-7 sm:min-w-7 sm:text-[13px]">
                          {n + 1}
                        </span>
                      </div>
                      <div className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl border-2 border-dashed border-line bg-white px-3 py-2.5 sm:px-4 sm:py-3">
                        <span aria-hidden="true" className={`flex shrink-0 items-center justify-center bg-surface text-2xl ${ROW_PHOTO}`}>
                          {emoji}
                        </span>
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-[15px] font-extrabold text-ink sm:text-base">{name}</span>
                          <span className="text-xs text-ink-muted">{row.categoryId === "stay" ? "어디서 묵을지 아직 안 정했어요" : "어디 갈지 아직 안 정했어요"}</span>
                          {row.memo && <span className="text-[13px] text-ink-sub">📝 {row.memo}</span>}
                        </span>
                      </div>
                    </div>
                  </li>
                  {connector(null)}
                </Fragment>
              );
            }

            const stop = row as typeof row & { place: Place };
            const i = filled.indexOf(stop);
            const item = itemByKey.get(stop.key);
            const leg = legAfter(i);
            const category = getCategory(stop.categoryId);
            const alternates = stop.alternates ?? [];
            const photo = photos[stop.place.id];
            const planBOpen = openPlanB === stop.key;
            return (
              <Fragment key={stop.key}>
                <li className="flex flex-col">
                  {dayBand(n)}
                  <div className="flex items-stretch gap-2 sm:gap-3">
                    {hasTimes && (
                      <div className="flex w-[42px] shrink-0 flex-col items-end pt-3 leading-tight sm:w-[50px]">
                        {item && (
                          <>
                            <span className="text-sm font-extrabold text-ink sm:text-base">{formatClock(item.arrive).text}</span>
                            {(!item.overnight || item.midDay) && <span className="text-xs text-ink-muted">~{formatClock(item.leave).text}</span>}
                          </>
                        )}
                      </div>
                    )}
                    <div className="flex w-6 shrink-0 justify-center pt-3 sm:w-7">
                      <span className="flex h-6 min-w-6 items-center justify-center whitespace-nowrap rounded-full bg-brand px-1.5 text-xs font-extrabold text-white sm:h-7 sm:min-w-7 sm:text-[13px]">
                        {n + 1}
                      </span>
                    </div>
                    <div
                      className={`flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors sm:px-4 sm:py-3 ${
                        item?.overnight ? "bg-[#eef6ff] ring-1 ring-[#cfe3fb]" : "bg-surface-soft"
                      } ${focusedKey === stop.key ? "ring-2 ring-brand/60" : ""}`}
                    >
                      {photo ? <NaverPhoto photo={photo} alt={stop.place.name} className={ROW_PHOTO} /> : loadMissingPhotos ? <FetchedPhoto place={stop.place} /> : null}
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        {stepLabels[stop.key] && <span className="-mb-1 text-xs font-bold text-brand">{stepLabels[stop.key]}</span>}
                        <button
                          type="button"
                          onClick={() => {
                            setFocusedKey(stop.key);
                            if (!isDesktop) setMapOpen(true);
                          }}
                          className="tap flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-left"
                        >
                          <span className="text-[15px] font-extrabold text-ink sm:text-base">
                            {item?.overnight && "🏕️ "}
                            {stop.place.name}
                          </span>
                          <span className="text-xs text-ink-muted">{category ? category.label : lastCategory(stop.place)}</span>
                        </button>
                        {item?.overnight && (
                          <span className="text-[13px] font-semibold text-brand-strong">
                            입실 {item.overnight.checkIn} · 다음 날 {item.overnight.checkOut} 퇴실
                          </span>
                        )}
                        {stop.memo && <span className="text-[13px] text-ink-sub">📝 {stop.memo}</span>}
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                          {alternates.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setOpenPlanB(planBOpen ? null : stop.key)}
                              aria-expanded={planBOpen}
                              className="tap h-[26px] rounded-full border border-line bg-white px-2.5 font-bold text-ink-sub hover:border-brand hover:text-brand"
                            >
                              Plan B {alternates.length}곳 {planBOpen ? "▾" : "▸"}
                            </button>
                          )}
                          <a href={naverPlaceSearchUrl(stop.place)} target="_blank" rel="noopener noreferrer" className="tap font-bold text-[#00843d] hover:underline">
                            {item?.overnight ? "사진·가격·예약 확인 ↗" : "영업·웨이팅 확인 ↗"}
                          </a>
                        </span>
                      </div>
                    </div>
                  </div>
                  {planBOpen && (
                    <ul className={`mt-2 flex flex-col gap-1.5 rounded-2xl border border-line-soft bg-white p-2.5 ${indent}`}>
                      <li className="px-1 text-xs font-extrabold text-ink-sub">Plan B · 웨이팅·만석이면 여기로</li>
                      {alternates.map((alt) => (
                        <li key={alt.id}>
                          <a
                            href={naverPlaceSearchUrl(alt)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex flex-wrap items-baseline gap-x-2 rounded-xl bg-surface-soft px-2.5 py-2 hover:bg-brand-soft/60"
                          >
                            <span className="text-[13px] font-bold text-ink">{alt.name} ↗</span>
                            <span className="text-[11px] text-ink-muted">
                              {lastCategory(alt)} · {formatDistance(distanceMeters(stop.place, alt))}
                            </span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
                {connector(leg)}
              </Fragment>
            );
          })}
        </ol>

        {actions && <div className="mt-5 flex flex-col gap-2 border-t border-line-soft pt-4 sm:flex-row">{actions}</div>}
        {footnote && <p className="mt-3 text-xs text-ink-muted">{footnote}</p>}
      </section>

      {/* 컴퓨터: 오른쪽에 지도 고정 / 휴대폰: 눌러서 펼치기 (화면이 보일 때만 지도를 그린다) */}
      {isDesktop ? (
        <aside aria-label="코스 지도" className="sticky top-20 w-[380px] shrink-0 overflow-hidden rounded-card bg-white shadow-card">
          {mapSeen ? map("h-[520px]") : <div className="h-[520px] bg-surface" />}
        </aside>
      ) : mapOpen ? (
        <section className="relative overflow-hidden rounded-card bg-white shadow-card">
          {map("h-80")}
          <button type="button" onClick={() => setMapOpen(false)} className={btn("gray", "sm", "absolute left-3 top-3 z-10 h-8 bg-white/95 shadow-sm")}>
            지도 접기
          </button>
        </section>
      ) : (
        <button type="button" onClick={() => setMapOpen(true)} className={btn("gray", "lg", "w-full bg-white shadow-card hover:text-brand")}>
          🗺️ 지도에서 코스 보기
        </button>
      )}
    </div>
  );
}
