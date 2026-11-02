"use client";

import { CATEGORIES, type CategoryId } from "@/lib/course/categories";
import { formatDistance, walkMinutes } from "@/lib/course/geo";
import type { Place, RadiusMeters } from "@/lib/course/types";

const RADIUS_OPTIONS: RadiusMeters[] = [1000, 2000, 3000];

type Props = {
  categoryId: CategoryId | null;
  radius: RadiusMeters;
  /** 기준점 이름 — "OO 주변" 안내용 */
  originName: string;
  places: Place[];
  loading: boolean;
  error: string | null;
  /** 이미 코스에 담긴 장소 id (중복 표시) */
  usedIds: Set<string>;
  onCategoryChange: (id: CategoryId) => void;
  onRadiusChange: (radius: RadiusMeters) => void;
  onPick: (place: Place) => void;
};

/** 카테고리 → 반경 → 거리 기반 추천 목록 */
export default function SlotRecommender({
  categoryId,
  radius,
  originName,
  places,
  loading,
  error,
  usedIds,
  onCategoryChange,
  onRadiusChange,
  onPick,
}: Props) {
  return (
    <div className="flex flex-col gap-4">
      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onCategoryChange(c.id)}
            className={`h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold transition-colors ${
              c.id === categoryId ? "bg-ink text-white" : "bg-surface text-ink-sub hover:bg-line-soft"
            }`}
          >
            {c.emoji} {c.label}
          </button>
        ))}
      </div>

      {!categoryId && (
        <p className="rounded-2xl bg-surface-soft px-4 py-6 text-center text-sm text-ink-sub">
          <b className="text-ink">{originName}</b> 주변에서 어떤 곳을 찾을까요?
        </p>
      )}

      {categoryId && (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm text-ink-sub">
              <b className="text-ink">{originName}</b> 반경
            </p>
            <div className="flex shrink-0 rounded-xl bg-surface p-1">
              {RADIUS_OPTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRadiusChange(r)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                    r === radius ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink-sub"
                  }`}
                >
                  {r / 1000}km
                </button>
              ))}
            </div>
          </div>

          {loading && <p className="py-8 text-center text-sm text-ink-muted">주변 인기 장소를 찾는 중...</p>}
          {error && <p className="py-8 text-center text-sm text-danger">{error}</p>}
          {!loading && !error && places.length === 0 && (
            <p className="py-8 text-center text-sm text-ink-muted">반경 안에 장소가 없어요. 반경을 넓히거나 직접 검색해보세요.</p>
          )}

          <ul className="flex flex-col gap-2">
            {places.map((place) => {
              const used = usedIds.has(place.id);
              return (
                <li key={place.id}>
                  <button
                    type="button"
                    disabled={used}
                    onClick={() => onPick(place)}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl bg-surface-soft p-4 text-left transition-colors hover:bg-brand-soft disabled:opacity-40"
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-[15px] font-semibold text-ink">{place.name}</span>
                      <span className="truncate text-[13px] text-ink-muted">
                        {place.category.split(" > ").slice(-1)[0]} · {place.address}
                      </span>
                    </span>
                    {place.distance !== undefined && (
                      <span className="flex shrink-0 flex-col items-end text-xs">
                        <span className="font-bold text-brand">{formatDistance(place.distance)}</span>
                        <span className="text-ink-muted">{used ? "담김" : `도보 ${walkMinutes(place.distance)}분`}</span>
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
