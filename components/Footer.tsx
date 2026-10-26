import { SITE_NAME } from "@/lib/site";

const LINKS = [
  { href: "/", label: "코스 만들기" },
  { href: "/rss.xml", label: "RSS" },
  { href: "/sitemap.xml", label: "사이트맵" },
];

export default function Footer() {
  return (
    <footer className="border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-black">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-10 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <span className="text-lg font-bold tracking-tight text-rose-600 dark:text-rose-400">{SITE_NAME}</span>
          <p className="max-w-xs text-sm leading-6 text-zinc-500 dark:text-zinc-400">
            가고 싶은 곳 하나만 정하면, 앞뒤 코스는 주변에서 골라 완성하는 약속 코스 빌더
          </p>
        </div>

        <nav aria-label="푸터 메뉴" className="flex gap-5 text-sm">
          {LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-zinc-600 transition-colors hover:text-rose-500 dark:text-zinc-300"
            >
              {link.label}
            </a>
          ))}
        </nav>
      </div>

      <div className="border-t border-zinc-100 dark:border-zinc-900">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-6 py-4 text-xs text-zinc-400 sm:flex-row sm:justify-between">
          <span>© {new Date().getFullYear()} {SITE_NAME}. All rights reserved.</span>
          <span>지도 © NAVER Corp. · 장소 정보 제공 카카오</span>
        </div>
      </div>
    </footer>
  );
}
