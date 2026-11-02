import "server-only";
import { distanceMeters } from "@/lib/course/geo";
import type { LatLng, Place } from "@/lib/course/types";

/**
 * 키워드 장소 검색/주변 추천용 NAVER API HUB 지역 검색 — https://api.ncloud-docs.com/docs/naver-api-hub-search-local
 * (개발자센터 openapi.naver.com 검색 API에서 이관됨. 개발자센터 키는 HUB에서 사용할 수 없다)
 * 키가 없으면 isNaverSearchEnabled()가 false라 호출되지 않는다.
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

const ENDPOINT = "https://naverapihub.apigw.ntruss.com/search/v1/local";
/** 지역 검색은 한 번에 최대 5건만 돌려주므로 정렬/검색어를 바꿔 여러 번 호출해 합친다 */
const DISPLAY = "5";
const SORTS: Sort[] = ["random", "comment"];

const STATUS_MESSAGES: Record<number, string> = {
  401: "NAVER API HUB 인증 실패: Client ID/Secret과 Application에 지역 검색 API가 등록됐는지 확인하세요",
  429: "오늘 검색 호출 한도를 초과했어요. 내일 다시 시도해주세요",
};

async function naverLocal(query: string, sort: Sort): Promise<Place[]> {
  const clientId = process.env.NAVER_API_HUB_CLIENT_ID;
  const clientSecret = process.env.NAVER_API_HUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("NAVER_API_HUB_CLIENT_ID / NAVER_API_HUB_CLIENT_SECRET가 설정되지 않았습니다");
  }

  const url = new URL(ENDPOINT);
  url.searchParams.set("query", query);
  url.searchParams.set("display", DISPLAY);
  url.searchParams.set("sort", sort);
  url.searchParams.set("format", "json");

  const res = await fetch(url, {
    headers: { "X-NCP-APIGW-API-KEY-ID": clientId, "X-NCP-APIGW-API-KEY": clientSecret },
    next: { revalidate: 60 * 60 },
  });

  if (!res.ok) {
    throw new Error(STATUS_MESSAGES[res.status] ?? `네이버 지역 검색 오류 (${res.status})`);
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

/**
 * mapx/mapy는 WGS84 경위도. 개발자센터 API는 × 10^7 정수("1269783882")로 줬고
 * HUB 문서는 스케일을 명시하지 않아 두 형식을 모두 받는다
 */
function toDegrees(value: string) {
  const n = Number(value);
  return Math.abs(n) > 1000 ? n / 1e7 : n;
}

function toPlace(item: NaverLocalItem): Place {
  const name = cleanText(item.title);
  return {
    // 지역 검색은 장소 ID를 주지 않으므로 좌표+이름으로 안정적인 ID를 만든다
    id: `n${item.mapx}-${item.mapy}-${shortHash(name)}`,
    name,
    category: item.category.replace(/>/g, " > "),
    address: item.roadAddress || item.address,
    lat: toDegrees(item.mapy),
    lng: toDegrees(item.mapx),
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

/** 검색 API 키가 있을 때만 키워드 검색/주변 추천을 켠다 (없으면 지도 SDK Geocoder 주소 검색만 동작) */
export function isNaverSearchEnabled() {
  return Boolean(process.env.NAVER_API_HUB_CLIENT_ID && process.env.NAVER_API_HUB_CLIENT_SECRET);
}

/** 이 거리(m) 안의 결과는 기준점 근처로 보고 위로 올린다 */
const NEAR_METERS = 5000;

/**
 * 키워드 장소 검색 ("더현대", "스타벅스"). 지역 검색은 좌표 바이어스가 없어서
 * "지역 힌트 + 검색어"를 함께 검색해 기준점 근처 결과를 앞에 둔다.
 */
export async function searchPlaces(query: string, origin?: { center: LatLng; area: string }) {
  const queries = [query, ...(origin ? areaHints(origin.area).slice(0, 1).map((hint) => `${hint} ${query}`) : [])];
  const results = await Promise.all(queries.flatMap((q) => SORTS.map((sort) => naverLocal(q, sort))));
  const places = dedupe(results.flat());
  if (!origin) return places;

  const withDistance = places.map((p) => ({ ...p, distance: distanceMeters(origin.center, p) }));
  const near = withDistance.filter((p) => p.distance <= NEAR_METERS).sort((a, b) => a.distance - b.distance);
  const far = withDistance.filter((p) => p.distance > NEAR_METERS);
  return [...near, ...far];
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
