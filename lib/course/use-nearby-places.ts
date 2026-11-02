"use client";

import { useEffect, useState } from "react";
import type { CategoryId } from "./categories";
import type { Place, RadiusMeters, SearchOrigin } from "./types";

type NearbyResult = {
  requestKey: string;
  places: Place[];
  error: string | null;
};

/** 기준점 반경 내 카테고리 인기 장소 */
export function useNearbyPlaces(origin: SearchOrigin | null, categoryId: CategoryId | null, radius: RadiusMeters) {
  const [result, setResult] = useState<NearbyResult | null>(null);

  const requestKey = origin && categoryId ? `${origin.lat},${origin.lng}|${origin.area}|${categoryId}|${radius}` : "";

  useEffect(() => {
    if (!origin || !categoryId) return;

    const controller = new AbortController();
    const params = new URLSearchParams({
      lat: String(origin.lat),
      lng: String(origin.lng),
      area: origin.area,
      category: categoryId,
      radius: String(radius),
    });

    fetch(`/api/places/nearby?${params}`, { signal: controller.signal })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "추천 장소를 불러오지 못했습니다");
        setResult({ requestKey, places: data.places, error: null });
      })
      .catch((err: Error) => {
        if (controller.signal.aborted) return;
        setResult({ requestKey, places: [], error: err.message });
      });

    return () => controller.abort();
    // requestKey가 origin/categoryId/radius를 대표한다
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
