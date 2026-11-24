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
  // 두 장소 사이 추천은 "앞 주소|뒤 주소"라 길다. 동네는 2개까지, 각 60자까지만 (값을 바꿔 가며 캐시를 피하는 호출 줄이기)
  const rawArea = cleanParam(searchParams.get("area"), 200);
  const area = rawArea
    ?.split("|")
    .slice(0, 2)
    .map((a) => a.trim().slice(0, 60))
    .filter(Boolean)
    .join("|");
  const category = getCategory(searchParams.get("category"));
  const radius = Number(searchParams.get("radius"));

  if (!center || !area || !category) {
    return Response.json({ error: "기준 좌표, 지역, 카테고리가 필요합니다" }, { status: 400 });
  }
  const safeRadius = RADIUS_OPTIONS.includes(radius) ? radius : 3000;

  try {
    const places = await searchNearby(category, { center, area, radius: safeRadius });
    // 같은 날 같은 기준 장소면 누가 찾든 같은 결과. 기준 좌표는 사람 위치가 아니라 고른 장소·지역 중심이라 주소가 겹친다
    // (네이버 검색은 동네 이름으로만 찾아 하루 보관 — lib/naver-local.ts DEFAULT_REVALIDATE)
    return cachedJson({ places }, 24 * 60 * 60);
  } catch (err) {
    const message = err instanceof Error ? err.message : "추천 장소를 불러오지 못했습니다";
    return Response.json({ error: message }, { status: 500 });
  }
}
