import type { Metadata } from "next";
import Link from "next/link";
import { PROVINCES } from "@/lib/course/regions";

// 브라우저 탭에 홈 제목 대신 "없는 페이지"임을 보여준다
export const metadata: Metadata = {
  title: "페이지를 찾을 수 없어요",
  robots: { index: false, follow: true },
};

/** 없는 주소 (예: /area/nowhere) — 홈과 지역 가이드로 이어 준다. Next.js가 404 상태와 noindex를 붙인다 */
export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 pt-12 sm:px-6 sm:pt-20">
      <div className="flex flex-col gap-3">
        <span className="w-fit rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">404</span>
        <h1 className="text-[28px] font-extrabold leading-[1.3] tracking-tight text-ink sm:text-4xl">
          찾는 페이지가 없어요
        </h1>
        <p className="max-w-xl text-base leading-7 text-ink-sub">
          주소가 바뀌었거나 잘못 입력됐을 수 있어요. 코스를 새로 만들거나 지역별 코스 가이드에서 갈 곳을 찾아보세요.
        </p>
        <Link
          href="/"
          className="mt-2 flex h-14 w-full items-center justify-center rounded-2xl bg-brand text-base font-bold text-white transition-colors hover:bg-brand-strong sm:w-fit sm:px-8"
        >
          코스 만들러 가기 →
        </Link>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-bold text-ink">지역별 코스 가이드</h2>
        <ul className="flex flex-wrap gap-2">
          {PROVINCES.map((p) => (
            <li key={p.id}>
              <Link
                href={`/area/${p.id}`}
                prefetch={false}
                className="inline-flex h-9 items-center rounded-full bg-white px-3.5 text-sm font-semibold text-ink-sub shadow-sm transition-colors hover:bg-brand-soft hover:text-brand"
              >
                {p.name}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
