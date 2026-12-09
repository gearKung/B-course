import { isCategoryId } from "./categories";
import { isValidCourseDate } from "./date";
import { clampNights, newStopKey } from "./reducer";
import { clampStay, isValidTime, MAX_DAYS, stopDayList } from "./schedule";
import { MAX_ALTERNATES, type CourseSnapshot, type CourseStop, type Place } from "./types";

/**
 * 코스 ⇄ URL 파라미터(`?c=`) 인코딩.
 * DB 없이 링크만으로 코스를 복원할 수 있도록 장소 정보를 압축된 튜플 배열로 담아 base64url로 인코딩한다.
 *
 * v1 포맷: { v: 1, t: 제목, a: 앵커 index, s: StopTuple[] }
 *   채워진 stop: [id, name, lat, lng, categoryId, memo, category, address, PlanB[]?]
 *   빈 슬롯:     [null, categoryId, memo]
 *   PlanB 후보:  [id, name, lat, lng, category, address]  (후보가 없으면 9번째 칸 생략 → 예전 링크와 호환)
 * 시간표(선택, 정했을 때만 포함 → 예전 링크와 호환):
 *   h: 시작 시각 "HH:MM", m: "car"(자차일 때만), d: stop별 머무는 시간(분, 0=기본값)
 *   k: stop별 숙소 입실-퇴실 "15:00-11:00" (바꾼 경우만, 0=기본값)
 *   w: 코스 날짜 "YYYY-MM-DD" (골랐을 때만)
 *   n: 묵는 밤 수 (1박 이상일 때만)
 *   y: stop별 몇째 날 (여러 날 코스에서 숙소 칸으로 나눈 것과 다를 때만 → 예전 링크는 숙소 다음 칸부터 다음 날)
 */
type AltTuple = [string, string, number, number, string, string];
type FilledTuple = [string, string, number, number, string, string, string, string] | [string, string, number, number, string, string, string, string, AltTuple[]];
type EmptyTuple = [null, string, string];
type Payload = { v: 1; t: string; a: number; s: (FilledTuple | EmptyTuple)[]; h?: string; m?: "car"; d?: number[]; k?: (string | 0)[]; w?: string; n?: number; y?: number[] };

export const SHARE_PARAM = "c";

type SharedCourse = CourseSnapshot;

