"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import LoginButtons, { type LoginProvider } from "@/components/auth/LoginButtons";
import ShareForm, { defaultShareSettings, type ShareUser } from "@/components/community/ShareForm";
import Sheet from "@/components/ui/Sheet";
import { btn, sectionDesc } from "@/components/ui/toss";
import { logEvent } from "@/lib/analytics";
import { formatViews, LOGIN_RESULT } from "@/lib/community";
import { myCourses, NeedLogin, setLoginHint } from "@/lib/course/my-courses-client";
import type { CourseState } from "@/lib/course/types";
import { shareBlocker, type MyCourseShare, type MyCourseSummary, type ShareSettings } from "@/lib/my-courses";

type Auth = { user: ShareUser | null; providers: LoginProvider[] };

/** 로그인하고 돌아왔을 때 올리기 창을 바로 다시 연다 (돌아올 주소에 붙는 표시) */
const RESUME_PARAM = "publish";

/**
 * 코스 아래 "모두의 코스에 올리기": 카카오·네이버로 로그인한 뒤 이름·테마·대표 사진·공개 범위를 정해 공개하면 /courses 게시판에 보이고 조회수로 순위가 정해진다.
 * 공개하면 코스가 계정의 내 코스에 저장되고(courseId), 그 뒤로는 저장할 때마다 공개된 코스에도 반영된다 (lib/my-courses-store.ts).
 * 이미 공개한 코스면 상태(공개 중·꺼 둠)와 "공개 설정"을 보여 준다. 켜고 끄기·범위 바꾸기는 "내 코스" 화면에서도 할 수 있다.
 * 로그인하러 나가기 전에 만들던 코스를 저장해 두고(onBeforeLogin), 돌아오면 홈에서 그 코스를 이어 보여 주며 이 창을 다시 연다
 */
