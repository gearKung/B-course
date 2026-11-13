import type { NextRequest } from "next/server";
import { clientIp, guardRequest } from "@/lib/api-guard";
import { decodeCourse } from "@/lib/course/share";
import { pollStops } from "@/lib/poll";
import { createPoll, isPollEnabled, PollLimitError } from "@/lib/poll-store";

/** 코스 링크 데이터(?c=)가 이보다 길면 받지 않는다 (장소 20곳 + Plan B여도 충분, 그보다 길면 비정상 요청) */
const MAX_COURSE_LENGTH = 12_000;

/** POST /api/polls { c: 코스 데이터 } → { id } — 친구 투표 만들기 */
export async function POST(req: NextRequest) {
  const blocked = guardRequest(req, "poll-create");
  if (blocked) return blocked;
  if (!isPollEnabled()) return Response.json({ error: "투표 기능을 준비 중이에요" }, { status: 503 });

  const body = (await req.json().catch(() => null)) as { c?: unknown } | null;
  const encoded = typeof body?.c === "string" ? body.c : "";
  const course = encoded.length <= MAX_COURSE_LENGTH ? decodeCourse(encoded) : null;
  if (!course || pollStops(course).length === 0) {
    return Response.json({ error: "투표할 장소가 있는 코스가 필요해요" }, { status: 400 });
  }
  try {
    const title = course.title || `${pollStops(course)[0].stop.place.name} 코스`;
    const id = await createPoll(encoded, title.slice(0, 60), clientIp(req));
    return Response.json({ id }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof PollLimitError) return Response.json({ error: err.message }, { status: 429 });
    console.warn("[poll] 만들기 실패", err instanceof Error ? err.message : err);
    return Response.json({ error: "투표를 만들지 못했어요. 잠시 후 다시 시도해주세요" }, { status: 500 });
  }
}
