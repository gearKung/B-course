import { enabledProviders, PROVIDERS, readSession, SESSION_COOKIE } from "@/lib/auth";
import type { NextRequest } from "next/server";

/** GET /api/auth/me → { user: { nickname, provider, providerLabel } | null, providers } — 지금 로그인한 사람과 쓸 수 있는 로그인 방법 */
export async function GET(req: NextRequest) {
  const session = readSession(req.cookies.get(SESSION_COOKIE)?.value);
  return Response.json(
    {
      user: session ? { nickname: session.nickname, provider: session.provider, providerLabel: PROVIDERS[session.provider].label } : null,
      providers: enabledProviders(),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
