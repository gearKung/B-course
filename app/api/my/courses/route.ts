import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { readSession, SESSION_COOKIE } from "@/lib/auth";
import { isCommunityEnabled } from "@/lib/community-store";
import { failure, importLocalCourses, listMyCourses, needLogin, ok } from "@/lib/my-courses-store";

/**
 * GET /api/my/courses → { courses } — 로그인한 사람의 내 코스 목록 (본문 제외, 최근에 저장한 순).
 * 코스 만들기 화면이 "내 코스" 목록을 보여 줄 때 부른다
 */
export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "my-courses");
  if (blocked) return blocked;
  if (!isCommunityEnabled()) return Response.json({ error: "준비 중이에요" }, { status: 503 });
  const session = readSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) return needLogin();
  try {
    return ok({ courses: await listMyCourses(session) });
  } catch (err) {
    return failure(err, "내 코스를 불러오지 못했어요. 잠시 후 다시 시도해 주세요");
  }
}

/**
 * POST /api/my/courses { courses: [{ id, data, region, savedAt }] } → { moved: id[] }
 * 이 브라우저에 저장해 둔 코스를 계정으로 옮긴다 ("내 코스" 화면의 "계정으로 옮기기")
 */
export async function POST(req: NextRequest) {
  const blocked = guardRequest(req, "my-courses");
  if (blocked) return blocked;
  if (!isCommunityEnabled()) return Response.json({ error: "준비 중이에요" }, { status: 503 });
  const session = readSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) return needLogin();
  const body = (await req.json().catch(() => null)) as { courses?: unknown } | null;
  try {
    return ok({ moved: await importLocalCourses(session, body?.courses) });
  } catch (err) {
    return failure(err, "코스를 옮기지 못했어요. 잠시 후 다시 시도해 주세요");
  }
}
