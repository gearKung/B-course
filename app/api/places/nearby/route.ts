import type { NextRequest } from "next/server";
import { cachedJson, cleanParam, guardRequest, parseKoreanLatLng } from "@/lib/api-guard";
import { getCategory } from "@/lib/course/categories";
import { searchNearby } from "@/lib/naver-local";

const RADIUS_OPTIONS = [1000, 3000, 5000, 10000];

/**
 * GET /api/places/nearby?lat=..&lng=..&area=서울 성동구 성수동2가&category=cafe&radius=3000
 * 기준점 반경 내 인기 장소. area(기준 장소 주소 또는 지역명)로 검색 범위를 좁힌다.
 */
export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "nearby");
  if (blocked) return blocked;

  const { searchParams } = req.nextUrl;
  const center = parseKoreanLatLng(searchParams.get("lat"), searchParams.get("lng"));
  // 두 장소 사이 추천은 "앞 주소|뒤 주소"라 길다
  const area = cleanParam(searchParams.get("area"), 200);
  const category = getCategory(searchParams.get("category"));
  const radius = Number(searchParams.get("radius"));

  if (!center || !area || !category) {
    return Response.json({ error: "기준 좌표, 지역, 카테고리가 필요합니다" }, { status: 400 });
  }
  const safeRadius = RADIUS_OPTIONS.includes(radius) ? radius : 3000;

  try {
    const places = await searchNearby(category, { center, area, radius: safeRadius });
    return cachedJson({ places }, 60 * 60);
  } catch (err) {
    const message = err instanceof Error ? err.message : "추천 장소를 불러오지 못했습니다";
    return Response.json({ error: message }, { status: 500 });
  }
}
