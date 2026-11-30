import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { deletePost, isCommunityEnabled, isPostId } from "@/lib/community-store";

/** DELETE /api/courses/{id} { token } — 올린 사람이 지우기 (올릴 때 받은 열쇠) */
export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/courses/[id]">) {
  const blocked = guardRequest(req, "community");
  if (blocked) return blocked;
  const { id } = await ctx.params;
  if (!isCommunityEnabled() || !isPostId(id)) return Response.json({ error: "없는 코스예요" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token.slice(0, 64) : "";
  try {
    const ok = token.length > 0 && (await deletePost(id, token));
    if (ok) revalidatePath("/courses");
    return ok ? Response.json({ ok: true }) : Response.json({ error: "이 브라우저에서 올린 코스만 지울 수 있어요" }, { status: 403 });
  } catch {
    return Response.json({ error: "지우지 못했어요. 잠시 후 다시 시도해 주세요" }, { status: 500 });
  }
}
