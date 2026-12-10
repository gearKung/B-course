"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import LoginButtons, { goLogin, type LoginProvider } from "@/components/auth/LoginButtons";
import { btn } from "@/components/ui/toss";
import { logEvent } from "@/lib/analytics";
import { readMyPosts, writeMyPosts } from "@/lib/community";
import { hasUnsavedDraft, OPEN_SAVED_PARAM } from "@/lib/course/storage";

/**
 * 상세 화면 버튼: 이 코스로 시작하기(남이 올린 코스) 또는 코스 수정하기(내가 올린 코스) · 링크 복사.
 * edit: 로그인한 작성자일 때만. courseId는 이 글과 이어진 내 코스 (예전 글이라 아직 안 이어졌으면 null → 내 코스 화면으로)
 */
export function PostButtons({ startHref, edit = null }: { startHref: string; edit?: { courseId: string | null } | null }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  /** 내 코스의 원본(메모·시간표 모두 있는 것)을 코스 만들기 화면에서 연다. 고쳐 저장하면 이 공개 코스에도 반영된다 */
  function openEdit(courseId: string) {
    if (hasUnsavedDraft() && !window.confirm("지금 만들던 코스는 저장되지 않았어요. 이 코스로 바꿀까요?")) return;
    logEvent("my_open_saved", { from: "post" });
    router.push(`/?${OPEN_SAVED_PARAM}=${encodeURIComponent(courseId)}#course`);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("아래 링크를 복사해 보내세요", window.location.href);
    }
  }
  return (
    <>
      {!edit ? (
        <Link href={startHref} className={btn("primary", "lg", "sm:flex-1")}>
          이 코스로 시작하기 →
        </Link>
      ) : edit.courseId ? (
        <button type="button" onClick={() => openEdit(edit.courseId!)} className={btn("primary", "lg", "sm:flex-1")}>
          ✏️ 코스 수정하기
        </button>
      ) : (
        // 예전에 올린 글은 내 코스 화면을 열면 내 코스로 옮겨 와서 거기서 고친다
        <Link href="/my" className={btn("primary", "lg", "sm:flex-1")}>
          ✏️ 내 코스에서 수정하기
        </Link>
      )}
      <button type="button" onClick={copy} className={btn("gray", "lg")}>
        {copied ? "복사했어요 ✓" : "링크 복사"}
      </button>
    </>
  );
}

/** 상세 화면 아래: 조회수 세기(화면이 뜰 때 한 번) · 신고 · 내가 올린 코스면 지우기 */
/** isAuthor: 로그인한 작성자 본인 (서버가 확인). 로그인 기능 전에 올린 글은 이 브라우저의 지우기 열쇠로 확인한다 */
export function PostManage({ id, isAuthor = false }: { id: string; isAuthor?: boolean }) {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const mine = isAuthor || token !== null;
  const [status, setStatus] = useState<string | null>(null);
  /** 신고하려는데 로그인이 안 돼 있으면 로그인 버튼을 보여 준다 (쓸 수 있는 로그인 방법) */
  const [loginFor, setLoginFor] = useState<LoginProvider[] | null>(null);

  useEffect(() => {
    void fetch(`/api/courses/${id}/view`, { method: "POST" }).catch(() => {});
    // 이 브라우저에서 올린 코스인지 (지우기 열쇠가 있으면)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(readMyPosts().find((p) => p.id === id)?.token ?? null);
  }, [id]);

  /** 신고는 로그인한 사람만 (계정마다 한 번씩 센다). 로그인 안 했으면 로그인 버튼을 보여 준다 */
  function askLogin(providers: LoginProvider[]) {
    setLoginFor(providers);
    setStatus(providers.length ? "신고는 카카오나 네이버로 로그인한 뒤에 할 수 있어요." : "지금은 신고할 수 없어요. 잠시 후 다시 시도해 주세요.");
  }

  async function report() {
    const me = (await fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .catch(() => null)) as { user?: unknown; providers?: LoginProvider[] } | null;
    if (me && !me.user) return askLogin(me.providers ?? []);
    if (!window.confirm("이 코스를 신고할까요? 광고·욕설·개인정보가 있으면 신고해 주세요. 서로 다른 3명이 신고하면 숨겨져요.")) return;
    const res = await fetch(`/api/courses/${id}/report`, { method: "POST" }).catch(() => null);
    // 그 사이 로그인이 풀렸으면 (30일 지남 등)
    if (res?.status === 401) return askLogin(me?.providers ?? []);
    logEvent("community_report");
    setLoginFor(null);
    setStatus(res?.ok ? "신고했어요. 확인해 볼게요." : "신고하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }

  // 로그인한 뒤 이 코스 화면으로 돌아온다
  const login = (provider: LoginProvider) => goLogin(provider, `/courses/${id}`);

  async function remove() {
    const message = isAuthor
      ? "모두의 코스에서 이 코스를 지울까요? 내 코스에는 그대로 남지만, 조회수는 사라지고 되돌릴 수 없어요. 잠깐 내리려면 내 코스에서 공개를 꺼 주세요."
      : "올린 코스를 지울까요? 지우면 되돌릴 수 없어요.";
    if (!mine || !window.confirm(message)) return;
    const res = await fetch(`/api/courses/${id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: token ?? "" }) }).catch(() => null);
    if (!res?.ok) {
      setStatus("지우지 못했어요. 잠시 후 다시 시도해 주세요.");
      return;
    }
    logEvent("community_delete");
    writeMyPosts(readMyPosts().filter((p) => p.id !== id));
    router.push("/courses");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 px-1 text-[13px]">
        {status && (
          <span role="status" className="mr-auto text-ink-sub">
            {status}
          </span>
        )}
        {/* 공개 켜기·끄기, 메모·시간표 공개 범위는 내 코스에서 바꾼다 */}
        {isAuthor && (
          <Link href="/my" className="tap font-semibold text-brand hover:underline">
            내 코스에서 공개 설정 바꾸기
          </Link>
        )}
        {mine && (
          <button type="button" onClick={remove} className="tap font-semibold text-danger hover:underline">
            내가 올린 코스 지우기
          </button>
        )}
        <button type="button" onClick={report} className="tap font-medium text-ink-muted hover:text-ink-sub">
          신고하기
        </button>
      </div>
      {loginFor && loginFor.length > 0 && (
        <div className="ml-auto w-full max-w-xs">
          <LoginButtons providers={loginFor} onLogin={login} />
        </div>
      )}
    </div>
  );
}
