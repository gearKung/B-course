import "server-only";
import { distanceMeters } from "@/lib/course/geo";
import { inferCategoryId, isRelevantPlace, type Category, type CategoryId } from "@/lib/course/categories";
import { isInProvince } from "@/lib/course/regions";
import type { Trend } from "@/lib/course/trends";
import type { LatLng, Place, PlacePhoto, PlaceReview } from "@/lib/course/types";

/**
 * NAVER API HUB 검색 API — https://api.ncloud-docs.com/docs/naver-api-hub-overview
 *   지역(/search/v1/local): 키워드 장소 검색/주변 추천
 *   이미지(/search/v1/image), 블로그(/search/v1/blog): 장소 사진/리뷰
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

type NaverImageItem = {
  title: string;
  link: string;
  thumbnail: string;
};

type NaverBlogItem = {
  title: string;
  link: string;
  description: string;
  bloggername: string;
  postdate: string;
};

/** random: 정확도순, comment: 리뷰 많은 순(=인기) */
type Sort = "random" | "comment";

const HUB_URL = "https://naverapihub.apigw.ntruss.com/search/v1";
/** 지역 검색은 한 번에 최대 5건만 돌려주므로 정렬/검색어를 바꿔 여러 번 호출해 합친다 */
const DISPLAY = "5";
const SORTS: Sort[] = ["random", "comment"];

const STATUS_MESSAGES: Record<number, string> = {
  401: "NAVER API HUB 인증 실패: Client ID/Secret과 Application에 사용할 API(지역/이미지/블로그)가 등록됐는지 확인하세요",
  429: "오늘 검색 호출 한도를 초과했어요. 내일 다시 시도해주세요",
};

/** 초당 호출 한도(429)에 걸렸을 때 다시 시도하는 횟수 */
const RATE_LIMIT_RETRIES = 2;

async function hubGet<T>(api: "local" | "image" | "blog", params: Record<string, string>, revalidate: number): Promise<T[]> {
  const clientId = process.env.NAVER_API_HUB_CLIENT_ID;
  const clientSecret = process.env.NAVER_API_HUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("NAVER_API_HUB_CLIENT_ID / NAVER_API_HUB_CLIENT_SECRET가 설정되지 않았습니다");
  }

  const url = new URL(`${HUB_URL}/${api}`);
  for (const [k, v] of Object.entries({ ...params, format: "json" })) url.searchParams.set(k, v);

  // 한꺼번에 많이 부르면 네이버가 초당 한도로 429를 돌려준다 → 잠깐 쉬었다가 최대 2번 다시 시도
  let res: Response;
  for (let attempt = 0; ; attempt++) {
    res = await fetch(url, {
      headers: { "X-NCP-APIGW-API-KEY-ID": clientId, "X-NCP-APIGW-API-KEY": clientSecret },
      next: { revalidate },
    });
    if (res.status !== 429 || attempt >= RATE_LIMIT_RETRIES) break;
    await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1) + Math.random() * 300));
  }

  if (!res.ok) {
    throw new Error(STATUS_MESSAGES[res.status] ?? `네이버 검색 오류 (${res.status})`);
  }

  const data = (await res.json()) as { items?: T[] };
  return data.items ?? [];
}

/** 검색 결과 기본 캐시 시간(초). 지역 안내 페이지처럼 하루 단위로 갱신하는 곳은 더 길게 넘긴다 */
const DEFAULT_REVALIDATE = 60 * 60;

async function naverLocal(query: string, sort: Sort, revalidate = DEFAULT_REVALIDATE): Promise<Place[]> {
  const items = await hubGet<NaverLocalItem>("local", { query, display: DISPLAY, sort }, revalidate);
  return items.map(toPlace).filter((p) => p.lat !== 0 && Number.isFinite(p.lat) && Number.isFinite(p.lng));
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
    link: item.link || undefined,
  };
}

function dedupe(places: Place[]) {
  const seen = new Set<string>();
  return places.filter((p) => !seen.has(p.id) && Boolean(seen.add(p.id)));
}

/**
 * 주소/지역명에서 검색어 앞에 붙일 지역 힌트를 뽑는다.
 * "서울 성동구 성수동2가 273" → ["성수동", "성동구"], "홍대·연남" → ["홍대", "연남"]
 */
