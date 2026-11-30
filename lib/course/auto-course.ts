import { buildSampleCourse, DEFAULT_STEPS, type CourseStep } from "@/lib/sample-course";
import { inferCategoryId, isDateDestination, type CategoryId } from "./categories";
import { nightsLabel } from "./date";
import { distanceMeters } from "./geo";
import { newStopKey } from "./reducer";
import type { CourseSnapshot, CourseStop, LatLng, Place } from "./types";

/**
 * 홈의 "코스 자동으로 짜기": 고른 지역의 인기 장소(맛집·카페·관광·실내)와 "요즘 뜨는" 곳을 받아
 * 지역 페이지의 코스 예시와 같은 규칙(lib/sample-course.ts)으로 점심 → 카페 → 산책 → 저녁을 묶는다.
 * 매번 섞어서(random) 누를 때마다 다른 코스가 나온다. 요즘 뜨는 곳은 같은 업종 목록 앞에 넣어 자주 걸리게 한다.
 * 인기 장소 목록과 같은 주소로 부르므로, 이미 본 탭은 브라우저·CDN 캐시에서 바로 온다.
 */
/** 요즘 뜨는 식당을 맛집 목록 몇 번째에 넣을지 */
const TREND_FOOD_POSITION = 3;

export type AutoRegion = LatLng & { name: string; provinceId: string; isHotspot: boolean };

async function popular(region: AutoRegion, category: CategoryId | "trend"): Promise<Place[]> {
  // usePopularPlaces와 같은 순서·값으로 만들어 같은 캐시를 쓴다
  const params = new URLSearchParams({
    lat: String(region.lat),
    lng: String(region.lng),
    area: region.name,
    province: region.provinceId,
    category,
    radius: String(region.isHotspot ? 5000 : 30000),
  });
  const res = await fetch(`/api/places/popular?${params}`);
  if (!res.ok) return [];
  const data = (await res.json()) as { places?: Place[] };
  return data.places ?? [];
}

export type AutoOptions = {
  /** 방금 코스의 첫 장소 (다시 짜기에서 같은 시작을 피함) */
  avoidFirst?: string;
  /** 코스 틀 (데이트 유형 테스트 결과마다 다르다). 없으면 기본 반나절 코스 */
  steps?: CourseStep[];
  startTime?: string;
  title?: string;
  /** 코스 날짜 (영업시간 맞추기를 그날 기준으로) */
  date?: string | null;
  /** 묵는 밤 수. 1 이상이면 날마다 코스를 짜고 사이에 숙소를 넣는다 (2박 3일 등) */
  nights?: number;
};

/** 여러 날 코스: 마지막 날은 저녁 전에 끝낸다 (집에 돌아가는 날) */
const LAST_DAY_STEPS: CourseStep[] = [
  { label: "점심", categoryId: "food" },
  { label: "카페", categoryId: "cafe" },
  { label: "산책·구경", categoryId: "tour", planB: "culture" },
];
/** 숙소를 이 거리 안에서 찾는다 (그날 마지막 장소 기준) */
const STAY_NEAR_METERS = 6000;

