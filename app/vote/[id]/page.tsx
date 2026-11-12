import type { Metadata } from "next";
import { notFound } from "next/navigation";
import VoteBoard from "@/components/vote/VoteBoard";
import { getPoll, isPollEnabled } from "@/lib/poll-store";
import { ogImage, SITE_NAME, SITE_URL } from "@/lib/site";

// 투표는 친구끼리 보는 페이지라 검색에 올리지 않고, 표가 계속 바뀌므로 매번 새로 읽는다
export const dynamic = "force-dynamic";

async function loadPoll(id: string) {
  if (!isPollEnabled()) return null;
  return getPoll(id).catch(() => null);
}

export async function generateMetadata({ params }: PageProps<"/vote/[id]">): Promise<Metadata> {
  const poll = await loadPoll((await params).id);
  if (!poll) return { title: "투표를 찾을 수 없어요", robots: { index: false, follow: false } };
  const title = `🗳️ ${poll.title} 투표`;
  const description = "어디가 좋은지 골라 주세요. 친구들 투표 결과가 실시간으로 모여요.";
  const image = ogImage({ c: poll.course });
  return {
    title: { absolute: `${title} | ${SITE_NAME}` },
    description,
    robots: { index: false, follow: false },
    openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title, description, url: `/vote/${poll.id}`, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

/** /vote/:id — 친구 투표 (받은 사람이 장소마다 고르고, 결과를 함께 본다) */
export default async function VotePage({ params }: PageProps<"/vote/[id]">) {
  const poll = await loadPoll((await params).id);
  if (!poll) notFound();

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-4 pt-6 sm:px-6 sm:pt-8">
      <header className="flex flex-col gap-2">
        <span className="w-fit rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">🗳️ 친구 투표</span>
        <h1 className="text-[22px] font-extrabold leading-snug tracking-tight text-ink sm:text-[26px]">{poll.title}</h1>
        <p className="text-[15px] leading-6 text-ink-sub">장소마다 가고 싶은 곳을 고르고 이름을 적어 투표해 주세요. 다시 들어와서 표를 고칠 수도 있어요.</p>
      </header>
      <VoteBoard initial={poll} siteUrl={SITE_URL} />
    </main>
  );
}
