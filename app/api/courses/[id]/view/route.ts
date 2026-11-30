import type { NextRequest } from "next/server";
import { clientIp, guardRequest, isCrawler } from "@/lib/api-guard";
import { isPickId } from "@/lib/community-picks";
import { addView, isCommunityEnabled, isPostId } from "@/lib/community-store";

/**
 * POST /api/courses/{id}/view → { views } — 조회수 +1 (같은 사람은 하루 한 번).
 * id: 올린 코스(8글자) 또는 테마 코스("pick-glamping-gapyeong")
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/courses/[id]/view">) {
  const blocked = guardRequest(req, "community");
  if (blocked) return blocked;
  const { id } = await ctx.params;
  if (!isCommunityEnabled() || !(isPostId(id) || isPickId(id))) return Response.json({ error: "없는 코스예요" }, { status: 404 });
  // 검색 로봇은 세지 않는다
  if (isCrawler(req)) return Response.json({ views: null });
  try {
    return Response.json({ views: await addView(id, clientIp(req)) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ views: null }, { status: 500 });
  }
}
