"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import LoginButtons, { ProviderMark, type LoginProvider } from "@/components/auth/LoginButtons";
import CoverPicker, { type CoverChoice } from "@/components/community/CoverPicker";
import Sheet from "@/components/ui/Sheet";
import { btn, chip, sectionDesc } from "@/components/ui/toss";
import { logEvent } from "@/lib/analytics";
import { nameProblem, NICKNAME_MAX, themeOf, TITLE_MAX, USER_THEMES, type CommunityTheme } from "@/lib/community";
import { nightsLabel } from "@/lib/course/date";
import { filledStops } from "@/lib/course/reducer";
import { resolveRegionCenter } from "@/lib/course/regions";
import { buildSchedule, formatClock, isStayStop } from "@/lib/course/schedule";
import { encodeCourse } from "@/lib/course/share";
import type { CourseState } from "@/lib/course/types";

type Auth = {
  user: { nickname: string; provider: LoginProvider; providerLabel: string; displayName: string | null; suggestedName: string } | null;
  providers: LoginProvider[];
};

/** 로그인하고 돌아왔을 때 올리기 창을 바로 다시 연다 (돌아올 주소에 붙는 표시) */
const RESUME_PARAM = "publish";
const LOGIN_RESULT: Record<string, string> = {
  cancel: "로그인을 취소했어요.",
  fail: "로그인하지 못했어요. 잠시 후 다시 시도해 주세요.",
  unavailable: "지금은 그 방법으로 로그인할 수 없어요.",
};

/** 코스 날짜·숙소로 테마 짐작 (올리는 사람이 바꿀 수 있다) */
function guessTheme(state: CourseState, nights: number): CommunityTheme {
  const places = filledStops(state.stops).map((s) => s.place);
  if (places.some((p) => /글램핑|캠핑/.test(p.category))) return "glamping";
  if (nights > 0) return "trip";
  if (state.date && /-12-(2[0-5])$/.test(state.date)) return "christmas";
  if (state.date && /-(12-(2[6-9]|3[01])|01-01)$/.test(state.date)) return "yearend";
  return "date";
}

/**
 * 코스 아래 "모두의 코스에 올리기": 카카오·네이버로 로그인한 뒤 이름·테마·대표 사진을 정해 올리면 /courses 게시판에 보이고 조회수로 순위가 정해진다.
 * 작성자 이름은 로그인 닉네임이다 (누가 올렸는지 분명하게). 대표 사진은 직접 올리거나 코스 장소 사진 중에서 고른다.
 * 메모는 기본으로 빼고, 고르면 같이 올린다 (예약자 이름 등이 들어가기 쉬워서).
 * 로그인하러 나가기 전에 만들던 코스를 저장해 두고(onBeforeLogin), 돌아오면 홈에서 그 코스를 이어 보여 주며 이 창을 다시 연다
 */
