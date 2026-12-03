import type { CategoryId } from "./categories";

/**
 * "🔥 요즘 뜨는" 탭의 트렌드 후보 (운영자가 관리).
 *
 * 네이버는 "지금 뜨는 키워드" 목록을 API로 주지 않는다. 그래서 후보는 여기 적어 두고,
 * 매일 네이버 데이터랩 검색어 트렌드로 각 후보의 최근 3일 검색량이 지난 3주 같은 요일보다 얼마나 늘었는지 계산해
 * 많이 오른 순으로 TRENDING_SLOTS개만 보여준다 (lib/trend-ranking.ts).
 * 데이터랩을 못 쓰는 동안에는 이 목록 순서대로 보여준다.
 *
 * - keyword: 네이버 지역 검색어 ("성수 한정선"처럼 지역명과 함께 검색)
 * - searchTerms: 데이터랩에서 검색량을 합산할 검색어들 (없으면 keyword). 줄임말·정식 명칭을 함께 적으면 정확해진다
 * - match: 매장 이름에 꼭 들어가야 하는 브랜드명. 없으면 categoryId 업종이면 통과 (메뉴 유행처럼 여러 가게가 파는 경우)
 *
 * 새 유행이 보이면 후보에 추가만 하면 된다. 검색량이 안 오르는 후보는 자동으로 뒤로 밀린다.
 */
export type Trend = {
  keyword: string;
  label: string;
  searchTerms?: string[];
  match?: string;
  /** 없으면(블로그에서 자동으로 찾은 후보) 이름에 키워드가 들어간 가게나 카페·식당·바 업종이면 통과 */
  categoryId?: CategoryId;
  /** manual: 아래 TRENDS에 적은 후보 / blog: 최신 블로그 글에서 자동으로 찾은 후보 (lib/trend-discovery.ts) */
  source?: "manual" | "blog";
};

/** 순위 계산 결과. growth: 최근 3일 ÷ 지난 3주 같은 요일 평균 검색량 (1.5 = 50% 증가). 계산 못 했으면 null */
export type RankedTrend = Trend & { growth: number | null; /** 기준어 대비 검색량 (lib/trend-ranking.ts) */ level?: number };

/**
 * 자동 수집에서 제외할 단어 (이 단어가 들어간 말도 함께 빠진다: "마라탕" → "로제마라탕"). 블로그에서 자주 나오지만 유행 키워드가 아닌 말이 "요즘 뜨는"에 걸리면 여기 추가한다.
 * (/api/trends 에서 오늘 뽑힌 후보와 점수를 볼 수 있다)
 */
export const EXCLUDED_TREND_TERMS: string[] = ["마라탕", "딸기뷔페"];

/**
 * "요즘 뜨는" 탭에 한 번에 싣는 트렌드 수 (트렌드 1개당 지역 검색 2회 + 메뉴 유행은 블로그 근거 확인 최대 5회).
 * 7 → 9 (11/29): 서울 전체도 9~12곳뿐이라 다른 탭(24~48곳)보다 빈약해서. 꾸준한 브랜드 3자리 + 뜨는 메뉴 6자리
 */
export const TRENDING_SLOTS = 9;

export const TRENDS: Trend[] = [
  { keyword: "한정선", label: "과일 찹쌀떡 오픈런", match: "한정선", categoryId: "cafe" },
  { keyword: "고디바", label: "고디바 디저트", match: "고디바", categoryId: "cafe" },
  // 샌드위치 오픈런 (청계천·북성수·여의도·신세계 강남). 검색량이 "버터떡"보다 많다 (2026-11 데이터랩)
  { keyword: "파작", label: "파작 샌드위치 오픈런", match: "파작", categoryId: "food" },
  { keyword: "버터떡", label: "버터떡 맛집", categoryId: "cafe" },
  { keyword: "두쫀쿠", label: "두바이 쫀득 쿠키", searchTerms: ["두쫀쿠", "두바이쫀득쿠키"], categoryId: "cafe" },
  { keyword: "소금빵", label: "소금빵 맛집", categoryId: "cafe" },
  { keyword: "베이글", label: "베이글 맛집", categoryId: "cafe" },
  { keyword: "빙수", label: "빙수 맛집", categoryId: "cafe" },
  // 겨울~봄 딸기 철. 검색량이 오르는 시기에만 앞으로 올라온다
  { keyword: "딸기 디저트", label: "딸기 디저트", searchTerms: ["딸기디저트", "딸기케이크", "딸기타르트"], categoryId: "cafe" },
  { keyword: "오마카세", label: "오마카세", categoryId: "food" },
];
