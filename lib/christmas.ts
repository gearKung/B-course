import "server-only";
import { getCategory, type CategoryId } from "@/lib/course/categories";
import { distanceMeters } from "@/lib/course/geo";
import { newStopKey } from "@/lib/course/reducer";
import { PROVINCES, type Hotspot, type Province } from "@/lib/course/regions";
import type { Trend } from "@/lib/course/trends";
import type { CourseSnapshot, CourseStop, Place, PlacePhoto } from "@/lib/course/types";
import { isNaverSearchEnabled, searchLocalMany, searchPlacePhotos, searchPopular, searchScenePhotos, searchSeasonalSpots } from "@/lib/naver-local";
import { withPhotos, type PhotoPlace } from "@/lib/place-photos";

/**
 * /christmas — 크리스마스·연말 데이트 코스.
 * 11월 중순부터 "크리스마스 데이트 코스", "연말 데이트" 검색이 크게 늘어 미리 수집되도록 페이지를 둔다.
 * 동네마다 크리스마스·빛축제·크리스마스 마켓·백화점·크리스마스 카페로 찾은 곳 중 블로그에 "크리스마스"와 함께 나온 곳만 싣고,
 * 근처 기념일 레스토랑(파인다이닝·호텔·이탈리안 등)을 함께 보여준다. 하루 한 번 갱신.
 */

export const CHRISTMAS_REVALIDATE = 86400;

/** 해마다 크리스마스 장식으로 유명한 그 동네 대표 명소. placeName: 네이버에 등록된 이름 그대로, label: 화면에 보일 이름 */
type Landmark = { placeName: string; label: string };

/**
 * 크리스마스에 사람들이 많이 찾는 동네 (지역 페이지 핫스팟 id).
 * landmarks: "동네 + 크리스마스" 검색으로는 안 나오는 대표 명소 (명동성당은 "천주교 서울대교구 주교좌명동대성당"으로 등록돼 있다).
 * 명동은 청계천 축제·롯데 본점이 종로·을지로 쪽에 더 가까워 그쪽 탭으로 가므로 명동성당을 따로 넣는다
 */
const AREAS: [provinceId: string, hotspotId: string, landmarks?: Landmark[]][] = [
  ["seoul", "myeongdong", [{ placeName: "천주교 서울대교구 주교좌명동대성당", label: "명동성당" }]],
  ["seoul", "jongno"],
  ["seoul", "jamsil", [{ placeName: "석촌호수", label: "석촌호수" }]],
  ["seoul", "yeouido"],
  ["seoul", "seongsu"],
  ["seoul", "gangnam"],
  ["busan", "haeundae"],
  ["busan", "seomyeon"],
];

/**
 * 지역 검색어. "크리스마스 트리"만으로는 조명 가게·조경 업체가 주로 나와서,
 * 해마다 장식으로 유명한 백화점·축제·카페를 찾는 말을 함께 쓰고 블로그 근거로 거른다
 */
const SPOT_KEYWORDS = ["크리스마스", "빛축제", "크리스마스 마켓", "백화점", "크리스마스 카페"];
/** 데이트로 갈 만한 업종만 (축제·팝업·백화점·호텔·공원·거리·호수·카페 등) */
const SPOT_CATEGORY = /축제|행사|팝업|백화점|쇼핑몰|복합쇼핑|아울렛|호텔|공원|광장|거리|관광|명소|테마파크|전시|카페|디저트|베이커리|타워|전망|호수/;
/**
 * 이름·업종에 크리스마스가 있어도 데이트 장소가 아닌 곳.
 * 박람회(크리스마스 서울펫쇼), 백화점 부속시설(유아휴게실·라운지), 옥외광고 회사 등도 뺀다
 */
const NOT_A_SPOT = /조명|디스플레이|기업|조경|꽃집|꽃배달|패션|도매|인테리어|소품|생활용품|제조|박람회|부속시설|광고|마케팅/;
const CAFE_CATEGORY = /카페|디저트|베이커리|제과/;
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
const isSpot = (p: Place) =>
  SPOT_CATEGORY.test(p.category) &&
  !NOT_A_SPOT.test(p.category) &&
  !(p.category.includes("팝업") && !XMAS_EVENT_NAME.test(p.name)) &&
  !isChristmasNamedCafe(p) &&
  !isShopInsideMall(p);
