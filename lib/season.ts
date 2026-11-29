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
 * 시즌 데이트 페이지(크리스마스 /christmas, 연말·새해 /yearend)가 같이 쓰는 엔진.
 * 동네마다 시즌 명소(블로그에 시즌 말과 함께 나온 곳)·기념일 레스토랑·카페를 찾고, 명소마다 데이트 코스를 미리 짠다.
 * 시즌마다 다른 것(동네, 검색어, 업종, 사진 검색어, 코스 문구)은 SeasonConfig로 받는다 (lib/christmas.ts, lib/yearend.ts).
 */

/**
 * 그 동네 대표 시즌 명소 (검색으로는 잘 안 나와서 이름으로 바로 넣는다. 블로그 근거 확인 없이 명소 칸 맨 앞에).
 * placeName: 네이버에 등록된 이름 그대로, label: 화면에 보일 이름,
 * query: 등록 이름으로 찾으면 다른 곳이 먼저 나올 때 쓸 검색어 ("보신각"은 식당이 먼저 나와서 "종로 보신각")
 */
export type Landmark = { placeName: string; label: string; query?: string };

export type SeasonAreaRef = {
  provinceId: string;
  hotspotId: string;
  landmarks?: Landmark[];
  /** 명소를 찾는 반경(m). 기본 4km (강릉처럼 넓은 곳은 크게) */
  radius?: number;
};

/** 저녁 코스 문구 (명소가 카페면 카페 → 다른 명소 → 저녁, 아니면 카페 → 명소 → 저녁 → 식후 산책) */
export type EveningCourseCopy = {
  title: (keyword: string) => string;
  startTime: string;
  /** 명소가 카페일 때 그 카페 메모 */
  cafeSpotMemo: string;
  /** 카페 명소 다음에 들르는 명소 메모 */
  lightsMemo: string;
  /** 고른 명소 메모 */
  mainMemo: string;
  dinnerMemo: string;
  /** 식후에 들르는 가까운 다른 명소 메모 */
  walkMemo: string;
};

/** 아침 코스(새해 해돋이): 명소 → 근처 브런치 카페 → 근처 레스토랑 점심 */
export type MorningCourseCopy = {
  title: (keyword: string) => string;
  startTime: string;
  /** 아침 코스를 짤 수 있는 명소 (산·공원·해변·전망대처럼 해 뜨는 걸 보러 가는 곳) */
  isMorningSpot: (place: Place) => boolean;
  spotMemo: string;
  cafeMemo: string;
  lunchMemo: string;
};

export type SeasonConfig = {
  areas: SeasonAreaRef[];
  /** 네이버 검색 결과 보관 기간(초) = 페이지 갱신 주기 */
  revalidate: number;
  spotKeywords: string[];
  /** 명소 근거: 블로그 글에 장소 이름과 이 말이 함께 나와야 한다 */
  spotEvidence: Trend;
  isSpot: (place: Place) => boolean;
  /** 고른 뒤 거를 것(같은 백화점 건물·카페 수 제한)이 있어 근거 확인은 넉넉히 */
  spotCandidates: number;
  spotsPerArea: number;
  /** 명소 중 카페 수 상한 (코스 첫 장소가 이미 카페라서) */
  maxCafeSpots: number;
  dinnerKeywords: string[];
  dinnerEvidence: Trend;
  isDinner: (place: Place) => boolean;
  dinnerPerArea: number;
  /** 명소 사진 검색어 끝에 붙일 말 ("신세계백화점 본점 크리스마스") */
  photoSuffix: string;
  /** 명소 사진 제목에 있어야 하는 시즌 말 (없으면 사고·구인 기사 같은 엉뚱한 사진일 때가 많다) */
  photoWords: RegExp;
  evening: EveningCourseCopy;
  morning?: MorningCourseCopy;
};

