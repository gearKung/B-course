"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import NaverMap, { type MapStop } from "@/components/map/NaverMap";
import ControlBar, { type ControlSheet } from "@/components/course/ControlBar";
import CourseTimeline from "@/components/course/CourseTimeline";
import PlacePickerSheet from "@/components/course/PlacePickerSheet";
import PopularPlaces from "@/components/course/PopularPlaces";
import SavedCourses, { type SavedItem } from "@/components/course/SavedCourses";
import ShareButtons from "@/components/course/ShareButtons";
import PublishCourse from "@/components/community/PublishCourse";
import MyPolls from "@/components/vote/MyPolls";
import VoteCreator from "@/components/vote/VoteCreator";
import Sheet from "@/components/ui/Sheet";
import { distanceMeters, formatDistance } from "@/lib/course/geo";
import { courseReducer, filledStops, initialCourseState, resolveBetween, resolvePickerOrigin } from "@/lib/course/reducer";
import { resolveRegionCenter } from "@/lib/course/regions";
import { buildSchedule, courseDays, formatClock } from "@/lib/course/schedule";
import { decodeCourse, encodeCourse } from "@/lib/course/share";
import { hasLoginHint, myCourses, NeedLogin, setLoginHint } from "@/lib/course/my-courses-client";
import { listSaved, loadDraft, loadSaved, newSavedId, OPEN_SAVED_PARAM, removeSaved, saveDraft, upsertSaved, type RestoredDraft } from "@/lib/course/storage";
import type { CourseAction, CourseSnapshot, CourseState, PickerTarget, Place, RegionSelection, SearchOrigin } from "@/lib/course/types";
import type { MyCourseSummary } from "@/lib/my-courses";
import { useIsDesktop } from "@/lib/course/use-media";
import { useNearbyPlaces } from "@/lib/course/use-nearby-places";
import { logEvent } from "@/lib/analytics";
import { buildAutoCourse } from "@/lib/course/auto-course";
import { fillCourse, planFill } from "@/lib/course/fill-course";
import { btn, sectionTitle } from "@/components/ui/toss";

const FILL_LABEL: Record<string, string> = { lunch: "점심", cafe: "카페", sight: "구경", dinner: "저녁" };
/** "점심·카페" → "점심·카페를", "구경·저녁" → "구경·저녁을" (마지막 글자 받침에 맞춘 조사) */
function withObjectParticle(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? `${word}을` : `${word}를`;
}

type Props = {
  /** 공유 링크(?c=)로 진입한 경우 복원된 코스 */
  sharedCourse: CourseSnapshot | null;
  /** ?region=seoul.seongsu 로 들어오면 그 지역을 골라 둔 채 시작 (지역 가이드 페이지에서 진입) */
  initialRegion?: RegionSelection | null;
  /** 서버에 네이버 검색 API 키가 있을 때만 키워드 검색/주변 추천을 켠다 */
  naverSearchEnabled: boolean;
  /** 친구 투표 저장소가 연결돼 있으면 코스 아래 "친구들과 투표로 정하기"를 보여준다 */
  pollsEnabled?: boolean;
  /** 저장소가 연결돼 있으면 코스 아래 "모두의 코스에 올리기"를 보여준다 */
  communityEnabled?: boolean;
  /** ?auto=1 (중간 지점 찾기·크리스마스 등에서 "이 동네로 코스 자동으로 짜기"): 들어오자마자 그 지역 코스를 자동으로 짠다 */
  autoStart?: boolean;
  /** 공유 링크에 쓸 대표 주소 (배포: https://www.bcourse.co.kr) */
  siteUrl: string;
};

/** 코스 내용을 바꾸지 않는 액션 (피커 열기·지도 포커스 등). 이것만 일어났을 땐 자동 저장하지 않는다 */
const VIEW_ONLY_ACTIONS = new Set<CourseAction["type"]>(["openPicker", "closePicker", "setPickerCategory", "setRadius", "focusStop"]);

