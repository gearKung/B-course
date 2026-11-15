"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { logEvent } from "@/lib/analytics";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import type { Place } from "@/lib/course/types";
import { decodeCourse } from "@/lib/course/share";
import { NAME_MAX, OTHER, pollStops, resultCourseUrl, tally, type Picks, type PollData } from "@/lib/poll";

type Props = { initial: PollData; siteUrl: string };

/** 결과 새로고침 간격 (친구들이 투표하는 동안 열어 두면 자동으로 바뀐다) / 이만큼 아무 변화가 없으면 새로고침을 멈춘다 */
const REFRESH_MS = 10_000;
const IDLE_STOP_MS = 30 * 60_000;
const VOTER_KEY = "bcourse:voter:v1";
const NAME_KEY = "bcourse:voter-name:v1";
const picksKey = (id: string) => `bcourse:poll:${id}:picks`;

function readStorage(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 사생활 보호 모드 등에선 저장하지 못해도 투표는 된다 (다시 들어오면 새 투표자로 보일 뿐)
  }
}

/** 이 브라우저의 투표자 ID (없으면 만든다). 서버는 이 값으로 같은 사람의 표를 고쳐 쓴다 */
function voterId() {
  const saved = readStorage(VOTER_KEY);
  if (saved && /^[A-Za-z0-9-]{16,64}$/.test(saved)) return saved;
  const id = crypto.randomUUID();
  writeStorage(VOTER_KEY, id);
  return id;
}

