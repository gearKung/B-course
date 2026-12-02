import { inferCategoryId, type CategoryId } from "./categories";
import { distanceMeters } from "./geo";
import { alignToOpenHours } from "./open-hours";
import { filledStops, newStopKey } from "./reducer";
import { isPlaceholderStop } from "./schedule";
import type { CourseSnapshot, CourseState, CourseStop, Place } from "./types";

/**
 * "담은 장소 넣어서 코스 채우기": 이미 담은 장소는 순서·메모·Plan B까지 그대로 두고,
 * 반나절 코스 틀(점심 → 카페 → 구경 → 저녁) 중 빠진 칸만 담은 장소 근처에서 골라 끼워 넣는다.
 *
 * 예) 서울숲(구경)만 담음  → 점심(근처) → 카페(근처) → 서울숲 → 저녁(근처)
 *     카페 어니언만 담음   → 점심 → 카페 어니언 → 구경 → 저녁
 *     성수다락(식당) 하나  → 앞에 카페·구경이 없으면 점심으로 보고 카페 → 구경 → 저녁을 뒤에 붙인다
 */

type Group = "lunch" | "cafe" | "sight" | "dinner";

/** 코스 틀: 칸, 순서, 검색할 업종 */
const TEMPLATE: { group: Group; order: number; categoryId: CategoryId; label: string }[] = [
  { group: "lunch", order: 0, categoryId: "food", label: "점심" },
  { group: "cafe", order: 1, categoryId: "cafe", label: "카페" },
  { group: "sight", order: 2, categoryId: "tour", label: "구경" },
  { group: "dinner", order: 3, categoryId: "food", label: "저녁" },
];

/** 담은 장소가 틀의 어느 칸인지 (술집은 저녁 뒤, 숙소는 맨 끝) */
const SIGHT_CATEGORIES = new Set<CategoryId>(["tour", "culture", "park", "night", "activity"]);
const ORDER_BAR = 4;
const ORDER_STAY = 5;

/** 다음 장소를 가까운 몇 곳 중에서 고를지 (누를 때마다 조금씩 다르게) */
const PICK_AMONG = 3;
/** 담은 장소에서 이보다 멀면 넣지 않는다 */
const MAX_METERS = 3000;

/** missing: 틀에서 빠진 칸 / placeholders: 비워 둔 칸("☕ 카페") 수. 둘 다 근처 장소로 채운다 */
export type FillPlan = { missing: Group[]; categories: CategoryId[]; placeholders: number };

function categoryOf(stop: CourseStop): CategoryId | null {
  return stop.categoryId ?? inferCategoryId(stop.place?.category);
}

/** 비워 둔 칸 중 근처에서 채울 수 있는 것 (종류가 정해진 칸. 빈 숙소 칸은 하룻밤 자리라 그대로 둔다) */
const fillablePlaceholder = (stop: CourseStop) => isPlaceholderStop(stop) && stop.categoryId !== null;

/**
 * 담은 장소마다 틀 안의 순서를 정한다. 식당은 앞에 카페·구경이 있으면 저녁, 없으면 점심(이미 점심이 있으면 저녁).
 */
function assignOrders<T extends CourseStop>(stops: T[]) {
  const taken = new Set<Group>();
  let seenBeforeFood = false;
  return stops.map((stop) => {
    const category = categoryOf(stop);
    let group: Group | null = null;
    let order = 2;
    if (category === "food") {
      group = !seenBeforeFood && !taken.has("lunch") ? "lunch" : "dinner";
      order = group === "lunch" ? 0 : 3;
    } else if (category === "cafe") {
      group = "cafe";
      order = 1;
      seenBeforeFood = true;
    } else if (category && SIGHT_CATEGORIES.has(category)) {
      group = "sight";
      order = 2;
      seenBeforeFood = true;
    } else if (category === "bar") {
      order = ORDER_BAR;
    } else if (category === "stay") {
      order = ORDER_STAY;
    }
    if (group) taken.add(group);
    return { stop, group, order };
  });
}

/** 채울 칸이 있는지 + 어떤 업종을 불러와야 하는지. 담은 장소가 없거나 다 찼으면 null */
export function planFill(state: Pick<CourseState, "stops">): FillPlan | null {
  if (filledStops(state.stops).length === 0) return null;
  // 비워 둔 칸도 그 종류의 칸을 차지한 것으로 본다 (카페를 비워 뒀으면 카페를 또 넣지 않고 그 칸을 채운다)
  const placeholders = state.stops.filter(fillablePlaceholder);
  const counted = state.stops.filter((s) => s.place || fillablePlaceholder(s));
  const taken = new Set(assignOrders(counted).flatMap((a) => (a.group ? [a.group] : [])));
  const missing = TEMPLATE.filter((t) => !taken.has(t.group)).map((t) => t.group);
  if (missing.length === 0 && placeholders.length === 0) return null;
  const categories = [
    ...new Set([
      ...TEMPLATE.filter((t) => missing.includes(t.group)).map((t) => t.categoryId),
      ...placeholders.map((s) => s.categoryId as CategoryId),
    ]),
  ];
  // 구경 칸에는 비 오는 날 Plan B(실내)도 붙인다
  if (missing.includes("sight") && !categories.includes("culture")) categories.push("culture");
  return { missing, categories, placeholders: placeholders.length };
}

