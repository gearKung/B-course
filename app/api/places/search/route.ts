import type { NextRequest } from "next/server";
import { searchKeyword } from "@/lib/kakao-local";

/** GET /api/places/search?q=더현대 서울&lat=..&lng=.. — 앵커 장소/기준 지역 키워드 검색 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const q = searchParams.get("q")?.trim();
  if (!q) {
    return Response.json({ error: "검색어를 입력해주세요" }, { status: 400 });
  }

  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const hasCenter = Number.isFinite(lat) && Number.isFinite(lng) && searchParams.has("lat");

  try {
    const places = await searchKeyword(q, hasCenter ? { lat, lng } : {});
    return Response.json({ places });
  } catch (err) {
    const message = err instanceof Error ? err.message : "장소를 검색하지 못했습니다";
    return Response.json({ error: message }, { status: 500 });
  }
}
