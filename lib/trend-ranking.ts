import "server-only";
import { durableCache } from "@/lib/durable-cache";
import { TRENDING_SLOTS, TRENDS, type RankedTrend, type Trend } from "@/lib/course/trends";
import { isFoodTerm } from "@/lib/naver-local";
import { discoverTrendTerms, type DiscoveredTerm } from "@/lib/trend-discovery";

/**
 * "요즘 뜨는" 순위: 운영자 후보(lib/course/trends.ts) + 최신 블로그 글에서 자동으로 찾은 후보(lib/trend-discovery.ts)를
 * 네이버 데이터랩 검색어 트렌드로 검증해, 많이 오른 순(+ 검색량이 많을수록 가산, trendScore)으로 고른다.
 *
 * growth = 최근 3일 평균 검색량 ÷ 지난 3주의 같은 요일 3일씩(9일) 평균 검색량.
 * (12/3까지는 최근 7일 ÷ 직전 21일이었는데, 하루가 지나도 7일 중 하루만 바뀌어 며칠씩 같은 순위가 이어졌다.
 *  3일로 줄이면서 요일을 맞췄다: 최근 3일이 금·토·일이면 지난 3주의 금·토·일과 비교. 그냥 직전 기간과 비교하면
 *  디저트·맛집 검색이 많은 주말이 최근 3일에 들어간 날(월·화) 거의 모든 말이 "뜬다"고 잡힌다)
 * 데이터랩 값은 요청 안에서 최댓값을 100으로 둔 상대값이라 요청(5개 묶음)끼리는 크기를 비교할 수 없지만,
 * growth는 같은 키워드의 기간 비교라 묶음이 달라도 비교할 수 있다.
 *
 * - 운영자 후보: 최근 3일 검색이 있으면 순위에 오른다
 * - 자동 후보: 실제로 검색량이 오른 것(growth ≥ BLOG_MIN_GROWTH)만. 블로그에서 잘못 뽑힌 단어를 걸러내는 장치
 *
 * 하루 한 번만 계산한다 (블로그 검색 11회 + 데이터랩 최대 5회/일).
 * NAVER API HUB 애플리케이션에 "검색어 트렌드" API가 추가돼 있어야 하며, 실패하면 운영자 후보 순서대로 보여준다.
 */
const TREND_URL = "https://naverapihub.apigw.ntruss.com/search-trend/v1/search";
const DAY = 86400;
/** 데이터랩 한 요청에 넣을 수 있는 주제어 묶음 수 */
const GROUPS_PER_REQUEST = 5;
/** 최근 며칠을 볼지 (어제까지. 오늘 검색량은 아직 다 쌓이지 않았다) */
const RECENT_DAYS = 3;
/** 비교 기준: 그 전 몇 주의 같은 요일 (주말·평일 차이로 순위가 흔들리지 않게) */
const BASE_WEEKS = 3;
/** 자동 후보가 순위에 오르려면 최근 3일 검색량이 지난 3주 같은 요일보다 이만큼 늘어야 한다 */
const BLOG_MIN_GROWTH = 1.2;
/**
 * 검색량 크기 기준어. 증가율(growth)만 보면 이미 크게 뜬 곳(꾸준히 많이 검색됨)이 "늘지 않았다"고 빠져서,
 * 기준어 대비 검색량(level)도 함께 본다. (1 = 기준어만큼, 파작 ≈ 26, 두쫀쿠 ≈ 70 — 2026-11)
 */
const LEVEL_ANCHOR: Trend = { keyword: "카페 어니언", label: "기준어" };
/** 자동 후보가 늘지 않았어도 이만큼(기준어의 10배) 꾸준히 검색되면 순위에 올린다 */
const STEADY_HOT_LEVEL = 10;
/** 순위 점수: 증가율 × (1 + 검색량 보너스, 최대 2배). 많이 늘수록, 많이 검색될수록 위로 */
const LEVEL_BONUS_CAP = 20;
function trendScore(t: { growth: number; level: number }) {
  return t.growth * (1 + Math.min(t.level, LEVEL_BONUS_CAP) / LEVEL_BONUS_CAP);
}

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

/**
 * 날짜별 값(오래된 날부터)에서 최근 3일 평균 ÷ 지난 3주 같은 요일 3일씩의 평균.
 * 데이터랩은 검색량이 0인 날을 빼고 주므로 없는 날은 0
 */