export function toBase64Url(text: string) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(encoded: string) {
  const binary = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * 링크로 들어온 글자 수 상한. 공유 링크는 누구나 직접 만들 수 있어서, 긴 가짜 안내문 같은 내용을
 * 우리 사이트 주소로 퍼뜨리지 못하게 화면 입력칸보다 조금 넉넉한 길이에서 자른다
 */
const TEXT_MAX = { id: 40, title: 60, name: 80, memo: 100, category: 60, address: 120 } as const;
const clip = (value: unknown, kind: keyof typeof TEXT_MAX) => String(value ?? "").slice(0, TEXT_MAX[kind]);

export function encodeCourse(course: SharedCourse): string {
  const payload: Payload = {
    v: 1,
    t: course.title,
    a: course.stops.findIndex((s) => s.key === course.anchorKey),
    s: course.stops.map((s): FilledTuple | EmptyTuple => {
      if (!s.place) return [null, s.categoryId ?? "", s.memo];
      const { id, name, lat, lng, category, address } = s.place;
      const alts = (s.alternates ?? []).map((p): AltTuple => [p.id, p.name, round6(p.lat), round6(p.lng), p.category, p.address]);
      return alts.length
        ? [id, name, round6(lat), round6(lng), s.categoryId ?? "", s.memo, category, address, alts]
        : [id, name, round6(lat), round6(lng), s.categoryId ?? "", s.memo, category, address];
    }),
  };
  if (course.startTime) payload.h = course.startTime;
  if (course.date) payload.w = course.date;
  if (course.nights) payload.n = course.nights;
  if (course.travelPref === "car") payload.m = "car";
  const stays = course.stops.map((s) => s.stayMinutes ?? 0);
  if (stays.some(Boolean)) payload.d = stays;
  const stayTimes = course.stops.map((s) => (s.checkIn || s.checkOut ? `${s.checkIn ?? ""}-${s.checkOut ?? ""}` : 0));
  if (stayTimes.some(Boolean)) payload.k = stayTimes;
  // 몇째 날: 숙소 칸으로 나눈 것(예전 규칙)과 같으면 안 담는다 (당일 코스·예전 링크와 같은 모양)
  if (course.stops.some((s) => s.day !== undefined)) {
    const days = stopDayList(course.stops);
    const legacy = stopDayList(course.stops.map((s) => ({ ...s, day: undefined })));
    if (days.some((d, i) => d !== legacy[i])) payload.y = days;
  }
  return toBase64Url(JSON.stringify(payload));
}

/** 잘못된 링크면 null */
export function decodeCourse(encoded: string): SharedCourse | null {
  try {
    const payload = JSON.parse(fromBase64Url(encoded)) as Payload;
    if (payload?.v !== 1 || !Array.isArray(payload.s)) return null;

    const stops: CourseStop[] = payload.s.slice(0, 20).map((tuple) => {
      if (tuple[0] === null) {
        const [, categoryId, memo] = tuple;
        return { key: newStopKey(), place: null, categoryId: isCategoryId(categoryId) ? categoryId : null, memo: clip(memo, "memo") };
      }
      const [id, name, lat, lng, categoryId, memo, category, address, alts] = tuple;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error("invalid coords");
      // 후보는 하나가 깨져도 코스 전체를 버리지 않고 그 후보만 건너뛴다
      const alternates: Place[] = (Array.isArray(alts) ? alts : [])
        .slice(0, MAX_ALTERNATES)
        .filter((a): a is AltTuple => Array.isArray(a) && Number.isFinite(a[2]) && Number.isFinite(a[3]))
        .map(([aid, aname, alat, alng, acategory, aaddress]) => ({
          id: clip(aid, "id"),
          name: clip(aname, "name"),
          lat: alat,
          lng: alng,
          category: clip(acategory, "category"),
          address: clip(aaddress, "address"),
        }));
      return {
        key: newStopKey(),
        place: { id: clip(id, "id"), name: clip(name, "name"), lat, lng, category: clip(category, "category"), address: clip(address, "address") },
        categoryId: isCategoryId(categoryId) ? categoryId : null,
        memo: clip(memo, "memo"),
        ...(alternates.length ? { alternates } : {}),
      };
    });

    // 머무는 시간: stop 순서와 같은 배열. 0·잘못된 값은 기본값 사용
    if (Array.isArray(payload.d)) {
      stops.forEach((stop, i) => {
        const minutes = Number(payload.d![i]);
        if (Number.isFinite(minutes) && minutes > 0) stop.stayMinutes = clampStay(minutes);
      });
    }

    // 숙소 입실·퇴실 시각 "15:00-11:00"
    if (Array.isArray(payload.k)) {
      stops.forEach((stop, i) => {
        const value = payload.k![i];
        if (typeof value !== "string") return;
        const [checkIn, checkOut] = value.split("-");
        if (isValidTime(checkIn)) stop.checkIn = checkIn;
        if (isValidTime(checkOut)) stop.checkOut = checkOut;
      });
    }

    // 몇째 날: 하나라도 잘못됐으면 통째로 버리고 숙소 칸으로 나눈다
    if (Array.isArray(payload.y) && payload.y.length >= stops.length) {
      const days = payload.y.slice(0, stops.length);
      if (days.every((d) => Number.isInteger(d) && d >= 1 && d <= MAX_DAYS)) stops.forEach((stop, i) => (stop.day = days[i]));
    }

    return {
      title: clip(payload.t, "title"),
      stops,
      anchorKey: stops[payload.a]?.key ?? null,
      startTime: isValidTime(payload.h) ? payload.h : null,
      date: isValidCourseDate(payload.w) ? payload.w : null,
      nights: clampNights(payload.n),
      travelPref: payload.m === "car" ? "car" : "transit",
    };
  } catch {
    return null;
  }
}

export function buildShareUrl(origin: string, course: SharedCourse) {
  const url = new URL("/", origin);
  url.searchParams.set(SHARE_PARAM, encodeCourse(course));
  return url.toString();
}
