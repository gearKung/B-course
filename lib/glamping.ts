import "server-only";
import { getCategory, type CategoryId } from "@/lib/course/categories";
import { distanceMeters } from "@/lib/course/geo";
import { newStopKey } from "@/lib/course/reducer";
import { isInProvince } from "@/lib/course/regions";
import type { CourseSnapshot, CourseStop, Place, PlacePhoto } from "@/lib/course/types";
import {
  isNaverQuotaExhausted,
  isNaverSearchEnabled,
  NAVER_QUOTA_MESSAGE,
  searchBlogTexts,
  searchLocalMany,
  searchPopular,
  searchScenePhotos,
} from "@/lib/naver-local";
import { withPhotos, type PhotoPlace } from "@/lib/place-photos";
import { isWinter } from "@/lib/kst-date";
import { sharedResult } from "@/lib/shared-result";

/**
 * 글램핑 1박 2일 가이드 (/glamping, /glamping/가평 …).
 * 네이버 API로는 가격·빈 날짜·시설을 알 수 없어서 목록만으론 예약 사이트를 이길 수 없다.
 * 대신 "글램핑장 + 주변 장보기·볼거리·카페·맛집"을 1박 2일 코스로 묶어 주는 것이 이 페이지의 핵심이다.
 */

export type GlampingArea = {
  id: string;
  name: string;
  provinceId: string;
  lat: number;
  lng: number;
  /** 서울에서 차로 가는 대략적인 시간 (안내용) */
  fromSeoul: string;
  /** 지역 소개 (페이지 본문·설명) */
  intro: string;
  /** 대표 볼거리 (소개 문구용) */
  sights: string[];
};

/**
 * 글램핑 지역. 서울·경기 근교 → 강원 → 충청 순으로 넓혔다.
 * 고른 기준: 네이버 데이터랩 최근 1년 "OO 글램핑" 검색량 (가평 = 100일 때 태안 36, 천안 22, 청주 16, 공주 15, 강릉·제천 10 …)
 */
