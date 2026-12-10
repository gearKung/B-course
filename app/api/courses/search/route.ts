import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { readSession, SESSION_COOKIE } from "@/lib/auth";
import { isTheme, SEARCH_MAX } from "@/lib/community";
import { isCommunityEnabled, postToItem, searchPosts } from "@/lib/community-store";

const NO_STORE = { "Cache-Control": "no-store" };
/** 한 번에 보여 줄 검색 결과 수 (더 보기로 이어서) */
const PAGE = 30;
/** 더 보기로 넘길 수 있는 끝 (아주 뒤쪽은 검색어를 바꾸는 게 낫다) */
const MAX_OFFSET = 3000;

/**
 * GET /api/courses/search?q=성수 카페&sort=popular|recent&theme=date&offset=0 → { posts, total, next }
 * 모두의 코스 검색: 코스 이름·동네·장소 이름(코스에 담긴 장소 전부)·테마·시군구에서 낱말을 모두 담은 사람들의 코스.
 * B - Course 테마 코스는 화면에 이미 있어서 화면에서 같이 거른다 (components/community/CourseBoard.tsx).
 * 로그인했으면 내가 올린 코스에 mine: true. next: 더 보기에 넘길 offset (없으면 null)
 */
export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "community-search");
  if (blocked) return blocked;
  if (!isCommunityEnabled()) return Response.json({ posts: [], total: 0, next: null }, { headers: NO_STORE });
  const params = req.nextUrl.searchParams;
  const theme = params.get("theme");
  try {
    const page = await searchPosts((params.get("q") ?? "").slice(0, SEARCH_MAX), {
      sort: params.get("sort") === "recent" ? "recent" : "popular",
      theme: isTheme(theme) ? theme : null,
      offset: Math.min(MAX_OFFSET, Math.max(0, Math.floor(Number(params.get("offset")) || 0))),
      limit: PAGE,
    });
    const session = readSession(req.cookies.get(SESSION_COOKIE)?.value);
    const posts = page.posts.map((post) => ({ ...postToItem(post, session), hits: post.hits }));
    const next = page.next !== null && page.next <= MAX_OFFSET ? page.next : null;
    return Response.json({ posts, total: page.total, next }, { headers: NO_STORE });
  } catch (err) {
    console.warn("[community] 검색 실패", err instanceof Error ? err.message : err);
    return Response.json({ error: "검색하지 못했어요" }, { status: 500, headers: NO_STORE });
  }
}
