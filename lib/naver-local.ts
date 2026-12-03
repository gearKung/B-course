import "server-only";
import { distanceMeters } from "@/lib/course/geo";
import { inferCategoryId, isDateDestination, isRelevantPlace, MORE_KEYWORDS, type Category, type CategoryId } from "@/lib/course/categories";
import { isInProvince } from "@/lib/course/regions";
import { placeSearchVolumes } from "@/lib/search-volume";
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
  sizewidth?: string;
  sizeheight?: string;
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

export const NAVER_QUOTA_MESSAGE = "오늘 검색 호출 한도를 초과했어요. 내일 다시 시도해주세요";
const STATUS_MESSAGES: Record<number, string> = {
  401: "NAVER API HUB 인증 실패: Client ID/Secret과 Application에 사용할 API(지역/이미지/블로그)가 등록됐는지 확인하세요",
  429: NAVER_QUOTA_MESSAGE,
};

/**
 * 하루 한도 초과를 한 번 보면, 이 서버는 잠시 동안 다시 시도하지 않는다 (검색마다 2번씩 거절받느라 응답이 6~12초씩 늦어졌다).
 * 한도가 언제 풀릴지 몰라 15분 뒤 다시 확인한다 (저장된 결과를 다시 쓴 성공 응답은 한도와 상관없어서 그걸로 풀지 않는다). 서버(인스턴스)마다 따로 센다
 */
const QUOTA_PAUSE_MS = 15 * 60_000;
let quotaExhaustedUntil = 0;

/** 오늘 네이버 하루 한도를 다 쓴 것으로 보이는지 (이 서버가 최근 15분 안에 "일별 사용량 초과"를 받았으면 true) */
export function isNaverQuotaExhausted() {
  return Date.now() < quotaExhaustedUntil;
}

/** 초당 호출 한도(429)·네이버 서버 오류에 걸렸을 때 다시 시도하는 횟수 */
const RATE_LIMIT_RETRIES = 2;
/** 두 번 다시 불러도 실패한 검색의 마지막 시도 보관 시간(초). 이 검색이 들어간 페이지는 하루가 아니라 10분 뒤에 다시 만들어진다 */
const FAILED_REVALIDATE = 600;
/** 기다렸다 다시 부르면 될 수도 있는 실패 (한도 초과·네이버 서버 오류) */
const isRetryable = (status: number) => status === 429 || status >= 500;

/** 이 기간(초) 이상 보관하는 검색만 보관 기간을 흩는다 (하루짜리는 원래 하루 단위로 바뀌어야 하는 것들) */
const SPREAD_FROM = 2 * 24 * 60 * 60;
/** 보관 기간을 최대 이만큼 늘려 흩는다 (7일 → 7~9.8일) */
const SPREAD_RATIO = 0.4;

/**
 * 오래 보관하는 검색은 검색어마다 보관 기간을 조금씩 다르게 늘린다.
 * 같은 날 한꺼번에 보관한 결과(배포 직후·새 기능 첫날 수천 건)가 7일 뒤 같은 날 한꺼번에 끝나면
 * 그날 다시 몰아서 검색해 하루 한도를 넘길 수 있어서, 끝나는 날을 사흘 정도에 걸쳐 흩어 놓는다.
 * 같은 검색어는 늘 같은 값이고, 보관 기간은 저장 열쇠에 들어가지 않아 이미 보관된 결과도 그대로 쓴다
 */
function spreadRevalidate(revalidate: number, key: string) {
  if (revalidate < SPREAD_FROM) return revalidate;
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return Math.round(revalidate * (1 + (SPREAD_RATIO * (hash % 1000)) / 1000));
}

async function hubGet<T>(api: "local" | "image" | "blog", params: Record<string, string>, revalidate: number): Promise<T[]> {
  return (await hubSearch<T>(api, params, revalidate)).items;
}

/**
 * 서버 하나에서 동시에 보내는 네이버 검색 수 상한.
 * 크리스마스(8개 동네 × 2)·지역 페이지(카테고리 4개 × 동시 4)처럼 여러 함수가 각자 동시에 부르면
 * 한순간에 수십 건이 몰려 초당 한도(429)에 걸리고, 빠진 결과가 하루 동안 캐시된다. 모든 호출이 이 줄을 같이 선다.
 */
const HUB_MAX_IN_FLIGHT = 6;
let hubInFlight = 0;
const hubWaiters: (() => void)[] = [];

async function acquireHubSlot() {
  while (hubInFlight >= HUB_MAX_IN_FLIGHT) await new Promise<void>((resolve) => hubWaiters.push(resolve));
  hubInFlight += 1;
}

function releaseHubSlot() {
  hubInFlight -= 1;
  hubWaiters.shift()?.();
}