/** 고른 뒤 거를 것(같은 백화점 건물 여러 개·카페 수 제한)이 있어 근거 확인은 넉넉히 */
const SPOT_CANDIDATES = 8;
/** 명소 중 카페는 한 곳까지 (코스 첫 장소가 이미 카페라서 명소 칸은 트리·조명 보러 가는 곳 위주로) */
const MAX_CAFE_SPOTS = 1;
/** 명소 칸 순서: 검색 순서 그대로, 카페만 맨 뒤로 (트리·조명 보러 가는 곳을 먼저) */
const spotOrder = (p: Place) => (CAFE_CATEGORY.test(p.category) ? 1 : 0);
/**
 * 같은 백화점의 건물·관은 하나로 본다: "신세계백화점 본점 더 리저브"·"… 더 헤리티지" → "신세계백화점 본점",
 * "롯데백화점 에비뉴엘 잠실점"·"롯데백화점 잠실점" → "롯데백화점 잠실점", "쥬디스태화백화점신관" → "쥬디스태화백화점"
 */
function storeKey(p: Place) {
  if (!/백화점|쇼핑몰|아울렛/.test(p.category)) return p.id;
  const [first, ...rest] = p.name.split(/\s+/);
  const branch = rest.find((w) => /점$/.test(w)) ?? rest[0] ?? "";
  return `${first.replace(/(본관|신관|별관)$/, "")} ${branch}`.trim();
}
/** 근거가 확인된 후보에서 명소 칸을 채운다 (shownKeys: 앞 동네에 이미 나온 곳) */
function chooseSpots<T extends Place>(found: T[], shownKeys: Set<string>) {
  const keys = new Set(shownKeys);
  let cafes = 0;
  const out: T[] = [];
  for (const p of found) {
    const key = storeKey(p);
    if (keys.has(key) || keys.has(p.id)) continue;
    if (CAFE_CATEGORY.test(p.category)) {
      if (cafes >= MAX_CAFE_SPOTS) continue;
      cafes += 1;
    }
    keys.add(key);
    out.push(p);
  }
  return out.sort((a, b) => spotOrder(a) - spotOrder(b)).slice(0, SPOTS_PER_AREA);
}
/**
 * 명소 근거: 블로그 글에 장소 이름과 "크리스마스"가 함께 나와야 한다.
 * (예전엔 "트리"도 받아서 "페이스트리"·"스트리트" 같은 말에 걸렸다 — 페이지 설명과 다르게)
 */
const EVIDENCE: Trend = { keyword: "크리스마스", label: "크리스마스" };
const SPOTS_PER_AREA = 4;
const DINNER_PER_AREA = 4;

/**
 * 저녁: "맛집"으로 찾으면 리뷰 많은 칼국수·돈가스·햄버거가 나와서,
 * 기념일에 실제로 가는 레스토랑(파인다이닝·호텔·이탈리안·한정식 등)을 찾는 말로 검색한다
 */
const DINNER_KEYWORDS = ["파인다이닝", "분위기 좋은 레스토랑", "기념일 레스토랑", "호텔 레스토랑", "이탈리안", "오마카세"];
const DINNER_CATEGORY = /양식|이탈리아|프랑스|스페인|스테이크|파인다이닝|한정식|오마카세|일식당|초밥|중식당|뷔페|레스토랑|소고기구이|다이닝|와인|퓨전/;
const NOT_DINNER = /패스트푸드|햄버거|분식|칼국수|국수|돈가스|토스트|패밀리레스토랑|피자|치킨|카페|술집|요리주점|포장마차/;
const isDateDinner = (p: Place) => DINNER_CATEGORY.test(p.category) && !NOT_DINNER.test(p.category);
/** 블로그에 데이트·기념일 분위기로 나온 곳만 */
const DINNER_EVIDENCE: Trend = { keyword: "데이트", label: "데이트", searchTerms: ["기념일", "분위기", "크리스마스", "연말", "프로포즈"] };

/** 코스 첫 장소(카페) 후보 수. 고른 명소에서 가장 가까운 곳을 쓴다 */
const CAFE_POOL = 10;
/** 식후 산책으로 들를 다른 명소는 이 거리 안에서만 (멀면 빼고 저녁에서 끝낸다) */
const WALK_SPOT_MAX_METERS = 3000;

