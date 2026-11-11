import type { NextRequest } from "next/server";
import { cachedJson, cleanParam, guardRequest } from "@/lib/api-guard";
import { searchPlacePhotos } from "@/lib/naver-local";

/**
 * GET /api/places/photos?name=더현대 서울&address=서울 영등포구 여의대로 108 — 장소 사진
 * &keyword=딸기 디저트 — 요즘 뜨는 메뉴가 있으면 그 메뉴 사진을 앞에 둔다
 */
export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "photos");
  if (blocked) return blocked;

  const { searchParams } = req.nextUrl;
  const name = cleanParam(searchParams.get("name"), 60);
  if (!name) {
    return Response.json({ error: "장소 이름이 필요합니다" }, { status: 400 });
  }

  try {
    const photos = await searchPlacePhotos(
      name,
      cleanParam(searchParams.get("address"), 120) ?? "",
      cleanParam(searchParams.get("keyword"), 20),
    );
    // 장소 사진은 자주 바뀌지 않아 하루 동안 재사용
    return cachedJson({ photos }, 24 * 60 * 60);
  } catch (err) {
    const message = err instanceof Error ? err.message : "사진을 불러오지 못했습니다";
    return Response.json({ error: message }, { status: 500 });
  }
}