export function areaHints(area: string): string[] {
  const tokens = area
    .split(/[\s·,]+/)
    .map((t) => t.replace(/\d+가$/, ""))
    .filter(Boolean);
  const local = tokens.find((t) => /^[가-힣]+(동|읍|면|로|길)$/.test(t));
  const district = tokens.find((t) => /^[가-힣]+(구|군)$/.test(t)) ?? tokens.find((t) => /^[가-힣]+시$/.test(t) && !/(특별|광역)/.test(t));
  const hints = [local, district].filter((t): t is string => Boolean(t));
  // 주소가 아닌 권역 이름("홍대·연남")은 각 지명을 그대로 힌트로 쓴다
  return hints.length > 0 ? [...new Set(hints)] : tokens.slice(0, 2);
}

/** 한 번에 보내는 검색 API 요청 수 (초당 호출 제한 보호) */
const CONCURRENCY = 4;

/**
 * 여러 (검색어, 정렬) 조합을 동시 4개씩 검색한다.
 * 일부 검색어가 실패해도 나머지 결과는 쓰고, 전부 실패할 때만 오류를 낸다.
 */
type QueryJob = { query: string; sort: Sort };

async function runQueries<J extends QueryJob>(jobs: J[], revalidate = DEFAULT_REVALIDATE): Promise<{ job: J; sort: Sort; places: Place[] }[]> {
  const results: PromiseSettledResult<Place[]>[] = [];
  for (let i = 0; i < jobs.length; i += CONCURRENCY) {
    const batch = jobs.slice(i, i + CONCURRENCY);
    results.push(...(await Promise.allSettled(batch.map(({ query, sort }) => naverLocal(query, sort, revalidate)))));
  }
  const ok = results.flatMap((r, i) => (r.status === "fulfilled" ? [{ job: jobs[i], sort: jobs[i].sort, places: r.value }] : []));
  if (ok.length === 0 && results[0]?.status === "rejected") throw results[0].reason;
  return ok;
}

/** 검색어 × 정렬(리뷰순, 정확도순) 조합 */
function queryJobs(queries: string[]): QueryJob[] {
  return SORTS.flatMap((sort) => queries.map((query) => ({ query, sort })));
}

/** 여러 검색 결과 목록을 1위끼리, 2위끼리… 번갈아 합쳐 한 검색어가 독식하지 않게 한다 */
function interleave(lists: Place[][]) {
  const merged: Place[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let rank = 0; rank < longest; rank++) {
    for (const list of lists) if (list[rank]) merged.push(list[rank]);
  }
  return dedupe(merged);
}

/** 검색 API 키가 있을 때만 키워드 검색/주변 추천/사진·리뷰를 켠다 (없으면 지도 SDK Geocoder 주소 검색만 동작) */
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

/** provinceId가 있으면 그 시·도 주소인 곳만 남긴다 (반경이 넓은 "경기" 전체가 서울까지 잡지 않도록) */
type AreaQuery = { center: LatLng; area: string; radius: number; provinceId?: string };

/** 지역 힌트 상한: "앞 장소 주소|뒤 장소 주소"처럼 두 곳을 넘기면 양쪽 힌트를 합쳐 이만큼까지 */
const MAX_AREA_HINTS = 3;

/**
 * "지역 힌트 × 키워드" 검색어. area에 "|"로 여러 주소를 넘기면(두 장소 사이 추천) 각 동네 이름으로 모두 검색한다.
 * 지역 검색은 좌표로 범위를 줄 수 없어 동네 이름을 검색어에 붙이는 방식이라, 사이에 넣을 땐 양쪽 동네가 다 필요하다.
 */
function areaQueries(keywords: readonly string[], area: string) {
  const hints = [...new Set(area.split("|").flatMap((a) => areaHints(a).slice(0, 2)))].slice(0, MAX_AREA_HINTS);
  return hints.flatMap((hint) => keywords.map((keyword) => `${hint} ${keyword}`));
}

/** 기준점까지 거리를 채우고 반경 밖·다른 시·도는 버린다 */
function withinArea(places: Place[], { center, radius, provinceId }: AreaQuery) {
  return places
    .filter((p) => !provinceId || isInProvince(provinceId, p.address))
    .map((p) => ({ ...p, distance: distanceMeters(center, p) }))
    .filter((p) => p.distance <= radius);
}

const normalize = (text: string) => text.replace(/\s+/g, "").toLowerCase();

