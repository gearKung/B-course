import "server-only";
import { unstable_cache } from "next/cache";
import { TRENDING_SLOTS, TRENDS, type RankedTrend, type Trend } from "@/lib/course/trends";
import { isFoodTerm } from "@/lib/naver-local";
import { discoverTrendTerms, type DiscoveredTerm } from "@/lib/trend-discovery";

/**
 * "요즘 뜨는" 순위: 운영자 후보(lib/course/trends.ts) + 최신 블로그 글에서 자동으로 찾은 후보(lib/trend-discovery.ts)를
 * 네이버 데이터랩 검색어 트렌드로 검증해 많이 오른 순으로 고른다.
 *
 * growth = 최근 7일 평균 검색량 ÷ 직전 21일 평균 검색량.
 * 데이터랩 값은 요청 안에서 최댓값을 100으로 둔 상대값이라 요청(5개 묶음)끼리는 크기를 비교할 수 없지만,
 * growth는 같은 키워드의 기간 비교라 묶음이 달라도 비교할 수 있다.
 *
 * - 운영자 후보: 최근 1주 검색이 있으면 순위에 오른다
 * - 자동 후보: 실제로 검색량이 오른 것(growth ≥ BLOG_MIN_GROWTH)만. 블로그에서 잘못 뽑힌 단어를 걸러내는 장치
 *
 * 하루 한 번만 계산한다 (블로그 검색 11회 + 데이터랩 최대 5회/일).
 * NAVER API HUB 애플리케이션에 "검색어 트렌드" API가 추가돼 있어야 하며, 실패하면 운영자 후보 순서대로 보여준다.
 */
const TREND_URL = "https://naverapihub.apigw.ntruss.com/search-trend/v1/search";
const DAY = 86400;
/** 데이터랩 한 요청에 넣을 수 있는 주제어 묶음 수 */
const GROUPS_PER_REQUEST = 5;
const RECENT_DAYS = 7;
const BASE_DAYS = 21;
/** 자동 후보가 순위에 오르려면 최근 1주 검색량이 직전 3주보다 이만큼 늘어야 한다 */
const BLOG_MIN_GROWTH = 1.2;
/** 실패 후 이 시간 동안은 다시 부르지 않는다 (키 미설정 등으로 매 요청마다 실패 호출하지 않도록) */
const FAILURE_BACKOFF_MS = 60 * 60 * 1000;

type TrendResponse = { results?: { title: string; data: { period: string; ratio: number }[] }[] };

/** 한국 시간 기준 n일 전 날짜 "YYYY-MM-DD" */
function kstDate(daysAgo: number) {
  return new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
}

async function fetchRatios(trends: Trend[], startDate: string, endDate: string) {
  const clientId = process.env.NAVER_API_HUB_CLIENT_ID;
  const clientSecret = process.env.NAVER_API_HUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("NAVER API HUB 키가 없습니다");

  const res = await fetch(TREND_URL, {
    method: "POST",
    headers: { "X-NCP-APIGW-API-KEY-ID": clientId, "X-NCP-APIGW-API-KEY": clientSecret, "Content-Type": "application/json" },
    body: JSON.stringify({
      startDate,
      endDate,
      timeUnit: "date",
      keywordGroups: trends.map((t) => ({ groupName: t.keyword, keywords: t.searchTerms ?? [t.keyword] })),
    }),
    cache: "no-store", // 결과 캐시는 unstable_cache가 하루 단위로 맡는다
  });
  if (!res.ok) throw new Error(`데이터랩 검색어 트렌드 오류 (${res.status})`);
  return ((await res.json()) as TrendResponse).results ?? [];
}

/** 날짜별 값에서 최근 7일 / 직전 21일 평균 비교. 데이터랩은 검색량이 0인 날을 빼고 주므로 없는 날은 0 */
function growthOf(data: { period: string; ratio: number }[], dates: string[]) {
  const byDate = new Map(data.map((d) => [d.period, d.ratio]));
  const values = dates.map((d) => byDate.get(d) ?? 0);
  const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const base = avg(values.slice(0, BASE_DAYS));
  const recent = avg(values.slice(BASE_DAYS));
  // 직전 3주에 검색이 전혀 없던 말은 순위에서 뺀다.
  // 실제 유행어(빼빼로데이 등)는 직전에도 검색이 있었고, 0에서 갑자기 생기는 건 대부분
  // 블로그에서 잘못 뽑힌 말("생긴" 등)이 우연히 잡힌 경우라 최대 점수로 올라오는 걸 막는다.
  if (recent === 0 || base === 0) return 0;
  return Math.min(5, recent / base);
}

/** 지역 검색으로 먹거리 키워드인지 확인할 때 한 번에 보내는 요청 수 */
const FOOD_CHECK_CONCURRENCY = 5;

