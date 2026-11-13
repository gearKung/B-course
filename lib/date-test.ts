import type { CourseStep } from "@/lib/sample-course";

/**
 * "나의 데이트 유형 테스트": 질문 8개 → 유형 8가지 중 하나 → 그 유형에 맞춘 실제 데이트 코스(동네별 자동 짜기).
 * 결과 카드·카카오 공유로 퍼지게 만든 기능이라, 문구는 짧고 공유하고 싶게 쓴다.
 */

export type DateTypeId = "dessert" | "foodie" | "culture" | "walker" | "night" | "active" | "hotplace" | "mood";

export type DateType = {
  id: DateTypeId;
  emoji: string;
  name: string;
  /** 결과 카드 한 줄 */
  tagline: string;
  /** 결과 설명 2~3문장 */
  description: string;
  /** 성향 키워드 3개 */
  traits: string[];
  /** 찰떡궁합 유형 */
  match: DateTypeId;
  /** 이 유형에 맞춘 코스 틀과 시작 시각 */
  steps: CourseStep[];
  startTime: string;
};

export const DATE_TYPES: DateType[] = [
  {
    id: "dessert",
    emoji: "🍰",
    name: "디저트 탐험가",
    tagline: "달콤한 게 있다면 어디든 간다",
    description: "새로 생긴 디저트 카페는 꼭 가 봐야 직성이 풀리는 타입. 맛있는 케이크 한 조각이면 그날 데이트는 성공이에요. 카페 두 곳은 기본!",
    traits: ["#카페투어", "#인생디저트", "#사진은필수"],
    match: "walker",
    steps: [
      { label: "브런치", categoryId: "food" },
      { label: "카페", categoryId: "cafe" },
      { label: "산책·구경", categoryId: "tour", planB: "culture" },
      { label: "디저트 2차", categoryId: "cafe" },
    ],
    startTime: "11:30",
  },
  {
    id: "foodie",
    emoji: "🍜",
    name: "맛집 사냥꾼",
    tagline: "데이트의 완성은 결국 맛집",
    description: "웨이팅이 있어도 맛있다면 기다릴 수 있는 진정한 미식가. 코스의 중심은 언제나 식당이고, 2차까지 알차게 챙겨요.",
    traits: ["#웨이팅OK", "#먹방데이트", "#2차필수"],
    match: "hotplace",
    steps: [
      { label: "점심", categoryId: "food" },
      { label: "카페", categoryId: "cafe" },
      { label: "산책·구경", categoryId: "tour", planB: "culture" },
      { label: "저녁", categoryId: "food" },
      { label: "2차", categoryId: "bar" },
    ],
    startTime: "12:00",
  },
  {
    id: "culture",
    emoji: "🎨",
    name: "감성 전시러",
    tagline: "좋은 전시 하나면 하루가 꽉 찬다",
    description: "전시·팝업·미술관에서 대화가 더 깊어지는 타입. 비 오는 날에도 끄떡없는 실내 데이트 고수예요.",
    traits: ["#전시회", "#팝업스토어", "#비와도OK"],
    match: "dessert",
    steps: [
      { label: "점심", categoryId: "food" },
      { label: "전시·문화", categoryId: "culture", fallback: "tour" },
      { label: "카페", categoryId: "cafe" },
      { label: "저녁", categoryId: "food" },
    ],
    startTime: "12:00",
  },
  {
    id: "walker",
    emoji: "🌿",
    name: "여유로운 산책러",
    tagline: "걷다 보면 좋은 데가 나온다",
    description: "빡빡한 일정보다 천천히 걷는 게 좋은 타입. 공원과 골목을 거닐다 마음에 드는 카페에 들어가는 게 최고의 데이트예요.",
    traits: ["#한강산책", "#느긋하게", "#골목투어"],
    match: "night",
    steps: [
      { label: "점심", categoryId: "food" },
      { label: "공원·산책", categoryId: "park", planB: "culture", fallback: "tour" },
      { label: "카페", categoryId: "cafe" },
      { label: "저녁", categoryId: "food" },
    ],
    startTime: "12:00",
  },
  {
    id: "night",
    emoji: "🌃",
    name: "야경 로맨티스트",
    tagline: "해가 지고 나서가 진짜 데이트",
    description: "반짝이는 야경 앞에서 설레는 낭만파. 늦은 오후에 만나 저녁을 먹고, 야경 명소와 분위기 좋은 바로 마무리해요.",
    traits: ["#야경맛집", "#루프탑", "#밤산책"],
    match: "mood",
    steps: [
      { label: "카페", categoryId: "cafe" },
      { label: "저녁", categoryId: "food" },
      { label: "야경·밤산책", categoryId: "night", fallback: "park" },
      { label: "바", categoryId: "bar" },
    ],
    startTime: "16:00",
  },
  {
    id: "active",
    emoji: "🎳",
    name: "액티비티 매니아",
    tagline: "가만히 있으면 심심해",
    description: "방탈출·공방·볼링처럼 같이 하는 게 있어야 신나는 타입. 몸을 쓰고 웃다 보면 자연스럽게 가까워져요.",
    traits: ["#방탈출", "#원데이클래스", "#에너지충전"],
    match: "foodie",
    steps: [
      { label: "점심", categoryId: "food" },
      { label: "체험·액티비티", categoryId: "activity", planB: "culture", fallback: "culture" },
      { label: "카페", categoryId: "cafe" },
      { label: "저녁", categoryId: "food" },
    ],
    startTime: "12:00",
  },
  {
    id: "hotplace",
    emoji: "🔥",
    name: "핫플 개척자",
    tagline: "요즘 뜨는 곳은 내가 제일 먼저",
    description: "인스타에서 본 그곳, 오픈런도 마다하지 않는 트렌드 세터. 새로 생긴 가게와 요즘 뜨는 메뉴로 코스를 꽉 채워요.",
    traits: ["#오픈런", "#신상카페", "#트렌드세터"],
    match: "culture",
    steps: [
      { label: "점심", categoryId: "food" },
      { label: "요즘 뜨는 카페", categoryId: "cafe" },
      { label: "구경", categoryId: "tour", planB: "culture" },
      { label: "저녁", categoryId: "food" },
    ],
    startTime: "12:00",
  },
  {
    id: "mood",
    emoji: "🍷",
    name: "분위기 미식가",
    tagline: "맛도 분위기도 놓칠 수 없어",
    description: "조명, 음악, 와인 한 잔까지 분위기를 중요하게 여기는 타입. 예약해 둔 레스토랑과 와인바로 특별한 날을 만들어요.",
    traits: ["#분위기맛집", "#와인한잔", "#기념일데이트"],
    match: "night",
    steps: [
      { label: "카페", categoryId: "cafe" },
      { label: "전시·문화", categoryId: "culture", fallback: "tour" },
      { label: "저녁", categoryId: "food" },
      { label: "와인바", categoryId: "bar" },
    ],
    startTime: "15:00",
  },
];

