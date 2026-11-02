"use client";

import { useEffect, useState } from "react";
import NaverMap, { type MapStop } from "@/components/map/NaverMap";
import PlaceDetail from "@/components/course/PlaceDetail";
import PlaceSearch from "@/components/course/PlaceSearch";
import SlotRecommender from "@/components/course/SlotRecommender";
import { CloseIcon } from "@/components/ui/icons";
import { inferCategoryId, type CategoryId } from "@/lib/course/categories";
import type { Place, RadiusMeters, SearchOrigin } from "@/lib/course/types";

type Tab = "nearby" | "search";

type Props = {
  title: string;
  origin: SearchOrigin;
  categoryId: CategoryId | null;
  radius: RadiusMeters;
  nearby: { places: Place[]; loading: boolean; error: string | null };
  usedIds: Set<string>;
  mapStops: MapStop[];
  /** 네이버 검색 API 사용 가능 여부. 꺼져 있으면 주변 추천 없이 주소 검색만 보여준다 */
  naverSearchEnabled: boolean;
  /** 코스가 비어있어 기준 장소가 없으면 검색 탭으로 시작 */
  defaultTab: Tab;
  onCategoryChange: (id: CategoryId) => void;
  onRadiusChange: (radius: RadiusMeters) => void;
  onPick: (place: Place, categoryId: CategoryId | null) => void;
  onClose: () => void;
};

const TABS: { id: Tab; label: string }[] = [
  { id: "nearby", label: "주변 추천" },
  { id: "search", label: "장소 검색" },
];

/** 장소 추가/교체 피커. 모바일은 바텀시트, md 이상은 중앙 모달 */
export default function PlacePickerSheet({
  title,
  origin,
  categoryId,
  radius,
  nearby,
  usedIds,
  mapStops,
  naverSearchEnabled,
  defaultTab,
  onCategoryChange,
  onRadiusChange,
  onPick,
  onClose,
}: Props) {
  const [selectedTab, setTab] = useState<Tab>(defaultTab);
  const tab = naverSearchEnabled ? selectedTab : "search";
  const [searchResults, setSearchResults] = useState<Place[]>([]);
  /** 사진/리뷰 상세를 보고 있는 장소 */
  const [detail, setDetail] = useState<Place | null>(null);

  // 배경 스크롤 잠금
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // ESC: 상세가 열려 있으면 목록으로, 아니면 닫기
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (detail) setDetail(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail, onClose]);

  // 추천에서 고르면 그 카테고리, 검색에서 고르면 업종으로 추정
  const pick = (place: Place) => onPick(place, tab === "nearby" ? categoryId : inferCategoryId(place.category));

  const listed = tab === "nearby" ? nearby.places : searchResults;
  const candidates = detail ? [detail] : listed.filter((p) => !usedIds.has(p.id));

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[100] flex items-end justify-center md:items-center md:p-6">
      <button type="button" aria-label="닫기" onClick={onClose} className="absolute inset-0 animate-fade-in bg-black/40" />

      <div className="relative flex max-h-[92dvh] w-full animate-sheet-up flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl md:max-h-[86dvh] md:max-w-xl md:rounded-[24px]">
        <div aria-hidden="true" className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-line-soft md:hidden" />

        <header className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4 md:pt-6">
          <h2 className="text-xl font-bold text-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="flex h-9 w-9 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink">
            <CloseIcon className="h-5 w-5" />
          </button>
        </header>

        <div className={`shrink-0 px-5 pt-4 ${naverSearchEnabled ? "" : "hidden"}`}>
          <div role="tablist" className="grid grid-cols-2 rounded-2xl bg-surface p-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => {
                  setTab(t.id);
                  setDetail(null);
                }}
                className={`h-10 rounded-xl text-sm font-semibold transition-all ${
                  tab === t.id ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink-sub"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-8 pt-4">
          <NaverMap
            compact
            className="mb-5 h-44 rounded-2xl md:h-52"
            stops={mapStops}
            focusedKey={null}
            onFocus={() => {}}
            center={origin}
            candidates={candidates}
            onCandidateClick={naverSearchEnabled ? setDetail : pick}
          />

          {detail && (
            <PlaceDetail place={detail} used={usedIds.has(detail.id)} actionLabel="코스에 담기" onBack={() => setDetail(null)} onPick={() => pick(detail)} />
          )}

          {/* 상세를 보는 동안에도 검색어/결과가 유지되도록 목록은 숨기기만 한다 */}
          <div className={detail ? "hidden" : ""}>
            {tab === "nearby" ? (
              <SlotRecommender
                categoryId={categoryId}
                radius={radius}
                originName={origin.name}
                places={nearby.places}
                loading={nearby.loading}
                error={nearby.error}
                usedIds={usedIds}
                onCategoryChange={onCategoryChange}
                onRadiusChange={onRadiusChange}
                onPick={pick}
                onOpenDetail={setDetail}
              />
            ) : (
              <PlaceSearch
                origin={origin}
                keywordEnabled={naverSearchEnabled}
                actionLabel="담기"
                usedIds={usedIds}
                onSelect={pick}
                onOpenDetail={setDetail}
                onResults={setSearchResults}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
