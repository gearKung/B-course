import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import { clientIp, guardRequest } from "@/lib/api-guard";
import { CommunityError, createPost, isCommunityEnabled } from "@/lib/community-store";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * POST /api/courses { course, title, nickname, theme, region } → { id, token }
 * 모두의 코스에 코스 올리기. token은 올린 사람만 지울 수 있게 브라우저에 보관하는 열쇠 (같은 코스를 또 올리면 null)
 */
export async function POST(req: NextRequest) {
  const blocked = guardRequest(req, "community-create");
  if (blocked) return blocked;
  if (!isCommunityEnabled()) return Response.json({ error: "코스 공유를 준비 중이에요" }, { status: 503 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "잘못된 요청이에요" }, { status: 400 });
  try {
    const result = await createPost(
      { course: body.course, title: body.title, nickname: body.nickname, theme: body.theme, region: body.region },
      clientIp(req),
    );
    // 새 글이면 게시판을 다음 방문 때 바로 다시 그린다 (평소엔 1분마다)
    if (result.token) revalidatePath("/courses");
    return Response.json(result, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof CommunityError) return Response.json({ error: err.message }, { status: err.status, headers: NO_STORE });
    console.warn("[community] 올리기 실패", err instanceof Error ? err.message : err);
    return Response.json({ error: "코스를 올리지 못했어요. 잠시 후 다시 시도해 주세요" }, { status: 500, headers: NO_STORE });
  }
}
