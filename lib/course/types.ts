import type { CategoryId } from "./categories";

export type LatLng = {
  lat: number;
  lng: number;
};

export type Place = LatLng & {
  id: string;
  name: string;
  /** 원본 카테고리 문자열 (예: "음식점 > 카페") */
  category: string;
  address: string;
  /** 기준점으로부터의 거리(m). 검색/추천 목록에서만 채워짐 */
  distance?: number;
  /** 두 장소 사이에 넣을 때, 들르면 직행보다 늘어나는 거리(m). "사이에 추가" 추천에서만 채워짐 */
  detour?: number;
  /** 홈페이지 등 대표 링크. 키워드 검색 결과에서만 채워짐 */
  link?: string;
  /** 추천 이유 표시 (예: "🔥 과일 찹쌀떡 오픈런"). 요즘 뜨는 곳 목록에서만 채워짐 */
  badge?: string;
  /** 요즘 뜨는 메뉴("딸기 디저트", "소금빵"). 있으면 카드 사진도 그 메뉴 사진을 먼저 찾는다 */
  trendKeyword?: string;
  /** 최근 30일 블로그 후기 수 (100이면 100개 이상). 인기 장소 목록에서만 채워짐 */
  recentPosts?: number;
  /** 전체 후기는 적은데 대부분 최근 글인 곳 = 새로 생긴(뜨는) 곳 */
  isNewHot?: boolean;
  /** 최근 한 달 네이버 검색량이 같은 목록에서 상위권인 곳 (홈 인기 장소에서만) */
  searchHot?: boolean;
};

export type PlacePhoto = {
  thumbnail: string;
  /** 원본 이미지 URL (외부 사이트라 로드 실패 시 thumbnail로 대체) */
  url: string;
};

export type PlaceReview = {
  title: string;
  snippet: string;
  url: string;
  author: string;
  /** YYYY.MM.DD */
  date: string;
};

/** 주변 추천의 기준점. area는 네이버 지역 검색어에 붙일 주소/지역명 */
export type SearchOrigin = LatLng & {
  name: string;
  area: string;
};

/** 코스의 한 칸. place가 null이면 아직 장소를 고르지 않은 빈 슬롯(템플릿/공유 링크에서 생성) */
export type CourseStop = {
  key: string;
  place: Place | null;
  categoryId: CategoryId | null;
  memo: string;
  /** Plan B 후보: 웨이팅·만석이거나 아직 못 정했을 때 바로 바꿔 갈 곳 (최대 MAX_ALTERNATES) */
  alternates?: Place[];
  /** 시간표에서 머무는 시간(분). 없으면 카테고리 기본값 (lib/course/schedule.ts) */
  stayMinutes?: number;
  /** 숙소(1박)일 때 입실·퇴실 시각 "HH:MM". 없으면 15:00 / 11:00 */
  checkIn?: string;
  checkOut?: string;
  /** 여러 날 코스에서 몇째 날 일정인지 (1부터). 없으면 숙소 칸으로 나눈다 (lib/course/schedule.ts courseDays) */
  day?: number;
};

/** 시간표의 장소 간 이동 수단. 가까운 구간은 걷는 게 더 빠르면 자동으로 도보로 계산한다 */
export type TravelPref = "transit" | "car";

export const MAX_ALTERNATES = 3;

export type RegionSelection = {
  provinceId: string;
  hotspotId: string | null;
};

/** 지방·여행지는 장소 간 거리가 멀어 5km·10km까지 둔다 */
export type RadiusMeters = 1000 | 3000 | 5000 | 10000;

/** 장소 피커가 열린 이유: index 위치에 새로 삽입 / 기존 stop의 장소를 고르거나 교체 / 기존 stop에 Plan B 후보 추가 */
export type PickerTarget =
  /** day: 여러 날 코스에서 넣을 날 (없으면 앞 칸과 같은 날) */
  | { type: "insert"; index: number; day?: number }
  | { type: "replace"; key: string }
  | { type: "alternate"; key: string };

export type PickerState = {
  target: PickerTarget;
  categoryId: CategoryId | null;
};

