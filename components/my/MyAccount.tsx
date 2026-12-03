"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import LoginButtons, { goLogin, type LoginProvider } from "@/components/auth/LoginButtons";

/** "내 코스" 화면의 로그인 버튼 (로그인하면 이 화면으로 돌아온다) */
export function MyLogin({ providers }: { providers: LoginProvider[] }) {
  return (
    <div className="w-full max-w-sm">
      <LoginButtons providers={providers} onLogin={(provider) => goLogin(provider, "/my")} />
    </div>
  );
}

/** 로그아웃하고 화면을 다시 그린다 (올린 코스 목록 대신 로그인 버튼이 보인다) */
export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    router.refresh();
  }
  return (
    <button type="button" onClick={logout} disabled={busy} className="font-medium text-ink-muted underline-offset-2 hover:text-ink-sub hover:underline">
      로그아웃
    </button>
  );
}
