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

/** 아직 어디 갈지 안 정한 칸 ("☕ 카페"만 정해 둠): 그 업종의 보통 머무는 시간만큼 시간표에 자리를 잡는다 */
export type ScheduleSlot = { key: string; arrive: number; leave: number; day: number };

/** overnight: 하룻밤 이상 묵는지 / nights: 묵는 밤 수 / slots: 정하지 않은 칸의 시각 */
export type Schedule = { items: ScheduleItem[]; slots: ScheduleSlot[]; start: number; end: number; overnight: boolean; nights: number };

/**
 * 칸마다 몇째 날인지 (시작 시각을 안 정해도 나눈다). buildSchedule과 같은 규칙:
 * 숙소 칸(장소를 담았든 비어 있든)이 그날 밤이고, 그 뒤 칸부터 다음 날. 코스 맨 앞의 빈 숙소 칸은 세지 않고, MAX_NIGHTS 밤까지.
 * endDay: 코스 맨 끝에 장소를 더하면 들어갈 날 (마지막 칸이 숙소면 그다음 날)
 * total: 날 수 = endDay와 정해 둔 밤 수(nights + 1일) 중 큰 쪽 (숙소를 아직 안 담은 날도 빈 날로 센다)
 */
export function courseDays(stops: CourseStop[], plannedNights = 0): { dayOf: Map<string, number>; endDay: number; total: number } {
  const dayOf = new Map<string, number>();
  let nights = 0;
  let placed = false;
  for (const stop of stops) {
    dayOf.set(stop.key, nights + 1);
    if (stop.place) {
      placed = true;
      if (nights < MAX_NIGHTS && isStayStop(stop)) nights += 1;
    } else if (stop.categoryId === "stay" && placed && nights < MAX_NIGHTS) {
      nights += 1;
    }
  }
  const endDay = nights + 1;
  return { dayOf, endDay, total: Math.min(MAX_NIGHTS + 1, Math.max(endDay, plannedNights + 1)) };
}

/** 정하지 않은 칸까지 이동 시간 어림 (어디인지 몰라 근처로 본다) */
export const PLACEHOLDER_HOP = 10;

/** 장소 없이 종류만 정해 둔 칸인지 (빈 숙소 칸은 하룻밤으로 따로 센다) */
export const isPlaceholderStop = (stop: Pick<CourseStop, "place" | "categoryId">) => stop.place === null && stop.categoryId !== "stay";

/**
 * 코스 순서대로 시간표를 만든다.
 * - 장소 칸: 도착·떠나는 시각과 다음 장소까지 이동
 * - 정하지 않은 칸(☕ 카페 등): 앞 장소를 떠나 근처로 10분 이동한 뒤, 그 업종의 보통 머무는 시간만큼 (뒤 장소 도착이 그만큼 밀린다)
 * - 숙소 칸마다 하룻밤: 입실 시각(늦게 도착하면 도착 시각)에 들어가 다음 날 퇴실 시각에 나오고, 그 뒤는 다음 날 일정.
 *   아직 비어 있는 숙소 칸도 하룻밤으로 센다 (여러 날 자동 짜기에서 근처 숙소를 못 찾았을 때 등).
 *   2박이면 숙소 칸이 두 개 (같은 숙소에 두 밤이면 같은 숙소를 한 번 더 담는다)
 */
export function buildSchedule(stops: CourseStop[], startTime: string, pref: TravelPref): Schedule {
  const filled = stops.filter((s): s is CourseStop & { place: Place } => s.place !== null);
  const start = parseTime(startTime);
  /** 마지막으로 떠난 시각 (장소·정하지 않은 칸·숙소) */
  let cursor = start;
  /** 앞 장소에서 다음 장소까지 이동(분). 사이에 정하지 않은 칸·빈 숙소 칸이 있어도 두 장소 사이 이동으로 본다 */
  let leg = 0;
  let lastWasSlot = false;
  let nights = 0;
  const items: ScheduleItem[] = [];
  const slots: ScheduleSlot[] = [];

  for (const stop of stops) {
    if (stop.place) {
      // 정하지 않은 칸 바로 뒤라 앞 장소가 없으면(코스 맨 앞이 빈 칸) 근처 이동만
      let arrive = cursor + (leg || (lastWasSlot ? PLACEHOLDER_HOP : 0));
      let leave: number;
      let waitBefore = 0;
      let overnight: ScheduleItem["overnight"] = null;
      const day = nights + 1;
      const filledStop = stop as CourseStop & { place: Place };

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

      const following = filled[filled.indexOf(filledStop) + 1];
      const next = following
        ? (() => {
            const meters = distanceMeters(filledStop.place, following.place);
            return { ...legTravel(meters, pref), meters };
          })()
        : null;
      items.push({ stop: filledStop, arrive, leave, stay: leave - arrive, day, overnight, waitBefore, next });
      cursor = leave;
      leg = next?.minutes ?? 0;
      lastWasSlot = false;
    } else if (stop.categoryId === "stay") {
      // 빈 숙소 칸: 앞 장소에서 숙소로 가서 자고, 다음 날 퇴실 시각에 나온다 (코스 맨 앞의 빈 숙소 칸은 세지 않는다)
      if (items.length === 0 || nights >= MAX_NIGHTS) continue;
      cursor = (Math.floor(cursor / DAY_MINUTES) + 1) * DAY_MINUTES + parseTime(DEFAULT_CHECK_OUT);
      nights += 1;
    } else {
      // 정하지 않은 칸 (코스 맨 앞이면 시작 시각에 바로)
      const arrive = cursor + (items.length > 0 || slots.length > 0 ? PLACEHOLDER_HOP : 0);
      const leave = arrive + stayOf(stop);
      slots.push({ key: stop.key, arrive, leave, day: nights + 1 });
      cursor = leave;
      lastWasSlot = true;
    }
  }

  const lastItem = items[items.length - 1];
  const lastSlot = slots[slots.length - 1];
  const end = Math.max(lastItem?.leave ?? start, lastSlot?.leave ?? start);
  return { items, slots, start, end, overnight: nights > 0, nights };
}
