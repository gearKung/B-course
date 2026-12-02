/** 슬롯 카테고리 정의. keywords는 네이버 지역 검색에서 "지역 힌트 + keyword"로 각각 검색해 합친다 (검색당 5건 제한이라 여러 개) */
export const CATEGORIES = [
  { id: "cafe", label: "카페/디저트", emoji: "☕", keywords: ["카페", "디저트", "베이커리"] },
  { id: "food", label: "식당/맛집", emoji: "🍽️", keywords: ["맛집", "식당", "레스토랑"] },
  { id: "culture", label: "문화/전시", emoji: "🎨", keywords: ["전시", "미술관", "박물관"] },
  { id: "park", label: "공원/산책", emoji: "🌳", keywords: ["공원", "산책로", "정원"] },
  // "루프탑"은 1~2층 평범한 카페가 대부분이라(11/25 실제 검색) "야경 명소"로 바꿨다
  { id: "night", label: "야경/전망대", emoji: "🌃", keywords: ["야경", "전망대", "야경 명소"] },
  { id: "bar", label: "와인/바", emoji: "🍷", keywords: ["와인바", "칵테일바", "술집"] },
  { id: "tour", label: "관광/명소", emoji: "🏞️", keywords: ["관광지", "명소", "가볼만한곳"] },
  { id: "activity", label: "체험/액티비티", emoji: "🎡", keywords: ["체험", "공방", "액티비티"] },
  { id: "stay", label: "숙소/글램핑", emoji: "🏕️", keywords: ["호텔", "펜션", "글램핑"] },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  emoji: string;
  keywords: readonly string[];
}>;

export type Category = (typeof CATEGORIES)[number];
export type CategoryId = Category["id"];

/**
 * 홈 인기 장소에서만 더 넓게 찾을 때 덧붙이는 검색어 (검색 한 번에 5곳뿐이라 말을 바꿔 여러 번 찾는다).
 * 지역 안내 페이지는 매일 자동 갱신돼 호출이 많으므로 여기까지 쓰지 않는다.
 */
export const MORE_KEYWORDS: Record<CategoryId, readonly string[]> = {
  // "오픈런·웨이팅"은 누적 리뷰는 적어도 요즘 줄 서는 곳이 잡힌다 (난포·베통·코끼리베이글 등)
  cafe: ["오픈런", "브런치", "감성카페", "디저트카페", "케이크"],
  food: ["오픈런", "웨이팅 맛집", "데이트 맛집", "파스타", "고기집", "일식"],
  culture: ["갤러리", "팝업스토어", "전시회"],
  park: ["숲", "호수공원", "산책"],
  // "야경 산책" → 한강공원·낙산공원·선유도공원, "야경 맛집" → 63빌딩 59층 같은 높은 층 식당
  // ("뷰 맛집"은 이름에 "뷰"만 들어간 1층 카페, "스카이라운지"는 예식장이 섞여 뺐다)
  night: ["야경 산책", "야경 맛집"],
  bar: ["이자카야", "하이볼", "펍", "포차"],
  tour: ["데이트 코스", "놀거리", "명소 추천"],
  activity: ["방탈출", "원데이클래스", "만들기 체험", "볼링"],
  stay: ["호캉스", "게스트하우스", "리조트"],
};

export function getCategory(id: string | null | undefined): Category | undefined {
  return CATEGORIES.find((c) => c.id === id);
}

export function isCategoryId(id: unknown): id is CategoryId {
  return typeof id === "string" && CATEGORIES.some((c) => c.id === id);
}

/** 네이버 업종 문자열 → 우리 카테고리. 카페·술집이 "음식점"에 묶이지 않도록 구체적인 것부터 검사 */
const CATEGORY_PATTERNS: [CategoryId, RegExp][] = [
  ["stay", /숙박|호텔|펜션|모텔|리조트|게스트하우스|글램핑|캠핑장|한옥스테이/],
  ["cafe", /카페|디저트|베이커리|제과|빙수|떡|한과|아이스크림|도넛|초콜릿|와플|케이크|베이글/],
  ["bar", /술집|와인|칵테일|바\(BAR\)|포차|이자카야|맥주|요리주점|루프탑/],
  ["culture", /전시|미술관|박물관|갤러리|공연|문화|영화관|팝업/],
  ["night", /전망대|야경|타워/],
  ["activity", /체험|공방|테마파크|놀이공원|아쿠아리움|레저|서핑|방탈출|스포츠|케이블카|레일바이크|보드게임|사진관/],
  ["tour", /관광|명소|여행|유적|사적|고궁|한옥마을|전통마을|해변|폭포|계곡|사찰|테마거리/],
  ["park", /공원|산책|정원|수목원|해수욕장/],
  [
    "food",
    /음식|한식|양식|일식|중식|분식|요리|식당|레스토랑|뷔페|고기|국수|치킨|피자|스테이크|돈가스|초밥|라멘|파스타|햄버거|샐러드|브런치|곱창|국밥|냉면|해산물|횟집|백반|이탈리아|프랑스|멕시코|베트남|태국|아시아/,
  ],
];

