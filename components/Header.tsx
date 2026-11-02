import Link from "next/link";
import Logo from "@/components/Logo";

/** 상단 GNB: 스크롤해도 따라오는 반투명 화이트 바 */
export default function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-line-soft bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:h-16 sm:px-6">
        <Link href="/" aria-label="B - Course 홈">
          <Logo />
        </Link>
        <Link
          href="/"
          className="rounded-xl bg-brand-soft px-3.5 py-2 text-sm font-semibold text-brand transition-colors hover:bg-brand hover:text-white"
        >
          새 코스 만들기
        </Link>
      </div>
    </header>
  );
}