/** 검색 결과 + 전체 결과 수(total). 블로그 글 수를 셀 때 total이 필요하다 */
async function hubSearch<T>(
  api: "local" | "image" | "blog",
  params: Record<string, string>,
  revalidate: number,
): Promise<{ items: T[]; total: number }> {
  const clientId = process.env.NAVER_API_HUB_CLIENT_ID;
  const clientSecret = process.env.NAVER_API_HUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("NAVER_API_HUB_CLIENT_ID / NAVER_API_HUB_CLIENT_SECRET가 설정되지 않았습니다");
  }

  const url = new URL(`${HUB_URL}/${api}`);
  for (const [k, v] of Object.entries({ ...params, format: "json" })) url.searchParams.set(k, v);
  const keep = spreadRevalidate(revalidate, url.search);

  // 실패하면(초당 한도 429, 네이버 서버 오류 5xx, 연결 끊김) 잠깐 쉬었다가 최대 2번 다시 시도한다.
  // - 첫 번째 다시 시도는 원래 보관 기간 그대로 → 성공하면 결과를 원래대로(동네 페이지 7일 등) 보관한다.
  // - 그래도 실패해 마지막으로 다시 부를 때만 보관 시간을 10분(FAILED_REVALIDATE)으로 건다. Next.js는 페이지를 만들 때 쓴 검색 중
  //   가장 짧은 보관 시간을 그 페이지의 갱신 주기로 쓰므로, 검색이 끝내 실패한 페이지는 하루가 아니라 10분 뒤에 다시 만들어진다.
  //   (예전엔 첫 번째 다시 시도부터 10분으로 걸어서, 다시 불러 성공한 결과까지 10분만 보관됐다. 로봇이 동네 페이지를 몰아서 돌면
  //    초당 한도에 자주 걸리니 같은 검색이 10분마다 되풀이돼 11/20 하루 한도를 다 썼다)
  // - 하루 한도 초과는 기다려도 풀리지 않으니, 10분 갱신 표시용으로 한 번만 바로 다시 부르고 그만둔다 (거절된 호출은 사용량에 안 잡힌다)
  // (실패한 응답 자체는 저장되지 않는다 — Next.js는 성공(200) 응답만 저장한다)
  let res: Response | null = null;
  let failure: unknown = null;
  const shortRevalidate = Math.min(keep, FAILED_REVALIDATE);
  // 이미 하루 한도 초과를 봤으면 한 번만, 10분 보관으로 부른다 (저장된 결과가 있으면 그걸 쓰고, 없으면 바로 실패 + 10분 갱신 표시)
  const paused = isNaverQuotaExhausted();
  let dailyLimited = paused;
  let nextRevalidate = paused ? shortRevalidate : keep;
  await acquireHubSlot();
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        res = await fetch(url, {
          headers: { "X-NCP-APIGW-API-KEY-ID": clientId, "X-NCP-APIGW-API-KEY": clientSecret },
          next: { revalidate: nextRevalidate },
        });
        failure = null;
      } catch (err) {
        res = null;
        failure = err;
      }
      if ((res && !isRetryable(res.status)) || attempt >= RATE_LIMIT_RETRIES || paused) break;
      if (res?.status === 429 && (await res.clone().text()).includes("일별")) {
        quotaExhaustedUntil = Date.now() + QUOTA_PAUSE_MS;
        if (dailyLimited) break; // 10분 갱신 표시용 호출까지 마쳤다
        dailyLimited = true;
        nextRevalidate = shortRevalidate;
        continue;
      }
      // 다음이 마지막 다시 시도일 때만 짧게 보관
      nextRevalidate = attempt + 1 >= RATE_LIMIT_RETRIES ? shortRevalidate : keep;
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1) + Math.random() * 300));
    }
  } finally {
    releaseHubSlot();
  }

  if (!res) {
    throw failure instanceof Error ? failure : new Error("네이버 검색에 연결하지 못했어요");
  }
  if (!res.ok) {
    if (res.status === 429 && !dailyLimited) throw new Error("검색이 잠시 몰렸어요. 잠시 후 다시 시도해주세요");
    throw new Error(STATUS_MESSAGES[res.status] ?? `네이버 검색 오류 (${res.status})`);
  }

  const data = (await res.json()) as { items?: T[]; total?: number };
  return { items: data.items ?? [], total: Number(data.total) || 0 };
}

/**
 * 검색 결과 기본 보관 시간(초): 하루. 직접 검색(searchPlaces)·근처 추천(searchNearby)이 이 값을 쓴다 (예전 1시간).
 * 네이버 장소 검색은 좌표 없이 "동네 이름 + 키워드" 글자로만 찾아서, 같은 날 같은 검색어·같은 동네면 누가 찾든 한 번만 부른다.
 * 동네·글램핑 페이지처럼 더 오래 둬도 되는 곳은 더 길게 넘긴다
 */
const DEFAULT_REVALIDATE = 24 * 60 * 60;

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
  const relevant = dedupe(lists.flatMap((l) => l.places)).filter((p) => isRelevantPlace(p.category, category.id, p));
  return limitPerBrand(withinArea(relevant, query).sort((a, b) => a.distance - b.distance));
}

