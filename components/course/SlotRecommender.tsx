"use client";

import { CATEGORIES, type CategoryId } from "@/lib/course/categories";
import type { Place, RadiusMeters } from "@/lib/course/types";

const RADIUS_OPTIONS: RadiusMeters[] = [1000, 2000, 3000];

type Props = {
  categoryId: CategoryId | null;
  radius: RadiusMeters;
  /** 기준점(인접 장소) 이름 — "OO 주변" 안내용 */
  originName: string | null;
  places: Place[];
  loading: boolean;
  error: string | null;
  /** 이미 코스에 담긴 장소 id (중복 표시) */
  usedIds: Set<string>;
  onCategoryChange: (id: CategoryId) => void;
  onRadiusChange: (radius: RadiusMeters) => void;
  onPick: (place: Place) => void;
};

function formatDistance(m?: number) {
  if (m === undefined) return null;
  return m < 1000 ? `${m}m` : `${(m / 1000).toFixed(1)}km`;
}

/** 걷는 속도 4km/h ≈ 67m/분 */
function walkMinutes(m?: number) {
  return m === undefined ? null : Math.max(1, Math.round(m / 67));
}

/** 슬롯 클릭 시 열리는 패널: 카테고리 → 반경 → 거리 기반 추천 카드 */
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
    <div className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50/60 p-3 dark:border-rose-900/60 dark:bg-rose-950/20">
      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onCategoryChange(c.id)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              c.id === categoryId
                ? "border-rose-500 bg-rose-500 text-white"
                : "border-zinc-300 bg-white text-zinc-600 hover:border-rose-300 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
            }`}
          >
            {c.emoji} {c.label}
          </button>
        ))}
      </div>

      {!originName && (
        <p className="text-xs text-zinc-500">먼저 메인 장소를 등록하면 주변 장소를 추천해드려요.</p>
      )}

      {originName && !categoryId && (
        <p className="text-xs text-zinc-500">
          <b className="text-zinc-700 dark:text-zinc-300">{originName}</b> 주변에서 어떤 곳을 찾을까요?
        </p>
      )}

      {originName && categoryId && (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs text-zinc-500">
              <b className="text-zinc-700 dark:text-zinc-300">{originName}</b> 반경
            </p>
            <div className="flex shrink-0 gap-1">
              {RADIUS_OPTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRadiusChange(r)}
                  className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                    r === radius ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                  }`}
                >
                  {r / 1000}km
                </button>
              ))}
            </div>
          </div>

          {loading && <p className="py-4 text-center text-xs text-zinc-500">주변 인기 장소를 찾는 중...</p>}
          {error && <p className="py-4 text-center text-xs text-red-500">{error}</p>}
          {!loading && !error && places.length === 0 && (
            <p className="py-4 text-center text-xs text-zinc-500">반경 안에 장소가 없어요. 반경을 넓혀보세요.</p>
          )}

          <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
            {places.map((place) => {
              const used = usedIds.has(place.id);
              return (
                <li key={place.id}>
                  <button
                    type="button"
                    disabled={used}
                    onClick={() => onPick(place)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white p-3 text-left transition-colors hover:border-rose-400 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{place.name}</span>
                      <span className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                        {place.category.split(" > ").slice(-1)[0]} · {place.address}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end text-xs">
                      <span className="font-semibold text-rose-500">{formatDistance(place.distance)}</span>
                      <span className="text-zinc-400">{used ? "담김" : `도보 ${walkMinutes(place.distance)}분`}</span>
                    </span>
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