function Card({ title, aside, children, id }: { title: string; aside?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-5 rounded-card bg-white p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className={sectionTitle}>{title}</h2>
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
  // 여러 날 코스에서 그날 끝에 넣기 (같은 날 두 칸 사이면 아래 "N번과 M번 사이")
  if (target.day !== undefined) {
    const prev = stops[target.index - 1];
    const next = stops[target.index];
    if (!(prev && next && prev.day === next.day)) return `${target.day}일차에 장소 추가`;
  }
  if (target.index === 0) return "맨 앞에 장소 추가";
  if (target.index >= stopCount) return "마지막에 장소 추가";
  return `${target.index}번과 ${target.index + 1}번 사이에 추가`;
}

/** 같은 탭에서 이 동네를 방금(10분 안) 자동으로 짰는지 — 뒤로/앞으로 갔다 와도 코스를 다시 짜지 않게 */
const AUTO_GUARD_MS = 10 * 60_000;
function recentlyAutoBuilt(key: string) {
  try {
    return Date.now() - Number(sessionStorage.getItem(key) ?? 0) < AUTO_GUARD_MS;
  } catch {
    return false;
  }
}
function markAutoBuilt(key: string) {
  try {
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    // 저장 못 해도 자동 짜기는 된다
  }
}

/** "새 코스로 저장"할 때 이름: "성수 데이트" → "성수 데이트 사본" (사본을 또 저장해도 "사본 사본"이 되지 않게, 코스 이름 칸 길이 40자 안으로) */
function copyTitle(title: string) {
  const base = title.trim().replace(/\s*사본$/, "");
  return base ? `${base.slice(0, 37)} 사본` : "";
}

export default function CourseBuilder({
  sharedCourse,
  initialRegion,
  naverSearchEnabled,
  siteUrl,
  pollsEnabled = false,
  communityEnabled = false,
  autoStart = false,
}: Props) {
  const router = useRouter();
  /** 자동 짜기 전에 저장 안 된 만들던 코스를 "내 코스"에 보관했는지 (안내용) */
  const [keptDraft, setKeptDraft] = useState(false);
  // 친구가 보낸 링크로 들어왔는지 (새로 만들기 전까지 안내를 띄운다)
  const [fromShare, setFromShare] = useState(Boolean(sharedCourse));
  const [state, dispatch] = useReducer(courseReducer, sharedCourse, (shared) => {
    const base = initialRegion ? { ...initialCourseState, region: initialRegion } : initialCourseState;
    return shared ? courseReducer(base, { type: "load", course: shared }) : base;
  });
  const { stops, anchorKey, picker, radius, region, title, startTime, date, nights, travelPref } = state;
  /** 저장·공유 단위로 묶은 코스 내용 */
  const snapshot = useMemo(() => ({ title, stops, anchorKey, startTime, date, nights, travelPref }), [title, stops, anchorKey, startTime, date, nights, travelPref]);

  /* ---------- 저장: 만들던 코스 자동 저장 + 내 코스 ---------- */

  // 사용자가 코스를 실제로 바꾼 뒤에만 자동 저장한다.
  // (공유 링크를 열어보기만 했는데 내가 만들던 코스가 덮어써지지 않도록)
  const dirty = useRef(false);
  /** 지금 코스가 "내 코스"의 어느 항목인지, 그리고 마지막으로 저장/불러온 시점의 내용 */
  const [savedId, setSavedId] = useState<string | null>(null);
  const [savedData, setSavedData] = useState<string | null>(null);
  /** 내 코스 목록: 로그인했으면 계정(공개 상태 포함), 아니면 이 브라우저 */
  const [savedList, setSavedList] = useState<SavedItem[]>([]);
  /** 계정의 내 코스를 쓰는지 (로그인 표시가 있을 때. 서버가 로그인이 풀렸다고 하면 이 브라우저로 돌아간다) */
  const [accountMode, setAccountMode] = useState(false);
  const [saving, setSaving] = useState(false);
  /** 저장한 뒤 안내 (공개된 코스에도 반영했는지, 로그인이 풀려 이 브라우저에 저장했는지) */
  const [saveNotice, setSaveNotice] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const [savedSheetOpen, setSavedSheetOpen] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState(false);
  /** 휴대폰 코스 지도: 처음엔 펼쳐 두고 접었다 펼 수 있다. 컴퓨터는 오른쪽에 항상 */
  const [mapOpen, setMapOpen] = useState(true);
  const isDesktop = useIsDesktop();

  const act = useCallback((action: CourseAction) => {
    if (!VIEW_ONLY_ACTIONS.has(action.type)) {
      dirty.current = true;
      setRestoredDraft(false);
      setSaveNotice(null);
    }
    dispatch(action);
  }, []);

  /** 계정의 내 코스 목록을 불러온다. 로그인이 풀렸으면 이 브라우저 목록으로 돌아간다 */
  const refreshAccountList = useCallback(async () => {
    try {
      setSavedList(await myCourses.list());
      setAccountMode(true);
    } catch (err) {
      if (err instanceof NeedLogin) {
        setAccountMode(false);
        setSavedList(listSaved());
      }
    }
  }, []);

  /**
   * 내 코스 하나 불러오기 (계정 또는 이 브라우저). 못 찾으면 null.
   * 로그인 표시가 없어도(표시가 생기기 전에 로그인한 사람 등) 이 브라우저에 없으면 계정에서 한 번 더 찾아본다.
   * 계정에서 찾았으면 계정 저장으로 바꾼다 (그래야 고쳐 저장할 때 같은 코스가 수정된다)
   */
  async function fetchSaved(id: string, account: boolean): Promise<{ course: CourseSnapshot; region: RegionSelection } | null> {
    if (!account) {
      const restored = loadSaved(id);
      if (restored) return { course: restored.course, region: restored.region };
      if (!communityEnabled) return null;
    }
    const detail = await myCourses.get(id).catch(() => null);
    const course = detail ? decodeCourse(detail.data) : null;
    if (!detail || !course) return null;
    if (!account) {
      setLoginHint(true);
      void refreshAccountList();
    }
    return { course, region: detail.region };
  }

  /** 자동 짜기 전에 저장 안 한 만들던 코스를 내 코스에 보관 (계정에 못 하면 이 브라우저에) */
  function keepDraft(draft: RestoredDraft, account: boolean) {
    const keepLocal = () => {
      upsertSaved(draft.course, draft.region, null);
      setSavedList(listSaved());
    };
    if (!account) return keepLocal();
    myCourses
      .save(newSavedId(), encodeCourse(draft.course), draft.region)
      .then(({ course }) => setSavedList((list) => [course, ...list.filter((e) => e.id !== course.id)]))
      .catch((err) => {
        if (err instanceof NeedLogin) setAccountMode(false);
        keepLocal();
      });
  }

  // 브라우저 저장소는 서버 렌더링 때 읽을 수 없으므로 화면이 뜬 뒤 한 번 불러온다.
  // (첫 렌더에서 바로 읽으면 서버/브라우저 화면이 달라져 hydration 오류가 나므로 effect에서 setState가 필요)
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    // 로그인 표시가 있으면 계정의 내 코스를 쓴다 (목록은 서버에서 따로 불러온다)
    const account = communityEnabled && hasLoginHint();
    setAccountMode(account);
    if (account) void refreshAccountList();
    else setSavedList(listSaved());
    if (sharedCourse) return;

    /** 만들던 코스 이어 보여 주기 */
    const restoreDraft = () => {
      const draft = loadDraft();
      if (!draft) return;
      // 지역 가이드에서 특정 지역을 골라 들어왔으면 만들던 코스는 이어 가되 지역은 그쪽으로
      dispatch({ type: "setRegion", region: initialRegion ?? draft.region });
      dispatch({ type: "load", course: draft.course });
      setSavedId(draft.savedId);
      setSavedData(draft.savedData);
      setRestoredDraft(true);
    };

    // "내 코스" 화면에서 저장한 코스를 열고 왔으면(/?saved=id) 그 코스를 연다 (만들던 코스를 바꿔도 되는지는 그 화면에서 물어봤다)
    const openUrl = new URL(window.location.href);
    const openId = openUrl.searchParams.get(OPEN_SAVED_PARAM);
    if (openId) {
      openUrl.searchParams.delete(OPEN_SAVED_PARAM);
      router.replace(openUrl.pathname + openUrl.search + openUrl.hash, { scroll: false });
      void fetchSaved(openId, account).then((restored) => {
        if (!restored) {
          window.alert("코스를 불러오지 못했어요. 지워졌거나 로그인이 풀렸을 수 있어요.");
          return restoreDraft();
        }
        dirty.current = true;
        dispatch({ type: "setRegion", region: restored.region });
        dispatch({ type: "load", course: restored.course });
        setSavedId(openId);
        setSavedData(encodeCourse(restored.course));
        requestAnimationFrame(() => document.getElementById("course")?.scrollIntoView({ block: "start" }));
      });
      return;
    }
    if (autoStart && naverSearchEnabled) {
      // 다른 페이지에서 "이 동네로 코스 자동으로 짜기"로 왔으면 그 동네 코스를 새로 짠다.
      // 주소의 auto=1은 라우터로 지운다 (history.replaceState만 쓰면 뒤로/앞으로 갈 때 Next가 auto=1 화면을 다시 그려 또 짠다)
      const url = new URL(window.location.href);
      url.searchParams.delete("auto");
      router.replace(url.pathname + url.search + url.hash, { scroll: false });
      // 같은 탭에서 방금 짠 동네면(뒤로/앞으로·다시 들어옴) 다시 짜지 않고 만들던 코스를 보여준다
      const guardKey = `bcourse:auto-built:${url.searchParams.get("region") ?? ""}`;
      if (!recentlyAutoBuilt(guardKey)) {
        markAutoBuilt(guardKey);
        // 저장하지 않은 만들던 코스가 있으면 지우지 않고 "내 코스"에 보관해 둔다
        const draft = loadDraft();
        if (draft && draft.course.stops.some((s) => s.place) && draft.savedData !== encodeCourse(draft.course)) {
          keepDraft(draft, account);
          setKeptDraft(true);
        }
        void autoBuild().then(() => document.getElementById("course")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        return;
      }
    }
    restoreDraft();
    // 첫 렌더 직후 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (dirty.current) saveDraft(snapshot, region, savedId, savedData);
  }, [snapshot, region, savedId, savedData]);

  const currentData = useMemo(() => encodeCourse(snapshot), [snapshot]);
  const upToDate = savedId !== null && currentData === savedData;
  /** 지금 코스를 모두의 코스에 공개했으면 그 상태 (계정의 내 코스일 때만) */
  /** 지금 코스가 내 코스의 어느 코스인지 (저장한 코스를 열었거나 저장한 뒤) */
  const editingEntry = savedId !== null ? (savedList.find((e) => e.id === savedId) ?? null) : null;
  const currentShare = editingEntry?.share ?? null;

  /**
   * 저장: 로그인했으면 계정에 (공개 중이면 모두의 코스에도 반영), 아니면 이 브라우저에.
   * asNew: 고치던 코스는 그대로 두고 지금 모습을 새 코스로 따로 저장 (공개 설정은 따라가지 않는다)
   */
  async function saveCourse(asNew = false) {
    logEvent("save_course", { places: filledStops(stops).length, account: accountMode, asNew });
    const id = asNew || savedId === null ? newSavedId() : savedId;
    // 새 코스로 저장하면 이름 뒤에 "사본"을 붙여 원래 코스와 구별한다 (이름은 코스 이름 칸에서 바로 바꿀 수 있다)
    const body = asNew ? { ...snapshot, title: copyTitle(snapshot.title || editingEntry?.title || "") } : snapshot;
    const data = asNew ? encodeCourse(body) : currentData;
    if (asNew) dispatch({ type: "setTitle", title: body.title });
    setSaveNotice(null);
    if (accountMode) {
      setSaving(true);
      try {
        const { course, sync } = await myCourses.save(id, data, region);
        dirty.current = true;
        setSavedId(id);
        setSavedData(data);
        setSavedList((list) => [course, ...list.filter((e) => e.id !== id)]);
        if (asNew) setSaveNotice({ tone: "ok", text: "새 코스로 저장했어요. 원래 코스는 고치기 전 그대로 남아 있어요." });
        if (sync.status === "ok") setSaveNotice({ tone: "ok", text: "모두의 코스에 공개된 코스에도 반영했어요." });
        if (sync.status === "failed") {
          setSaveNotice({ tone: "warn", text: `내 코스에는 저장했지만 모두의 코스에는 반영하지 못했어요. ${sync.error ?? ""} 모두의 코스에는 예전 코스가 그대로 보여요.` });
        }
        return;
      } catch (err) {
        if (!(err instanceof NeedLogin)) {
          window.alert(err instanceof Error ? err.message : "저장하지 못했어요. 잠시 후 다시 시도해 주세요.");
          return;
        }
        // 로그인이 풀렸으면 이 브라우저에 저장한다 (다시 로그인하면 "내 코스" 화면에서 계정으로 옮길 수 있다)
        setAccountMode(false);
        setSaveNotice({ tone: "warn", text: "로그인이 풀려서 이 브라우저에 저장했어요. 다시 로그인하면 내 코스 화면에서 계정으로 옮길 수 있어요." });
      } finally {
        setSaving(false);
      }
    }
    const localId = upsertSaved(body, region, id);
    if (!localId) {
      window.alert("이 브라우저에 저장할 수 없어요. 시크릿 모드이거나 저장 공간이 가득 찼을 수 있어요. 링크 복사로 보관해주세요.");
      return;
    }
    dirty.current = true;
    setSavedId(localId);
    setSavedData(data);
    setSavedList(listSaved());
    if (asNew) setSaveNotice((notice) => notice ?? { tone: "ok", text: "새 코스로 저장했어요. 원래 코스는 고치기 전 그대로 남아 있어요." });
  }

  async function openSavedCourse(id: string) {
    if (id === savedId) return;
    if (stops.length > 0 && !upToDate && !window.confirm("지금 만들던 코스는 저장되지 않았어요. 불러온 코스로 바꿀까요?")) return;
    const restored = await fetchSaved(id, accountMode);
    if (!restored) {
      window.alert("코스를 불러오지 못했어요. 지워졌거나 저장 데이터가 손상됐을 수 있어요.");
      return;
    }
    dirty.current = true;
    dispatch({ type: "setRegion", region: restored.region });
    dispatch({ type: "load", course: restored.course });
    setAutoBuilt(false);
    setSavedId(id);
    setSavedData(encodeCourse(restored.course));
    setRestoredDraft(false);
    setSaveNotice(null);
    setSavedSheetOpen(false);
  }

  async function deleteSavedCourse(id: string) {
    if (accountMode) {
      try {
        await myCourses.remove(id);
      } catch (err) {
        window.alert(err instanceof Error ? err.message : "지우지 못했어요. 잠시 후 다시 시도해 주세요.");
        return;
      }
      setSavedList((list) => list.filter((e) => e.id !== id));
    } else {
      removeSaved(id);
      setSavedList(listSaved());
    }
    if (id === savedId) {
      setSavedId(null);
      setSavedData(null);
    }
  }

  /** 모두의 코스에 공개했거나 공개 설정을 바꿨을 때 (공개하면서 계정의 내 코스에 저장했으면 data에 그 내용) */
  function handleShareChange(course: MyCourseSummary, data: string | null) {
    if (data !== null) {
      dirty.current = true;
      setSavedId(course.id);
      setSavedData(data);
    }
    // 이 브라우저 목록을 보고 있었으면(방금 로그인) 계정 목록으로 바꾼다
    if (!accountMode) void refreshAccountList();
    else setSavedList((list) => (list.some((e) => e.id === course.id) ? list.map((e) => (e.id === course.id ? course : e)) : [course, ...list]));
  }

  function resetCourse() {
    setAutoBuilt(false);
    setFromShare(false);
    act({ type: "reset" });
    setSavedId(null);
    setSavedData(null);
  }

  /* ---------- 코스 편집 ---------- */

  const regionCenter = resolveRegionCenter(region.provinceId, region.hotspotId);
  const popularRegion = { ...regionCenter, provinceId: region.provinceId, isHotspot: region.hotspotId !== null };
  /** 설정 줄에서 열린 시트 (지역·날짜). 동네를 안 고르고 자동 짜기를 누르면 지역 시트부터 연다 */
  const [sheet, setSheet] = useState<ControlSheet>(null);
  /** 지역 시트에서 동네를 고르면 바로 자동으로 짜기 (자동 짜기를 눌러서 지역 시트가 열렸을 때) */
  const autoAfterRegion = useRef(false);

  // 빈 코스에서 "코스 자동으로 짜기": 인기 장소로 점심 → 카페 → 산책 → 저녁 시간표를 채운다
  const [autoBuilding, setAutoBuilding] = useState(false);
  const [autoError, setAutoError] = useState<string | null>(null);
  // 담은 장소를 그대로 두고 빈 칸(점심·카페·구경·저녁)만 근처에서 채우기 (lib/course/fill-course.ts)
  const fillPlan = planFill(state);
  const [filling, setFilling] = useState(false);
  async function fillAround() {
    if (!fillPlan) return;
    const mine = filledStops(state.stops).map((s) => s.place);
    // 담은 장소들의 가운데에서, 첫 장소 주소(동네 이름)로 찾는다. 장소 고르기 추천과 같은 주소라 캐시를 같이 쓴다
    const center = { lat: mine.reduce((a, p) => a + p.lat, 0) / mine.length, lng: mine.reduce((a, p) => a + p.lng, 0) / mine.length };
    setFilling(true);
    setAutoError(null);
    try {
      const lists = await Promise.all(
        fillPlan.categories.map(async (category) => {
          const params = new URLSearchParams({ lat: String(center.lat), lng: String(center.lng), area: mine[0].address, category, radius: "3000" });
          const res = await fetch(`/api/places/nearby?${params}`);
          const data = res.ok ? ((await res.json()) as { places?: Place[] }) : {};
          return [category, data.places ?? []] as const;
        }),
      );
      const course = fillCourse(state, Object.fromEntries(lists));
      if (!course) {
        setAutoError("담은 장소 근처(3km 안)에서 채울 곳을 찾지 못했어요. 직접 골라 담아 주세요.");
        return;
      }
      act({ type: "load", course });
      logEvent("fill_course", { places: mine.length });
    } catch {
      setAutoError("코스를 채우지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setFilling(false);
    }
  }

  /** 자동으로 짠 코스를 보고 있는지 (위에 "다른 코스로 다시 짜기"를 띄운다) */
  const [autoBuilt, setAutoBuilt] = useState(false);
  /** 자동으로 짜기. 동네를 아직 안 골랐으면 지역 시트를 먼저 연다 (시·도 전체로 짜면 장소끼리 너무 멀다) */
  function requestAutoBuild() {
    if (region.hotspotId) {
      void autoBuild();
      return;
    }
    autoAfterRegion.current = true;
    setSheet("region");
  }

  async function autoBuild(target = region) {
    if (!target.hotspotId) return;
    const center = resolveRegionCenter(target.provinceId, target.hotspotId);
    setAutoBuilding(true);
    setAutoError(null);
    try {
      // 다시 짤 땐 방금 코스와 같은 곳에서 시작하지 않게
      const currentFirst = autoBuilt ? (filledStops(state.stops)[0]?.place.id ?? undefined) : undefined;
      const course = await buildAutoCourse({ ...center, provinceId: target.provinceId, isHotspot: true }, { avoidFirst: currentFirst, date, nights });
      if (!course) {
        setAutoError("이 동네에선 서로 가까운 장소를 충분히 찾지 못했어요. 위 '랜덤 지역'으로 다른 동네를 골라 다시 해 보세요.");
        return;
      }
      act({ type: "load", course });
      setAutoBuilt(true);
      logEvent("auto_course", { region: target.hotspotId, again: autoBuilt, nights });
    } catch {
      setAutoError("코스를 짜지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setAutoBuilding(false);
    }
  }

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

  // 여러 날 코스: 하루씩 나눠 본다 (null = 전체 일정). 날짜가 줄면 마지막 날로
  const days = useMemo(() => courseDays(stops, nights), [stops, nights]);
  const [viewDay, setViewDay] = useState<number | null>(1);
  const shownDay = days.total > 1 && viewDay !== null ? Math.min(viewDay, days.total) : null;
  // 장소를 새로 담거나 지도에서 누른 장소가 다른 날이면 그날로 넘긴다 (담은 장소가 화면에서 사라지지 않게)
  const [seenFocus, setSeenFocus] = useState(state.focusedKey);
  if (state.focusedKey !== seenFocus) {
    setSeenFocus(state.focusedKey);
    const focusDay = state.focusedKey ? days.dayOf.get(state.focusedKey) : undefined;
    if (focusDay && viewDay !== null && focusDay !== viewDay) setViewDay(focusDay);
  }
  // 지도도 보고 있는 날의 장소만 (번호는 코스 전체 순서 그대로)
  const dayMapStops = useMemo(
    () => (shownDay === null ? mapStops : mapStops.filter((s) => days.dayOf.get(s.key) === shownDay)),
    [mapStops, days, shownDay],
  );

  const totalDistance = useMemo(() => {
    const places = filledStops(stops).map((s) => s.place);
    return places.slice(1).reduce((sum, p, i) => sum + distanceMeters(places[i], p), 0);
  }, [stops]);

  const closePicker = useCallback(() => dispatch({ type: "closePicker" }), []);

  const filled = filledStops(stops);
  const hasPlaces = mapStops.length > 0;

  // 휴대폰 아래 고정 공유 막대(약 71px + 아이폰 홈 표시줄)만큼 페이지 맨 아래에 여백을 둔다.
  // 막대 바로 위에만 여백을 두면 그 뒤에 오는 인기 장소·하단 메뉴의 끝부분이 막대에 가려진다
  const showShareBar = hasPlaces && !isDesktop;
  useEffect(() => {
    if (!showShareBar) return;
    const previous = document.body.style.paddingBottom;
    document.body.style.paddingBottom = "calc(76px + env(safe-area-inset-bottom))";
    return () => {
      document.body.style.paddingBottom = previous;
    };
  }, [showShareBar]);
  const schedule = startTime && hasPlaces ? buildSchedule(stops, startTime, travelPref, nights) : null;
  // 설정 줄 요약: "3곳 · 총 5.4km · 14:00~18:29" (여러 날이면 "~ 3일차 14:35")
  const summary = hasPlaces
    ? [
        `${filled.length}곳`,
        totalDistance > 0 ? `총 ${formatDistance(totalDistance)}` : null,
        schedule
          ? schedule.overnight
            ? `${formatClock(schedule.start).text} ~ ${schedule.nights + 1}일차 ${formatClock(schedule.end).text}`
            : `${formatClock(schedule.start).text}~${formatClock(schedule.end).text}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  return (
    <div className="flex w-full flex-col gap-4">
      <ControlBar
        region={region}
        onRegionChange={(r) => act({ type: "setRegion", region: r })}
        startTime={startTime}
        onStartTimeChange={(time) => {
          if (time) logEvent("set_start_time");
          act({ type: "setStartTime", time });
        }}
        onRegionConfirm={() => {
          if (!autoAfterRegion.current) return;
          autoAfterRegion.current = false;
          void autoBuild();
        }}
        date={date}
        nights={nights}
        // 코스가 정한 기간보다 길어졌으면(그날 밤 숙소를 담았거나 다음 날로 옮김) 코스 기준으로 보여 준다
        scheduledNights={hasPlaces ? days.endDay - 1 : 0}
        onDaysChange={(nextDate, nextNights) => {
          if (nextDate !== date || nextNights !== nights) logEvent("set_course_date", { nights: nextNights });
          act({ type: "setDays", date: nextDate, nights: nextNights });
        }}
        sheet={sheet}
        onSheetChange={(next) => {
          // 동네를 고르지 않고 닫으면 자동 짜기도 취소 (고르고 "만나기"를 누르면 onRegionConfirm이 먼저 짠다)
          if (next === null) autoAfterRegion.current = false;
          setSheet(next);
        }}
        travelPref={travelPref}
        onTravelPrefChange={(pref) => act({ type: "setTravelPref", pref })}
        summary={summary}
        savedCount={savedList.length}
        onOpenSaved={() => setSavedSheetOpen(true)}
        save={
          stops.length > 0
            ? { label: saving ? "저장 중…" : upToDate ? "저장됨 ✓" : savedId ? "수정 저장" : "저장", disabled: upToDate || saving, onClick: () => void saveCourse() }
            : null
        }
        onReset={stops.length > 0 ? () => window.confirm("코스를 처음부터 다시 만들까요?") && resetCourse() : null}
      />

      {/* 내 코스에 저장한 코스를 고치는 중: 어느 코스인지 + 수정 저장 / 새 코스로 저장 */}
      {editingEntry && stops.length > 0 && (
        <section aria-label="내 코스 수정" className="flex flex-col gap-2.5 rounded-2xl bg-brand-soft/70 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-ink">
              <span aria-hidden="true">✏️</span>
              <span className="truncate">내 코스 &lsquo;{editingEntry.title}&rsquo; 수정 중</span>
              {currentShare?.status === "public" && <span className="shrink-0 rounded-full bg-[#e5f8ee] px-1.5 py-0.5 text-[10px] font-bold text-[#008a3e]">공개 중</span>}
            </span>
            <span className="text-[12.5px] leading-5 text-ink-sub">
              {upToDate ? "장소·순서·메모·시간을 바꾼 뒤 '수정 저장'을 누르면 이 코스가 바뀌어요." : "고친 내용이 아직 저장되지 않았어요."}
              {currentShare?.status === "public" && " 저장하면 모두의 코스에도 바로 반영돼요."}
            </span>
          </div>
          {!upToDate && (
            <div className="flex shrink-0 gap-2">
              <button type="button" onClick={() => void saveCourse(true)} disabled={saving} className={btn("gray", "sm")}>
                새 코스로 저장
              </button>
              <button type="button" onClick={() => void saveCourse()} disabled={saving} className={btn("primary", "sm")}>
                {saving ? "저장 중…" : "수정 저장"}
              </button>
            </div>
          )}
        </section>
      )}

      {saveNotice && (
        <p
          role="status"
          className={`rounded-xl px-3 py-2 text-[13px] font-semibold ${saveNotice.tone === "ok" ? "bg-[#e5f8ee] text-[#008a3e]" : "bg-danger/10 text-danger"}`}
        >
          {saveNotice.text}
        </p>
      )}

      {/* 시간표(코스) + 컴퓨터에선 오른쪽에 지도 고정 */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <CourseTimeline
            state={state}
            dispatch={act}
            days={days}
            viewDay={shownDay}
            onViewDay={setViewDay}
            notice={
              fromShare && hasPlaces ? (
                <p className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-brand-soft/70 px-3 py-2 text-[13px] text-ink-sub" role="status">
                  받은 코스예요. 그대로 쓰거나 장소를 바꿔 다시 보낼 수 있어요{pollsEnabled ? ". 아래에서 친구들과 투표로 정할 수도 있어요." : "."}
                  <button type="button" onClick={resetCourse} className="font-bold text-brand hover:underline">
                    나도 새 코스 짜기
                  </button>
                </p>
              ) : autoBuilt && hasPlaces ? (
                <p className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-brand-soft/70 px-3 py-2 text-[13px] text-ink-sub" role="status">
                  ✨ 인기 장소로 자동으로 짠 코스예요. 장소를 바꾸거나 빼도 돼요{pollsEnabled ? ". 아래에서 친구들에게 투표를 보낼 수 있어요." : "."}
                  {keptDraft && " 만들던 코스는 '내 코스'에 보관했어요."}
                  <button type="button" onClick={() => void autoBuild()} disabled={autoBuilding} className="font-bold text-brand hover:underline disabled:opacity-50">
                    {autoBuilding ? "다시 짜는 중…" : "🔀 다른 코스로 다시 짜기"}
                  </button>
                </p>
              ) : fillPlan && naverSearchEnabled ? (
                <div className="mb-3 flex flex-col gap-2 rounded-xl bg-brand-soft/70 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between" role="status">
                  <span className="text-[13px] text-ink-sub">
                    {fillPlan.missing.length === 0
                      ? `비워 둔 ${fillPlan.placeholders}칸을 담은 장소 근처 인기 장소로 채워 드려요.`
                      : `담은 장소는 그대로 두고, ${fillPlan.placeholders > 0 ? "비워 둔 칸과 " : ""}빠진 ${withObjectParticle(fillPlan.missing.map((g) => FILL_LABEL[g]).join("·"))} 근처에서 채워 반나절 코스로 만들어 드려요.`}
                    {autoError && <b className="mt-1 block font-semibold text-danger">{autoError}</b>}
                  </span>
                  <button
                    type="button"
                    onClick={fillAround}
                    disabled={filling}
                    className="h-9 shrink-0 rounded-xl bg-brand px-3.5 text-sm font-bold text-white transition-colors hover:bg-brand-strong disabled:opacity-60"
                  >
                    {filling ? "채우는 중…" : fillPlan.missing.length === 0 ? "✨ 빈 칸 채우기" : "✨ 이 장소 넣어서 코스 채우기"}
                  </button>
                </div>
              ) : (
              restoredDraft && (
                <p className="mb-3 flex flex-wrap items-center gap-x-2 rounded-xl bg-surface-soft px-3 py-2 text-[13px] text-ink-sub" role="status">
                  지난번에 만들던 코스를 이어서 보여드려요.
                  <button type="button" onClick={resetCourse} className="font-semibold text-brand hover:underline">
                    새로 만들기
                  </button>
                </p>
              ))
            }
            onAutoBuild={naverSearchEnabled ? requestAutoBuild : undefined}
            autoBuilding={autoBuilding}
            autoError={autoError}
            regionName={region.hotspotId ? regionCenter.name : undefined}
            // 컴퓨터: 시간표 카드 아래 공유 버튼 (지도는 오른쪽)
            // 휴대폰: 코스 바로 아래 지도 → 투표 → 경로 보기·사진 저장 → 모두의 코스 (카카오톡·링크는 화면 아래 고정 막대)
            footer={
              hasPlaces ? (
                <>
                  {isDesktop && <ShareButtons state={state} siteUrl={siteUrl} variant="inline" />}
                  {!isDesktop && (
                    <section aria-label="코스 지도" className="overflow-hidden rounded-2xl border border-line-soft">
                      <button
                        type="button"
                        onClick={() => setMapOpen((open) => !open)}
                        aria-expanded={mapOpen}
                        aria-controls="course-map-mobile"
                        className="flex h-12 w-full items-center justify-between gap-2 bg-surface-soft px-4 text-left"
                      >
                        <span className="text-[15px] font-bold text-ink">
                          🗺️ 코스 지도{shownDay !== null && <span className="ml-1 text-[13px] font-semibold text-ink-muted">· {shownDay}일차</span>}
                        </span>
                        <span className="flex shrink-0 items-center gap-1 text-[13px] font-semibold text-ink-sub">
                          {mapOpen ? "접기" : "펼치기"}
                          <svg aria-hidden="true" viewBox="0 0 24 24" className={`h-4 w-4 fill-none stroke-current stroke-2 transition-transform ${mapOpen ? "rotate-180" : ""}`}>
                            <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                      </button>
                      {/* 접으면 지도를 아예 내린다 (지도 불러오기·메모리 절약) */}
                      {mapOpen && (
                        <div id="course-map-mobile">
                          <NaverMap stops={dayMapStops} focusedKey={state.focusedKey} onFocus={(key) => act({ type: "focusStop", key })} center={regionCenter} />
                        </div>
                      )}
                    </section>
                  )}
                  {pollsEnabled && <VoteCreator state={state} siteUrl={siteUrl} />}
                  {!isDesktop && <ShareButtons state={state} siteUrl={siteUrl} variant="tools" />}
                  {communityEnabled && (
                    // 로그인하러 나가기 전에 만들던 코스를 저장해 둔다 (돌아오면 홈에서 이어서 보여 준다)
                    <PublishCourse
                      state={state}
                      data={currentData}
                      courseId={savedId}
                      share={currentShare}
                      onBeforeLogin={() => saveDraft(snapshot, region, savedId, savedData)}
                      onShareChange={handleShareChange}
                    />
                  )}
                </>
              ) : null
            }
          />
        </div>
        {/* 컴퓨터는 빈 코스일 때도 오른쪽에 고른 동네 지도를 띄워 둔다 (장소를 담은 화면과 같은 모양) */}
        {isDesktop && (
          <aside aria-label="코스 지도" className="sticky top-20 w-[380px] shrink-0 overflow-hidden rounded-card bg-white shadow-card">
            <NaverMap
              className="h-[560px]"
              stops={dayMapStops}
              focusedKey={state.focusedKey}
              onFocus={(key) => act({ type: "focusStop", key })}
              center={regionCenter}
            />
          </aside>
        )}
      </div>

      {/* 내가 만든 투표 (있을 때만). 투표 링크를 잃어버려도 여기서 결과를 다시 본다 */}
      {pollsEnabled && <MyPolls />}

      {naverSearchEnabled && (
        <PopularPlaces
          region={popularRegion}
          usedIds={usedIds}
          // 인기 장소에서 담으면 코스 끝(하루씩 보는 중이면 그날 끝)에 붙으므로, 그 마지막 장소 기준으로 거리를 보여준다
          courseAnchor={(shownDay === null ? mapStops : dayMapStops).at(-1)?.place ?? mapStops.at(-1)?.place ?? null}
          onAdd={(place, categoryId) => {
            logEvent("add_from_popular", { category: categoryId ?? "trend" });
            act({ type: "appendPlace", place, categoryId, ...(shownDay !== null ? { day: shownDay } : {}) });
          }}
        />
      )}

      {stops.length === 0 && savedList.length > 0 && (
        <Card id="saved" title="내가 저장한 코스">
          <SavedCourses entries={savedList} currentId={savedId} onLoad={(id) => void openSavedCourse(id)} onRemove={(id) => void deleteSavedCourse(id)} />
        </Card>
      )}

      {/* 휴대폰: 공유 버튼을 화면 아래에 고정 (그만큼의 여백은 페이지 맨 아래(body)에 둔다 — 아래 effect) */}
      {hasPlaces && !isDesktop && (
        <>
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line-soft bg-white/95 px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur">
            <div className="mx-auto max-w-xl">
              <ShareButtons state={state} siteUrl={siteUrl} variant="bar" />
            </div>
          </div>
        </>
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
          onPick={(place, categoryId) => {
            logEvent("add_place", { target: picker.target.type });
            act({ type: "pickPlace", place, categoryId });
          }}
          // Plan B 고르기에는 "비워 두기"가 없다 (장소 대신 갈 곳이라)
          onPickPlaceholder={
            picker.target.type === "alternate"
              ? undefined
              : (categoryId) => {
                  logEvent("add_placeholder", { category: categoryId ?? "none", target: picker.target.type });
                  act({ type: "pickPlaceholder", categoryId });
                }
          }
          onClose={closePicker}
        />
      )}

      {savedSheetOpen && (
        <Sheet title="내 코스" onClose={() => setSavedSheetOpen(false)}>
          <p className="mb-4 text-[13px] text-ink-muted">
            {accountMode
              ? "계정에 저장돼서 다른 기기에서도 볼 수 있어요. 모두의 코스 공개는 내 코스 화면에서 켜고 끌 수 있어요."
              : "이 브라우저에만 저장돼요. 카카오나 네이버로 로그인하면 계정에 저장돼 다른 기기에서도 볼 수 있어요."}
          </p>
          <SavedCourses entries={savedList} currentId={savedId} onLoad={(id) => void openSavedCourse(id)} onRemove={(id) => void deleteSavedCourse(id)} />
        </Sheet>
      )}
    </div>
  );
}