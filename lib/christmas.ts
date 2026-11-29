import "server-only";
import type { Trend } from "@/lib/course/trends";
import type { Place } from "@/lib/course/types";
import { CAFE_CATEGORY, getSeasonAreas, type SeasonArea, type SeasonConfig } from "@/lib/season";

/**
 * /christmas — 크리스마스 데이트 코스.
 * 11월 중순부터 "크리스마스 데이트 코스" 검색이 크게 늘어 미리 수집되도록 페이지를 둔다.
 * 동네마다 크리스마스·빛축제·크리스마스 마켓·백화점·크리스마스 카페로 찾은 곳 중 블로그에 "크리스마스"와 함께 나온 곳만 싣고,
 * 근처 기념일 레스토랑(파인다이닝·호텔·이탈리안 등)을 함께 보여준다. 하루 한 번 갱신. 찾기·코스 짜기는 lib/season.ts
 */

export const CHRISTMAS_REVALIDATE = 86400;

/** 데이트로 갈 만한 업종만 (축제·팝업·백화점·호텔·공원·거리·호수·카페 등) */
const SPOT_CATEGORY = /축제|행사|팝업|백화점|쇼핑몰|복합쇼핑|아울렛|호텔|공원|광장|거리|관광|명소|테마파크|전시|카페|디저트|베이커리|타워|전망|호수/;
/**
 * 이름·업종에 크리스마스가 있어도 데이트 장소가 아닌 곳.
 * 박람회(크리스마스 서울펫쇼), 백화점 부속시설(유아휴게실·라운지), 옥외광고 회사 등도 뺀다
 */
const NOT_A_SPOT = /조명|디스플레이|기업|조경|꽃집|꽃배달|패션|도매|인테리어|소품|생활용품|제조|박람회|부속시설|광고|마케팅|주류/;
/** 팝업은 이름부터 크리스마스 행사인 곳만 (핫도그·와인 같은 음식 팝업이 블로그에 "크리스마스"와 함께 나와 섞였다) */
const XMAS_EVENT_NAME = /크리스마스|홀리데이|산타|윈터|트리|마켓|xmas|christmas|holiday/i;
/**
 * 상호에 "크리스마스"가 붙은 카페(크리스마스빈·에브리데이크리스마스·메리크리스마스).
 * 일 년 내내 같은 이름이라 장식 명소라는 근거가 못 되는데, 이름에 "크리스마스"가 있어 블로그 근거 확인도 그냥 통과한다
 * ("로스터리 엔오알엠 in 크리스마스"처럼 "크리스마스"가 따로 떨어진 시즌 행사 이름은 남긴다)
 */
const isChristmasNamedCafe = (p: Place) =>
  CAFE_CATEGORY.test(p.category) && p.name.split(/\s+/).some((w) => w !== "크리스마스" && w.includes("크리스마스"));
/**
 * 백화점·몰 안의 가게(헌터 롯데월드몰, 키네틱그라운드 롯데백화점 잠실점)도 업종이 "백화점"으로 나온다.
 * 이름 첫 낱말이 백화점·몰 이름인 곳만 건물 자체(장식 명소)로 본다
 */
const STORE_NAME = /백화점|몰|플라자|아울렛|타운|스퀘어|스타필드|더현대|갤러리아/;
const isShopInsideMall = (p: Place) => /백화점|쇼핑몰|아울렛/.test(p.category) && !STORE_NAME.test(p.name.split(/\s+/)[0]);
/**
 * 업종이 빵집·팝업이어도 다른 명소 안의 가게면 뺀다: 첫 낱말은 가게 이름인데 뒤에 백화점·몰·타운 이름이 붙은 곳
 * ("옵스 롯데백화점 부산본점" 빵집, "크레페허브 롯데타운 크리스마스 마켓 팝업" 마켓 안 노점 — 11/29 페이지 점검에서 발견).
 * 앞의 연도("2026 롯데타운 크리스마스 마켓")는 빼고 본다
 */
const isInsideAnotherPlace = (p: Place) => {
  const words = p.name.split(/\s+/).filter((w) => !/^\d{4}$/.test(w));
  return words.length > 1 && !STORE_NAME.test(words[0]) && words.slice(1).some((w) => STORE_NAME.test(w));
};
const isSpot = (p: Place) =>
  SPOT_CATEGORY.test(p.category) &&
  !NOT_A_SPOT.test(p.category) &&
  !(p.category.includes("팝업") && !XMAS_EVENT_NAME.test(p.name)) &&
  !isChristmasNamedCafe(p) &&
  !isShopInsideMall(p) &&
  !isInsideAnotherPlace(p);

/**
 * 저녁: "맛집"으로 찾으면 리뷰 많은 칼국수·돈가스·햄버거가 나와서,
 * 기념일에 실제로 가는 레스토랑(파인다이닝·호텔·이탈리안·한정식 등)을 찾는 말로 검색한다 (연말 페이지도 같이 쓴다)
 */
