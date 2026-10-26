import type { NextRequest } from "next/server";
import { getCategory } from "@/lib/course/categories";
import { searchCategory, searchKeyword } from "@/lib/kakao-local";

const RADIUS_OPTIONS = [1000, 2000, 3000];

/** GET /api/places/nearby?lat=..&lng=..&category=cafe&radius=2000 — 기준점 반경 내 인기 장소 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const category = getCategory(searchParams.get("category"));
  const radius = Number(searchParams.get("radius"));

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !category) {
    return Response.json({ error: "기준 좌표와 카테고리가 필요합니다" }, { status: 400 });
  }
  const safeRadius = RADIUS_OPTIONS.includes(radius) ? radius : 2000;

  try {
    // sort=accuracy: 카카오 정확도순(인기/관련도)을 "인기 장소" 기준으로 사용
    const options = { lat, lng, radius: safeRadius, sort: "accuracy" as const };
    const places =
      "kakaoCode" in category
        ? await searchCategory(category.kakaoCode, options)
        : await searchKeyword(category.keyword, options);

    return Response.json({ places });
  } catch (err) {
    const message = err instanceof Error ? err.message : "추천 장소를 불러오지 못했습니다";
    return Response.json({ error: message }, { status: 500 });
  }
}
