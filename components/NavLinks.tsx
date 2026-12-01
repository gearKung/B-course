"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = {
  href: string;
  label: string;
  short?: string;
  match: (path: string) => boolean;
  hideOnMobile?: boolean;
  accent?: boolean;
  /** 다른 메뉴보다 눈에 띄게 (연한 파란 바탕 + 파란 글자) */
  highlight?: boolean;
  /** 글자 앞 그림 (휴대폰은 자리가 좁아 뺀다) */
  icon?: string;
};

const ITEMS: Item[] = [
  // "/#course": 다른 페이지에서 눌러도 홈의 코스 칸으로 간다. 휴대폰은 로고가 홈이라 뺀다
  { href: "/#course", label: "코스 만들기", match: (p) => p === "/", hideOnMobile: true },
  {
    href: "/courses",
    label: "모두의 코스",
    match: (p) => p.startsWith("/courses") || p.startsWith("/glamping") || p === "/christmas" || p === "/yearend",
    highlight: true,
    icon: "🏆",
  },
  { href: "/midpoint", label: "중간 지점 찾기", short: "중간 찾기", match: (p) => p.startsWith("/midpoint") },
  { href: "/test", label: "테스트", icon: "💘", match: (p) => p.startsWith("/test"), accent: true },
];

/** 상단 메뉴 글자 (지금 보고 있는 메뉴는 진하게 + 아래 막대). 폭 360 휴대폰에서도 한 줄에 들어가게 휴대폰은 글자·간격을 줄인다 */
export default function NavLinks() {
  const pathname = usePathname() ?? "/";
  return (
    <nav aria-label="바로가기" className="flex items-center sm:gap-1">
      {ITEMS.map((item) => {
        const active = item.match(pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`relative whitespace-nowrap rounded-xl px-1.5 py-2 text-[13px] transition-colors sm:px-3 sm:text-[15px] ${item.hideOnMobile ? "hidden sm:block" : ""} ${
              item.highlight
                ? "bg-brand-soft font-bold text-brand-strong hover:bg-[#d6e9ff]"
                : active
                  ? "font-bold text-ink hover:bg-surface"
                  : item.accent
                    ? "font-bold text-[#ff5f8f] hover:bg-surface"
                    : "font-semibold text-ink-sub hover:bg-surface hover:text-ink"
            }`}
          >
            {item.icon && (
              <span aria-hidden="true" className="mr-1 hidden sm:inline">
                {item.icon}
              </span>
            )}
            {item.short ? (
              <>
                <span className="md:hidden">{item.short}</span>
                <span className="hidden md:inline">{item.label}</span>
              </>
            ) : (
              item.label
            )}
            {active && (
              <span
                aria-hidden="true"
                className={`absolute inset-x-1.5 -bottom-[9px] h-[2px] rounded-full sm:-bottom-[13px] sm:inset-x-3 ${item.highlight ? "bg-brand" : "bg-ink"}`}
              />
            )}
          </Link>
        );
      })}
    </nav>
  );
}