export type SeasonArea = {
  province: Province;
  hotspot: Hotspot;
  spots: PhotoPlace[];
  dinner: PhotoPlace[];
  /** spots와 같은 순서. i번째 명소를 중심으로 짠 저녁 코스 (화면에서 고른 명소의 코스를 보여준다) */
  courses: CourseSnapshot[];
  /** spots와 같은 순서. 아침 코스(해돋이)를 짤 수 없는 명소는 null. 시즌에 아침 코스가 없으면 빈 배열 */
  morningCourses: (CourseSnapshot | null)[];
  /** 장소 id → 사진 (시간표 장소 옆에 붙인다. 코스에 들어간 카페·레스토랑 사진도 들어 있다) */
  photos: Record<string, PlacePhoto>;
};

const DEFAULT_RADIUS = 4000;
/** 대표 명소를 이름으로 찾을 때, 같은 이름이 여러 곳이면(응봉산 등) 동네에서 이 거리 안의 가장 가까운 곳 */
const LANDMARK_MAX_METERS = 30000;
/** 코스 첫 장소(카페) 후보 수. 고른 명소에서 가장 가까운 곳을 쓴다 */
const CAFE_POOL = 10;
/** 식후 산책으로 들를 다른 명소는 이 거리 안에서만 (멀면 빼고 저녁에서 끝낸다) */
const WALK_SPOT_MAX_METERS = 3000;
export const CAFE_CATEGORY = /카페|디저트|베이커리|제과/;

/** 쇼핑몰 상품·무료 그림 사이트·구인 글 사진은 장소 사진이 아니다 */
const NOT_A_PLACE_PHOTO = /shop|pikbest|pngtree|crowdpic|freepik|theteams|shutterstock|alamy|istock/i;
/** 출입 통제·행사 취소·사고 기사 사진은 빼다 (예: 해운대해수욕장 새해 → "입장 통제" 현수막이 걸린 옛 기사 사진) */
const BAD_NEWS_TITLE = /통제|폐쇄|금지|취소|사고|화재|코로나|구인|채용/;
/** 이름 낱말 중 흔한 말 (이것만 맞아서는 그 장소 사진이라고 볼 수 없다) */
const GENERIC_NAME_WORDS = ["서울", "부산", "본점", "신관", "팝업"];

export function seasonAreaRefs(config: SeasonConfig) {
  return config.areas.flatMap(({ provinceId, hotspotId, landmarks = [], radius = DEFAULT_RADIUS }) => {
    const province = PROVINCES.find((p) => p.id === provinceId);
    const hotspot = province?.hotspots.find((h) => h.id === hotspotId);
    return province && hotspot ? [{ province, hotspot, landmarks, radius }] : [];
  });
}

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

/**
 * 백화점은 화면에 건물 이름으로 보인다: 지점 이름 뒤에 붙은 관 이름을 뗀다
 * ("신세계백화점 본점 더 리저브" → "신세계백화점 본점"). 사람들이 찾는 이름이고, 사진도 "신세계백화점 본점 크리스마스"로 찾아
 * 미디어 파사드가 나온다. 지점 이름이 맨 끝이면("롯데백화점 에비뉴엘 잠실점") 그대로 둔다
 */
function withStoreName<T extends Place>(p: T): T {
  if (!/백화점|쇼핑몰|아울렛/.test(p.category)) return p;
  // "쥬디스태화백화점신관" → "쥬디스태화백화점" (붙은 관 이름 때문에 사진 제목과 안 맞아 사진을 못 찾았다)
  const words = p.name.split(/\s+/).map((w, i) => (i === 0 ? w.replace(/(백화점)(본관|신관|별관)$/, "$1") : w));
  const branch = words.findIndex((w, i) => i > 0 && /점$/.test(w));
  const name = (branch > 0 && branch < words.length - 1 ? words.slice(0, branch + 1) : words).join(" ");
  return name === p.name ? p : { ...p, name };
}

