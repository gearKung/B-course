import type { Metadata } from "next";
import { ProviderMark } from "@/components/auth/LoginButtons";
import { LoginHint, LogoutButton, MyLogin } from "@/components/my/MyAccount";
import MyCourses from "@/components/my/MyCourses";
import MySavedCourses from "@/components/my/MySavedCourses";
import { card, pageBadge, pageDesc, pageTitle, sectionDesc, sectionTitle } from "@/components/ui/toss";
import { enabledProviders, getCurrentUser, PROVIDERS } from "@/lib/auth";
import { LOGGED_OUT_PARAM, LOGIN_RESULT, suggestName } from "@/lib/community";
import { getDisplayName, isCommunityEnabled } from "@/lib/community-store";
import { listMyCourses } from "@/lib/my-courses-store";

export const metadata: Metadata = {
  title: "내 코스",
  description: "저장한 코스를 모아 보고, 코스마다 모두의 코스에 공개할지 정해요.",
  // 사람마다 다른 화면이라 검색에 나오지 않게
  robots: { index: false, follow: false },
};

/**
 * /my — 내 코스.
 * - 로그인했으면: 계정에 저장한 코스. 코스마다 모두의 코스 공개 켜기·끄기와 공개 범위(메모·시간표 등)를 바꾼다 (components/my/MyCourses.tsx)
 * - 로그인 안 했으면: 이 브라우저에 저장한 코스 + 로그인 버튼 (로그인하면 계정으로 옮길 수 있다)
 * 로그인 쿠키를 읽어서 사람마다 다르게 그린다 (미리 만들어 두지 않는다)
 */
export default async function MyPage({ searchParams }: PageProps<"/my">) {
  const params = await searchParams;
  const login = params.login;
  const loginMessage = typeof login === "string" ? (LOGIN_RESULT[login] ?? LOGIN_RESULT.fail) : null;
  const loggedOut = params[LOGGED_OUT_PARAM] === "1";
  const enabled = isCommunityEnabled();
  const user = enabled ? await getCurrentUser() : null;
  const [courses, displayName] = user ? await Promise.all([listMyCourses(user).catch(() => null), getDisplayName(user.id).catch(() => null)]) : [null, null];
  const providers = enabledProviders();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-8 sm:px-6 sm:pt-12">
      <header className="flex flex-col gap-3">
        <span className={pageBadge("blue")}>🗂️ 내 코스</span>
        <h1 className={pageTitle}>내가 만든 코스</h1>
        <p className={pageDesc}>저장해 둔 코스를 모아 보고, 코스마다 모두의 코스에 공개할지와 어디까지 보여 줄지 정할 수 있어요.</p>
      </header>

      {user ? (
        <>
          {/* 로그인한 계정 + 로그아웃 (맨 위에 둬서 바로 보이게) */}
          <section aria-label="로그인한 계정" className="flex items-center gap-3 rounded-card bg-white p-4 shadow-card sm:gap-4 sm:p-5">
            <ProviderMark provider={user.provider} large />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <b className="truncate text-[15px] font-bold text-ink sm:text-base">{displayName ?? user.nickname}</b>
              <span className="truncate text-[13px] text-ink-muted">{PROVIDERS[user.provider].label} 계정으로 로그인됨</span>
            </div>
            <LogoutButton />
          </section>

          {courses ? (
            <MyCourses
              initial={courses}
              user={{
                nickname: user.nickname,
                provider: user.provider,
                providerLabel: PROVIDERS[user.provider].label,
                displayName,
                suggestedName: displayName ?? suggestName(user.nickname),
              }}
            />
          ) : (
            <section className={card}>
              <p role="alert" className="text-sm font-semibold text-danger">
                내 코스를 불러오지 못했어요. 잠시 후 새로고침해 주세요.
              </p>
            </section>
          )}
        </>
      ) : (
        <>
          <LoginHint on={false} />
          <MySavedCourses />

          {enabled && (
            <section className={card} aria-labelledby="my-login">
              <div className="flex flex-col gap-1">
                <h2 id="my-login" className={sectionTitle}>
                  로그인하고 계정에 저장하기
                </h2>
                <p className={sectionDesc}>
                  카카오나 네이버로 로그인하면 코스가 계정에 저장돼 어느 기기에서든 볼 수 있고, 코스마다 모두의 코스에 공개할지 정할 수 있어요. 이 브라우저에 저장한 코스는 로그인한 뒤
                  계정으로 옮길 수 있어요.
                </p>
              </div>

              {loginMessage && (
                <p role="alert" className="text-sm font-semibold text-danger">
                  {loginMessage}
                </p>
              )}
              {loggedOut && !loginMessage && (
                <p role="status" className="text-sm font-semibold text-ink-sub">
                  로그아웃했어요. 계정에 저장한 코스는 다시 로그인하면 볼 수 있어요.
                </p>
              )}

              {providers.length > 0 ? <MyLogin providers={providers} /> : <p className="text-sm text-ink-muted">지금은 로그인할 수 없어요. 잠시 후 다시 시도해 주세요.</p>}
            </section>
          )}
        </>
      )}
    </main>
  );
}
