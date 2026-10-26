"use client";

import { useMemo, useReducer } from "react";
import NaverMap, { type MapStop } from "@/components/map/NaverMap";
import CourseActions from "@/components/course/CourseActions";
import CourseTimeline from "@/components/course/CourseTimeline";
import PlaceSearch from "@/components/course/PlaceSearch";
import PresetPicker from "@/components/course/PresetPicker";
import RegionPicker from "@/components/course/RegionPicker";
import SlotRecommender from "@/components/course/SlotRecommender";
import { instantiatePreset, type CoursePreset } from "@/lib/course/presets";
import { courseReducer, initialCourseState, resolveSlotOrigin } from "@/lib/course/reducer";
import { resolveRegionCenter } from "@/lib/course/regions";
import type { CourseState } from "@/lib/course/types";
import { useNearbyPlaces } from "@/lib/course/use-nearby-places";

type Props = {
  /** 공유 링크(?c=)로 진입한 경우 복원된 코스 */
  sharedCourse: Pick<CourseState, "title" | "stops" | "anchorKey"> | null;
};

function Section({ step, title, children }: { step: number; title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-100 text-[11px] font-bold text-rose-600 dark:bg-rose-950 dark:text-rose-400">
          {step}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function CourseBuilder({ sharedCourse }: Props) {
  const [state, dispatch] = useReducer(courseReducer, sharedCourse, (shared) =>
    shared ? courseReducer(initialCourseState, { type: "load", course: shared }) : initialCourseState,
  );
  const { stops, anchorKey, activeSlotKey, radius, region } = state;

  const regionCenter = resolveRegionCenter(region.provinceId, region.hotspotId);
  const activeSlot = stops.find((s) => s.key === activeSlotKey) ?? null;
  const slotOrigin = activeSlot ? resolveSlotOrigin(stops, activeSlot.key) : null;

  const nearby = useNearbyPlaces(slotOrigin, activeSlot?.categoryId ?? null, radius);
  const usedIds = useMemo(() => new Set(stops.flatMap((s) => (s.place ? [s.place.id] : []))), [stops]);

  const mapStops: MapStop[] = useMemo(
    () => stops.flatMap((s, i) => (s.place ? [{ key: s.key, order: i + 1, place: s.place, isAnchor: s.key === anchorKey }] : [])),
    [stops, anchorKey],
  );

  function loadPreset(preset: CoursePreset) {
    if (stops.length > 0 && !window.confirm("지금 만들던 코스를 템플릿으로 바꿀까요?")) return;
    dispatch({ type: "setRegion", region: { provinceId: preset.provinceId, hotspotId: null } });
    dispatch({ type: "load", course: instantiatePreset(preset) });
  }

  const hasCourse = stops.length > 0;

  return (
    <div className="grid w-full gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col gap-8">
        <Section step={1} title="어디서 만나요?">
          <RegionPicker value={region} onChange={(r) => dispatch({ type: "setRegion", region: r })} />
        </Section>

        <Section step={2} title={anchorKey ? "메인 장소 변경" : "가고 싶은 메인 장소를 먼저 정해요"}>
          <PlaceSearch
            center={regionCenter}
            actionLabel={anchorKey ? "변경" : "메인으로"}
            onSelect={(place) => dispatch({ type: "setAnchor", place })}
          />
          {!hasCourse && (
            <div className="flex flex-col gap-2 pt-2">
              <p className="text-xs font-medium text-zinc-500">또는 연말 템플릿으로 바로 시작</p>
              <PresetPicker onSelect={loadPreset} />
            </div>
          )}
        </Section>

        {hasCourse && (
          <Section step={3} title="앞뒤 코스를 채워요">
            <CourseTimeline
              state={state}
              dispatch={dispatch}
              renderRecommender={(stop) => (
                <SlotRecommender
                  categoryId={stop.categoryId}
                  radius={radius}
                  originName={slotOrigin?.name ?? null}
                  places={nearby.places}
                  loading={nearby.loading}
                  error={nearby.error}
                  usedIds={usedIds}
                  onCategoryChange={(categoryId) => dispatch({ type: "setSlotCategory", key: stop.key, categoryId })}
                  onRadiusChange={(r) => dispatch({ type: "setRadius", radius: r })}
                  onPick={(place) => dispatch({ type: "fillSlot", key: stop.key, place })}
                />
              )}
            />
            <button
              type="button"
              onClick={() => window.confirm("코스를 처음부터 다시 만들까요?") && dispatch({ type: "reset" })}
              className="self-center text-xs text-zinc-400 underline-offset-2 hover:text-zinc-600 hover:underline"
            >
              처음부터 다시 만들기
            </button>
          </Section>
        )}
      </div>

      <div className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
        <NaverMap
          stops={mapStops}
          focusedKey={state.focusedKey}
          onFocus={(key) => dispatch({ type: "focusStop", key })}
          candidates={nearby.places.filter((p) => !usedIds.has(p.id))}
          onCandidateClick={(place) => activeSlot && dispatch({ type: "fillSlot", key: activeSlot.key, place })}
        />
        {hasCourse && <CourseActions state={state} onTitleChange={(title) => dispatch({ type: "setTitle", title })} />}
      </div>
    </div>
  );
}
