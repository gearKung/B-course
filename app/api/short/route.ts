import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { createShortLink, isShortLinkEnabled, ShortLinkLimitError, validTarget } from "@/lib/short-link";
import { SITE_URL } from "@/lib/site";

/** POST /api/short { target: "/?c=…" | "/midpoint?p=…" } → { url: "https://www.bcourse.co.kr/s/abc12345" } */
export async function POST(req: NextRequest) {
  const blocked = guardRequest(req, "short");
  if (blocked) return blocked;
  if (!isShortLinkEnabled()) return Response.json({ error: "짧은 링크를 쓸 수 없어요" }, { status: 503 });

  const body = (await req.json().catch(() => null)) as { target?: unknown } | null;
  const target = validTarget(body?.target);
  if (!target) return Response.json({ error: "줄일 수 없는 주소예요" }, { status: 400 });
  try {
    const id = await createShortLink(target);
    return Response.json({ url: `${SITE_URL}/s/${id}` }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof ShortLinkLimitError) return Response.json({ error: err.message }, { status: 429 });
    console.warn("[short] 만들기 실패", err instanceof Error ? err.message : err);
    return Response.json({ error: "짧은 링크를 만들지 못했어요" }, { status: 500 });
  }
}
