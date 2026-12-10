import "server-only";
import type { NextRequest } from "next/server";

/**
 * /api/places/* 보호. 네이버 검색 API는 하루 25,000회 한도라, 누가 반복 호출하면 그날 추천이 전부 멈춘다.
 *
 * 1) 다른 사이트에서 브라우저로 우리 API를 부르는 것 차단 (Sec-Fetch-Site)
 * 2) IP별 분당 요청 수 제한 (엔드포인트별)
 * 3) IP별 하루 사용량 제한: 엔드포인트마다 실제 네이버 호출 수에 맞춘 "비용"을 매겨 합산
 * 4) 응답에 CDN 캐시 헤더 → 같은 요청은 서버·네이버까지 오지 않는다 (cachedJson)
 *
 * 한계: 제한 카운터가 서버 인스턴스 메모리에 있어, 서버리스에서 인스턴스가 여러 개 뜨면 그만큼 느슨해진다.
 * 그래도 한 사람이 연달아 두드리는 경우는 대부분 같은 인스턴스로 가서 막힌다.
 * 완전히 막으려면 Upstash Redis 같은 공유 저장소로 카운터를 옮기면 된다.
 */

export type Endpoint =
  | "search"
  | "nearby"
  | "popular"
  | "photos"
  | "reviews"
  | "trends"
  | "og"
  | "weather"
  | "poll"
  | "poll-create"
  | "short"
  | "community"
  | "community-create"
  | "community-search"
  | "my-courses"
  | "my-courses-share";

/** perMinute: IP당 분당 요청 수 / cost: 요청 1번에 드는 대략적인 네이버 API 호출 수 */
const LIMITS: Record<Endpoint, { perMinute: number; cost: number }> = {
  search: { perMinute: 30, cost: 4 },
  // 두 장소 사이 추천은 양쪽 동네로 검색해서 최대 18회
  nearby: { perMinute: 30, cost: 18 },
  // 요즘 뜨는 곳: 트렌드 6개 × 지역 검색 2회 + 가게별 블로그 근거 확인 / 카테고리: 지역 검색 6회 + 가게 16곳 최근 후기 세기
  // (둘 다 하루 캐시라 처음 한 번만 많이 듦)
  // 홈 인기 장소는 검색어를 늘려 넓게 찾아 최대 30회 + 최근 후기 16곳
  popular: { perMinute: 30, cost: 45 },
  // 인기 장소 카드·추천 목록 썸네일마다 1번씩 불러서 넉넉하게
  // (맞는 사진이 적으면 이름만으로 한 번 더, 요즘 뜨는 메뉴가 있으면 메뉴 사진도 찾아 최대 3회)
  photos: { perMinute: 150, cost: 3 },
  reviews: { perMinute: 30, cost: 1 },
  // 하루 한 번 계산한 결과를 돌려줄 뿐이라 네이버 호출 비용 없음
  trends: { perMinute: 10, cost: 0 },
  // 링크 미리보기 이미지: 네이버 호출은 없고 그림 그리는 비용만 (같은 주소는 CDN 캐시)
  og: { perMinute: 60, cost: 0 },
  // 날씨: 기상청 호출이라 네이버 비용 없음 (지역별 30분 CDN 캐시)
  weather: { perMinute: 20, cost: 0 },
  // 친구 투표: 만들기·불러오기·투표 (네이버 호출 없음, 결과 화면이 10초마다 새로고침)
  poll: { perMinute: 40, cost: 0 },
  // 투표 만들기는 따로 더 빡빡하게 (저장소에 30일 남으므로). 시간·하루 상한은 저장소에서도 센다 (lib/poll-store.ts)
  "poll-create": { perMinute: 5, cost: 0 },
  // 짧은 공유 링크 만들기 (코스를 고칠 때마다 미리 만들어 두므로 넉넉하게)
  short: { perMinute: 30, cost: 0 },
  // 모두의 코스: 조회수 올리기·신고·지우기 (네이버 호출 없음)
  community: { perMinute: 40, cost: 0 },
  // 코스 올리기는 빡빡하게. 시간·하루 상한은 저장소에서도 센다 (lib/community-store.ts). 올릴 때 장소 사진을 찾아서 비용을 매긴다
  "community-create": { perMinute: 5, cost: 20 },
  // 모두의 코스 검색: 글자를 칠 때마다(잠깐 멈추면) 부르므로 넉넉하게 (네이버 호출 없음, 저장소만 읽는다)
  "community-search": { perMinute: 60, cost: 0 },
  // 내 코스 저장·목록·지우기 (공개 중인 코스를 고쳐 저장하면 새로 담은 장소 사진을 찾을 수 있어 조금 매긴다)
  "my-courses": { perMinute: 60, cost: 2 },
  // 공개 켜기·끄기·범위 바꾸기 (처음 공개할 때 장소 사진을 찾는다)
  "my-courses-share": { perMinute: 20, cost: 10 },
};

/** IP 하나가 하루에 쓸 수 있는 네이버 호출 수. 많이 쓰는 사용자도 하루 ~700 정도라 여유 있게 */
const DAILY_BUDGET = 2000;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

type Counter = { count: number; resetAt: number };
const minuteCounters = new Map<string, Counter>();
const dailyCounters = new Map<string, Counter>();

