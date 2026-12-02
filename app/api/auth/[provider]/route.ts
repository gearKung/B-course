import { NextResponse, type NextRequest } from "next/server";
import { authorizeUrl, enabledProviders, isProvider, makeStateCookie, newState, safeReturnTo, STATE_COOKIE, withQuery } from "@/lib/auth";

/**
 * GET /api/auth/kakao?returnTo=/?publish=1 — 카카오(또는 네이버) 로그인 창으로 보낸다.
 * 돌아올 곳과 무작위 확인값은 10분짜리 서명 쿠키에 담아 둔다 (돌아왔을 때 같은지 확인)
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/auth/[provider]">) {
  const { provider } = await ctx.params;
  const returnTo = safeReturnTo(req.nextUrl.searchParams.get("returnTo"));
  if (!isProvider(provider) || !enabledProviders().includes(provider)) {
    return NextResponse.redirect(new URL(withQuery(returnTo, "login", "unavailable"), req.nextUrl.origin));
  }
  const state = newState();
  const redirectUri = `${req.nextUrl.origin}/api/auth/${provider}/callback`;
  const res = NextResponse.redirect(authorizeUrl(provider, redirectUri, state));
  res.cookies.set({
    name: STATE_COOKIE,
    value: makeStateCookie(provider, state, returnTo),
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:",
    path: "/api/auth",
    maxAge: 600,
  });
  return res;
}
