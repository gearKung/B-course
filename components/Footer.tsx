import Link from "next/link";
import InstallApp from "@/components/InstallApp";
import Logo from "@/components/Logo";
import { PROVINCES } from "@/lib/course/regions";
import { SITE_NAME } from "@/lib/site";

/** 서비스 바로가기 (글램핑 지역별 페이지는 /glamping 목록에서 이어진다: 하단에 16개를 다 깔면 어수선해서) */
const SERVICES = [
  { href: "/", label: "코스 만들기" },
  { href: "/test", label: "데이트 유형 테스트" },
  { href: "/courses", label: "모두의 코스" },
  { href: "/midpoint", label: "약속 장소 중간 찾기" },
  { href: "/glamping", label: "글램핑 1박 2일" },
];

/** 맨 아래 줄: 소개·약관 (개인정보처리방침은 다른 링크보다 눈에 띄게 굵게) */
const POLICIES = [
  { href: "/about", label: "서비스 소개" },
  { href: "/privacy", label: "개인정보처리방침", strong: true },
  { href: "/terms", label: "이용약관" },
];

/** 링크 한 줄 높이를 모든 칸에서 같게 (32px) */
const linkRow = "flex h-8 items-center whitespace-nowrap text-sm text-ink-sub transition-colors hover:text-brand";
const heading = "mb-1.5 text-xs font-bold text-ink-muted";

/**
 * 하단: [로고·소개 | 서비스 | 지역별 데이트 코스] 세 칸 + 맨 아래 약관·저작권 줄.
 * 서비스(2열 3줄)와 지역(6열 3줄)을 같은 줄 높이·같은 줄 수로 맞춰 칸 높이가 들쭉날쭉하지 않게 한다
 */
export default function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="mt-16 border-t border-line-soft bg-white">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-8 px-4 py-10 sm:grid-cols-[auto_auto] sm:justify-start sm:gap-x-14 sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:gap-x-16">
        <div className="flex flex-col gap-3 sm:col-span-2 lg:col-span-1">
          <Logo />
          <p className="max-w-[17rem] text-sm leading-6 text-ink-muted [text-wrap:balance]">데이트·약속·여행 코스를 한 번에 정하는 코스 빌더</p>
          <InstallApp />
        </div>

        <nav aria-label="서비스 바로가기">
          <p className={heading}>서비스</p>
          <ul className="grid grid-cols-2 gap-x-6">
            {SERVICES.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className={linkRow}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* 모든 페이지에서 시·도 가이드로 이어지는 링크 (검색엔진이 지역 페이지를 찾는 경로, 세부 동네는 시·도 페이지에서).
            보이는 글자는 "서울"로 짧게, 화면 낭독기·검색엔진에는 "서울 데이트 코스"로 읽히게 뒤를 숨겨 둔다 */}
        <nav aria-label="지역별 데이트 코스">
          <p className={heading}>지역별 데이트 코스</p>
          <ul className="grid grid-cols-6 gap-x-4 sm:gap-x-5">
            {PROVINCES.map((p) => (
              <li key={p.id}>
                <Link href={`/area/${p.id}`} prefetch={false} className={linkRow}>
                  {p.name}
                  <span className="sr-only"> 데이트 코스</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="border-t border-line-soft">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <nav aria-label="약관" className="flex items-center text-[13px]">
            {POLICIES.map((link, i) => (
              <span key={link.href} className="flex items-center">
                {i > 0 && <span aria-hidden="true" className="mx-2.5 h-3 w-px bg-line" />}
                <Link
                  href={link.href}
                  className={`tap transition-colors hover:text-brand ${link.strong ? "font-bold text-ink" : "font-medium text-ink-sub"}`}
                >
                  {link.label}
                </Link>
              </span>
            ))}
          </nav>
          <p className="text-xs leading-5 text-ink-muted">
            © {year} {SITE_NAME} · 지도·장소 정보 © NAVER Corp.
          </p>
        </div>
      </div>
    </footer>
  );
}
