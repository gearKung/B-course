"use client";

import NaverPhoto from "@/components/ui/NaverPhoto";
import { getCategory } from "@/lib/course/categories";
import type { Place } from "@/lib/course/types";
import { usePlacePhotos } from "@/lib/course/use-place-info";

const tile = "relative flex h-[84px] w-[84px] shrink-0 overflow-hidden rounded-xl transition-shadow";
const selectedRing = "ring-[3px] ring-brand ring-offset-2";

function Check() {
  return (
    <span aria-hidden="true" className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-white shadow">
      ✓
    </span>
  );
}

/** 장소 사진 한 칸 (그 장소 사진을 찾아 보여 준다. 못 찾으면 업종 그림) */
function PlaceTile({ place, categoryId, selected, onPick }: { place: Place; categoryId: string | null; selected: boolean; onPick: () => void }) {
  const { value: photos, loading } = usePlacePhotos(place);
  const emoji = getCategory(categoryId)?.emoji ?? "📍";
  return (
    <button type="button" onClick={onPick} aria-pressed={selected} className="flex w-[84px] shrink-0 flex-col gap-1 text-left">
      <span className={`${tile} ${selected ? selectedRing : ""} ${loading ? "animate-pulse bg-surface" : ""}`}>
        {!loading && <NaverPhoto photo={photos?.[0] ?? null} alt={place.name} fallback={emoji} className="h-full w-full text-2xl" />}
        {selected && <Check />}
      </span>
      <span className={`truncate text-[11px] ${selected ? "font-bold text-brand-strong" : "text-ink-sub"}`}>{place.name}</span>
    </button>
  );
}

/**
 * 대표 사진 고르기: 코스 장소 사진 중 하나 (값은 고른 장소 id).
 * 사진 파일을 직접 올리게는 하지 않는다 (부적절한 사진·남의 사진이 올라오거나 저장소가 가득 차는 걸 막으려고).
 * 장소 사진은 고르기 창에서 찾은 것과 같은 검색 결과를 서버도 써서 같은 사진이 대표가 된다
 */
export default function CoverPicker({
  places,
  value,
  onChange,
}: {
  places: { place: Place; categoryId: string | null }[];
  value: string | null;
  onChange: (placeId: string) => void;
}) {
  return (
    <div className="scrollbar-none -mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1 pt-1 md:-mx-6 md:px-6">
      {places.map(({ place, categoryId }) => (
        <PlaceTile key={place.id} place={place} categoryId={categoryId} selected={value === place.id} onPick={() => onChange(place.id)} />
      ))}
    </div>
  );
}