/**
 * 지역 인기 장소: 리뷰 많은 순(sort=comment) 결과를 순위대로 번갈아 합친 뒤 정확도순으로 보충한다.
 * 네이버가 "인기 장소 목록"을 따로 주지 않아 블로그·카페 리뷰 수(누적)를 인기 지표로 쓴다.
 */
export async function searchPopular(
  category: Category,
  query: AreaQuery,
  limit = 12,
  revalidate = DEFAULT_REVALIDATE,
  /** 최근 후기 수로 다시 정렬할 후보 수 (0이면 누적 리뷰 순 그대로). 많을수록 블로그 검색이 늘어난다 */
  rerankPool = limit,
  /**
   * 더 넓게 찾기 (홈 인기 장소): 검색어를 늘리고(MORE_KEYWORDS), 시·도 전체면 주요 동네 이름으로도 찾는다.
   * 늘린 검색은 리뷰 많은 순으로만 한 번씩 (네이버 호출 수를 아끼려고)
   */
  wide?: { subAreas?: string[] },
) {
  const extraQueries = wide
    ? [
        ...areaQueries(MORE_KEYWORDS[category.id], query.area),
        ...(wide.subAreas ?? []).flatMap((a) => category.keywords.map((k) => `${a} ${k}`)),
      ]
    : [];
  const jobs: QueryJob[] = [...queryJobs(areaQueries(category.keywords, query.area)), ...extraQueries.map((q) => ({ query: q, sort: "comment" as const }))];
  const lists = await runQueries(jobs, revalidate);
  const bySort = (sort: Sort) => lists.filter((l) => l.sort === sort).map((l) => l.places);
  const ranked = dedupe([...interleave(bySort("comment")), ...interleave(bySort("random"))]);
  const relevant = ranked.filter((p) => isRelevantPlace(p.category, category.id, p));
  const candidates = limitPerBrand(withinArea(relevant, query));
  if (rerankPool <= 0) return candidates.slice(0, limit);
  // 앞쪽 rerankPool곳만 종합 점수(최근 후기·검색량·리뷰 수)로 다시 줄 세우고, 나머지는 누적 리뷰 순서 그대로 뒤에 붙인다
  // 검색량(데이터랩)은 하루 한도가 작아 홈 인기 장소(wide)에서만
  const areaWords = query.area.split(/[\s·,|]+/).map((w) => normalize(w).replace(LOCATION_SUFFIX, "")).filter((w) => w.length >= 2);
  const reranked = await rankByRecentMentions(candidates.slice(0, rerankPool), areaWords, Boolean(wide));
  return [...reranked, ...candidates.slice(rerankPool)].slice(0, limit);
}

/* ---------- 최근 한 달 후기 수로 순위 매기기 ---------- */

/** 며칠 안의 블로그 글을 "최근 후기"로 셀지 */
const RECENT_DAYS = 30;
/** 블로그 최신순 검색 한 번에 받을 수 있는 최대 글 수 (이보다 많으면 "100개 이상") */
const MENTION_SCAN = 100;
/** 후기 세기 동시 요청 수 (초당 한도 보호) */
const MENTION_CONCURRENCY = 4;
const DAY_MS = 86_400_000;

/** "20261105" → 그날 0시 (한국 시간 기준 대략) */
function postDateMs(postdate: string) {
  const m = postdate.match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : 0;
}

/**
 * 이 가게 이름이 최근 30일 블로그 글에 몇 번 나왔는지 + 새로 생긴 곳인지.
 * - "가게 이름 + 동네"를 최신순으로 검색해 30일 안의 글만 센다.
 * - 이름이 흔하거나 짧으면(예: "카페 봄") 다른 가게 글이 섞이므로 동네 이름까지 함께 나온 글만 센다.
 * - 새로 생긴 곳: 전체 글이 적고(100개 미만) 그중 대부분(60% 이상)이 최근 글이며 최근 글이 8개 이상
 */
const PROVINCE_WORD = /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)/;
const LOCATION_SUFFIX = /(점|역|길|동|구|시|군|읍|면|로)$/;

/**
 * 가게 이름을 브랜드 부분과 위치 부분으로 나눈다.
 * "듀플릿 부산 해운대 해리단길점" → 브랜드 [듀플릿], 위치 [부산, 해운대, 해리단길]
 * "어니언 성수" → 브랜드 [어니언], 위치 [성수]   (주소에 들어 있는 단어·지점 표기·시도 이름은 위치로 본다)
 */
