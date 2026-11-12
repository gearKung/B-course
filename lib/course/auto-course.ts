import { buildSampleCourse } from "@/lib/sample-course";
import type { CategoryId } from "./categories";
import type { CourseSnapshot, LatLng, Place } from "./types";

/**
 * 홈의 "코스 자동으로 짜기": 고른 지역의 인기 장소(맛집·카페·관광·실내)를 받아
 * 지역 페이지의 코스 예시와 같은 규칙(lib/sample-course.ts)으로 점심 → 카페 → 산책 → 저녁을 묶는다.
 * 인기 장소 목록과 같은 주소로 부르므로, 이미 본 카테고리는 브라우저·CDN 캐시에서 바로 온다.
 */
const CATEGORIES: CategoryId[] = ["food", "cafe", "tour", "culture"];

export type AutoRegion = LatLng & { name: string; provinceId: string; isHotspot: boolean };

async function popular(region: AutoRegion, category: CategoryId): Promise<Place[]> {
  // usePopularPlaces와 같은 순서·값으로 만들어 같은 캐시를 쓴다
  const params = new URLSearchParams({
    lat: String(region.lat),
    lng: String(region.lng),
    area: region.name,
    province: region.provinceId,
    category,
    radius: String(region.isHotspot ? 5000 : 30000),
  });
  const res = await fetch(`/api/places/popular?${params}`);
  if (!res.ok) return [];
  const data = (await res.json()) as { places?: Place[] };
  return data.places ?? [];
}

/** 코스를 못 만들면(장소가 너무 적음) null */
export async function buildAutoCourse(region: AutoRegion): Promise<CourseSnapshot | null> {
  const lists = await Promise.all(CATEGORIES.map((c) => popular(region, c)));
  const byCategory = Object.fromEntries(CATEGORIES.map((c, i) => [c, lists[i]]));
  return buildSampleCourse(region.name.replace(/·/g, " "), byCategory)?.snapshot ?? null;
}
