import type { NextRequest } from "next/server";
import { getCategory } from "@/lib/course/categories";
import { searchPopular } from "@/lib/naver-local";

/** 세부 권역(홍대·연남)은 5km, 시·도 전체(서울, 강원)는 30km 안에서 찾는다 */
const RADIUS_OPTIONS = [5000, 30000];

/**
 * GET /api/places/popular?lat=..&lng=..&area=홍대·연남&category=food&radius=5000
 * 선택한 지역의 카테고리별 인기 장소 (리뷰 많은 순)
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const area = searchParams.get("area")?.trim();
  const category = getCategory(searchParams.get("category"));
  const radius = Number(searchParams.get("radius"));

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !area || !category) {
    return Response.json({ error: "지역과 카테고리가 필요합니다" }, { status: 400 });
  }
  const safeRadius = RADIUS_OPTIONS.includes(radius) ? radius : RADIUS_OPTIONS[0];

  try {
    const places = await searchPopular(category.keywords, { center: { lat, lng }, area, radius: safeRadius });
    return Response.json({ places });
  } catch (err) {
    const message = err instanceof Error ? err.message : "인기 장소를 불러오지 못했습니다";
    return Response.json({ error: message }, { status: 500 });
  }
}