function splitPlaceName(place: Place, areaWords: string[]) {
  // 주소 속 지명만 뽑는다: "성수동2가"→"성수", "해운대구"→"해운대", "동교로38길"→"동교로"→"동교"
  // (주소 끝에 가게 이름이 붙는 경우가 있어 "주소 전체에 들어 있나"로 보면 안 된다: "…1층 헤이죠지")
  const placeWords = new Set(
    [
      ...place.address
        .split(/\s+/)
        .map((w) => normalize(w).replace(/\d.*$/, ""))
        .filter((w) => PROVINCE_WORD.test(w) || /(시|구|군|동|읍|면|로|길)$/.test(w))
        .map((w) => w.replace(LOCATION_SUFFIX, "")),
      ...areaWords,
    ].filter((w) => w.length >= 2),
  );
  const isPlaceWord = (t: string) =>
    PROVINCE_WORD.test(t) || [...placeWords].some((w) => w === t || (w.startsWith(t) && w.length - t.length <= 1));

  const brand: string[] = [];
  const location: string[] = [];
  for (const raw of place.name.split(/\s+/)) {
    const t = normalize(raw);
    if (t.length < 2 || GENERIC_NAME_WORDS.test(raw)) continue;
    // 지점 표기("해리단길점", "홍대역")나 지명("성수", "연남")은 위치, 나머지("미쁘동"처럼 '동'으로 끝나도)는 브랜드
    if (/(점|역)$/.test(t) || isPlaceWord(t)) location.push(t.replace(LOCATION_SUFFIX, ""));
    else brand.push(t);
  }
  return { brand, location: location.filter((t) => t.length >= 2) };
}

/** 이 말이 들어간 최근 글이 있으면 문 닫은 가게로 의심한다 */
const CLOSED_PATTERN = /폐업|문을닫|문닫았|영업종료|영업을종료|가게를접|장사를접/;
/** 며칠 안의 글에서 폐업 이야기를 찾을지 / 몇 개 이상이면 폐업으로 볼지 */
const CLOSED_WINDOW_DAYS = 90;
const CLOSED_MIN_POSTS = 2;
/** 최근 한 달 후기가 이만큼 이상이면 "폐업" 글이 있어도 영업 중으로 본다 (다른 지점 폐업·"폐업 위기" 같은 글이 섞이므로) */
const OPEN_IF_RECENT = 5;

async function recentMentions(place: Place, areaWords: string[]): Promise<{ recent: number; isNew: boolean; closed: boolean } | null> {
  const { brand, location } = splitPlaceName(place, areaWords);
  // 이름이 위치 단어뿐이면("청사포역") 그 동네 글과 가게 글을 구분할 수 없어 세지 않는다
  if (brand.length === 0) return null;
  const { items, total } = await hubSearch<NaverBlogItem>(
    "blog",
    { query: placeQuery(place.name, place.address), display: String(MENTION_SCAN), sort: "date" },
    MENTION_REVALIDATE,
  );
  // 브랜드 이름이 짧으면("어니언", "광야") 동네 이름이 함께 나온 글만 센다.
  // 동네 이름 = 가게 이름 속 위치 단어("성수") + 주소의 동·구 + 사용자가 고른 지역 이름("홍대", "연남")
  const hints = [...location, ...areaWords, ...areaHints(place.address).map((h) => normalize(h).replace(LOCATION_SUFFIX, ""))].filter(
    (h) => h.length >= 2,
  );
  const needHint = brand.join("").length <= 3 && hints.length > 0;
  const cutoff = Date.now() - RECENT_DAYS * DAY_MS;
  const dated = items.map((p) => ({ p, at: postDateMs(p.postdate) }));
  const inWindow = dated.filter((d) => d.at >= cutoff);
  const matched = inWindow.filter(({ p }) => {
    const text = normalize(cleanText(`${p.title} ${p.description}`));
    // 브랜드 단어가 모두 나와야 그 가게 글로 본다 ("성수 베이킹 스튜디오"면 "베이킹"+"스튜디오", "성수"만 나온 동네 글은 제외)
    return brand.every((t) => text.includes(t)) && (!needHint || hints.some((h) => text.includes(h)));
  }).length;

  let recent = matched;
  // 최신 100개가 전부 30일 안이면 실제로는 더 많다 → 그 100개가 걸친 기간으로 한 달치를 어림잡는다
  // (예: 100개가 10일 사이 → 한 달 약 300개). 인기 많은 곳끼리도 순서가 갈리도록
  if (items.length >= MENTION_SCAN && inWindow.length === items.length) {
    const oldest = Math.min(...dated.map((d) => d.at));
    const spanDays = Math.max(1, (Date.now() - oldest) / DAY_MS);
    recent = Math.round((matched * RECENT_DAYS) / spanDays);
  }
  const isNew = total < MENTION_SCAN && recent >= 8 && recent >= total * 0.6;

  // 폐업 의심: 최근 3개월 글 중 가게 이름과 "폐업·영업 종료"가 함께 나온 글이 2개 이상이고, 최근 한 달 후기도 거의 없을 때
  const closedCutoff = Date.now() - CLOSED_WINDOW_DAYS * DAY_MS;
  const closedPosts = dated.filter(({ p, at }) => {
    if (at < closedCutoff) return false;
    const text = normalize(cleanText(`${p.title} ${p.description}`));
    return brand.every((t) => text.includes(t)) && CLOSED_PATTERN.test(text);
  }).length;
  return { recent, isNew, closed: closedPosts >= CLOSED_MIN_POSTS && recent < OPEN_IF_RECENT };
}

