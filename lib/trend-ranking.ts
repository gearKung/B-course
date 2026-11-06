import "server-only";
import { unstable_cache } from "next/cache";
import { TRENDING_SLOTS, TRENDS, type RankedTrend, type Trend } from "@/lib/course/trends";

/**
 * 트렌드 후보(lib/course/trends.ts)를 네이버 데이터랩 검색어 트렌드로 순위 매긴다.
 *
 * 최근 7일 평균 검색량 ÷ 직전 21일 평균 검색량 = growth. 많이 오른 순으로 TRENDING_SLOTS개.
 * 데이터랩 값은 요청 안에서 최댓값을 100으로 둔 상대값이라 요청(5개 묶음)끼리는 크기를 비교할 수 없지만,
 * growth는 같은 키워드의 기간 비교라 묶음이 달라도 비교할 수 있다.
 *
 * 하루 한 번만 계산한다 (후보 10개 → 데이터랩 호출 2회/일).
 * NAVER API HUB 애플리케이션에 "검색어 트렌드" API가 추가돼 있어야 하며, 실패하면 후보 순서대로 보여준다.
 */
const TREND_URL = "https://naverapihub.apigw.ntruss.com/search-trend/v1/search";
/** 데이터랩 한 요청에 넣을 수 있는 주제어 묶음 수 */
const GROUPS_PER_REQUEST = 5;
const RECENT_DAYS = 7;
const BASE_DAYS = 21;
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
  if (recent === 0) return 0;
  // 직전엔 거의 없다가 생긴 검색어는 크게 오른 것으로 (상한 5배)
  return base === 0 ? 5 : Math.min(5, recent / base);
}

async function rankTrends(): Promise<RankedTrend[]> {
  const totalDays = BASE_DAYS + RECENT_DAYS;
  // 어제까지 28일 (오늘 데이터는 아직 다 쌓이지 않음)
  const dates = Array.from({ length: totalDays }, (_, i) => kstDate(totalDays - i));
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];

  const growth = new Map<string, number>();
  for (let i = 0; i < TRENDS.length; i += GROUPS_PER_REQUEST) {
    const batch = TRENDS.slice(i, i + GROUPS_PER_REQUEST);
    for (const result of await fetchRatios(batch, startDate, endDate)) {
      growth.set(result.title, growthOf(result.data, dates));
    }
  }

  return TRENDS.map((t) => ({ ...t, growth: growth.get(t.keyword) ?? 0 }))
    .filter((t) => t.growth > 0) // 최근 1주 검색이 없는 후보는 뺀다
    .sort((a, b) => (b.growth ?? 0) - (a.growth ?? 0));
}

const cachedRanking = unstable_cache(rankTrends, ["trend-ranking-v1"], { revalidate: 86400 });

let lastFailure = 0;

/** "요즘 뜨는" 탭에 쓸 트렌드 (많이 오른 순). 데이터랩을 못 쓰면 후보 순서대로 */
export async function getRankedTrends(): Promise<RankedTrend[]> {
  const fallback = TRENDS.slice(0, TRENDING_SLOTS).map((t) => ({ ...t, growth: null }));
  if (Date.now() - lastFailure < FAILURE_BACKOFF_MS) return fallback;
  try {
    const ranked = await cachedRanking();
    return ranked.length > 0 ? ranked.slice(0, TRENDING_SLOTS) : fallback;
  } catch (err) {
    lastFailure = Date.now();
    console.warn("[trend-ranking] 데이터랩 순위 계산 실패, 기본 순서 사용:", err instanceof Error ? err.message : err);
    return fallback;
  }
}
