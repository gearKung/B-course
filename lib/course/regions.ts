import type { LatLng } from "./types";

export type Hotspot = LatLng & {
  id: string;
  name: string;
  /**
   * 동네 가이드·인기 장소를 찾는 반경(m). 없으면 5km.
   * 시 전체를 다니는 곳(영종도·남양주·양평 등)은 넓게, 다른 동네와 붙어 있는 서울 골목(서촌·문래·가로수길)은 좁게
   */
  radius?: number;
};

export type Province = LatLng & {
  id: string;
  name: string;
  hotspots: Hotspot[];
};

/** 1단계 광역시/도 → 2단계 핫스팟/권역. 좌표는 검색 기준점(대략적 중심) */
export const PROVINCES: Province[] = [
  {
    id: "seoul",
    name: "서울",
    lat: 37.5665,
    lng: 126.978,
    hotspots: [
      { id: "yeouido", name: "여의도·영등포", lat: 37.5219, lng: 126.9245 },
      { id: "hongdae", name: "홍대·연남", lat: 37.5563, lng: 126.9226 },
      { id: "gangnam", name: "강남·서초", lat: 37.4979, lng: 127.0276 },
      { id: "seongsu", name: "성수·서울숲", lat: 37.5446, lng: 127.0559 },
      { id: "jongno", name: "종로·을지로", lat: 37.5663, lng: 126.9819 },
      { id: "myeongdong", name: "명동·남산", lat: 37.5636, lng: 126.9869 },
      { id: "itaewon", name: "이태원·한남", lat: 37.5347, lng: 126.9945 },
      { id: "jamsil", name: "잠실·송파", lat: 37.5133, lng: 127.1001 },
      // 친구끼리 많이 만나는 역세권 (중간 지점 찾기 후보도 겸한다)
      { id: "sinchon", name: "신촌·이대", lat: 37.5559, lng: 126.9396 },
      { id: "konkuk", name: "건대입구", lat: 37.5404, lng: 127.0692 },
      { id: "wangsimni", name: "왕십리", lat: 37.5612, lng: 127.0371 },
      { id: "daehakro", name: "대학로·혜화", lat: 37.5822, lng: 127.0019 },
      { id: "yongsan", name: "용산·용리단길", lat: 37.5313, lng: 126.9707 },
      { id: "express", name: "고속터미널·반포", lat: 37.5049, lng: 127.0049 },
      { id: "sadang", name: "사당·방배", lat: 37.4765, lng: 126.9816 },
      { id: "sillim", name: "신림·샤로수길", lat: 37.4826, lng: 126.9412 },
      { id: "nowon", name: "노원", lat: 37.6551, lng: 127.0613 },
      { id: "magok", name: "마곡·발산", lat: 37.5602, lng: 126.8302 },
      { id: "mokdong", name: "목동", lat: 37.5262, lng: 126.8751 },
      // 2026-11 데이터랩 "OO 데이트(코스)" 검색량으로 추가 (행궁동 = 100일 때 서촌 58, 문래 45, 가로수길 47)
      { id: "seochon", name: "서촌", lat: 37.5795, lng: 126.971, radius: 3000 },
      { id: "mullae", name: "문래", lat: 37.5168, lng: 126.8956, radius: 3000 },
      { id: "garosu", name: "가로수길·신사", lat: 37.5205, lng: 127.023, radius: 3000 },
    ],
  },
  {
    id: "gyeonggi",
    name: "경기",
    lat: 37.2752,
    lng: 127.0095,
    hotspots: [
      { id: "pangyo", name: "판교·정자", lat: 37.3948, lng: 127.1112 },
      { id: "suwon", name: "수원 행궁동", lat: 37.2828, lng: 127.0143 },
      { id: "gwanggyo", name: "광교", lat: 37.2856, lng: 127.0571 },
      { id: "ilsan", name: "일산", lat: 37.6595, lng: 126.7733 },
      { id: "hanam", name: "하남 미사", lat: 37.5453, lng: 127.2239 },
      { id: "gapyeong", name: "가평", lat: 37.8315, lng: 127.5105 },
      { id: "paju", name: "파주", lat: 37.7599, lng: 126.7802 },
      { id: "yongin", name: "용인", lat: 37.2411, lng: 127.1776 },
      { id: "bucheon", name: "부천", lat: 37.4842, lng: 126.7828 },
      { id: "beomgye", name: "안양 범계", lat: 37.3896, lng: 126.9508 },
      { id: "uijeongbu", name: "의정부", lat: 37.7385, lng: 127.0459 },
      // 2026-11 데이터랩 검색량으로 추가 (행궁동 = 100일 때 평택 37, 동탄 34, 남양주 31, 김포 26, 안산 22, 이천 16, 양평 12, 포천 11, 광명 10)
      { id: "pyeongtaek", name: "평택", lat: 36.9916, lng: 127.0858, radius: 8000 },
      { id: "dongtan", name: "동탄", lat: 37.2003, lng: 127.0957, radius: 6000 },
      { id: "namyangju", name: "남양주", lat: 37.6, lng: 127.25, radius: 12000 },
      { id: "gimpo", name: "김포", lat: 37.643, lng: 126.665, radius: 10000 },
      { id: "ansan", name: "안산", lat: 37.3165, lng: 126.8385, radius: 8000 },
      { id: "icheon", name: "이천", lat: 37.272, lng: 127.435, radius: 10000 },
      { id: "yangpyeong", name: "양평", lat: 37.51, lng: 127.42, radius: 12000 },
      { id: "pocheon", name: "포천", lat: 37.93, lng: 127.24, radius: 12000 },
      { id: "gwangmyeong", name: "광명", lat: 37.445, lng: 126.87, radius: 6000 },
    ],
  },
  {
    id: "incheon",
    name: "인천",
    lat: 37.4563,
    lng: 126.7052,
    hotspots: [
      { id: "songdo", name: "송도 센트럴파크", lat: 37.3925, lng: 126.6392 },
      { id: "wolmido", name: "월미도·차이나타운", lat: 37.4757, lng: 126.6176 },
      { id: "bupyeong", name: "부평", lat: 37.4895, lng: 126.7245 },
      { id: "ganghwa", name: "강화", lat: 37.7466, lng: 126.488 },
      // 2026-11 데이터랩 검색량으로 추가 (영종도 31, 청라 13, 구월동 13)
      { id: "yeongjong", name: "영종도", lat: 37.465, lng: 126.45, radius: 10000 },
      { id: "cheongna", name: "청라", lat: 37.535, lng: 126.646 },
      { id: "guwol", name: "구월동", lat: 37.45, lng: 126.703 },
    ],
  },
  {
    id: "gangwon",
    name: "강원",
    lat: 37.8228,
    lng: 128.1555,
    hotspots: [
      { id: "gangneung", name: "강릉", lat: 37.7519, lng: 128.8761 },
      { id: "sokcho", name: "속초", lat: 38.207, lng: 128.5918 },
      { id: "yangyang", name: "양양", lat: 38.0754, lng: 128.619 },
      { id: "chuncheon", name: "춘천", lat: 37.8813, lng: 127.7298 },
      { id: "pyeongchang", name: "평창", lat: 37.3705, lng: 128.39 },
      { id: "wonju", name: "원주", lat: 37.3422, lng: 127.9202 },
    ],
  },
  {
    id: "busan",
    name: "부산",
    lat: 35.1796,
    lng: 129.0756,
    hotspots: [
      { id: "haeundae", name: "해운대", lat: 35.1587, lng: 129.1604 },
      { id: "gwangalli", name: "광안리", lat: 35.1532, lng: 129.1187 },
      { id: "seomyeon", name: "서면", lat: 35.1578, lng: 129.06 },
      { id: "nampo", name: "남포·자갈치", lat: 35.0977, lng: 129.0285 },
      { id: "gijang", name: "기장", lat: 35.2445, lng: 129.2222 },
    ],
  },
  {
    id: "jeju",
    name: "제주",
    lat: 33.4996,
    lng: 126.5312,
    hotspots: [
      { id: "jejusi", name: "제주시", lat: 33.4996, lng: 126.5312 },
      { id: "aewol", name: "애월", lat: 33.4626, lng: 126.331 },
      { id: "seongsan", name: "성산", lat: 33.4588, lng: 126.9425 },
      { id: "jungmun", name: "중문", lat: 33.2506, lng: 126.4127 },
      { id: "seogwipo", name: "서귀포", lat: 33.2541, lng: 126.56 },
    ],
  },
  {
    id: "daegu",
    name: "대구",
    lat: 35.8714,
    lng: 128.6014,
    hotspots: [
      { id: "dongseongro", name: "동성로", lat: 35.869, lng: 128.5951 },
      { id: "suseongmot", name: "수성못", lat: 35.8285, lng: 128.6176 },
    ],
  },
  {
    id: "daejeon",
    name: "대전",
    lat: 36.3504,
    lng: 127.3845,
    hotspots: [
      { id: "dunsan", name: "둔산", lat: 36.3515, lng: 127.3786 },
      { id: "eunhaeng", name: "은행동·성심당", lat: 36.3286, lng: 127.428 },
    ],
  },
  {
    id: "gwangju",
    name: "광주",
    lat: 35.1595,
    lng: 126.8526,
    hotspots: [{ id: "chungjang", name: "충장로·동명동", lat: 35.149, lng: 126.9166 }],
  },
  {
    id: "ulsan",
    name: "울산",
    lat: 35.5384,
    lng: 129.3114,
    hotspots: [
      { id: "samsan", name: "삼산동", lat: 35.5389, lng: 129.3375 },
      { id: "daewangam", name: "대왕암공원", lat: 35.492, lng: 129.436 },
      { id: "ganjeolgot", name: "간절곶", lat: 35.359, lng: 129.36 },
    ],
  },
  {
    id: "sejong",
    name: "세종",
    lat: 36.48,
    lng: 127.289,
    hotspots: [{ id: "sejong-lake", name: "세종 호수공원", lat: 36.4985, lng: 127.27 }],
  },
  {
    id: "chungbuk",
    name: "충북",
    lat: 36.6357,
    lng: 127.4917,
    hotspots: [
      { id: "cheongju", name: "청주", lat: 36.6424, lng: 127.489 },
      { id: "chungju", name: "충주", lat: 36.991, lng: 127.9259 },
      { id: "danyang", name: "단양", lat: 36.9846, lng: 128.3655 },
      { id: "jecheon", name: "제천", lat: 37.1326, lng: 128.191 },
    ],
  },
  {
    id: "chungnam",
    name: "충남",
    lat: 36.6588,
    lng: 126.6728,
    hotspots: [
      { id: "cheonan", name: "천안", lat: 36.8151, lng: 127.1139 },
      { id: "asan", name: "아산", lat: 36.7898, lng: 127.0019 },
      { id: "gongju", name: "공주", lat: 36.4466, lng: 127.119 },
      { id: "buyeo", name: "부여", lat: 36.2757, lng: 126.9098 },
      { id: "taean", name: "태안", lat: 36.7456, lng: 126.298 },
      { id: "boryeong", name: "보령 대천", lat: 36.3333, lng: 126.6128 },
    ],
  },
  {
    id: "jeonbuk",
    name: "전북",
    lat: 35.8203,
    lng: 127.1088,
    hotspots: [
      { id: "jeonju", name: "전주 한옥마을", lat: 35.815, lng: 127.153 },
      { id: "gunsan", name: "군산", lat: 35.9676, lng: 126.7366 },
      { id: "namwon", name: "남원", lat: 35.4164, lng: 127.3904 },
      { id: "buan", name: "부안", lat: 35.7317, lng: 126.733 },
      // 2026-11 데이터랩 검색량으로 추가 (익산 14)
      { id: "iksan", name: "익산", lat: 35.9483, lng: 126.9577, radius: 10000 },
    ],
  },
  {
    id: "jeonnam",
    name: "전남",
    lat: 34.8161,
    lng: 126.4629,
    hotspots: [
      { id: "yeosu", name: "여수", lat: 34.7604, lng: 127.6622 },
      { id: "suncheon", name: "순천", lat: 34.9507, lng: 127.4872 },
      { id: "mokpo", name: "목포", lat: 34.8118, lng: 126.3922 },
      { id: "damyang", name: "담양", lat: 35.3211, lng: 126.9882 },
    ],
  },
  {
    id: "gyeongbuk",
    name: "경북",
    lat: 36.576,
    lng: 128.5056,
    hotspots: [
      { id: "gyeongju", name: "경주", lat: 35.8562, lng: 129.2247 },
      { id: "andong", name: "안동", lat: 36.5684, lng: 128.7294 },
      { id: "pohang", name: "포항", lat: 36.019, lng: 129.3435 },
      // 2026-11 데이터랩 검색량으로 추가 (구미 19)
      { id: "gumi", name: "구미", lat: 36.1195, lng: 128.3446, radius: 8000 },
    ],
  },
  {
    id: "gyeongnam",
    name: "경남",
    lat: 35.2383,
    lng: 128.6924,
    hotspots: [
      { id: "changwon", name: "창원", lat: 35.228, lng: 128.6811 },
      { id: "tongyeong", name: "통영", lat: 34.8544, lng: 128.4331 },
      { id: "geoje", name: "거제", lat: 34.8806, lng: 128.6211 },
      { id: "namhae", name: "남해", lat: 34.8375, lng: 127.8925 },
      { id: "jinju", name: "진주", lat: 35.18, lng: 128.1076 },
      // 2026-11 데이터랩 검색량으로 추가 (김해 20, 양산 14)
      { id: "gimhae", name: "김해", lat: 35.222, lng: 128.87, radius: 8000 },
      { id: "yangsan", name: "양산", lat: 35.335, lng: 129.037, radius: 8000 },
    ],
  },
];

