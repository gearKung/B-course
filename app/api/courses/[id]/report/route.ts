import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import { clientIp, guardRequest } from "@/lib/api-guard";
import { isCommunityEnabled, isPostId, reportPost } from "@/lib/community-store";

/** POST /api/courses/{id}/report → { result } — 신고 (3명이 신고하면 숨김) */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/courses/[id]/report">) {
  const blocked = guardRequest(req, "community");
  if (blocked) return blocked;
  const { id } = await ctx.params;
  if (!isCommunityEnabled() || !isPostId(id)) return Response.json({ error: "없는 코스예요" }, { status: 404 });
  try {
    const result = await reportPost(id, clientIp(req));
    if (result === "hidden") revalidatePath("/courses");
    return result ? Response.json({ result }) : Response.json({ error: "없는 코스예요" }, { status: 404 });
  } catch {
    return Response.json({ error: "신고하지 못했어요. 잠시 후 다시 시도해 주세요" }, { status: 500 });
  }
}
