"use client";

import { useMemo, useState } from "react";
import NaverMap, { type MapStop } from "@/components/map/NaverMap";
import PlaceDetail from "@/components/course/PlaceDetail";
import PlaceSearch from "@/components/course/PlaceSearch";
import SlotRecommender from "@/components/course/SlotRecommender";
import Sheet from "@/components/ui/Sheet";
import { btn } from "@/components/ui/toss";
import { inferCategoryId, placeholderName, withRo, type CategoryId } from "@/lib/course/categories";
import { distanceMeters } from "@/lib/course/geo";
import { detourMeters } from "@/lib/course/reducer";
import type { Place, RadiusMeters, SearchOrigin } from "@/lib/course/types";

type Tab = "nearby" | "search";

type Props = {
  title: string;
  /** 고르기 버튼 문구 ("코스에 담기" / "Plan B로 저장") */
  actionLabel: string;
  origin: SearchOrigin;
  /** 앞뒤 장소 사이에 넣는 경우: 동선에서 덜 벗어나는 순으로 추천한다 */
  between?: { prev: Place; next: Place } | null;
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
  /** 장소는 나중에 정하고 지금 고른 종류로 칸만 넣기 (없으면 버튼을 숨긴다: Plan B 고르기 등) */
  onPickPlaceholder?: (categoryId: CategoryId | null) => void;
  onClose: () => void;
};

/** 사이 추천에서 "동선 이탈이 비슷하다"고 보는 단위(m) */
const DETOUR_BUCKET = 200;

const TABS: { id: Tab; label: string }[] = [
  { id: "nearby", label: "주변 추천" },
  { id: "search", label: "장소 검색" },
];

/** 장소 추가/교체 피커. 모바일은 바텀시트, md 이상은 중앙 모달 */
export default function PlacePickerSheet({
  title,
  actionLabel,
  origin,
  between,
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
  onPickPlaceholder,
  onClose,
}: Props) {
  const [selectedTab, setTab] = useState<Tab>(defaultTab);
  const tab = naverSearchEnabled ? selectedTab : "search";
  const [searchResults, setSearchResults] = useState<Place[]>([]);
  /** 사진/리뷰 상세를 보고 있는 장소 */
  const [detail, setDetail] = useState<Place | null>(null);

  // 추천에서 고르면 그 카테고리, 검색에서 고르면 업종으로 추정
  const pick = (place: Place) => onPick(place, tab === "nearby" ? categoryId : inferCategoryId(place.category));

  // 사이에 넣을 땐: 거리 = 앞 장소에서, 정렬 = 들렀을 때 늘어나는 거리(동선 이탈) 적은 순
  const nearbyPlaces = useMemo(
    () =>
      between
        ? nearby.places
            .map((p) => ({ ...p, distance: distanceMeters(between.prev, p), detour: detourMeters(between.prev, p, between.next) }))
            // 바로 앞 장소 옆도 "동선 위"(이탈 0)라서, 이탈이 비슷하면(200m 단위) 두 장소의 중간에 가까운 곳을 먼저
            .sort(
              (a, b) =>
                Math.round(a.detour / DETOUR_BUCKET) - Math.round(b.detour / DETOUR_BUCKET) ||
                distanceMeters(origin, a) - distanceMeters(origin, b),
            )
        : nearby.places,
    [nearby.places, between, origin],
  );

  const listed = tab === "nearby" ? nearbyPlaces : searchResults;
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

  // 어디 갈지 못 정했으면 종류만 정해 두기 ("☕ 카페"). 나중에 그 칸의 "장소 고르기"로 고른다.
  // 장소 검색 탭에선 검색 결과 아래에 둔다: 휴대폰에서 위에 있으면 검색칸이 화면 아래로 밀려 자판에 결과가 가린다
  const emptySlot = (className: string) =>
    onPickPlaceholder && (
      <div className={`${className} flex items-center justify-between gap-3 rounded-2xl border border-dashed border-line bg-surface-soft px-4 py-3`}>
        <span className="min-w-0 text-[13px] leading-5 text-ink-sub">
          <b className="font-bold text-ink">아직 어디 갈지 못 정했어요?</b>
          <br />
          장소는 나중에 고르고 칸만 넣어 둘 수 있어요
        </span>
        <button type="button" onClick={() => onPickPlaceholder(categoryId)} className={btn("weak", "sm", "shrink-0")}>
          {placeholderName(categoryId).emoji} {withRo(placeholderName(categoryId).name)} 비워 두기
        </button>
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
          {tab === "nearby" && emptySlot("mb-4")}
          {tab === "nearby" ? (
            <SlotRecommender
              categoryId={categoryId}
              radius={radius}
              originName={origin.name}
              betweenNames={between ? [between.prev.name, between.next.name] : null}
              places={nearbyPlaces}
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
          {tab === "search" && emptySlot("mt-5")}
        </div>
      </div>
    </Sheet>
  );
}
