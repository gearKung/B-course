import Logo from "@/components/Logo";
import { SITE_NAME } from "@/lib/site";

const LINKS = [
  { href: "/", label: "코스 만들기" },
  { href: "/rss.xml", label: "RSS" },
  { href: "/sitemap.xml", label: "사이트맵" },
];

export default function Footer() {
  return (
    <footer className="mt-16 border-t border-line-soft bg-white">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div className="flex flex-col gap-3">
          <Logo />
          <p className="max-w-xs text-sm leading-6 text-ink-muted">
            가고 싶은 곳 하나만 정하면, 앞뒤 코스는 주변에서 골라 완성하는 약속 코스 빌더
          </p>
        </div>

        <nav aria-label="푸터 메뉴" className="flex gap-5 text-sm">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href} className="font-medium text-ink-sub transition-colors hover:text-brand">
              {link.label}
            </a>
          ))}
        </nav>
      </div>

      <div className="border-t border-line-soft">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 py-4 text-xs text-ink-muted sm:flex-row sm:justify-between sm:px-6">
          <span>
            © {new Date().getFullYear()} {SITE_NAME}. All rights reserved.
          </span>
          <span>지도 · 장소 정보 © NAVER Corp.</span>
        </div>
      </div>
    </footer>
  );
}
