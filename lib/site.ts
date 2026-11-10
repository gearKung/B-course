export const SITE_NAME = "B - Course";
/** 운영자 문의 이메일 (소개·개인정보처리방침·이용약관·하단에 표시) */
export const CONTACT_EMAIL = "wan0529k@gmail.com";
/**
 * 검색 결과에 보이는 홈 제목. 사람들이 실제로 검색하는 말(데이트 코스 추천, 가볼만한곳, 글램핑)을 앞에 둔다.
 * (네이버 데이터랩 기준 "서울 가볼만한곳" > "가평 글램핑" > "데이트 코스" 순으로 검색이 많다)
 */
export const SITE_TITLE = "데이트 코스 추천 · 가볼만한곳 · 글램핑 1박 2일 코스 짜기 | B - Course";
export const SITE_DESCRIPTION =
  "서울 데이트 코스와 가볼만한곳, 가평·포천 글램핑 1박 2일까지. 가고 싶은 곳 하나만 정하면 근처 맛집·카페로 앞뒤 코스와 시간표를 짜 주고, 링크 하나로 일행에게 공유해요.";
/** 검색엔진용 대표 검색어 */
export const SITE_KEYWORDS = [
  "데이트 코스",
  "데이트 코스 추천",
  "서울 데이트 코스",
  "서울 가볼만한곳",
  "가볼만한곳",
  "글램핑",
  "경기도 글램핑",
  "가평 글램핑",
  "애견동반 글램핑",
  "실내 데이트",
  "약속 장소",
  "코스 짜기",
];

/**
 * 링크 미리보기 이미지 (app/og/route.tsx). query: { c: 공유 코스 } 또는 { region: "seoul.seongsu" }.
 * openGraph.images에 넣으면 metadataBase(SITE_URL) 기준 절대 주소가 된다.
 */
export function ogImage(query?: Record<string, string>) {
  const qs = query ? `?${new URLSearchParams(query)}` : "";
  return { url: `/og${qs}`, width: 1200, height: 630, alt: SITE_NAME };
}

/** 배포 도메인. NEXT_PUBLIC_SITE_URL(예: https://www.bcourse.co.kr) > Vercel 프로덕션 도메인 > 로컬 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")
).replace(/\/+$/, "");
