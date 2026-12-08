import { NextResponse, type NextRequest } from "next/server";
import { fetchProfile, isProvider, makeSession, readStateCookie, sessionCookie, STATE_COOKIE, withQuery } from "@/lib/auth";
import { LOGIN_HINT_COOKIE } from "@/lib/my-courses";

/**
 * GET /api/auth/kakao/callback?code=…&state=… — 로그인 창에서 돌아오는 곳.
 * 확인값이 맞으면 회원 번호·닉네임을 받아 로그인 쿠키를 만들고, 원래 있던 화면으로 돌려보낸다
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/auth/[provider]/callback">) {
  const { provider } = await ctx.params;
  const saved = readStateCookie(req.cookies.get(STATE_COOKIE)?.value);
  const params = req.nextUrl.searchParams;
  const returnTo = saved?.returnTo ?? "/";
  const back = (result: string) => {
    const res = NextResponse.redirect(new URL(result === "ok" ? returnTo : withQuery(returnTo, "login", result), req.nextUrl.origin));
    res.cookies.set({ name: STATE_COOKIE, value: "", path: "/api/auth", maxAge: 0 });
    return res;
  };

  if (!isProvider(provider) || !saved || saved.provider !== provider || saved.state !== params.get("state")) return back("fail");
  // 사용자가 동의 화면에서 취소했을 때
  const code = params.get("code");
  if (params.get("error") || !code) return back("cancel");

  try {
    const redirectUri = `${req.nextUrl.origin}/api/auth/${provider}/callback`;
    const profile = await fetchProfile(provider, code, redirectUri, saved.state);
    const res = back("ok");
    const secure = req.nextUrl.protocol === "https:";
    const session = sessionCookie(makeSession(provider, profile.providerUserId, profile.nickname), secure);
    res.cookies.set(session);
    // 화면이 로그인했는지 미리 알 수 있게 남기는 표시 (로그인 정보는 담지 않는다). 있으면 코스 만들기 화면이 계정의 내 코스를 불러온다
    res.cookies.set({ name: LOGIN_HINT_COOKIE, value: "1", path: "/", maxAge: session.maxAge, sameSite: "lax", secure });
    return res;
  } catch (err) {
    console.warn(`[auth] ${provider} 로그인 실패`, err instanceof Error ? err.message : err);
    return back("fail");
  }
}