/** 서울에서 한강 남쪽 구. 명소·레스토랑이 강 건너편이면 데이트 동선이 끊긴다 (성수 탭에 청담 도산대로 레스토랑이 섞였다) */
const SEOUL_SOUTH_GU = new Set(["강서구", "양천구", "구로구", "금천구", "영등포구", "동작구", "관악구", "서초구", "강남구", "송파구", "강동구"]);
/** 동네 쪽을 정할 때 볼 거리: 동네 중심에서 이 안의 장소들은 강을 건너지 않았다고 본다 */
const SIDE_SAMPLE_METERS = 2000;

function seoulSide(p: Place): "north" | "south" | null {
  const [city, gu] = p.address.split(/\s+/);
  if (!city?.startsWith("서울") || !gu) return null;
  return SEOUL_SOUTH_GU.has(gu) ? "south" : "north";
}

/**
 * 서울 동네면 동네가 한강 어느 쪽인지 정하고(중심 2km 안 장소들의 다수), 같은 쪽 장소만 남기는 검사를 돌려준다.
 * 서울이 아니거나 쪽을 정할 수 없으면 모두 통과
 */
function riverSideFilter(center: Hotspot, places: Place[]): (p: Place) => boolean {
  const near = places.filter((p) => distanceMeters(center, p) <= SIDE_SAMPLE_METERS);
  const sides = (near.length > 0 ? near : places).map(seoulSide).filter((s) => s !== null);
  const south = sides.filter((s) => s === "south").length;
  const north = sides.length - south;
  if (south === north) return () => true;
  const side = south > north ? "south" : "north";
  return (p) => {
    const s = seoulSide(p);
    return s === null || s === side;
  };
}

/** 동네 이름 수준의 넓은 장소 업종 (산·공원·지역명소). 이런 곳은 더 구체적인 이름과 겹치면 뺀다 */
// 업종은 "여행,명소 > 산"처럼 꺾쇠 앞뒤에 띄어쓰기가 있다 (lib/naver-local.ts)
const BROAD_PLACE = /지역명소|자연명소|공원|(^|>)\s*산$/;
const compact = (name: string) => name.replace(/\s+/g, "");

/**
 * 한쪽 이름이 다른 쪽 이름으로 시작하면 같은 곳으로 본다 ("해운대" ⊂ "해운대해수욕장", "남산" ⊂ "남산공원" — 11/29 연말 페이지 점검).
 * 짧은 쪽이 산·공원·지역명소일 때만 (석촌호수와 "석촌호수 ○○축제"처럼 장소와 그곳 행사는 둘 다 둔다)
 */
function overlapsBroadly(a: Place, b: Place) {
  const [short, long] = compact(a.name).length <= compact(b.name).length ? [a, b] : [b, a];
  return compact(long.name).startsWith(compact(short.name)) && BROAD_PLACE.test(short.category);
}

/** 근거가 확인된 후보에서 명소 칸을 채운다 (shownKeys: 앞 동네에 이미 나온 곳). 검색 순서 그대로, 카페만 맨 뒤로 */
function chooseSpots<T extends Place>(config: SeasonConfig, found: T[], shownKeys: Set<string>) {
  const keys = new Set(shownKeys);
  let cafes = 0;
  const out: T[] = [];
  for (const p of found) {
    const key = storeKey(p);
    if (keys.has(key) || keys.has(p.id)) continue;
    if (CAFE_CATEGORY.test(p.category)) {
      if (cafes >= config.maxCafeSpots) continue;
      cafes += 1;
    }
    // 이미 고른 곳과 겹치면 더 구체적인(이름이 긴) 쪽을 그 자리에 둔다
    const same = out.findIndex((q) => overlapsBroadly(q, p));
    if (same >= 0) {
      if (compact(p.name).length > compact(out[same].name).length) out[same] = withStoreName(p);
      keys.add(key);
      continue;
    }
    keys.add(key);
    out.push(withStoreName(p));
  }
  const order = (p: Place) => (CAFE_CATEGORY.test(p.category) ? 1 : 0);
  return out.sort((a, b) => order(a) - order(b)).slice(0, config.spotsPerArea);
}

