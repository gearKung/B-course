import type { CourseAction, CourseState, CourseStop, Place } from "./types";

let keySeq = 0;
export function newStopKey() {
  keySeq += 1;
  return `s${Date.now().toString(36)}${keySeq}`;
}

export const initialCourseState: CourseState = {
  title: "",
  region: { provinceId: "seoul", hotspotId: null },
  anchorKey: null,
  stops: [],
  activeSlotKey: null,
  focusedKey: null,
  radius: 2000,
};

function emptySlot(): CourseStop {
  return { key: newStopKey(), place: null, categoryId: null, memo: "" };
}

function updateStop(state: CourseState, key: string, patch: Partial<CourseStop>): CourseState {
  return {
    ...state,
    stops: state.stops.map((s) => (s.key === key ? { ...s, ...patch } : s)),
  };
}

export function courseReducer(state: CourseState, action: CourseAction): CourseState {
  switch (action.type) {
    case "setTitle":
      return { ...state, title: action.title };

    case "setRegion":
      return { ...state, region: action.region };

    case "setAnchor": {
      // 이미 앵커가 있으면 장소만 교체하고, 없으면 새 코스를 시작한다
      if (state.anchorKey) {
        return { ...updateStop(state, state.anchorKey, { place: action.place }), focusedKey: state.anchorKey };
      }
      const anchor: CourseStop = { key: newStopKey(), place: action.place, categoryId: null, memo: "" };
      return { ...state, stops: [...state.stops, anchor], anchorKey: anchor.key, focusedKey: anchor.key, activeSlotKey: null };
    }

    case "addSlot": {
      const slot = emptySlot();
      const stops = action.position === "before" ? [slot, ...state.stops] : [...state.stops, slot];
      return { ...state, stops, activeSlotKey: slot.key };
    }

    case "removeStop": {
      const stops = state.stops.filter((s) => s.key !== action.key);
      return {
        ...state,
        stops,
        anchorKey: state.anchorKey === action.key ? null : state.anchorKey,
        activeSlotKey: state.activeSlotKey === action.key ? null : state.activeSlotKey,
        focusedKey: state.focusedKey === action.key ? null : state.focusedKey,
      };
    }

    case "moveStop": {
      const { from, to } = action;
      if (from === to || to < 0 || to >= state.stops.length) return state;
      const stops = [...state.stops];
      const [moved] = stops.splice(from, 1);
      stops.splice(to, 0, moved);
      return { ...state, stops };
    }

    case "fillSlot":
      return {
        ...updateStop(state, action.key, { place: action.place }),
        activeSlotKey: null,
        focusedKey: action.key,
      };

    case "clearSlot":
      return { ...updateStop(state, action.key, { place: null }), activeSlotKey: action.key };

    case "setSlotCategory":
      return updateStop(state, action.key, { categoryId: action.categoryId });

    case "setMemo":
      return updateStop(state, action.key, { memo: action.memo });

    case "openSlot":
      return { ...state, activeSlotKey: action.key };

    case "focusStop":
      return { ...state, focusedKey: action.key };

    case "setRadius":
      return { ...state, radius: action.radius };

    case "load":
      return {
        ...state,
        ...action.course,
        activeSlotKey: action.course.stops.find((s) => !s.place)?.key ?? null,
        focusedKey: action.course.anchorKey,
      };

    case "reset":
      return { ...initialCourseState, region: state.region, radius: state.radius };
  }
}

/** 장소가 채워진 stop만, 방문 순서대로 */
export function filledStops(stops: CourseStop[]) {
  return stops.filter((s): s is CourseStop & { place: NonNullable<CourseStop["place"]> } => s.place !== null);
}

/**
 * 빈 슬롯의 추천 기준점: 해당 슬롯에서 가장 가까운(순서상) 채워진 장소.
 * 같은 거리면 다음 장소(=다음 방문지로 이동하기 편한 곳)를 우선한다.
 */
export function resolveSlotOrigin(stops: CourseStop[], key: string): Place | null {
  const index = stops.findIndex((s) => s.key === key);
  if (index === -1) return null;
  for (let d = 1; d < stops.length; d++) {
    const next = stops[index + d]?.place;
    const prev = stops[index - d]?.place;
    if (next) return next;
    if (prev) return prev;
  }
  return null;
}
