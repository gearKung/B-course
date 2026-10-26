/**
 * 슬롯 카테고리 정의.
 * kakaoCode가 있으면 카카오 로컬 "카테고리 검색"을, 없으면 keyword로 "키워드 검색"을 사용한다.
 */
export const CATEGORIES = [
  { id: "cafe", label: "카페/디저트", emoji: "☕", kakaoCode: "CE7" },
  { id: "food", label: "식당/맛집", emoji: "🍽️", kakaoCode: "FD6" },
  { id: "culture", label: "문화/전시", emoji: "🎨", kakaoCode: "CT1" },
  { id: "park", label: "공원/산책", emoji: "🌳", keyword: "공원" },
  { id: "night", label: "야경/전망대", emoji: "🌃", keyword: "전망대" },
  { id: "bar", label: "와인/바", emoji: "🍷", keyword: "와인바" },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  emoji: string;
  kakaoCode?: string;
  keyword?: string;
}>;

export type Category = (typeof CATEGORIES)[number];
export type CategoryId = Category["id"];

export function getCategory(id: string | null | undefined): Category | undefined {
  return CATEGORIES.find((c) => c.id === id);
}

export function isCategoryId(id: unknown): id is CategoryId {
  return typeof id === "string" && CATEGORIES.some((c) => c.id === id);
}