const PATTERN_BY_ID = new Map(CATEGORY_PATTERNS);

export function inferCategoryId(categoryText: string | null | undefined): CategoryId | null {
  if (!categoryText) return null;
  return CATEGORY_PATTERNS.find(([, pattern]) => pattern.test(categoryText))?.[0] ?? null;
}

/** 코스에 넣을 일이 없는 생활 편의 업종 (검색어와 상관없이 지역 검색에 섞여 나온다) */
/**
 * 데이트·약속 코스에 맞지 않는 업종 (생활 편의·병원·학원 등, 키즈카페·어린이 직업체험 같은 아이 대상 시설 포함).
 * 광고·인쇄 업체는 업종 이름의 "전시광고"가 실내 데이트(전시)로 잘못 걸려 빼 둔다
 */
const EXCLUDED_PATTERN =
  /편의점|병원|의원|치과|한의원|약국|미용|헤어|네일|피부|성형|부동산|학원|교습|은행|주차|마트|슈퍼|세탁|휴대폰|통신|정비|주유|안경|사무소|협회|회사|기업|교회|성당|어린이집|유치원|학교|관공서|우체국|택배|인테리어|철물|공구|가구|자동차|보험|세무|법률|노래방|PC방|키즈|어린이|직업체험|유아|광고|마케팅|인쇄|간판/;

/**
 * 야경 탭에 넣을 업종. 네이버 업종에 "전망대·야경·타워"가 붙은 곳은 서울 전체에서도 8곳뿐인데,
 * 실제 "야경" 검색 결과는 공원·산·고궁·다리·한강·해변·유람선·케이블카가 대부분이다 (11/25 실제 검색으로 확인:
 * 반포 한강공원, 응봉산, 경복궁, 마포대교, 여의도 이랜드크루즈, 남산케이블카, 광안리해수욕장 등).
 * 야경 검색어로 찾은 장소에만 쓰는 규칙이라 "야경을 볼 수 있는 곳"이면 받는다
 */
// 업종은 "여행,명소 > 산"처럼 꺾쇠 앞뒤에 띄어쓰기가 있다 (lib/naver-local.ts). 예전엔 ">산$"이라 응봉산 같은 산이 빠졌다
const NIGHT_VIEW_PATTERN =
  /전망대|야경|타워|공원|궁궐|고궁|성곽|강,하천|교량|다리|해변|해수욕장|호수|유람선|관광선|케이블카|팔각정|지역명소|>\s*산$/;
/**
 * 식당·카페·술집은 이 층 이상이거나 이름에 아래 말이 있을 때만 야경 탭에 (워킹온더클라우드 59층, 바81 81층, 마운트 15층).
 * "야경"은 이름에서 보지 않는다 — "다이닝야경"처럼 상호일 뿐인 1층 이자카야가 걸렸다
 */
const MIN_VIEW_FLOOR = 5;
const VIEW_NAME_PATTERN = /스카이|루프탑|전망|sky|rooftop/i;

/** 주소 속 가장 높은 층 ("63빌딩 59층" → 59, "7F-8F" → 8, "117~123층" → 123). 지하층은 뺀다 */
function highestFloor(address: string) {
  let max = 0;
  for (const m of address.matchAll(/(지하\s*)?(\d{1,3})\s*(?:층|F(?![a-z]))/gi)) {
    if (!m[1]) max = Math.max(max, Number(m[2]));
  }
  return max;
}

/**
 * 야경 탭에 보여줄 곳: 야경을 볼 수 있는 업종이거나, 높은 층(또는 이름이 스카이·루프탑)인 식당·카페·술집.
 * 낮은 층 식당·카페는 "야경 맛집"·"야경" 검색에 섞여 나와도 뺀다 (도넛 가게, 2층 와인바 등)
 */
function isNightSpot(categoryText: string, place?: { name: string; address: string }) {
  if (NIGHT_VIEW_PATTERN.test(categoryText)) return true;
  const inferred = inferCategoryId(categoryText);
  if (!place || (inferred !== "food" && inferred !== "cafe" && inferred !== "bar")) return false;
  return highestFloor(place.address) >= MIN_VIEW_FLOOR || VIEW_NAME_PATTERN.test(place.name);
}

/**
 * 데이트 목적지로 보기 어려운 대형 체인 (어디에나 있는 커피·빵·분식·피자 체인). 이름 앞(띄어쓰기 무시)으로 본다.
 * 교수님 피드백(11/30): 브랜드 검색량이 커서 "스타벅스 한국프레스센터점"이 서울 카페 11위에 올라 코스의 첫 장소(앵커)가 됐다.
 * 직접 검색해서 담는 건 그대로 된다 (추천 목록에서만 뺀다)
 */
const CHAIN_BRAND =
  /^(스타벅스|투썸플레이스|이디야|메가엠지씨|메가MGC|메가커피|컴포즈커피|빽다방|할리스|파스쿠찌|커피빈|엔제리너스|탐앤탐스|폴바셋|더벤티|매머드커피|공차|바나프레소|텐퍼센트커피|커피에반하다|하삼동커피|카페베네|드롭탑|요거프레소|파리바게뜨|뚜레쥬르|배스킨라빈스|던킨|크리스피크림|김밥천국|김가네|고봉민김밥|바르다김선생|본죽|본도시락|한솥|이삭토스트|서브웨이|써브웨이|홍콩반점|역전우동|신전떡볶이|엽기떡볶이|명랑핫도그|교촌치킨|도미노피자|피자헛|파파존스|미스터피자)/i;

