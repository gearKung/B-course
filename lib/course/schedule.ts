import { inferCategoryId, type CategoryId } from "./categories";
import { distanceMeters, estimateTravel, type TravelEstimate } from "./geo";
import type { CourseStop, Place, TravelPref } from "./types";

/**
 * 약속 시간표: 시작 시각 + 장소별 머무는 시간 + 이동 시간으로 각 장소 도착/출발 시각을 계산한다.
 * 이동 시간은 직선 거리 기반 근사치(lib/course/geo.ts)라 실제와 차이가 날 수 있다.
 */

/** 카테고리별 기본 머무는 시간(분) */
const DEFAULT_STAY: Record<CategoryId, number> = {
  cafe: 60,
  food: 90,
  culture: 90,
  park: 60,
  night: 60,
  bar: 120,
  tour: 90,
  activity: 120,
  stay: 60,
};
const FALLBACK_STAY = 60;

export const STAY_STEP = 15;
export const MIN_STAY = 15;
export const MAX_STAY = 8 * 60;

export function clampStay(minutes: number) {
  return Math.min(MAX_STAY, Math.max(MIN_STAY, Math.round(minutes / STAY_STEP) * STAY_STEP));
}

export function stayOf(stop: Pick<CourseStop, "stayMinutes" | "categoryId" | "place">) {
  if (stop.stayMinutes) return clampStay(stop.stayMinutes);
  const category = stop.categoryId ?? inferCategoryId(stop.place?.category);
  return category ? DEFAULT_STAY[category] : FALLBACK_STAY;
}

/** 고른 수단과 도보 중 더 빠른 쪽 (1km 이하는 도보만) */
export function legTravel(meters: number, pref: TravelPref): TravelEstimate {
  const options = estimateTravel(meters).filter((e) => e.mode === "walk" || e.mode === pref);
  return options.reduce((best, e) => (e.minutes < best.minutes ? e : best));
}

/* ---------- 시각 문자열 ---------- */

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidTime(value: unknown): value is string {
  return typeof value === "string" && TIME_PATTERN.test(value);
}

