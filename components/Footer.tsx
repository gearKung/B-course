import Link from "next/link";
import InstallApp from "@/components/InstallApp";
import Logo from "@/components/Logo";
import { PROVINCES } from "@/lib/course/regions";
import { GLAMPING_AREAS } from "@/lib/glamping";
import { CONTACT_EMAIL, SITE_NAME } from "@/lib/site";

const LINKS = [
  { href: "/", label: "코스 만들기" },
  { href: "/midpoint", label: "약속 장소 중간 찾기" },
  { href: "/about", label: "서비스 소개·문의" },
  { href: "/privacy", label: "개인정보처리방침" },
  { href: "/terms", label: "이용약관" },
];

export default function Footer() {
  return (
    <footer className="mt-16 border-t border-line-soft bg-white">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div className="flex flex-col gap-3">
          <Logo />
          <p className="max-w-xs text-sm leading-6 text-ink-muted">
            데이트·약속·여행 코스를 한 번에 정하는 코스 빌더
          </p>
          <InstallApp />
        </div>

        <nav aria-label="푸터 메뉴" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`inline-block py-1.5 font-medium transition-colors hover:text-brand ${link.href === "/privacy" ? "font-bold text-ink" : "text-ink-sub"}`}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>

      {/* 모든 페이지에서 지역 가이드로 이어지는 링크 (검색엔진이 지역 페이지를 찾는 경로) */}
      <nav aria-label="지역별 코스 가이드" className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-6">
        <p className="mb-2 text-xs font-semibold text-ink-muted">글램핑 1박 2일</p>
        <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-0.5 text-sm">
          <li>
            <Link href="/glamping" className="inline-block py-1 text-ink-sub transition-colors hover:text-brand">
              경기·강원·충청 글램핑
            </Link>
          </li>
          {GLAMPING_AREAS.map((a) => (
            <li key={a.id}>
              <Link href={`/glamping/${a.id}`} className="inline-block py-1 text-ink-sub transition-colors hover:text-brand">
                {a.name} 글램핑
              </Link>
            </li>
          ))}
        </ul>
        <p className="mb-2 text-xs font-semibold text-ink-muted">지역별 데이트 코스</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm">
          {PROVINCES.map((p) => (
            <li key={p.id}>
              {/* 링크 글자도 검색어 형태로 ("서울 데이트 코스") — 검색엔진이 링크 대상 페이지의 주제로 읽는다 */}
              <Link href={`/area/${p.id}`} className="inline-block py-1 text-ink-sub transition-colors hover:text-brand">
                {p.name} 데이트 코스
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="border-t border-line-soft">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 py-4 text-xs text-ink-muted sm:flex-row sm:justify-between sm:px-6">
          <span>
            © {new Date().getFullYear()} {SITE_NAME}. All rights reserved.
          </span>
          <span>
            문의 <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-brand">{CONTACT_EMAIL}</a> · 지도 · 장소 정보 © NAVER Corp.
          </span>
        </div>
      </div>
    </footer>
  );
}
