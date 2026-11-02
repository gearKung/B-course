"use client";

import { ChevronLeftIcon, ChevronRightIcon, GripIcon, SwapIcon, TrashIcon } from "@/components/ui/icons";
import { getCategory } from "@/lib/course/categories";
import type { CourseStop } from "@/lib/course/types";

type Props = {
  stop: CourseStop;
  order: number;
  isAnchor: boolean;
  isFirst: boolean;
  isLast: boolean;
  focused: boolean;
  /** 드래그 중인 카드 / 드롭 대상 카드 표시 */
  dragging: boolean;
  dropTarget: boolean;
  onFocus: () => void;
  onPick: () => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  onMemoChange: (memo: string) => void;
  dragHandleProps: React.HTMLAttributes<HTMLSpanElement> & { draggable: boolean };
  dropZoneProps: React.HTMLAttributes<HTMLElement>;
};

const toolButton =
  "flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface hover:text-ink disabled:pointer-events-none disabled:opacity-30";

/** 등록된 장소 카드 (실선 박스). 빈 슬롯이면 "장소 고르기" 상태로 렌더링한다 */
export default function PlaceCard({
  stop,
  order,
  isAnchor,
  isFirst,
  isLast,
  focused,
  dragging,
  dropTarget,
  onFocus,
  onPick,
  onMove,
  onRemove,
  onMemoChange,
  dragHandleProps,
  dropZoneProps,
}: Props) {
  const category = getCategory(stop.categoryId);
  const categoryLabel = category
    ? `${category.emoji} ${category.label}`
    : (stop.place?.category.split(" > ").slice(-1)[0] ?? "코스");

  return (
    <article
      data-stop-card
      {...dropZoneProps}
      className={`group relative flex w-full flex-col gap-4 rounded-card border bg-white p-5 shadow-card transition-all duration-200 hover:-translate-y-1 hover:shadow-card-hover md:w-64 md:shrink-0 md:snap-start ${
        stop.place ? "border-transparent" : "border-line-soft"
      } ${focused ? "ring-2 ring-brand/70" : ""} ${dropTarget ? "border-brand bg-brand-soft" : ""} ${dragging ? "opacity-40" : ""}`}
    >
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span
            className={`flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-[13px] font-bold ${
              stop.place ? "bg-brand text-white" : "bg-surface text-ink-muted"
            }`}
          >
            {order}
          </span>
          {isAnchor && <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-bold text-white">메인</span>}
        </div>

        {/* 순서 변경 / 삭제. 데스크톱은 호버 시 노출, 모바일은 항상 노출 (모바일 세로 배치에선 화살표가 위/아래를 가리킴) */}
        <div className="flex items-center transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
          <span {...dragHandleProps} className={`${toolButton} hidden cursor-grab active:cursor-grabbing md:flex`} title="드래그해서 순서 변경">
            <GripIcon className="h-4 w-4" />
          </span>
          <button type="button" className={toolButton} disabled={isFirst} onClick={() => onMove(-1)} aria-label="앞 순서로">
            <ChevronLeftIcon className="h-4 w-4 rotate-90 md:rotate-0" />
          </button>
          <button type="button" className={toolButton} disabled={isLast} onClick={() => onMove(1)} aria-label="뒤 순서로">
            <ChevronRightIcon className="h-4 w-4 rotate-90 md:rotate-0" />
          </button>
          <button type="button" className={`${toolButton} hover:bg-danger/10 hover:text-danger`} onClick={onRemove} aria-label="삭제">
            <TrashIcon className="h-4 w-4" />
          </button>
        </div>
      </header>

      {stop.place ? (
        <button type="button" onClick={onFocus} className="flex min-w-0 flex-col gap-1 text-left">
          <span className="truncate text-xs font-semibold text-brand">{categoryLabel}</span>
          <span className="line-clamp-2 text-[17px] font-bold leading-snug text-ink">{stop.place.name}</span>
          <span className="truncate text-[13px] text-ink-muted">{stop.place.address}</span>
        </button>
      ) : (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-ink-muted">{categoryLabel}</span>
          <span className="text-[17px] font-bold text-ink-muted">아직 비어있어요</span>
        </div>
      )}

      <div className="mt-auto flex items-center gap-2">
        {stop.place ? (
          <>
            <input
              value={stop.memo}
              onChange={(e) => onMemoChange(e.target.value)}
              placeholder="메모 (예: 7시 예약)"
              maxLength={60}
              className="h-9 min-w-0 flex-1 rounded-xl bg-surface-soft px-3 text-[13px] text-ink-sub outline-none ring-brand placeholder:text-ink-muted focus:bg-white focus:ring-2"
            />
            <button type="button" onClick={onPick} className={`${toolButton} h-9 w-9 shrink-0 bg-surface-soft`} aria-label="다른 장소로 바꾸기" title="다른 장소로 바꾸기">
              <SwapIcon className="h-4 w-4" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onPick}
            className="h-10 w-full rounded-xl bg-brand-soft text-sm font-semibold text-brand transition-colors hover:bg-brand hover:text-white"
          >
            장소 고르기
          </button>
        )}
      </div>
    </article>
  );
}
