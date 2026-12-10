import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import CourseCard from "@/components/community/CourseCard";
import { PostButtons, PostManage } from "@/components/community/PostActions";
import CourseView from "@/components/course/CourseView";
import NaverPhoto from "@/components/ui/NaverPhoto";
import { badge } from "@/components/ui/toss";
import { formatViews, itemMeta, themeOf, timeAgo } from "@/lib/community";
import { getCurrentUser } from "@/lib/auth";
import { authorShelf, getPost, isAuthor, isCommunityEnabled, postToItem, type CommunityPost } from "@/lib/community-store";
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
  const [user, shelf] = await Promise.all([getCurrentUser(), authorShelf(post).catch(() => null)]);
  // 로그인한 사람이 이 글을 올렸으면 "내가 올린 코스 지우기"를 보여 준다
  const mine = isAuthor(post, user);
  const authorName = post.author?.nickname ?? post.nickname ?? "익명";
  // 작성자 페이지 (로그인 기능 전에 올린 글은 작성자를 몰라서 없다)
  const authorHref = shelf ? `/courses/by/${shelf.key}` : null;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pt-6 sm:px-6 sm:pt-8">
      <Link href="/courses" className="tap w-fit text-sm font-semibold text-ink-sub hover:text-brand">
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
              {mine && <span className={badge("green")}>내가 올린 코스</span>}
            </span>
            <h1 className="text-[22px] font-bold leading-snug text-ink sm:text-[26px]">{post.title}</h1>
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-ink-sub">
              {/* 작성자 이름만 보여 준다 (카카오·네이버 중 어디로 로그인했는지는 보는 사람에게 필요 없어서 뺐다). 누르면 그 사람이 만든 코스 모아 보기 */}
              {authorHref ? (
                <Link
                  href={authorHref}
                  className="tap inline-flex h-7 items-center gap-0.5 rounded-full bg-surface pl-2.5 pr-1.5 font-bold text-ink transition-colors hover:bg-brand-soft hover:text-brand-strong"
                >
                  {authorName}
                  <span className="sr-only">님이 만든 코스 모두 보기</span>
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current stroke-[2.4] opacity-60">
                    <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </Link>
              ) : (
                <b className="font-bold text-ink">{authorName}</b>
              )}
              <span aria-hidden="true">·</span>
              <span>{itemMeta(post)}</span>
              <span aria-hidden="true">·</span>
              <span>{timeAgo(post.createdAt)}</span>
            </p>
          </>
        }
        // 내가 올린 코스면 "이 코스로 시작하기"(복사) 대신 "코스 수정하기"(내 코스의 원본을 고친다)
        actions={<PostButtons startHref={`/?${SHARE_PARAM}=${post.course}`} edit={mine ? { courseId: post.sourceId ?? null } : null} />}
        footnote={
          mine
            ? "이동 시간은 거리로 계산한 예상치예요. 코스를 고쳐 저장하면 여기에도 바로 반영돼요."
            : "이동 시간은 거리로 계산한 예상치예요. 시작하면 장소를 바꾸거나 더해서 내 코스로 만들 수 있어요."
        }
      />
      <PostManage id={post.id} isAuthor={mine} />

      {/* 이 사람의 다른 코스 (조회수 많은 순 4개). 휴대폰에선 옆으로 넘겨 본다 */}
      {shelf && authorHref && shelf.posts.length > 0 && (
        <section aria-labelledby="author-more" className="mt-4 flex flex-col gap-3">
          <div className="flex items-end justify-between gap-3 px-1">
            <h2 id="author-more" className="min-w-0 text-lg font-bold leading-snug text-ink">
              {mine ? "내가 올린 다른 코스" : `${shelf.name}님의 다른 코스`}
            </h2>
            <Link href={authorHref} className="tap shrink-0 text-sm font-semibold text-brand hover:underline">
              모두 보기 →
            </Link>
          </div>
          {/* relative: 카드 속 화면 읽기용 글자(sr-only)가 옆으로 넘기는 칸 밖(화면 오른쪽)으로 삐져나가 페이지가 옆으로 밀리지 않게 */}
          <ol className="scrollbar-none relative -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
            {shelf.posts.map((other, i) => (
              <li key={other.id} className="w-[78%] shrink-0 snap-start sm:w-auto">
                <CourseCard item={postToItem(other)} from="shelf" rank={i + 1} />
              </li>
            ))}
          </ol>
        </section>
      )}
    </main>
  );
}