export const GLAMPING_AREAS: GlampingArea[] = [
  {
    id: "gapyeong",
    name: "가평",
    provinceId: "gyeonggi",
    lat: 37.8315,
    lng: 127.5105,
    fromSeoul: "차로 약 1시간~1시간 30분",
    intro: "북한강과 계곡을 끼고 있어 서울 근교에서 글램핑장이 가장 많이 모여 있는 곳이에요. 물놀이와 섬 나들이를 함께 즐기기 좋아요.",
    sights: ["자라섬", "남이섬", "쁘띠프랑스"],
  },
  {
    id: "yangpyeong",
    name: "양평",
    provinceId: "gyeonggi",
    lat: 37.4917,
    lng: 127.4875,
    fromSeoul: "차로 약 1시간",
    intro: "남한강을 따라 강변 글램핑장과 카페가 많아요. 서울에서 가까워 금요일 퇴근 후 출발하기에도 부담이 적어요.",
    sights: ["두물머리", "세미원", "용문사"],
  },
  {
    id: "pocheon",
    name: "포천",
    provinceId: "gyeonggi",
    lat: 37.8949,
    lng: 127.2003,
    fromSeoul: "차로 약 1시간~1시간 30분",
    intro: "산과 호수에 둘러싸인 조용한 글램핑장이 많아요. 계곡과 온천, 산정호수 같은 나들이 코스를 함께 넣기 좋아요.",
    sights: ["산정호수", "포천아트밸리", "허브아일랜드"],
  },
  {
    id: "hongcheon",
    name: "홍천",
    provinceId: "gangwon",
    lat: 37.697,
    lng: 127.8888,
    fromSeoul: "차로 약 1시간 30분~2시간",
    intro: "홍천강 강변을 따라 물놀이와 캠핑을 함께 즐기는 글램핑장이 많아요. 조금 멀지만 그만큼 한적하게 쉬기 좋아요.",
    sights: ["홍천강", "비발디파크", "알파카월드"],
  },
  {
    id: "ganghwa",
    name: "강화도",
    provinceId: "incheon",
    lat: 37.7466,
    lng: 126.488,
    fromSeoul: "차로 약 1시간~1시간 30분",
    intro: "바다와 갯벌을 끼고 있어 노을이 예쁜 글램핑장이 많아요. 서울 서쪽에서 가깝고, 오래된 절과 바닷가 카페를 함께 둘러보기 좋아요.",
    sights: ["전등사", "동막해변", "강화 조양방직"],
  },
  {
    id: "paju",
    name: "파주",
    provinceId: "gyeonggi",
    lat: 37.7599,
    lng: 126.7802,
    fromSeoul: "차로 약 1시간",
    intro: "서울 서북쪽에서 가까워 짧게 다녀오기 좋은 곳이에요. 호수와 예술마을, 대형 카페가 많아 글램핑 앞뒤 일정을 채우기 쉬워요.",
    sights: ["헤이리 예술마을", "마장호수 출렁다리", "파주 프로방스"],
  },
  {
    id: "chuncheon",
    name: "춘천",
    provinceId: "gangwon",
    lat: 37.8813,
    lng: 127.7298,
    fromSeoul: "차로 약 1시간 30분 (기차로도 갈 수 있어요)",
    intro: "호수와 강을 따라 글램핑장이 모여 있어요. 닭갈비·막국수 같은 먹거리와 레일바이크까지 1박 2일 코스를 짜기 좋아요.",
    sights: ["소양강 스카이워크", "김유정 레일바이크", "공지천"],
  },
  // ---------- 강원 ----------
  {
    id: "gangneung",
    name: "강릉",
    provinceId: "gangwon",
    lat: 37.7519,
    lng: 128.8761,
    fromSeoul: "차로 약 2시간 30분 (KTX로도 가요)",
    intro: "동해 바다를 보며 쉬는 바닷가 글램핑장이 많아요. 해변 산책과 커피거리, 순두부 같은 먹거리까지 1박 2일이 금방 채워져요.",
    sights: ["경포해변", "안목해변 커피거리", "오죽헌"],
  },
  {
    id: "wonju",
    name: "원주",
    provinceId: "gangwon",
    lat: 37.3422,
    lng: 127.9202,
    fromSeoul: "차로 약 1시간 30분",
    intro: "강원도 중에서도 서울에서 가까운 편이라 부담 없이 다녀오기 좋아요. 출렁다리와 미술관 같은 볼거리도 함께 넣을 수 있어요.",
    sights: ["소금산 그랜드밸리", "뮤지엄 산", "간현관광지"],
  },
  {
    id: "sokcho",
    name: "속초",
    provinceId: "gangwon",
    lat: 38.207,
    lng: 128.5918,
    fromSeoul: "차로 약 2시간 30분",
    intro: "설악산과 동해 바다를 함께 즐길 수 있는 곳이에요. 바다가 보이는 글램핑장과 수산시장, 해변 산책 코스가 잘 어울려요.",
    sights: ["설악산", "속초해변", "영금정"],
  },
  // ---------- 충청 ----------
  {
    id: "taean",
    name: "태안",
    provinceId: "chungnam",
    lat: 36.7456,
    lng: 126.298,
    fromSeoul: "차로 약 2시간~2시간 30분",
    intro: "서해 바다를 끼고 해변 글램핑장이 많아요. 해수욕장 노을과 갯벌 체험까지, 바다에서 보내는 1박 2일에 잘 맞아요.",
    sights: ["꽃지해수욕장", "안면도 자연휴양림", "신두리 해안사구"],
  },
  {
    id: "cheonan",
    name: "천안",
    provinceId: "chungnam",
    lat: 36.8151,
    lng: 127.1139,
    fromSeoul: "차로 약 1시간 30분 (KTX·전철로도 가요)",
    intro: "수도권에서 가깝고 산을 낀 조용한 글램핑장이 많아요. 역사 볼거리와 시내 맛집을 함께 넣기 좋아요.",
    sights: ["독립기념관", "각원사", "광덕산"],
  },
  {
    id: "cheongju",
    name: "청주",
    provinceId: "chungbuk",
    lat: 36.6424,
    lng: 127.489,
    fromSeoul: "차로 약 1시간 30분~2시간",
    intro: "대청호와 산성을 끼고 자연 속 글램핑장이 있어요. 호숫가 드라이브와 벽화마을 산책을 곁들이기 좋아요.",
    sights: ["청남대", "상당산성", "수암골"],
  },
  {
    id: "gongju",
    name: "공주",
    provinceId: "chungnam",
    lat: 36.4466,
    lng: 127.119,
    fromSeoul: "차로 약 2시간",
    intro: "백제 옛 도읍이라 역사 유적과 오래된 절이 많아요. 금강 강변과 산속 글램핑장에서 조용히 쉬어 가기 좋아요.",
    sights: ["공산성", "무령왕릉과 왕릉원", "마곡사"],
  },
  {
    id: "jecheon",
    name: "제천",
    provinceId: "chungbuk",
    lat: 37.1326,
    lng: 128.191,
    fromSeoul: "차로 약 2시간",
    intro: "청풍호를 둘러싼 산과 호수 풍경이 좋아요. 호숫가 글램핑장에서 쉬고 케이블카나 저수지 산책을 곁들이기 좋아요.",
    sights: ["청풍호반 케이블카", "의림지", "배론성지"],
  },
  {
    id: "chungju",
    name: "충주",
    provinceId: "chungbuk",
    lat: 36.991,
    lng: 127.9259,
    fromSeoul: "차로 약 1시간 30분~2시간",
    intro: "충주호를 따라 호숫가 글램핑장이 많아요. 동굴 카페·호수 유람처럼 색다른 볼거리를 함께 넣을 수 있어요.",
    sights: ["충주호", "활옥동굴", "탄금대"],
  },
];

