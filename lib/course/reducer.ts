import type { CourseAction, CourseState, CourseStop, Place, PickerTarget } from "./types";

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
  picker: null,
  focusedKey: null,
  radius: 2000,
};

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

    case "openPicker": {
      const { target } = action;
      // 기존 stop을 교체할 땐 그 stop의 카테고리로 바로 추천을 띄운다
      const categoryId = target.type === "replace" ? (state.stops.find((s) => s.key === target.key)?.categoryId ?? null) : null;
      return { ...state, picker: { target, categoryId } };
    }

    case "closePicker":
      return { ...state, picker: null };

    case "setPickerCategory":
      return state.picker ? { ...state, picker: { ...state.picker, categoryId: action.categoryId } } : state;

    case "pickPlace": {
      if (!state.picker) return state;
      const { target, categoryId } = state.picker;

      if (target.type === "replace") {
        const patch: Partial<CourseStop> = categoryId ? { place: action.place, categoryId } : { place: action.place };
        return { ...updateStop(state, target.key, patch), picker: null, focusedKey: target.key };
      }

      // 삽입: 코스의 첫 장소는 자동으로 메인 장소(앵커)가 된다
      const stop: CourseStop = { key: newStopKey(), place: action.place, categoryId, memo: "" };
      const index = Math.min(Math.max(target.index, 0), state.stops.length);
      const stops = [...state.stops.slice(0, index), stop, ...state.stops.slice(index)];
      return { ...state, stops, anchorKey: state.anchorKey ?? stop.key, picker: null, focusedKey: stop.key };
    }

    case "removeStop": {
      const stops = state.stops.filter((s) => s.key !== action.key);
      // 메인 장소를 지우면 남은 첫 장소가 메인을 이어받는다
      const anchorKey = state.anchorKey === action.key ? (stops.find((s) => s.place)?.key ?? null) : state.anchorKey;
      return {
        ...state,
        stops,
        anchorKey,
        picker: state.picker?.target.type === "replace" && state.picker.target.key === action.key ? null : state.picker,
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

    case "setMemo":
      return updateStop(state, action.key, { memo: action.memo });

    case "focusStop":
      return { ...state, focusedKey: action.key };

    case "setRadius":
      return { ...state, radius: action.radius };

    case "load":
      return { ...state, ...action.course, picker: null, focusedKey: action.course.anchorKey };

    case "reset":
      return { ...initialCourseState, region: state.region, radius: state.radius };
  }
}

/** 장소가 채워진 stop만, 방문 순서대로 */
export function filledStops(stops: CourseStop[]) {
  return stops.filter((s): s is CourseStop & { place: NonNullable<CourseStop["place"]> } => s.place !== null);
}

/**
 * 피커 위치의 추천 기준점: 순서상 가장 가까운 채워진 장소.
 * 같은 거리면 이전 장소(=거기서 이어서 갈 곳)를 우선한다.
 */
export function resolvePickerOrigin(stops: CourseStop[], target: PickerTarget): Place | null {
  const places = stops.map((s) => s.place);
  let index: number;
  if (target.type === "insert") {
    index = target.index;
    places.splice(index, 0, null);
  } else {
    index = stops.findIndex((s) => s.key === target.key);
    if (index === -1) return null;
  }
  for (let d = 1; d < places.length; d++) {
    const prev = places[index - d];
    const next = places[index + d];
    if (prev) return prev;
    if (next) return next;
  }
  return null;
}
