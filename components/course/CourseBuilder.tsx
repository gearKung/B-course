"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import NaverMap, { type MapStop } from "@/components/map/NaverMap";
import CourseActions from "@/components/course/CourseActions";
import CourseBlocks from "@/components/course/CourseBlocks";
import PlacePickerSheet from "@/components/course/PlacePickerSheet";
import PopularPlaces from "@/components/course/PopularPlaces";
import RegionPicker from "@/components/course/RegionPicker";
import SavedCourses from "@/components/course/SavedCourses";
import ScheduleCard from "@/components/course/ScheduleCard";
import SharedSummary from "@/components/course/SharedSummary";
import Sheet from "@/components/ui/Sheet";
import { distanceMeters, formatDistance } from "@/lib/course/geo";
import { courseReducer, filledStops, initialCourseState, resolveBetween, resolvePickerOrigin } from "@/lib/course/reducer";
import { resolveRegionCenter } from "@/lib/course/regions";
import { encodeCourse } from "@/lib/course/share";
import { listSaved, loadDraft, loadSaved, removeSaved, saveDraft, upsertSaved, type SavedCourseEntry } from "@/lib/course/storage";
import type { CourseAction, CourseSnapshot, CourseState, PickerTarget, RegionSelection, SearchOrigin } from "@/lib/course/types";
import { useIsDesktop } from "@/lib/course/use-media";
import { useNearbyPlaces } from "@/lib/course/use-nearby-places";

type Props = {
  /** 공유 링크(?c=)로 진입한 경우 복원된 코스 */
  sharedCourse: CourseSnapshot | null;
  /** ?region=seoul.seongsu 로 들어오면 그 지역을 골라 둔 채 시작 (지역 가이드 페이지에서 진입) */
  initialRegion?: RegionSelection | null;
  /** 서버에 네이버 검색 API 키가 있을 때만 키워드 검색/주변 추천을 켠다 */
  naverSearchEnabled: boolean;
  /** 공유 링크에 쓸 대표 주소 (배포: https://www.bcourse.co.kr) */
  siteUrl: string;
};

/** 코스 내용을 바꾸지 않는 액션 (피커 열기·지도 포커스 등). 이것만 일어났을 땐 자동 저장하지 않는다 */
const VIEW_ONLY_ACTIONS = new Set<CourseAction["type"]>(["openPicker", "closePicker", "setPickerCategory", "setRadius", "focusStop"]);

