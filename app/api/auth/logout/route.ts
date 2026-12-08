import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";
import { LOGIN_HINT_COOKIE } from "@/lib/my-courses";

/** POST /api/auth/logout — 로그인 쿠키와 로그인 표시를 지운다 */
export async function POST() {
  const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  res.cookies.set({ name: SESSION_COOKIE, value: "", path: "/", maxAge: 0 });
  res.cookies.set({ name: LOGIN_HINT_COOKIE, value: "", path: "/", maxAge: 0 });
  return res;
}
