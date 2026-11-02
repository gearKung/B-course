"use client";

import { useState } from "react";
import { SearchIcon } from "@/components/ui/icons";
import { formatDistance } from "@/lib/course/geo";
import type { LatLng, Place } from "@/lib/course/types";

type Props = {
  /** 결과에 이 좌표로부터의 거리를 표시 */
  center: LatLng | null;
  placeholder?: string;
  actionLabel: string;
  /** 이미 코스에 담긴 장소 id */
  usedIds: Set<string>;
  onSelect: (place: Place) => void;
  /** 검색 결과가 바뀔 때 (지도 후보 마커 표시용) */
  onResults?: (places: Place[]) => void;
};

/** 키워드로 장소를 찾아 코스에 담기 (네이버 지역 검색) */
export default function PlaceSearch({ center, placeholder, actionLabel, usedIds, onSelect, onResults }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateResults(places: Place[] | null) {
    setResults(places);
    onResults?.(places ?? []);
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ q: query.trim() });
      if (center) {
        params.set("lat", String(center.lat));
        params.set("lng", String(center.lng));
      }
      const res = await fetch(`/api/places/search?${params}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "장소를 검색하지 못했습니다");
      updateResults(data.places);
    } catch (err) {
      setError(err instanceof Error ? err.message : "장소를 검색하지 못했습니다");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={handleSearch} className="flex gap-2">
        <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl bg-surface px-4 ring-brand focus-within:bg-white focus-within:ring-2">
          <SearchIcon className="h-5 w-5 shrink-0 text-ink-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder ?? "예: 더현대 서울, 성수동 카페, 남산타워"}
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
      {error && <p className="text-sm text-danger">{error}</p>}

      {results && (
        <ul className="flex flex-col divide-y divide-line-soft">
          {results.length === 0 && <li className="py-8 text-center text-sm text-ink-muted">검색 결과가 없어요</li>}
          {results.map((place) => {
            const used = usedIds.has(place.id);
            return (
              <li key={place.id} className="flex items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-[15px] font-semibold text-ink">{place.name}</span>
                  <span className="truncate text-[13px] text-ink-muted">
                    {place.distance !== undefined && <b className="font-semibold text-brand">{formatDistance(place.distance)} · </b>}
                    {place.address}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={used}
                  onClick={() => onSelect(place)}
                  className="h-9 shrink-0 rounded-xl bg-brand-soft px-3.5 text-sm font-semibold text-brand transition-colors hover:bg-brand hover:text-white disabled:bg-surface disabled:text-ink-muted"
                >
                  {used ? "담김" : actionLabel}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
