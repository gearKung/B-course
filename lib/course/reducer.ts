import { inferCategoryId, SUGGESTION_ORDER, type CategoryId } from "./categories";
import { isValidCourseDate } from "./date";
import { distanceMeters } from "./geo";
import { clampStay, dayEndIndex, isNightStop, isValidTime, MAX_DAYS, MAX_NIGHTS, withDays } from "./schedule";
import { MAX_ALTERNATES, type CourseAction, type CourseState, type CourseStop, type Place, type PickerTarget } from "./types";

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
  radius: 3000,
  startTime: null,
  date: null,
  nights: 0,
  travelPref: "transit",
};

/** 묵는 밤 수를 0~MAX_NIGHTS 정수로 */
export function clampNights(value: unknown) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.min(MAX_NIGHTS, Math.max(0, n)) : 0;
}

/** index 자리에 칸을 넣는다. day를 안 주면 앞 칸(없으면 뒤 칸)과 같은 날 (여러 날 코스에서 칸마다 날을 적어 둔다) */
function insertStop(stops: CourseStop[], index: number, stop: CourseStop, day?: number): CourseStop[] {
  const base = withDays(stops);
  const at = Math.min(Math.max(index, 0), base.length);
  const d = day ?? base[at - 1]?.day ?? base[at]?.day ?? 1;
  return withDays([...base.slice(0, at), { ...stop, day: d }, ...base.slice(at)]);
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

    case "openPicker": {
      const { target } = action;
      // 피커를 열자마자 추천이 보이도록 카테고리를 미리 고른다 (교체면 그 stop의 카테고리 우선)
      // (Plan B 후보는 같은 종류의 장소여야 하므로 업종으로라도 추정)
      const stop = target.type !== "insert" ? state.stops.find((s) => s.key === target.key) : undefined;
      const own = target.type === "alternate" ? stopCategory(stop) : stop?.categoryId;
      return { ...state, picker: { target, categoryId: own ?? suggestCategory(state.stops, target) } };
    }

    case "closePicker":
      return { ...state, picker: null };

    case "setPickerCategory":
      return state.picker ? { ...state, picker: { ...state.picker, categoryId: action.categoryId } } : state;

    case "pickPlace": {
      if (!state.picker) return state;
      const { target } = state.picker;
      const { categoryId } = action;

      if (target.type === "replace") {
        return { ...updateStop(state, target.key, { place: action.place, categoryId }), picker: null, focusedKey: target.key };
      }

      if (target.type === "alternate") {
        const stop = state.stops.find((s) => s.key === target.key);
        if (!stop) return { ...state, picker: null };
        const current = stop.alternates ?? [];
        const duplicate = stop.place?.id === action.place.id || current.some((p) => p.id === action.place.id);
        const alternates = duplicate ? current : [...current, action.place].slice(0, MAX_ALTERNATES);
        return { ...updateStop(state, target.key, { alternates }), picker: null, focusedKey: target.key };
      }

      // 삽입: 코스의 첫 장소는 자동으로 메인 장소(앵커)가 된다
      const stop: CourseStop = { key: newStopKey(), place: action.place, categoryId, memo: "" };
      const stops = insertStop(state.stops, target.index, stop, target.day);
      return { ...state, stops, anchorKey: state.anchorKey ?? stop.key, picker: null, focusedKey: stop.key };
    }

    case "pickPlaceholder": {
      if (!state.picker) return state;
      const { target } = state.picker;
      if (target.type === "alternate") return { ...state, picker: null };
      if (target.type === "replace") {
        // 장소를 비우고 종류만 남긴다 (Plan B 후보도 그 장소 것이라 같이 비운다)
        return { ...updateStop(state, target.key, { place: null, categoryId: action.categoryId, alternates: undefined }), picker: null };
      }
      const slot: CourseStop = { key: newStopKey(), place: null, categoryId: action.categoryId, memo: "" };
      return { ...state, stops: insertStop(state.stops, target.index, slot, target.day), picker: null };
    }

    case "appendPlace": {
      // 그날 끝에 (장소는 그날 밤 숙소 앞, 숙소는 맨 끝). 날을 안 주면 코스 마지막 칸의 날
      const stop: CourseStop = { key: newStopKey(), place: action.place, categoryId: action.categoryId, memo: "" };
      const base = withDays(state.stops);
      const day = action.day ?? base[base.length - 1]?.day ?? 1;
      const stops = insertStop(base, dayEndIndex(base, day, isNightStop(stop)), stop, day);
      return { ...state, stops, anchorKey: state.anchorKey ?? stop.key, focusedKey: stop.key };
    }

    case "removeStop": {
      const stops = state.stops.filter((s) => s.key !== action.key);
      // 메인 장소를 지우면 남은 첫 장소가 메인을 이어받는다
      const anchorKey = state.anchorKey === action.key ? (stops.find((s) => s.place)?.key ?? null) : state.anchorKey;
      return {
        ...state,
        stops,
        anchorKey,
        picker: state.picker && state.picker.target.type !== "insert" && state.picker.target.key === action.key ? null : state.picker,
        focusedKey: state.focusedKey === action.key ? null : state.focusedKey,
      };
    }

    case "moveStop": {
      const { from, to } = action;
      if (from === to || from < 0 || from >= state.stops.length || to < 0 || to >= state.stops.length) return state;
      const base = withDays(state.stops);
      const moved = base[from];
      const target = base[to];
      // 다른 날 칸과 맞닿은 자리에서 한 칸 옮기면 자리는 그대로 두고 날만 넘긴다 (전날 마지막 ↔ 다음 날 맨 앞)
      if (Math.abs(from - to) === 1 && moved.day !== target.day) {
        return { ...state, stops: base.map((s, i) => (i === from ? { ...s, day: target.day } : s)) };
      }
      // 끌어 놓은 자리의 날이 된다
      const stops = [...base];
      stops.splice(from, 1);
      stops.splice(to, 0, { ...moved, day: target.day });
      return { ...state, stops: withDays(stops) };
    }

    case "moveStopDay": {
      const base = withDays(state.stops);
      const index = base.findIndex((s) => s.key === action.key);
      if (index === -1) return state;
      const stop = base[index];
      const day = (stop.day ?? 1) + action.delta;
      if (day < 1 || day > MAX_DAYS) return state;
      const rest = base.filter((_, i) => i !== index);
      const stay = isNightStop(stop);
      // 장소를 다음 날로: 다음 날 맨 앞 / 전날로: 전날 끝(그날 밤 숙소 앞) / 숙소: 그날 끝(그날 밤 숙소)
      const firstOfDay = rest.findIndex((s) => (s.day ?? 1) >= day);
      const at = action.delta === 1 && !stay ? (firstOfDay === -1 ? rest.length : firstOfDay) : dayEndIndex(rest, day, stay);
      return { ...state, stops: insertStop(rest, at, stop, day) };
    }

    case "setMemo":
      return updateStop(state, action.key, { memo: action.memo });

    case "useAlternate": {
      const stop = state.stops.find((s) => s.key === action.key);
      const next = stop?.alternates?.find((p) => p.id === action.placeId);
      if (!stop || !next) return state;
      // 원래 장소는 맨 앞 후보로 내려가서, 다시 되돌리기 쉽게 한다
      const rest = (stop.alternates ?? []).filter((p) => p.id !== action.placeId);
      const alternates = stop.place ? [stop.place, ...rest] : rest;
      return { ...updateStop(state, action.key, { place: next, alternates }), focusedKey: action.key };
    }

    case "reorderOptions": {
      const stop = state.stops.find((s) => s.key === action.key);
      if (!stop?.place) return state;
      const options = [stop.place, ...(stop.alternates ?? [])];
      const { from, to } = action;
      if (from === to || from < 0 || to < 0 || from >= options.length || to >= options.length) return state;
      const [moved] = options.splice(from, 1);
      options.splice(to, 0, moved);
      const [place, ...alternates] = options;
      const mainChanged = from === 0 || to === 0;
      return { ...updateStop(state, action.key, { place, alternates }), ...(mainChanged ? { focusedKey: action.key } : {}) };
    }

    case "removeAlternate": {
      const stop = state.stops.find((s) => s.key === action.key);
      if (!stop) return state;
      return updateStop(state, action.key, { alternates: (stop.alternates ?? []).filter((p) => p.id !== action.placeId) });
    }

    case "focusStop":
      return { ...state, focusedKey: action.key };

    case "setRadius":
      return { ...state, radius: action.radius };

    case "setStartTime":
      return { ...state, startTime: action.time === null || isValidTime(action.time) ? action.time : state.startTime };

    case "setDate":
      return { ...state, date: action.date === null || isValidCourseDate(action.date) ? action.date : state.date };

    case "setDays":
      return {
        ...state,
        date: action.date === null || isValidCourseDate(action.date) ? action.date : state.date,
        nights: clampNights(action.nights),
      };

    case "setTravelPref":
      return { ...state, travelPref: action.pref };

    case "setStay":
      return updateStop(state, action.key, { stayMinutes: clampStay(action.minutes) });

    case "setStayTimes": {
      const patch: Partial<CourseStop> = {};
      if (isValidTime(action.checkIn)) patch.checkIn = action.checkIn;
      if (isValidTime(action.checkOut)) patch.checkOut = action.checkOut;
      return updateStop(state, action.key, patch);
    }

    case "load": {
      const { title, stops, anchorKey, startTime, date, nights, travelPref } = action.course;
      return {
        ...state,
        title,
        // 칸마다 몇째 날인지 적어 둔다 (예전 링크·자동으로 짠 코스는 숙소 칸으로 나눠서)
        stops: withDays(stops),
        anchorKey,
        // 시간표가 없는 코스(템플릿, 예전 링크)를 불러오면 이전 코스의 시간표가 남지 않게 초기화
        startTime: isValidTime(startTime) ? startTime : null,
        // 날짜가 안 담긴 코스(자동 짜기·빈 칸 채우기)는 지금 고른 날짜를 그대로 쓴다. 링크·저장 코스는 그 코스의 날짜로
        date: date === undefined ? state.date : isValidCourseDate(date) ? date : null,
        nights: nights === undefined ? state.nights : clampNights(nights),
        travelPref: travelPref ?? "transit",
        picker: null,
        focusedKey: anchorKey,
      };
    }

    case "reset":
      return { ...initialCourseState, region: state.region, radius: state.radius };
  }
}

