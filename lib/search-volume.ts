import "server-only";
import { unstable_cache } from "next/cache";

/**
 * 장소 이름의 최근 30일 네이버 검색량 (데이터랩 검색어 트렌드).
 *
 * 데이터랩은 한 요청 안에서 가장 많이 검색된 말을 100으로 둔 상대값만 준다.
 * 그래서 매 요청에 같은 기준어(ANCHOR)를 함께 넣고 "장소 합계 ÷ 기준어 합계"로 바꾸면
 * 요청이 달라도 서로 비교할 수 있다. (1.0 = 기준어만큼 검색됨)
 *
 * 데이터랩은 하루 호출 한도가 작아(검색 API와 별도) 홈 인기 장소에서만 쓰고, 묶음 결과를 사흘 캐시한다.
 * 실패하거나 한도를 넘으면 검색량 없이 순위를 매긴다 (값 없음 = 0 취급이 아니라 "모름").
 */

const TREND_URL = "https://naverapihub.apigw.ntruss.com/search-trend/v1/search";
/** 기준어: 꾸준히 검색되는 중간 크기 가게 (너무 크면 작은 가게 값이 0으로 뭉개진다) */
const ANCHOR = "카페 어니언";
/** 한 요청 최대 5묶음 = 기준어 1 + 장소 4 */
const NAMES_PER_REQUEST = 4;
const DAYS = 30;
const CACHE_SECONDS = 3 * 86400;
/** 서버 하나가 하루에 부를 데이터랩 최대 횟수 (요즘 뜨는 트렌드 계산 몫을 남겨 둔다) */
const DAILY_CAP = 600;
const FAILURE_BACKOFF_MS = 60 * 60 * 1000;

let used = { day: "", count: 0 };
let failedAt = 0;

function kstDate(daysAgo: number) {
  return new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
}

class QuotaExceeded extends Error {}

/** 실제로 데이터랩을 부를 때만 센다 (캐시에서 꺼낼 땐 fetchBatch가 실행되지 않는다) */
function takeQuota() {
  const today = kstDate(0);
  if (used.day !== today) used = { day: today, count: 0 };
  if (used.count >= DAILY_CAP || Date.now() - failedAt < FAILURE_BACKOFF_MS) throw new QuotaExceeded("데이터랩 오늘 사용량을 다 썼어요");
  used.count += 1;
}

type TrendResponse = { results?: { title: string; data: { ratio: number }[] }[] };

/** 이름 4개 이하 묶음 → { 이름: 기준어 대비 검색량 } */
async function fetchBatch(names: string[]): Promise<Record<string, number>> {
  const clientId = process.env.NAVER_API_HUB_CLIENT_ID;
  const clientSecret = process.env.NAVER_API_HUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("NAVER API HUB 키가 없습니다");
  takeQuota(); // 넘으면 오류 → 캐시에 남지 않고 이번엔 검색량 없이 순위를 매긴다
  const groups = [ANCHOR, ...names].map((n) => ({
    groupName: n,
    // 띄어쓰기 없이 치는 경우도 함께 센다 ("베통 성수" + "베통성수")
    keywords: [...new Set([n, n.replace(/\s+/g, "")])],
  }));
  const res = await fetch(TREND_URL, {
    method: "POST",
    headers: { "X-NCP-APIGW-API-KEY-ID": clientId, "X-NCP-APIGW-API-KEY": clientSecret, "Content-Type": "application/json" },
    body: JSON.stringify({ startDate: kstDate(DAYS), endDate: kstDate(1), timeUnit: "date", keywordGroups: groups }),
    cache: "no-store", // 결과 캐시는 unstable_cache가 맡는다
  });
  if (!res.ok) throw new Error(`데이터랩 오류 (${res.status})`);
  const results = ((await res.json()) as TrendResponse).results ?? [];
  const total = (title: string) => results.find((r) => r.title === title)?.data.reduce((s, d) => s + d.ratio, 0) ?? 0;
  const anchor = total(ANCHOR);
  // 기준어가 0이면(데이터 이상) 비교할 수 없으니 버린다
  if (anchor <= 0) throw new Error("데이터랩 기준어 값이 없습니다");
  return Object.fromEntries(names.map((n) => [n, total(n) / anchor]));
}

const cachedBatch = unstable_cache(fetchBatch, ["place-search-volume-v1"], { revalidate: CACHE_SECONDS });

/** 이름별 검색량. 못 구한 이름은 결과에 없다 */
export async function placeSearchVolumes(names: string[]): Promise<Map<string, number>> {
  const unique = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  const out = new Map<string, number>();
  for (let i = 0; i < unique.length; i += NAMES_PER_REQUEST) {
    // 같은 묶음이면 캐시를 다시 쓰도록 정렬해서 넘긴다
    const batch = unique.slice(i, i + NAMES_PER_REQUEST).sort();
    try {
      const values = await cachedBatch(batch);
      for (const [name, value] of Object.entries(values)) out.set(name, value);
    } catch (err) {
      if (!(err instanceof QuotaExceeded)) failedAt = Date.now();
      console.warn("[search-volume]", err instanceof Error ? err.message : err);
      break;
    }
  }
  return out;
}
