import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { readSession, SESSION_COOKIE } from "@/lib/auth";
import { isPickId } from "@/lib/community-picks";
import { CommunityError, isCommunityEnabled, loadBoard, postToItem } from "@/lib/community-store";
import { isMyCourseId } from "@/lib/my-courses";
import { saveMyCourse, shareMyCourse } from "@/lib/my-courses-store";

const NO_STORE = { "Cache-Control": "no-store" };
/** 한 번에 조회수를 물어볼 수 있는 테마 코스 수 */
const MAX_PICK_IDS = 80;

/**
 * GET /api/courses?picks=pick-date-seoul-seongsu,pick-glamping-gapyeong,… → { posts, pickViews }
 * 게시판 화면이 뜬 뒤 부른다: 사람들이 올린 코스(조회수 위쪽 + 최신)와 테마 코스 조회수.
 * 저장소를 바로 읽어서, 방금 올린 코스와 방금 오른 조회수도 바로 보인다. 로그인했으면 내가 올린 코스에 mine: true
 */
export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "community");
  if (blocked) return blocked;
  if (!isCommunityEnabled()) return Response.json({ posts: [], pickViews: {} }, { headers: NO_STORE });
  const picks = (req.nextUrl.searchParams.get("picks") ?? "").split(",").filter(isPickId).slice(0, MAX_PICK_IDS);
  try {
    const { posts, pickViews } = await loadBoard(picks);
    // 로그인한 사람이 올린 코스엔 "내 코스" 표시 (작성자 번호는 내보내지 않고 표시만)
    const session = readSession(req.cookies.get(SESSION_COOKIE)?.value);
    return Response.json({ posts: posts.map((post) => postToItem(post, session)), pickViews: Object.fromEntries(pickViews) }, { headers: NO_STORE });
  } catch (err) {
    console.warn("[community] 목록 불러오기 실패", err instanceof Error ? err.message : err);
    return Response.json({ error: "목록을 불러오지 못했어요" }, { status: 500, headers: NO_STORE });
  }
}

/**
 * POST /api/courses { courseId?, course, region, title, displayName, theme, includeMemos?, includeTimes?, coverPlaceId? } → { id, course }
 * 코스 만들기 화면의 "모두의 코스에 올리기" (카카오·네이버로 로그인한 사람만).
 * 코스를 계정의 내 코스에 저장하고(courseId가 있으면 그 코스를 덮어쓴다) 모두의 코스에 공개한다.
 * 이미 공개한 코스면 공개 범위를 바꿔 다시 반영한다. id: 공개 코스 id / course: 내 코스 한 칸
 */
export async function POST(req: NextRequest) {
  const blocked = guardRequest(req, "community-create");
  if (blocked) return blocked;
  if (!isCommunityEnabled()) return Response.json({ error: "코스 공유를 준비 중이에요" }, { status: 503 });
  const session = readSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) return Response.json({ error: "카카오나 네이버로 로그인하고 올려 주세요" }, { status: 401, headers: NO_STORE });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "잘못된 요청이에요" }, { status: 400 });
  // 예전 화면은 지역을 "시도.동네" 글자로 보냈다
  const region =
    typeof body.region === "string"
      ? { provinceId: body.region.split(".")[0] ?? "", hotspotId: body.region.split(".")[1] ?? null }
      : (body.region ?? { provinceId: "seoul", hotspotId: null });
  const courseId = isMyCourseId(body.courseId) ? body.courseId : newMyCourseId();
  try {
    await saveMyCourse(session, courseId, body.course, region);
    const course = await shareMyCourse(session, courseId, {
      enabled: true,
      displayName: body.displayName,
      settings: { title: body.title, theme: body.theme, coverPlaceId: body.coverPlaceId, includeMemos: body.includeMemos, includeTimes: body.includeTimes },
    });
    return Response.json({ id: course.share?.postId, course }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof CommunityError) return Response.json({ error: err.message }, { status: err.status, headers: NO_STORE });
    console.warn("[community] 올리기 실패", err instanceof Error ? err.message : err);
    return Response.json({ error: "코스를 올리지 못했어요. 잠시 후 다시 시도해 주세요" }, { status: 500, headers: NO_STORE });
  }
}

/** 새 내 코스 id (이 브라우저에 저장할 때와 같은 모양) */
function newMyCourseId() {
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6).padEnd(4, "0")}`;
}