export type ChristmasArea = {
  province: Province;
  hotspot: Hotspot;
  spots: PhotoPlace[];
  dinner: PhotoPlace[];
  /** spots와 같은 순서. i번째 명소를 중심으로 짠 크리스마스 데이트 코스 (화면에서 고른 명소의 코스를 보여준다) */
  courses: CourseSnapshot[];
  /** 장소 id → 사진 (시간표 장소 옆에 붙인다. 코스에 들어간 카페 사진도 들어 있다) */
  photos: Record<string, PlacePhoto>;
};

export function christmasAreaRefs() {
  return AREAS.flatMap(([pid, hid, landmarks = []]) => {
    const province = PROVINCES.find((p) => p.id === pid);
    const hotspot = province?.hotspots.find((h) => h.id === hid);
    return province && hotspot ? [{ province, hotspot, landmarks }] : [];
  });
}

/**
 * 대표 명소는 등록된 이름으로 바로 찾는다. 해마다 장식으로 유명한 곳이라 블로그 근거 확인 없이 명소 칸 맨 앞에.
 * 못 찾으면(이름이 바뀌었거나 검색 실패) 그냥 뺀다
 */
async function findLandmarks(center: Hotspot, landmarks: Landmark[]) {
  if (landmarks.length === 0) return [];
  const found = await searchLocalMany(
    landmarks.map((l) => l.placeName),
    CHRISTMAS_REVALIDATE,
  ).catch((): Place[] => []);
  const same = (a: string, b: string) => a.replace(/\s+/g, "") === b.replace(/\s+/g, "");
  return landmarks.flatMap((l) => {
    const place = found.find((p) => same(p.name, l.placeName));
    return place ? [{ ...place, name: l.label, distance: distanceMeters(center, place) }] : [];
  });
}

/** 동네 하나가 실패해도 나머지는 보여준다. 전부 실패하면 오류 → 이전에 만든 페이지 유지 (ISR) */
export async function getChristmasAreas(): Promise<ChristmasArea[]> {
  if (!isNaverSearchEnabled()) return [];
  const results = await Promise.allSettled(
    christmasAreaRefs().map(async ({ province, hotspot, landmarks }) => {
      const query = { center: { lat: hotspot.lat, lng: hotspot.lng }, area: hotspot.name, radius: 4000, provinceId: province.id };
      const [spots, dinner, cafes] = await Promise.all([
        Promise.all([
          findLandmarks(hotspot, landmarks),
          searchSeasonalSpots(query, SPOT_KEYWORDS, EVIDENCE, SPOT_CANDIDATES, isSpot, CHRISTMAS_REVALIDATE),
        ]).then(([fixed, found]) => [...fixed, ...found.filter((p) => !fixed.some((f) => f.id === p.id))]),
        searchSeasonalSpots(query, DINNER_KEYWORDS, DINNER_EVIDENCE, DINNER_PER_AREA, isDateDinner, CHRISTMAS_REVALIDATE),
        // 코스 첫 장소용 카페 (못 찾으면 카페 없이 명소부터)
        searchPopular(getCategory("cafe")!, query, CAFE_POOL, CHRISTMAS_REVALIDATE, 0).catch((): Place[] => []),
      ]);
      return { province, hotspot, spots, dinner, cafes };
    }),
  );
  // 한 동네라도 실패하면(초당 한도 등) 오류로 끝낸다 → 하루 갱신(ISR) 때는 전에 만든 온전한 페이지를 계속 보여준다
  // 단, 배포(빌드) 때는 아직 이전 페이지가 없어서 오류를 내면 배포 전체가 실패한다 → 빌드 때만 성공한 동네만으로 만든다
  // (이때 실패한 검색이 있으면 lib/naver-local.ts가 갱신 주기를 10분으로 줄여서, 빈 페이지가 하루 동안 남지 않는다)
  const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed && process.env.NEXT_PHASE !== "phase-production-build") throw failed.reason;
  const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  // 붙어 있는 동네(명동·종로)는 같은 명소를 같이 찾는다 → 명소마다 동네 중심에서 더 가까운 탭에만 싣는다
  // (예전엔 앞 탭인 명동이 다 가져가서 종로·을지로 탭이 비었다. 청계천 축제는 종로·을지로, 신세계 본점은 명동)
  const owner = new Map<string, { area: number; distance: number }>();
  ok.forEach((area, i) => {
    for (const p of area.spots) {
      const key = storeKey(p);
      const best = owner.get(key);
      if (!best || p.distance < best.distance) owner.set(key, { area: i, distance: p.distance });
    }
  });
  // 레스토랑은 앞 동네에 나온 곳만 뒤에서 뺀다 (명소와 달리 동네마다 4곳씩 넉넉히 찾는다)
  const shown = new Set<string>();
  for (const [i, area] of ok.entries()) {
    area.spots = chooseSpots(
      area.spots.filter((p) => owner.get(storeKey(p))?.area === i),
      shown,
    );
    area.dinner = area.dinner.filter((p) => !shown.has(p.id));
    area.spots.forEach((p) => shown.add(storeKey(p)).add(p.id));
    area.dinner.forEach((p) => shown.add(p.id));
  }
  // 동네끼리 나란히 (사진 검색은 lib/naver-local.ts의 동시 호출 상한을 같이 선다)
  return Promise.all(ok.map(withCourses));
}

