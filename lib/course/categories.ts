/** 슬롯 카테고리 정의. keyword는 네이버 지역 검색에서 "지역 힌트 + keyword"로 사용한다 */
export const CATEGORIES = [
  { id: "cafe", label: "카페/디저트", emoji: "☕", keyword: "카페" },
  { id: "food", label: "식당/맛집", emoji: "🍽️", keyword: "맛집" },
  { id: "culture", label: "문화/전시", emoji: "🎨", keyword: "전시" },
  { id: "park", label: "공원/산책", emoji: "🌳", keyword: "공원" },
  { id: "night", label: "야경/전망대", emoji: "🌃", keyword: "전망대" },
  { id: "bar", label: "와인/바", emoji: "🍷", keyword: "와인바" },
  { id: "tour", label: "관광/명소", emoji: "🏞️", keyword: "관광지" },
  { id: "activity", label: "체험/액티비티", emoji: "🎡", keyword: "체험" },
  { id: "stay", label: "숙소", emoji: "🏨", keyword: "숙소" },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  emoji: string;
  keyword: string;
}>;

export type Category = (typeof CATEGORIES)[number];
export type CategoryId = Category["id"];

export function getCategory(id: string | null | undefined): Category | undefined {
  return CATEGORIES.find((c) => c.id === id);
}

export function isCategoryId(id: unknown): id is CategoryId {
  return typeof id === "string" && CATEGORIES.some((c) => c.id === id);
}

/** 네이버 업종 문자열 → 우리 카테고리. 카페·술집이 "음식점"에 묶이지 않도록 구체적인 것부터 검사 */
const CATEGORY_PATTERNS: [CategoryId, RegExp][] = [
  ["stay", /숙박|호텔|펜션|모텔|리조트|게스트하우스|글램핑|캠핑장|한옥스테이/],
  ["cafe", /카페|디저트|베이커리|제과|빙수/],
  ["bar", /술집|와인|칵테일|바\(BAR\)|포차|이자카야|맥주|요리주점/],
  ["culture", /전시|미술관|박물관|갤러리|공연|문화|영화관/],
  ["night", /전망대|야경|타워/],
  ["activity", /체험|공방|테마파크|놀이공원|아쿠아리움|레저|서핑|방탈출|스포츠|케이블카|레일바이크/],
  ["tour", /관광|명소|유적|사적|고궁|한옥마을|전통마을|해변|폭포|계곡|사찰/],
  ["park", /공원|산책|정원|수목원|해수욕장/],
  ["food", /음식점|한식|양식|일식|중식|분식|요리|식당|레스토랑|뷔페|고기|국수|치킨|피자|스테이크/],
];

export function inferCategoryId(categoryText: string | null | undefined): CategoryId | null {
  if (!categoryText) return null;
  return CATEGORY_PATTERNS.find(([, pattern]) => pattern.test(categoryText))?.[0] ?? null;
}

/** 추천 카테고리 우선순위 (코스에서 자주 이어지는 순). 숙소는 직접 고를 때만 */
export const SUGGESTION_ORDER: CategoryId[] = ["food", "cafe", "tour", "culture", "activity", "night", "park", "bar"];
