"use client";

import PlaceThumb from "@/components/course/PlaceThumb";
import { CATEGORIES, type CategoryId } from "@/lib/course/categories";
import { formatDistance, formatTravel } from "@/lib/course/geo";
import type { Place, RadiusMeters } from "@/lib/course/types";

const RADIUS_OPTIONS: RadiusMeters[] = [1000, 3000, 5000, 10000];

type Props = {
  categoryId: CategoryId | null;
  radius: RadiusMeters;
  /** 기준점 이름 — "OO 주변" 안내용 */
  originName: string;
  /** 앞뒤 장소 사이에 넣는 경우 [앞, 뒤] 이름. 이때는 "동선에서 덜 벗어나는 순"으로 안내한다 */
  betweenNames?: [string, string] | null;
  places: Place[];
  loading: boolean;
  error: string | null;
  /** 이미 코스에 담긴 장소 id (중복 표시) */
  usedIds: Set<string>;
  onCategoryChange: (id: CategoryId) => void;
  onRadiusChange: (radius: RadiusMeters) => void;
  onPick: (place: Place) => void;
  onOpenDetail: (place: Place) => void;
};

/** 카테고리 → 반경 → 거리 기반 추천 목록 (사진 썸네일, 탭하면 상세) */
export default function SlotRecommender({
  categoryId,
  radius,
  originName,
  betweenNames,
  places,
  loading,
  error,
  usedIds,
  onCategoryChange,
  onRadiusChange,
  onPick,
  onOpenDetail,
}: Props) {
  return (
    <div className="flex flex-col gap-4">
      <div className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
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
            <p className="min-w-0 truncate text-sm text-ink-sub">
              {betweenNames ? (
                <>
                  <b className="text-ink">두 장소 사이</b> · 동선에서 덜 벗어나는 순
                </>
              ) : (
                <>
                  <b className="text-ink">{originName}</b> 주변 추천
                </>
              )}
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

          {loading && (
            <ul className="flex flex-col gap-2">
              {Array.from({ length: 3 }, (_, i) => (
                <li key={i} className="h-[88px] animate-pulse rounded-2xl bg-surface-soft" />
              ))}
            </ul>
          )}
          {error && <p className="py-8 text-center text-sm text-danger">{error}</p>}
          {!loading && !error && places.length === 0 && (
            <p className="py-8 text-center text-sm text-ink-muted">반경 안에 장소가 없어요. 반경을 넓히거나 다른 카테고리를 골라보세요.</p>
          )}

          <ul className="flex flex-col gap-2">
            {places.map((place) => {
              const used = usedIds.has(place.id);
              return (
                <li key={place.id} className={`flex items-center gap-3 rounded-2xl bg-surface-soft p-3 transition-colors hover:bg-brand-soft/60 ${used ? "opacity-50" : ""}`}>
                  <button type="button" onClick={() => onOpenDetail(place)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <PlaceThumb place={place} />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-[15px] font-semibold text-ink">{place.name}</span>
                      <span className="truncate text-[13px] text-ink-muted">{place.category.split(" > ").slice(-1)[0]}</span>
                      {place.detour !== undefined && betweenNames ? (
                        // 사이 추천: 직행보다 얼마나 돌아가는지 + 앞 장소에서 거리
                        <span className="text-xs text-ink-muted">
                          <b className="font-semibold text-brand">{place.detour < 100 ? "동선 위" : `동선 +${formatDistance(place.detour)}`}</b>
                          {place.distance !== undefined && ` · 앞 장소에서 ${formatDistance(place.distance)}`}
                        </span>
                      ) : (
                        place.distance !== undefined && (
                          <span className="text-xs text-ink-muted">
                            <b className="font-semibold text-brand">{formatDistance(place.distance)}</b> · {formatTravel(place.distance, true)}
                          </span>
                        )
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={used}
                    onClick={() => onPick(place)}
                    className="h-9 shrink-0 rounded-xl bg-white px-3.5 text-sm font-semibold text-brand shadow-sm transition-colors hover:bg-brand hover:text-white disabled:bg-transparent disabled:text-ink-muted disabled:shadow-none"
                  >
                    {used ? "담김" : "담기"}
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
