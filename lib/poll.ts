import { buildShareUrl } from "./course/share";
import { MAX_ALTERNATES, type CourseSnapshot, type CourseStop, type Place } from "./course/types";

/**
 * 친구 투표 (화면·서버 공용).
 * 코스의 장소마다 "메인 장소 / Plan B 후보 / 다른 데 원해요" 중 하나를 고른다.
 * 선택지 번호: 0 = 메인, 1.. = Plan B 후보 순서, OTHER = 다른 데 원해요
 * "다른 데 원해요"를 고른 사람은 가고 싶은 곳(장소 검색)과 한마디를 덧붙일 수 있다 (안 해도 된다)
 */

export const OTHER = -1;
export const NAME_MAX = 12;
/** 추천 한마디 최대 글자 수 */
export const NOTE_MAX = 40;
export const MAX_VOTERS = 30;
/** 투표는 30일 뒤 사라진다 */
export const POLL_TTL_SECONDS = 30 * 24 * 60 * 60;

export type Picks = Record<number, number>;
/** 추천한 장소: 사진·지도·코스에 담는 데 필요한 것만 */
export type SuggestedPlace = Pick<Place, "id" | "name" | "category" | "address" | "lat" | "lng">;
/** "다른 데 가요"를 고른 칸에 덧붙인 추천 (장소·한마디 중 하나만 있어도 된다) */
export type PollSuggestion = { place?: SuggestedPlace; note?: string };
/** suggest: 칸 번호 → 추천 (예전 표에는 없다) */
export type PollVote = { name: string; picks: Picks; at: number; suggest?: Record<number, PollSuggestion> };
export type PollData = { id: string; course: string; title: string; createdAt: number; votes: PollVote[] };

export type PollStop = { stop: CourseStop & { place: Place }; options: Place[] };

/** 투표 대상: 장소가 채워진 칸만, 선택지 = 메인 + Plan B 후보 */
export function pollStops(course: CourseSnapshot): PollStop[] {
  return course.stops
    .filter((s): s is CourseStop & { place: Place } => s.place !== null)
    .map((stop) => ({ stop, options: [stop.place, ...(stop.alternates ?? [])] }));
}

/** 글자: 제어문자·꺾쇠 제거, 공백은 하나로, 최대 max자 */
function cleanText(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** 이름: 앞뒤 공백·제어문자 제거, 최대 NAME_MAX자 */
export function cleanName(name: unknown) {
  return cleanText(name, NAME_MAX);
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** 추천 장소 확인: 한국 안 좌표 + 이름이 있어야 한다. 글자는 코스 링크와 같은 길이로 자른다 */
function cleanSuggestedPlace(value: unknown): SuggestedPlace | null {
  if (!value || typeof value !== "object") return null;
  const p = value as Record<string, unknown>;
  const lat = Number(p.lat);
  const lng = Number(p.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 33 || lat > 39 || lng < 124 || lng > 132) return null;
  const id = typeof p.id === "string" && /^[A-Za-z0-9.,_-]{1,40}$/.test(p.id) ? p.id : "";
  const name = cleanText(p.name, 80);
  if (!id || !name) return null;
  return { id, name, category: cleanText(p.category, 60), address: cleanText(p.address, 120), lat: round6(lat), lng: round6(lng) };
}

/**
 * 추천 확인: "다른 데 가요"를 고른 칸에만 남긴다. 이미 투표 후보인 곳은 추천이 아니라 그 후보를 고르면 되니 장소는 뺀다.
 * 장소도 한마디도 없으면 그 칸 추천은 버린다
 */
export function cleanSuggestions(value: unknown, picks: Picks, stops: PollStop[]): Record<number, PollSuggestion> {
  const out: Record<number, PollSuggestion> = {};
  if (!value || typeof value !== "object") return out;
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const i = Number(key);
    if (picks[i] !== OTHER || !stops[i] || !raw || typeof raw !== "object") continue;
    const { place: rawPlace, note: rawNote } = raw as { place?: unknown; note?: unknown };
    const place = cleanSuggestedPlace(rawPlace);
    const note = cleanText(rawNote, NOTE_MAX);
    const fresh = place && !stops[i].options.some((o) => o.id === place.id) ? place : null;
    if (!fresh && !note) continue;
    out[i] = { ...(fresh ? { place: fresh } : {}), ...(note ? { note } : {}) };
  }
  return out;
}

/** 한 칸에 모인 추천 (투표한 순서). "다른 데 가요"를 지금도 고른 사람 것만 */
export type StopSuggestion = PollSuggestion & { name: string };
export function suggestionsFor(votes: PollVote[], i: number): StopSuggestion[] {
  return votes.flatMap((v) => {
    const s = v.picks[i] === OTHER ? v.suggest?.[i] : undefined;
    return s && (s.place || s.note) ? [{ name: v.name, ...s }] : [];
  });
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

/** 칸마다 추천받은 장소: 여러 명이 추천한 곳이 앞, 같으면 먼저 추천한 순 */
function suggestedPlaces(votes: PollVote[], i: number): Place[] {
  const byId = new Map<string, { place: Place; count: number }>();
  for (const s of suggestionsFor(votes, i)) {
    if (!s.place) continue;
    const cur = byId.get(s.place.id);
    byId.set(s.place.id, { place: cur?.place ?? s.place, count: (cur?.count ?? 0) + 1 });
  }
  return [...byId.values()].sort((a, b) => b.count - a.count).map((e) => e.place);
}

/**
 * 투표 결과대로 메인 장소를 바꾼 코스 (이긴 후보가 메인, 원래 메인은 Plan B로).
 * 친구들이 추천한 곳은 Plan B 자리(최대 MAX_ALTERNATES)가 남으면 뒤에 담는다
 */
export function applyResult(course: CourseSnapshot, stops: PollStop[], tallies: Tally[], votes: PollVote[] = []): CourseSnapshot {
  const index = new Map(stops.map((s, i) => [s.stop.key, i]));
  return {
    ...course,
    stops: course.stops.map((stop) => {
      const i = index.get(stop.key);
      if (!stop.place || i === undefined) return stop;
      const w = tallies[i]?.winner ?? 0;
      let place = stop.place;
      let alternates = stop.alternates ?? [];
      if (w > 0 && alternates[w - 1]) {
        place = alternates[w - 1];
        alternates = [stop.place, ...alternates.filter((_, j) => j !== w - 1)];
      }
      const taken = new Set([place.id, ...alternates.map((p) => p.id)]);
      const extra = suggestedPlaces(votes, i).filter((p) => !taken.has(p.id));
      alternates = [...alternates, ...extra].slice(0, MAX_ALTERNATES);
      return alternates.length ? { ...stop, place, alternates } : { ...stop, place };
    }),
  };
}

export function resultCourseUrl(origin: string, course: CourseSnapshot, stops: PollStop[], tallies: Tally[], votes: PollVote[] = []) {
  return buildShareUrl(origin, applyResult(course, stops, tallies, votes));
}