/** 크리스마스 사진 제목에 나올 만한 말 (없으면 사고·구인 기사 같은 엉뚱한 사진일 때가 많다) */
const XMAS_PHOTO_WORDS = /크리스마스|트리|일루미네이션|빛\s?축제|축제|페스티벌|점등|조명|불빛|장식|산타|성탄|연말|홀리데이|파사드|마켓|christmas|xmas|holiday/i;
/** 쇼핑몰 상품·무료 그림 사이트·구인 글 사진은 장소 사진이 아니다 */
const NOT_A_PLACE_PHOTO = /shop|pikbest|pngtree|crowdpic|freepik|theteams|shutterstock|alamy|istock/i;
/** 이름 낱말 중 흔한 말 (이것만 맞아서는 그 장소 사진이라고 볼 수 없다) */
const GENERIC_NAME_WORDS = new Set(["서울", "부산", "본점", "신관", "팝업", "크리스마스"]);

/**
 * 명소 사진: 가게 대표 사진(낮 외관·매장 안)보다 "이름 + 크리스마스"로 찾은 사진이 트리·조명이 켜진 모습이라 더 어울린다
 * (신세계 본점 → 미디어 파사드, 더현대 → 크리스마스 마을 장식). 네이버 정확도 순서 그대로 쓴다.
 * 제목에 명소 이름과 크리스마스 관련 말이 함께 있는 사진만 받고(사고·구인 기사, 쇼핑몰 상품 사진이 섞여서), 없으면 가게 대표 사진으로
 */
async function spotPhoto(place: Place) {
  const words = place.name
    .split(/[\s\-·()|]+/)
    .map((w) => w.replace(/[^가-힣a-zA-Z0-9]/g, "").toLowerCase())
    .filter((w) => w.length >= 2 && !GENERIC_NAME_WORDS.has(w));
  const accept = (title: string, link: string) => {
    const t = title.replace(/\s+/g, "").toLowerCase();
    return words.some((w) => t.includes(w)) && XMAS_PHOTO_WORDS.test(title) && !NOT_A_PLACE_PHOTO.test(link);
  };
  const query = place.name.includes("크리스마스") ? place.name : `${place.name} 크리스마스`;
  const scene = await searchScenePhotos(query, 1, { bySource: false, accept });
  return scene.length > 0 ? scene : searchPlacePhotos(place.name, place.address);
}

/** 명소·레스토랑에 사진을 붙이고, 명소마다 크리스마스 코스를 짠다 (코스에 들어간 카페 사진도 찾는다) */
async function withCourses(area: { province: Province; hotspot: Hotspot; spots: Place[]; dinner: Place[]; cafes: Place[] }): Promise<ChristmasArea> {
  const kw = area.hotspot.name.replace(/·/g, " ");
  const [spots, dinner] = await Promise.all([withPhotos(area.spots, spotPhoto), withPhotos(area.dinner)]);
  // 명소 목록에 나온 곳(크리스마스 카페 등)은 첫 장소 카페에서 뺀다 (같은 곳이 두 번 나오지 않게)
  const spotIds = new Set(spots.map((p) => p.id));
  const cafes = area.cafes.filter((c) => !spotIds.has(c.id));
  const courses = spots.map((spot) => buildCourse(kw, spot, spots, dinner, cafes));

  const photos: Record<string, PlacePhoto> = {};
  for (const p of [...spots, ...dinner]) if (p.photo) photos[p.id] = p.photo;
  const usedCafes = new Map<string, Place>();
  for (const st of courses.flatMap((c) => c.stops)) {
    if (st.place && !(st.place.id in photos) && !spotIds.has(st.place.id)) usedCafes.set(st.place.id, st.place);
  }
  for (const p of await withPhotos([...usedCafes.values()])) if (p.photo) photos[p.id] = p.photo;

  return { province: area.province, hotspot: area.hotspot, spots, dinner, courses, photos };
}

