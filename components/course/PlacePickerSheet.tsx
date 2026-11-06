"use client";

import { useState } from "react";
import NaverMap, { type MapStop } from "@/components/map/NaverMap";
import PlaceDetail from "@/components/course/PlaceDetail";
import PlaceSearch from "@/components/course/PlaceSearch";
import SlotRecommender from "@/components/course/SlotRecommender";
import Sheet from "@/components/ui/Sheet";
import { inferCategoryId, type CategoryId } from "@/lib/course/categories";
import type { Place, RadiusMeters, SearchOrigin } from "@/lib/course/types";

type Tab = "nearby" | "search";

type Props = {
  title: string;
  /** 고르기 버튼 문구 ("코스에 담기" / "Plan B로 저장") */
  actionLabel: string;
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
  actionLabel,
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

  // 추천에서 고르면 그 카테고리, 검색에서 고르면 업종으로 추정
  const pick = (place: Place) => onPick(place, tab === "nearby" ? categoryId : inferCategoryId(place.category));

  const listed = tab === "nearby" ? nearby.places : searchResults;
  const candidates = detail ? [detail] : listed.filter((p) => !usedIds.has(p.id));

  const tabs = naverSearchEnabled && (
    <div role="tablist" className="grid grid-cols-2 rounded-2xl bg-surface p-1 lg:max-w-sm">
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
  );

  return (
    <Sheet
      title={title}
      size="lg"
      onClose={onClose}
      // ESC: 상세가 열려 있으면 목록으로, 아니면 닫기
      onEscape={detail ? () => setDetail(null) : undefined}
      toolbar={tabs || undefined}
      bodyClassName="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6"
    >
      {/* 넓은 화면: 왼쪽 지도 고정 + 오른쪽 목록 스크롤 */}
      <div className="lg:sticky lg:top-0 lg:self-start">
        <NaverMap
          compact
          className="mb-5 h-44 rounded-2xl md:h-60 lg:mb-0 lg:h-[calc(88dvh-170px)]"
          stops={mapStops}
          focusedKey={null}
          onFocus={() => {}}
          center={origin}
          candidates={candidates}
          onCandidateClick={naverSearchEnabled ? setDetail : pick}
        />
      </div>

      <div>
        {detail && (
          <PlaceDetail place={detail} used={usedIds.has(detail.id)} actionLabel={actionLabel} onBack={() => setDetail(null)} onPick={() => pick(detail)} />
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
              actionLabel={actionLabel === "코스에 담기" ? "담기" : "저장"}
              usedIds={usedIds}
              onSelect={pick}
              onOpenDetail={setDetail}
              onResults={setSearchResults}
            />
          )}
        </div>
      </div>
    </Sheet>
  );
}
