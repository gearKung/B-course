import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { decodeCourse } from "@/lib/course/share";
import { cleanName, cleanPicks, cleanSuggestions, MAX_VOTERS, pollStops } from "@/lib/poll";
import { getPoll, isPollEnabled, saveVote } from "@/lib/poll-store";

/**
 * POST /api/polls/:id/vote { voterId, name, picks, suggest? } — 투표하기 (같은 voterId면 고쳐 쓰기)
 * voterId는 투표한 브라우저에만 저장된 무작위 값이라, 다른 사람의 표를 덮어쓸 수 없다 (목록에 내보내지 않음).
 * suggest: "다른 데 가요"를 고른 칸에 덧붙인 추천 장소·한마디 { 칸 번호: { place?, note? } } (안 보내도 된다)
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/polls/[id]/vote">) {
  const blocked = guardRequest(req, "poll");
  if (blocked) return blocked;
  if (!isPollEnabled()) return Response.json({ error: "투표 기능을 준비 중이에요" }, { status: 503 });

  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { voterId?: unknown; name?: unknown; picks?: unknown; suggest?: unknown } | null;
  const voterId = typeof body?.voterId === "string" && /^[A-Za-z0-9-]{16,64}$/.test(body.voterId) ? body.voterId : null;
  const name = cleanName(body?.name);
  if (!voterId || !name) return Response.json({ error: "이름을 적어 주세요" }, { status: 400 });

  try {
    const poll = await getPoll(id);
    const course = poll ? decodeCourse(poll.course) : null;
    if (!poll || !course) return Response.json({ error: "투표를 찾을 수 없어요" }, { status: 404 });
    const stops = pollStops(course);
    const picks = cleanPicks(body?.picks, stops);
    if (Object.keys(picks).length === 0) return Response.json({ error: "장소를 하나 이상 골라 주세요" }, { status: 400 });
    const suggest = cleanSuggestions(body?.suggest, picks, stops);

    const ok = await saveVote(id, poll.createdAt, voterId, { name, picks, at: Date.now(), ...(Object.keys(suggest).length ? { suggest } : {}) });
    if (!ok) return Response.json({ error: `한 투표에는 ${MAX_VOTERS}명까지 참여할 수 있어요` }, { status: 409 });
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.warn("[poll] 투표 실패", err instanceof Error ? err.message : err);
    return Response.json({ error: "투표를 저장하지 못했어요. 잠시 후 다시 시도해주세요" }, { status: 500 });
  }
}
