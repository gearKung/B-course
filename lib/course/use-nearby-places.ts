"use client";

import { useEffect, useState } from "react";
import type { CategoryId } from "./categories";
import type { LatLng, Place, RadiusMeters, SearchOrigin } from "./types";

type PlacesResult = {
  requestKey: string;
  places: Place[];
  error: string | null;
};

/** GET {endpoint}?{params} → { places }. params가 null이면 요청하지 않는다 */
function usePlacesQuery(endpoint: string, params: Record<string, string> | null, fallbackError: string) {
  const [result, setResult] = useState<PlacesResult | null>(null);
  const requestKey = params ? `${endpoint}?${new URLSearchParams(params)}` : "";

  useEffect(() => {
    if (!requestKey) return;

    const controller = new AbortController();
    fetch(requestKey, { signal: controller.signal })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? fallbackError);
        setResult({ requestKey, places: data.places, error: null });
      })
      .catch((err: Error) => {
        if (controller.signal.aborted) return;
        setResult({ requestKey, places: [], error: err.message });
      });

    return () => controller.abort();
    // requestKey가 endpoint/params를 대표한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  // 현재 요청의 응답이 아직 도착하지 않았으면 로딩 중 (이전 결과는 보여주지 않는다)
  const current = requestKey && result?.requestKey === requestKey ? result : null;
  return {
    places: current?.places ?? [],
    error: current?.error ?? null,
    loading: Boolean(requestKey) && !current,
  };
}

/** 기준점 반경 내 카테고리 장소 (장소 고르기 추천) */
export function useNearbyPlaces(origin: SearchOrigin | null, categoryId: CategoryId | null, radius: RadiusMeters) {
  const params =
    origin && categoryId
      ? { lat: String(origin.lat), lng: String(origin.lng), area: origin.area, category: categoryId, radius: String(radius) }
      : null;
  return usePlacesQuery("/api/places/nearby", params, "추천 장소를 불러오지 못했습니다");
}

/** 선택한 지역의 카테고리별 인기 장소 ("trend"면 요즘 뜨는 곳). 세부 권역이면 5km, 시·도 전체면 30km 안에서 */
export function usePopularPlaces(
  region: (LatLng & { name: string; provinceId: string; isHotspot: boolean }) | null,
  categoryId: CategoryId | "trend",
) {
  const params = region
    ? {
        lat: String(region.lat),
        lng: String(region.lng),
        area: region.name,
        province: region.provinceId,
        category: categoryId,
        radius: String(region.isHotspot ? 5000 : 30000),
      }
    : null;
  return usePlacesQuery("/api/places/popular", params, "인기 장소를 불러오지 못했습니다");
}
