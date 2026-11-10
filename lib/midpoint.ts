import { distanceMeters, estimateTravel } from "./course/geo";
import { PROVINCES, type Hotspot, type Province } from "./course/regions";
import type { LatLng } from "./course/types";

/**
 * 약속 장소 중간 지점 찾기.
 * 지도상 정가운데는 사람이 모이기 어려운 곳(산, 주택가)일 수 있어서, 이미 정리해 둔 약속 동네(핫스팟) 중에서
 * "가장 오래 걸리는 사람의 이동 시간"이 가장 짧은 곳을 고른다. 비슷하면 사람 간 차이가 적은 곳을 위로.
 * 이동 시간은 직선 거리로 어림한 대중교통 기준 예상치 (lib/course/geo.ts).
 */

export type MidpointPerson = { label: string; point: LatLng & { name: string } };

export type MidpointCandidate = {
  province: Province;
  hotspot: Hotspot;
  /** 사람마다 걸리는 예상 시간(분), 입력 순서대로 */
  minutes: number[];
  /** 가장 오래 걸리는 사람 / 가장 짧은 사람과의 차이 */
  worst: number;
  gap: number;
};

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
  if (people.length < 2) return [];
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
