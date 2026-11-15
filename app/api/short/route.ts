import type { NextRequest } from "next/server";
import { clientIp, guardRequest } from "@/lib/api-guard";
import { createShortLink, isShortLinkEnabled, ShortLinkLimitError, validTarget } from "@/lib/short-link";
import { SITE_URL } from "@/lib/site";

/**
 * POST /api/short { target: "/?c=…" | "/midpoint?p=…", keep?: true } → { url: "https://www.bcourse.co.kr/s/abc12345" }
 * keep 없이: 화면이 미리 만들어 두는 링크 (2일 보관) / keep: true: 실제로 공유한 링크 (1년 보관)
 */
export async function POST(req: NextRequest) {
  const blocked = guardRequest(req, "short");
  if (blocked) return blocked;
  if (!isShortLinkEnabled()) return Response.json({ error: "짧은 링크를 쓸 수 없어요" }, { status: 503 });

  const body = (await req.json().catch(() => null)) as { target?: unknown; keep?: unknown } | null;
  const target = validTarget(body?.target);
  if (!target) return Response.json({ error: "줄일 수 없는 주소예요" }, { status: 400 });
  try {
    const id = await createShortLink(target, clientIp(req), body?.keep === true);
    return Response.json({ url: `${SITE_URL}/s/${id}` }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof ShortLinkLimitError) return Response.json({ error: err.message }, { status: 429 });
    console.warn("[short] 만들기 실패", err instanceof Error ? err.message : err);
    return Response.json({ error: "짧은 링크를 만들지 못했어요" }, { status: 500 });
  }
}