/** 백화점·쇼핑몰 안 매장을 가리키는 낱말 ("IFC몰점", "더현대서울점", "강동아이파크더리버몰점"). "몰트위스키바"처럼 몰로 시작만 하는 말은 아니다 */
const isMallWord = (w: string) => /백화점|아울렛|쇼핑몰|스타필드|더현대|타임스퀘어/.test(w) || /몰(점)?$/.test(w) || /^IFC/i.test(w);

/**
 * 추천 목록의 카페·식당·바로 낼 만한 곳인지: 대형 체인이 아니고, 백화점·몰 안 매장이 아닐 것
 * (이름 둘째 낱말부터나 주소에 몰 이름이 있으면 매장 안 가게. 노티드 IFC몰점, 와인웍스 더현대서울점 등).
 * 데이트 목적지 자체인 곳(별마당 도서관, 롯데월드타워 전망대 식당)은 이 업종이 아니거나 주소에 몰 이름이 없어 그대로 남는다
 */
/** 대형 체인 이름인지 ("스타벅스 한국프레스센터점", 자동 유행어 "스타벅스") */
export function isChainBrand(name: string) {
  return CHAIN_BRAND.test(name.replace(/\s+/g, ""));
}

export function isDateDestination(place: { name: string; address: string }) {
  if (isChainBrand(place.name)) return false;
  const words = [...place.name.split(/\s+/).slice(1), ...place.address.split(/\s+/)];
  return !words.some(isMallWord);
}

/** 체인·매장 안 가게를 거르는 업종 (명소·전시·야경은 몰 안에 있어도 목적지라서 거르지 않는다) */
const DESTINATION_CHECKED = new Set<CategoryId>(["cafe", "food", "bar"]);

/**
 * 추천 목록에 보여줄 장소인지: 생활 편의 업종이 아니고, 요청한 카테고리의 업종일 것.
 * place(이름·주소)를 넘기면 야경 탭에서 높은 층 식당·바도 받고, 카페·식당·바에선 체인·매장 안 가게를 뺀다
 */
export function isRelevantPlace(categoryText: string, categoryId?: CategoryId, place?: { name: string; address: string }) {
  if (EXCLUDED_PATTERN.test(categoryText)) return false;
  if (categoryId === "night") return isNightSpot(categoryText, place);
  if (place && categoryId && DESTINATION_CHECKED.has(categoryId) && !isDateDestination(place)) return false;
  // 네이버는 카페·술집도 "음식점 > 카페,디저트"처럼 분류해서 "음식" 규칙에 걸린다. 맛집 목록엔 카페·바를 빼고
  if (categoryId === "food") {
    const inferred = inferCategoryId(categoryText);
    if (inferred === "cafe" || inferred === "bar") return false;
    // 데이트·약속 코스 추천이라 햄버거·패스트푸드 체인은 맛집 추천에서 뺀다 (직접 검색해서 담는 건 그대로 가능)
    if (/햄버거|패스트푸드/.test(categoryText)) return false;
  }
  // 키즈카페·애견카페 같은 놀이 공간은 "카페" 목록에서 뺀다 (데이트·약속 카페가 아님)
  if (categoryId === "cafe" && /키즈|놀이|애견카페|고양이카페|만화카페|보드게임카페|룸카페/.test(categoryText)) return false;
  return categoryId ? (PATTERN_BY_ID.get(categoryId)?.test(categoryText) ?? true) : true;
}

/** 추천 카테고리 우선순위 (코스에서 자주 이어지는 순). 숙소는 직접 고를 때만 */
export const SUGGESTION_ORDER: CategoryId[] = ["food", "cafe", "tour", "culture", "activity", "night", "park", "bar"];

/** 장소를 아직 안 정한 칸에 쓰는 짧은 이름 ("☕ 카페 · 어디 갈지 아직 안 정했어요") */
const PLACEHOLDER_NAMES: Record<CategoryId, string> = {
  cafe: "카페",
  food: "식당",
  culture: "전시",
  park: "산책",
  night: "야경",
  bar: "술집",
  tour: "구경",
  activity: "체험",
  stay: "숙소",
};

/** 정하지 않은 칸 이름: 그림 글자와 짧은 이름 (종류도 없으면 "장소") */
export function placeholderName(id: CategoryId | null | undefined) {
  const category = getCategory(id);
  return category ? { emoji: category.emoji, name: PLACEHOLDER_NAMES[category.id] } : { emoji: "📍", name: "장소" };
}

/** "카페로" / "식당으로" (받침이 있으면 "으로", ㄹ 받침이면 "로") */
export function withRo(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${word}로`;
  const jong = code % 28;
  return jong === 0 || jong === 8 ? `${word}로` : `${word}으로`;
}
