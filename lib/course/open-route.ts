import { distanceMeters } from "./geo";
import { MAX_WAYPOINTS, naverAppRouteUrl, naverWebRouteUrl, type RouteMode } from "./naver-links";
import type { Place } from "./types";

/** 모든 구간이 이 거리 이하면 도보, 아니면 자차로 길찾기를 연다 (이동 수단은 네이버 지도에서 바꿀 수 있음) */
const WALKABLE_LEG_METERS = 1200;

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/** 대중교통은 경유지를 지원하지 않아 중간 장소가 빠지므로, 경유지가 유지되는 도보/자차로만 연다 */
export function routeModeFor(places: Place[]): RouteMode {
  const longestLeg = places.slice(1).reduce((max, p, i) => Math.max(max, distanceMeters(places[i], p)), 0);
  return longestLeg <= WALKABLE_LEG_METERS ? "walk" : "car";
}

/** 네이버 지도 경로에서 빠지는 장소 수 (경유지는 MAX_WAYPOINTS곳까지) */
export function droppedWaypoints(places: Place[]) {
  return Math.max(0, places.length - 2 - MAX_WAYPOINTS);
}

/**
 * 코스 전체를 경유하는 네이버 지도 길찾기를 연다.
 * PC는 웹 지도 새 탭, 모바일은 앱 → 앱이 없으면 1.5초 뒤 웹 길찾기로 대체.
 */
export function openNaverRoute(places: Place[]) {
  const mode = routeModeFor(places);
  const webUrl = naverWebRouteUrl(places, mode);
  if (!webUrl) return;
  if (!isMobile()) {
    window.open(webUrl, "_blank", "noopener,noreferrer");
    return;
  }
  const appUrl = naverAppRouteUrl(places, window.location.origin, mode);
  if (!appUrl) return;
  const fallback = setTimeout(() => {
    if (document.visibilityState === "visible") window.location.href = webUrl;
  }, 1500);
  document.addEventListener("visibilitychange", () => clearTimeout(fallback), { once: true });
  window.location.href = appUrl;
}