/** 코스를 못 만들면(장소가 너무 적음) null */
export async function buildAutoCourse(region: AutoRegion, options: AutoOptions = {}): Promise<CourseSnapshot | null> {
  const steps = options.steps ?? DEFAULT_STEPS;
  // 틀에 필요한 업종만 부른다 (칸 + Plan B·대신 찾을 업종)
  const nights = Math.max(0, Math.floor(options.nights ?? 0));
  const needed = [
    ...new Set([
      ...[...steps, ...(nights > 0 ? LAST_DAY_STEPS : [])].flatMap((s) => [s.categoryId, ...(s.planB ? [s.planB] : []), ...(s.fallback ? [s.fallback] : [])]),
      ...(nights > 0 ? (["stay"] as const) : []),
    ]),
  ];
  // 처음 보는 지역이면 요청마다 네이버를 여러 번 부르므로 한꺼번에 보내지 않고 2개씩 나눠 부른다 (초당 한도 보호)
  const lists: Place[][] = [];
  for (let i = 0; i < needed.length; i += 2) lists.push(...(await Promise.all(needed.slice(i, i + 2).map((c) => popular(region, c)))));
  const trending = await popular(region, "trend");
  const byCategory = Object.fromEntries(needed.map((c, i) => [c, lists[i]])) as Partial<Record<CategoryId, Place[]>>;
  // 요즘 뜨는 카페는 카페 목록 맨 앞에, 식당은 중간(4번째)에 섞는다.
  // 식당까지 맨 앞에 두면 점심이 늘 유행 식당(오마카세 등)으로 시작해 오히려 단조로워진다
  for (const place of trending) {
    // 요즘 뜨는 탭엔 오픈런 브랜드(한정선·고디바 롯데백화점 본점)도 보이지만, 코스 장소로는 백화점·몰 안 매장을 넣지 않는다 (교수님 피드백 11/30)
    if (!isDateDestination(place)) continue;
    const id = inferCategoryId(place.category);
    const list = id === "food" || id === "cafe" ? byCategory[id] : undefined;
    if (!list || list.some((p) => p.id === place.id)) continue;
    byCategory[id!] = id === "cafe" ? [place, ...list] : [...list.slice(0, TREND_FOOD_POSITION), place, ...list.slice(TREND_FOOD_POSITION)];
  }
  const name = region.name.replace(/·/g, " ");
  if (nights > 0) return buildMultiDay(name, byCategory, steps, nights, options);
  return (
    buildSampleCourse(name, byCategory, {
      random: Math.random,
      avoidFirst: options.avoidFirst ? new Set([options.avoidFirst]) : undefined,
      steps,
      startTime: options.startTime,
      title: options.title,
      date: options.date,
    })?.snapshot ?? null
  );
}

/**
 * 1박 이상: 날마다 반나절 코스를 짜고 그날 끝에 숙소를 넣는다. 숙소는 첫날 고른 곳에 계속 묵는다 (밤마다 같은 숙소 칸).
 * 근처에 숙소가 없으면 빈 숙소 칸을 두어 직접 고르게 한다. 앞날에 간 곳은 다시 넣지 않는다
 */
function buildMultiDay(
  name: string,
  byCategory: Partial<Record<CategoryId, Place[]>>,
  daySteps: CourseStep[],
  nights: number,
  options: AutoOptions,
): CourseSnapshot | null {
  const used = new Set<string>();
  const stops: CourseStop[] = [];
  let hotel: Place | null = null;
  const startTime = options.startTime ?? "12:00";
  for (let day = 0; day <= nights; day++) {
    const last = day === nights;
    const course = buildSampleCourse(name, byCategory, {
      random: Math.random,
      avoidFirst: day === 0 && options.avoidFirst ? new Set([options.avoidFirst]) : undefined,
      steps: last ? LAST_DAY_STEPS : daySteps,
      startTime: day === 0 ? startTime : "11:30",
      date: options.date,
      exclude: used,
    })?.snapshot;
    if (!course) {
      if (day === 0) return null;
      break;
    }
    for (const stop of course.stops) {
      if (stop.place) used.add(stop.place.id);
      stops.push(stop);
    }
    if (last) break;
    const lastPlace = [...course.stops].reverse().find((s) => s.place)?.place ?? null;
    hotel ??=
      lastPlace && byCategory.stay
        ? (byCategory.stay
            .map((p) => ({ p, m: distanceMeters(lastPlace, p) }))
            .filter((o) => o.m <= STAY_NEAR_METERS)
            .sort((a, b) => a.m - b.m)[0]?.p ?? null)
        : null;
    stops.push({ key: newStopKey(), place: hotel, categoryId: "stay", memo: "" });
  }
  if (stops.length === 0) return null;
  return {
    title: options.title ?? `${name} ${nightsLabel(nights)} 코스`,
    stops,
    anchorKey: stops[0].key,
    startTime,
    travelPref: "transit",
  };
}
