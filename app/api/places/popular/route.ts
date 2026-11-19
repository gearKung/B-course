import type { NextRequest } from "next/server";
import { cachedJson, cleanParam, guardRequest } from "@/lib/api-guard";
import { getCategory } from "@/lib/course/categories";
import { PROVINCES } from "@/lib/course/regions";
import { searchPopular, searchTrending } from "@/lib/naver-local";
import { getRankedTrends } from "@/lib/trend-ranking";

/** 세부 권역(홍대·연남)은 5km, 시·도 전체(서울, 강원)는 30km 안에서 찾는다 */
const RADIUS_OPTIONS = [5000, 30000];
/** 한 번에 보내는 최대 개수: 카테고리 인기 장소 / 요즘 뜨는 곳(트렌드 6개 × 최대 3곳) */
const POPULAR_LIMIT = 48;
/** 시·도 전체를 고르면 이만큼의 주요 동네 이름으로도 찾는다 ("서울 맛집"만으론 5곳씩밖에 안 나와서) */
const SUB_AREAS = 6;
/** 이 중 앞쪽 몇 곳을 "최근 한 달 후기 수"로 다시 줄 세울지 (가게당 블로그 검색 1회, 하루 캐시) */
const RERANK_POOL = 16;
const TRENDING_LIMIT = 18;

/**
 * GET /api/places/popular?lat=..&lng=..&area=홍대·연남&province=seoul&category=food&radius=5000
 * (lat·lng·radius는 예전 주소와 캐시를 맞추려고 받기만 하고, 실제 좌표·반경은 area로 서버가 정한다)
 * 선택한 지역의 카테고리별 인기 장소 (리뷰 많은 순). category=trend면 요즘 뜨는 곳 (lib/course/trends.ts)
 * 지역 좌표가 고정이라 모든 사용자가 같은 주소로 부른다 → CDN 캐시 효과가 가장 크다.
 */
/**
 * 카테고리 인기 장소 캐시 시간(초). 리뷰 많은 순위는 하루 안에 거의 안 바뀌어서 하루 (예전 6시간 → 같은 지역·업종을 하루 4번 다시 검색했다).
 * 이보다 적게 찾으면(PARTIAL_BELOW) 일부 검색이 빠진 것으로 보고 짧게 캐시
 */
const CATEGORY_TTL = 24 * 60 * 60;
/** 요즘 뜨는 곳 캐시 시간(초). 트렌드 목록은 하루 한 번 바뀌니 지역별 결과는 6시간이면 충분 (예전 1시간) */
const TRENDING_TTL = 6 * 60 * 60;
const PARTIAL_BELOW = 8;

/** province=seoul&area=홍대·연남 → 그 동네(5km), area가 시·도 이름이면 시·도 전체(30km). 모르는 지역이면 null */
function resolveArea(provinceId: string | null, area: string | undefined) {
  const province = PROVINCES.find((p) => p.id === provinceId);
  if (!province || !area) return null;
  if (area === province.name) return { name: province.name, lat: province.lat, lng: province.lng, provinceId: province.id, isHotspot: false };
  const hotspot = province.hotspots.find((h) => h.name === area);
  return hotspot ? { name: hotspot.name, lat: hotspot.lat, lng: hotspot.lng, provinceId: province.id, isHotspot: true } : null;
}

/** 시·도 전체(반경 30km)일 때만: 그 시·도의 주요 동네 이름 ("홍대·연남" → "홍대") */
function subAreasOf({ radius, provinceId }: { radius: number; provinceId?: string }) {
  if (radius < 30000 || !provinceId) return [];
  const province = PROVINCES.find((p) => p.id === provinceId);
  return (province?.hotspots ?? []).slice(0, SUB_AREAS).map((h) => h.name.split(/[·\s]/)[0]);
}

export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "popular");
  if (blocked) return blocked;

  const { searchParams } = req.nextUrl;
  const categoryParam = searchParams.get("category");
  const category = getCategory(categoryParam);
  const isTrend = categoryParam === "trend";
  // 지역은 정해 둔 시·도/동네만 받는다. 이름·좌표·반경을 자유롭게 받으면 값을 조금씩 바꿔 캐시를 피하며
  // 네이버 하루 한도를 태울 수 있어서, 좌표·반경은 서버가 지역표(PROVINCES)에서 정한다
  const region = resolveArea(searchParams.get("province"), cleanParam(searchParams.get("area"), 40));
  if (!region || (!category && !isTrend)) {
    return Response.json({ error: "지역과 카테고리가 필요합니다" }, { status: 400 });
  }
  const query = {
    center: { lat: region.lat, lng: region.lng },
    area: region.name,
    radius: region.isHotspot ? RADIUS_OPTIONS[0] : RADIUS_OPTIONS[1],
    // 선택한 시·도 주소인 곳만 (경기 전체 반경이 서울까지 닿아도 서울 매장은 제외)
    provinceId: region.provinceId,
  };

  try {
    // 요즘 뜨는 곳: 트렌드 후보 중 최근 네이버 검색량이 많이 오른 순 (lib/trend-ranking.ts)
    // 카테고리는 검색어를 늘려 넓게 찾고(searchPopular의 wide), 화면에선 8곳씩 옆으로 넘겨 본다
    // 카테고리 순위는 자주 바뀌지 않아 하루 캐시, 요즘 뜨는 곳은 6시간 (네이버 하루 한도 아끼기)
    const places = category
      ? await searchPopular(category, query, POPULAR_LIMIT, CATEGORY_TTL, RERANK_POOL, { subAreas: subAreasOf(query) })
      : await searchTrending(await getRankedTrends(), query, TRENDING_LIMIT, TRENDING_TTL);
    // 결과가 너무 적으면 초당 한도 등으로 일부 검색이 빠졌을 수 있어 CDN에 오래 두지 않는다 (곧 다시 시도)
    const ttl = places.length < PARTIAL_BELOW ? 5 * 60 : category ? CATEGORY_TTL : TRENDING_TTL;
    return cachedJson({ places }, ttl);
  } catch (err) {
    const message = err instanceof Error ? err.message : "인기 장소를 불러오지 못했습니다";
    return Response.json({ error: message }, { status: 500 });
  }
}
