import Link from "next/link";
import Logo from "@/components/Logo";
import { isNaverSearchEnabled } from "@/lib/naver-local";

const navLink = "rounded-xl px-3 py-2 text-sm font-semibold transition-colors";

/** 상단 GNB: 스크롤해도 따라오는 반투명 화이트 바. 페이지 안 주요 섹션으로 바로 이동 */
export default function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-line-soft bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:h-16 sm:px-6">
        <Link href="/" aria-label="B - Course 홈">
          <Logo />
        </Link>
        <nav aria-label="바로가기" className="flex items-center gap-1">
          {/* 인기 장소 섹션은 검색 API 키가 있을 때만 렌더링된다 */}
          {isNaverSearchEnabled() && (
            // "/#…": 지역 가이드 같은 다른 페이지에서 눌러도 홈의 해당 섹션으로 간다
            <Link href="/#popular" className={`${navLink} bg-brand-soft text-brand hover:bg-brand hover:text-white`}>
              🔥 인기 장소
            </Link>
          )}
          <Link href="/glamping" className={`${navLink} text-ink-sub hover:bg-surface`}>
            🏕️ 글램핑
          </Link>
          <Link href="/#share" className={`${navLink} hidden text-ink-sub hover:bg-surface sm:block`}>
            코스 공유
          </Link>
        </nav>
      </div>
    </header>
  );
}