export function findDateType(id: string | null | undefined) {
  return DATE_TYPES.find((t) => t.id === id) ?? null;
}

type Option = { label: string; score: Partial<Record<DateTypeId, number>> };
export type Question = { q: string; options: Option[] };

export const QUESTIONS: Question[] = [
  {
    q: "주말 데이트, 제일 먼저 떠오르는 건?",
    options: [
      { label: "줄 서서라도 먹고 싶은 맛집", score: { foodie: 2, hotplace: 1 } },
      { label: "예쁜 카페의 디저트", score: { dessert: 2 } },
      { label: "요즘 하는 전시·팝업", score: { culture: 2, hotplace: 1 } },
      { label: "한강이나 공원 산책", score: { walker: 2 } },
    ],
  },
  {
    q: "약속 시간은 언제가 좋아?",
    options: [
      { label: "오전부터 알차게", score: { active: 2, walker: 1, foodie: 1 } },
      { label: "점심쯤 느긋하게", score: { dessert: 1, culture: 1, hotplace: 1 } },
      { label: "해 질 무렵부터", score: { night: 2, mood: 1 } },
    ],
  },
  {
    q: "가고 싶던 곳이 웨이팅 1시간이라면?",
    options: [
      { label: "기다린다, 유명한 덴 이유가 있어", score: { hotplace: 2, foodie: 1 } },
      { label: "바로 근처 다른 곳으로", score: { walker: 2, culture: 1, active: 1 } },
      { label: "그래서 늘 예약하고 가", score: { mood: 2 } },
    ],
  },
  {
    q: "데이트 중 사진은?",
    options: [
      { label: "인생샷은 필수", score: { dessert: 1, hotplace: 1, night: 1 } },
      { label: "풍경 위주로 가끔", score: { walker: 1, night: 1 } },
      { label: "음식 사진만 열심히", score: { foodie: 2 } },
      { label: "사진보다 그 순간에 집중", score: { active: 1, mood: 1 } },
    ],
  },
  {
    q: "비 오는 날 데이트라면?",
    options: [
      { label: "미술관이나 전시", score: { culture: 2 } },
      { label: "분위기 좋은 바에서 한 잔", score: { mood: 2, night: 1 } },
      { label: "방탈출·공방 같은 실내 체험", score: { active: 2 } },
      { label: "아늑한 카페에서 수다", score: { dessert: 2 } },
    ],
  },
  {
    q: "하루에 가는 장소는?",
    options: [
      { label: "많을수록 좋아, 꽉 채워서", score: { active: 2, hotplace: 1, foodie: 1 } },
      { label: "2~3곳을 여유롭게", score: { walker: 1, mood: 1, dessert: 1 } },
      { label: "한 곳에 오래 머무는 편", score: { culture: 1, night: 1 } },
    ],
  },
  {
    q: "데이트 마무리는?",
    options: [
      { label: "야경 보며 걷기", score: { night: 2, walker: 1 } },
      { label: "와인이나 칵테일 한 잔", score: { mood: 2 } },
      { label: "달달한 디저트로", score: { dessert: 1, hotplace: 1 } },
      { label: "다음 데이트 코스 정하기", score: { active: 1, foodie: 1 } },
    ],
  },
  {
    q: "새로 생긴 곳 vs 검증된 단골?",
    options: [
      { label: "무조건 새로 생긴 곳", score: { hotplace: 2 } },
      { label: "실패 없는 검증된 곳", score: { foodie: 1, mood: 1 } },
      { label: "분위기만 좋으면 어디든", score: { culture: 1, night: 1, walker: 1 } },
    ],
  },
];

/** 고른 답(질문마다 선택지 번호) → 점수가 가장 높은 유형. 동점이면 DATE_TYPES 순서 */
export function scoreTest(answers: number[]): DateTypeId {
  const total = new Map<DateTypeId, number>(DATE_TYPES.map((t) => [t.id, 0]));
  answers.forEach((choice, i) => {
    const option = QUESTIONS[i]?.options[choice];
    for (const [id, pts] of Object.entries(option?.score ?? {})) total.set(id as DateTypeId, (total.get(id as DateTypeId) ?? 0) + (pts ?? 0));
  });
  let best = DATE_TYPES[0].id;
  for (const t of DATE_TYPES) if ((total.get(t.id) ?? 0) > (total.get(best) ?? 0)) best = t.id;
  return best;
}
