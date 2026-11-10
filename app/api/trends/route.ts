import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { getTrendReport, pickDistinct } from "@/lib/trend-ranking";

/**
 * GET /api/trends — 오늘의 "요즘 뜨는" 계산 결과 확인용 (운영자 튜닝).
 * - shown: 실제로 탭에 나가는 트렌드
 * - ranked: 검증을 통과한 전체 순위 (growth = 최근 1주 ÷ 직전 3주 검색량)
 * - discovered: 블로그에서 자동으로 뽑은 후보와 점수. 엉뚱한 단어가 계속 보이면 lib/course/trends.ts의 EXCLUDED_TREND_TERMS에 추가
 * 하루 한 번 계산한 결과를 그대로 보여주므로 네이버 호출을 더 쓰지 않는다.
 */
export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "trends");
  if (blocked) return blocked;

  // 운영자 확인용이라 비밀값(TRENDS_ADMIN_KEY, Vercel 환경변수)을 아는 사람만 본다: /api/trends?key=...
  // 비밀값을 정하지 않았거나 틀리면 없는 주소처럼 404
  const adminKey = process.env.TRENDS_ADMIN_KEY;
  if (!adminKey || req.nextUrl.searchParams.get("key") !== adminKey) {
    return Response.json({ error: "Not found" }, { status: 404 });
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