export type GlampingGroup = "서울·경기 근교" | "강원" | "충청";
export const GLAMPING_GROUPS: GlampingGroup[] = ["서울·경기 근교", "강원", "충청"];

/** 시·도로 묶음을 정한다 (목록 페이지에서 지역별로 나눠 보여줄 때) */
export function glampingGroup(area: GlampingArea): GlampingGroup {
  if (area.provinceId === "gangwon") return "강원";
  if (area.provinceId === "chungbuk" || area.provinceId === "chungnam") return "충청";
  return "서울·경기 근교";
}

/** 겨울 태그 (11~2월엔 조건 버튼에서 앞으로) */
export const WINTER_FEATURES = ["🛁 온수풀·스파", "🪵 불멍·화로", "🌡️ 난방"];

/** 11~2월: 겨울 글램핑 철. "겨울 글램핑", "온수풀 글램핑", "불멍 글램핑" 검색이 늘어 제목·조건 순서를 겨울에 맞춘다 */
export function isGlampingWinter(now = new Date()) {
  return isWinter(now);
}

/** 글램핑장 특징 중 따로 모아 보여줄 것 (사람들이 많이 찾는 "가평 애견동반 글램핑" 같은 검색어용). 겨울엔 겨울 칸을 앞으로 */
export function featureSections(winter = isGlampingWinter()): { label: string; title: string }[] {
  const summer = [
    { label: "🐶 반려견 동반", title: "애견동반 글램핑" },
    { label: "🏊 수영장", title: "수영장 글램핑" },
    { label: "💧 계곡·강 물놀이", title: "계곡·강 글램핑" },
  ];
  const cold = [
    { label: "🛁 온수풀·스파", title: "온수풀·스파 글램핑" },
    { label: "🪵 불멍·화로", title: "불멍 글램핑" },
  ];
  return winter ? [...cold, ...summer] : [...summer, ...cold];
}

