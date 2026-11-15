import type { Metadata } from "next";
import Link from "next/link";
import DateTest from "@/components/test/DateTest";
import { DATE_TYPES } from "@/lib/date-test";
import { ogImage, SITE_NAME } from "@/lib/site";

const TITLE = "데이트 유형 테스트 · 1분 만에 나랑 맞는 데이트 코스까지";
const DESCRIPTION = "질문 8개, 1분이면 끝! 나는 디저트 탐험가일까 야경 로맨티스트일까? 결과 유형에 맞는 실제 데이트 코스를 우리 동네 가게로 바로 짜 드려요.";
const IMAGE = ogImage({ test: "intro" });

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/test" },
  openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title: TITLE, description: DESCRIPTION, url: "/test", images: [IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE.url] },
};

/** /test — 데이트 유형 테스트 (질문은 화면에서, 결과는 /test/유형) */
export default function TestPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pt-6 sm:px-6 sm:pt-10">
      <header className="flex flex-col items-center gap-2 text-center">
        <span className="rounded-full bg-danger/10 px-3 py-1 text-xs font-bold text-danger">💘 1분 테스트</span>
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink sm:text-4xl">나의 데이트 유형은?</h1>
        <p className="text-[15px] text-ink-sub">유형에 딱 맞는 데이트 코스까지 짜 드려요</p>
      </header>

      <DateTest />

      <section className="flex flex-col gap-3 rounded-card bg-white p-5 shadow-card">
        <h2 className="text-base font-bold text-ink">8가지 데이트 유형</h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {DATE_TYPES.map((t) => (
            <li key={t.id}>
              <Link href={`/test/${t.id}`} className="flex flex-col items-center gap-1 rounded-2xl bg-surface-soft px-2 py-3 text-center hover:bg-brand-soft/60">
                <span className="text-2xl" aria-hidden="true">
                  {t.emoji}
                </span>
                <span className="text-[13px] font-bold text-ink">{t.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
