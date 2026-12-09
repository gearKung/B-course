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
  /** 그날 밤 묵는 숙소면 입실·퇴실 시각 */
  overnight: { checkIn: string; checkOut: string } | null;
  /** 그날 밤 숙소인데 입실한 뒤에도 그날 일정이 더 있음 (짐 맡기고 저녁 먹으러 나감): 떠나는 시각이 있고, 밤에 다시 돌아온다 */
  midDay: boolean;
  /** 숙소 입실 시각까지 남는 시간(분). 일찍 도착하면 생긴다 */
  waitBefore: number;
  /** 다음 장소까지 이동 (그날 밤 숙소에서 하루를 마치면 다음 날 첫 장소까지). 그날 마지막 장소면 null */
  next: (TravelEstimate & { meters: number }) | null;
};

/** 아직 어디 갈지 안 정한 칸 ("☕ 카페"만 정해 둠): 그 업종의 보통 머무는 시간만큼 시간표에 자리를 잡는다 */
export type ScheduleSlot = { key: string; arrive: number; leave: number; day: number };

/** overnight: 하룻밤 이상 묵는지 / nights: 묵는 밤 수 / slots: 정하지 않은 칸의 시각 */
export type Schedule = { items: ScheduleItem[]; slots: ScheduleSlot[]; start: number; end: number; overnight: boolean; nights: number };

/* ---------- 여러 날: 칸마다 몇째 날인지 ---------- */

/** 코스 하나의 날 수 상한 (5박 6일) */
export const MAX_DAYS = MAX_NIGHTS + 1;

/** 숙소 칸인지 (장소를 담은 숙소 + 아직 비어 있는 숙소 칸) */
export const isNightStop = (stop: Pick<CourseStop, "categoryId" | "place">) => (stop.place ? isStayStop(stop) : stop.categoryId === "stay");

const validDay = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 1;

/**
 * 예전 규칙(날짜를 따로 안 담은 코스: 예전 링크·자동으로 짠 코스·글램핑 등): 숙소 칸이 그날 밤이고 그 뒤 칸부터 다음 날.
 * 코스 맨 앞의 빈 숙소 칸은 세지 않고, MAX_NIGHTS 밤까지
 */
function legacyDays(stops: CourseStop[]) {
  let nights = 0;
  let placed = false;
  return stops.map((stop) => {
    const day = nights + 1;
    if (stop.place) {
      placed = true;
      if (nights < MAX_NIGHTS && isStayStop(stop)) nights += 1;
    } else if (stop.categoryId === "stay" && placed && nights < MAX_NIGHTS) {
      nights += 1;
    }
    return day;
  });
}

/**
 * 칸마다 몇째 날인지 (코스 순서대로, 1~MAX_DAYS). 칸에 담아 둔 날(day)을 그대로 쓴다.
 * 아무 칸에도 날이 없으면 예전 규칙(숙소 다음 칸부터 다음 날)으로 나누고, 일부만 없으면(빈 칸 채우기로 새로 넣은 칸) 앞 칸과 같은 날.
 * 앞 칸보다 이른 날은 앞 칸의 날로 올린다 (코스 순서 = 날 순서)
 */
export function stopDayList(stops: CourseStop[]): number[] {
  if (!stops.some((s) => validDay(s.day))) return legacyDays(stops);
  let current = stops.find((s) => validDay(s.day))?.day ?? 1;
  return stops.map((s) => {
    if (validDay(s.day)) current = Math.max(current, s.day);
    return Math.min(MAX_DAYS, current);
  });
}

/** 칸마다 날을 적어 둔다 (불러온 코스·새로 넣은 칸). 이미 맞으면 그대로 */
export function withDays(stops: CourseStop[]): CourseStop[] {
  const list = stopDayList(stops);
  return stops.every((s, i) => s.day === list[i]) ? stops : stops.map((s, i) => (s.day === list[i] ? s : { ...s, day: list[i] }));
}

export type CourseDays = {
  dayOf: Map<string, number>;
  /** 날 → 그날 밤 묵는 숙소 칸 (그날 숙소 칸 중 마지막. 비어 있는 숙소 칸도). 숙소를 안 담은 날은 없다 */
  nightOf: Map<number, CourseStop>;
  /** 일정이 이어지는 마지막 날 (장소를 담은 마지막 날. 그날 밤 숙소가 있으면 그다음 날까지) */
  endDay: number;
  /** 날 수 = endDay와 정해 둔 밤 수(nights + 1일) 중 큰 쪽 (아직 장소를 안 담은 날도 빈 날로 센다) */
  total: number;
};

