import type { NextRequest } from "next/server";
import { searchPlacePhotos } from "@/lib/naver-local";

/** GET /api/places/photos?name=더현대 서울&address=서울 영등포구 여의대로 108 — 장소 사진 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const name = searchParams.get("name")?.trim();
  if (!name) {
    return Response.json({ error: "장소 이름이 필요합니다" }, { status: 400 });
  }

  try {
    const photos = await searchPlacePhotos(name, searchParams.get("address") ?? "");
    return Response.json({ photos });
  } catch (err) {
    const message = err instanceof Error ? err.message : "사진을 불러오지 못했습니다";
    return Response.json({ error: message }, { status: 500 });
  }
}
