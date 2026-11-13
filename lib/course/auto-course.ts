import { buildSampleCourse } from "@/lib/sample-course";
import { inferCategoryId, type CategoryId } from "./categories";
import type { CourseSnapshot, LatLng, Place } from "./types";

/**
 * 홈의 "코스 자동으로 짜기": 고른 지역의 인기 장소(맛집·카페·관광·실내)와 "요즘 뜨는" 곳을 받아
 * 지역 페이지의 코스 예시와 같은 규칙(lib/sample-course.ts)으로 점심 → 카페 → 산책 → 저녁을 묶는다.
 * 매번 섞어서(random) 누를 때마다 다른 코스가 나온다. 요즘 뜨는 곳은 같은 업종 목록 앞에 넣어 자주 걸리게 한다.
 * 인기 장소 목록과 같은 주소로 부르므로, 이미 본 탭은 브라우저·CDN 캐시에서 바로 온다.
 */
const CATEGORIES: CategoryId[] = ["food", "cafe", "tour", "culture"];
/** 요즘 뜨는 식당을 맛집 목록 몇 번째에 넣을지 */
const TREND_FOOD_POSITION = 3;

export type AutoRegion = LatLng & { name: string; provinceId: string; isHotspot: boolean };

async function popular(region: AutoRegion, category: CategoryId | "trend"): Promise<Place[]> {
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

/** 코스를 못 만들면(장소가 너무 적음) null. avoidFirst: 방금 코스의 첫 장소 (다시 짜기에서 같은 시작을 피함) */
export async function buildAutoCourse(region: AutoRegion, avoidFirst?: string): Promise<CourseSnapshot | null> {
  // 처음 보는 지역이면 요청마다 네이버를 여러 번 부르므로 5개를 한꺼번에 보내지 않고 2개씩 나눠 부른다 (초당 한도 보호)
  const lists: Place[][] = [];
  for (let i = 0; i < CATEGORIES.length; i += 2) lists.push(...(await Promise.all(CATEGORIES.slice(i, i + 2).map((c) => popular(region, c)))));
  const trending = await popular(region, "trend");
  const byCategory = Object.fromEntries(CATEGORIES.map((c, i) => [c, lists[i]])) as Record<CategoryId, Place[]>;
  // 요즘 뜨는 카페는 카페 목록 맨 앞에, 식당은 중간(4번째)에 섞는다.
  // 식당까지 맨 앞에 두면 점심이 늘 유행 식당(오마카세 등)으로 시작해 오히려 단조로워진다
  for (const place of trending) {
    const id = inferCategoryId(place.category);
    if ((id !== "food" && id !== "cafe") || byCategory[id].some((p) => p.id === place.id)) continue;
    const list = byCategory[id];
    byCategory[id] = id === "cafe" ? [place, ...list] : [...list.slice(0, TREND_FOOD_POSITION), place, ...list.slice(TREND_FOOD_POSITION)];
  }
  const name = region.name.replace(/·/g, " ");
  return buildSampleCourse(name, byCategory, { random: Math.random, avoidFirst: avoidFirst ? new Set([avoidFirst]) : undefined })?.snapshot ?? null;
}
