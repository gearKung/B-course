import type { Metadata } from "next";
import Link from "next/link";
import { Thumb, Views } from "@/components/community/CourseBoard";
import { ProviderMark } from "@/components/auth/LoginButtons";
import { LogoutButton, MyLogin } from "@/components/my/MyAccount";
import MySavedCourses from "@/components/my/MySavedCourses";
import { badge, btn, card, pageBadge, pageDesc, pageTitle, sectionDesc, sectionTitle } from "@/components/ui/toss";
import { enabledProviders, getCurrentUser, PROVIDERS } from "@/lib/auth";
import { itemMeta, LOGGED_OUT_PARAM, LOGIN_RESULT, themeOf, timeAgo, type MyPostItem } from "@/lib/community";
import { getDisplayName, isCommunityEnabled, loadMyPosts } from "@/lib/community-store";

export const metadata: Metadata = {
  title: "내 코스",
  description: "이 기기에 저장한 코스와 모두의 코스에 올린 코스를 한곳에서 봐요.",
  // 사람마다 다른 화면이라 검색에 나오지 않게
  robots: { index: false, follow: false },
};

/** 내가 올린 코스 한 줄 (신고로 숨겨진 코스는 주소가 닫혀서 누를 수 없게) */
function MyPostRow({ item }: { item: MyPostItem }) {
  const theme = themeOf(item.theme);
  const body = (
    <>
      <Thumb item={item} className="h-14 w-14 shrink-0 rounded-xl text-2xl" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[15px] font-bold text-ink">{item.title}</span>
          {item.hidden && <span className={badge("red", "shrink-0 py-0.5 text-[11px]")}>신고로 숨겨짐</span>}
        </span>
        <span className="truncate text-[13px] text-ink-sub">{itemMeta(item)}</span>
        <span className="truncate text-xs text-ink-muted">
          {theme.emoji} {theme.label}
          {item.createdAt ? ` · ${timeAgo(item.createdAt)}` : ""}
        </span>
      </span>
      <Views views={item.hidden ? null : item.views} />
    </>
  );
  return (
    <li className="border-b border-line-soft last:border-b-0">
      {item.hidden ? (
        <div className="flex items-center gap-3 px-4 py-3.5 opacity-60 sm:gap-4">{body}</div>
      ) : (
        <Link href={item.href} prefetch={false} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-soft sm:gap-4">
          {body}
        </Link>
      )}
    </li>
  );
}

/**
 * /my — 내 코스: 이 기기에 저장한 코스 + 모두의 코스에 올린 코스(카카오·네이버 로그인).
 * 로그인 쿠키를 읽어서 사람마다 다르게 그린다 (미리 만들어 두지 않는다)
 */
export default async function MyPage({ searchParams }: PageProps<"/my">) {
  const params = await searchParams;
  const login = params.login;
  const loginMessage = typeof login === "string" ? (LOGIN_RESULT[login] ?? LOGIN_RESULT.fail) : null;
  const loggedOut = params[LOGGED_OUT_PARAM] === "1";
  const enabled = isCommunityEnabled();
  const user = enabled ? await getCurrentUser() : null;
  const [posts, displayName] = user ? await Promise.all([loadMyPosts(user).catch(() => null), getDisplayName(user.id).catch(() => null)]) : [[], null];
  const providers = enabledProviders();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-8 sm:px-6 sm:pt-12">
      <header className="flex flex-col gap-3">
        <span className={pageBadge("blue")}>🗂️ 내 코스</span>
        <h1 className={pageTitle}>내가 만든 코스</h1>
        <p className={pageDesc}>저장해 둔 코스와 모두의 코스에 올린 코스를 한곳에서 볼 수 있어요.</p>
      </header>

      {/* 로그인한 계정 + 로그아웃 (맨 위에 둬서 바로 보이게) */}
      {user && (
        <section aria-label="로그인한 계정" className="flex items-center gap-3 rounded-card bg-white p-4 shadow-card sm:gap-4 sm:p-5">
          <ProviderMark provider={user.provider} large />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <b className="truncate text-[15px] font-bold text-ink sm:text-base">{displayName ?? user.nickname}</b>
            <span className="truncate text-[13px] text-ink-muted">{PROVIDERS[user.provider].label} 계정으로 로그인됨</span>
          </div>
          <LogoutButton />
        </section>
      )}

      <MySavedCourses />

      {enabled && (
        <section className={card} aria-labelledby="my-posts">
          <div className="flex flex-col gap-1">
            <h2 id="my-posts" className={sectionTitle}>
              모두의 코스에 올린 코스 {posts && posts.length > 0 && <span className="text-brand">{posts.length}</span>}
            </h2>
            {user ? (
              <p className={sectionDesc}>다른 기기에서도 같은 계정으로 로그인하면 여기서 모아 볼 수 있어요.</p>
            ) : (
              <p className={sectionDesc}>올린 코스는 계정에 남아서, 카카오나 네이버로 로그인하면 어느 기기에서든 모아 볼 수 있어요.</p>
            )}
          </div>

          {loginMessage && !user && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {loginMessage}
            </p>
          )}
          {loggedOut && !loginMessage && !user && (
            <p role="status" className="text-sm font-semibold text-ink-sub">
              로그아웃했어요. 이 기기에 저장한 코스는 그대로 남아 있어요.
            </p>
          )}

          {!user ? (
            providers.length > 0 ? (
              <MyLogin providers={providers} />
            ) : (
              <p className="text-sm text-ink-muted">지금은 로그인할 수 없어요. 잠시 후 다시 시도해 주세요.</p>
            )
          ) : posts === null ? (
            <p className="text-sm text-danger">올린 코스를 불러오지 못했어요. 잠시 후 새로고침해 주세요.</p>
          ) : posts.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <p className="text-sm text-ink-muted">
                아직 올린 코스가 없어요. 코스를 짜고 아래쪽 <b className="font-semibold text-ink-sub">모두의 코스에 올리기</b>를 눌러 보세요.
              </p>
              <Link href="/courses" className={btn("gray", "md")}>
                모두의 코스 둘러보기
              </Link>
            </div>
          ) : (
            <>
              <ul className="-mx-1 flex flex-col overflow-hidden rounded-2xl ring-1 ring-inset ring-line-soft">
                {posts.map((item) => (
                  <MyPostRow key={item.id} item={item} />
                ))}
              </ul>
              <p className="text-xs leading-5 text-ink-muted">
                코스를 누르면 다른 사람에게 보이는 화면이 열려요. 지우려면 그 화면 아래 &lsquo;내가 올린 코스 지우기&rsquo;를 누르세요.
                {posts.some((p) => p.hidden) && " 신고가 쌓여 숨겨진 코스는 다른 사람에게 보이지 않아요."}
              </p>
            </>
          )}
        </section>
      )}
    </main>
  );
}
