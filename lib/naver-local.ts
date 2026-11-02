import "server-only";
import { distanceMeters } from "@/lib/course/geo";
import type { LatLng, Place } from "@/lib/course/types";

/**
 * 네이버 검색 API(지역) — https://developers.naver.com/docs/serviceapi/search/local/local.md
 * mapx/mapy는 WGS84 경위도 × 10^7 정수 문자열이다.
 */
type NaverLocalItem = {
  title: string;
  link: string;
  category: string;
  address: string;
  roadAddress: string;
  mapx: string;
  mapy: string;
};

/** random: 정확도순, comment: 리뷰 많은 순(=인기) */
type Sort = "random" | "comment";

const ENDPOINT = "https://openapi.naver.com/v1/search/local.json";
/** 지역 검색은 한 번에 최대 5건만 돌려주므로 정렬/검색어를 바꿔 여러 번 호출해 합친다 */
const DISPLAY = "5";
const SORTS: Sort[] = ["random", "comment"];

async function naverLocal(query: string, sort: Sort): Promise<Place[]> {
  const clientId = process.env.NAVER_SEARCH_CLIENT_ID;
  const clientSecret = process.env.NAVER_SEARCH_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("NAVER_SEARCH_CLIENT_ID / NAVER_SEARCH_CLIENT_SECRET가 설정되지 않았습니다");
  }

  const url = new URL(ENDPOINT);
  url.searchParams.set("query", query);
  url.searchParams.set("display", DISPLAY);
  url.searchParams.set("sort", sort);

  const res = await fetch(url, {
    headers: { "X-Naver-Client-Id": clientId, "X-Naver-Client-Secret": clientSecret },
    next: { revalidate: 60 * 60 },
  });

  if (!res.ok) {
    throw new Error(`네이버 검색 API 오류 (${res.status})`);
  }

  const data = (await res.json()) as { items?: NaverLocalItem[] };
  return (data.items ?? []).map(toPlace).filter((p) => p.lat !== 0 && Number.isFinite(p.lat) && Number.isFinite(p.lng));
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };

/** 검색어 하이라이트(<b>)와 HTML 엔티티 제거 */
function cleanText(html: string) {
  return html.replace(/<\/?b>/g, "").replace(/&(amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]);
}

function shortHash(text: string) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function toPlace(item: NaverLocalItem): Place {
  const name = cleanText(item.title);
  return {
    // 지역 검색은 장소 ID를 주지 않으므로 좌표+이름으로 안정적인 ID를 만든다
    id: `n${item.mapx}-${item.mapy}-${shortHash(name)}`,
    name,
    category: item.category.replace(/>/g, " > "),
    address: item.roadAddress || item.address,
    lat: Number(item.mapy) / 1e7,
    lng: Number(item.mapx) / 1e7,
  };
}

function dedupe(places: Place[]) {
  const seen = new Set<string>();
  return places.filter((p) => !seen.has(p.id) && Boolean(seen.add(p.id)));
}

/**
 * 주소/지역명에서 검색어 앞에 붙일 지역 힌트를 뽑는다.
 * "서울 성동구 성수동2가 273" → ["성수동", "성동구"], "성수·서울숲" → ["성수"]
 */
export function areaHints(area: string): string[] {
  const tokens = area
    .split(/[\s·,]+/)
    .map((t) => t.replace(/\d+가$/, ""))
    .filter(Boolean);
  const local = tokens.find((t) => /^[가-힣]+(동|읍|면|로|길)$/.test(t));
  const district = tokens.find((t) => /^[가-힣]+(구|군)$/.test(t)) ?? tokens.find((t) => /^[가-힣]+시$/.test(t) && !/(특별|광역)/.test(t));
  const hints = [local, district].filter((t): t is string => Boolean(t));
  return hints.length > 0 ? [...new Set(hints)] : tokens.slice(0, 1);
}

/** 키워드 검색. center가 있으면 각 결과에 거리를 채운다 (지역 검색은 좌표 바이어스를 지원하지 않음) */
export async function searchPlaces(query: string, center?: LatLng) {
  const results = await Promise.all(SORTS.map((sort) => naverLocal(query, sort)));
  const places = dedupe(results.flat());
  return center ? places.map((p) => ({ ...p, distance: distanceMeters(center, p) })) : places;
}

/** "지역 힌트 + 키워드"로 검색한 뒤 기준점 반경 안의 장소만 가까운 순으로 */
export async function searchNearby(keyword: string, { center, area, radius }: { center: LatLng; area: string; radius: number }) {
  const queries = areaHints(area).map((hint) => `${hint} ${keyword}`);
  const results = await Promise.all(queries.flatMap((q) => SORTS.map((sort) => naverLocal(q, sort))));
  return dedupe(results.flat())
    .map((p) => ({ ...p, distance: distanceMeters(center, p) }))
    .filter((p) => p.distance <= radius)
    .sort((a, b) => a.distance - b.distance);
}
