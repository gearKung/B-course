import type { Place } from "./types";

/**
 * 네이버 지도에서 장소 열기 (영업 여부·라스트오더·웨이팅·리뷰 확인용).
 * 이름만 검색하면 같은 이름의 다른 지점이 섞이므로 주소의 시·군·구를 앞에 붙인다.
 * 예: "성동구 카페 어니언 성수" → 장소 상세가 바로 열림 (2026-11-06 확인)
 */
export function naverPlaceSearchUrl(place: Pick<Place, "name"> & { address?: string }) {
  const district = place.address?.trim().split(/\s+/)[1];
  const useDistrict = district && /(시|군|구)$/.test(district) && !place.name.includes(district);
  const query = useDistrict ? `${district} ${place.name}` : place.name;
  return `https://map.naver.com/p/search/${encodeURIComponent(query)}`;
}

export type RouteMode = "walk" | "transit" | "car";

/**
 * 네이버 지도 앱 길찾기 (URL Scheme).
 * 경유지(v1~v5)는 도보/자동차/자전거 길찾기에서만 지원되어, 대중교통은 출발지→도착지만 연다.
 */
export function naverAppRouteUrl(places: Place[], appname: string, mode: RouteMode = "walk") {
  if (places.length < 2) return null;
  const start = places[0];
  const goal = places[places.length - 1];
  const waypoints = mode === "transit" ? [] : places.slice(1, -1).slice(0, MAX_WAYPOINTS);

  const params = new URLSearchParams({
    slat: String(start.lat),
    slng: String(start.lng),
    sname: start.name,
    dlat: String(goal.lat),
    dlng: String(goal.lng),
    dname: goal.name,
  });
  waypoints.forEach((p, i) => {
    params.set(`v${i + 1}lat`, String(p.lat));
    params.set(`v${i + 1}lng`, String(p.lng));
    params.set(`v${i + 1}name`, p.name);
  });
  params.set("appname", appname);

  return `nmap://route/${mode === "transit" ? "public" : mode}?${params.toString()}`;
}

/** WGS84 → EPSG:3857 (네이버 지도 웹 URL이 사용하는 좌표계) */
function toWebMercator({ lat, lng }: Pick<Place, "lat" | "lng">) {
  const x = (lng * 20037508.34) / 180;
  const y = (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / (Math.PI / 180)) * (20037508.34 / 180);
  return `${x.toFixed(4)},${y.toFixed(4)}`;
}

/** 네이버 길찾기 경유지 최대 개수 (앱 v1~v5, 웹 동일) */
export const MAX_WAYPOINTS = 5;

/**
 * 네이버 지도 웹 길찾기 (데스크톱 fallback).
 * 경로: /p/directions/{출발}/{도착}/{경유지1:경유지2:...|-}/{수단}. 대중교통은 경유지를 지원하지 않는다.
 * 각 지점은 "x,y,이름,," (EPSG:3857). 2026-11-06 실제 네이버 지도에서 도보·자동차 모두
 * 출발 → 경유 2곳 → 도착 순서대로 입력되고 경로가 그려지는 것을 확인함.
 */
export function naverWebRouteUrl(places: Place[], mode: RouteMode = "walk") {
  if (places.length < 2) return null;
  const point = (p: Place) => `${toWebMercator(p)},${encodeURIComponent(p.name)},,`;
  const waypoints = mode === "transit" ? [] : places.slice(1, -1).slice(0, MAX_WAYPOINTS);
  const via = waypoints.length > 0 ? waypoints.map(point).join(":") : "-";
  return `https://map.naver.com/p/directions/${point(places[0])}/${point(places[places.length - 1])}/${via}/${mode}`;
}
