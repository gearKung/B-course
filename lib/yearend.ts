import "server-only";
import type { Trend } from "@/lib/course/trends";
import type { Place } from "@/lib/course/types";
import { DINNER_KEYWORDS, isDateDinner } from "@/lib/christmas";
import { getSeasonAreas, type SeasonArea, type SeasonConfig } from "@/lib/season";

/**
 * /yearend — 연말·새해 데이트 코스 (12월 31일 저녁 해넘이·카운트다운, 1월 1일 해돋이).
 * 크리스마스 다음으로 12월 중순부터 "연말 데이트", "12월 데이트 코스", "해돋이 명소", "카운트다운" 검색이 몰린다.
 * 동네마다 대표 명소(보신각·롯데월드타워·N서울타워·해수욕장 등)와, 해돋이·해넘이·카운트다운·야경으로 찾은 곳 중
 * 블로그에 연말·새해 이야기가 함께 나온 곳을 싣는다. 찾기·코스 짜기는 크리스마스와 같은 엔진 (lib/season.ts). 하루 한 번 갱신.
 */

export const YEAREND_REVALIDATE = 86400;

/** 명소는 여행·명소 업종(공원·산·전망대·해수욕장·축제 등)과 루프탑·전망대만. 카페·백화점은 크리스마스 페이지에 */
const isSpot = (p: Place) => p.category.startsWith("여행,명소") || /루프탑|전망대/.test(p.category);
/** 해돋이 코스를 짤 수 있는 명소: 산·공원·해변·전망대처럼 해 뜨는 걸 보러 가는 곳 (보신각·빌딩·축제장은 저녁 코스만) */
const MORNING_SPOT = /산|공원|해수욕장|해변|전망대|자연명소|일출|일몰|호수|해안|바다|등대/;
const isMorningSpot = (p: Place) => MORNING_SPOT.test(p.category.split(">").pop() ?? "");

/** 블로그에 연말·새해 데이트 분위기로 나온 레스토랑 */
const DINNER_EVIDENCE: Trend = { keyword: "데이트", label: "데이트", searchTerms: ["기념일", "분위기", "연말", "새해", "송년", "프로포즈"] };

