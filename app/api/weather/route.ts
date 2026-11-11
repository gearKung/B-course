import type { NextRequest } from "next/server";
import { cachedJson, guardRequest, parseKoreanLatLng } from "@/lib/api-guard";
import { getRainForecast, isWeatherEnabled } from "@/lib/weather";

/**
 * GET /api/weather?lat=37.5446&lng=127.0559 — 오늘 그 지역 비·눈 소식 (기상청 단기예보)
 * 날씨 키가 없으면 { forecast: null } → 화면에서 날씨 안내를 숨긴다.
 */
export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "weather");
  if (blocked) return blocked;
  if (!isWeatherEnabled()) return cachedJson({ forecast: null }, 3600);

  const { searchParams } = req.nextUrl;
  const point = parseKoreanLatLng(searchParams.get("lat"), searchParams.get("lng"));
  if (!point) return Response.json({ error: "위치가 필요합니다" }, { status: 400 });

  try {
    const forecast = await getRainForecast(point);
    // 예보는 3시간마다 발표돼 30분 캐시면 충분
    return cachedJson({ forecast }, 1800);
  } catch (err) {
    console.warn("[weather]", err instanceof Error ? err.message : err);
    // 날씨는 부가 기능이라 실패해도 화면엔 영향 없게
    return Response.json({ forecast: null }, { headers: { "Cache-Control": "public, s-maxage=300" } });
  }
}