/**
 * 최근 30일 후기가 많은 순으로 다시 정렬한다 (같으면 원래 순서 = 누적 리뷰 많은 순).
 * 누적 리뷰 순만 쓰면 몇 년 전부터 유명한 곳이 늘 위에 있어서, "요즘 많이 가는 곳"을 위로 올리려는 것.
 * 후기 세기에 실패한 곳(네이버 오류)은 맨 뒤로 보낸다.
 */
/**
 * 종합 순위 가중치 (합 1).
 * - blog: 최근 한 달 블로그 후기 수 (요즘 실제로 가는 곳)
 * - search: 최근 한 달 네이버 검색량 (데이터랩, 홈 인기 장소에서만)
 * - review: 네이버 지도 리뷰 수 순위 (지역 검색 "리뷰 많은 순" 결과에서의 위치 = 누적 인기)
 * 네이버 지도는 별점이 없어(키워드 리뷰만 공개) 평점은 반영할 수 없다.
 */
const WEIGHTS = { blog: 0.45, search: 0.35, review: 0.2 };
const WEIGHTS_NO_SEARCH = { blog: 0.7, search: 0, review: 0.3 };
/** 검색량 상위 이 비율 안이면 카드에 "검색 많은 곳" 표시 */
const SEARCH_HOT_PERCENTILE = 0.75;

/** 값마다 "몇 %의 다른 값보다 큰가" (0~1, 같으면 절반씩) */
function percentiles(values: number[]) {
  return values.map((v) => {
    if (values.length <= 1) return 1;
    const below = values.filter((x) => x < v).length;
    const same = values.filter((x) => x === v).length - 1;
    return (below + same / 2) / (values.length - 1);
  });
}