function growthOf(data: { period: string; ratio: number }[], dates: string[]) {
  const byDate = new Map(data.map((d) => [d.period, d.ratio]));
  const values = dates.map((d) => byDate.get(d) ?? 0);
  const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const recentStart = values.length - RECENT_DAYS;
  const recent = avg(values.slice(recentStart));
  // 1주 전·2주 전·3주 전의 같은 요일 3일씩
  const sameWeekdays = Array.from({ length: BASE_WEEKS }, (_, w) => {
    const start = recentStart - 7 * (w + 1);
    return values.slice(start, start + RECENT_DAYS);
  }).flat();
  const base = avg(sameWeekdays);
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

  const totalDays = 7 * BASE_WEEKS + RECENT_DAYS;
  // 어제까지 24일 (오늘 데이터는 아직 다 쌓이지 않음)
  const dates = Array.from({ length: totalDays }, (_, i) => kstDate(totalDays - i));
  const growth = new Map<string, number>();
  const level = new Map<string, number>();
  // 요청마다 기준어를 함께 넣어 "기준어 대비 검색량(level)"도 구한다 (요청끼리 비교 가능)
  const perRequest = GROUPS_PER_REQUEST - 1;
  for (let i = 0; i < candidates.length; i += perRequest) {
    const batch = candidates.slice(i, i + perRequest);
    const results = await fetchRatios([LEVEL_ANCHOR, ...batch], dates[0], dates[dates.length - 1]);
    const sum = (data: { ratio: number }[]) => data.reduce((s, d) => s + d.ratio, 0);
    const anchor = sum(results.find((r) => r.title === LEVEL_ANCHOR.keyword)?.data ?? []);
    for (const result of results) {
      if (result.title === LEVEL_ANCHOR.keyword) continue;
      growth.set(result.title, growthOf(result.data, dates));
      if (anchor > 0) level.set(result.title, sum(result.data) / anchor);
    }
  }

  const ranked = candidates
    .map((t) => ({ ...t, growth: growth.get(t.keyword) ?? 0, level: level.get(t.keyword) ?? 0 }))
    // 자동 후보: 검색이 늘었거나(유행 시작), 늘진 않아도 꾸준히 아주 많이 검색되는 말(파작처럼 이미 뜬 곳)
    .filter((t) => (t.source === "blog" ? t.growth >= BLOG_MIN_GROWTH || (t.growth > 0 && t.level >= STEADY_HOT_LEVEL) : t.growth > 0))
    .sort((a, b) => trendScore(b) - trendScore(a));

  return { updatedAt: new Date().toISOString(), ranked, discovered, discoveryError };
}

// 계산 규칙을 바꾸면 키 버전을 올린다 (배포 즉시 새 규칙으로 다시 계산)
// v15: 최근 7일 → 최근 3일(지난 3주 같은 요일과 비교) (v14: 체인 이름(스타벅스 등)은 유행어에서 제외)
const cachedReport = durableCache(buildReport, "trend-report-v15", DAY);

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
  const overlaps = (t: RankedTrend) => picked.some((p) => p.keyword.includes(t.keyword) || t.keyword.includes(p.keyword));
  // 1) 많이 오르는 유행 (점수순)
  for (const t of ranked) {
    if (picked.length >= TRENDING_SLOTS - STEADY_BRAND_SLOTS) break;
    if (!overlaps(t)) picked.push(t);
  }
  // 2) 남은 자리: 이미 크게 떠서 증가율은 낮아도 꾸준히 많이 찾는 가게 브랜드 (파작·한정선 등) → 검색량 순
  const brands = ranked.filter((t) => t.match && !picked.includes(t)).sort((a, b) => (b.level ?? 0) - (a.level ?? 0));
  for (const t of [...brands, ...ranked]) {
    if (picked.length >= TRENDING_SLOTS) break;
    if (!picked.includes(t) && !overlaps(t)) picked.push(t);
  }
  return picked;
}

/** "요즘 뜨는" 자리 중 꾸준히 인기인 브랜드 몫 */
const STEADY_BRAND_SLOTS = 3;

/** "요즘 뜨는" 탭에 쓸 트렌드 (많이 오른 순 TRENDING_SLOTS개). 데이터랩을 못 쓰면 운영자 후보 순서대로 */
export async function getRankedTrends(): Promise<RankedTrend[]> {
  const report = await getTrendReport();
  return report && report.ranked.length > 0 ? pickDistinct(report.ranked) : fallbackTrends();
}
