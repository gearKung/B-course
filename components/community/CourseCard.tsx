"use client";

import Link from "next/link";
import { Thumb, Views } from "@/components/community/CourseBoard";
import { badge } from "@/components/ui/toss";
import { logEvent } from "@/lib/analytics";
import { itemMeta, themeOf, timeAgo, type CommunityItem } from "@/lib/community";

/**
 * 사진이 큰 코스 카드: 작성자 페이지(from "profile")와 상세 화면 아래 "이 사람의 다른 코스"(from "shelf").
 * 누르면 어디서 열었는지 같이 남긴다 (모두의 코스 목록에서 연 것과 구분)
 */
export default function CourseCard({ item, from, rank }: { item: CommunityItem; from: "profile" | "shelf"; rank: number }) {
  const theme = themeOf(item.theme);
  return (
    <Link
      href={item.href}
      prefetch={false}
      onClick={() => logEvent("community_open", { kind: item.kind, theme: item.theme, rank, from })}
      className="group flex h-full flex-col overflow-hidden rounded-card bg-white shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover"
    >
      <Thumb item={item} className="aspect-[16/9] w-full text-5xl" />
      <span className="flex flex-1 flex-col gap-1.5 p-4">
        <span className="flex items-center justify-between gap-2">
          <span className={badge("blue", "py-0.5 text-[11px]")}>
            {theme.emoji} {theme.label}
          </span>
          <Views views={item.views} />
        </span>
        <span className="line-clamp-2 text-base font-bold leading-snug text-ink group-hover:text-brand">{item.title}</span>
        <span className="text-[13px] text-ink-sub">{itemMeta(item)}</span>
        {item.places.length > 0 && <span className="line-clamp-1 text-xs text-ink-muted">{item.places.join(" → ")}</span>}
        {item.createdAt && (
          // 서버에서 그린 "3분 전"과 화면의 시각이 1분쯤 어긋날 수 있다
          <span suppressHydrationWarning className="mt-auto pt-1 text-xs text-ink-muted">
            {timeAgo(item.createdAt)}
          </span>
        )}
      </span>
    </Link>
  );
}
