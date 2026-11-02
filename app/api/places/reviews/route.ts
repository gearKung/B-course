import type { NextRequest } from "next/server";
import { searchPlaceReviews } from "@/lib/naver-local";

/** GET /api/places/reviews?name=더현대 서울&address=서울 영등포구 여의대로 108 — 블로그 리뷰 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const name = searchParams.get("name")?.trim();
  if (!name) {
    return Response.json({ error: "장소 이름이 필요합니다" }, { status: 400 });
  }

  try {
    const reviews = await searchPlaceReviews(name, searchParams.get("address") ?? "");
    return Response.json({ reviews });
  } catch (err) {
    const message = err instanceof Error ? err.message : "리뷰를 불러오지 못했습니다";
    return Response.json({ error: message }, { status: 500 });
  }
}
