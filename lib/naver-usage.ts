import { after } from "next/server";

/**
 * 네이버 검색(API HUB) 사용량 기록: 하루 한도(25,000회)를 어느 기능이 쓰는지 날짜별·기능별로 센다. 결과는 /api/usage.
 *
 * - instrumentation.ts가 서버가 켜질 때 fetch를 한 겹 감싼다. Next.js는 그 뒤에 자기 fetch(저장된 결과 재사용)로 다시 감싸므로,
 *   여기까지 내려오는 건 실제로 네이버에 나간 호출뿐이다 (저장된 결과를 다시 쓴 건 세지 않는다 → 네이버 화면 숫자와 비교할 수 있다).
 * - 기능은 Next.js가 지금 그리는 페이지·API 주소(예: /area/[province]/[spot], /api/places/photos)로 나눈다.
 * - 검색 한 번마다 저장하면 저장소 요청이 너무 많아서, 페이지 하나·요청 하나 단위로 모았다가 응답을 보낸 뒤(after) 한 번에 더한다.
 * - 실제 사이트(VERCEL_ENV=production)에서만 저장한다. 로컬에선 NAVER_USAGE_DEBUG=1일 때만 서버 메모리에 모아 /api/usage로 시험한다.
 * - 기록이 실패해도 검색·페이지에는 영향이 없게 모든 오류를 삼킨다.
 */

const NAVER_HOST = "naverapihub.apigw.ntruss.com";
/** 저장 기간 */
const KEEP_DAYS = 14;
const KEY_PREFIX = "naver:usage:";

const kvUrl = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const kvToken = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
const isProduction = process.env.VERCEL_ENV === "production";
const isDebug = process.env.NAVER_USAGE_DEBUG === "1";

type Counts = Map<string, number>;
type WorkStore = { route?: string };

const globalState = globalThis as typeof globalThis & {
  __naverUsageInstalled?: boolean;
  /** 로컬 시험용 (NAVER_USAGE_DEBUG=1): 날짜 키 → 항목 → 수 */
  __naverUsageMemory?: Map<string, Counts>;
};

/** 감싸기 전의 진짜 fetch (저장소에 기록할 때 쓴다. Next.js의 저장·재사용을 거치지 않게) */
let realFetch: typeof fetch | null = null;
/** Next.js가 지금 그리는 페이지·API를 알려주는 저장소 (내부 모듈이라 못 불러오면 "기타"로 센다) */
let workStorage: { getStore(): WorkStore | undefined } | null | undefined;
/** 페이지 하나·요청 하나(작업 단위)마다 모은 수. 응답을 보낸 뒤 한 번에 저장하고 지운다 */
const pending = new WeakMap<object, Counts>();

/** 한국 날짜 기준 저장 키: naver:usage:2026-11-20 */
export function usageKey(date = new Date()) {
  return `${KEY_PREFIX}${new Date(date.getTime() + 9 * 3600_000).toISOString().slice(0, 10)}`;
}

export function isUsageRecorded() {
  return (isProduction && Boolean(kvUrl && kvToken)) || isDebug;
}

/** 로컬 시험용 기록 (NAVER_USAGE_DEBUG=1일 때만 채워진다) */
export function debugUsage(key: string): Record<string, number> {
  return Object.fromEntries(globalState.__naverUsageMemory?.get(key) ?? []);
}

/** instrumentation.ts의 register()에서 한 번 부른다 */
export async function installNaverUsageCounter() {
  if (globalState.__naverUsageInstalled || !isUsageRecorded()) return;
  const current = globalThis.fetch as typeof fetch & { __nextPatched?: boolean };
  // Next.js가 이미 fetch를 감싼 뒤라면, 여기서 감싸면 저장된 결과 재사용까지 세게 된다 → 설치하지 않는다
  if (current.__nextPatched) {
    console.warn("[naver-usage] fetch가 이미 Next.js에 감싸져 있어 사용량 기록을 켜지 않았어요");
    return;
  }
  try {
    workStorage = (await import("next/dist/server/app-render/work-async-storage.external")).workAsyncStorage;
  } catch {
    workStorage = null;
  }
  realFetch = current;
  globalState.__naverUsageInstalled = true;
  if (isDebug) console.log("[naver-usage] 기록 장치 설치됨 (로컬 시험: 서버 메모리에만 기록)");

  globalThis.fetch = async function fetchWithNaverUsage(input: RequestInfo | URL, init?: RequestInit) {
    const url = urlOf(input);
    if (url?.host !== NAVER_HOST) return current(input, init);
    try {
      const res = await current(input, init);
      record(url, res.ok ? "ok" : String(res.status));
      return res;
    } catch (err) {
      record(url, "fail");
      throw err;
    }
  } as typeof fetch;
}

function urlOf(input: RequestInfo | URL) {
  try {
    return new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  } catch {
    return null;
  }
}

/** /search/v1/local → 지역, /search-trend/… → 데이터랩 (한도가 따로) */
function apiOf(url: URL) {
  const m = url.pathname.match(/\/search\/v1\/(local|image|blog)/);
  if (m) return m[1];
  return url.pathname.includes("search-trend") ? "datalab" : "other";
}

function record(url: URL, status: string) {
  try {
    let store: WorkStore | undefined;
    try {
      store = workStorage?.getStore();
    } catch {
      store = undefined;
    }
    // 항목: "페이지·API 주소|종류|결과" (예: /area/[province]/[spot]|blog|ok)
    const field = `${store?.route ?? "기타"}|${apiOf(url)}|${status}`;
    const counts = store ? pendingFor(store) : null;
    if (counts) counts.set(field, (counts.get(field) ?? 0) + 1);
    else void flush(new Map([[field, 1]]));
  } catch {
    // 기록 실패는 무시
  }
}

/** 이 작업 단위의 모음. 처음 보면 응답을 보낸 뒤 저장하도록 예약한다. 예약할 수 없는 곳(캐시 함수 안·응답 뒤)이면 null → 바로 저장 */
function pendingFor(store: object): Counts | null {
  const existing = pending.get(store);
  if (existing) return existing;
  const counts: Counts = new Map();
  try {
    after(() => {
      pending.delete(store);
      return flush(counts);
    });
  } catch {
    return null;
  }
  pending.set(store, counts);
  return counts;
}

async function flush(counts: Counts) {
  if (counts.size === 0) return;
  const key = usageKey();
  try {
    if (!isProduction) {
      // 로컬 시험: 서버 메모리에만 (실제 저장소에 시험 기록이 섞이지 않게)
      const memory = (globalState.__naverUsageMemory ??= new Map());
      const day = memory.get(key) ?? new Map<string, number>();
      for (const [field, n] of counts) day.set(field, (day.get(field) ?? 0) + n);
      memory.set(key, day);
      console.log("[naver-usage]", key, Object.fromEntries(counts));
      return;
    }
    if (!realFetch || !kvUrl || !kvToken) return;
    const commands: (string | number)[][] = [...counts].map(([field, n]) => ["HINCRBY", key, field, n]);
    commands.push(["EXPIRE", key, KEEP_DAYS * 86400]);
    await realFetch(`${kvUrl}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${kvToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
    });
  } catch {
    // 기록 실패는 무시 (사이트 동작과 무관)
  }
}
