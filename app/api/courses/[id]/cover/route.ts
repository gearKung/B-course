import { getCover, isCommunityEnabled } from "@/lib/community-store";

/**
 * GET /api/courses/{id}/cover — 올린 사람이 직접 올린 대표 사진 (JPEG).
 * 한 번 올린 사진은 바뀌지 않아 하루 동안 사이트 앞단(CDN)이 대신 내준다 (저장소를 매번 읽지 않게).
 * 신고로 숨겨진 글은 하루 안에 사진도 내려간다
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/courses/[id]/cover">) {
  const { id } = await ctx.params;
  if (!isCommunityEnabled()) return new Response(null, { status: 404 });
  try {
    const image = await getCover(id);
    if (!image) return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=60" } });
    return new Response(new Uint8Array(image), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 500 });
  }
}
