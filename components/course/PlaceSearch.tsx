"use client";

import { useState } from "react";
import type { LatLng, Place } from "@/lib/course/types";

type Props = {
  /** 검색 결과를 이 좌표 주변 우선으로 정렬 */
  center: LatLng;
  placeholder?: string;
  actionLabel: string;
  onSelect: (place: Place) => void;
};

/** 키워드로 장소를 찾아 메인 장소(앵커)로 등록 */
export default function PlaceSearch({ center, placeholder, actionLabel, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ q: query.trim(), lat: String(center.lat), lng: String(center.lng) });
      const res = await fetch(`/api/places/search?${params}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "장소를 검색하지 못했습니다");
      setResults(data.places);
    } catch (err) {
      setError(err instanceof Error ? err.message : "장소를 검색하지 못했습니다");
    } finally {
      setLoading(false);
    }
  }

  function handleSelect(place: Place) {
    onSelect(place);
    setResults(null);
    setQuery("");
  }

  return (
    <div className="flex flex-col gap-2">
      <form onSubmit={handleSearch} className="flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder ?? "예: 더현대 서울, 성수동, 남산타워"}
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-rose-400 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
        />
        <button
          type="submit"
          disabled={loading}
          className="shrink-0 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          {loading ? "검색 중" : "검색"}
        </button>
      </form>
      {error && <p className="text-xs text-red-500">{error}</p>}

      {results && (
        <ul className="flex max-h-72 flex-col divide-y divide-zinc-100 overflow-y-auto rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {results.length === 0 && <li className="p-3 text-center text-xs text-zinc-500">검색 결과가 없어요</li>}
          {results.map((place) => (
            <li key={place.id} className="flex items-center justify-between gap-3 p-3">
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{place.name}</span>
                <span className="truncate text-xs text-zinc-500 dark:text-zinc-400">{place.address}</span>
              </div>
              <button
                type="button"
                onClick={() => handleSelect(place)}
                className="shrink-0 rounded-full bg-rose-500 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-600"
              >
                {actionLabel}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