export function findGlampingArea(id: string) {
  return GLAMPING_AREAS.find((a) => a.id === id) ?? null;
}

/**
 * 동네 페이지(/area/…)와 글램핑 페이지(/glamping/…)를 서로 잇기 위한 짝. 글램핑 지역 id는 같은 동네의 동네 페이지 id와 같게 정해 두었다
 * (가평·양평·포천·파주·강화·춘천·강릉·원주·속초·태안·천안·공주·청주·제천·충주. 홍천은 동네 페이지가 없다)
 */
export function glampingAreaFor(provinceId: string, hotspotId: string) {
  return GLAMPING_AREAS.find((a) => a.provinceId === provinceId && a.id === hotspotId) ?? null;
}

/** 이 시·도에 글램핑 페이지가 있는지 (시·도 동네 페이지에서 글램핑 목록으로 이을 때) */
export function hasGlampingIn(provinceId: string) {
  return GLAMPING_AREAS.some((a) => a.provinceId === provinceId);
}

/**
 * 네이버 검색 결과 보관 기간: 7일 (1일 → 3일 → 7일). 글램핑장·주변 장소 순위와 시설 후기는 일주일 사이 거의 안 바뀐다.
 * 페이지는 하루 한 번 다시 그리되(route의 revalidate), 보관 중인 결과를 다시 쓴다. 사진도 7일 (lib/naver-local.ts)
 */
const SEARCH_REVALIDATE = 7 * 86400;
/** 군 단위라 넓게 */
const AREA_RADIUS = 25000;
const GLAMPING_LIMIT = 20;
/** 화면 목록에 보여줄 수 */
const MART_LIMIT = 4;
const NEARBY_LIMIT = 6;
/**
 * 코스를 짤 때 고르는 후보 수 (화면 목록엔 앞쪽 NEARBY_LIMIT·MART_LIMIT곳만 보여준다).
 * 후보가 많을수록 글램핑장마다 더 가까운 곳이 들어가고 코스끼리 덜 겹친다. 같은 검색 결과에서 더 많이 남기는 것이라 검색 횟수는 그대로다
 */
const COURSE_POOL = 15;
const MART_POOL = 10;
/** 후보 순위 한 칸을 거리 몇 m로 칠지: 가까운 곳을 고르되, 거리가 비슷하면 인기 있는(앞 순위) 곳을 먼저 */
const RANK_STEP_METERS = 300;

/** 글램핑·캠핑 숙소로 볼 업종/이름 */
const GLAMPING_PATTERN = /글램핑|캠핑|야영|카라반|오토캠/;
const MART_PATTERN = /마트|슈퍼|하나로|식자재|정육/;

/** 블로그 글에서 찾는 특징. 글 2개 이상에서 나오면 태그를 붙인다 (예약 전 확인 필요한 추정치) */
const FEATURES: { label: string; pattern: RegExp }[] = [
  { label: "🐶 반려견 동반", pattern: /애견|반려견|강아지|댕댕|펫/ },
  { label: "🔥 개별 바비큐", pattern: /개별\s?(바베큐|바비큐|비비큐|bbq)/i },
  { label: "🏊 수영장", pattern: /수영장|온수풀|풀장|키즈풀/ },
  { label: "💧 계곡·강 물놀이", pattern: /계곡|강변|물놀이/ },
  { label: "♨️ 개별 화장실·샤워", pattern: /개별\s?(화장실|샤워)/ },
  // 겨울: 온수풀·스파 ("스파게티"·"스파클링"은 빼고), 불멍, 난방
  { label: "🛁 온수풀·스파", pattern: /온수\s?풀|온수\s?수영장|스파(?!게티|클)|자쿠지|월풀|노천탕|개별\s?욕조/ },
  { label: "🪵 불멍·화로", pattern: /불멍|화로대|모닥불|캠프파이어|장작/ },
  { label: "🌡️ 난방", pattern: /난방|히터|전기장판|온돌|보일러|난로/ },
];
const FEATURE_MIN_POSTS = 2;
const FEATURE_CONCURRENCY = 3;

