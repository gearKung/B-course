import type { Metadata } from "next";
import Link from "next/link";
import CourseBoard from "@/components/community/CourseBoard";
import { badge, btn, pageDesc, pageTitle } from "@/components/ui/toss";
import type { CommunityItem } from "@/lib/community";
import { loadPicks } from "@/lib/community-picks";
import { isCommunityEnabled, loadBoard, postToItem } from "@/lib/community-store";
import { ogImage, SITE_NAME } from "@/lib/site";

/** 조회수·새 글은 1분마다 다시 그려 반영한다 (매번 저장소를 읽지 않게) */
export const revalidate = 60;

const TITLE = "모두의 데이트 코스 · 인기 코스 순위";
const DESCRIPTION =
  "B - Course 사용자들이 직접 짜서 올린 데이트 코스와 글램핑·크리스마스 테마 코스를 조회수 순위로 모았어요. 마음에 드는 코스를 눌러 그대로 쓰거나 고쳐서 내 코스로 만들어 보세요.";
const IMAGE = ogImage();

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/courses" },
  openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title: TITLE, description: DESCRIPTION, url: "/courses", images: [IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE.url] },
};

/** /courses — 모두의 코스: 사람들이 올린 코스 + 테마 코스를 조회수 순위로 */
export default async function CoursesPage() {
  const picks = await loadPicks();
  const enabled = isCommunityEnabled();
  const board = enabled
    ? await loadBoard(picks.map((p) => p.id)).catch((err) => {
        console.warn("[community] 목록 불러오기 실패", err instanceof Error ? err.message : err);
        return null;
      })
    : null;
  const items: CommunityItem[] = [...(board?.posts ?? []).map(postToItem), ...picks.map((p) => ({ ...p, views: board?.pickViews.get(p.id) ?? 0 }))];
  const userCount = board?.posts.length ?? 0;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-8 sm:px-6 sm:pt-12">
      <header className="flex flex-col gap-3">
        <span className={badge("blue")}>🏆 모두의 코스</span>
        <h1 className={pageTitle}>
          다른 사람들은
          <br className="sm:hidden" /> 어떤 코스로 놀까?
        </h1>
        <p className={pageDesc}>
          사람들이 직접 짜서 올린 코스와 B - Course가 고른 글램핑·시즌 코스를 많이 본 순서로 모았어요. 마음에 드는 코스를 누르면 그대로 쓰거나 고쳐서 내 코스로 만들 수 있어요.
        </p>
      </header>

      {/* 올리는 방법: 코스 만들기 화면에서 "모두의 코스에 올리기" */}
      <section className="flex flex-col gap-3 rounded-card bg-ink p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex flex-col gap-1">
          <p className="text-[17px] font-bold">내 코스도 올려 보세요</p>
          <p className="text-[13px] leading-5 text-white/70">
            코스를 짜고 아래쪽 <b className="font-bold text-white">모두의 코스에 올리기</b>를 누르면 돼요. 많이 볼수록 순위가 올라가요
            {userCount > 0 ? ` · 지금까지 ${userCount}개 코스가 올라왔어요` : ""}.
          </p>
        </div>
        <Link href="/#course" className={btn("primary", "lg", "w-full sm:w-auto")}>
          코스 짜러 가기 →
        </Link>
      </section>

      {!enabled && <p className="rounded-card bg-white p-5 text-sm text-ink-muted shadow-card">코스 올리기를 준비 중이에요. 지금은 B - Course 추천 코스만 볼 수 있어요.</p>}
      <CourseBoard items={items} />
    </main>
  );
}