export default function PublishCourse({
  state,
  data,
  courseId,
  share,
  onBeforeLogin,
  onShareChange,
}: {
  state: CourseState;
  /** 지금 코스 내용 (저장하는 모양 그대로: 공개하면서 내 코스에도 이 내용으로 저장한다) */
  data: string;
  /** 지금 코스가 내 코스의 어느 코스인지 (저장 안 했으면 null → 공개하면서 새로 저장) */
  courseId: string | null;
  /** 그 코스를 공개한 적이 있으면 상태 */
  share: MyCourseShare | null;
  onBeforeLogin?: () => void;
  /** 공개 상태가 바뀌었을 때 (공개하면서 내 코스에 저장했으면 savedData에 그 내용) */
  onShareChange: (course: MyCourseSummary, savedData: string | null) => void;
}) {
  const blocked = shareBlocker(state);
  const [open, setOpen] = useState(false);
  const [auth, setAuth] = useState<Auth | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 방금 공개했거나 설정을 바꾼 공개 코스 (완료 화면). first: 처음 올린 건지 (올린 뒤엔 share가 생겨서 따로 기억한다) */
  const [done, setDone] = useState<{ id: string; first: boolean } | null>(null);
  /** 창을 열 때의 처음 값 (공개한 적 있으면 그때 범위, 처음이면 코스에서 짐작) */
  const [initial, setInitial] = useState<ShareSettings | null>(null);
  const firstTime = !share;

  function loadAuth() {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json() as Promise<Auth>)
      .then((me) => {
        setAuth({ user: me.user ?? null, providers: me.providers ?? [] });
        setLoginHint(Boolean(me.user));
      })
      .catch(() => setAuth({ user: null, providers: [] }));
  }

  function start(message: string | null = null) {
    loadAuth();
    setInitial(share?.settings ?? defaultShareSettings(state, state.region));
    setError(message);
    setDone(null);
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
    setLoginHint(false);
    setAuth((cur) => (cur ? { ...cur, user: null } : cur));
  }

  /** 공개하기·공개 설정 저장: 지금 코스를 내 코스에 저장하면서 공개한다 (이미 공개했으면 범위를 바꿔 다시 반영) */
  async function submit(settings: ShareSettings, displayName: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId, course: data, region: state.region, displayName, ...settings }),
      });
      const body = (await res.json().catch(() => ({}))) as { id?: string; course?: MyCourseSummary; error?: string };
      // 로그인이 풀렸으면(30일 지남 등) 로그인 화면으로
      if (res.status === 401) {
        setLoginHint(false);
        setAuth((cur) => (cur ? { ...cur, user: null } : cur));
      }
      if (!res.ok || !body.id || !body.course) throw new Error(body.error ?? "코스를 공개하지 못했어요. 잠시 후 다시 시도해 주세요");
      setDone({ id: body.id, first: firstTime });
      setLoginHint(true);
      // 다음에 열 때 이 이름이 기본으로
      setAuth((cur) => (cur?.user ? { ...cur, user: { ...cur.user, displayName: displayName.trim(), suggestedName: displayName.trim() } } : cur));
      onShareChange(body.course, data);
      logEvent(firstTime ? "community_publish" : "community_share_update", {
        places: state.stops.filter((s) => s.place).length,
        theme: settings.theme,
        memos: settings.includeMemos,
        times: Boolean(state.startTime) && settings.includeTimes,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "코스를 공개하지 못했어요");
    } finally {
      setBusy(false);
    }
  }

  /** 공개 끄기 (목록에서 빼고 조회수는 보관) */
  async function hide() {
    if (!courseId) return;
    setBusy(true);
    setError(null);
    try {
      onShareChange(await myCourses.share(courseId, { enabled: false }), null);
      logEvent("community_share_off");
      setOpen(false);
    } catch (err) {
      setError(err instanceof NeedLogin ? "로그인이 풀렸어요. 다시 로그인한 뒤 해 주세요." : err instanceof Error ? err.message : "공개를 끄지 못했어요");
    } finally {
      setBusy(false);
    }
  }

  // 상자에 보일 상태 문구와 버튼
  const status =
    share?.status === "public"
      ? {
          title: `🏆 모두의 코스에 공개 중 · 조회 ${formatViews(share.views)}`,
          desc: share.syncError ? `${share.syncError} 모두의 코스에는 예전 코스가 그대로 보여요.` : "저장하면 공개된 코스에도 바로 반영돼요. 메모·시간표 공개는 공개 설정에서 바꿀 수 있어요.",
          button: "공개 설정",
        }
      : share?.status === "private"
        ? { title: "🔒 모두의 코스 공개를 꺼 뒀어요", desc: "다시 켜면 조회수 그대로 돌아와요.", button: "다시 공개하기" }
        : share?.status === "reported"
          ? { title: "🚫 신고가 쌓여 숨겨진 코스예요", desc: "다른 사람에게는 보이지 않아요. 내 코스에는 그대로 남아 있어요.", button: null }
          : {
              title: "🏆 모두의 코스에 올리기",
              desc: blocked && !blocked.startsWith("장소를") ? "아직 장소를 정하지 않은 칸이 있어요. 모든 칸의 장소를 정한 완성된 코스만 올릴 수 있어요." : "다른 사람들이 보고 따라 할 수 있게 공개해요. 많이 볼수록 인기 순위에 올라가요.",
              button: "코스 올리기",
            };

  return (
    <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-line-soft bg-surface-soft p-4 sm:flex-row sm:items-center">
      <div className="flex flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-bold text-ink">{status.title}</span>
        <span className={`${sectionDesc} ${share?.syncError ? "font-semibold text-danger" : ""}`}>{status.desc}</span>
      </div>
      <div className="flex gap-2">
        {share?.status === "public" && (
          <Link href={`/courses/${share.postId}`} className={btn("gray", "md")}>
            보기
          </Link>
        )}
        {status.button && (
          <button type="button" onClick={() => start()} disabled={Boolean(blocked)} className={btn(share ? "weak" : "dark", "md", "sm:w-auto")}>
            {blocked ? (blocked.startsWith("장소를") ? "2곳 이상 담으면 올릴 수 있어요" : blocked.replace("공개할 수 있어요", "올릴 수 있어요")) : status.button}
          </button>
        )}
      </div>

      {open && (
        <Sheet title={done ? (done.first ? "코스를 올렸어요" : "공개 설정을 바꿨어요") : firstTime ? "모두의 코스에 올리기" : "공개 설정"} onClose={() => setOpen(false)}>
          {done ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <span className="text-5xl" aria-hidden="true">
                {done.first ? "🎉" : "✅"}
              </span>
              <p className="text-sm text-ink-sub">
                {done.first ? "이제 누구나 볼 수 있어요. 내 코스에도 저장했고, 고쳐 저장하면 공개된 코스에도 반영돼요." : "모두의 코스에 바뀐 설정으로 보여요."}
              </p>
              <div className="mt-3 flex w-full flex-col gap-2">
                <Link href={`/courses/${done.id}`} className={btn("primary", "xl", "w-full")}>
                  공개된 코스 보기
                </Link>
                <Link href="/my" className={btn("gray", "xl", "w-full")}>
                  내 코스에서 관리하기
                </Link>
              </div>
            </div>
          ) : !auth ? (
            <div className="h-40 animate-pulse rounded-2xl bg-surface" aria-label="로그인 확인 중" />
          ) : !auth.user ? (
            <div className="flex flex-col gap-4 pb-2">
              <div className="flex flex-col gap-1.5">
                <p className="text-[17px] font-bold text-ink">로그인하고 올려 주세요</p>
                <p className="text-sm leading-6 text-ink-sub">
                  누가 올린 코스인지 알 수 있게, 카카오나 네이버로 로그인한 뒤 올릴 수 있어요. 받는 정보는 <b className="font-bold text-ink">닉네임</b>뿐이고, 올린 코스에
                  작성자 이름으로 보여요. 로그인하면 코스가 계정의 내 코스에 저장돼 다른 기기에서도 볼 수 있어요.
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
          ) : (
            initial && (
              <ShareForm
                course={state}
                region={state.region}
                initial={initial}
                user={auth.user}
                submitLabel={firstTime ? "올리기" : share?.status === "private" ? "저장하고 다시 공개하기" : "공개 설정 저장"}
                busyLabel={firstTime ? "올리는 중… (장소 사진도 같이 담고 있어요)" : "저장하는 중…"}
                busy={busy}
                error={error}
                onSubmit={submit}
                onLogout={logout}
                footer={
                  share?.status === "public" && courseId ? (
                    <button type="button" onClick={hide} disabled={busy} className={btn("ghost", "md", "w-full text-ink-muted")}>
                      공개 끄기 (내 코스엔 남고, 다시 켜면 조회수 그대로)
                    </button>
                  ) : null
                }
              />
            )
          )}
        </Sheet>
      )}
    </div>
  );
}