/**
 * 대표 명소는 등록된 이름으로 바로 찾는다. 같은 이름이 여러 곳이면 동네에서 가장 가까운 곳.
 * 못 찾으면(이름이 바뀌었거나 검색 실패) 그냥 뺀다
 */
async function findLandmarks(config: SeasonConfig, center: Hotspot, landmarks: Landmark[]) {
  if (landmarks.length === 0) return [];
  const found = await searchLocalMany(
    landmarks.map((l) => l.query ?? l.placeName),
    config.revalidate,
  ).catch((): Place[] => []);
  const same = (a: string, b: string) => a.replace(/\s+/g, "") === b.replace(/\s+/g, "");
  return landmarks.flatMap((l) => {
    const place = found
      .filter((p) => same(p.name, l.placeName))
      .map((p) => ({ ...p, name: l.label, distance: distanceMeters(center, p) }))
      .filter((p) => p.distance <= LANDMARK_MAX_METERS)
      .sort((a, b) => a.distance - b.distance)[0];
    return place ? [place] : [];
  });
}

/** 동네 하나가 실패해도 나머지는 보여준다. 전부 실패하면 오류 → 이전에 만든 페이지 유지 (ISR) */
export async function getSeasonAreas(config: SeasonConfig): Promise<SeasonArea[]> {
  if (!isNaverSearchEnabled()) return [];
  const results = await Promise.allSettled(
    seasonAreaRefs(config).map(async ({ province, hotspot, landmarks, radius }) => {
      const query = { center: { lat: hotspot.lat, lng: hotspot.lng }, area: hotspot.name, radius, provinceId: province.id };
      const [spots, dinner, cafes] = await Promise.all([
        Promise.all([
          findLandmarks(config, hotspot, landmarks),
          searchSeasonalSpots(query, config.spotKeywords, config.spotEvidence, config.spotCandidates, config.isSpot, config.revalidate),
        ]).then(([fixed, found]) => [...fixed, ...found.filter((p) => !fixed.some((f) => f.id === p.id))]),
        searchSeasonalSpots(query, config.dinnerKeywords, config.dinnerEvidence, config.dinnerPerArea, config.isDinner, config.revalidate),
        // 코스 첫 장소용 카페 (못 찾으면 카페 없이 명소부터)
        searchPopular(getCategory("cafe")!, query, CAFE_POOL, config.revalidate, 0).catch((): Place[] => []),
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
    // 서울 동네는 한강 같은 쪽 장소만 (명소·레스토랑·코스 첫 카페)
    const onSide = riverSideFilter(area.hotspot, [...area.spots, ...area.dinner, ...area.cafes]);
    area.spots = chooseSpots(
      config,
      area.spots.filter((p) => owner.get(storeKey(p))?.area === i && onSide(p)),
      shown,
    );
    area.dinner = area.dinner.filter((p) => !shown.has(p.id) && onSide(p));
    area.cafes = area.cafes.filter(onSide);
    area.spots.forEach((p) => shown.add(storeKey(p)).add(p.id));
    area.dinner.forEach((p) => shown.add(p.id));
  }
  // 동네끼리 나란히 (사진 검색은 lib/naver-local.ts의 동시 호출 상한을 같이 선다)
  return Promise.all(ok.map((area) => withCourses(config, area)));
}

/**
 * 명소 사진: 가게 대표 사진(낮 외관·매장 안)보다 "이름 + 시즌 말"로 찾은 사진이 시즌 모습이라 더 어울린다
 * (신세계 본점 크리스마스 → 미디어 파사드). 네이버 정확도 순서 그대로 쓴다.
 * 제목에 명소 이름과 시즌 말이 함께 있는 사진만 받고(사고·구인 기사, 쇼핑몰 상품 사진이 섞여서), 없으면 가게 대표 사진으로
 */
async function spotPhoto(config: SeasonConfig, place: Place) {
  const generic = new Set([...GENERIC_NAME_WORDS, config.photoSuffix]);
  const words = place.name
    .split(/[\s\-·()|]+/)
    .map((w) => w.replace(/[^가-힣a-zA-Z0-9]/g, "").toLowerCase())
    .filter((w) => w.length >= 2 && !generic.has(w));
  const accept = (title: string, link: string) => {
    const t = title.replace(/\s+/g, "").toLowerCase();
    return (
      words.some((w) => t.includes(w)) && config.photoWords.test(title) && !BAD_NEWS_TITLE.test(title) && !NOT_A_PLACE_PHOTO.test(link)
    );
  };
  const query = place.name.includes(config.photoSuffix) ? place.name : `${place.name} ${config.photoSuffix}`;
  const scene = await searchScenePhotos(query, 1, { bySource: false, accept });
  if (scene.length > 0) return scene;
  // 백화점은 가게 대표 사진으로 가면 식품관 음식 사진이 나온다 ("갤러리아백화점 명품관 WEST" → 샐러드, 11/29 점검).
  // 관·매장 이름까지 붙은 긴 이름이면 앞 두 낱말로 한 번 더 찾고("갤러리아백화점 명품관 크리스마스"), 그래도 없으면 사진 없이 둔다
  // (화면엔 시즌 그림 글자). "쥬디스태화백화점"처럼 건물 이름뿐이면 가게 대표 사진(건물 외관)으로
  if (/백화점|쇼핑몰|아울렛/.test(place.category)) {
    const short = place.name.split(/\s+/).slice(0, 2).join(" ");
    if (short !== place.name) return searchScenePhotos(`${short} ${config.photoSuffix}`, 1, { bySource: false, accept });
  }
  return searchPlacePhotos(place.name, place.address);
}

/** 명소·레스토랑에 사진을 붙이고, 명소마다 코스를 짠다 (코스에 들어간 카페 사진도 찾는다) */
async function withCourses(
  config: SeasonConfig,
  area: { province: Province; hotspot: Hotspot; spots: Place[]; dinner: Place[]; cafes: Place[] },
): Promise<SeasonArea> {
  const kw = area.hotspot.name.replace(/·/g, " ");
  const [spots, dinner] = await Promise.all([withPhotos(area.spots, (p) => spotPhoto(config, p)), withPhotos(area.dinner)]);
  // 명소 목록에 나온 곳(크리스마스 카페 등)은 첫 장소 카페에서 뺀다 (같은 곳이 두 번 나오지 않게)
  const spotIds = new Set(spots.map((p) => p.id));
  const cafes = area.cafes.filter((c) => !spotIds.has(c.id));
  const courses = spots.map((spot) => buildEveningCourse(config, kw, spot, spots, dinner, cafes));
  const morning = config.morning;
  const morningCourses = morning ? spots.map((spot) => (morning.isMorningSpot(spot) ? buildMorningCourse(morning, kw, spot, dinner, cafes) : null)) : [];

  const photos: Record<string, PlacePhoto> = {};
  for (const p of [...spots, ...dinner]) if (p.photo) photos[p.id] = p.photo;
  const usedCafes = new Map<string, Place>();
  for (const st of [...courses, ...morningCourses].flatMap((c) => c?.stops ?? [])) {
    if (st.place && !(st.place.id in photos) && !spotIds.has(st.place.id)) usedCafes.set(st.place.id, st.place);
  }
  for (const p of await withPhotos([...usedCafes.values()])) if (p.photo) photos[p.id] = p.photo;

  return { province: area.province, hotspot: area.hotspot, spots, dinner, courses, morningCourses, photos };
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

/** 레스토랑 한 곳 + 그다음 가까운 2곳은 Plan B (시즌엔 마감이 잦아서) */
function restaurantStop(base: Place, dinners: Place[], picked: Place[], memo: string): CourseStop[] {
  const dinner = nearestTo(base, dinners, picked);
  if (!dinner) return [];
  picked.push(dinner);
  const planB = dinners.filter((d) => d.id !== dinner.id).sort((a, b) => distanceMeters(dinner, a) - distanceMeters(dinner, b));
  return [stop(dinner, "food", { memo, alternates: planB.slice(0, 2).map(asPlace) })];
}

/**
 * 고른 명소 중심의 저녁 데이트: 오후 카페 → 해 질 무렵 명소 → 저녁 레스토랑 → (가까우면) 다른 명소로 식후 산책.
 * 명소가 카페면 그곳에서 시작해 다른 명소 → 저녁 순서로.
 */
function buildEveningCourse(config: SeasonConfig, kw: string, spot: Place, spots: Place[], dinners: Place[], cafes: Place[]): CourseSnapshot {
  const copy = config.evening;
  const picked: Place[] = [spot];
  const take = (place: Place | null) => {
    if (place) picked.push(place);
    return place;
  };
  const isCafe = (p: Place) => CAFE_CATEGORY.test(p.category);
  const otherLights = spots.filter((p) => !isCafe(p));

  let stops: CourseStop[];
  if (isCafe(spot)) {
    const lights = take(nearestTo(spot, otherLights, picked, WALK_SPOT_MAX_METERS));
    stops = [
      stop(spot, "cafe", { memo: copy.cafeSpotMemo }),
      ...(lights ? [stop(lights, "night", { stayMinutes: 75, memo: copy.lightsMemo })] : []),
      ...restaurantStop(lights ?? spot, dinners, picked, copy.dinnerMemo),
    ];
  } else {
    const cafe = take(nearestTo(spot, cafes, picked));
    const main = stop(spot, "night", { stayMinutes: 75, memo: copy.mainMemo });
    const dinner = restaurantStop(spot, dinners, picked, copy.dinnerMemo);
    const walk = take(nearestTo(dinner[0]?.place ?? spot, otherLights, picked, WALK_SPOT_MAX_METERS));
    stops = [...(cafe ? [stop(cafe, "cafe")] : []), main, ...dinner, ...(walk ? [stop(walk, "night", { memo: copy.walkMemo })] : [])];
  }
  return {
    title: copy.title(kw),
    stops,
    anchorKey: stops.find((st) => st.place?.id === spot.id)?.key ?? null,
    startTime: copy.startTime,
    // 시즌엔 차가 막히고 주차가 어려워 대중교통 기준 (페이지 팁에도 같은 안내)
    travelPref: "transit",
  };
}

/** 아침 코스(새해 해돋이): 명소에서 해 보기 → 가까운 카페에서 몸 녹이기 → 가까운 레스토랑에서 새해 첫 식사 */
function buildMorningCourse(copy: MorningCourseCopy, kw: string, spot: Place, dinners: Place[], cafes: Place[]): CourseSnapshot {
  const picked: Place[] = [spot];
  const cafe = nearestTo(spot, cafes, picked);
  if (cafe) picked.push(cafe);
  const stops: CourseStop[] = [
    stop(spot, "park", { stayMinutes: 60, memo: copy.spotMemo }),
    // 새벽에 나와 추우니 카페에서 넉넉히 쉬고, 점심은 가게들이 여는 11시 전후에 맞춘다
    ...(cafe ? [stop(cafe, "cafe", { stayMinutes: 150, memo: copy.cafeMemo })] : []),
    ...restaurantStop(cafe ?? spot, dinners, picked, copy.lunchMemo),
  ];
  return {
    title: copy.title(kw),
    stops,
    anchorKey: stops[0].key,
    startTime: copy.startTime,
    travelPref: "transit",
  };
}
