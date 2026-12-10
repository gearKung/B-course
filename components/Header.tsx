import Link from "next/link";
import Logo from "@/components/Logo";
import NavLinks from "@/components/NavLinks";

/**
 * 상단 메뉴: 스크롤해도 따라오는 반투명 흰 막대 (토스처럼 로고 + 글자 메뉴만).
 * 메뉴는 5개: 코스 만들기 · 모두의 코스 · 중간 지점 · 테스트 · 내 코스 (휴대폰은 맨 오른쪽 사람 그림).
 * 글램핑·크리스마스는 따로 메뉴를 두지 않고 "모두의 코스"의 테마 코스로 들어간다 (홈 아래 카드로도 간다)
 */
export default function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-line-soft bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-2 px-4 sm:h-16 sm:px-6">
        <Link href="/" aria-label="B - Course 홈" className="tap shrink-0 whitespace-nowrap">
          {/* 폭 390 미만 휴대폰(갤럭시 360 등)은 메뉴 자리가 모자라 글자를 빼고 마크만 (링크 이름은 aria-label로) */}
          <Logo textClassName="max-[389px]:sr-only" />
        </Link>
        <NavLinks />
      </div>
    </header>
  );
}
