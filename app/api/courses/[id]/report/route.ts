import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { readSession, SESSION_COOKIE } from "@/lib/auth";
import { isCommunityEnabled, isPostId, reportPost } from "@/lib/community-store";

/**
 * POST /api/courses/{id}/report → { result } — 신고 (서로 다른 3명이 신고하면 숨김).
 * 카카오·네이버로 로그인한 사람만, 계정마다 한 번씩 센다 (로그인 없이 접속 주소로 세면 혼자서도 남의 글을 숨길 수 있어서)
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/courses/[id]/report">) {
  const blocked = guardRequest(req, "community");
  if (blocked) return blocked;
  const { id } = await ctx.params;
  if (!isCommunityEnabled() || !isPostId(id)) return Response.json({ error: "없는 코스예요" }, { status: 404 });
  const session = readSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) return Response.json({ error: "카카오나 네이버로 로그인하고 신고해 주세요" }, { status: 401 });
  try {
    const result = await reportPost(id, session);
    return result ? Response.json({ result }) : Response.json({ error: "없는 코스예요" }, { status: 404 });
  } catch {
    return Response.json({ error: "신고하지 못했어요. 잠시 후 다시 시도해 주세요" }, { status: 500 });
  }
}
