import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { readSession, SESSION_COOKIE } from "@/lib/auth";
import { deletePost, isCommunityEnabled, isPostId } from "@/lib/community-store";

/**
 * DELETE /api/courses/{id} { token? } — 올린 사람이 지우기.
 * 로그인한 작성자 본인이면 지운다. 로그인 기능 전에 올린 글은 올린 브라우저의 열쇠(token)로 지운다
 */
export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/courses/[id]">) {
  const blocked = guardRequest(req, "community");
  if (blocked) return blocked;
  const { id } = await ctx.params;
  if (!isCommunityEnabled() || !isPostId(id)) return Response.json({ error: "없는 코스예요" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token.slice(0, 64) : "";
  try {
    const ok = await deletePost(id, readSession(req.cookies.get(SESSION_COOKIE)?.value), token);
    return ok ? Response.json({ ok: true }) : Response.json({ error: "코스를 올린 사람만 지울 수 있어요" }, { status: 403 });
  } catch {
    return Response.json({ error: "지우지 못했어요. 잠시 후 다시 시도해 주세요" }, { status: 500 });
  }
}
