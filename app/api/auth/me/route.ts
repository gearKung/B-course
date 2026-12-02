import type { NextRequest } from "next/server";
import { enabledProviders, PROVIDERS, readSession, SESSION_COOKIE } from "@/lib/auth";
import { suggestName } from "@/lib/community";
import { getDisplayName, isCommunityEnabled } from "@/lib/community-store";

/**
 * GET /api/auth/me → { user: { nickname, provider, providerLabel, displayName, suggestedName } | null, providers }
 * 지금 로그인한 사람과 쓸 수 있는 로그인 방법.
 * displayName: 모두의 코스에 쓰는 표시 이름 (정해 둔 게 없으면 null) / suggestedName: 처음일 때 칸에 넣어 둘 이름 (가려진 닉네임이면 빈칸)
 */
export async function GET(req: NextRequest) {
  const session = readSession(req.cookies.get(SESSION_COOKIE)?.value);
  const displayName = session && isCommunityEnabled() ? await getDisplayName(session.id).catch(() => null) : null;
  return Response.json(
    {
      user: session
        ? {
            nickname: session.nickname,
            provider: session.provider,
            providerLabel: PROVIDERS[session.provider].label,
            displayName,
            suggestedName: displayName ?? suggestName(session.nickname),
          }
        : null,
      providers: enabledProviders(),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