const YEAREND: SeasonConfig = {
  /**
   * 12월 31일·1월 1일에 사람들이 몰리는 동네. landmarks는 해마다 연말 행사·해돋이로 유명한 곳
   * (보신각 제야의 종, 롯데월드타워 카운트다운 불꽃·석촌호수, 한강 해넘이, 남산·응봉산·해수욕장·정동진 해돋이).
   * 보신각은 이름만으로 찾으면 다른 지역 식당이 먼저 나와서 "종로 보신각"으로, 응봉산은 같은 이름의 산이 여러 곳이라 가장 가까운 곳을 쓴다
   */
  areas: [
    { provinceId: "seoul", hotspotId: "jongno", landmarks: [{ placeName: "보신각", label: "보신각", query: "종로 보신각" }] },
    // 롯데월드타워 건물은 업종이 "기업,빌딩"이라, 카운트다운 불꽃을 보러 모이는 앞 광장(월드파크)으로
    {
      provinceId: "seoul",
      hotspotId: "jamsil",
      landmarks: [
        { placeName: "롯데월드타워 월드파크", label: "롯데월드타워 월드파크" },
        { placeName: "석촌호수", label: "석촌호수" },
      ],
    },
    { provinceId: "seoul", hotspotId: "myeongdong", landmarks: [{ placeName: "N서울타워", label: "N서울타워" }] },
    { provinceId: "seoul", hotspotId: "yeouido", landmarks: [{ placeName: "여의도 한강공원", label: "여의도 한강공원" }] },
    { provinceId: "seoul", hotspotId: "seongsu", landmarks: [{ placeName: "응봉산", label: "응봉산" }] },
    { provinceId: "busan", hotspotId: "haeundae", landmarks: [{ placeName: "해운대해수욕장", label: "해운대해수욕장" }] },
    { provinceId: "busan", hotspotId: "gwangalli", landmarks: [{ placeName: "광안리해수욕장", label: "광안리해수욕장" }] },
    // 해돋이 여행지: 시내에서 정동진·경포까지 넓게
    { provinceId: "gangwon", hotspotId: "gangneung", landmarks: [{ placeName: "정동진", label: "정동진" }], radius: 15000 },
  ],
  revalidate: YEAREND_REVALIDATE,
  spotKeywords: ["해돋이", "해넘이", "카운트다운", "새해", "야경", "연말"],
  /** 블로그 글에 장소 이름과 연말·새해 이야기가 함께 나와야 한다 */
  spotEvidence: { keyword: "연말", label: "연말", searchTerms: ["새해", "해돋이", "해넘이", "카운트다운", "제야", "일출", "일몰", "타종"] },
  isSpot,
  spotCandidates: 8,
  spotsPerArea: 4,
  maxCafeSpots: 0,
  dinnerKeywords: DINNER_KEYWORDS,
  dinnerEvidence: DINNER_EVIDENCE,
  isDinner: isDateDinner,
  dinnerPerArea: 4,
  photoSuffix: "새해",
  photoWords: /새해|해돋이|해맞이|일출|해넘이|일몰|노을|카운트다운|불꽃|제야|타종|연말|송년|야경|countdown|sunrise|new ?year|firework/i,
  evening: {
    title: (kw) => `${kw} 연말 데이트 코스`,
    startTime: "15:30",
    cafeSpotMemo: "연말 분위기 카페에서 쉬어 가기",
    lightsMemo: "해 진 뒤 연말 야경 보기",
    // 12월 31일 해 지는 시각: 서울 5시 24분, 부산 5시 27분쯤
    mainMemo: "해 질 녘(5시 20분쯤) 도착해 해넘이·야경 보기",
    dinnerMemo: "연말엔 꼭 미리 예약",
    walkMemo: "식후 야경 산책 · 31일엔 자정 카운트다운까지",
  },
  morning: {
    title: (kw) => `${kw} 새해 해돋이 코스`,
    // 1월 1일 해 뜨는 시각: 서울 7시 47분, 부산 7시 32분, 강릉 7시 40분쯤 → 30~40분 전에 자리 잡기
    startTime: "07:00",
    isMorningSpot,
    spotMemo: "해 뜨기 30분 전쯤 도착해 자리 잡기 (새해 첫 일출 7시 30~50분쯤)",
    cafeMemo: "따뜻한 브런치로 몸 녹이기",
    lunchMemo: "새해 첫 식사 · 1월 1일 영업 여부 꼭 확인",
  },
};

export type YearEndArea = SeasonArea;

/** 연말·새해 페이지에 탭이 있는 동네 (동네 페이지에서 시즌 링크를 걸 때) */
export const YEAREND_AREAS = YEAREND.areas;

export function getYearEndAreas(): Promise<YearEndArea[]> {
  return getSeasonAreas(YEAREND);
}

/** 한국 시간 기준 날짜 */
function kstDate(now: Date) {
  const kst = new Date(now.getTime() + 9 * 3600_000);
  return { month: kst.getUTCMonth() + 1, day: kst.getUTCDate() };
}

/** 12월 ~ 1월 1일: 홈 안내 목록에 연말·새해 페이지를 보여준다 */
export function isYearEndSeason(now = new Date()) {
  const { month, day } = kstDate(now);
  return month === 12 || (month === 1 && day <= 1);
}

/** 12월 26일 ~ 1월 1일: 크리스마스가 지나면 홈 배너를 연말·새해 페이지로 바꾼다 */
export function isAfterChristmas(now = new Date()) {
  const { month, day } = kstDate(now);
  return (month === 12 && day >= 26) || (month === 1 && day <= 1);
}