export type CourseState = {
  title: string;
  region: RegionSelection;
  /** 앵커(메인 장소)로 등록된 stop의 key */
  anchorKey: string | null;
  /** 방문 순서대로 정렬된 코스 */
  stops: CourseStop[];
  /** 열려있는 장소 피커(모달/바텀시트) */
  picker: PickerState | null;
  /** 지도에서 포커스된 stop (panTo + 인포윈도우) */
  focusedKey: string | null;
  radius: RadiusMeters;
  /** 약속 시작 시각 "HH:MM". null이면 시간표를 아직 안 짠 상태 */
  startTime: string | null;
  /** 코스 날짜 "YYYY-MM-DD" (lib/course/date.ts). null이면 안 정함 → 영업시간은 오늘 기준 */
  date: string | null;
  /** 묵는 밤 수 (0 = 당일, 2 = 2박 3일). 날짜 칸에서 기간으로 고른다 */
  nights: number;
  travelPref: TravelPref;
};

/** 저장·공유·불러오기 단위가 되는 코스 내용 (지역·피커 같은 화면 상태 제외) */
export type CourseSnapshot = Pick<CourseState, "title" | "stops" | "anchorKey"> & {
  startTime?: string | null;
  /** 없으면(자동으로 짠 코스 등) 불러올 때 지금 고른 날짜를 그대로 둔다. null이면 날짜를 지운다 */
  date?: string | null;
  /** 없으면(자동으로 짠 코스 등) 지금 고른 기간을 그대로 둔다 */
  nights?: number;
  travelPref?: TravelPref;
};

export type CourseAction =
  | { type: "setTitle"; title: string }
  | { type: "setRegion"; region: RegionSelection }
  | { type: "openPicker"; target: PickerTarget }
  | { type: "closePicker" }
  | { type: "setPickerCategory"; categoryId: CategoryId }
  | { type: "pickPlace"; place: Place; categoryId: CategoryId | null }
  /** 장소는 나중에 정하고 종류만 넣기 ("☕ 카페" 칸). 열린 피커 자리(삽입·바꾸기)에 넣는다 */
  | { type: "pickPlaceholder"; categoryId: CategoryId | null }
  /** 피커 없이 바로 담기 (지역 인기 장소·숙소 한 밤 더): 그날 끝에 (day가 없으면 코스 마지막 칸의 날) */
  | { type: "appendPlace"; place: Place; categoryId: CategoryId | null; day?: number }
  | { type: "removeStop"; key: string }
  /** 순서 바꾸기 (끌어 놓기·앞으로·뒤로). 옮긴 칸은 옮겨 간 자리의 날이 된다 */
  | { type: "moveStop"; from: number; to: number }
  /** 다음 날(+1)·전날(-1) 일정으로 옮기기: 장소는 다음 날 맨 앞·전날 끝(그날 밤 숙소 앞)에, 숙소는 그날 끝에 */
  | { type: "moveStopDay"; key: string; delta: 1 | -1 }
  | { type: "setMemo"; key: string; memo: string }
  /** Plan B 후보로 바꿔 가기: 후보가 메인이 되고, 원래 장소는 후보로 내려간다 */
  | { type: "useAlternate"; key: string; placeId: string }
  /**
   * 메인 장소 + Plan B 후보를 한 줄로 보고(0번 = 메인) from번째를 to번째로 옮긴다.
   * 0번 자리로 올라간 후보가 메인이 되고, 원래 메인은 후보로 내려간다
   */
  | { type: "reorderOptions"; key: string; from: number; to: number }
  | { type: "removeAlternate"; key: string; placeId: string }
  | { type: "focusStop"; key: string | null }
  | { type: "setRadius"; radius: RadiusMeters }
  | { type: "setStartTime"; time: string | null }
  | { type: "setDate"; date: string | null }
  /** 날짜 + 묵는 밤 수를 한 번에 (달력에서 기간을 고를 때) */
  | { type: "setDays"; date: string | null; nights: number }
  | { type: "setTravelPref"; pref: TravelPref }
  | { type: "setStay"; key: string; minutes: number }
  | { type: "setStayTimes"; key: string; checkIn?: string; checkOut?: string }
  | { type: "load"; course: CourseSnapshot }
  | { type: "reset" };
