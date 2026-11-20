import type { NextRequest } from "next/server";
import { adminGate } from "@/lib/admin-auth";
import { guardRequest } from "@/lib/api-guard";
import { redis } from "@/lib/kv";
import { debugUsage, isUsageRecorded, usageKey } from "@/lib/naver-usage";

/** 페이지·API 주소 → 알아보기 쉬운 이름 */
const LABELS: Record<string, string> = {
  "/area/[province]/[spot]": "동네 페이지",
  "/area/[province]": "시·도 페이지",
  "/api/places/popular": "홈 인기 장소·요즘 뜨는 곳",
  "/api/places/photos": "장소 사진",
  "/api/places/search": "장소 검색",
  "/api/places/nearby": "근처 추천",
  "/api/places/reviews": "장소 후기",
  "/glamping/[area]": "글램핑 지역 페이지",
  "/glamping": "글램핑 목록",
  "/christmas": "크리스마스",
  "/yearend": "연말·새해",
  "/": "홈",
  기타: "기타 (페이지 밖)",
};
const API_LABELS: Record<string, string> = { local: "지역", blog: "블로그", image: "이미지", datalab: "데이터랩", other: "기타" };
/** 이미지·블로그·지역이 하루 25,000회를 같이 나눠 쓴다 (데이터랩은 한도가 따로) */
const SEARCH_APIS = new Set(["local", "blog", "image"]);

const fmt = (n: number) => n.toLocaleString("ko-KR");

type Row = { route: string; api: string; status: string; count: number };

/** 실제 사이트는 저장소에서, 로컬 시험(NAVER_USAGE_DEBUG=1)은 서버 메모리에서 */
async function readDay(key: string): Promise<Row[]> {
  let entries: [string, number][] = [];
  if (process.env.VERCEL_ENV === "production") {
    const [flat] = (await redis([["HGETALL", key]])) as (string[] | null)[];
    for (let i = 0; flat && i < flat.length; i += 2) entries.push([flat[i], Number(flat[i + 1]) || 0]);
  } else {
    entries = Object.entries(debugUsage(key));
  }
  return entries.map(([field, count]) => {
    const [route, api, status] = field.split("|");
    return { route, api, status, count };
  });
}

/** 하루치를 글로: 합계 → 기능별 (많이 쓴 순) */
function describeDay(date: string, rows: Row[]) {
  if (rows.length === 0) return [`${date}  기록 없음`];
  const search = rows.filter((r) => SEARCH_APIS.has(r.api));
  const ok = search.filter((r) => r.status === "ok");
  const failed = search.filter((r) => r.status !== "ok");
  const sum = (rs: Row[]) => rs.reduce((s, r) => s + r.count, 0);
  const byApi = (rs: Row[]) =>
    [...SEARCH_APIS, "datalab", "other"]
      .map((api) => [api, sum(rs.filter((r) => r.api === api))] as const)
      .filter(([, n]) => n > 0)
      .map(([api, n]) => `${API_LABELS[api]} ${fmt(n)}`)
      .join(" · ");

  const lines = [`${date}  검색 성공 ${fmt(sum(ok))}회  (${byApi(ok) || "없음"})  · 거절·오류 ${fmt(sum(failed))}회`];
  const routes = [...new Set(rows.map((r) => r.route))]
    .map((route) => ({ route, rows: rows.filter((r) => r.route === route) }))
    .map((g) => ({ ...g, ok: sum(g.rows.filter((r) => SEARCH_APIS.has(r.api) && r.status === "ok")), all: sum(g.rows) }))
    .sort((a, b) => b.ok - a.ok || b.all - a.all);
  for (const g of routes) {
    const okRows = g.rows.filter((r) => r.status === "ok");
    const bad = g.rows.filter((r) => r.status !== "ok");
    // 거절·오류: "이미지 429 3" (429 = 네이버 한도 초과, 그 밖의 숫자 = 네이버 오류, fail = 연결 실패)
    const badText = bad.length ? `  · 거절·오류 ${bad.map((r) => `${API_LABELS[r.api] ?? r.api} ${r.status} ${fmt(r.count)}`).join(", ")}` : "";
    lines.push(`  ${fmt(g.ok).padStart(7)}  ${LABELS[g.route] ?? g.route}  [${g.route}]  ${byApi(okRows)}${badText}`);
  }
  return lines;
}

/**
 * GET /api/usage?days=3 — (브라우저 로그인 창에 비밀번호로 TRENDS_ADMIN_KEY 입력) 네이버 검색 사용량을 날짜별·기능별로 본다.
 * 저장된 결과를 다시 쓴 건 빼고 실제로 네이버에 나간 호출만 센다 (lib/naver-usage.ts).
 */
export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "trends");
  if (blocked) return blocked;
  const denied = adminGate(req);
  if (denied) return denied;

  const days = Math.min(14, Math.max(1, Number(req.nextUrl.searchParams.get("days")) || 3));
  const lines = [
    "네이버 검색 사용량 (실제로 네이버에 나간 호출만, 한국 날짜 기준)",
    "이미지·블로그·지역이 하루 25,000회를 같이 써요. 데이터랩(검색어 트렌드)은 한도가 따로예요.",
    "",
  ];
  if (!isUsageRecorded()) lines.push("※ 기록이 꺼져 있어요 (실제 사이트에서 저장소가 연결돼 있어야 켜져요)", "");
  try {
    for (let i = 0; i < days; i++) {
      const key = usageKey(new Date(Date.now() - i * 86400_000));
      lines.push(...describeDay(key.slice(-10), await readDay(key)), "");
    }
  } catch (err) {
    lines.push(`기록을 읽지 못했어요: ${err instanceof Error ? err.message : String(err)}`);
  }
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
  });
}
