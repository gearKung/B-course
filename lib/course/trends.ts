import type { CategoryId } from "./categories";

/**
 * "🔥 요즘 뜨는" 탭에 쓰는 트렌드 목록 (운영자가 직접 관리).
 * 네이버는 "지금 사람이 몰리는 곳" 목록을 API로 주지 않아서, 유행하는 브랜드·메뉴를 여기 적어두면
 * 선택한 지역 근처에서 해당 매장을 찾아 보여준다. 위에 있을수록 먼저 노출된다.
 *
 * - keyword: 네이버 지역 검색어 ("성수 한정선"처럼 지역명과 함께 검색)
 * - match: 매장 이름에 꼭 들어가야 하는 브랜드명. 없으면 categoryId 업종이면 통과 (메뉴 유행처럼 여러 가게가 파는 경우)
 */
export type Trend = {
  keyword: string;
  label: string;
  match?: string;
  categoryId: CategoryId;
};

export const TRENDS: Trend[] = [
  { keyword: "한정선", label: "과일 찹쌀떡 오픈런", match: "한정선", categoryId: "cafe" },
  { keyword: "고디바", label: "고디바 디저트", match: "고디바", categoryId: "cafe" },
  { keyword: "버터떡", label: "버터떡 맛집", categoryId: "cafe" },
  { keyword: "두쫀쿠", label: "두바이 쫀득 쿠키", categoryId: "cafe" },
];