export type Glamping = PhotoPlace & { features: string[] };
export type GlampingGuide = {
  glampings: Glamping[];
  marts: Place[];
  nearby: { category: CategoryId; title: string; places: PhotoPlace[] }[];
  /** 페이지 맨 위 표지 사진 (인기 글램핑장 사진, 모자라면 "OO 글램핑" 풍경 사진) */
  covers: PlacePhoto[];
  /** 글램핑장마다 그곳을 숙소로 묶은 1박 2일 코스 (glampings와 같은 순서). 화면에서 고른 글램핑장의 코스를 보여준다 */
  courses: CourseSnapshot[];
  /** 장소 id → 사진 (시간표 장소 옆에 붙인다). 목록에 없는 코스 장소의 사진도 들어 있다 */
  photos: Record<string, PlacePhoto>;
};

function inArea(area: GlampingArea, places: Place[]) {
  return places
    .filter((p) => isInProvince(area.provinceId, p.address))
    .map((p) => ({ ...p, distance: distanceMeters(area, p) }))
    .filter((p) => p.distance <= AREA_RADIUS);
}


/** 지역 목록(/glamping) 카드 사진: "가평 글램핑" 풍경 사진 한 장 (하루 캐시, 지역당 네이버 1회) */
export async function getGlampingAreaCover(area: GlampingArea): Promise<PlacePhoto | null> {
  if (!isNaverSearchEnabled()) return null;
  return (await searchScenePhotos(`${area.name} 글램핑`, 1).catch(() => []))[0] ?? null;
}

async function featuresOf(place: Place) {
  const texts = await searchBlogTexts(`${place.name} 글램핑`, SEARCH_REVALIDATE).catch(() => []);
  return FEATURES.filter((f) => texts.filter((t) => f.pattern.test(t)).length >= FEATURE_MIN_POSTS).map((f) => f.label);
}

/**
 * 글램핑장 검색어. 지역 검색은 한 번에 5곳까지라 20곳을 채우려고 사람들이 많이 찾는 조건 검색어를 함께 쓴다.
 * 앞 검색어의 1위끼리 먼저 합치므로(인기순) 기본 검색어를 맨 앞에 둔다
 */
const GLAMPING_QUERIES = ["글램핑", "글램핑장", "카라반", "애견동반 글램핑", "수영장 글램핑", "커플 글램핑", "계곡 글램핑", "글램핑 추천"];

async function findGlampings(area: GlampingArea): Promise<Glamping[]> {
  const found = await searchLocalMany(
    GLAMPING_QUERIES.map((q) => `${area.name} ${q}`),
    SEARCH_REVALIDATE,
  );
  // 그 시·군 주소인 곳을 먼저 (25km 안이라도 "강릉" 페이지 맨 위에 평창 글램핑장이 오지 않게)
  const district = area.name.replace(/도$/, "");
  const candidates = inArea(area, found).filter((p) => GLAMPING_PATTERN.test(p.category) || GLAMPING_PATTERN.test(p.name));
  const glampings = [...candidates.filter((p) => p.address.includes(district)), ...candidates.filter((p) => !p.address.includes(district))].slice(
    0,
    GLAMPING_LIMIT,
  );
  // 글램핑장마다 블로그 글 1번 + 사진 1번 검색 (하루 캐시). 한꺼번에 부르면 초당 한도에 걸려서 3개씩, 둘은 나란히
  const loadFeatures = async () => {
    const features: string[][] = [];
    for (let i = 0; i < glampings.length; i += FEATURE_CONCURRENCY) {
      features.push(...(await Promise.all(glampings.slice(i, i + FEATURE_CONCURRENCY).map(featuresOf))));
    }
    return features;
  };
  const [features, withPhoto] = await Promise.all([loadFeatures(), withPhotos(glampings)]);
  return withPhoto.map((g, i) => ({ ...g, features: features[i] }));
}