/**
 * 칸마다 몇째 날인지 (시작 시각을 안 정해도 나눈다). 장소는 담은 날에 그대로 있고, 숙소는 그날 안 어디에 있어도 그날 밤 숙소다
 * (입실하고 짐 맡긴 뒤 저녁 먹으러 나가도 같은 날).
 * plannedNights: 달력에서 고른 기간. 기간을 골랐으면 마지막 날에 담은 숙소는 하룻밤으로 세지 않는다
 * (2박 3일인데 3일차에 숙소를 담았다고 4일차가 생기지 않게). 기간을 안 골랐으면(당일) 숙소를 담는 만큼 하루씩 늘어난다
 */
export function courseDays(stops: CourseStop[], plannedNights = 0): CourseDays {
  const list = stopDayList(stops);
  const dayOf = new Map(stops.map((s, i) => [s.key, list[i]]));
  const lastDay = list.length > 0 ? list[list.length - 1] : 1;
  const lastPlanned = plannedNights > 0 ? Math.max(plannedNights + 1, lastDay) : MAX_DAYS;
  const nightOf = new Map<number, CourseStop>();
  stops.forEach((s, i) => {
    if (list[i] <= MAX_NIGHTS && list[i] < lastPlanned && isNightStop(s)) nightOf.set(list[i], s);
  });
  const lastNight = Math.max(0, ...nightOf.keys());
  const endDay = Math.min(MAX_DAYS, Math.max(lastDay, lastNight + 1));
  return { dayOf, nightOf, endDay, total: Math.min(MAX_DAYS, Math.max(endDay, plannedNights + 1)) };
}

/**
 * 그날 끝에 넣을 자리 (코스 전체 순서).
 * 장소: 그날 마지막 칸이 그날 밤 숙소면 숙소 바로 앞 (저녁 먹고 숙소로), 아니면 그날 마지막 칸 뒤.
 * 숙소: 그날 마지막 칸 뒤 (그날 밤 숙소가 된다). 아직 아무것도 없는 날이면 다음 날 첫 칸 앞
 */
export function dayEndIndex(stops: CourseStop[], day: number, stay = false) {
  const list = stopDayList(stops);
  const after = list.findIndex((d) => d > day);
  const end = after === -1 ? stops.length : after;
  const last = stops[end - 1];
  if (!stay && last && list[end - 1] === day && isNightStop(last)) return end - 1;
  return end;
}

/** 두 장소 사이 이동 (고른 수단과 도보 중 빠른 쪽) */
export function legBetween(from: Place, to: Place, pref: TravelPref): TravelEstimate & { meters: number } {
  const meters = distanceMeters(from, to);
  return { ...legTravel(meters, pref), meters };
}

/** 정하지 않은 칸까지 이동 시간 어림 (어디인지 몰라 근처로 본다) */
export const PLACEHOLDER_HOP = 10;

/** 장소 없이 종류만 정해 둔 칸인지 (빈 숙소 칸은 하룻밤으로 따로 센다) */
export const isPlaceholderStop = (stop: Pick<CourseStop, "place" | "categoryId">) => stop.place === null && stop.categoryId !== "stay";

/**
 * 코스 순서대로 시간표를 만든다. 칸마다 몇째 날인지는 courseDays (장소는 담은 날에 그대로).
 * - 장소 칸: 도착·떠나는 시각과 다음 장소까지 이동
 * - 정하지 않은 칸(☕ 카페 등): 앞 장소를 떠나 근처로 10분 이동한 뒤, 그 업종의 보통 머무는 시간만큼 (뒤 장소 도착이 그만큼 밀린다)
 * - 그날 밤 숙소: 입실 시각(늦게 도착하면 도착 시각)에 들어간다. 그날 마지막 칸이면 거기서 자고,
 *   입실 뒤에도 그날 일정이 있으면(짐 맡기고 저녁 먹으러) 머무는 시간만큼 있다가 나가고 밤에 돌아온다.
 * - 다음 날은 전날 밤 숙소 퇴실 시각에 그 숙소에서 출발 (숙소를 아직 안 정했으면 11:00, 전날 마지막 장소 근처에서).
 *   2박이면 날마다 숙소 칸 (같은 숙소에 두 밤이면 같은 숙소를 한 번 더 담는다)
 * plannedNights: 달력에서 고른 기간 (courseDays 참고)
 */
