import type { NextRequest } from "next/server";
import { searchPlaces } from "@/lib/naver-local";

/** GET /api/places/search?q=더현대&lat=..&lng=..&area=여의도 — 키워드 장소 검색 (좌표+지역이 있으면 근처 우선) */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const q = searchParams.get("q")?.trim();
  if (!q) {
    return Response.json({ error: "검색어를 입력해주세요" }, { status: 400 });
  }

  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const area = searchParams.get("area")?.trim();
  const hasOrigin = searchParams.has("lat") && Number.isFinite(lat) && Number.isFinite(lng) && Boolean(area);

  try {
    const places = await searchPlaces(q, hasOrigin ? { center: { lat, lng }, area: area! } : undefined);
    return Response.json({ places });
  } catch (err) {
    const message = err instanceof Error ? err.message : "장소를 검색하지 못했습니다";
    return Response.json({ error: message }, { status: 500 });
  }
}
