"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import PlaceSearch from "@/components/course/PlaceSearch";
import PlaceThumb from "@/components/course/PlaceThumb";
import { logEvent } from "@/lib/analytics";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import type { Place } from "@/lib/course/types";
import { decodeCourse } from "@/lib/course/share";
import {
  NAME_MAX,
  NOTE_MAX,
  OTHER,
  pollStops,
  resultCourseUrl,
  suggestionsFor,
  tally,
  type Picks,
  type PollData,
  type PollSuggestion,
  type SuggestedPlace,
} from "@/lib/poll";
import { card } from "@/components/ui/toss";

/** searchEnabled: 서버에 네이버 검색 키가 있으면 "다른 데 가요"에서 장소를 찾아 추천할 수 있다 (없으면 한마디만) */
type Props = { initial: PollData; siteUrl: string; searchEnabled: boolean };
type Suggestions = Record<number, PollSuggestion>;

/** 결과 새로고침 간격 (친구들이 투표하는 동안 열어 두면 자동으로 바뀐다) / 이만큼 아무 변화가 없으면 새로고침을 멈춘다 */
const REFRESH_MS = 10_000;
const IDLE_STOP_MS = 30 * 60_000;
const VOTER_KEY = "bcourse:voter:v1";
const NAME_KEY = "bcourse:voter-name:v1";
const picksKey = (id: string) => `bcourse:poll:${id}:picks`;
const suggestKey = (id: string) => `bcourse:poll:${id}:suggest`;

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

/** 어떤 곳인지 바로 알 수 있게 업종 · 동네 */
const placeSub = (p: Pick<Place, "category" | "address">) =>
  [p.category.split(" > ").slice(-1)[0], p.address.split(" ").slice(1, 3).join(" ")].filter(Boolean).join(" · ");

/** 추천으로 보낼 장소 정보만 (검색 결과의 거리·링크 등은 뺀다) */
const toSuggested = ({ id, name, category, address, lat, lng }: Place): SuggestedPlace => ({ id, name, category, address, lat, lng });

/** 보낼 추천: "다른 데 가요"를 고른 칸에서, 장소나 한마디가 있는 것만 */
function suggestionsToSend(suggest: Suggestions, picks: Picks): Suggestions {
  const out: Suggestions = {};
  for (const [key, s] of Object.entries(suggest)) {
    const i = Number(key);
    const note = s.note?.trim();
    if (picks[i] !== OTHER || (!s.place && !note)) continue;
    out[i] = { ...(s.place ? { place: s.place } : {}), ...(note ? { note } : {}) };
  }
  return out;
}

