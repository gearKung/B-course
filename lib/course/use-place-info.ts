"use client";

import { useEffect, useState } from "react";
import type { Place, PlacePhoto, PlaceReview } from "./types";

/** 같은 장소의 사진/리뷰를 목록·상세에서 여러 번 요청하지 않도록 페이지 단위로 캐시 */
const cache = new Map<string, Promise<unknown>>();

function cachedJson<T>(url: string, pick: (data: Record<string, unknown>) => T): Promise<T> {
  let promise = cache.get(url) as Promise<T> | undefined;
  if (!promise) {
    promise = fetch(url).then(async (res) => {
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "정보를 불러오지 못했습니다");
      return pick(data);
    });
    // 실패한 요청은 다음에 다시 시도할 수 있게 캐시에서 뺀다
    promise.catch(() => cache.delete(url));
    cache.set(url, promise);
  }
  return promise;
}

function placeParams(place: Pick<Place, "name" | "address">) {
  return new URLSearchParams({ name: place.name, address: place.address }).toString();
}

function usePlaceResource<T>(url: string | null, pick: (data: Record<string, unknown>) => T) {
  const [result, setResult] = useState<{ url: string; value: T | null; error: boolean } | null>(null);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    cachedJson(url, pick).then(
      (value) => !cancelled && setResult({ url, value, error: false }),
      () => !cancelled && setResult({ url, value: null, error: true }),
    );
    return () => {
      cancelled = true;
    };
    // pick은 호출부에서 고정된 함수다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  const current = url && result?.url === url ? result : null;
  return { value: current?.value ?? null, loading: Boolean(url) && !current, error: current?.error ?? false };
}

const PHOTO_VERSION = 3;
const pickPhotos = (data: Record<string, unknown>) => (data.photos as PlacePhoto[]) ?? [];
const pickReviews = (data: Record<string, unknown>) => (data.reviews as PlaceReview[]) ?? [];

/** 장소 사진 (네이버 이미지 검색). place가 null이면 요청하지 않는다 */
export function usePlacePhotos(place: Pick<Place, "name" | "address" | "trendKeyword"> | null) {
  // keyword: 요즘 뜨는 메뉴가 있으면 그 메뉴 사진을 앞에 / v: 사진 고르는 방식을 바꾸면 올린다 (주소가 바뀌어 하루짜리 CDN 캐시 대신 새 결과)
  const keyword = place?.trendKeyword ? `&keyword=${encodeURIComponent(place.trendKeyword)}` : "";
  return usePlaceResource(place ? `/api/places/photos?${placeParams(place)}${keyword}&v=${PHOTO_VERSION}` : null, pickPhotos);
}

/** 장소 블로그 리뷰 (네이버 블로그 검색) */
export function usePlaceReviews(place: Pick<Place, "name" | "address"> | null) {
  return usePlaceResource(place ? `/api/places/reviews?${placeParams(place)}` : null, pickReviews);
}

/** 오늘 그 지역 비·눈 소식 (기상청). 날씨 키가 없거나 실패하면 null */
export type RainForecast = { rainy: boolean; pop: number; kind: string | null; fromHour: number | null };
const pickForecast = (data: Record<string, unknown>) => (data.forecast as RainForecast | null) ?? null;

export function useRainForecast(point: { lat: number; lng: number } | null) {
  // 지역 중심 좌표만 보낸다 (소수 넷째 자리 ≈ 10m, 같은 지역이면 같은 주소 → CDN 캐시)
  const url = point ? `/api/weather?lat=${point.lat.toFixed(4)}&lng=${point.lng.toFixed(4)}` : null;
  return usePlaceResource(url, pickForecast).value;
}
