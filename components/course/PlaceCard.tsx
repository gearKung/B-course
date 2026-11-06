"use client";

import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, GripIcon, PlusIcon, SwapIcon, TrashIcon } from "@/components/ui/icons";
import { getCategory } from "@/lib/course/categories";
import { distanceMeters, formatDistance, walkMinutes } from "@/lib/course/geo";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import { MAX_ALTERNATES, type CourseStop, type Place } from "@/lib/course/types";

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
  /** Plan B 후보 추가(피커 열기) / 후보로 바꿔 가기 / 후보 삭제 */
  onAddAlternate: () => void;
  onUseAlternate: (placeId: string) => void;
  onRemoveAlternate: (placeId: string) => void;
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
  onAddAlternate,
  onUseAlternate,
  onRemoveAlternate,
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
        <div className="flex min-w-0 flex-col gap-2">
          <button type="button" onClick={onFocus} className="flex min-w-0 flex-col gap-1 text-left">
            <span className="truncate text-xs font-semibold text-brand">{categoryLabel}</span>
            <span className="line-clamp-2 text-[17px] font-bold leading-snug text-ink">{stop.place.name}</span>
            <span className="truncate text-[13px] text-ink-muted">{stop.place.address}</span>
          </button>
          <NaverPlaceLink place={stop.place} className="w-fit text-xs font-semibold text-naver hover:underline">
            영업·웨이팅 확인 ↗
          </NaverPlaceLink>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-ink-muted">{categoryLabel}</span>
          <span className="text-[17px] font-bold text-ink-muted">아직 비어있어요</span>
        </div>
      )}

      {stop.place && (
        <PlanB
          main={stop.place}
          alternates={stop.alternates ?? []}
          onAdd={onAddAlternate}
          onUse={onUseAlternate}
          onRemove={onRemoveAlternate}
        />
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

/** 네이버 지도 장소 페이지(영업 중·라스트오더·리뷰)를 새 탭으로 연다 */
function NaverPlaceLink({ place, className, children }: { place: Place; className?: string; children: React.ReactNode }) {
  return (
    <a
      href={naverPlaceSearchUrl(place)}
      target="_blank"
      rel="noopener noreferrer"
      title={`${place.name} 네이버 지도에서 보기`}
      className={className}
    >
      {children}
    </a>
  );
}

/** 원래 장소에서 후보까지: "120m · 도보 2분" (멀면 거리만) */
function distanceLabel(from: Place, to: Place) {
  const m = distanceMeters(from, to);
  return m <= 1000 ? `${formatDistance(m)} · 도보 ${walkMinutes(m)}분` : formatDistance(m);
}

/**
 * Plan B 후보 목록. 웨이팅이 길거나 만석일 때, 혹은 아직 못 정했을 때
 * 저장해 둔 후보를 눌러 바로 메인 장소와 바꾼다 (원래 장소는 후보로 내려가 되돌릴 수 있다)
 */
function PlanB({
  main,
  alternates,
  onAdd,
  onUse,
  onRemove,
}: {
  main: Place;
  alternates: Place[];
  onAdd: () => void;
  onUse: (placeId: string) => void;
  onRemove: (placeId: string) => void;
}) {
  const canAdd = alternates.length < MAX_ALTERNATES;

  if (alternates.length === 0) {
    return (
      <button
        type="button"
        onClick={onAdd}
        className="flex items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2 text-left text-ink-muted transition-colors hover:border-brand hover:bg-brand-soft/60 hover:text-brand"
      >
        <PlusIcon className="h-4 w-4 shrink-0" />
        <span className="flex min-w-0 flex-col">
          <span className="text-[13px] font-semibold">Plan B 후보 저장</span>
          <span className="truncate text-[11px]">웨이팅·만석이면 바로 갈 곳</span>
        </span>
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-surface-soft p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-ink-sub">
          Plan B <span className="font-medium text-ink-muted">{alternates.length}/{MAX_ALTERNATES}</span>
        </span>
        {canAdd && (
          <button type="button" onClick={onAdd} className="flex items-center gap-0.5 text-xs font-semibold text-brand hover:underline">
            <PlusIcon className="h-3.5 w-3.5" /> 후보 추가
          </button>
        )}
      </div>
      <ul className="flex flex-col gap-1.5">
        {alternates.map((alt, i) => (
          // 1줄: [B] 이름 ↗ (네이버 지도) ×   2줄: 거리 · 도보 시간   [여기로]
          <li key={alt.id} className="flex flex-col gap-1.5 rounded-xl bg-white px-2.5 py-2">
            <div className="flex items-center gap-2">
              <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-surface text-[10px] font-bold text-ink-sub">
                {String.fromCharCode(66 + i)}
              </span>
              {/* 이름을 누르면 네이버 지도에서 만석·영업 여부를 바로 확인 */}
              <NaverPlaceLink
                place={alt}
                className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink hover:text-naver hover:underline"
              >
                {alt.name} <span className="text-[11px] text-naver">↗</span>
              </NaverPlaceLink>
              <button
                type="button"
                onClick={() => onRemove(alt.id)}
                aria-label={`${alt.name} 후보 삭제`}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:text-danger"
              >
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 pl-7">
              <span className="truncate text-[11px] text-ink-muted">{distanceLabel(main, alt)}</span>
              <button
                type="button"
                onClick={() => onUse(alt.id)}
                title={`${main.name} 대신 ${alt.name}(으)로 바꾸기`}
                className="h-7 shrink-0 rounded-lg bg-brand-soft px-2.5 text-xs font-semibold text-brand transition-colors hover:bg-brand hover:text-white"
              >
                여기로
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
