import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import CourseCard from "@/components/community/CourseCard";
import { badge, segment, segmentItem } from "@/components/ui/toss";
import { getCurrentUser } from "@/lib/auth";
import { formatViews } from "@/lib/community";
import { getAuthorProfile, isCommunityEnabled, postToItem } from "@/lib/community-store";
import { SITE_NAME } from "@/lib/site";

type Sort = "popular" | "recent";

/** 한 번 들어올 때 제목(메타)과 본문이 같은 결과를 쓰게 (저장소를 두 번 읽지 않게) */
const load = cache(async (key: string) => {
  if (!isCommunityEnabled()) return null;
  return getAuthorProfile(key, await getCurrentUser()).catch(() => null);
});

/** 사람들이 올린 글이라 검색 결과에는 올리지 않는다 (코스 상세 화면과 같이) */
export async function generateMetadata({ params }: PageProps<"/courses/by/[key]">): Promise<Metadata> {
  const profile = await load((await params).key);
  if (!profile) return { title: "작성자를 찾을 수 없어요", robots: { index: false } };
  const title = `${profile.name}님이 만든 코스`;
  const description = `${profile.name}님이 모두의 코스에 공개한 코스 ${profile.posts.length}개 · ${SITE_NAME}`;
  return { title, description, robots: { index: false, follow: true }, openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title, description } };
}

/**
 * /courses/by/{열쇠} — 한 사람이 모두의 코스에 공개한 코스 모아 보기.
 * 코스 상세 화면의 작성자 이름·"이 사람의 다른 코스"에서 들어온다. 열쇠는 작성자 번호를 한 번 더 바꾼 값이다 (lib/community-store.ts)
 */
export default async function AuthorPage({ params, searchParams }: PageProps<"/courses/by/[key]">) {
  const { key } = await params;
  const sort: Sort = (await searchParams).sort === "recent" ? "recent" : "popular";
  const profile = await load(key);
  if (!profile) notFound();

  const items = profile.posts
    .map((post) => postToItem(post))
    .sort((a, b) => (sort === "recent" ? (b.createdAt ?? 0) - (a.createdAt ?? 0) : b.views - a.views || (b.createdAt ?? 0) - (a.createdAt ?? 0)));
  const totalViews = items.reduce((sum, i) => sum + i.views, 0);
  const href = (s: Sort) => (s === "popular" ? `/courses/by/${key}` : `/courses/by/${key}?sort=recent`);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 sm:px-6 sm:pt-8">
      <Link href="/courses" className="tap w-fit text-sm font-semibold text-ink-sub hover:text-brand">
        ← 모두의 코스
      </Link>

      <header className="flex items-center gap-4">
        <span aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-brand-soft text-2xl font-extrabold text-brand-strong">
          {[...profile.name][0]}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-[22px] font-bold leading-snug text-ink sm:text-[26px]">
            {profile.name}
            <span className="font-semibold text-ink-sub">님이 만든 코스</span>
          </h1>
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-ink-sub">
            {profile.isMe && <span className={badge("green")}>나</span>}
            <span>
              공개한 코스 <b className="font-bold text-ink">{items.length}</b>개
            </span>
            <span aria-hidden="true">·</span>
            <span>
              총 조회수 <b className="font-bold text-ink">{formatViews(totalViews)}</b>
            </span>
          </p>
        </div>
      </header>

      {profile.isMe && (
        <p className="rounded-card bg-white px-5 py-4 text-[13px] leading-5 text-ink-sub shadow-card">
          다른 사람들에게 보이는 내 작성자 페이지예요. 공개를 끈 코스는 여기에도 안 보여요. 공개 여부·제목·대표 사진은{" "}
          <Link href="/my" className="font-bold text-brand hover:underline">
            내 코스
          </Link>
          에서 바꿀 수 있어요.
        </p>
      )}

      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-ink">코스 {items.length}개</h2>
        <nav aria-label="정렬" className={`${segment} w-fit shrink-0 bg-white shadow-sm`}>
          {(
            [
              ["popular", "인기순"],
              ["recent", "최신순"],
            ] as const
          ).map(([id, label]) => (
            <Link
              key={id}
              href={href(id)}
              replace
              scroll={false}
              aria-current={sort === id ? "page" : undefined}
              className={segmentItem(sort === id, `inline-flex items-center ${sort === id ? "bg-surface shadow-none" : ""}`)}
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>

      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item, i) => (
          <li key={item.id}>
            <CourseCard item={item} from="profile" rank={i + 1} />
          </li>
        ))}
      </ol>
      {profile.more && <p className="text-center text-xs text-ink-muted">최근에 올린 코스 100개까지 보여요.</p>}
    </main>
  );
}