async function findMarts(area: GlampingArea) {
  const found = await searchLocalMany([`${area.name} 하나로마트`, `${area.name} 마트`], SEARCH_REVALIDATE).catch(() => []);
  return inArea(area, found)
    .filter((p) => MART_PATTERN.test(p.category) || MART_PATTERN.test(p.name))
    .slice(0, MART_POOL);
}

/** 근처 장소 목록에서 뺄 이름 (지나가는 길에 있는 곳이지 일부러 들를 곳이 아님) */
const NOT_A_STOP = /휴게소|열린매장|졸음쉼터/;
/** 자동 1박 2일 코스에는 넣지 않는 곳: 어디에나 있는 패스트푸드 체인 (목록에는 그대로 둔다) */
const NOT_FOR_COURSE = /롯데리아|맥도날드|버거킹|맘스터치|KFC|서브웨이|노브랜드버거/i;

const NEARBY_SECTIONS: { category: CategoryId; title: string }[] = [
  { category: "tour", title: "가볼만한곳" },
  { category: "cafe", title: "카페" },
  { category: "food", title: "맛집" },
];

async function findNearby(area: GlampingArea) {
  const query = { center: { lat: area.lat, lng: area.lng }, area: area.name, radius: AREA_RADIUS, provinceId: area.provinceId };
  // 고속도로 휴게소 매장(홍천휴게소 열린매장 등)은 코스로 들를 곳이 아니다
  const isStop = (p: Place) => !NOT_A_STOP.test(p.name);
  const popular = async (categoryId: CategoryId) => {
    const category = getCategory(categoryId)!;
    // 코스 채우기용이라 최근 후기 수로 다시 줄 세우지 않는다 (블로그 검색 절약)
    const base = (await searchPopular(category, query, COURSE_POOL, SEARCH_REVALIDATE, 0)).filter(isStop);
    if (base.length >= COURSE_POOL) return base;
    // 후보가 모자라면(시골은 "가볼만한곳"이 5~8곳뿐) 검색어를 넓혀(놀거리·명소 추천 등, 리뷰순만) 뒤에 채운다.
    // 기본 검색은 저장된 결과를 다시 쓰므로 늘어나는 검색은 넓힌 검색어만큼. 화면 목록(앞 6곳)은 기본 검색 순서 그대로
    const more = await searchPopular(category, query, COURSE_POOL, SEARCH_REVALIDATE, 0, {}).catch(() => []);
    const seen = new Set(base.map((p) => p.id));
    return [...base, ...more.filter((p) => isStop(p) && !seen.has(p.id))].slice(0, COURSE_POOL);
  };
  const results = await Promise.allSettled(NEARBY_SECTIONS.map((s) => popular(s.category)));
  return NEARBY_SECTIONS.map((s, i) => {
    const r = results[i];
    return { ...s, places: r.status === "fulfilled" ? r.value : [] };
  });
}

type NearbyPool = Awaited<ReturnType<typeof findNearby>>;

/** 화면 목록(앞쪽 NEARBY_LIMIT곳)에 사진을 붙인다 (목록이 글자만 있으면 눈에 잘 안 들어와서) */
async function withNearbyPhotos(pools: NearbyPool): Promise<GlampingGuide["nearby"]> {
  const out: GlampingGuide["nearby"] = [];
  for (const section of pools) out.push({ ...section, places: await withPhotos(section.places.slice(0, NEARBY_LIMIT)) });
  return out;
}