/**
 * 지점명을 뗀 브랜드 키. 끝에서부터 "…점/…역/본관" 같은 지점 표기만 걷어낸다.
 * "고디바 롯데백화점 본점" → "고디바", "스타벅스 홍대역점" → "스타벅스", "카페 어니언" → "카페어니언"
 */
function brandKey(name: string) {
  const tokens = name.trim().split(/\s+/);
  while (tokens.length > 1 && /(점|역|본관|신관|DT)$/.test(tokens[tokens.length - 1])) tokens.pop();
  return normalize(tokens.join(""));
}

/** 같은 브랜드는 앞에 나온 max곳만 남긴다 (체인 지점이 목록을 도배하지 않도록) */
function limitPerBrand<T extends Place>(places: T[], max = 1) {
  const counts = new Map<string, number>();
  return places.filter((p) => {
    const key = brandKey(p.name);
    const n = counts.get(key) ?? 0;
    counts.set(key, n + 1);
    return n < max;
  });
}

/**
 * "지역 힌트 × 키워드"로 검색한 뒤 반경 안, 해당 카테고리 업종만 가까운 순으로 (장소 고르기 추천).
 * 지역 검색은 검색어와 무관한 가게(편의점·병원 등)도 섞어 주므로 업종으로 거른다.
 */
export async function searchNearby(category: Category, query: AreaQuery) {
  const lists = await runQueries(queryJobs(areaQueries(category.keywords, query.area)));
  const relevant = dedupe(lists.flatMap((l) => l.places)).filter((p) => isRelevantPlace(p.category, category.id));
  return limitPerBrand(withinArea(relevant, query).sort((a, b) => a.distance - b.distance));
}

/**
 * 지역 인기 장소: 리뷰 많은 순(sort=comment) 결과를 순위대로 번갈아 합친 뒤 정확도순으로 보충한다.
 * 네이버가 "인기 장소 목록"을 따로 주지 않아 블로그·카페 리뷰 수(누적)를 인기 지표로 쓴다.
 */
export async function searchPopular(category: Category, query: AreaQuery, limit = 12, revalidate = DEFAULT_REVALIDATE) {
  const lists = await runQueries(queryJobs(areaQueries(category.keywords, query.area)), revalidate);
  const bySort = (sort: Sort) => lists.filter((l) => l.sort === sort).map((l) => l.places);
  const ranked = dedupe([...interleave(bySort("comment")), ...interleave(bySort("random"))]);
  const relevant = ranked.filter((p) => isRelevantPlace(p.category, category.id));
  return limitPerBrand(withinArea(relevant, query)).slice(0, limit);
}

/** 메뉴 유행(버터떡 등)은 여러 가게가 파니 트렌드당 최대 3곳, 브랜드 유행은 가장 가까운 1곳 */
const MAX_PER_MENU_TREND = 3;

/**
 * 요즘 뜨는 곳: 운영자가 관리하는 트렌드 목록(lib/course/trends.ts)을 선택 지역에서 찾는다.
 * 브랜드(match)는 매장 이름에 브랜드명이 있어야, 메뉴 유행은 해당 업종이어야 통과.
 * 트렌드별로 가까운 곳을 고른 뒤 트렌드끼리 번갈아 섞어 한 브랜드가 목록을 차지하지 않게 한다.
 */
/** 자동으로 찾은 트렌드(업종 모름)에서 받아 줄 업종 */
const TREND_FOOD_CATEGORIES = new Set<CategoryId>(["cafe", "food", "bar"]);

function isFoodPlace(place: Place) {
  const category = inferCategoryId(place.category);
  return isRelevantPlace(place.category) && category !== null && TREND_FOOD_CATEGORIES.has(category);
}

/** 이 단어로 지역 검색했을 때 결과 5곳 중 이만큼이 카페·식당·바면 "먹는 것" 키워드로 본다 */
const FOOD_TERM_MIN_HITS = 3;

/**
 * 블로그에서 뽑은 단어가 먹거리(메뉴·디저트·브랜드) 키워드인지 지역 검색으로 확인한다.
 * "모찌" → 디저트 가게들이 나옴(통과) / "알고" → 코딩학원 등(탈락) / "없이" → 업종 제각각(탈락)
 */
export async function isFoodTerm(term: string, revalidate: number) {
  const places = await naverLocal(term, "comment", revalidate);
  return places.filter(isFoodPlace).length >= FOOD_TERM_MIN_HITS;
}

