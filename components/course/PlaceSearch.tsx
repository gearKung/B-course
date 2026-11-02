"use client";

import { useState } from "react";
import { SearchIcon } from "@/components/ui/icons";
import { geocodePlaces, type GeocodedPlace } from "@/lib/course/geocode";
import { formatDistance } from "@/lib/course/geo";
import type { LatLng, Place } from "@/lib/course/types";

type Props = {
  /** 이 좌표에서 가까운 순으로 정렬하고 거리를 표시 */
  center: LatLng | null;
  actionLabel: string;
  /** 이미 코스에 담긴 장소 id */
  usedIds: Set<string>;
  onSelect: (place: Place) => void;
  /** 검색 결과가 바뀔 때 (지도 후보 마커 표시용) */
  onResults?: (places: Place[]) => void;
};

/** 네이버 지도 Geocoder로 주소를 찾아 이름을 붙여 코스에 담기 */
export default function PlaceSearch({ center, actionLabel, usedIds, onSelect, onResults }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeocodedPlace[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 이름을 입력 중인 결과 */
  const [naming, setNaming] = useState<{ id: string; name: string } | null>(null);

  function updateResults(places: GeocodedPlace[] | null) {
    setResults(places);
    setNaming(null);
    onResults?.(places ?? []);
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setError(null);
    try {
      updateResults(await geocodePlaces(query.trim(), center));
    } catch (err) {
      setError(err instanceof Error ? err.message : "주소를 검색하지 못했습니다");
    } finally {
      setLoading(false);
    }
  }

  function handleConfirm(e: React.FormEvent, place: GeocodedPlace) {
    e.preventDefault();
    const { id, category, address, lat, lng } = place;
    onSelect({ id, category, address, lat, lng, name: naming?.name.trim() || place.name });
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={handleSearch} className="flex gap-2">
        <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl bg-surface px-4 ring-brand focus-within:bg-white focus-within:ring-2">
          <SearchIcon className="h-5 w-5 shrink-0 text-ink-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="예: 여의대로 108, 성수동2가 273"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-muted"
          />
        </label>
        <button
          type="submit"
          disabled={loading}
          className="h-12 shrink-0 rounded-2xl bg-brand px-5 text-[15px] font-semibold text-white transition-colors hover:bg-brand-strong disabled:opacity-50"
        >
          {loading ? "검색 중" : "검색"}
        </button>
      </form>
      <p className="text-xs text-ink-muted">도로명·지번 주소로 찾아요. 상호명 대신 주소를 입력하고, 담을 때 장소 이름을 붙여주세요.</p>
      {error && <p className="text-sm text-danger">{error}</p>}

      {results && (
        <ul className="flex flex-col divide-y divide-line-soft">
          {results.length === 0 && <li className="py-8 text-center text-sm text-ink-muted">일치하는 주소가 없어요. 도로명이나 동 이름을 함께 입력해보세요.</li>}
          {results.map((place) => {
            const used = usedIds.has(place.id);
            const isNaming = naming?.id === place.id;
            return (
              <li key={place.id} className="flex flex-col gap-3 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-[15px] font-semibold text-ink">{place.buildingName ?? place.address}</span>
                    <span className="truncate text-[13px] text-ink-muted">
                      {place.distance !== undefined && <b className="font-semibold text-brand">{formatDistance(place.distance)} · </b>}
                      {place.buildingName ? place.address : place.category}
                    </span>
                  </div>
                  {!isNaming && (
                    <button
                      type="button"
                      disabled={used}
                      onClick={() => setNaming({ id: place.id, name: place.buildingName ?? "" })}
                      className="h-9 shrink-0 rounded-xl bg-brand-soft px-3.5 text-sm font-semibold text-brand transition-colors hover:bg-brand hover:text-white disabled:bg-surface disabled:text-ink-muted"
                    >
                      {used ? "담김" : "선택"}
                    </button>
                  )}
                </div>

                {isNaming && (
                  <form onSubmit={(e) => handleConfirm(e, place)} className="flex gap-2">
                    <input
                      autoFocus
                      value={naming.name}
                      onChange={(e) => setNaming({ id: place.id, name: e.target.value })}
                      placeholder="장소 이름 (예: 더현대 서울)"
                      maxLength={40}
                      className="h-11 min-w-0 flex-1 rounded-xl bg-surface px-3.5 text-[15px] text-ink outline-none ring-brand placeholder:text-ink-muted focus:bg-white focus:ring-2"
                    />
                    <button type="submit" className="h-11 shrink-0 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-strong">
                      {actionLabel}
                    </button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