/** "14:30" → 870 (자정부터 분) */
export function parseTime(value: string) {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

/** 870 → "14:30". 자정을 넘기면 nextDay */
export function formatClock(minutes: number) {
  const day = Math.floor(minutes / (24 * 60));
  const inDay = minutes - day * 24 * 60;
  const hh = String(Math.floor(inDay / 60)).padStart(2, "0");
  const mm = String(inDay % 60).padStart(2, "0");
  return { text: `${hh}:${mm}`, nextDay: day > 0 };
}

/* ---------- 여러 날: 숙소 입실·퇴실 ---------- */

export const DEFAULT_CHECK_IN = "15:00";
export const DEFAULT_CHECK_OUT = "11:00";
const DAY_MINUTES = 24 * 60;
/** 코스 하나에 묵을 수 있는 밤 (5박 6일까지) */
export const MAX_NIGHTS = 5;

/** 숙소(글램핑·호텔·펜션 등) 칸인지. 숙소 칸 하나가 하룻밤이다 */
export function isStayStop(stop: Pick<CourseStop, "categoryId" | "place">) {
  return (stop.categoryId ?? inferCategoryId(stop.place?.category)) === "stay";
}

export function stayTimesOf(stop: Pick<CourseStop, "checkIn" | "checkOut">) {
  return {
    checkIn: isValidTime(stop.checkIn) ? stop.checkIn : DEFAULT_CHECK_IN,
    checkOut: isValidTime(stop.checkOut) ? stop.checkOut : DEFAULT_CHECK_OUT,
  };
}

/* ---------- 시간표 계산 ---------- */

export type ScheduleItem = {
  stop: CourseStop & { place: Place };
  /** 도착(=시작) / 떠나는 시각, 첫째 날 자정부터 분 (둘째 날이면 1440 이상) */
  arrive: number;
  leave: number;
  stay: number;
  /** 몇째 날 일정인지 (1부터. 숙소는 입실한 날) */
  day: number;
  /** 숙박하는 숙소면 입실·퇴실 시각 */
  overnight: { checkIn: string; checkOut: string } | null;
  /** 숙소 입실 시각까지 남는 시간(분). 일찍 도착하면 생긴다 */
  waitBefore: number;
  /** 다음 장소까지 이동. 마지막 장소면 null */
  next: (TravelEstimate & { meters: number }) | null;
};

/** overnight: 하룻밤 이상 묵는지 / nights: 묵는 밤 수 */
export type Schedule = { items: ScheduleItem[]; start: number; end: number; overnight: boolean; nights: number };

/**
 * 장소가 채워진 stop만 순서대로 시간표에 올린다 (빈 슬롯은 건너뜀).
 * 숙소 칸마다 하룻밤: 입실 시각(늦게 도착하면 도착 시각)에 들어가 다음 날 퇴실 시각에 나오고,
 * 그 뒤 장소들은 다음 날 일정이 된다. 2박이면 숙소 칸이 두 개 (같은 숙소에 두 밤이면 같은 숙소를 한 번 더 담는다)
 */
export function buildSchedule(stops: CourseStop[], startTime: string, pref: TravelPref): Schedule {
  const filled = stops.filter((s): s is CourseStop & { place: Place } => s.place !== null);
  // 아직 비어 있는 숙소 칸도 하룻밤으로 센다 (여러 날 자동 짜기에서 근처 숙소를 못 찾았을 때 등).
  // 그 뒤 장소는 다음 날 아침(퇴실 시각)부터 이어진다. emptyNightsBefore[i] = i번째 장소 바로 앞의 빈 숙소 칸 수
  const emptyNightsBefore: number[] = [];
  let pendingEmpty = 0;
  for (const s of stops) {
    if (s.place) {
      emptyNightsBefore.push(pendingEmpty);
      pendingEmpty = 0;
    } else if (s.categoryId === "stay" && emptyNightsBefore.length > 0) {
      pendingEmpty += 1;
    }
  }
  const start = parseTime(startTime);
  let clock = start;
  let lastLeave = start;
  let nights = 0;

  const items = filled.map((stop, i): ScheduleItem => {
    for (let k = 0; k < emptyNightsBefore[i] && nights < MAX_NIGHTS; k++) {
      // 앞 장소에서 숙소로 가서 자고, 다음 날 퇴실 시각에 나와 같은 이동 시간을 들여 온다
      const travel = clock - lastLeave;
      lastLeave = (Math.floor(lastLeave / DAY_MINUTES) + 1) * DAY_MINUTES + parseTime(DEFAULT_CHECK_OUT);
      clock = lastLeave + travel;
      nights += 1;
    }
    let arrive = clock;
    let leave: number;
    let waitBefore = 0;
    let overnight: ScheduleItem["overnight"] = null;
    const day = nights + 1;

    if (nights < MAX_NIGHTS && isStayStop(stop)) {
      const times = stayTimesOf(stop);
      // 입실 시각은 도착한 날 기준 (둘째 날 숙소면 둘째 날 15:00)
      const checkIn = Math.floor(arrive / DAY_MINUTES) * DAY_MINUTES + parseTime(times.checkIn);
      if (arrive < checkIn) {
        waitBefore = checkIn - arrive;
        arrive = checkIn;
      }
      // 다음 날 퇴실 (입실이 이미 자정을 넘긴 경우도 그다음 날 퇴실)
      leave = (Math.floor(arrive / DAY_MINUTES) + 1) * DAY_MINUTES + parseTime(times.checkOut);
      overnight = times;
      nights += 1;
    } else {
      leave = arrive + stayOf(stop);
    }

    const following = filled[i + 1];
    const next = following
      ? (() => {
          const meters = distanceMeters(stop.place, following.place);
          return { ...legTravel(meters, pref), meters };
        })()
      : null;
    clock = leave + (next?.minutes ?? 0);
    lastLeave = leave;
    return { stop, arrive, leave, stay: leave - arrive, day, overnight, waitBefore, next };
  });
  // 마지막 장소 뒤의 빈 숙소 칸 (그날 밤 묵을 곳을 아직 안 고름)
  nights = Math.min(MAX_NIGHTS, nights + pendingEmpty);

  return { items, start, end: items.length ? items[items.length - 1].leave : start, overnight: nights > 0, nights };
}
