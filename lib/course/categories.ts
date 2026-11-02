/** 슬롯 카테고리 정의. keyword는 네이버 지역 검색에서 "지역 힌트 + keyword"로 사용한다 */
export const CATEGORIES = [
  { id: "cafe", label: "카페/디저트", emoji: "☕", keyword: "카페" },
  { id: "food", label: "식당/맛집", emoji: "🍽️", keyword: "맛집" },
  { id: "culture", label: "문화/전시", emoji: "🎨", keyword: "전시" },
  { id: "park", label: "공원/산책", emoji: "🌳", keyword: "공원" },
  { id: "night", label: "야경/전망대", emoji: "🌃", keyword: "전망대" },
  { id: "bar", label: "와인/바", emoji: "🍷", keyword: "와인바" },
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
