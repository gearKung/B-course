import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PostButtons, PostManage } from "@/components/community/PostActions";
import CourseView from "@/components/course/CourseView";
import NaverPhoto from "@/components/ui/NaverPhoto";
import { badge } from "@/components/ui/toss";
import { formatViews, itemMeta, themeOf, timeAgo } from "@/lib/community";
import { ProviderMark } from "@/components/auth/LoginButtons";
import { getCurrentUser, PROVIDERS } from "@/lib/auth";
import { getPost, isAuthor, isCommunityEnabled, type CommunityPost } from "@/lib/community-store";
import { decodeCourse, SHARE_PARAM } from "@/lib/course/share";
import { ogImage, SITE_NAME } from "@/lib/site";

async function load(id: string): Promise<CommunityPost | null> {
  if (!isCommunityEnabled()) return null;
  return getPost(id).catch(() => null);
}

/** 사람들이 올린 글이라 검색 결과에는 올리지 않는다 (목록 페이지만 검색에 나온다) */
export async function generateMetadata({ params }: PageProps<"/courses/[id]">): Promise<Metadata> {
  const post = await load((await params).id);
  if (!post) return { title: "코스를 찾을 수 없어요", robots: { index: false } };
  const description = `${post.places.join(" → ")} · ${itemMeta(post)} · 모두의 코스`;
  const image = ogImage({ [SHARE_PARAM]: post.course });
  return {
    title: post.title,
    description,
    robots: { index: false, follow: true },
    openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title: post.title, description, images: [image] },
    twitter: { card: "summary_large_image", title: post.title, description, images: [image.url] },
  };
}

/** /courses/{id} — 모두의 코스에 올라온 코스 하나 */
export default async function CoursePostPage({ params }: PageProps<"/courses/[id]">) {
  const { id } = await params;
  const post = await load(id);
  const course = post ? decodeCourse(post.course) : null;
  if (!post || !course) notFound();
  const theme = themeOf(post.theme);
  // 로그인한 사람이 이 글을 올렸으면 "내가 올린 코스 지우기"를 보여 준다
  const mine = isAuthor(post, await getCurrentUser());

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pt-6 sm:px-6 sm:pt-8">
      <Link href="/courses" className="w-fit text-sm font-semibold text-ink-sub hover:text-brand">
        ← 모두의 코스
      </Link>
      <CourseView
        course={course}
        photos={post.photos ?? {}}
        // 사진을 담기 전에 올린 코스는 화면에서 찾아 붙인다
        loadMissingPhotos={!post.photos}
        header={
          <>
            {post.cover && (
              <NaverPhoto photo={post.cover} alt={`${post.title} 대표 사진`} priority className="mb-2 aspect-[2/1] w-full rounded-2xl sm:aspect-[2.6/1]" />
            )}
            <span className="flex flex-wrap items-center gap-1.5">
              <span className={badge("blue")}>
                {theme.emoji} {theme.label}
              </span>
              <span className={badge("gray")}>조회 {formatViews(post.views)}</span>
            </span>
            <h1 className="text-[22px] font-bold leading-snug text-ink sm:text-[26px]">{post.title}</h1>
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-ink-sub">
              {post.author ? (
                <span className="flex items-center gap-1.5" title={`${PROVIDERS[post.author.provider].label} 로그인`}>
                  <ProviderMark provider={post.author.provider} />
                  <b className="font-bold text-ink">{post.author.nickname}</b>
                </span>
              ) : (
                <span>{post.nickname ?? "익명"}</span>
              )}
              <span aria-hidden="true">·</span>
              <span>{itemMeta(post)}</span>
              <span aria-hidden="true">·</span>
              <span>{timeAgo(post.createdAt)}</span>
            </p>
          </>
        }
        actions={<PostButtons startHref={`/?${SHARE_PARAM}=${post.course}`} />}
        footnote="이동 시간은 거리로 계산한 예상치예요. 시작하면 장소를 바꾸거나 더해서 내 코스로 만들 수 있어요."
      />
      <PostManage id={post.id} isAuthor={mine} />
    </main>
  );
}
