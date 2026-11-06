import type { NextRequest } from "next/server";
import { cachedJson, cleanParam, guardRequest, parseKoreanLatLng } from "@/lib/api-guard";
import { searchPlaces } from "@/lib/naver-local";

/** GET /api/places/search?q=더현대&lat=..&lng=..&area=여의도 — 키워드 장소 검색 (좌표+지역이 있으면 근처 우선) */
export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "search");
  if (blocked) return blocked;

  const { searchParams } = req.nextUrl;
  const q = cleanParam(searchParams.get("q"), 50);
  if (!q) {
    return Response.json({ error: "검색어를 입력해주세요" }, { status: 400 });
  }

  const center = parseKoreanLatLng(searchParams.get("lat"), searchParams.get("lng"));
  const area = cleanParam(searchParams.get("area"), 100);

  try {
    const places = await searchPlaces(q, center && area ? { center, area } : undefined);
    return cachedJson({ places }, 60 * 60);
  } catch (err) {
    const message = err instanceof Error ? err.message : "장소를 검색하지 못했습니다";
    return Response.json({ error: message }, { status: 500 });
  }
}
