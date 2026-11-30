import { distanceMeters } from "@/lib/course/geo";
import { alignToOpenHours } from "@/lib/course/open-hours";
import { newStopKey } from "@/lib/course/reducer";
import { buildSchedule, type Schedule } from "@/lib/course/schedule";
import { encodeCourse, SHARE_PARAM } from "@/lib/course/share";
import type { CategoryId } from "@/lib/course/categories";
import type { CourseSnapshot, CourseStop, Place } from "@/lib/course/types";

/**
 * 지역 페이지의 "반나절 데이트 코스 예시".
 * 인기 순위 위쪽 장소 중 서로 가까운 곳끼리 점심 → 카페 → 가볼만한곳 → 저녁 순으로 묶고,
 * 가볼만한곳에는 비 오는 날 갈 실내 장소(전시·박물관)를 Plan B로 붙인다.
 * 페이지마다 다른 실제 코스가 생겨 검색에도 도움이 되고, 링크(?c=)로 바로 열어 고칠 수 있다.
 */

export type SampleStep = { label: string; categoryId: CategoryId };
export type SampleCourse = {
  title: string;
  labels: string[];
  schedule: Schedule;
  /** 홈에서 이 코스를 그대로 여는 주소 */
  href: string;
  /** 코스 만들기 화면에 바로 불러올 코스 (홈의 "코스 자동으로 짜기") */
  snapshot: CourseSnapshot;
};

const START_TIME = "12:00";
/** 순위에서 몇 위까지를 후보로 볼지 */
const POOL = 6;
/** 이보다 멀면 동선이 길어져 그 단계는 건너뛴다 */
const MAX_HOP_METERS = 4000;

type Lists = Partial<Record<CategoryId, Place[]>>;

/** 섞을 때: 다음 장소를 가까운 몇 곳 중에서 고를지 / 첫 장소를 순위 몇 위 안에서 고를지 */
const SHUFFLE_NEAREST = 3;
const SHUFFLE_FIRST_POOL = 8;

/**
 * 코스 틀의 한 칸: 이름, 찾을 업종, 비 오는 날 Plan B로 붙일 업종(선택),
 * 근처에 그 업종이 없을 때 대신 찾을 업종(선택: 야경 명소가 없는 동네면 공원 밤산책 등)
 */
export type CourseStep = { label: string; categoryId: CategoryId; planB?: CategoryId; fallback?: CategoryId };

/** 기본 반나절 코스: 점심 → 카페 → 산책·구경(비 오면 실내) → 저녁 */
export const DEFAULT_STEPS: CourseStep[] = [
  { label: "점심", categoryId: "food" },
  { label: "카페", categoryId: "cafe" },
  { label: "산책·구경", categoryId: "tour", planB: "culture" },
  { label: "저녁", categoryId: "food" },
];

export type SampleOptions = {
  /** 있으면 매번 다른 코스: 첫 장소는 상위권에서 순위가 높을수록 자주, 다음 장소는 가까운 몇 곳 중 하나 */
  random?: () => number;
  /** 첫 장소로 고르지 않을 곳 (방금 짠 코스와 같은 시작을 피하려고) */
  avoidFirst?: Set<string>;
  /** 코스 틀 (데이트 유형 테스트 결과마다 다르다). 없으면 기본 반나절 코스 */
  steps?: CourseStep[];
  /** 시작 시각 (야경형은 오후부터 등) */
  startTime?: string;
  /** 코스 제목 (없으면 "○○ 반나절 데이트 코스") */
  title?: string;
  /** 실내 Plan B를 붙인 장소의 메모 (없으면 "비 오면 Plan B 실내 장소로". 겨울엔 "추우면 …") */
  planBMemo?: string;
  /** 코스 날짜 "YYYY-MM-DD" (영업시간 맞추기를 그날 기준으로. 없으면 오늘) */
  date?: string | null;
  /** 아예 고르지 않을 곳 (여러 날 코스에서 앞날에 간 곳) */
  exclude?: Set<string>;
};

