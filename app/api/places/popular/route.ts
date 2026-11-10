import type { NextRequest } from "next/server";
import { cachedJson, cleanParam, guardRequest, parseKoreanLatLng } from "@/lib/api-guard";
import { getCategory } from "@/lib/course/categories";
import { PROVINCES } from "@/lib/course/regions";
import { searchPopular, searchTrending } from "@/lib/naver-local";
import { getRankedTrends } from "@/lib/trend-ranking";

/** 세부 권역(홍대·연남)은 5km, 시·도 전체(서울, 강원)는 30km 안에서 찾는다 */
const RADIUS_OPTIONS = [5000, 30000];
/** 한 번에 보내는 최대 개수: 카테고리 인기 장소 / 요즘 뜨는 곳(트렌드 6개 × 최대 3곳) */
const POPULAR_LIMIT = 30;
/** 이 중 앞쪽 몇 곳을 "최근 한 달 후기 수"로 다시 줄 세울지 (가게당 블로그 검색 1회, 하루 캐시) */
const RERANK_POOL = 16;
const TRENDING_LIMIT = 18;

/**
 * GET /api/places/popular?lat=..&lng=..&area=홍대·연남&province=seoul&category=food&radius=5000
 * 선택한 지역의 카테고리별 인기 장소 (리뷰 많은 순). category=trend면 요즘 뜨는 곳 (lib/course/trends.ts)
 * 지역 좌표가 고정이라 모든 사용자가 같은 주소로 부른다 → CDN 캐시 효과가 가장 크다.
 */
export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "popular");
  if (blocked) return blocked;

  const { searchParams } = req.nextUrl;
  const center = parseKoreanLatLng(searchParams.get("lat"), searchParams.get("lng"));
  const area = cleanParam(searchParams.get("area"), 40);
  const categoryParam = searchParams.get("category");
  const category = getCategory(categoryParam);
  const isTrend = categoryParam === "trend";
  const radius = Number(searchParams.get("radius"));
  const province = searchParams.get("province");

  if (!center || !area || (!category && !isTrend)) {
    return Response.json({ error: "지역과 카테고리가 필요합니다" }, { status: 400 });
  }
  const query = {
    center,
    area,
    radius: RADIUS_OPTIONS.includes(radius) ? radius : RADIUS_OPTIONS[0],
    // 선택한 시·도 주소인 곳만 (경기 전체 반경이 서울까지 닿아도 서울 매장은 제외)
    provinceId: PROVINCES.some((p) => p.id === province) ? province! : undefined,
  };

  try {
    // 요즘 뜨는 곳: 트렌드 후보 중 최근 네이버 검색량이 많이 오른 순 (lib/trend-ranking.ts)
    // 화면에선 8개씩 "더 보기"로 펼치므로 넉넉히 보낸다 (네이버 호출 수는 그대로, 거른 결과를 덜 자를 뿐)
    const places = category
      ? await searchPopular(category, query, POPULAR_LIMIT, undefined, RERANK_POOL)
      : await searchTrending(await getRankedTrends(), query, TRENDING_LIMIT);
    return cachedJson({ places }, 60 * 60);
  } catch (err) {
    const message = err instanceof Error ? err.message : "인기 장소를 불러오지 못했습니다";
    return Response.json({ error: message }, { status: 500 });
  }
}