/** 받은 링크로 들어와 장소마다 고르고, 모두의 결과를 실시간으로 본다 */
export default function VoteBoard({ initial, siteUrl }: Props) {
  const [poll, setPoll] = useState(initial);
  const course = useMemo(() => decodeCourse(poll.course), [poll.course]);
  const stops = useMemo(() => (course ? pollStops(course) : []), [course]);
  const tallies = tally(stops, poll.votes);

  // 이름·고른 것은 이 브라우저에 기억해 두고, 다시 들어오면 "표 고치기"로 보여준다
  const [name, setName] = useState("");
  const [picks, setPicks] = useState<Picks>({});
  const [voted, setVoted] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    // 저장된 이름·선택 불러오기 (브라우저에서만 읽을 수 있어 화면이 뜬 뒤에 채운다)
    /* eslint-disable react-hooks/set-state-in-effect */
    setName(readStorage(NAME_KEY) ?? "");
    try {
      const saved = JSON.parse(readStorage(picksKey(poll.id)) ?? "null") as Picks | null;
      if (saved) {
        setPicks(saved);
        setVoted(true);
      }
    } catch {
      // 저장값이 깨졌으면 새로 고른다
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [poll.id]);

  useEffect(() => {
    // 탭이 보일 때만, 표 수가 30분 동안 그대로면 멈춘다 (열어 둔 채 잊어도 저장소를 계속 부르지 않게)
    let lastChange = Date.now();
    let lastCount = -1;
    const timer = setInterval(async () => {
      if (document.hidden) return;
      if (Date.now() - lastChange > IDLE_STOP_MS) {
        clearInterval(timer);
        return;
      }
      const res = await fetch(`/api/polls/${poll.id}`).catch(() => null);
      if (!res?.ok) return;
      const fresh = (await res.json().catch(() => null)) as PollData | null;
      if (!fresh) return;
      const count = fresh.votes.reduce((sum, v) => sum + v.at, 0);
      if (count !== lastCount) {
        lastCount = count;
        lastChange = Date.now();
      }
      setPoll(fresh);
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [poll.id]);

  if (!course || stops.length === 0) {
    return <p className="rounded-card bg-white p-5 text-sm text-danger shadow-card">투표 내용을 읽지 못했어요.</p>;
  }

  async function submit() {
    const cleanName = name.trim();
    if (!cleanName) {
      setMessage("이름(별명)을 적어 주세요. 누가 어디를 골랐는지 보여요.");
      return;
    }
    if (Object.keys(picks).length === 0) {
      setMessage("장소를 하나 이상 골라 주세요.");
      return;
    }
    setSending(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/polls/${poll.id}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voterId: voterId(), name: cleanName, picks }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "투표하지 못했어요");
      writeStorage(NAME_KEY, cleanName);
      writeStorage(picksKey(poll.id), JSON.stringify(picks));
      logEvent("poll_vote", { again: voted, places: Object.keys(picks).length });
      setVoted(true);
      setMessage("투표했어요! 친구들 결과도 여기서 바로 바뀌어요.");
      const fresh = await fetch(`/api/polls/${poll.id}`);
      if (fresh.ok) setPoll((await fresh.json()) as PollData);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "투표하지 못했어요");
    } finally {
      setSending(false);
    }
  }

  const voters = poll.votes.map((v) => v.name);
  const resultHref = resultCourseUrl(siteUrl, course, stops, tallies).replace(siteUrl.replace(/\/+$/, ""), "");

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card bg-white px-5 py-4 shadow-card">
        <span className="text-sm font-bold text-ink">지금까지 {voters.length}명 투표</span>
        {voters.length > 0 && <span className="min-w-0 truncate text-[13px] text-ink-muted">{voters.join(", ")}</span>}
      </section>

      <ol className="flex flex-col gap-3">
        {stops.map((s, i) => {
          const t = tallies[i];
          const options: { choice: number; label: string; sub: string; planB: boolean; place?: Place }[] = [
            ...s.options.map((p, j) => ({
              choice: j,
              label: p.name,
              // 어떤 곳인지 바로 알 수 있게 업종 · 동네
              sub: [p.category.split(" > ").slice(-1)[0], p.address.split(" ").slice(1, 3).join(" ")].filter(Boolean).join(" · "),
              planB: j > 0,
              place: p,
            })),
            { choice: OTHER, label: "다른 데 가요", sub: "여긴 패스", planB: false },
          ];
          return (
            <li key={s.stop.key} className="flex flex-col gap-3 rounded-card bg-white p-5 shadow-card">
              <div className="flex items-center gap-2">
                <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-brand px-2 text-[13px] font-extrabold text-white">{i + 1}</span>
                <span className="text-[15px] font-bold text-ink">{s.options.length > 1 ? "어디가 좋아요?" : `${s.stop.place.name} 어때요?`}</span>
                {t.total > 0 && <span className="ml-auto text-xs text-ink-muted">{t.total}표</span>}
              </div>
              <ul className="flex flex-col gap-2">
                {options.map((o) => {
                  const names = t.counts.get(o.choice) ?? [];
                  const share = t.total ? names.length / t.total : 0;
                  const selected = picks[i] === o.choice;
                  // 실제로 표를 받은 장소만 1위 표시 ("다른 데 가요"에만 표가 있으면 1위 없음)
                  const leading = o.choice !== OTHER && names.length > 0 && t.winner === o.choice;
                  return (
                    <li key={o.choice} className="flex items-stretch gap-2">
                      <button
                        type="button"
                        onClick={() => setPicks((cur) => ({ ...cur, [i]: o.choice }))}
                        aria-pressed={selected}
                        className={`relative flex min-w-0 flex-1 items-center gap-3 overflow-hidden rounded-xl border-2 px-3.5 py-3 text-left transition-colors ${
                          selected ? "border-brand bg-brand-soft/40" : "border-line-soft hover:border-line"
                        }`}
                      >
                        {/* 득표 비율 막대 */}
                        <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-brand-soft/70 transition-all" style={{ width: `${share * 100}%` }} />
                        <span className="relative flex min-w-0 flex-1 flex-col">
                          <span className="flex items-center gap-1.5">
                            <span className={`truncate text-[15px] font-bold ${o.choice === OTHER ? "text-ink-sub" : "text-ink"}`}>{o.label}</span>
                            {o.planB && <span className="shrink-0 rounded-full bg-white px-1.5 text-[11px] font-bold text-ink-muted">Plan B</span>}
                            {leading && <span className="shrink-0 text-[11px] font-bold text-brand">1위</span>}
                          </span>
                          <span className="truncate text-xs text-ink-muted">{o.sub}</span>
                          {names.length > 0 && <span className="truncate text-xs font-semibold text-brand-strong">🙋 {names.join(", ")}</span>}
                        </span>
                        <span className="relative shrink-0 text-sm font-bold text-ink-sub">{names.length > 0 ? `${names.length}표` : ""}</span>
                      </button>
                      {/* 투표하면서 어떤 곳인지 바로 확인: 네이버 지도(사진·리뷰·영업시간)를 새 창으로 */}
                      {o.place && (
                        <a
                          href={naverPlaceSearchUrl(o.place)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => logEvent("poll_open_map")}
                          aria-label={`${o.label} 네이버 지도에서 보기`}
                          className="flex w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-line-soft text-[#03c75a] transition-colors hover:border-[#03c75a] hover:bg-[#03c75a]/5"
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 fill-current">
                            <path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
                          </svg>
                          <span className="text-[11px] font-bold">지도</span>
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ol>

      <section className="sticky bottom-3 z-10 flex flex-col gap-2 rounded-card bg-white p-4 shadow-card-hover">
        <div className="flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, NAME_MAX))}
            placeholder="내 이름(별명)"
            aria-label="내 이름(별명)"
            className="h-12 min-w-0 flex-1 rounded-xl bg-surface px-4 text-[15px] text-ink outline-none focus:ring-2 focus:ring-brand"
          />
          <button
            type="button"
            onClick={submit}
            disabled={sending}
            className="h-12 shrink-0 rounded-xl bg-brand px-5 text-[15px] font-bold text-white transition-colors hover:bg-brand-strong disabled:opacity-60"
          >
            {sending ? "보내는 중…" : voted ? "표 고치기" : "투표하기"}
          </button>
        </div>
        {message && (
          <p role="status" className="text-[13px] text-ink-sub">
            {message}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-card bg-white p-5 shadow-card">
        <span className="text-[15px] font-bold text-ink">투표가 끝났다면</span>
        <span className="text-[13px] text-ink-muted">표를 가장 많이 받은 곳으로 코스를 정리해 시간표와 길찾기까지 열어요. 진 후보는 Plan B로 남아요.</span>
        <div className="mt-1 flex flex-wrap gap-2">
          <Link href={resultHref} className="flex h-11 items-center rounded-xl bg-ink px-4 text-sm font-bold text-white hover:opacity-90">
            투표 결과로 코스 열기 →
          </Link>
          <Link href="/" className="flex h-11 items-center rounded-xl bg-surface px-4 text-sm font-bold text-ink-sub hover:bg-line-soft">
            나도 새 코스 짜기
          </Link>
        </div>
      </section>
    </div>
  );
}
