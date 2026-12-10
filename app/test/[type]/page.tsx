import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import FromShareBanner from "@/components/test/FromShareBanner";
import TestResultCourse from "@/components/test/TestResultCourse";
import TestShare from "@/components/test/TestShare";
import { DATE_TYPES, findDateType } from "@/lib/date-test";
import { ogImage, SITE_NAME, SITE_URL } from "@/lib/site";
import { card } from "@/components/ui/toss";

// 유형 8개는 빌드 때 미리 만들고, 그 밖의 주소는 404
export const dynamicParams = false;
export function generateStaticParams() {
  return DATE_TYPES.map((t) => ({ type: t.id }));
}

export async function generateMetadata({ params }: PageProps<"/test/[type]">): Promise<Metadata> {
  const type = findDateType((await params).type);
  if (!type) return {};
  const title = `${type.emoji} ${type.name} · 데이트 유형 테스트 결과`;
  const description = `${type.tagline}. ${type.description} ${type.name}에게 딱 맞는 데이트 코스도 동네별로 짜 드려요.`;
  const image = ogImage({ test: type.id });
  return {
    title,
    description,
    alternates: { canonical: `/test/${type.id}` },
    openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title, description, url: `/test/${type.id}`, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

/** /test/:type — 데이트 유형 결과 (설명 + 맞춤 코스 + 공유). 친구가 보낸 링크(?from=share)면 "나도 테스트하기"를 크게 */
export default async function TestResultPage({ params }: PageProps<"/test/[type]">) {
  const type = findDateType((await params).type);
  if (!type) notFound();
  const match = findDateType(type.match)!;

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-4 pt-6 sm:px-6 sm:pt-10">
      <FromShareBanner typeId={type.id} />

      <section className="flex flex-col items-center gap-3 rounded-card bg-white px-5 py-8 text-center shadow-card">
        <span className="text-sm font-semibold text-ink-sub">나의 데이트 유형은</span>
        <span className="text-7xl" aria-hidden="true">
          {type.emoji}
        </span>
        <h1 className="text-[30px] font-extrabold tracking-tight text-ink sm:text-4xl">{type.name}</h1>
        <p className="text-[16px] font-bold text-brand">{type.tagline}</p>
        <p className="max-w-md text-[15px] leading-7 text-ink-sub">{type.description}</p>
        <ul className="flex flex-wrap justify-center gap-2">
          {type.traits.map((t) => (
            <li key={t} className="rounded-full bg-surface px-3 py-1 text-[13px] font-bold text-ink-sub">
              {t}
            </li>
          ))}
        </ul>
        <Link href={`/test/${match.id}`} className="tap mt-1 text-sm text-ink-sub hover:text-brand">
          찰떡궁합 · <b className="text-ink">{match.emoji} {match.name}</b> →
        </Link>
        <div className="mt-2 w-full max-w-md">
          <TestShare typeId={type.id} siteUrl={SITE_URL} />
        </div>
      </section>

      <TestResultCourse typeId={type.id} />

      <section className={card}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">다른 유형도 구경하기</h2>
          <Link href="/test" className="tap text-sm font-bold text-brand hover:underline">
            테스트 다시 하기 ↺
          </Link>
        </div>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {DATE_TYPES.filter((t) => t.id !== type.id).map((t) => (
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
