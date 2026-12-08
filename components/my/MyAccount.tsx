"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import LoginButtons, { goLogin, type LoginProvider } from "@/components/auth/LoginButtons";
import { btn } from "@/components/ui/toss";
import { LOGGED_OUT_PARAM } from "@/lib/community";
import { setLoginHint } from "@/lib/course/my-courses-client";

/** 서버가 확인한 로그인 상태에 화면용 로그인 표시를 맞춘다 (코스 만들기 화면이 계정 저장을 쓸지 정할 때 본다) */
export function LoginHint({ on }: { on: boolean }) {
  useEffect(() => setLoginHint(on), [on]);
  return null;
}

/** "내 코스" 화면의 로그인 버튼 (로그인하면 이 화면으로 돌아온다) */
export function MyLogin({ providers }: { providers: LoginProvider[] }) {
  return (
    <div className="w-full max-w-sm">
      <LoginButtons providers={providers} onLogin={(provider) => goLogin(provider, "/my")} />
    </div>
  );
}

/**
 * 로그아웃 버튼. 로그인 쿠키를 지우고 "로그아웃했어요" 안내 + 로그인 버튼이 보이는 화면으로 바꾼다.
 * (이 기기에 저장한 코스는 브라우저에 있어서 그대로 남는다)
 */
export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function logout() {
    setBusy(true);
    setFailed(false);
    const res = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    if (!res?.ok) {
      setBusy(false);
      setFailed(true);
      return;
    }
    setLoginHint(false);
    router.replace(`/my?${LOGGED_OUT_PARAM}=1`);
  }
  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <button type="button" onClick={logout} disabled={busy} className={btn("gray", "sm")}>
        {busy ? "로그아웃 중…" : "로그아웃"}
      </button>
      {failed && (
        <p role="alert" className="text-xs font-semibold text-danger">
          다시 눌러 주세요
        </p>
      )}
    </div>
  );
}
