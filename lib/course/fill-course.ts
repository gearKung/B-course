import { inferCategoryId, type CategoryId } from "./categories";
import { distanceMeters } from "./geo";
import { alignToOpenHours } from "./open-hours";
import { filledStops, newStopKey } from "./reducer";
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

export type FillPlan = { missing: Group[]; categories: CategoryId[] };

function categoryOf(stop: CourseStop & { place: Place }): CategoryId | null {
  return stop.categoryId ?? inferCategoryId(stop.place.category);
}

/**
 * 담은 장소마다 틀 안의 순서를 정한다. 식당은 앞에 카페·구경이 있으면 저녁, 없으면 점심(이미 점심이 있으면 저녁).
 */
function assignOrders(stops: (CourseStop & { place: Place })[]) {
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
  const stops = filledStops(state.stops);
  if (stops.length === 0) return null;
  const taken = new Set(assignOrders(stops).flatMap((a) => (a.group ? [a.group] : [])));
  const missing = TEMPLATE.filter((t) => !taken.has(t.group)).map((t) => t.group);
  if (missing.length === 0) return null;
  const categories = [...new Set(TEMPLATE.filter((t) => missing.includes(t.group)).map((t) => t.categoryId))];
  // 구경 칸에는 비 오는 날 Plan B(실내)도 붙인다
  if (missing.includes("sight")) categories.push("culture");
  return { missing, categories };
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
  const assigned = assignOrders(filledStops(state.stops));
  const used = new Set(assigned.map((a) => a.stop.place.id));

  // 순서대로 줄 세운 결과: 담은 장소(순서 유지) + 새로 넣을 칸
  type Item = { order: number; stop?: CourseStop & { place: Place }; slot?: (typeof TEMPLATE)[number] };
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
    return assigned[0].stop.place;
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

  const first = assigned[0].stop.place.name;
  const startTime = state.startTime ?? "12:00";
  return {
    title: state.title || `${first} 중심 코스`,
    // 채운 뒤 저녁이 브레이크타임에 걸리는 등 문 열기 전에 도착하면 앞 장소에서 더 머물게 맞춘다 (lib/course/open-hours.ts)
    stops: alignToOpenHours(stops, startTime, state.travelPref, state.date),
    // 메인 장소는 그대로 (없으면 처음 담은 곳)
    anchorKey: state.anchorKey ?? assigned[0].stop.key,
    startTime,
    travelPref: state.travelPref,
  };
}
