import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { getPoll, isPollEnabled } from "@/lib/poll-store";

/** GET /api/polls/:id → 투표 내용과 지금까지의 표 (투표자 ID는 내보내지 않는다) */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/polls/[id]">) {
  const blocked = guardRequest(req, "poll");
  if (blocked) return blocked;
  if (!isPollEnabled()) return Response.json({ error: "투표 기능을 준비 중이에요" }, { status: 503 });

  const { id } = await ctx.params;
  try {
    const poll = await getPoll(id);
    if (!poll) return Response.json({ error: "투표를 찾을 수 없어요. 30일이 지나 사라졌을 수 있어요" }, { status: 404 });
    return Response.json(poll, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.warn("[poll] 불러오기 실패", err instanceof Error ? err.message : err);
    return Response.json({ error: "투표를 불러오지 못했어요" }, { status: 500 });
  }
}
