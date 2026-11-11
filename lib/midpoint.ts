import { distanceMeters, estimateTravel } from "./course/geo";
import { PROVINCES, type Hotspot, type Province } from "./course/regions";
import { fromBase64Url, toBase64Url } from "./course/share";
import type { LatLng } from "./course/types";

/**
 * 약속 장소 중간 지점 찾기.
 * 지도상 정가운데는 사람이 모이기 어려운 곳(산, 주택가)일 수 있어서, 이미 정리해 둔 약속 동네(핫스팟) 중에서
 * "가장 오래 걸리는 사람의 이동 시간"이 가장 짧은 곳을 고른다. 비슷하면 사람 간 차이가 적은 곳을 위로.
 * 이동 시간은 직선 거리로 어림한 대중교통 기준 예상치 (lib/course/geo.ts).
 */

export type MidpointPoint = LatLng & { name: string };
export type MidpointPerson = { label: string; point: MidpointPoint };

export type MidpointCandidate = {
  province: Province;
  hotspot: Hotspot;
  /** 사람마다 걸리는 예상 시간(분), 입력 순서대로 */
  minutes: number[];
  /** 가장 오래 걸리는 사람 / 가장 짧은 사람과의 차이 */
  worst: number;
  gap: number;
};

export const MIN_PEOPLE = 2;
export const MAX_PEOPLE = 5;
export const midpointLabel = (i: number) => (i === 0 ? "나" : `친구 ${i}`);

/** 대중교통 기준 예상 시간. 가까우면(1km 이하) 걸어서 */
export function transitMinutes(from: LatLng, to: LatLng) {
  const estimates = estimateTravel(distanceMeters(from, to));
  const transit = estimates.find((e) => e.mode === "transit");
  return (transit ?? estimates[0]).minutes;
}

/** 모두의 위치 평균 (지도 표시용) */
export function centroid(points: LatLng[]): LatLng {
  return {
    lat: points.reduce((s, p) => s + p.lat, 0) / points.length,
    lng: points.reduce((s, p) => s + p.lng, 0) / points.length,
  };
}

/** 사람 간 차이에 주는 가중치: 최장 시간이 같으면 고르게 걸리는 곳이 낫다 */
const GAP_WEIGHT = 0.3;

export function findMeetingSpots(people: MidpointPerson[], count = 3): MidpointCandidate[] {
  if (people.length < MIN_PEOPLE) return [];
  const candidates = PROVINCES.flatMap((province) =>
    province.hotspots.map((hotspot) => {
      const minutes = people.map((p) => transitMinutes(p.point, hotspot));
      const worst = Math.max(...minutes);
      const gap = worst - Math.min(...minutes);
      return { province, hotspot, minutes, worst, gap };
    }),
  );
  return candidates.sort((a, b) => a.worst + a.gap * GAP_WEIGHT - (b.worst + b.gap * GAP_WEIGHT)).slice(0, count);
}

export function toMidpointPeople(points: MidpointPoint[]): MidpointPerson[] {
  return points.map((point, i) => ({ label: midpointLabel(i), point }));
}

/**
 * 결과 공유 링크: /midpoint?p=… 에 출발지들([이름, 위도, 경도] 배열)을 base64url로 담는다.
 * 받은 사람 화면에서 같은 출발지로 다시 계산하므로 추천 결과는 링크에 넣지 않는다.
 */
export const MIDPOINT_PARAM = "p";
const NAME_MAX = 60;
const round5 = (n: number) => Math.round(n * 1e5) / 1e5;
const inKorea = (lat: unknown, lng: unknown): lat is number =>
  typeof lat === "number" && typeof lng === "number" && lat >= 32.5 && lat <= 39 && lng >= 124 && lng <= 132;

export function encodeMidpoint(points: MidpointPoint[]) {
  return toBase64Url(JSON.stringify(points.map((p) => [p.name.slice(0, NAME_MAX), round5(p.lat), round5(p.lng)])));
}

/** 잘못된 링크거나 출발지가 2곳 미만이면 null */
export function decodeMidpoint(encoded: string): MidpointPoint[] | null {
  try {
    const tuples: unknown = JSON.parse(fromBase64Url(encoded));
    if (!Array.isArray(tuples)) return null;
    const points = tuples
      .slice(0, MAX_PEOPLE)
      .filter((t): t is [string, number, number] => Array.isArray(t) && typeof t[0] === "string" && inKorea(t[1], t[2]))
      .map(([name, lat, lng]) => ({ name: name.slice(0, NAME_MAX), lat, lng }));
    return points.length >= MIN_PEOPLE ? points : null;
  } catch {
    return null;
  }
}

export function buildMidpointUrl(origin: string, points: MidpointPoint[]) {
  const url = new URL("/midpoint", origin);
  url.searchParams.set(MIDPOINT_PARAM, encodeMidpoint(points));
  return url.toString();
}