/** 이만큼(최근 1주가 직전 3주의 1.5배) 이상 검색이 늘었으면 "요즘 뜨는"을 붙인다 */
const HOT_GROWTH = 1.5;

/**
 * 추천 이유 배지: "🔥 요즘 뜨는 딸기 뷔페" / "🔥 베이글 맛집".
 * 예전엔 "+161%" 같은 증가율을 붙였는데 무슨 숫자인지 알기 어려워서, 많이 오른 것만 "요즘 뜨는"으로 말로 표시한다.
 * 자동 후보는 키워드 자체, 운영자 후보는 운영자가 적은 설명(label)을 쓴다.
 */
function trendBadge(trend: Trend & { growth?: number | null }) {
  const name = trend.source === "blog" ? trend.keyword : trend.label;
  return (trend.growth ?? 0) >= HOT_GROWTH ? `🔥 요즘 뜨는 ${name}` : `🔥 ${name}`;
}

/** 블로그 근거 확인: 가게당 블로그 글 몇 개를 볼지 / 그중 몇 개가 가게 이름과 키워드를 함께 언급해야 하는지 */
const EVIDENCE_POSTS = "10";
const EVIDENCE_MIN_POSTS = 2;
/** 트렌드 하나에서 근거를 확인해 볼 최대 가게 수 (블로그 검색 호출 상한) */
const EVIDENCE_MAX_CHECKS = 5;
const DAY_SECONDS = 60 * 60 * 24;

/** 가게 이름에서 근거 확인에 쓸 고유한 단어 ("코트야드 메리어트 서울 명동 모모카페" → 코트야드, 메리어트, 모모카페) */
const GENERIC_NAME_WORDS = /^(서울|카페|본점|호텔|뷔페|레스토랑|베이커리|다이닝|라운지|디저트|맛집|식당|키친|하우스)$/;
function nameTokens(place: Place) {
  const regionWords = new Set(areaHints(place.address));
  return place.name
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !GENERIC_NAME_WORDS.test(t) && !regionWords.has(t) && !/(점|역)$/.test(t))
    .map(normalize);
}

/**
 * 이 가게가 정말 이 트렌드(메뉴)와 관련 있는지:
 * 1) 가게 이름·업종에 키워드가 있으면 바로 통과 ("OO베이글" ↔ 베이글)
 * 2) 아니면 "가게 이름 + 키워드" 블로그 글 중 둘을 함께 언급한 글이 EVIDENCE_MIN_POSTS개 이상이어야 통과
 *    (그냥 뷔페인 곳이 "딸기뷔페" 검색에 섞여 나오는 경우를 거른다)
 */
async function hasTrendEvidence(place: Place, trend: Trend) {
  const keys = [trend.keyword, ...(trend.searchTerms ?? [])].map(normalize);
  const own = normalize(`${place.name} ${place.category}`);
  if (keys.some((k) => own.includes(k))) return true;

  const tokens = nameTokens(place);
  if (tokens.length === 0) return false;
  const posts = await hubGet<NaverBlogItem>(
    "blog",
    { query: `${placeQuery(place.name, place.address)} ${trend.keyword}`, display: EVIDENCE_POSTS, sort: "sim" },
    DAY_SECONDS,
  );
  const mentions = posts.filter((p) => {
    const text = normalize(cleanText(`${p.title} ${p.description}`));
    return keys.some((k) => text.includes(k)) && tokens.some((t) => text.includes(t));
  });
  return mentions.length >= EVIDENCE_MIN_POSTS;
}

/** 가까운 순으로 근거를 확인해 max곳까지 고른다. 확인 실패(오류)는 근거 없음으로 본다 */
async function pickWithEvidence<T extends Place>(places: T[], trend: Trend, max: number) {
  const picked: T[] = [];
  for (const place of places.slice(0, EVIDENCE_MAX_CHECKS)) {
    if (await hasTrendEvidence(place, trend).catch(() => false)) picked.push(place);
    if (picked.length >= max) break;
  }
  return picked;
}