/** 코스에 넣을 땐 화면용 필드(features·distance)를 뺀 장소 정보만 */
function asPlace(g: Place): Place {
  return { id: g.id, name: g.name, category: g.category, address: g.address, lat: g.lat, lng: g.lng, link: g.link };
}

/**
 * 기준(글램핑장)에서 가까운 곳. 거리 + 순위 × rankStep(m)이 가장 작은 곳을 고른다 (rankStep 0이면 가장 가까운 곳).
 * exclude: 이미 코스에 넣은 곳 (카페·맛집 목록에 같은 가게가 겹칠 수 있다)
 */
function nearestTo(base: Place, places: Place[], exclude: Place[] = [], rankStep = 0) {
  const used = new Set(exclude.flatMap((p) => [p.id, p.name]));
  let best: Place | null = null;
  let bestScore = Infinity;
  places.forEach((p, rank) => {
    if (used.has(p.id) || used.has(p.name)) return;
    const score = distanceMeters(base, p) + rank * rankStep;
    if (score < bestScore) [best, bestScore] = [p, score];
  });
  return best as Place | null;
}

function stop(place: Place, categoryId: CategoryId | null, extra: Partial<CourseStop> = {}): CourseStop {
  return { key: newStopKey(), place, categoryId, memo: "", ...extra };
}

/**
 * 고른 글램핑장을 숙소로, 그 근처 볼거리·장보기(첫째 날)와 카페·맛집(둘째 날)을 묶는다.
 * 그 글램핑장에서 가장 가까운 다른 글램핑장 2곳은 Plan B 후보로 넣어 예약이 마감이면 바로 바꿀 수 있게 한다.
 */
function buildCourse(area: GlampingArea, camp: Glamping, glampings: Glamping[], marts: Place[], pools: NearbyPool): CourseSnapshot {
  const others = glampings.filter((g) => g.id !== camp.id).sort((a, b) => distanceMeters(camp, a) - distanceMeters(camp, b));
  const picked: Place[] = [camp];
  const pick = (places: Place[], rankStep: number) => {
    const place = nearestTo(camp, places.filter((p) => !NOT_FOR_COURSE.test(p.name)), picked, rankStep);
    if (place) picked.push(place);
    return place;
  };
  const listOf = (category: CategoryId) => pools.find((n) => n.category === category)?.places ?? [];
  const sight = pick(listOf("tour"), RANK_STEP_METERS);
  // 마트는 인기보다 가까운 게 중요하다
  const mart = pick(marts, 0);
  const cafe = pick(listOf("cafe"), RANK_STEP_METERS);
  const food = pick(listOf("food"), RANK_STEP_METERS);

  const stops: CourseStop[] = [
    ...(sight ? [stop(asPlace(sight), "tour")] : []),
    ...(mart ? [stop(asPlace(mart), null, { stayMinutes: 30, memo: "고기·간식 장보기" })] : []),
    stop(asPlace(camp), "stay", { alternates: others.slice(0, 2).map(asPlace), memo: "입실 전 예약 확인" }),
    ...(cafe ? [stop(asPlace(cafe), "cafe")] : []),
    ...(food ? [stop(asPlace(food), "food")] : []),
  ];
  return {
    title: `${area.name} 글램핑 1박 2일`,
    stops,
    anchorKey: stops.find((s) => s.categoryId === "stay")?.key ?? null,
    startTime: "12:00",
    travelPref: "car",
  };
}

export async function getGlampingGuide(area: GlampingArea): Promise<GlampingGuide> {
  if (!isNaverSearchEnabled()) return { glampings: [], marts: [], nearby: [], covers: [], courses: [], photos: {} };
  return (await sharedGlampingGuide(area.id)).value;
}

