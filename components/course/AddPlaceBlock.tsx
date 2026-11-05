import { PlusIcon } from "@/components/ui/icons";
import { estimateTravel, formatDistance, formatMinutes, TRAVEL_LABELS } from "@/lib/course/geo";

type EdgeProps = {
  label: string;
  hint?: string;
  onClick: () => void;
};

/**
 * 코스 시작/끝(또는 빈 코스)의 점선 추가 블록.
 * 데스크톱: 장소 카드와 같은 크기의 정사각 블록 / 모바일: 가로로 긴 점선 버튼
 */
export function AddPlaceBlock({ label, hint, onClick }: EdgeProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="group flex w-full items-center justify-center gap-3 rounded-card border-2 border-dashed border-line bg-white/40 px-5 py-5 text-ink-muted transition-all duration-200 hover:border-brand hover:bg-brand-soft/60 hover:text-brand focus-visible:border-brand focus-visible:outline-none md:h-full md:min-h-[212px] md:w-48 md:shrink-0 md:snap-start md:flex-col"
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface transition-colors group-hover:bg-white">
        <PlusIcon className="h-5 w-5" />
      </span>
      <span className="flex flex-col items-start gap-0.5 md:items-center">
        <span className="text-[15px] font-semibold">{label}</span>
        {hint && <span className="text-xs text-ink-muted">{hint}</span>}
      </span>
    </button>
  );
}

type InserterProps = {
  /** 앞뒤 장소 사이 직선 거리(m). 둘 중 하나라도 비어있으면 null */
  distance: number | null;
  onClick: () => void;
  label: string;
};

/** 카드 사이사이의 작은 + 버튼. 이동 거리와 수단별 예상 시간을 함께 보여준다 */
export function InsertBetween({ distance, onClick, label }: InserterProps) {
  return (
    <div className="flex items-center gap-3 py-2 pl-[22px] md:shrink-0 md:flex-col md:justify-center md:gap-2 md:px-1 md:py-0">
      <span aria-hidden="true" className="hidden h-6 w-px border-l-2 border-dotted border-line md:block" />
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        title={label}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-line bg-white text-ink-muted transition-all hover:scale-110 hover:border-brand hover:bg-brand-soft hover:text-brand"
      >
        <PlusIcon className="h-4 w-4" />
      </button>
      {distance !== null && (
        // 모바일: 한 줄로 "1.8km · 🚶 29분 · 🚇 15분 · 🚗 12분" / 데스크톱: 세로로 한 수단씩
        <span className="flex flex-wrap gap-x-2 text-xs font-medium text-ink-muted md:flex-col md:items-center md:whitespace-nowrap md:text-[11px] md:leading-4">
          <span className="font-semibold text-ink-sub">{formatDistance(distance)}</span>
          {estimateTravel(distance).map(({ mode, minutes }) => (
            <span key={mode} title={TRAVEL_LABELS[mode].label}>
              {TRAVEL_LABELS[mode].icon} {formatMinutes(minutes)}
            </span>
          ))}
        </span>
      )}
      <span aria-hidden="true" className="hidden h-6 w-px border-l-2 border-dotted border-line md:block" />
    </div>
  );
}