function Card({ title, aside, children, id }: { title: string; aside?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-5 rounded-card bg-white p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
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

export default function CourseBuilder({ sharedCourse, initialRegion, naverSearchEnabled, siteUrl }: Props) {
  const [state, dispatch] = useReducer(courseReducer, sharedCourse, (shared) => {
    const base = initialRegion ? { ...initialCourseState, region: initialRegion } : initialCourseState;
    return shared ? courseReducer(base, { type: "load", course: shared }) : base;
  });
  const { stops, anchorKey, picker, radius, region, title, startTime, travelPref } = state;
  /** 저장·공유 단위로 묶은 코스 내용 */
  const snapshot = useMemo(() => ({ title, stops, anchorKey, startTime, travelPref }), [title, stops, anchorKey, startTime, travelPref]);

  /* ---------- 저장: 만들던 코스 자동 저장 + 내 코스 ---------- */

  // 사용자가 코스를 실제로 바꾼 뒤에만 자동 저장한다.
  // (공유 링크를 열어보기만 했는데 내가 만들던 코스가 덮어써지지 않도록)
  const dirty = useRef(false);
  /** 지금 코스가 "내 코스"의 어느 항목인지, 그리고 마지막으로 저장/불러온 시점의 내용 */
  const [savedId, setSavedId] = useState<string | null>(null);
  const [savedData, setSavedData] = useState<string | null>(null);
  const [savedList, setSavedList] = useState<SavedCourseEntry[]>([]);
  const [savedSheetOpen, setSavedSheetOpen] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState(false);
  /** 공유 링크로 들어온 사람: 고치기 전까지 맨 위에 읽기용 요약을 보여준다 */
  const [viewingShared, setViewingShared] = useState(Boolean(sharedCourse));
  /** 모바일은 지도를 접어 두고 필요할 때 펼친다 (화면 길이·지도 로딩 절약). 데스크톱은 항상 */
  const [mapOpen, setMapOpen] = useState(false);
  const isDesktop = useIsDesktop();
  const courseRef = useRef<HTMLDivElement>(null);

  const act = useCallback((action: CourseAction) => {
    if (!VIEW_ONLY_ACTIONS.has(action.type)) {
      dirty.current = true;
      setRestoredDraft(false);
      setViewingShared(false);
    }
    dispatch(action);
  }, []);

  // 브라우저 저장소는 서버 렌더링 때 읽을 수 없으므로 화면이 뜬 뒤 한 번 불러온다.
  // (첫 렌더에서 바로 읽으면 서버/브라우저 화면이 달라져 hydration 오류가 나므로 effect에서 setState가 필요)
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const list = listSaved();
    setSavedList(list);
    if (sharedCourse) return;
    const draft = loadDraft();
    if (!draft) return;
    // 지역 가이드에서 특정 지역을 골라 들어왔으면 만들던 코스는 이어 가되 지역은 그쪽으로
    dispatch({ type: "setRegion", region: initialRegion ?? draft.region });
    dispatch({ type: "load", course: draft.course });
    setSavedId(draft.savedId);
    setSavedData(list.find((e) => e.id === draft.savedId)?.data ?? null);
    setRestoredDraft(true);
    // 첫 렌더 직후 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (dirty.current) saveDraft(snapshot, region, savedId);
  }, [snapshot, region, savedId]);

  const currentData = useMemo(() => encodeCourse(snapshot), [snapshot]);
  const upToDate = savedId !== null && currentData === savedData;

  function saveCourse() {
    const id = upsertSaved(snapshot, region, savedId);
    if (!id) {
      window.alert("이 브라우저에 저장할 수 없어요. 시크릿 모드이거나 저장 공간이 가득 찼을 수 있어요. 링크 복사로 보관해주세요.");
      return;
    }
    dirty.current = true;
    setSavedId(id);
    setSavedData(currentData);
    setSavedList(listSaved());
  }

  function openSavedCourse(id: string) {
    if (id === savedId) return;
    if (stops.length > 0 && !upToDate && !window.confirm("지금 만들던 코스는 저장되지 않았어요. 불러온 코스로 바꿀까요?")) return;
    const restored = loadSaved(id);
    if (!restored) {
      window.alert("코스를 불러오지 못했어요. 저장 데이터가 손상됐을 수 있어요.");
      return;
    }
    dirty.current = true;
    dispatch({ type: "setRegion", region: restored.region });
    dispatch({ type: "load", course: restored.course });
    setSavedId(id);
    setSavedData(encodeCourse(restored.course));
    setRestoredDraft(false);
    setSavedSheetOpen(false);
  }

  function deleteSavedCourse(id: string) {
    removeSaved(id);
    if (id === savedId) {
      setSavedId(null);
      setSavedData(null);
    }
    setSavedList(listSaved());
  }

  function resetCourse() {
    act({ type: "reset" });
    setSavedId(null);
    setSavedData(null);
  }

  /* ---------- 코스 편집 ---------- */

  const regionCenter = resolveRegionCenter(region.provinceId, region.hotspotId);

  // 피커 기준점: 앞뒤 장소 사이에 넣을 땐 두 장소의 중간 지점(두 동네 모두 검색),
  // 아니면 인접한 코스 장소, 없으면 선택한 지역 중심
  const between = picker ? resolveBetween(stops, picker.target) : null;
  const originPlace = picker ? resolvePickerOrigin(stops, picker.target) : null;
  const origin: SearchOrigin | null = !picker
    ? null
    : between
      ? {
          lat: (between.prev.lat + between.next.lat) / 2,
          lng: (between.prev.lng + between.next.lng) / 2,
          name: `${between.prev.name} ↔ ${between.next.name}`,
          // "|"로 두 주소를 넘기면 서버가 양쪽 동네 이름으로 모두 검색한다 (lib/naver-local.ts areaQueries)
          area: `${between.prev.address}|${between.next.address}`,
        }
      : originPlace
        ? { lat: originPlace.lat, lng: originPlace.lng, name: originPlace.name, area: originPlace.address }
        : { lat: regionCenter.lat, lng: regionCenter.lng, name: regionCenter.name, area: regionCenter.name };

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

  const hasCourse = stops.length > 0;
  const textButton = "text-xs font-semibold transition-colors";

  return (
    <div className="flex w-full flex-col gap-5">
      {viewingShared && (
        <SharedSummary
          state={state}
          saved={upToDate}
          onSave={saveCourse}
          onEdit={() => courseRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
        />
      )}

      <Card title="어디서 만나요?">
        <RegionPicker value={region} onChange={(r) => act({ type: "setRegion", region: r })} />
      </Card>

      <div ref={courseRef} className="scroll-mt-24">
      <Card
        // 공유 카드가 아직 없으면 상단 "코스 공유" 버튼(#share)이 코스 카드로 오게
        id={mapStops.length > 0 ? undefined : "share"}
        title="내 코스"
        aside={
          <div className="flex items-center gap-3">
            {hasCourse && (
              <span className="rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink-sub">
                {stops.length}곳{totalDistance > 0 && ` · 총 ${formatDistance(totalDistance)}`}
              </span>
            )}
            {savedList.length > 0 && (
              <button type="button" onClick={() => setSavedSheetOpen(true)} className={`${textButton} text-ink-sub hover:text-ink`}>
                내 코스 {savedList.length}
              </button>
            )}
            {hasCourse && (
              <>
                <button
                  type="button"
                  onClick={saveCourse}
                  disabled={upToDate}
                  className={`${textButton} rounded-full bg-brand-soft px-3 py-1 text-brand hover:bg-brand hover:text-white disabled:bg-transparent disabled:px-0 disabled:text-ink-muted`}
                >
                  {upToDate ? "저장됨 ✓" : savedId ? "변경 저장" : "저장"}
                </button>
                <button
                  type="button"
                  onClick={() => window.confirm("코스를 처음부터 다시 만들까요?") && resetCourse()}
                  className={`${textButton} font-medium text-ink-muted hover:text-ink-sub`}
                >
                  초기화
                </button>
              </>
            )}
          </div>
        }
      >
        {restoredDraft && (
          <p className="-mt-2 flex flex-wrap items-center gap-x-2 rounded-xl bg-surface-soft px-3 py-2 text-[13px] text-ink-sub" role="status">
            지난번에 만들던 코스를 이어서 보여드려요.
            <button type="button" onClick={resetCourse} className="font-semibold text-brand hover:underline">
              새로 만들기
            </button>
          </p>
        )}
        <CourseBlocks state={state} dispatch={act} />
      </Card>
      </div>

      {/* 장소가 2곳 이상 채워지면 시간표를 짤 수 있다 */}
      {filledStops(stops).length >= 2 && (
        <ScheduleCard
          stops={stops}
          startTime={startTime}
          travelPref={travelPref}
          onStartTimeChange={(time) => act({ type: "setStartTime", time })}
          onTravelPrefChange={(pref) => act({ type: "setTravelPref", pref })}
          onStayChange={(key, minutes) => act({ type: "setStay", key, minutes })}
          onStayTimesChange={(key, times) => act({ type: "setStayTimes", key, ...times })}
        />
      )}

      {/* 코스 바로 아래에 지도·공유 (인기 장소 밑에 있으면 모바일에서 한참 내려가야 했다).
          장소를 하나라도 담은 뒤에만: 빈 지도·누를 수 없는 공유 버튼이 화면을 차지하지 않게 */}
      {mapStops.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          {isDesktop || mapOpen ? (
            <section className="relative overflow-hidden rounded-card bg-white shadow-card">
              <NaverMap stops={mapStops} focusedKey={state.focusedKey} onFocus={(key) => act({ type: "focusStop", key })} center={regionCenter} />
              {!isDesktop && (
                <button
                  type="button"
                  onClick={() => setMapOpen(false)}
                  className="absolute left-3 top-3 z-10 rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-ink-sub shadow-sm"
                >
                  지도 접기
                </button>
              )}
            </section>
          ) : (
            <button
              type="button"
              onClick={() => setMapOpen(true)}
              className="flex h-14 items-center justify-center gap-2 rounded-card bg-white text-[15px] font-semibold text-ink-sub shadow-card transition-colors hover:text-brand"
            >
              🗺️ 지도에서 코스 보기
            </button>
          )}
          <Card id="share" title="코스 공유">
            <CourseActions state={state} siteUrl={siteUrl} onTitleChange={(t) => act({ type: "setTitle", title: t })} />
          </Card>
        </div>
      )}

      {/* 지역 → 코스 → 인기 장소 순: 인기 장소에서 담으면 바로 위 코스에 쌓인다 */}
      {naverSearchEnabled && (
        <PopularPlaces
          region={{ ...regionCenter, provinceId: region.provinceId, isHotspot: region.hotspotId !== null }}
          usedIds={usedIds}
          // 인기 장소에서 담으면 코스 맨 뒤에 붙으므로, 마지막 장소 기준으로 거리를 보여준다
          courseAnchor={mapStops.at(-1)?.place ?? null}
          onAdd={(place, categoryId) => act({ type: "appendPlace", place, categoryId })}
        />
      )}

      {!hasCourse && savedList.length > 0 && (
        <Card id="saved" title="내가 저장한 코스">
          <SavedCourses entries={savedList} currentId={savedId} onLoad={openSavedCourse} onRemove={deleteSavedCourse} />
        </Card>
      )}


      {picker && origin && (
        <PlacePickerSheet
          key={JSON.stringify(picker.target)}
          title={pickerTitle(picker.target, stops)}
          actionLabel={picker.target.type === "alternate" ? "Plan B로 저장" : "코스에 담기"}
          origin={origin}
          between={between}
          categoryId={picker.categoryId}
          radius={radius}
          nearby={nearby}
          usedIds={usedIds}
          mapStops={mapStops}
          naverSearchEnabled={naverSearchEnabled}
          defaultTab="nearby"
          onCategoryChange={(categoryId) => act({ type: "setPickerCategory", categoryId })}
          onRadiusChange={(r) => act({ type: "setRadius", radius: r })}
          onPick={(place, categoryId) => act({ type: "pickPlace", place, categoryId })}
          onClose={closePicker}
        />
      )}

      {savedSheetOpen && (
        <Sheet title="내 코스" onClose={() => setSavedSheetOpen(false)}>
          <p className="mb-4 text-[13px] text-ink-muted">이 브라우저에만 저장돼요. 다른 기기에서 보려면 링크로 공유하세요.</p>
          <SavedCourses entries={savedList} currentId={savedId} onLoad={openSavedCourse} onRemove={deleteSavedCourse} />
        </Sheet>
      )}
    </div>
  );
}