/** 코스에 넣을 땐 화면용 필드(photo·distance)를 뺀 장소 정보만 */
function asPlace(p: Place): Place {
  return { id: p.id, name: p.name, category: p.category, address: p.address, lat: p.lat, lng: p.lng, link: p.link };
}

/** 기준에서 가장 가까운 곳 (exclude: 이미 코스에 넣은 곳). maxMeters보다 멀면 null */
function nearestTo(base: Place, places: Place[], exclude: Place[], maxMeters = Infinity) {
  const used = new Set(exclude.flatMap((p) => [p.id, p.name]));
  const nearest = places
    .filter((p) => !used.has(p.id) && !used.has(p.name))
    .sort((a, b) => distanceMeters(base, a) - distanceMeters(base, b))[0];
  return nearest && distanceMeters(base, nearest) <= maxMeters ? nearest : null;
}

function stop(place: Place, categoryId: CategoryId, extra: Partial<CourseStop> = {}): CourseStop {
  return { key: newStopKey(), place: asPlace(place), categoryId, memo: "", ...extra };
}

/**
 * 고른 명소 중심의 크리스마스 데이트: 오후 카페 → 해 질 무렵 트리·조명 → 저녁 레스토랑 → (가까우면) 다른 명소로 식후 산책.
 * 명소가 크리스마스 카페면 그곳에서 시작해 다른 트리 명소 → 저녁 순서로.
 * 저녁은 그 명소에서 가장 가까운 레스토랑, 그다음 가까운 2곳은 Plan B (이브·당일엔 마감이 잦아서)
 */
function buildCourse(kw: string, spot: Place, spots: Place[], dinners: Place[], cafes: Place[]): CourseSnapshot {
  const picked: Place[] = [spot];
  const take = (place: Place | null) => {
    if (place) picked.push(place);
    return place;
  };
  const isCafe = (p: Place) => CAFE_CATEGORY.test(p.category);
  const otherLights = spots.filter((p) => !isCafe(p));
  const dinnerStop = (base: Place): CourseStop[] => {
    const dinner = take(nearestTo(base, dinners, picked));
    if (!dinner) return [];
    const planB = dinners.filter((d) => d.id !== dinner.id).sort((a, b) => distanceMeters(dinner, a) - distanceMeters(dinner, b));
    return [stop(dinner, "food", { memo: "크리스마스엔 꼭 미리 예약", alternates: planB.slice(0, 2).map(asPlace) })];
  };

  let stops: CourseStop[];
  if (isCafe(spot)) {
    const lights = take(nearestTo(spot, otherLights, picked, WALK_SPOT_MAX_METERS));
    stops = [
      stop(spot, "cafe", { memo: "크리스마스 장식 보며 쉬어 가기" }),
      ...(lights ? [stop(lights, "night", { stayMinutes: 75, memo: "해가 진 뒤 조명이 켜진 모습이 예뻐요" })] : []),
      ...dinnerStop(lights ?? spot),
    ];
  } else {
    const cafe = take(nearestTo(spot, cafes, picked));
    const main = stop(spot, "night", { stayMinutes: 75, memo: "해 질 무렵 도착해 조명이 켜지는 모습까지 보기" });
    const dinner = dinnerStop(spot);
    const walk = take(nearestTo(dinner[0]?.place ?? spot, otherLights, picked, WALK_SPOT_MAX_METERS));
    stops = [...(cafe ? [stop(cafe, "cafe")] : []), main, ...dinner, ...(walk ? [stop(walk, "night", { memo: "식후 조명 보며 산책" })] : [])];
  }
  return {
    title: `${kw} 크리스마스 데이트 코스`,
    stops,
    anchorKey: stops.find((st) => st.place?.id === spot.id)?.key ?? null,
    startTime: "15:30",
    // 크리스마스엔 차가 막히고 주차가 어려워 대중교통 기준 (팁에도 같은 안내)
    travelPref: "transit",
  };
}

/** 11월~12월에만 홈에서 크게 보여준다 */
export function isChristmasSeason(now = new Date()) {
  // 서버(Vercel)는 세계 표준시라 한국 시간(+9시간)으로 바꿔 달을 본다
  const month = new Date(now.getTime() + 9 * 3600_000).getUTCMonth() + 1;
  return month === 11 || month === 12;
}
