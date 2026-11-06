import type { NextRequest } from "next/server";
import { cachedJson, cleanParam, guardRequest } from "@/lib/api-guard";
import { searchPlaceReviews } from "@/lib/naver-local";

/** GET /api/places/reviews?name=더현대 서울&address=서울 영등포구 여의대로 108 — 블로그 리뷰 */
export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "reviews");
  if (blocked) return blocked;

  const { searchParams } = req.nextUrl;
  const name = cleanParam(searchParams.get("name"), 60);
  if (!name) {
    return Response.json({ error: "장소 이름이 필요합니다" }, { status: 400 });
  }

  try {
    const reviews = await searchPlaceReviews(name, cleanParam(searchParams.get("address"), 120) ?? "");
    return cachedJson({ reviews }, 6 * 60 * 60);
  } catch (err) {
    const message = err instanceof Error ? err.message : "리뷰를 불러오지 못했습니다";
    return Response.json({ error: message }, { status: 500 });
  }
}
