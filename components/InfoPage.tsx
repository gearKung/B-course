import Link from "next/link";
import type { ReactNode } from "react";
import { sectionTitle } from "@/components/ui/toss";

/** 소개·개인정보처리방침·이용약관 같은 안내 페이지의 공통 틀 */
export default function InfoPage({ title, intro, updated, children }: { title: string; intro?: ReactNode; updated?: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-8 sm:px-6 sm:pt-12">
      <nav aria-label="현재 위치" className="text-sm text-ink-muted">
        <Link href="/" className="tap hover:text-brand">
          홈
        </Link>
        <span aria-hidden="true"> › </span>
        <span className="text-ink-sub">{title}</span>
      </nav>
      <header className="flex flex-col gap-3">
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink sm:text-[32px]">{title}</h1>
        {intro && <p className="text-base leading-7 text-ink-sub">{intro}</p>}
        {updated && <p className="text-sm text-ink-muted">시행일: {updated}</p>}
      </header>
      <div className="flex flex-col gap-4">{children}</div>
    </main>
  );
}

/** 안내 페이지의 한 단락 (제목 + 본문) */
export function InfoSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-card bg-white p-5 shadow-card sm:p-6">
      <h2 className={sectionTitle}>{title}</h2>
      <div className="flex flex-col gap-2 text-[15px] leading-7 text-ink-sub [&_a]:font-semibold [&_a]:text-brand [&_a:hover]:underline [&_li]:ml-5 [&_li]:list-disc">
        {children}
      </div>
    </section>
  );
}