export const DINNER_KEYWORDS = ["파인다이닝", "분위기 좋은 레스토랑", "기념일 레스토랑", "호텔 레스토랑", "이탈리안", "오마카세"];
const DINNER_CATEGORY = /양식|이탈리아|프랑스|스페인|스테이크|파인다이닝|한정식|오마카세|일식당|초밥|중식당|뷔페|레스토랑|소고기구이|다이닝|와인|퓨전/;
const NOT_DINNER = /패스트푸드|햄버거|분식|칼국수|국수|돈가스|토스트|패밀리레스토랑|피자|치킨|카페|술집|요리주점|포장마차/;
export const isDateDinner = (p: Place) => DINNER_CATEGORY.test(p.category) && !NOT_DINNER.test(p.category);
/** 블로그에 데이트·기념일 분위기로 나온 곳만 */
const DINNER_EVIDENCE: Trend = { keyword: "데이트", label: "데이트", searchTerms: ["기념일", "분위기", "크리스마스", "연말", "프로포즈"] };

const CHRISTMAS: SeasonConfig = {
  /**
   * 크리스마스에 사람들이 많이 찾는 동네 (지역 페이지 핫스팟 id).
   * landmarks: "동네 + 크리스마스" 검색으로는 안 나오는 대표 명소 (명동성당은 "천주교 서울대교구 주교좌명동대성당"으로 등록돼 있다).
   * 명동은 청계천 축제·롯데 본점이 종로·을지로 쪽에 더 가까워 그쪽 탭으로 가므로 명동성당을 따로 넣는다
   */
  areas: [
    { provinceId: "seoul", hotspotId: "myeongdong", landmarks: [{ placeName: "천주교 서울대교구 주교좌명동대성당", label: "명동성당" }] },
    { provinceId: "seoul", hotspotId: "jongno" },
    { provinceId: "seoul", hotspotId: "jamsil", landmarks: [{ placeName: "석촌호수", label: "석촌호수" }] },
    { provinceId: "seoul", hotspotId: "yeouido" },
    { provinceId: "seoul", hotspotId: "seongsu" },
    // 코엑스 별마당 도서관 대형 트리: 해마다 강남 대표 트리인데 "강남 크리스마스" 검색엔 백화점만 나와 이름으로 넣는다 (업종은 "도서관")
    { provinceId: "seoul", hotspotId: "gangnam", landmarks: [{ placeName: "별마당 도서관", label: "코엑스 별마당 도서관" }] },
    { provinceId: "busan", hotspotId: "haeundae" },
    { provinceId: "busan", hotspotId: "seomyeon" },
  ],
  revalidate: CHRISTMAS_REVALIDATE,
  /**
   * 지역 검색어. "크리스마스 트리"만으로는 조명 가게·조경 업체가 주로 나와서,
   * 해마다 장식으로 유명한 백화점·축제·카페를 찾는 말을 함께 쓰고 블로그 근거로 거른다
   */
  spotKeywords: ["크리스마스", "빛축제", "크리스마스 마켓", "백화점", "크리스마스 카페"],
  /**
   * 명소 근거: 블로그 글에 장소 이름과 "크리스마스"가 함께 나와야 한다.
   * (예전엔 "트리"도 받아서 "페이스트리"·"스트리트" 같은 말에 걸렸다 — 페이지 설명과 다르게)
   */
  spotEvidence: { keyword: "크리스마스", label: "크리스마스" },
  isSpot,
  spotCandidates: 8,
  spotsPerArea: 4,
  maxCafeSpots: 1,
  dinnerKeywords: DINNER_KEYWORDS,
  dinnerEvidence: DINNER_EVIDENCE,
  isDinner: isDateDinner,
  dinnerPerArea: 4,
  photoSuffix: "크리스마스",
  photoWords: /크리스마스|트리|일루미네이션|빛\s?축제|축제|페스티벌|점등|조명|불빛|장식|산타|성탄|연말|홀리데이|파사드|마켓|christmas|xmas|holiday/i,
  evening: {
    title: (kw) => `${kw} 크리스마스 데이트 코스`,
    startTime: "15:30",
    cafeSpotMemo: "크리스마스 장식 보며 쉬어 가기",
    lightsMemo: "해가 진 뒤 조명이 켜진 모습이 예뻐요",
    mainMemo: "해 질 무렵 도착해 조명이 켜지는 모습까지 보기",
    dinnerMemo: "크리스마스엔 꼭 미리 예약",
    walkMemo: "식후 조명 보며 산책",
  },
};

export type ChristmasArea = SeasonArea;

/** 크리스마스 페이지에 탭이 있는 동네 (동네 페이지에서 시즌 링크를 걸 때) */
export const CHRISTMAS_AREAS = CHRISTMAS.areas;

export function getChristmasAreas(): Promise<ChristmasArea[]> {
  return getSeasonAreas(CHRISTMAS);
}

/** 11월~12월에만 홈에서 크게 보여준다 */
export function isChristmasSeason(now = new Date()) {
  // 서버(Vercel)는 세계 표준시라 한국 시간(+9시간)으로 바꿔 달을 본다
  const month = new Date(now.getTime() + 9 * 3600_000).getUTCMonth() + 1;
  return month === 11 || month === 12;
}
