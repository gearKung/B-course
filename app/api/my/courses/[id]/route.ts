import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { readSession, SESSION_COOKIE } from "@/lib/auth";
import { isCommunityEnabled } from "@/lib/community-store";
import { failure, getMyCourse, needLogin, ok, removeMyCourse, saveMyCourse } from "@/lib/my-courses-store";

/** 로그인 확인. 로그인이 안 돼 있으면 응답(401 등)을, 돼 있으면 로그인 정보를 돌려준다 */
function check(req: NextRequest) {
  const blocked = guardRequest(req, "my-courses");
  if (blocked) return { response: blocked };
  if (!isCommunityEnabled()) return { response: Response.json({ error: "준비 중이에요" }, { status: 503 }) };
  const session = readSession(req.cookies.get(SESSION_COOKIE)?.value);
  return session ? { session } : { response: needLogin() };
}

/** GET /api/my/courses/{id} → { course } — 코스 하나 (본문 포함: 코스 만들기 화면에서 열기, 공개 설정 창) */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/my/courses/[id]">) {
  const { session, response } = check(req);
  if (!session) return response;
  try {
    const course = await getMyCourse(session, (await ctx.params).id);
    return course ? ok({ course }) : Response.json({ error: "없는 코스예요. 지워졌을 수 있어요" }, { status: 404 });
  } catch (err) {
    return failure(err, "코스를 불러오지 못했어요. 잠시 후 다시 시도해 주세요");
  }
}

/**
 * PUT /api/my/courses/{id} { data, region } → { course, sync }
 * 저장 (없으면 새로, 있으면 덮어쓰기). 공개 중인 코스면 모두의 코스에도 반영한다 (sync)
 */
export async function PUT(req: NextRequest, ctx: RouteContext<"/api/my/courses/[id]">) {
  const { session, response } = check(req);
  if (!session) return response;
  const body = (await req.json().catch(() => null)) as { data?: unknown; region?: unknown } | null;
  try {
    return ok(await saveMyCourse(session, (await ctx.params).id, body?.data, body?.region));
  } catch (err) {
    return failure(err, "저장하지 못했어요. 잠시 후 다시 시도해 주세요");
  }
}

/** DELETE /api/my/courses/{id} — 지우기 (모두의 코스에 공개한 코스도 같이) */
export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/my/courses/[id]">) {
  const { session, response } = check(req);
  if (!session) return response;
  try {
    const removed = await removeMyCourse(session, (await ctx.params).id);
    return removed ? ok({ ok: true }) : Response.json({ error: "없는 코스예요" }, { status: 404 });
  } catch (err) {
    return failure(err, "지우지 못했어요. 잠시 후 다시 시도해 주세요");
  }
}
