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

/** 직선 거리에 우회 계수 1.3을 곱하고, 걷는 속도 4km/h ≈ 67m/분으로 환산 */
export function walkMinutes(m: number) {
  return Math.max(1, Math.round((m * 1.3) / 67));
}