function nearest(from: Place, candidates: Place[] | undefined, used: Set<string>, random?: () => number) {
  const options = (candidates ?? [])
    .slice(0, random ? POOL * 2 : POOL)
    .filter((p) => !used.has(p.id))
    .map((p) => ({ p, m: distanceMeters(from, p) }))
    .filter((o) => o.m <= MAX_HOP_METERS)
    .sort((a, b) => a.m - b.m);
  if (options.length === 0) return null;
  if (!random) return options[0].p;
  const near = options.slice(0, SHUFFLE_NEAREST);
  return near[Math.floor(random() * near.length)].p;
}

/** 순위가 높을수록 잘 뽑히게 (1위 가중치 n, 2위 n-1 …) */
function pickWeighted(list: Place[], random: () => number) {
  const total = (list.length * (list.length + 1)) / 2;
  let r = random() * total;
  for (let i = 0; i < list.length; i++) {
    r -= list.length - i;
    if (r <= 0) return list[i];
  }
  return list[0];
}

export function buildSampleCourse(regionName: string, lists: Lists, options: SampleOptions = {}): SampleCourse | null {
  const { random, avoidFirst, steps: template = DEFAULT_STEPS } = options;
  const startTime = options.startTime ?? START_TIME;
  const [firstStep, ...restSteps] = template;
  const firstList = lists[firstStep.categoryId] ?? [];
  const excluded = options.exclude ?? new Set<string>();
  const firstPool = firstList.filter((p) => !excluded.has(p.id)).slice(0, SHUFFLE_FIRST_POOL).filter((p) => !avoidFirst?.has(p.id));
  const fallbackFirst = firstList.find((p) => !excluded.has(p.id));
  const first = random ? (firstPool.length ? pickWeighted(firstPool, random) : fallbackFirst) : fallbackFirst;
  if (!first) return null;

  const used = new Set([...excluded, first.id]);
  const steps: { place: Place; label: string; categoryId: CategoryId; alternates?: Place[] }[] = [
    { place: first, label: firstStep.label, categoryId: firstStep.categoryId },
  ];
  for (const step of restSteps) {
    // 바로 앞 장소에서 가까운 곳 (못 찾으면 그 칸은 건너뛴다)
    const prev = steps[steps.length - 1].place;
    let categoryId = step.categoryId;
    let place = nearest(prev, lists[categoryId], used, random);
    if (!place && step.fallback) {
      categoryId = step.fallback;
      place = nearest(prev, lists[categoryId], used, random);
    }
    if (!place) continue;
    used.add(place.id);
    const indoor = step.planB ? nearest(place, lists[step.planB], used, random) : null;
    if (indoor) used.add(indoor.id);
    steps.push({ place, label: step.label, categoryId, ...(indoor ? { alternates: [indoor] } : {}) });
  }
  if (steps.length < Math.min(3, template.length)) return null;

  // 문 열기 전·브레이크타임에 도착하지 않도록 앞 장소에서 더 머물게 맞춘다 (lib/course/open-hours.ts)
  const stops: CourseStop[] = alignToOpenHours(
    steps.map((s) => ({
      key: newStopKey(),
      place: s.place,
      categoryId: s.categoryId,
      memo: s.alternates ? (options.planBMemo ?? "비 오면 Plan B 실내 장소로") : "",
      ...(s.alternates ? { alternates: s.alternates } : {}),
    })),
    startTime,
    "transit",
    options.date,
  );
  const title = options.title ?? `${regionName} 반나절 데이트 코스`;
  const snapshot: CourseSnapshot = { title, stops, anchorKey: stops[0].key, startTime, travelPref: "transit" };
  const encoded = encodeCourse(snapshot);
  return {
    title,
    snapshot,
    labels: steps.map((s) => s.label),
    schedule: buildSchedule(stops, startTime, "transit"),
    href: `/?${SHARE_PARAM}=${encoded}`,
  };
}