/** 투표하면서 어떤 곳인지 바로 확인: 네이버 지도(사진·리뷰·영업시간)를 새 창으로 */
function MapButton({ place, small = false }: { place: Pick<Place, "name" | "address">; small?: boolean }) {
  return (
    <a
      href={naverPlaceSearchUrl(place)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => logEvent("poll_open_map")}
      aria-label={`${place.name} 네이버 지도에서 보기`}
      className={`flex shrink-0 flex-col items-center justify-center gap-0.5 border-line-soft text-[#03c75a] transition-colors hover:border-[#03c75a] hover:bg-[#03c75a]/5 ${
        small ? "h-11 w-11 rounded-lg border bg-white" : "w-12 rounded-xl border-2 sm:w-14"
      }`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className={`fill-current ${small ? "h-4 w-4" : "h-5 w-5"}`}>
        <path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
      </svg>
      <span className={`font-bold ${small ? "text-[10px]" : "text-[11px]"}`}>지도</span>
    </a>
  );
}

/** 투표한 사람 이름표. 내 이름은 진하게 */
function NameChip({ name, mine }: { name: string; mine: boolean }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11.5px] font-bold leading-4 ${mine ? "bg-brand text-white" : "bg-white text-brand-strong ring-1 ring-brand/20"}`}
    >
      {name}
      {mine && <span className="sr-only"> (나)</span>}
    </span>
  );
}

/**
 * 받은 링크로 들어와 장소마다 고르고, 모두의 결과를 실시간으로 본다.
 * 장소마다 사진·만든 사람 메모, 선택지마다 누가 골랐는지와 표 수를 보여 주고,
 * "다른 데 가요"를 고른 사람은 가고 싶은 곳을 찾아 추천하거나 한마디를 남길 수 있다 (안 해도 된다)
 */
export default function VoteBoard({ initial, siteUrl, searchEnabled }: Props) {
  const [poll, setPoll] = useState(initial);
  const course = useMemo(() => decodeCourse(poll.course), [poll.course]);
  const stops = useMemo(() => (course ? pollStops(course) : []), [course]);
  const tallies = tally(stops, poll.votes);

  // 이름·고른 것·추천은 이 브라우저에 기억해 두고, 다시 들어오면 "표 고치기"로 보여준다
  const [name, setName] = useState("");
  const [picks, setPicks] = useState<Picks>({});
  const [suggest, setSuggest] = useState<Suggestions>({});
  /** 장소 찾기 칸이 열린 칸 번호 */
  const [searchFor, setSearchFor] = useState<number | null>(null);
  const [voted, setVoted] = useState(false);
  /** 마지막으로 투표한 이름 (결과에서 내 이름표를 진하게) */
  const [myName, setMyName] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    // 저장된 이름·선택 불러오기 (브라우저에서만 읽을 수 있어 화면이 뜬 뒤에 채운다)
    /* eslint-disable react-hooks/set-state-in-effect */
    const savedName = readStorage(NAME_KEY) ?? "";
    setName(savedName);
    try {
      const saved = JSON.parse(readStorage(picksKey(poll.id)) ?? "null") as Picks | null;
      if (saved) {
        setPicks(saved);
        setVoted(true);
        setMyName(savedName || null);
      }
      const savedSuggest = JSON.parse(readStorage(suggestKey(poll.id)) ?? "null") as Suggestions | null;
      if (savedSuggest && typeof savedSuggest === "object") setSuggest(savedSuggest);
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

  /** 한 칸의 추천 고치기 (장소 또는 한마디) */
  function editSuggestion(i: number, change: Partial<PollSuggestion>) {
    setSuggest((cur) => {
      const next = { ...cur[i], ...change };
      if (!next.place) delete next.place;
      return { ...cur, [i]: next };
    });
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
    const sendSuggest = suggestionsToSend(suggest, picks);
    const suggested = Object.keys(sendSuggest).length;
    setSending(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/polls/${poll.id}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voterId: voterId(), name: cleanName, picks, suggest: sendSuggest }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "투표하지 못했어요");
      writeStorage(NAME_KEY, cleanName);
      writeStorage(picksKey(poll.id), JSON.stringify(picks));
      writeStorage(suggestKey(poll.id), JSON.stringify(sendSuggest));
      logEvent("poll_vote", { again: voted, places: Object.keys(picks).length, suggested });
      setVoted(true);
      setMyName(cleanName);
      setSearchFor(null);
      setMessage(suggested > 0 ? "투표했어요! 추천한 곳도 친구들에게 보여요." : "투표했어요! 친구들 결과도 여기서 바로 바뀌어요.");
      const fresh = await fetch(`/api/polls/${poll.id}`);
      if (fresh.ok) setPoll((await fresh.json()) as PollData);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "투표하지 못했어요");
    } finally {
      setSending(false);
    }
  }

  const voters = poll.votes.map((v) => v.name);
  const resultHref = resultCourseUrl(siteUrl, course, stops, tallies, poll.votes).replace(siteUrl.replace(/\/+$/, ""), "");
  const submitLabel = voted ? "표 고치기" : "투표하기";

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2 rounded-card bg-white px-5 py-4 shadow-card">
        <span className="text-sm font-bold text-ink">지금까지 {voters.length}명 투표</span>
        {voters.length > 0 && (
          <span className="flex flex-wrap gap-1">
            {voters.map((v, k) => (
              <NameChip key={k} name={v} mine={v === myName} />
            ))}
          </span>
        )}
      </section>

      <ol className="flex flex-col gap-3">
        {stops.map((s, i) => {
          const t = tallies[i];
          const options: { choice: number; label: string; sub: string; planB: boolean; place?: Place }[] = [
            ...s.options.map((p, j) => ({ choice: j, label: p.name, sub: placeSub(p), planB: j > 0, place: p })),
            { choice: OTHER, label: "다른 데 가요", sub: "여긴 패스 · 다른 곳 추천 가능", planB: false },
          ];
          const mine = suggest[i];
          const others = suggestionsFor(poll.votes, i);
          return (
            <li key={s.stop.key} className={card}>
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-brand px-2 text-[13px] font-extrabold text-white">{i + 1}</span>
                  <span className="text-[15px] font-bold text-ink">{s.options.length > 1 ? "어디가 좋아요?" : `${s.stop.place.name} 어때요?`}</span>
                  {t.total > 0 && <span className="ml-auto shrink-0 text-xs font-bold text-ink-sub">{t.total}명 투표</span>}
                </div>
                {/* 코스를 만든 사람이 이 장소에 남긴 메모 (예약 시간·주문할 것 등) */}
                {s.stop.memo && (
                  <p className="flex w-fit max-w-full items-start gap-1.5 rounded-lg bg-[#fff4d6] px-2.5 py-1.5 text-[13px] font-semibold leading-[19px] text-[#7a5600]">
                    <span aria-hidden="true">📝</span>
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                      <span className="sr-only">메모: </span>
                      {s.stop.memo}
                    </span>
                  </p>
                )}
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
                        className={`relative flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden rounded-xl border-2 py-2.5 pl-2 pr-3 text-left transition-colors sm:gap-3 sm:pl-2.5 sm:pr-3.5 ${
                          selected ? "border-brand bg-brand-soft/40" : "border-line-soft hover:border-line"
                        }`}
                      >
                        {/* 득표 비율 막대 */}
                        <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-brand-soft/70 transition-all" style={{ width: `${share * 100}%` }} />
                        {o.place ? (
                          <PlaceThumb place={o.place} className="h-12 w-12 rounded-lg sm:h-14 sm:w-14" />
                        ) : (
                          <span aria-hidden="true" className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-surface text-2xl sm:h-14 sm:w-14">
                            🙅
                          </span>
                        )}
                        <span className="relative flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span className={`min-w-0 break-words text-[15px] font-bold leading-5 [overflow-wrap:anywhere] ${o.choice === OTHER ? "text-ink-sub" : "text-ink"}`}>{o.label}</span>
                            {o.planB && <span className="shrink-0 rounded-full bg-white px-1.5 text-[11px] font-bold text-ink-muted">Plan B</span>}
                            {leading && <span className="shrink-0 text-[11px] font-bold text-brand">1위</span>}
                          </span>
                          <span className="truncate text-xs text-ink-muted">{o.sub}</span>
                          {/* 누가 여기를 골랐는지 */}
                          {names.length > 0 && (
                            <span className="mt-1 flex flex-wrap gap-1">
                              {names.map((n, k) => (
                                <NameChip key={k} name={n} mine={n === myName} />
                              ))}
                            </span>
                          )}
                        </span>
                        <span className="relative flex shrink-0 flex-col items-end">
                          <b className={`text-base font-extrabold ${names.length > 0 ? "text-ink" : "text-ink-muted"}`}>{names.length}표</b>
                          {names.length > 0 && <span className="text-[11px] font-semibold text-ink-muted">{Math.round(share * 100)}%</span>}
                        </span>
                      </button>
                      {o.place && <MapButton place={o.place} />}
                    </li>
                  );
                })}
              </ul>

              {/* 내가 "다른 데 가요"를 골랐으면: 가고 싶은 곳 추천 (안 해도 된다) */}
              {picks[i] === OTHER && (
                <div className="flex flex-col gap-2 rounded-xl border-2 border-dashed border-line p-3">
                  <span className="text-[13px] font-bold text-ink">
                    💡 가고 싶은 다른 곳이 있으면 추천해 주세요 <span className="font-medium text-ink-muted">(안 해도 돼요)</span>
                  </span>
                  {mine?.place ? (
                    <div className="flex items-center gap-2.5 rounded-xl bg-surface-soft p-2">
                      <PlaceThumb place={mine.place} className="h-11 w-11 rounded-lg" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <b className="truncate text-sm font-bold text-ink">{mine.place.name}</b>
                        <span className="truncate text-xs text-ink-muted">{placeSub(mine.place)}</span>
                      </span>
                      {searchEnabled && (
                        <button type="button" onClick={() => setSearchFor(i)} className="h-8 shrink-0 rounded-lg bg-white px-2.5 text-xs font-bold text-ink-sub shadow-sm hover:text-brand">
                          바꾸기
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => editSuggestion(i, { place: undefined })}
                        aria-label={`추천 장소 ${mine.place.name} 빼기`}
                        className="h-8 shrink-0 rounded-lg bg-white px-2.5 text-xs font-bold text-ink-sub shadow-sm hover:text-danger"
                      >
                        빼기
                      </button>
                    </div>
                  ) : (
                    searchEnabled &&
                    searchFor !== i && (
                      <button
                        type="button"
                        onClick={() => setSearchFor(i)}
                        className="h-10 rounded-xl bg-white text-sm font-bold text-brand ring-1 ring-line hover:ring-brand"
                      >
                        ＋ 추천할 장소 찾기
                      </button>
                    )
                  )}
                  {searchEnabled && searchFor === i && (
                    <div className="flex flex-col gap-2 rounded-xl bg-white p-2.5 ring-1 ring-line-soft">
                      <PlaceSearch
                        // 이 장소 근처부터 찾는다
                        origin={{ lat: s.stop.place.lat, lng: s.stop.place.lng, name: s.stop.place.name, area: s.stop.place.address }}
                        keywordEnabled
                        actionLabel="추천"
                        usedLabel="후보에 있음"
                        usedIds={new Set(s.options.map((p) => p.id))}
                        placeholder="예: 근처 조용한 카페, 파스타 맛집"
                        maxResults={5}
                        onSelect={(p) => {
                          editSuggestion(i, { place: toSuggested(p) });
                          setSearchFor(null);
                          logEvent("poll_suggest_place");
                        }}
                        onOpenDetail={(p) => window.open(naverPlaceSearchUrl(p), "_blank", "noopener,noreferrer")}
                      />
                      <button type="button" onClick={() => setSearchFor(null)} className="self-end px-1 text-xs font-bold text-ink-muted hover:text-ink">
                        찾기 닫기
                      </button>
                    </div>
                  )}
                  <input
                    value={mine?.note ?? ""}
                    onChange={(e) => editSuggestion(i, { note: e.target.value.slice(0, NOTE_MAX) })}
                    maxLength={NOTE_MAX}
                    placeholder="한마디 (선택) 예: 여긴 웨이팅이 너무 길대요"
                    aria-label={`${i + 1}번 장소에 남길 한마디`}
                    className="h-10 min-w-0 rounded-xl bg-surface px-3 text-base sm:text-sm text-ink outline-none placeholder:text-ink-muted focus:ring-2 focus:ring-brand"
                  />
                  <span className="px-1 text-[11.5px] text-ink-muted">아래 ‘{submitLabel}’를 누르면 같이 보내져요. 추천한 곳은 투표 결과 코스에 Plan B로 담겨요.</span>
                </div>
              )}

              {/* 다른 데 가요를 고른 친구들이 남긴 추천 */}
              {others.length > 0 && (
                <div className="flex flex-col gap-2 rounded-xl bg-surface-soft p-3">
                  <span className="text-xs font-extrabold text-ink-sub">💡 친구들이 추천한 다른 곳 {others.length}</span>
                  <ul className="flex flex-col gap-2">
                    {others.map((sg, k) => (
                      <li key={k} className="flex items-center gap-2.5">
                        {sg.place ? (
                          <PlaceThumb place={sg.place} className="h-11 w-11 rounded-lg" />
                        ) : (
                          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white text-xl">
                            💬
                          </span>
                        )}
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          {sg.place && (
                            <>
                              <b className="break-words text-sm font-bold leading-5 text-ink [overflow-wrap:anywhere]">{sg.place.name}</b>
                              <span className="truncate text-xs text-ink-muted">{placeSub(sg.place)}</span>
                            </>
                          )}
                          <span className="break-words text-xs text-ink-sub [overflow-wrap:anywhere]">
                            <b className="font-bold text-brand-strong">{sg.name}</b>
                            {sg.place ? " 추천" : ""}
                            {sg.note && <> · “{sg.note}”</>}
                          </span>
                        </span>
                        {sg.place && <MapButton place={sg.place} small />}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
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
            className="h-12 min-w-0 flex-1 rounded-xl bg-surface px-4 text-base sm:text-[15px] text-ink outline-none focus:ring-2 focus:ring-brand"
          />
          <button
            type="button"
            onClick={submit}
            disabled={sending}
            className="h-12 shrink-0 rounded-xl bg-brand px-5 text-[15px] font-bold text-white transition-colors hover:bg-brand-strong disabled:opacity-60"
          >
            {sending ? "보내는 중…" : submitLabel}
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
        <span className="text-[13px] text-ink-muted">
          표를 가장 많이 받은 곳으로 코스를 정리해 시간표와 길찾기까지 열어요. 진 후보와 친구들이 추천한 곳은 Plan B로 남아요(장소마다 3곳까지).
        </span>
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