/**
 * candidates: 업종별 근처 장소 (담은 장소 근처에서 불러온 것).
 * random: 누를 때마다 다른 곳을 고르려고 (가까운 PICK_AMONG곳 중 하나)
 */
export function fillCourse(
  state: Pick<CourseState, "stops" | "title" | "anchorKey" | "startTime" | "travelPref"> & { date?: string | null },
  candidates: Partial<Record<CategoryId, Place[]>>,
  random: () => number = Math.random,
): CourseSnapshot | null {
  const plan = planFill(state);
  if (!plan) return null;
  // 담은 장소와 비워 둔 칸 모두 순서 그대로 (빈 숙소 칸 등 나머지 빈 칸도 지우지 않고 남긴다)
  const assigned = assignOrders(state.stops);
  const used = new Set(filledStops(state.stops).map((s) => s.place.id));
  const firstPlace = filledStops(state.stops)[0];

  // 순서대로 줄 세운 결과: 담은 장소·빈 칸(순서 유지) + 새로 넣을 칸
  type Item = { order: number; stop?: CourseStop; slot?: (typeof TEMPLATE)[number] };
  const items: Item[] = assigned.map((a) => ({ order: a.order, stop: a.stop }));
  for (const slot of TEMPLATE.filter((t) => plan.missing.includes(t.group))) {
    // 틀 순서가 더 뒤인 첫 담은 장소 앞에 끼운다 (담은 장소끼리의 순서는 건드리지 않는다)
    const at = items.findIndex((it) => it.order > slot.order);
    items.splice(at === -1 ? items.length : at, 0, { order: slot.order, slot });
  }

  // 빈 칸: 가장 가까운 담은 장소(앞쪽 우선) 근처에서 고른다
  const nearestUserPlace = (index: number) => {
    for (let d = 1; d < items.length; d++) {
      const before = items[index - d]?.stop?.place;
      if (before) return before;
      const after = items[index + d]?.stop?.place;
      if (after) return after;
    }
    return firstPlace.place;
  };
  const pick = (from: Place, list: Place[] | undefined) => {
    const options = (list ?? [])
      .filter((p) => !used.has(p.id))
      .map((p) => ({ p, m: distanceMeters(from, p) }))
      .filter((o) => o.m <= MAX_METERS)
      .sort((a, b) => a.m - b.m)
      .slice(0, PICK_AMONG);
    if (options.length === 0) return null;
    const chosen = options[Math.floor(random() * options.length)].p;
    used.add(chosen.id);
    return chosen;
  };

  let added = 0;
  const stops: CourseStop[] = [];
  items.forEach((it, i) => {
    if (it.stop && fillablePlaceholder(it.stop)) {
      // 비워 둔 칸: 그 종류로 근처에서 골라 채운다 (머무는 시간·메모는 그대로, 못 찾으면 빈 칸 그대로)
      const place = pick(nearestUserPlace(i), candidates[it.stop.categoryId as CategoryId]);
      if (place) added += 1;
      stops.push(place ? { ...it.stop, place } : it.stop);
      return;
    }
    if (it.stop) {
      stops.push(it.stop);
      return;
    }
    const slot = it.slot!;
    const from = nearestUserPlace(i);
    const place = pick(from, candidates[slot.categoryId]);
    if (!place) return;
    added += 1;
    const indoor = slot.group === "sight" ? pick(place, candidates.culture) : null;
    stops.push({
      key: newStopKey(),
      place,
      categoryId: slot.categoryId,
      memo: indoor ? "비 오면 Plan B 실내 장소로" : "",
      ...(indoor ? { alternates: [indoor] } : {}),
    });
  });
  if (added === 0) return null;

  const first = firstPlace.place.name;
  const startTime = state.startTime ?? "12:00";
  return {
    title: state.title || `${first} 중심 코스`,
    // 채운 뒤 저녁이 브레이크타임에 걸리는 등 문 열기 전에 도착하면 앞 장소에서 더 머물게 맞춘다 (lib/course/open-hours.ts)
    stops: alignToOpenHours(stops, startTime, state.travelPref, state.date),
    // 메인 장소는 그대로 (없으면 처음 담은 곳)
    anchorKey: state.anchorKey ?? firstPlace.key,
    startTime,
    travelPref: state.travelPref,
  };
}