/** 카운터를 1 늘리고(또는 amount만큼) 창이 지났으면 새로 시작. 늘린 뒤의 카운터 반환 */
function bump(map: Map<string, Counter>, key: string, windowMs: number, amount: number, now: number) {
  let counter = map.get(key);
  if (!counter || counter.resetAt <= now) {
    counter = { count: 0, resetAt: now + windowMs };
    map.set(key, counter);
  }
  counter.count += amount;
  return counter;
}

/** 메모리가 계속 늘지 않도록 만료된 카운터 정리 */
function prune(map: Map<string, Counter>, now: number) {
  if (map.size < 5000) return;
  for (const [key, counter] of map) if (counter.resetAt <= now) map.delete(key);
}

export function clientIp(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

function tooMany(message: string, resetAt: number, now: number) {
  return Response.json(
    { error: message },
    { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil((resetAt - now) / 1000))) } },
  );
}

/**
 * 검색 로봇(구글·네이버·빙·다음, 광고 확인 로봇, 각종 수집 로봇). 브라우저 이름에 이런 말이 들어 있다.
 * 구글 로봇은 페이지 화면을 실제로 그려 보느라 장소 사진·인기 장소 주소까지 불러서, 동네 페이지 100개를 돌면 그만큼 네이버 검색을 쓴다
 */
const CRAWLER_AGENT = /bot|crawl|spider|slurp|yeti|daumoa|mediapartners|bytespider|facebookexternalhit|kakaotalk-scrap/i;

export function isCrawler(req: Request) {
  return CRAWLER_AGENT.test(req.headers.get("user-agent") ?? "");
}

/** 네이버 검색을 쓰는 주소가 로봇에게 돌려줄 빈 결과 (평소 응답과 같은 모양이라 화면이 깨지지 않는다) */
const EMPTY_FOR_CRAWLER: Partial<Record<Endpoint, object>> = {
  search: { places: [] },
  nearby: { places: [] },
  popular: { places: [] },
  photos: { photos: [] },
  reviews: { reviews: [] },
};

/** 막아야 하면 에러 Response(또는 로봇용 빈 결과), 통과면 null */
export function guardRequest(req: NextRequest, endpoint: Endpoint): Response | null {
  // 브라우저는 다른 사이트에서 보낸 요청에 cross-site를 붙인다 (서버 간 호출은 헤더가 없어 여기선 못 막고 아래 제한에 걸린다)
  // 단, 링크 미리보기 이미지(og)는 메신저·SNS가 자기 화면에서 바로 불러가므로 막지 않는다
  if (endpoint !== "og" && req.headers.get("sec-fetch-site") === "cross-site") {
    return Response.json({ error: "허용되지 않은 요청입니다" }, { status: 403 });
  }

  // 검색 로봇에겐 네이버 검색 없이 빈 결과를 준다 (검색 결과 노출은 페이지 본문으로 정해져 영향이 없다).
  // 이 응답은 저장하면 안 된다: 사이트 앞단 저장소(CDN)는 주소만 보고 저장해서, 같은 주소로 온 사람에게도 빈 결과가 나간다
  const empty = EMPTY_FOR_CRAWLER[endpoint];
  if (empty && isCrawler(req)) {
    return Response.json(empty, { headers: { "Cache-Control": "private, no-store" } });
  }

  const now = Date.now();
  const ip = clientIp(req);
  const { perMinute, cost } = LIMITS[endpoint];

  prune(minuteCounters, now);
  prune(dailyCounters, now);

  const minute = bump(minuteCounters, `${endpoint}:${ip}`, MINUTE, 1, now);
  if (minute.count > perMinute) {
    return tooMany("요청이 너무 많아요. 잠시 후 다시 시도해주세요", minute.resetAt, now);
  }

  const daily = bump(dailyCounters, ip, DAY, cost, now);
  if (daily.count > DAILY_BUDGET) {
    return tooMany("오늘 사용할 수 있는 검색량을 넘었어요. 내일 다시 이용해주세요", daily.resetAt, now);
  }
  return null;
}

/**
 * CDN(Vercel 등)이 같은 요청을 maxAge초 동안 대신 응답하게 한다.
 * 지역 인기 장소처럼 여러 사용자가 같은 주소로 부르는 요청은 네이버 호출 없이 끝난다.
 */
export function cachedJson(data: unknown, maxAge: number) {
  return Response.json(data, {
    headers: { "Cache-Control": `public, max-age=60, s-maxage=${maxAge}, stale-while-revalidate=${maxAge}` },
  });
}

/* ---------- 입력값 검증: 아무 값이나 넣어 캐시를 피해 가는 호출 줄이기 ---------- */

/** 대한민국 대략적 범위 (제주~백령도~독도 포함) */
export function parseKoreanLatLng(lat: string | null, lng: string | null) {
  const la = Number(lat);
  const ln = Number(lng);
  if (lat === null || lng === null || !Number.isFinite(la) || !Number.isFinite(ln)) return null;
  if (la < 32.5 || la > 39 || ln < 124 || ln > 132) return null;
  return { lat: la, lng: ln };
}

/** 앞뒤 공백 제거 + 최대 길이 제한. 비어 있으면 undefined */
export function cleanParam(value: string | null, maxLength: number) {
  const trimmed = value?.trim().slice(0, maxLength);
  return trimmed || undefined;
}
