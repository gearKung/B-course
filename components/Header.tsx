import Link from "next/link";
import Logo from "@/components/Logo";

const navLink = "whitespace-nowrap rounded-xl px-2 py-2 text-sm font-semibold text-ink-sub transition-colors hover:bg-surface hover:text-ink sm:px-3";

/**
 * 상단 GNB: 스크롤해도 따라오는 반투명 화이트 바.
 * 메뉴는 핵심 기능 3개만 (예전엔 인기 장소·크리스마스까지 5개라 어디부터 봐야 할지 헷갈렸다).
 * 시즌 페이지(크리스마스)는 홈 배너와 홈 아래 카드로 들어간다.
 */
export default function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-line-soft bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:h-16 sm:px-6">
        <Link href="/" aria-label="B - Course 홈" className="shrink-0 whitespace-nowrap">
          <Logo />
        </Link>
        <nav aria-label="바로가기" className="flex items-center gap-1">
          {/* "/#…": 다른 페이지에서 눌러도 홈의 코스 칸으로 간다 */}
          <Link href="/#course" className={navLink}>
            코스 만들기
          </Link>
          <Link href="/midpoint" className={navLink}>
            <span className="md:hidden">중간 찾기</span>
            <span className="hidden md:inline">중간 지점 찾기</span>
          </Link>
          {/* 휴대폰은 자리가 좁아 글램핑 대신 유형 테스트(방문자를 가장 많이 데려오는 기능)를 보여준다 */}
          <Link href="/test" className={`${navLink} font-bold text-[#ff5f8f] hover:text-[#ff5f8f]`}>
            💘 테스트
          </Link>
          <Link href="/glamping" className={`${navLink} hidden sm:block`}>
            글램핑
          </Link>
        </nav>
      </div>
    </header>
  );
}
