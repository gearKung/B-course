"use client";

import Link from "next/link";
import { useEffect } from "react";

/**
 * 페이지를 그리다 오류가 났을 때 (네이버 응답 실패 등). 머리·바닥(헤더·푸터)은 그대로 두고 본문만 바뀐다.
 * retry: 같은 페이지를 다시 불러와 그려 본다 (잠깐의 오류면 대부분 이걸로 해결)
 */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // 서버 오류는 digest(오류 번호)로 Vercel 기록에서 찾을 수 있다
    console.error(error);
  }, [error]);

  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pt-12 sm:px-6 sm:pt-20">
      <span className="w-fit rounded-full bg-danger/10 px-3 py-1 text-xs font-bold text-danger">잠깐 문제가 생겼어요</span>
      <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink sm:text-4xl">페이지를 불러오지 못했어요</h1>
      <p className="max-w-xl text-base leading-7 text-ink-sub">
        장소 정보를 가져오는 중에 잠깐 문제가 생겼어요. 대부분 잠시 후 다시 시도하면 해결돼요. 만들던 코스는 이 브라우저에 저장돼 있으니 걱정하지 마세요.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => retry()}
          className="h-12 rounded-2xl bg-brand px-6 text-[15px] font-bold text-white transition-colors hover:bg-brand-strong"
        >
          다시 시도
        </button>
        <Link href="/" className="flex h-12 items-center rounded-2xl bg-white px-6 text-[15px] font-bold text-ink-sub shadow-card hover:text-brand">
          홈으로
        </Link>
      </div>
      {digest && <p className="text-xs text-ink-muted">오류 번호: {digest} (문의하실 때 알려 주세요)</p>}
    </main>
  );
}