function stopCategory(stop: CourseStop | undefined): CategoryId | null {
  return stop?.categoryId ?? inferCategoryId(stop?.place?.category);
}

/** 피커 위치의 앞뒤 장소와 겹치지 않는 카테고리를 우선순위대로 추천 */
export function suggestCategory(stops: CourseStop[], target: PickerTarget): CategoryId {
  const index = target.type === "insert" ? target.index : stops.findIndex((s) => s.key === target.key);
  const neighbors = target.type === "insert" ? [stops[index - 1], stops[index]] : [stops[index - 1], stops[index + 1]];
  const taken = new Set(neighbors.map(stopCategory));
  return SUGGESTION_ORDER.find((c) => !taken.has(c)) ?? SUGGESTION_ORDER[0];
}

/** 장소가 채워진 stop만, 방문 순서대로 */
export function filledStops(stops: CourseStop[]) {
  return stops.filter((s): s is CourseStop & { place: NonNullable<CourseStop["place"]> } => s.place !== null);
}

/**
 * "1번과 2번 사이에 추가"처럼 앞뒤가 모두 채워진 삽입이면 그 두 장소.
 * 이때는 한쪽 근처가 아니라 두 장소 사이(동선 위)에서 추천해야 한다.
 */
export function resolveBetween(stops: CourseStop[], target: PickerTarget): { prev: Place; next: Place } | null {
  if (target.type !== "insert") return null;
  // 날이 바뀌는 자리(그날 끝에 넣기)는 두 장소 사이가 아니다
  if (stops[target.index - 1]?.day !== stops[target.index]?.day) return null;
  const prev = stops[target.index - 1]?.place;
  const next = stops[target.index]?.place;
  return prev && next ? { prev, next } : null;
}

/** A→X→B로 들르면 A→B 직행보다 늘어나는 거리(m) */
export function detourMeters(prev: Place, place: { lat: number; lng: number }, next: Place) {
  return Math.max(0, distanceMeters(prev, place) + distanceMeters(place, next) - distanceMeters(prev, next));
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
    // Plan B는 원래 가려던 곳 근처에서 찾는다 (줄 서다 바로 옮겨 갈 수 있게)
    if (target.type === "alternate" && stops[index].place) return stops[index].place;
  }
  for (let d = 1; d < places.length; d++) {
    const prev = places[index - d];
    const next = places[index + d];
    if (prev) return prev;
    if (next) return next;
  }
  return null;
}