export default function PublishCourse({ state, onBeforeLogin }: { state: CourseState; onBeforeLogin?: () => void }) {
  const places = filledStops(state.stops);
  const schedule = state.startTime ? buildSchedule(state.stops, state.startTime, state.travelPref) : null;
  const nights = Math.max(state.nights, schedule?.nights ?? places.filter(isStayStop).length);
  const area = state.region.hotspotId ? resolveRegionCenter(state.region.provinceId, state.region.hotspotId).name : null;
  // 대표 사진 후보: 코스 장소 (같은 숙소를 두 번 담았으면 한 번만)
  const coverPlaces = [...new Map(places.map((s) => [s.place.id, { place: s.place, categoryId: s.categoryId }])).values()];
  const memoCount = places.filter((s) => s.memo.trim()).length;
  // 아직 장소를 정하지 않은 칸(☕ 카페 비워 둠, 빈 숙소 칸)이 있으면 완성된 코스가 아니라 올릴 수 없다
  const unfinished = state.stops.filter((s) => !s.place).length;
  const blocked = places.length < 2 ? "2곳 이상 담으면 올릴 수 있어요" : unfinished > 0 ? `빈 칸 ${unfinished}개를 채우면 올릴 수 있어요` : null;
  // "12:00~18:36" (여러 날이면 "12:00 ~ 3일차 16:15")
  const timeRange = schedule
    ? schedule.overnight
      ? `${formatClock(schedule.start).text} ~ ${schedule.nights + 1}일차 ${formatClock(schedule.end).text}`
      : `${formatClock(schedule.start).text}~${formatClock(schedule.end).text}`
    : "";

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [auth, setAuth] = useState<Auth | null>(null);
  /** 표시 이름 (작성자로 보이는 이름). 정해 둔 이름이 있으면 그걸, 처음이면 로그인 닉네임(가려진 이름이면 빈칸) */
  const [displayName, setDisplayName] = useState("");
  const [theme, setTheme] = useState<CommunityTheme>("date");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [postedId, setPostedId] = useState<string | null>(null);
  const [cover, setCover] = useState<CoverChoice | null>(null);
  const [includeMemos, setIncludeMemos] = useState(false);
  /** 시간표(몇 시에 어디)도 올릴지. 시작 시각을 정한 코스만 고를 수 있다 */
  const [includeTimes, setIncludeTimes] = useState(true);

  // 표시 이름을 적는 동안 바로 알려 준다 (빈칸일 땐 조용히, 올리기 버튼만 막는다)
  const nameInput = displayName.trim();
  const nameError = nameInput.length === 0 ? "" : nameProblem(nameInput);

  function loadAuth() {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json() as Promise<Auth>)
      .then((data) => {
        setAuth({ user: data.user ?? null, providers: data.providers ?? [] });
        setDisplayName(data.user?.suggestedName ?? "");
      })
      .catch(() => setAuth({ user: null, providers: [] }));
  }

  function start(message: string | null = null) {
    loadAuth();
    setTitle(state.title.trim() || `${area ?? places[0]?.place.name ?? ""} ${nights > 0 ? nightsLabel(nights) : "데이트"} 코스`.trim());
    setTheme(guessTheme(state, nights));
    setCover(coverPlaces[0] ? { kind: "place", placeId: coverPlaces[0].place.id } : null);
    setIncludeMemos(false);
    setIncludeTimes(true);
    setError(message);
    setPostedId(null);
    setOpen(true);
  }

  // 로그인하고 돌아왔으면(주소에 ?publish=1) 올리기 창을 바로 다시 연다. 주소의 표시는 지운다
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(RESUME_PARAM)) return;
    const result = url.searchParams.get("login");
    url.searchParams.delete(RESUME_PARAM);
    url.searchParams.delete("login");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    // 주소를 읽어야 해서 화면이 뜬 뒤에 연다
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!blocked) start(result ? (LOGIN_RESULT[result] ?? LOGIN_RESULT.fail) : null);
    // 처음 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function login(provider: LoginProvider) {
    // 만들던 코스를 저장해 두고 로그인하러 간다 (돌아오면 홈에서 이어서 보여 준다)
    onBeforeLogin?.();
    logEvent("community_login", { provider });
    // 로그인 창(카카오·네이버 사이트)으로 가야 해서 페이지 이동이 아닌 주소 이동을 쓴다
    const url = new URL(`/api/auth/${provider}`, window.location.origin);
    url.searchParams.set("returnTo", `/?${RESUME_PARAM}=1`);
    window.location.assign(url.toString());
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    setAuth((cur) => (cur ? { ...cur, user: null } : cur));
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          course: encodeCourse({ ...state, nights }),
          title,
          displayName,
          theme,
          region: state.region.hotspotId ? `${state.region.provinceId}.${state.region.hotspotId}` : null,
          includeMemos,
          includeTimes: Boolean(state.startTime) && includeTimes,
          coverPlaceId: cover?.kind === "place" ? cover.placeId : undefined,
          coverImage: cover?.kind === "upload" ? cover.data : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      // 로그인이 풀렸으면(30일 지남 등) 로그인 화면으로
      if (res.status === 401) setAuth((cur) => (cur ? { ...cur, user: null } : cur));
      if (!res.ok || !data.id) throw new Error(data.error ?? "코스를 올리지 못했어요. 잠시 후 다시 시도해 주세요");
      setPostedId(data.id);
      // 다음에 올릴 때 이 이름이 기본으로
      setAuth((cur) => (cur?.user ? { ...cur, user: { ...cur.user, displayName: displayName.trim() } } : cur));
      logEvent("community_publish", { places: places.length, theme, nights, cover: cover?.kind ?? "none", memos: includeMemos, times: Boolean(state.startTime) && includeTimes });
    } catch (err) {
      setError(err instanceof Error ? err.message : "코스를 올리지 못했어요");
    } finally {
      setBusy(false);
    }
  }

  const input = "h-12 w-full rounded-xl bg-surface px-4 text-[15px] font-semibold text-ink outline-none ring-brand placeholder:font-normal placeholder:text-ink-muted focus:ring-2";

  return (
    <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-line-soft bg-surface-soft p-4 sm:flex-row sm:items-center">
      <div className="flex flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-bold text-ink">🏆 모두의 코스에 올리기</span>
        <span className={sectionDesc}>
          {unfinished > 0 && places.length >= 2
            ? "아직 장소를 정하지 않은 칸이 있어요. 모든 칸의 장소를 정한 완성된 코스만 올릴 수 있어요."
            : "다른 사람들이 보고 따라 할 수 있게 공개해요. 많이 볼수록 인기 순위에 올라가요."}
        </span>
      </div>
      <button type="button" onClick={() => start()} disabled={Boolean(blocked)} className={btn("dark", "md", "sm:w-auto")}>
        {blocked ?? "코스 올리기"}
      </button>

      {open && (
        <Sheet title={postedId ? "코스를 올렸어요" : "모두의 코스에 올리기"} onClose={() => setOpen(false)}>
          {!postedId && !auth ? (
            <div className="h-40 animate-pulse rounded-2xl bg-surface" aria-label="로그인 확인 중" />
          ) : !postedId && auth && !auth.user ? (
            <div className="flex flex-col gap-4 pb-2">
              <div className="flex flex-col gap-1.5">
                <p className="text-[17px] font-bold text-ink">로그인하고 올려 주세요</p>
                <p className="text-sm leading-6 text-ink-sub">
                  누가 올린 코스인지 알 수 있게, 카카오나 네이버로 로그인한 뒤 올릴 수 있어요. 받는 정보는 <b className="font-bold text-ink">닉네임</b>뿐이고, 올린
                  코스에 작성자 이름으로 보여요.
                </p>
              </div>
              {error && (
                <p role="alert" className="text-sm font-semibold text-danger">
                  {error}
                </p>
              )}
              {auth.providers.length > 0 ? (
                <LoginButtons providers={auth.providers} onLogin={login} />
              ) : (
                <p className="rounded-xl bg-surface px-4 py-3 text-sm text-ink-sub">로그인 기능을 준비 중이에요. 조금만 기다려 주세요.</p>
              )}
              <p className="text-xs leading-5 text-ink-muted">만들던 코스는 그대로 저장해 두고, 로그인이 끝나면 이 화면으로 돌아와요.</p>
            </div>
          ) : postedId ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <span className="text-5xl" aria-hidden="true">
                🎉
              </span>
              <p className="text-lg font-bold text-ink">{title}</p>
              <p className="text-sm text-ink-sub">이제 누구나 볼 수 있어요. 많이 볼수록 순위가 올라가요.</p>
              <div className="mt-3 flex w-full flex-col gap-2">
                <Link href={`/courses/${postedId}`} className={btn("primary", "xl", "w-full")}>
                  올린 코스 보기
                </Link>
                <Link href="/courses" className={btn("gray", "xl", "w-full")}>
                  모두의 코스 둘러보기
                </Link>
              </div>
            </div>
          ) : (
            <form
              className="flex flex-col gap-5"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <label className="flex flex-col gap-2">
                <span className="text-sm font-bold text-ink">코스 이름</span>
                <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={TITLE_MAX} required minLength={2} className={input} placeholder="예: 성수 비 오는 날 실내 데이트" />
              </label>
              {auth?.user && (
                <div className="flex flex-col gap-2">
                  <label htmlFor="display-name" className="text-sm font-bold text-ink">
                    표시 이름 <span className="font-normal text-ink-muted">(작성자로 보여요)</span>
                  </label>
                  <input
                    id="display-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    maxLength={NICKNAME_MAX}
                    required
                    className={input}
                    placeholder="예: 성수데이트러"
                    aria-describedby="display-name-help"
                  />
                  <p id="display-name-help" className={`text-xs leading-5 ${nameError ? "font-semibold text-danger" : "text-ink-muted"}`}>
                    {nameError ??
                      (auth.user.displayName
                        ? "바꾸면 예전에 올린 코스에도 새 이름이 보여요. 같은 이름은 한 사람만 쓸 수 있어요."
                        : "실명 대신 별명을 써도 돼요. 한 번 정하면 다음부터 자동으로 들어가요. 같은 이름은 한 사람만 쓸 수 있어요.")}
                  </p>
                  {/* 어느 계정으로 들어왔는지는 올리는 본인만 본다 (지울 때 같은 계정이 필요해서) */}
                  <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                    <ProviderMark provider={auth.user.provider} />
                    {auth.user.providerLabel} 계정으로 로그인됨
                    <span aria-hidden="true">·</span>
                    <button type="button" onClick={logout} className="font-medium underline-offset-2 hover:text-ink-sub hover:underline">
                      로그아웃
                    </button>
                  </p>
                </div>
              )}
              <div className="flex flex-col gap-2">
                <span className="text-sm font-bold text-ink">테마</span>
                <div className="flex flex-wrap gap-1.5">
                  {USER_THEMES.map((id) => {
                    const t = themeOf(id);
                    return (
                      <button key={id} type="button" aria-pressed={theme === id} onClick={() => setTheme(id)} className={chip(theme === id)}>
                        {t.emoji} {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-bold text-ink">
                  대표 사진 <span className="font-normal text-ink-muted">(직접 올리거나 장소 사진 중에서 고르기)</span>
                </span>
                <CoverPicker places={coverPlaces} value={cover} onChange={setCover} />
              </div>
              <div className="rounded-xl bg-surface-soft px-4 py-3 text-[13px] leading-5 text-ink-sub ring-1 ring-inset ring-line-soft">
                <p className="font-semibold text-ink">{places.map((s) => s.place.name).join(" → ")}</p>
                <p className="mt-1">{[area, `${places.length}곳`, nightsLabel(nights)].filter(Boolean).join(" · ")}</p>
                {/* 시간표: 시간을 안 정하는 사람도 있어서 고르게 한다 (끄면 장소 순서와 이동 시간만) */}
                {schedule ? (
                  <label className="mt-2.5 flex cursor-pointer items-start gap-2.5 border-t border-line-soft pt-2.5">
                    <input
                      type="checkbox"
                      checked={includeTimes}
                      onChange={(e) => setIncludeTimes(e.target.checked)}
                      className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#3182f6]"
                    />
                    <span>
                      <span className="font-bold text-ink">시간표도 같이 올리기</span> ({timeRange})
                      <span className="block text-xs text-ink-muted">끄면 몇 시에 어디 가는지는 빼고, 장소 순서와 이동 시간만 올라가요.</span>
                    </span>
                  </label>
                ) : (
                  <p className="mt-1 text-xs text-ink-muted">시작 시각을 정하지 않아 장소 순서와 이동 시간만 올라가요.</p>
                )}
                {memoCount > 0 ? (
                  <label className="mt-2.5 flex cursor-pointer items-start gap-2.5 border-t border-line-soft pt-2.5">
                    <input
                      type="checkbox"
                      checked={includeMemos}
                      onChange={(e) => setIncludeMemos(e.target.checked)}
                      className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#3182f6]"
                    />
                    <span>
                      <span className="font-bold text-ink">메모도 같이 올리기</span> (메모 {memoCount}개)
                      <span className="block text-xs text-ink-muted">예약자 이름·연락처처럼 남에게 보이면 안 되는 내용은 지우고 올려 주세요.</span>
                    </span>
                  </label>
                ) : (
                  <p className="mt-1 text-xs text-ink-muted">장소에 메모를 쓰면 메모도 같이 올릴 수 있어요.</p>
                )}
              </div>
              <p className="text-xs leading-5 text-ink-muted">
                올린 코스와 사진, 표시 이름은 누구나 볼 수 있어요. 이름·메모에 연락처·주소·광고는 쓸 수 없고, 다른 사람 얼굴이나 남의 사진은 올리지 말아 주세요. 신고가 3번 쌓이면 숨겨지고, 올린 코스는 같은 계정으로 로그인하면 언제든 지울 수 있어요.
              </p>
              {error && (
                <p role="alert" className="text-sm font-semibold text-danger">
                  {error}
                </p>
              )}
              <button type="submit" disabled={busy || title.trim().length < 2 || !nameInput || Boolean(nameError)} className={btn("primary", "xl", "w-full")}>
                {busy ? "올리는 중… (장소 사진도 같이 담고 있어요)" : "올리기"}
              </button>
            </form>
          )}
        </Sheet>
      )}
    </div>
  );
}
