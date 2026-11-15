import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { getTrendReport, pickDistinct } from "@/lib/trend-ranking";

/** "Basic base64(아이디:비밀번호)"의 비밀번호가 비밀값과 같은지 (글자마다 같은 시간으로 비교) */
function isAdmin(header: string | null, adminKey: string) {
  if (!header?.startsWith("Basic ")) return false;
  let password = "";
  try {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    password = decoded.slice(decoded.indexOf(":") + 1);
  } catch {
    return false;
  }
  if (password.length !== adminKey.length) return false;
  let diff = 0;
  for (let i = 0; i < password.length; i++) diff |= password.charCodeAt(i) ^ adminKey.charCodeAt(i);
  return diff === 0;
}

/**
 * GET /api/trends — (브라우저 로그인 창에 비밀번호로 TRENDS_ADMIN_KEY 입력) 오늘의 "요즘 뜨는" 계산 결과 확인용 (운영자 튜닝).
 * - shown: 실제로 탭에 나가는 트렌드
 * - ranked: 검증을 통과한 전체 순위 (growth = 최근 1주 ÷ 직전 3주 검색량)
 * - discovered: 블로그에서 자동으로 뽑은 후보와 점수. 엉뚱한 단어가 계속 보이면 lib/course/trends.ts의 EXCLUDED_TREND_TERMS에 추가
 * 하루 한 번 계산한 결과를 그대로 보여주므로 네이버 호출을 더 쓰지 않는다.
 */
export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "trends");
  if (blocked) return blocked;

  // 운영자 확인용이라 비밀값(TRENDS_ADMIN_KEY, Vercel 환경변수)을 아는 사람만 본다.
  // 주소에 비밀값을 넣으면 방문 기록·서버 기록에 남아서, 브라우저 로그인 창으로 받는다 (아이디는 아무거나, 비밀번호 = 비밀값)
  // 비밀값을 정하지 않았으면 없는 주소처럼 404
  const adminKey = process.env.TRENDS_ADMIN_KEY;
  if (!adminKey) return Response.json({ error: "Not found" }, { status: 404 });
  if (!isAdmin(req.headers.get("authorization"), adminKey)) {
    return new Response("로그인이 필요해요", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="bcourse-admin", charset="UTF-8"', "Cache-Control": "no-store" },
    });
  }

  const report = await getTrendReport();
  if (!report) {
    return Response.json(
      { error: "데이터랩 순위를 계산하지 못했어요. NAVER API HUB 애플리케이션에 '검색어 트렌드' API가 추가됐는지 확인하세요." },
      { status: 503 },
    );
  }
  const round = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);
  return Response.json(
    {
      updatedAt: report.updatedAt,
      shown: pickDistinct(report.ranked).map((t) => ({ keyword: t.keyword, source: t.source, growth: round(t.growth) })),
      ranked: report.ranked.map((t) => ({ keyword: t.keyword, source: t.source, growth: round(t.growth) })),
      discovered: report.discovered,
      discoveryError: report.discoveryError,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