/**
 * 계산한 가이드(글램핑장·주변 장소·사진·코스)를 통째로 Upstash 저장소에 30일 남겨 둔다 (lib/shared-result.ts). 이 보관은 배포해도 남아서,
 * 배포 직후에도 네이버를 다시 부르지 않고 바로 그린다. 하루가 지나면 보관된 가이드로 그리고 뒤에서 새로 계산하며,
 * 실패하면(글램핑장을 하나도 못 찾는 등) 예전 가이드를 그대로 쓴다. 새로 계산할 땐 검색(7일)·사진(7일) 보관을 다시 쓴다.
 * (11/23: 배포 직후 하루 한도가 바닥나자 글램핑 지역 페이지가 오류(500)로 떴다). 만드는 방식을 바꾸면 이름 끝 번호(v1)를 올린다
 */
const sharedGlampingGuide = sharedResult({
  name: "glamping-guide-v1",
  fresh: 86400,
  keep: 30 * 86400,
  compute: async (areaId: string) => {
    const area = findGlampingArea(areaId);
    if (!area) throw new Error("모르는 글램핑 지역");
    return computeGlampingGuide(area);
  },
});

async function computeGlampingGuide(area: GlampingArea): Promise<GlampingGuide> {
  // 오늘 한도를 이미 다 썼으면 검색을 시작하지 않는다 (보관된 가이드가 있으면 그걸 쓴다. 새로고침마다 검색이 다시 나가지 않게)
  if (isNaverQuotaExhausted()) throw new Error(NAVER_QUOTA_MESSAGE);
  const [glampings, martPool, pools] = await Promise.all([findGlampings(area), findMarts(area), findNearby(area)]);
  const nearby = await withNearbyPhotos(pools);
  const courses = glampings.map((camp) => buildCourse(area, camp, glampings, martPool, pools));
  const photos = await coursePhotos(glampings, nearby, courses);
  // 표지: 큰 사진은 "OO 글램핑" 풍경 사진(텐트 바깥 모습이 많다. 가게 사진 1장은 실내·화장실일 때가 있어서),
  // 작은 두 장은 인기 글램핑장 사진. 모자라면 풍경 사진으로 채운다 (/glamping 목록과 같은 검색어라 캐시를 같이 쓴다)
  const scene = await searchScenePhotos(`${area.name} 글램핑`, 3).catch(() => []);
  const candidates = [...scene.slice(0, 1), ...glampings.flatMap((g) => (g.photo ? [g.photo] : [])), ...scene.slice(1)];
  const covers = candidates.filter((p, i) => candidates.findIndex((c) => c.thumbnail === p.thumbnail) === i).slice(0, 3);
  // 만드는 도중 하루 한도가 바닥났으면 사진·장소가 빠진 가이드일 수 있어 보관하지 않는다 (예전 가이드를 계속 쓴다)
  if (isNaverQuotaExhausted()) throw new Error(NAVER_QUOTA_MESSAGE);
  return {
    glampings,
    marts: martPool.slice(0, MART_LIMIT),
    nearby,
    covers,
    courses,
    photos,
  };
}

/**
 * 시간표 장소 옆 사진. 글램핑장·화면 목록에서 이미 찾은 사진을 쓰고,
 * 목록 밖 후보(7~15위)가 코스에 들어갔으면 그곳 사진만 더 찾는다 (볼거리·카페·맛집만. 마트는 사진 없이)
 */
async function coursePhotos(glampings: Glamping[], nearby: GlampingGuide["nearby"], courses: CourseSnapshot[]) {
  const photos: Record<string, PlacePhoto> = {};
  const looked = new Set<string>();
  for (const p of [...glampings, ...nearby.flatMap((n) => n.places)]) {
    looked.add(p.id);
    if (p.photo) photos[p.id] = p.photo;
  }
  const missing = new Map<string, Place>();
  for (const s of courses.flatMap((c) => c.stops)) {
    if (s.place && s.categoryId && s.categoryId !== "stay" && !looked.has(s.place.id)) missing.set(s.place.id, s.place);
  }
  for (const p of await withPhotos([...missing.values()])) if (p.photo) photos[p.id] = p.photo;
  return photos;
}
