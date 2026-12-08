import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { readSession, SESSION_COOKIE } from "@/lib/auth";
import { isCommunityEnabled } from "@/lib/community-store";
import { failure, needLogin, ok, shareMyCourse } from "@/lib/my-courses-store";

/**
 * PUT /api/my/courses/{id}/share { enabled, settings?, displayName? } → { course }
 * 모두의 코스 공개 켜기·끄기와 공개 범위(이름·테마·대표 사진·메모·시간표) 바꾸기.
 * 처음 켜면 공개 코스를 만들고, 끄면 목록에서 빼고(조회수 보관), 다시 켜면 지금 내용으로 돌아온다
 */
export async function PUT(req: NextRequest, ctx: RouteContext<"/api/my/courses/[id]/share">) {
  const blocked = guardRequest(req, "my-courses-share");
  if (blocked) return blocked;
  if (!isCommunityEnabled()) return Response.json({ error: "코스 공개를 준비 중이에요" }, { status: 503 });
  const session = readSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) return needLogin();
  const body = (await req.json().catch(() => null)) as { enabled?: unknown; settings?: unknown; displayName?: unknown } | null;
  if (!body) return Response.json({ error: "잘못된 요청이에요" }, { status: 400 });
  try {
    return ok({ course: await shareMyCourse(session, (await ctx.params).id, body) });
  } catch (err) {
    return failure(err, "공개 설정을 바꾸지 못했어요. 잠시 후 다시 시도해 주세요");
  }
}
