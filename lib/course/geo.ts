import type { LatLng } from "./types";

/** 두 좌표 간 직선 거리(m) */
export function distanceMeters(a: LatLng, b: LatLng) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export function formatDistance(m: number) {
  return m < 1000 ? `${m}m` : `${(m / 1000).toFixed(1)}km`;
}

export function formatMinutes(min: number) {
  if (min < 60) return `${min}분`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${h}시간 ${rest}분` : `${h}시간`;
}

/** 직선 거리 → 실제 이동 경로 길이 근사 (도로·골목 우회) */
const DETOUR = 1.3;

/** 직선 거리에 우회 계수를 곱하고, 걷는 속도 4km/h ≈ 67m/분으로 환산 */
export function walkMinutes(m: number) {
  return Math.max(1, Math.round((m * DETOUR) / 67));
}

export type TravelMode = "walk" | "transit" | "car";

export const TRAVEL_LABELS: Record<TravelMode, { icon: string; label: string }> = {
  walk: { icon: "🚶", label: "도보" },
  transit: { icon: "🚇", label: "대중교통" },
  car: { icon: "🚗", label: "자차" },
};

export type TravelEstimate = { mode: TravelMode; minutes: number };

/** 이 거리까지는 도보만, 그 다음 구간까지는 도보도 함께 보여준다 */
const WALK_ONLY_METERS = 1000;
const WALK_MAX_METERS = 2500;

/** 경로 길이별 평균 속도(km/h): 시내 정체 ~ 고속도로/광역 이동 */
function carKmh(km: number) {
  return km < 5 ? 20 : km < 20 ? 30 : km < 60 ? 50 : 70;
}
/** 버스 → 지하철 → 광역버스/KTX 순으로 빨라진다 */
function transitKmh(km: number) {
  return km < 5 ? 13 : km < 20 ? 22 : km < 60 ? 35 : 60;
}

/**
 * 거리 기반 이동 시간 추정 (실시간 교통·노선 미반영 근사치).
 * 가까우면 도보만, 멀어지면 대중교통/자차를 함께 보여준다.
 * 자차는 출발·주차 5분, 대중교통은 정류장까지 걷기·대기 10분을 더한다.
 */
export function estimateTravel(m: number): TravelEstimate[] {
  if (m <= WALK_ONLY_METERS) return [{ mode: "walk", minutes: walkMinutes(m) }];

  const km = (m * DETOUR) / 1000;
  const ride: TravelEstimate[] = [
    { mode: "transit", minutes: Math.round((km / transitKmh(km)) * 60) + 10 },
    { mode: "car", minutes: Math.round((km / carKmh(km)) * 60) + 5 },
  ];
  return m <= WALK_MAX_METERS ? [{ mode: "walk", minutes: walkMinutes(m) }, ...ride] : ride;
}

/** "도보 8분" / "대중교통 25분 · 자차 18분" */
export function formatTravel(m: number, withIcon = false) {
  return estimateTravel(m)
    .map(({ mode, minutes }) => `${withIcon ? TRAVEL_LABELS[mode].icon : TRAVEL_LABELS[mode].label} ${formatMinutes(minutes)}`)
    .join(" · ");
}