export async function searchTrending(trends: (Trend & { growth?: number | null })[], query: AreaQuery, limit = 12) {
  const hint = areaHints(query.area)[0];
  // 트렌드마다 "지역 + 키워드"와 "키워드"(전국 대표 매장 중 이 지역에 있는 곳) 두 번 검색
  const jobs = trends.flatMap((t) => [...(hint ? [`${hint} ${t.keyword}`] : []), t.keyword].map((q) => ({ query: q, sort: "random" as const, trend: t })));
  const lists = await runQueries(jobs);

  const perTrend = await Promise.all(trends.map(async (trend) => {
    const candidates = dedupe(lists.filter((l) => l.job.trend === trend).flatMap((l) => l.places))
      .filter((p) => isRelevantPlace(p.category))
      .filter((p) => {
        if (trend.match) return normalize(p.name).includes(normalize(trend.match));
        if (trend.categoryId) return isRelevantPlace(p.category, trend.categoryId);
        // 블로그에서 자동으로 찾은 키워드: 카페·식당·바 업종만 (이름에 키워드가 있어도 "알고코딩학원" 같은 곳은 제외)
        return isFoodPlace(p);
      });
    const nearest = limitPerBrand(withinArea(candidates, query).sort((a, b) => a.distance - b.distance));
    const badge = trendBadge(trend);
    // 브랜드(한정선 등)는 매장 이름으로 이미 확인됨
    if (trend.match) return nearest.slice(0, 1).map((p) => ({ ...p, badge }));
    // 메뉴 유행(딸기뷔페·소금빵 등)과 자동 후보는 근거가 있는 곳만. 애매하면 이 키워드에서 뺀다
    const picked = await pickWithEvidence(nearest, trend, MAX_PER_MENU_TREND);
    return picked.map((p) => ({ ...p, badge }));
  }));

  return limitPerBrand(interleave(perTrend)).slice(0, limit);
}

/** 같은 이름의 다른 지점과 섞이지 않도록 "장소명 + 동네"로 검색한다 */
function placeQuery(name: string, address: string) {
  const hint = areaHints(address)[0];
  return hint && !name.includes(hint) ? `${name} ${hint}` : name;
}

/** 장소 사진 (이미지 검색 상위 결과). 하루 캐시 */
export async function searchPlacePhotos(name: string, address: string): Promise<PlacePhoto[]> {
  const items = await hubGet<NaverImageItem>("image", { query: placeQuery(name, address), display: "6", sort: "sim" }, 60 * 60 * 24);
  return items.map((i) => ({ thumbnail: i.thumbnail, url: i.link }));
}

/** 장소 블로그 리뷰 (블로그 검색 상위 결과). 하루 캐시 */
/**
 * 여러 검색어를 리뷰 많은 순 → 정확도순으로 검색해 순위대로 합친 결과 (업종·지역 거르기는 호출하는 쪽에서).
 * 글램핑 가이드처럼 이 파일의 카테고리 규칙에 맞지 않는 검색(글램핑장, 마트)에 쓴다.
 */
export async function searchLocalMany(queries: string[], revalidate = DEFAULT_REVALIDATE) {
  const lists = await runQueries(queryJobs(queries), revalidate);
  const bySort = (sort: Sort) => lists.filter((l) => l.sort === sort).map((l) => l.places);
  return dedupe([...interleave(bySort("comment")), ...interleave(bySort("random"))]);
}

/** 검색어의 블로그 글 제목+요약 (정확도순). 장소 특징(반려견 동반 등)을 추정할 때 쓴다 */
export async function searchBlogTexts(query: string, revalidate: number, display = 10) {
  const items = await hubGet<NaverBlogItem>("blog", { query, display: String(display), sort: "sim" }, revalidate);
  return items.map((i) => cleanText(`${i.title} ${i.description}`));
}

/** 트렌드 자동 수집용: 검색어의 최신 블로그 글 제목·요약 (sort=date, 최대 100건) */
export async function searchRecentBlogPosts(query: string, revalidate: number) {
  const items = await hubGet<NaverBlogItem>("blog", { query, display: "100", sort: "date" }, revalidate);
  return items.map((i) => ({ id: i.link, text: `${cleanText(i.title)} ${cleanText(i.description)}`, date: i.postdate }));
}

export async function searchPlaceReviews(name: string, address: string): Promise<PlaceReview[]> {
  const items = await hubGet<NaverBlogItem>("blog", { query: placeQuery(name, address), display: "3", sort: "sim" }, 60 * 60 * 24);
  return items.map((i) => ({
    title: cleanText(i.title),
    snippet: cleanText(i.description),
    url: i.link,
    author: i.bloggername,
    date: i.postdate.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1.$2.$3"),
  }));
}