export function buildSchedule(stops: CourseStop[], startTime: string, pref: TravelPref, plannedNights = 0): Schedule {
  const { dayOf, nightOf, endDay } = courseDays(stops, plannedNights);
  const start = parseTime(startTime);
  /** 마지막으로 떠난 시각 (장소·정하지 않은 칸·숙소) */
  let cursor = start;
  /** 지금 있는 곳 (다음 장소까지 이동을 여기서 잰다). 정하지 않은 칸은 위치를 몰라 앞 장소에 있는 것으로 본다 */
  let from: ScheduleItem | null = null;
  let lastWasSlot = false;
  let day = 1;
  const items: ScheduleItem[] = [];
  const slots: ScheduleSlot[] = [];

  stops.forEach((stop, i) => {
    const stopDay = dayOf.get(stop.key) ?? day;
    if (stopDay > day) {
      // 다음 날 아침: 전날 밤 숙소에서 퇴실하고 출발
      const night = nightOf.get(stopDay - 1);
      const checkOut = night ? stayTimesOf(night).checkOut : DEFAULT_CHECK_OUT;
      cursor = Math.max(cursor, (stopDay - 1) * DAY_MINUTES + parseTime(checkOut));
      const hotel = night ? items.find((it) => it.stop.key === night.key) : undefined;
      if (hotel) from = hotel;
      lastWasSlot = false;
      day = stopDay;
    }

    if (stop.place) {
      const filledStop = stop as CourseStop & { place: Place };
      const leg = from ? legBetween(from.stop.place, filledStop.place, pref) : null;
      // 정하지 않은 칸 바로 뒤라 앞 장소가 없으면(코스 맨 앞이 빈 칸) 근처 이동만
      let arrive = cursor + (leg?.minutes ?? (lastWasSlot ? PLACEHOLDER_HOP : 0));
      // 바로 앞 장소에서 오는 길이면 앞 장소의 "다음 장소까지"로 (숙소에 들렀다 나간 날의 다음 날 아침 길은 숙소 줄 바로 뒤가 아니라 넣지 않는다)
      if (from && from === items[items.length - 1]) from.next = leg;
      let leave: number;
      let waitBefore = 0;
      let overnight: ScheduleItem["overnight"] = null;
      let midDay = false;

      if (nightOf.get(day) === stop) {
        const times = stayTimesOf(stop);
        // 입실 시각은 그날 기준 (둘째 날 숙소면 둘째 날 15:00)
        const checkIn = (day - 1) * DAY_MINUTES + parseTime(times.checkIn);
        if (arrive < checkIn) {
          waitBefore = checkIn - arrive;
          arrive = checkIn;
        }
        midDay = stops.slice(i + 1).some((s) => dayOf.get(s.key) === day);
        // 그날 마지막이면 다음 날 퇴실까지, 입실 뒤에도 일정이 있으면 머무는 시간만큼 (짐 맡기고 쉬기)
        leave = midDay ? arrive + stayOf(stop) : Math.max(arrive, day * DAY_MINUTES + parseTime(times.checkOut));
        overnight = times;
      } else {
        leave = arrive + stayOf(stop);
      }

      const item: ScheduleItem = { stop: filledStop, arrive, leave, stay: leave - arrive, day, overnight, midDay, waitBefore, next: null };
      items.push(item);
      cursor = leave;
      from = item;
      lastWasSlot = false;
    } else if (stop.categoryId === "stay") {
      // 빈 숙소 칸: 그날 밤 묵을 곳을 아직 안 정함 (다음 날 아침은 위에서 11:00으로)
    } else {
      // 정하지 않은 칸 (코스 맨 앞이면 시작 시각에 바로)
      const arrive = cursor + (items.length > 0 || slots.length > 0 ? PLACEHOLDER_HOP : 0);
      const leave = arrive + stayOf(stop);
      slots.push({ key: stop.key, arrive, leave, day });
      cursor = leave;
      lastWasSlot = true;
    }
  });

  const lastItem = items[items.length - 1];
  const lastSlot = slots[slots.length - 1];
  const end = Math.max(lastItem?.leave ?? start, lastSlot?.leave ?? start);
  const nights = endDay - 1;
  return { items, slots, start, end, overnight: nights > 0, nights };
}
