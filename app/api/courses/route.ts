import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { readSession, SESSION_COOKIE } from "@/lib/auth";
import { isPickId } from "@/lib/community-picks";
import { CommunityError, createPost, isCommunityEnabled, loadBoard, postToItem } from "@/lib/community-store";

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
 * POST /api/courses { course, title, displayName, theme, region, includeMemos?, includeTimes?, coverPlaceId? } → { id }
 * 모두의 코스에 코스 올리기 (카카오·네이버로 로그인한 사람만). 작성자 이름은 표시 이름 (계정마다 저장, 같은 이름은 한 사람만)
 */
export async function POST(req: NextRequest) {
  const blocked = guardRequest(req, "community-create");
  if (blocked) return blocked;
  if (!isCommunityEnabled()) return Response.json({ error: "코스 공유를 준비 중이에요" }, { status: 503 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "잘못된 요청이에요" }, { status: 400 });
  try {
    const result = await createPost(
      {
        course: body.course,
        title: body.title,
        displayName: body.displayName,
        theme: body.theme,
        region: body.region,
        includeMemos: body.includeMemos,
        includeTimes: body.includeTimes,
        coverPlaceId: body.coverPlaceId,
      },
      // 올린 사람 = 로그인 쿠키의 카카오·네이버 사용자 (없으면 401)
      readSession(req.cookies.get(SESSION_COOKIE)?.value),
    );
    return Response.json(result, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof CommunityError) return Response.json({ error: err.message }, { status: err.status, headers: NO_STORE });
    console.warn("[community] 올리기 실패", err instanceof Error ? err.message : err);
    return Response.json({ error: "코스를 올리지 못했어요. 잠시 후 다시 시도해 주세요" }, { status: 500, headers: NO_STORE });
  }
}
