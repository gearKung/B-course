/**
 * 토스 UI 기준 공통 모양 (버튼·배지·칩·카드·제목).
 * 페이지마다 버튼 높이·모서리·색이 조금씩 달라 어수선했던 것을 여기 하나로 모았다.
 * <button>·<Link>·<a> 어디에나 className으로 붙여 쓴다.
 *
 * 버튼 종류
 *   primary  파란 바탕 (한 화면에 하나: 가장 중요한 행동)
 *   weak     연한 파란 바탕 + 파란 글자 (두 번째 행동)
 *   gray     회색 바탕 + 진한 회색 글자 (보조 행동)
 *   ghost    바탕 없음 (덜 중요한 행동)
 *   danger   빨간 글자 (삭제·신고)
 * 크기: sm 36px · md 44px · lg 52px · xl 56px
 */

type Variant = "primary" | "weak" | "gray" | "ghost" | "danger" | "dark";
type Size = "sm" | "md" | "lg" | "xl";

const VARIANT: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-brand-strong",
  weak: "bg-brand-soft text-brand-strong hover:bg-[#d6e9ff]",
  gray: "bg-surface text-ink-sub hover:bg-line-soft",
  ghost: "text-ink-sub hover:bg-surface",
  danger: "bg-danger/10 text-danger hover:bg-danger/15",
  dark: "bg-ink text-white hover:bg-[#333d4b]",
};

const SIZE: Record<Size, string> = {
  sm: "h-9 rounded-[10px] px-3 text-[13px]",
  md: "h-11 rounded-xl px-4 text-sm",
  lg: "h-[52px] rounded-2xl px-5 text-[15px]",
  xl: "h-14 rounded-2xl px-6 text-base",
};

export function btn(variant: Variant = "primary", size: Size = "md", extra = "") {
  return `inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap font-bold transition-colors disabled:pointer-events-none disabled:opacity-40 ${VARIANT[variant]} ${SIZE[size]} ${extra}`;
}

type BadgeTone = "blue" | "gray" | "red" | "green" | "dark" | "orange";
const BADGE: Record<BadgeTone, string> = {
  blue: "bg-brand-soft text-brand-strong",
  gray: "bg-surface text-ink-sub",
  red: "bg-danger/10 text-danger",
  green: "bg-[#e5f8ee] text-[#008a3e]",
  dark: "bg-ink text-white",
  orange: "bg-[#fff3e0] text-[#c25e00]",
};

const BADGE_BASE = "inline-flex w-fit shrink-0 items-center gap-1 font-bold";

/** 작은 꼬리표 (토스처럼 둥근 네모) */
export function badge(tone: BadgeTone = "blue", extra = "") {
  return `${BADGE_BASE} rounded-md px-2 py-[3px] text-xs ${BADGE[tone]} ${extra}`;
}

/** 페이지 맨 위 제목 위의 꼬리표 ("🏆 모두의 코스"). 작은 꼬리표는 큰 제목 옆에서 너무 작아 보여 따로 키웠다 */
export function pageBadge(tone: BadgeTone = "blue") {
  return `${BADGE_BASE} rounded-lg px-3 py-1.5 text-sm sm:text-[15px] ${BADGE[tone]}`;
}

/** 고르는 칩 (지역·날짜·조건). 고르면 진한 바탕 */
export function chip(selected: boolean, extra = "") {
  return `inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-full px-3.5 text-sm font-bold transition-colors ${
    selected ? "bg-ink text-white" : "bg-surface text-ink-sub hover:bg-line-soft"
  } ${extra}`;
}

/** 흰 카드 (페이지의 큰 덩어리) */
export const card = "flex flex-col gap-4 rounded-card bg-white p-5 shadow-card sm:p-6";

/** 페이지 맨 위 제목·설명 */
export const pageTitle = "text-[26px] font-bold leading-[1.35] tracking-tight text-ink sm:text-[32px]";
export const pageDesc = "max-w-2xl text-[15px] leading-7 text-ink-sub sm:text-base";
/** 카드 안 제목·설명 */
export const sectionTitle = "text-lg font-bold leading-snug text-ink sm:text-xl";
export const sectionDesc = "text-[13px] leading-5 text-ink-muted sm:text-sm";

/** 탭처럼 둘 중 하나를 고르는 묶음 (대중교통/자차 등) */
export const segment = "flex rounded-xl bg-surface p-1";
export function segmentItem(selected: boolean, extra = "") {
  return `h-8 rounded-lg px-3 text-[13px] font-bold transition-all ${selected ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink-sub"} ${extra}`;
}