/**
 * 자동 후보 중 실제로 매장에 쓸 수 있는 것만 Trend로 만든다.
 * - 운영자 후보와 겹치면 뺀다 ("두쫀쿠"가 이미 있으면 자동 후보 불필요)
 * - 지역 검색 결과가 카페·식당·바가 아니면 뺀다 ("알고", "없이" 같은 일반 단어 → 학원·잡다한 업종)
 * 확인 결과는 term.food에 남겨 /api/trends에서 볼 수 있게 한다.
 */
async function blogTrends(terms: DiscoveredTerm[]): Promise<Trend[]> {
  const manual = TRENDS.flatMap((t) => [t.keyword, ...(t.searchTerms ?? [])]);
  const fresh = terms.filter(({ term }) => !manual.some((m) => m.includes(term) || term.includes(m)));
  for (let i = 0; i < fresh.length; i += FOOD_CHECK_CONCURRENCY) {
    const batch = fresh.slice(i, i + FOOD_CHECK_CONCURRENCY);
    const checks = await Promise.allSettled(batch.map((t) => isFoodTerm(t.term, DAY)));
    batch.forEach((t, j) => {
      const r = checks[j];
      t.food = r.status === "fulfilled" ? r.value : false;
    });
  }
  return fresh.filter((t) => t.food).map(({ term }) => ({ keyword: term, label: `${term} 요즘 화제`, source: "blog" as const }));
}

export type TrendReport = {
  updatedAt: string;
  /** 순위에 오른 트렌드 (많이 오른 순, 전체) */
  ranked: RankedTrend[];
  /** 블로그에서 자동으로 찾은 후보와 점수 (튜닝용) */
  discovered: DiscoveredTerm[];
  discoveryError: string | null;
};

async function buildReport(): Promise<TrendReport> {
  let discovered: DiscoveredTerm[] = [];
  let discoveryError: string | null = null;
  try {
    discovered = await discoverTrendTerms(DAY);
  } catch (err) {
    // 자동 수집이 실패해도 운영자 후보로는 순위를 낸다
    discoveryError = err instanceof Error ? err.message : String(err);
  }

  const candidates: Trend[] = [...TRENDS.map((t) => ({ ...t, source: "manual" as const })), ...(await blogTrends(discovered))];

  const totalDays = BASE_DAYS + RECENT_DAYS;
  // 어제까지 28일 (오늘 데이터는 아직 다 쌓이지 않음)
  const dates = Array.from({ length: totalDays }, (_, i) => kstDate(totalDays - i));
  const growth = new Map<string, number>();
  for (let i = 0; i < candidates.length; i += GROUPS_PER_REQUEST) {
    const batch = candidates.slice(i, i + GROUPS_PER_REQUEST);
    for (const result of await fetchRatios(batch, dates[0], dates[dates.length - 1])) {
      growth.set(result.title, growthOf(result.data, dates));
    }
  }

  const ranked = candidates
    .map((t) => ({ ...t, growth: growth.get(t.keyword) ?? 0 }))
    .filter((t) => (t.source === "blog" ? t.growth >= BLOG_MIN_GROWTH : t.growth > 0))
    .sort((a, b) => b.growth - a.growth);

  return { updatedAt: new Date().toISOString(), ranked, discovered, discoveryError };
}

// 계산 규칙을 바꾸면 키 버전을 올린다 (배포 즉시 새 규칙으로 다시 계산)
const cachedReport = unstable_cache(buildReport, ["trend-report-v6"], { revalidate: DAY });

let lastFailure = 0;

function fallbackTrends(): RankedTrend[] {
  return TRENDS.slice(0, TRENDING_SLOTS).map((t) => ({ ...t, source: "manual", growth: null }));
}

/** 오늘의 트렌드 계산 결과 (/api/trends 확인용). 데이터랩을 못 쓰면 null */
export async function getTrendReport(): Promise<TrendReport | null> {
  if (Date.now() - lastFailure < FAILURE_BACKOFF_MS) return null;
  try {
    return await cachedReport();
  } catch (err) {
    lastFailure = Date.now();
    console.warn("[trend-ranking] 데이터랩 순위 계산 실패, 기본 순서 사용:", err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * 많이 오른 순으로 고르되, 서로 포함하는 키워드는 하나만 ("과일찹쌀떡"과 "찹쌀떡"이 둘 다 같은 한정선 매장을 데려오지 않게).
 * 먼저(=더 많이 오른) 뽑힌 쪽을 남긴다.
 */
export function pickDistinct(ranked: RankedTrend[]) {
  const picked: RankedTrend[] = [];
  for (const t of ranked) {
    if (picked.some((p) => p.keyword.includes(t.keyword) || t.keyword.includes(p.keyword))) continue;
    picked.push(t);
    if (picked.length >= TRENDING_SLOTS) break;
  }
  return picked;
}

/** "요즘 뜨는" 탭에 쓸 트렌드 (많이 오른 순 TRENDING_SLOTS개). 데이터랩을 못 쓰면 운영자 후보 순서대로 */
export async function getRankedTrends(): Promise<RankedTrend[]> {
  const report = await getTrendReport();
  return report && report.ranked.length > 0 ? pickDistinct(report.ranked) : fallbackTrends();
}
