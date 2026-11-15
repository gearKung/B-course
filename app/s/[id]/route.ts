import type { NextRequest } from "next/server";
import { resolveShortLink } from "@/lib/short-link";

/**
 * GET /s/:id — 짧은 공유 링크를 원래 코스·중간 지점 주소로 넘긴다.
 * 카카오톡·메신저 미리보기도 넘어간 주소의 제목·그림(og)을 읽는다. 없는(만료된) 링크는 홈으로.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/s/[id]">) {
  const { id } = await ctx.params;
  const target = await resolveShortLink(id).catch(() => null);
  return Response.redirect(new URL(target ?? "/", req.nextUrl.origin), 302);
}