/** 주소 첫 단어로 시·도 판별 ("서울특별시"/"서울", "경상남도"/"경남" 등 표기 차이 포함) */
const PROVINCE_ADDRESS: Record<string, RegExp> = {
  seoul: /^서울/,
  gyeonggi: /^경기/,
  incheon: /^인천/,
  gangwon: /^강원/,
  busan: /^부산/,
  jeju: /^제주/,
  daegu: /^대구/,
  daejeon: /^대전/,
  gwangju: /^광주/,
  ulsan: /^울산/,
  sejong: /^세종/,
  chungbuk: /^(충북|충청북)/,
  chungnam: /^(충남|충청남)/,
  jeonbuk: /^(전북|전라북)/,
  jeonnam: /^(전남|전라남)/,
  gyeongbuk: /^(경북|경상북)/,
  gyeongnam: /^(경남|경상남)/,
};

/** 주소가 선택한 시·도에 속하는지. 모르는 시·도 id면 통과 */
export function isInProvince(provinceId: string, address: string) {
  return PROVINCE_ADDRESS[provinceId]?.test(address.trim()) ?? true;
}

/** 현재 지역 선택의 검색 기준점 (핫스팟 > 광역시/도 순) */
export function resolveRegionCenter(provinceId: string, hotspotId: string | null): Hotspot | Province {
  const province = PROVINCES.find((p) => p.id === provinceId) ?? PROVINCES[0];
  const hotspot = province.hotspots.find((h) => h.id === hotspotId);
  return hotspot ?? province;
}

/**
 * 고를 곳이 고민될 때 "아무 데나": 그 시·도의 동네 중 하나를 무작위로 (지금 동네는 빼고).
 * 시·도 전체로 코스를 짜면 장소끼리 너무 멀어서, 지역은 꼭 동네까지 고르게 했다
 */
export function randomHotspot(provinceId: string, exceptId: string | null = null, random = Math.random) {
  const province = PROVINCES.find((p) => p.id === provinceId) ?? PROVINCES[0];
  const pool = province.hotspots.filter((h) => h.id !== exceptId);
  const hotspot = pool[Math.floor(random() * pool.length)] ?? province.hotspots[0];
  return { provinceId: province.id, hotspotId: hotspot.id };
}