async function rankByRecentMentions<T extends Place>(places: T[], areaWords: string[], withSearch = false): Promise<T[]> {
  const scored: (T & { recentPosts?: number; isNewHot?: boolean; searchHot?: boolean })[] = [];
  // 검색량은 블로그 세기와 동시에 받는다 (데이터랩은 4곳씩 묶어 한 번)
  const volumesPromise = withSearch ? placeSearchVolumes(places.map((p) => p.name)).catch(() => new Map<string, number>()) : null;
  for (let i = 0; i < places.length; i += MENTION_CONCURRENCY) {
    const batch = places.slice(i, i + MENTION_CONCURRENCY);
    const results = await Promise.allSettled(batch.map((p) => recentMentions(p, areaWords)));
    batch.forEach((p, j) => {
      const r = results[j];
      // 폐업 의심 가게는 목록에서 뺀다
      if (r.status === "fulfilled" && r.value?.closed) return;
      scored.push(r.status === "fulfilled" && r.value ? { ...p, recentPosts: r.value.recent, isNewHot: r.value.isNew } : p);
    });
  }
  const volumes = (await volumesPromise) ?? new Map<string, number>();
  const hasSearch = volumes.size > 0;
  const w = hasSearch ? WEIGHTS : WEIGHTS_NO_SEARCH;

  // 원래 순서 = 리뷰 많은 순 검색 결과가 앞 (searchPopular)
  const rank = new Map(places.map((p, i) => [p.id, i]));
  const blog = percentiles(scored.map((p) => p.recentPosts ?? -1));
  const search = percentiles(scored.map((p) => volumes.get(p.name) ?? 0));
  const review = percentiles(scored.map((p) => -rank.get(p.id)!));
  const score = new Map(scored.map((p, i) => [p.id, w.blog * blog[i] + w.search * search[i] + w.review * review[i]]));

  if (hasSearch) {
    scored.forEach((p, i) => {
      if ((volumes.get(p.name) ?? 0) > 0 && search[i] >= SEARCH_HOT_PERCENTILE) p.searchHot = true;
    });
  }
  return scored.sort((a, b) => score.get(b.id)! - score.get(a.id)! || rank.get(a.id)! - rank.get(b.id)!);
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
  // 햄버거·패스트푸드 체인은 "요즘 뜨는" 데이트 장소로 보여주지 않는다
  if (/햄버거|패스트푸드/.test(place.category)) return false;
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

/** 이만큼(최근 3일이 지난 3주 같은 요일의 1.5배) 이상 검색이 늘었으면 "요즘 뜨는"을 붙인다 */
const HOT_GROWTH = 1.5;

/**
 * 추천 이유 배지: "🔥 요즘 뜨는 딸기 디저트" / "🔥 베이글 맛집".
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
/**
 * "최근 한 달 후기 수"(인기 순위 다시 매기기) 블로그 검색 보관 기간. 한 달 치를 세는 거라 며칠 차이는 순위에 영향이 작다
 * (모든 가게가 똑같이 며칠 전 기준이라 순서는 거의 그대로).
 * (1일 → 3일 → 7일. 동네 페이지마다 블로그 검색 48회라 11/24에도 하루 검색의 3분의 1이 여기였다)
 */
const MENTION_REVALIDATE = 7 * DAY_SECONDS;
/** 장소·풍경 사진 검색 보관 기간. 가게 사진은 거의 안 바뀐다 (예전 1일) */
const PHOTO_REVALIDATE = 7 * DAY_SECONDS;

/** 가게 이름에서 근거 확인에 쓸 고유한 단어 ("코트야드 메리어트 서울 명동 모모카페" → 코트야드, 메리어트, 모모카페) */
const GENERIC_NAME_WORDS = /^(서울|카페|본점|호텔|뷔페|레스토랑|베이커리|다이닝|라운지|디저트|맛집|식당|키친|하우스)$/;
function nameTokens(place: Place) {
  const regionWords = new Set(areaHints(place.address));
  return place.name
    .split(/\s+/)
    // 지점 이름(역삼점·강남역)은 빼되 "롯데백화점"·"신세계백화점"은 지점이 아니라 상호다
    // (예전엔 "…백화점"까지 빠져서 "롯데백화점 본점"은 낱말이 하나도 남지 않아 블로그 근거를 늘 못 찾았다)
    .filter((t) => t.length >= 2 && !GENERIC_NAME_WORDS.test(t) && !regionWords.has(t) && (!/(점|역)$/.test(t) || /백화점$/.test(t)))
    .map(normalize);
}

/**
 * 이 가게가 정말 이 트렌드(메뉴)와 관련 있는지:
 * 1) 가게 이름·업종에 키워드가 있으면 바로 통과 ("OO베이글" ↔ 베이글)
 * 2) 아니면 "가게 이름 + 키워드" 블로그 글 중 둘을 함께 언급한 글이 EVIDENCE_MIN_POSTS개 이상이어야 통과
 *    (그냥 카페인 곳이 "딸기 디저트" 검색에 섞여 나오는 경우를 거른다)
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

/** 시즌 명소 하나를 찾을 때 블로그 근거를 확인해 볼 최대 장소 수 */
const SEASONAL_MAX_CHECKS = 10;

/**
 * 시즌 명소(크리스마스 트리·일루미네이션 등): "지역 + 검색어"로 찾은 곳 중
 * 블로그에 "장소 이름 + 시즌 키워드"가 함께 나온 곳만 검색 순위대로 max곳.
 * (이름에 "크리스마스"가 들어간 소품 가게처럼 시즌과 상관없는 곳을 거른다)
 */
export async function searchSeasonalSpots(
  query: AreaQuery,
  keywords: string[],
  evidence: Trend,
  max: number,
  accept: (place: Place) => boolean = (p) => isRelevantPlace(p.category),
  revalidate = DAY_SECONDS,
) {
  const hint = areaHints(query.area)[0];
  const lists = await runQueries(queryJobs(keywords.map((k) => (hint ? `${hint} ${k}` : k))), revalidate);
  const candidates = limitPerBrand(withinArea(interleave(lists.map((l) => l.places)), query).filter(accept));
  const picked: (Place & { distance: number })[] = [];
  for (const place of candidates.slice(0, SEASONAL_MAX_CHECKS)) {
    if (await hasTrendEvidence(place, evidence).catch(() => false)) picked.push(place);
    if (picked.length >= max) break;
  }
  return picked;
}

export async function searchTrending(
  trends: (Trend & { growth?: number | null })[],
  query: AreaQuery,
  limit = 12,
  /** 지역 검색 결과 보관 시간(초) */
  revalidate = DEFAULT_REVALIDATE,
) {
  const hint = areaHints(query.area)[0];
  // 트렌드마다 "지역 + 키워드"와 "키워드"(전국 대표 매장 중 이 지역에 있는 곳) 두 번 검색
  const jobs = trends.flatMap((t) => [...(hint ? [`${hint} ${t.keyword}`] : []), t.keyword].map((q) => ({ query: q, sort: "random" as const, trend: t })));
  const lists = await runQueries(jobs, revalidate);

  const perTrend = await Promise.all(trends.map(async (trend) => {
    const candidates = dedupe(lists.filter((l) => l.job.trend === trend).flatMap((l) => l.places))
      .filter((p) => isRelevantPlace(p.category))
      .filter((p) => {
        if (trend.match) return normalize(p.name).includes(normalize(trend.match));
        if (trend.categoryId) return isRelevantPlace(p.category, trend.categoryId, p);
        // 블로그에서 자동으로 찾은 키워드: 카페·식당·바 업종만 (이름에 키워드가 있어도 "알고코딩학원" 같은 곳은 제외)
        // 체인·몰 안 매장도 뺀다 (자동 유행어 "스타벅스"·"두쫀쿠"를 파는 체인점이 요즘 뜨는 곳에 오르지 않게)
        return isFoodPlace(p) && isDateDestination(p);
      });
    const nearest = limitPerBrand(withinArea(candidates, query).sort((a, b) => a.distance - b.distance));
    const badge = trendBadge(trend);
    // 브랜드(한정선 등)는 매장 이름으로 이미 확인됨
    if (trend.match) return nearest.slice(0, 1).map((p) => ({ ...p, badge }));
    // 메뉴 유행(딸기 디저트·소금빵 등)과 자동 후보는 근거가 있는 곳만. 애매하면 이 키워드에서 뺀다
    const picked = await pickWithEvidence(nearest, trend, MAX_PER_MENU_TREND);
    // 메뉴 유행은 카드 사진도 그 메뉴로 (딸기 디저트 배지에 셀카·외관 대신 딸기 디저트 사진)
    return picked.map((p) => ({ ...p, badge, trendKeyword: trend.keyword }));
  }));

  return limitPerBrand(interleave(perTrend)).slice(0, limit);
}

/** 같은 이름의 다른 지점과 섞이지 않도록 "장소명 + 동네"로 검색한다 */
function placeQuery(name: string, address: string) {
  const hint = areaHints(address)[0];
  return hint && !name.includes(hint) ? `${name} ${hint}` : name;
}

/** 장소 사진 (이미지 검색 상위 결과). 하루 캐시 */
/** 사진으로 쓸 장 수 / 고를 후보 수 */
const PHOTO_COUNT = 6;
const PHOTO_CANDIDATES = "20";

/** 너무 작거나 지나치게 가로·세로로 긴 이미지(배너·글자 캡처)는 뺀다 */
function isPhotoShape(item: NaverImageItem) {
  const w = Number(item.sizewidth);
  const h = Number(item.sizeheight);
  if (!w || !h) return true; // 크기 정보가 없으면 판단 보류
  return w >= 300 && h >= 300 && w / h <= 1.9 && w / h >= 0.55;
}

/**
 * 세로로 긴 사진(휴대폰 세로 촬영)은 손님·인물 사진인 경우가 많고 가로 카드에서 많이 잘린다.
 * 가로·정사각형 사진을 앞에 두고, 같은 모양끼리는 검색 순서를 유지한다.
 */
function isPortrait(item: NaverImageItem) {
  const w = Number(item.sizewidth);
  const h = Number(item.sizeheight);
  return Boolean(w && h) && h > w * 1.1;
}

/**
 * 사진 출처 믿을 만한 순서.
 * 0: 가게가 네이버 플레이스에 올린 사진 / 1: 네이버 블로그·클립 후기 / 2: 네이버 모먼트·그 밖의 사이트
 * 맛집 모음·쿠폰 사이트는 다른 가게 사진이 붙어 있는 경우가 있어 맨 뒤로 보낸다 (예: 카페에 백반 사진).
 */
function photoSourceRank(link: string) {
  let host = "";
  try {
    host = new URL(link).hostname;
  } catch {
    return 2;
  }
  if (/^(ldb|naverbooking)-phinf\.pstatic\.net$/.test(host)) return 0;
  // 네이버 모먼트(개인 일상 기록)는 셀카·인물 사진이 대부분이다. 검색 썸네일 주소(src=…) 안에 들어 있기도 하다
  if (/moment-phinf/.test(link)) return 2;
  if (host.endsWith(".pstatic.net")) return 1;
  return 2;
}

/**
 * 사진 검색용 지역 이름. 도로명("사림로")은 사진 제목에 거의 안 나와서 결과가 비므로
 * 시 이름("창원")이나 구·군("마포구", "가평군")처럼 큰 지명을 붙인다.
 */
function photoAreaHint(address: string) {
  const tokens = address.split(/\s+/);
  const city = tokens.find((t) => /^[가-힣]{2,}시$/.test(t) && !/(특별|광역|자치)/.test(t));
  if (city) return city.replace(/시$/, "");
  return tokens.find((t) => /^[가-힣]+(구|군)$/.test(t));
}

/** 맞는 사진이 이보다 적으면 가게 이름만으로 한 번 더 찾는다 */
const PHOTO_RETRY_BELOW = 3;

/**
 * 장소 사진: 이미지 검색 후보 20장 중 "제목에 가게 이름(브랜드 부분)이 들어간" 정상 모양 사진만 쓴다.
 * 가게가 직접 올린 사진 → 블로그 후기 → 그 밖의 사이트 순, 같은 출처끼리는 가로 사진 먼저.
 * 맞는 사진이 하나도 없으면 엉뚱한 사진 대신 빈 목록 → 화면엔 업종 아이콘이 나온다.
 */
export async function searchPlacePhotos(name: string, address: string, keyword?: string): Promise<PlacePhoto[]> {
  const hint = photoAreaHint(address);
  const query = hint && !name.includes(hint) ? `${name} ${hint}` : name;
  const { brand } = splitPlaceName({ id: "", name, address, category: "", lat: 0, lng: 0 }, []);
  const words = brand.length > 0 ? brand : [normalize(name)];
  const matches = (i: NaverImageItem) => isPhotoShape(i) && words.every((w) => normalize(cleanText(i.title)).includes(w));
  const bySource = (a: NaverImageItem, b: NaverImageItem) =>
    photoSourceRank(a.link) - photoSourceRank(b.link) || Number(isPortrait(a)) - Number(isPortrait(b));

  const [general, menu] = await Promise.all([
    hubGet<NaverImageItem>("image", { query, display: PHOTO_CANDIDATES, sort: "sim" }, PHOTO_REVALIDATE),
    keyword ? searchMenuPhotos(name, keyword, matches) : Promise.resolve([]),
  ]);
  const items = general.filter(matches);
  // 네이버는 부를 때마다 후보 20장을 조금씩 다르게 준다. 맞는 사진이 적거나 가게가 직접 올린 사진이 하나도 없으면
  // (블로그 셀카가 첫 장이 되기 쉽다) 이름만으로 한 번 더 찾는다
  const needsMore = items.length < PHOTO_RETRY_BELOW || !items.some((i) => photoSourceRank(i.link) === 0);
  if (needsMore && query !== name) {
    // 이름만으로 찾으면 같은 이름의 다른 것(벨기에 "브뤼셀" 여행 사진 등)이 섞이므로,
    // 플레이스 사진 중 제목이 가게 이름과 똑같은 것만 더한다
    const exact = normalize(name);
    const seen = new Set(items.map((i) => i.link));
    const extra = await hubGet<NaverImageItem>("image", { query: name, display: PHOTO_CANDIDATES, sort: "sim" }, PHOTO_REVALIDATE);
    items.push(...extra.filter((i) => !seen.has(i.link) && photoSourceRank(i.link) === 0 && normalize(cleanText(i.title)) === exact && isPhotoShape(i)));
  }
  // 요즘 뜨는 메뉴 사진을 앞에 (최대 MENU_PHOTO_COUNT장), 나머지는 출처 순
  const front = menu.sort(bySource).slice(0, MENU_PHOTO_COUNT);
  const frontLinks = new Set(front.map((i) => i.link));
  return [...front, ...items.filter((i) => !frontLinks.has(i.link)).sort(bySource)]
    .slice(0, PHOTO_COUNT)
    .map((i) => ({ thumbnail: i.thumbnail, url: i.link }));
}

/** 카드 앞쪽에 둘 메뉴 사진 수 */
const MENU_PHOTO_COUNT = 3;

/**
 * "가게 이름 + 유행 메뉴"로 찾은 사진 중, 제목에 가게 이름과 메뉴의 핵심 단어("딸기 디저트" → 딸기)가 함께 있는 것.
 * 가게가 직접 올린 사진은 제목이 가게 이름뿐이라 여기엔 블로그 후기 사진이 주로 걸린다.
 */
async function searchMenuPhotos(name: string, keyword: string, matches: (i: NaverImageItem) => boolean) {
  const core = normalize(keyword.split(/\s+/)[0] ?? keyword);
  if (core.length < 2) return [];
  const items = await hubGet<NaverImageItem>("image", { query: `${name} ${keyword}`, display: PHOTO_CANDIDATES, sort: "sim" }, PHOTO_REVALIDATE);
  return items.filter((i) => matches(i) && normalize(cleanText(i.title)).includes(core));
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

/**
 * 장소가 아닌 풍경 사진 몇 장 ("가평 글램핑" 같은 지역 대표 사진용). 가로 사진 먼저, 배너·글자 캡처 모양은 뺀다.
 * 하루 캐시라 같은 검색어는 하루 한 번만 네이버를 부른다
 */
export async function searchScenePhotos(
  query: string,
  max = 3,
  {
    bySource = true,
    accept,
  }: {
    bySource?: boolean;
    /** 사진 제목·원본 주소로 고르기 (예: 크리스마스 명소는 제목에 명소 이름과 "크리스마스·트리" 같은 말이 있는 것만) */
    accept?: (title: string, link: string) => boolean;
  } = {},
): Promise<PlacePhoto[]> {
  const items = await hubGet<NaverImageItem>("image", { query, display: PHOTO_CANDIDATES, sort: "sim" }, PHOTO_REVALIDATE);
  return items
    .filter((i) => isPhotoShape(i) && (!accept || accept(cleanText(i.title), i.link)))
    // bySource=false: 네이버 정확도 순서를 그대로 둔다 ("신세계 본점 크리스마스"는 정확도 1위가 미디어 파사드인데, 출처 순으로 바꾸면 매장 안 사진이 앞에 온다)
    .sort((a, b) => Number(isPortrait(a)) - Number(isPortrait(b)) || (bySource ? photoSourceRank(a.link) - photoSourceRank(b.link) : 0))
    .slice(0, max)
    .map((i) => ({ thumbnail: i.thumbnail, url: i.link }));
}
