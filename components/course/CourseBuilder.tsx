"use client";

import { useCallback, useMemo, useReducer } from "react";
import NaverMap, { type MapStop } from "@/components/map/NaverMap";
import CourseActions from "@/components/course/CourseActions";
import CourseBlocks from "@/components/course/CourseBlocks";
import PlacePickerSheet from "@/components/course/PlacePickerSheet";
import PopularPlaces from "@/components/course/PopularPlaces";
import PresetPicker from "@/components/course/PresetPicker";
import RegionPicker from "@/components/course/RegionPicker";
import { distanceMeters, formatDistance } from "@/lib/course/geo";
import { instantiatePreset, type CoursePreset } from "@/lib/course/presets";
import { courseReducer, filledStops, initialCourseState, resolvePickerOrigin } from "@/lib/course/reducer";
import { resolveRegionCenter } from "@/lib/course/regions";
import type { CourseState, PickerTarget, SearchOrigin } from "@/lib/course/types";
import { useNearbyPlaces } from "@/lib/course/use-nearby-places";

type Props = {
  /** 공유 링크(?c=)로 진입한 경우 복원된 코스 */
  sharedCourse: Pick<CourseState, "title" | "stops" | "anchorKey"> | null;
  /** 서버에 네이버 검색 API 키가 있을 때만 키워드 검색/주변 추천을 켠다 */
  naverSearchEnabled: boolean;
  /** 공유 링크에 쓸 대표 주소 (배포: https://www.bcourse.co.kr) */
  siteUrl: string;
};

function Card({ title, aside, children, id }: { title: string; aside?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-5 rounded-card bg-white p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function pickerTitle(target: PickerTarget, stops: CourseState["stops"]) {
  const stopCount = stops.length;
  if (target.type === "alternate") {
    const name = stops.find((s) => s.key === target.key)?.place?.name;
    return name ? `${name} 대신 갈 Plan B` : "Plan B 후보 고르기";
  }
  if (target.type === "replace") return "장소 고르기";
  if (stopCount === 0) return "첫 장소 담기";
  if (target.index === 0) return "맨 앞에 장소 추가";
  if (target.index >= stopCount) return "마지막에 장소 추가";
  return `${target.index}번과 ${target.index + 1}번 사이에 추가`;
}

export default function CourseBuilder({ sharedCourse, naverSearchEnabled, siteUrl }: Props) {
  const [state, dispatch] = useReducer(courseReducer, sharedCourse, (shared) =>
    shared ? courseReducer(initialCourseState, { type: "load", course: shared }) : initialCourseState,
  );
  const { stops, anchorKey, picker, radius, region } = state;

  const regionCenter = resolveRegionCenter(region.provinceId, region.hotspotId);

  // 피커 기준점: 인접한 코스 장소, 없으면 선택한 지역 중심
  const originPlace = picker ? resolvePickerOrigin(stops, picker.target) : null;
  const origin: SearchOrigin | null = picker
    ? originPlace
      ? { lat: originPlace.lat, lng: originPlace.lng, name: originPlace.name, area: originPlace.address }
      : { lat: regionCenter.lat, lng: regionCenter.lng, name: regionCenter.name, area: regionCenter.name }
    : null;

  const nearby = useNearbyPlaces(naverSearchEnabled ? origin : null, picker?.categoryId ?? null, radius);
  // 코스 장소 + Plan B 후보 (후보로 저장한 곳이 추천 목록에 또 뜨지 않도록)
  const usedIds = useMemo(
    () => new Set(stops.flatMap((s) => [...(s.place ? [s.place.id] : []), ...(s.alternates ?? []).map((p) => p.id)])),
    [stops],
  );

  const mapStops: MapStop[] = useMemo(
    () => stops.flatMap((s, i) => (s.place ? [{ key: s.key, order: i + 1, place: s.place, isAnchor: s.key === anchorKey }] : [])),
    [stops, anchorKey],
  );

  const totalDistance = useMemo(() => {
    const places = filledStops(stops).map((s) => s.place);
    return places.slice(1).reduce((sum, p, i) => sum + distanceMeters(places[i], p), 0);
  }, [stops]);

  const closePicker = useCallback(() => dispatch({ type: "closePicker" }), []);

  function loadPreset(preset: CoursePreset) {
    if (stops.length > 0 && !window.confirm("지금 만들던 코스를 템플릿으로 바꿀까요?")) return;
    dispatch({ type: "setRegion", region: { provinceId: preset.provinceId, hotspotId: null } });
    dispatch({ type: "load", course: instantiatePreset(preset) });
  }

  const hasCourse = stops.length > 0;

  return (
    <div className="flex w-full flex-col gap-5">
      <Card title="어디서 만나요?">
        <RegionPicker value={region} onChange={(r) => dispatch({ type: "setRegion", region: r })} />
      </Card>

      <Card
        title="데이트 코스"
        aside={
          hasCourse && (
            <div className="flex items-center gap-3">
              <span className="rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink-sub">
                {stops.length}곳{totalDistance > 0 && ` · 총 ${formatDistance(totalDistance)}`}
              </span>
              <button
                type="button"
                onClick={() => window.confirm("코스를 처음부터 다시 만들까요?") && dispatch({ type: "reset" })}
                className="text-xs font-medium text-ink-muted hover:text-ink-sub"
              >
                초기화
              </button>
            </div>
          )
        }
      >
        <CourseBlocks state={state} dispatch={dispatch} />
      </Card>

      {/* 지역 → 코스 → 인기 장소 순: 인기 장소에서 담으면 바로 위 코스에 쌓인다 */}
      {naverSearchEnabled && (
        <PopularPlaces
          region={{ ...regionCenter, provinceId: region.provinceId, isHotspot: region.hotspotId !== null }}
          usedIds={usedIds}
          onAdd={(place, categoryId) => dispatch({ type: "appendPlace", place, categoryId })}
        />
      )}

      {!hasCourse && (
        <Card id="templates" title="추천 코스로 바로 시작">
          <PresetPicker onSelect={loadPreset} />
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="overflow-hidden rounded-card bg-white shadow-card">
          <NaverMap
            stops={mapStops}
            focusedKey={state.focusedKey}
            onFocus={(key) => dispatch({ type: "focusStop", key })}
            center={regionCenter}
          />
        </section>
        <Card id="share" title="코스 공유">
          <CourseActions state={state} siteUrl={siteUrl} onTitleChange={(title) => dispatch({ type: "setTitle", title })} />
        </Card>
      </div>

      {picker && origin && (
        <PlacePickerSheet
          key={JSON.stringify(picker.target)}
          title={pickerTitle(picker.target, stops)}
          actionLabel={picker.target.type === "alternate" ? "Plan B로 저장" : "코스에 담기"}
          origin={origin}
          categoryId={picker.categoryId}
          radius={radius}
          nearby={nearby}
          usedIds={usedIds}
          mapStops={mapStops}
          naverSearchEnabled={naverSearchEnabled}
          defaultTab="nearby"
          onCategoryChange={(categoryId) => dispatch({ type: "setPickerCategory", categoryId })}
          onRadiusChange={(r) => dispatch({ type: "setRadius", radius: r })}
          onPick={(place, categoryId) => dispatch({ type: "pickPlace", place, categoryId })}
          onClose={closePicker}
        />
      )}
    </div>
  );
}
