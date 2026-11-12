import { buildShareUrl } from "./course/share";
import type { CourseSnapshot, CourseStop, Place } from "./course/types";

/**
 * 친구 투표 (화면·서버 공용).
 * 코스의 장소마다 "메인 장소 / Plan B 후보 / 다른 데 원해요" 중 하나를 고른다.
 * 선택지 번호: 0 = 메인, 1.. = Plan B 후보 순서, OTHER = 다른 데 원해요
 */

export const OTHER = -1;
export const NAME_MAX = 12;
export const MAX_VOTERS = 30;
/** 투표는 30일 뒤 사라진다 */
export const POLL_TTL_SECONDS = 30 * 24 * 60 * 60;

export type Picks = Record<number, number>;
export type PollVote = { name: string; picks: Picks; at: number };
export type PollData = { id: string; course: string; title: string; createdAt: number; votes: PollVote[] };

export type PollStop = { stop: CourseStop & { place: Place }; options: Place[] };

/** 투표 대상: 장소가 채워진 칸만, 선택지 = 메인 + Plan B 후보 */
export function pollStops(course: CourseSnapshot): PollStop[] {
  return course.stops
    .filter((s): s is CourseStop & { place: Place } => s.place !== null)
    .map((stop) => ({ stop, options: [stop.place, ...(stop.alternates ?? [])] }));
}

/** 이름: 앞뒤 공백·제어문자 제거, 최대 NAME_MAX자 */
export function cleanName(name: unknown) {
  if (typeof name !== "string") return "";
  return name.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, NAME_MAX);
}

/** 고른 번호가 그 칸의 선택지 범위 안인지 확인하고, 아닌 건 버린다 */
export function cleanPicks(picks: unknown, stops: PollStop[]): Picks {
  const out: Picks = {};
  if (!picks || typeof picks !== "object") return out;
  for (const [key, value] of Object.entries(picks as Record<string, unknown>)) {
    const i = Number(key);
    const choice = Number(value);
    const stop = stops[i];
    if (!stop || !Number.isInteger(choice)) continue;
    if (choice === OTHER || (choice >= 0 && choice < stop.options.length)) out[i] = choice;
  }
  return out;
}

export type Tally = { counts: Map<number, string[]>; winner: number; total: number };

/** 칸마다 선택지별 투표한 사람 이름. 동점이면 메인(0) → 앞 순서 우선, "다른 데"는 이겨도 장소는 그대로 */
export function tally(stops: PollStop[], votes: PollVote[]): Tally[] {
  return stops.map((_, i) => {
    const counts = new Map<number, string[]>();
    for (const v of votes) {
      const choice = v.picks[i];
      if (choice === undefined) continue;
      counts.set(choice, [...(counts.get(choice) ?? []), v.name]);
    }
    let winner = 0;
    let best = -1;
    for (const [choice, names] of [...counts.entries()].sort((a, b) => (a[0] === OTHER ? 1 : b[0] === OTHER ? -1 : a[0] - b[0]))) {
      if (choice !== OTHER && names.length > best) {
        best = names.length;
        winner = choice;
      }
    }
    return { counts, winner, total: [...counts.values()].reduce((s, n) => s + n.length, 0) };
  });
}

/** 투표 결과대로 메인 장소를 바꾼 코스 (이긴 후보가 메인, 원래 메인은 Plan B로) */
export function applyResult(course: CourseSnapshot, stops: PollStop[], tallies: Tally[]): CourseSnapshot {
  const winners = new Map(stops.map((s, i) => [s.stop.key, tallies[i]?.winner ?? 0]));
  return {
    ...course,
    stops: course.stops.map((stop) => {
      const w = winners.get(stop.key) ?? 0;
      if (!stop.place || w <= 0 || !stop.alternates?.[w - 1]) return stop;
      const chosen = stop.alternates[w - 1];
      const rest = stop.alternates.filter((_, j) => j !== w - 1);
      return { ...stop, place: chosen, alternates: [stop.place, ...rest] };
    }),
  };
}

export function resultCourseUrl(origin: string, course: CourseSnapshot, stops: PollStop[], tallies: Tally[]) {
  return buildShareUrl(origin, applyResult(course, stops, tallies));
}
