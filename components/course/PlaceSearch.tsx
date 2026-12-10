"use client";

import { useState } from "react";
import PlaceThumb from "@/components/course/PlaceThumb";
import { SearchIcon } from "@/components/ui/icons";
import { geocodePlaces, type GeocodedPlace } from "@/lib/course/geocode";
import { formatDistance } from "@/lib/course/geo";
import type { Place, SearchOrigin } from "@/lib/course/types";

type Props = {
  /** 이 기준점 근처 결과를 우선하고 거리를 표시 */
  origin: SearchOrigin | null;
  /** 서버에 네이버 검색 API 키가 있으면 상호명 키워드 검색, 없으면 주소 검색만 */
  keywordEnabled: boolean;
  actionLabel: string;
  /** 이미 코스에 담긴 장소 id */
  usedIds: Set<string>;
  onSelect: (place: Place) => void;
  /** 키워드 검색 결과를 탭하면 사진/리뷰 상세 */
  onOpenDetail: (place: Place) => void;
  /** 검색 결과가 바뀔 때 (지도 후보 마커 표시용) */
  onResults?: (places: Place[]) => void;
  /** 이미 담긴 곳 버튼 글자 (기본 "담김") */
  usedLabel?: string;
  /** 검색창 안내 글자 (기본은 상호명·주소 예시) */
  placeholder?: string;
  /** 결과를 이만큼만 보여 준다 (좁은 칸에서 쓸 때) */
  maxResults?: number;
};

/** place: 키워드 검색 결과(이름 있음) / address: Geocoder 주소 결과(담을 때 이름 입력) */
type Result = GeocodedPlace & { kind: "place" | "address" };

async function searchKeyword(query: string, origin: SearchOrigin | null): Promise<Result[]> {
  const params = new URLSearchParams({ q: query });
  if (origin) {
    params.set("lat", String(origin.lat));
    params.set("lng", String(origin.lng));
    params.set("area", origin.area);
  }
  const res = await fetch(`/api/places/search?${params}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "장소를 검색하지 못했습니다");
  return (data.places as Place[]).map((p) => ({ ...p, buildingName: null, kind: "place" }));
}

function toPlace({ id, name, category, address, lat, lng, distance, link }: Result): Place {
  return { id, name, category, address, lat, lng, distance, link };
}

/** 상호명 키워드 검색 → 결과가 없으면 주소(Geocoder) 검색으로 대체 */
export default function PlaceSearch({ origin, keywordEnabled, actionLabel, usedIds, onSelect, onOpenDetail, onResults, usedLabel = "담김", placeholder, maxResults }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 이름을 입력 중인 주소 결과 */
  const [naming, setNaming] = useState<{ id: string; name: string } | null>(null);

  function updateResults(found: Result[] | null) {
    const places = found && maxResults ? found.slice(0, maxResults) : found;
    setResults(places);
    setNaming(null);
    onResults?.(places ?? []);
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;

    setLoading(true);
    setError(null);
    let keywordError: Error | null = null;
    try {
      if (keywordEnabled) {
        try {
          const places = await searchKeyword(q, origin);
          if (places.length > 0) return updateResults(places);
        } catch (err) {
          keywordError = err instanceof Error ? err : new Error("장소를 검색하지 못했습니다");
        }
      }
      const addresses = await geocodePlaces(q, origin);
      updateResults(addresses.map((a) => ({ ...a, kind: "address" })));
      if (keywordError && addresses.length === 0) setError(keywordError.message);
    } catch (err) {
      setError((keywordError ?? (err instanceof Error ? err : null))?.message ?? "장소를 검색하지 못했습니다");
    } finally {
      setLoading(false);
    }
  }

  function handleConfirm(e: React.FormEvent, place: Result) {
    e.preventDefault();
    onSelect({ ...toPlace(place), name: naming?.name.trim() || place.name });
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={handleSearch} className="flex gap-2">
        <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl bg-surface px-4 ring-brand focus-within:bg-white focus-within:ring-2">
          <SearchIcon className="h-5 w-5 shrink-0 text-ink-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder ?? (keywordEnabled ? "예: 더현대 서울, 성수 카페, 남산타워" : "예: 여의대로 108, 성수동2가 273")}
            className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-muted sm:text-[15px]"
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
      {!keywordEnabled && (
        <p className="text-xs text-ink-muted">도로명·지번 주소로 찾아요. 주소를 검색한 뒤 담을 때 장소 이름을 붙여주세요.</p>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}

      {results && (
        <ul className="flex flex-col divide-y divide-line-soft">
          {results.length === 0 && <li className="py-8 text-center text-sm text-ink-muted">검색 결과가 없어요. 다른 이름이나 주소로 찾아보세요.</li>}
          {results.map((place) => {
            const used = usedIds.has(place.id);
            const isNaming = naming?.id === place.id;
            const title = place.kind === "place" ? place.name : (place.buildingName ?? place.address);
            const detail =
              place.kind === "place"
                ? `${place.category.split(" > ").slice(-1)[0]} · ${place.address}`
                : place.buildingName
                  ? place.address
                  : place.category;
            return (
              <li key={place.id} className="flex flex-col gap-3 py-3">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={place.kind !== "place"}
                    onClick={() => onOpenDetail(toPlace(place))}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default"
                  >
                    {place.kind === "place" && <PlaceThumb place={place} className="h-14 w-14 rounded-xl" />}
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-[15px] font-semibold text-ink">{title}</span>
                      <span className="truncate text-[13px] text-ink-muted">
                        {place.distance !== undefined && <b className="font-semibold text-brand">{formatDistance(place.distance)} · </b>}
                        {detail}
                      </span>
                    </span>
                  </button>
                  {!isNaming && (
                    <button
                      type="button"
                      disabled={used}
                      onClick={() =>
                        place.kind === "place" ? onSelect(toPlace(place)) : setNaming({ id: place.id, name: place.buildingName ?? "" })
                      }
                      className="h-9 shrink-0 rounded-xl bg-brand-soft px-3.5 text-sm font-semibold text-brand transition-colors hover:bg-brand hover:text-white disabled:bg-surface disabled:text-ink-muted"
                    >
                      {used ? usedLabel : place.kind === "place" ? actionLabel : "선택"}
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
                      className="h-11 min-w-0 flex-1 rounded-xl bg-surface px-3.5 text-base sm:text-[15px] text-ink outline-none ring-brand placeholder:text-ink-muted focus:bg-white focus:ring-2"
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
