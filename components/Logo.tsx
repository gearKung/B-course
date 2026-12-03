import { SITE_NAME } from "@/lib/site";

/** 워드마크: 경로를 상징하는 점 3개 마크 + "B - Course" */
/** textClassName: 글자 "B - Course"에만 붙일 클래스 (상단 메뉴가 좁은 휴대폰에서 글자를 숨길 때) */
export default function Logo({ className = "", textClassName = "" }: { className?: string; textClassName?: string }) {
  return (
    <span className={`flex items-center gap-2 ${className}`}>
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
        <rect width="26" height="26" rx="8" className="fill-brand" />
        <path d="M7 17.5 L13 9 L19 17.5" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="0.1 4" />
        <circle cx="7" cy="17.5" r="2.2" fill="white" />
        <circle cx="13" cy="9" r="2.2" fill="white" />
        <circle cx="19" cy="17.5" r="2.2" fill="white" />
      </svg>
      <span className={`text-[17px] font-extrabold tracking-tight text-ink ${textClassName}`}>{SITE_NAME}</span>
    </span>
  );
}
