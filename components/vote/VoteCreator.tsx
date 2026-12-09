"use client";

import { useEffect, useState } from "react";
import { logEvent } from "@/lib/analytics";
import { encodeCourse } from "@/lib/course/share";
import type { CourseState } from "@/lib/course/types";
import { KAKAO_JS_KEY, loadKakaoSdk, shareCourseToKakao } from "@/lib/kakao-share";
import { rememberPoll } from "@/lib/my-polls";
import { pollStops } from "@/lib/poll";
import { sectionDesc } from "@/components/ui/toss";

type Props = { state: CourseState; siteUrl: string };

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/**
 * "친구들과 투표로 정하기": 지금 코스로 투표를 만들고(서버 저장, 30일) 투표 링크를 단톡방에 보낸다.
 * 장소마다 Plan B 후보가 있으면 그중에서, 없으면 "좋아요 / 다른 데 가요"로 고른다.
 */
export default function VoteCreator({ state, siteUrl }: Props) {
  const [link, setLink] = useState<string | null>(null);
  const [linkFor, setLinkFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 안내 문구는 만든 그 코스에만 보인다 (코스를 고치면 예전 "복사했어요" 문구가 남지 않게)
  const [note, setNote] = useState<{ text: string; for: string } | null>(null);
  const [kakao, setKakao] = useState<KakaoSdk | null>(null);

  const snapshot = { title: state.title, stops: state.stops, anchorKey: state.anchorKey, startTime: state.startTime, date: state.date, travelPref: state.travelPref };
  const encoded = encodeCourse(snapshot);
  const message = note && note.for === encoded ? note.text : null;
  const setMessage = (text: string | null) => setNote(text ? { text, for: encoded } : null);
  const stops = pollStops(snapshot);
  const title = state.title || `${stops[0]?.stop.place.name ?? ""} 코스`;
  const withPlanB = stops.filter((s) => s.options.length > 1).length;
  // 코스를 고치면 예전 투표 링크는 숨긴다 (고친 코스로 다시 만들게)
  const currentLink = linkFor === encoded ? link : null;

  useEffect(() => {
    if (!KAKAO_JS_KEY) return;
    let cancelled = false;
    loadKakaoSdk()
      .then((sdk) => !cancelled && setKakao(sdk))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function create() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/polls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ c: encoded }) });
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error ?? "투표를 만들지 못했어요");
      setLink(`${siteUrl.replace(/\/+$/, "")}/vote/${data.id}`);
      // 홈 "내가 만든 투표"에서 다시 찾을 수 있게
      rememberPoll({ id: data.id, title, createdAt: Date.now() });
      setLinkFor(encoded);
      logEvent("poll_create", { places: stops.length, planB: withPlanB });
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "투표를 만들지 못했어요");
    } finally {
      setBusy(false);
    }
  }

  function shareKakao() {
    if (!kakao || !currentLink) return;
    logEvent("poll_share", { via: "kakao" });
    shareCourseToKakao(kakao, {
      title: `🗳️ ${title} 어때? 투표해 줘`,
      description: stops.map((s) => s.stop.place.name).join(" → "),
      url: currentLink,
      imageUrl: `${siteUrl.replace(/\/+$/, "")}/og?c=${encoded}`,
      buttonTitle: "투표하러 가기",
    });
  }

  async function shareLink() {
    if (!currentLink) return;
    logEvent("poll_share", { via: "link" });
    if (navigator.share && isMobile()) {
      try {
        await navigator.share({ title: `${title} 투표`, text: `${title} 어때? 여기서 투표해 줘`, url: currentLink });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(currentLink);
      setMessage("투표 링크를 복사했어요. 단톡방에 붙여넣어 보내세요!");
    } catch {
      window.prompt("아래 링크를 복사해 보내세요", currentLink);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-line-soft bg-surface-soft p-4">
      <div className="flex flex-col gap-0.5">
        <span className="text-[15px] font-bold text-ink">🗳️ 친구들과 투표로 정하기</span>
        <span className={sectionDesc}>
          {withPlanB > 0
            ? `장소마다 메인과 Plan B 중 어디가 좋은지 투표해요. 사진·메모도 같이 보이고, 결과대로 코스가 정리돼요.`
            : "장소마다 좋아요 / 다른 데 가요로 의견을 모아요. Plan B 후보를 담아 두면 후보 중에서 고르게 할 수 있어요."}{" "}
          ‘다른 데 가요’를 고른 친구는 가고 싶은 곳을 추천할 수 있어요.
        </span>
      </div>
      {!currentLink ? (
        <button
          type="button"
          onClick={create}
          disabled={busy || stops.length === 0}
          className="h-11 rounded-xl bg-ink text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "투표 만드는 중…" : "투표 링크 만들기"}
        </button>
      ) : (
        <div className="flex flex-wrap gap-2">
          {KAKAO_JS_KEY && (
            <button type="button" onClick={shareKakao} disabled={!kakao} className="h-11 flex-1 rounded-xl bg-[#FEE500] px-3 text-sm font-bold text-[#191919] disabled:opacity-50">
              카카오톡으로 투표 보내기
            </button>
          )}
          <button type="button" onClick={shareLink} className="h-11 flex-1 rounded-xl bg-white px-3 text-sm font-bold text-ink-sub shadow-sm">
            링크 복사
          </button>
          <a href={currentLink} target="_blank" rel="noopener" className="flex h-11 items-center rounded-xl px-3 text-sm font-bold text-brand hover:underline">
            투표 화면 보기 ↗
          </a>
        </div>
      )}
      {message && (
        <p role="status" className="text-[13px] text-ink-sub">
          {message}
        </p>
      )}
    </div>
  );
}
