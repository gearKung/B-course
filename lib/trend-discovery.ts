import "server-only";
import { CATEGORIES, isChainBrand } from "@/lib/course/categories";
import { PROVINCES } from "@/lib/course/regions";
import { EXCLUDED_TREND_TERMS } from "@/lib/course/trends";
import { searchRecentBlogPosts } from "@/lib/naver-local";

/**
 * 최신 블로그 글에서 "요즘 뜨는" 후보 키워드를 자동으로 찾는다.
 *
 * 1) 유행을 다루는 글이 모이는 검색어(SEED_QUERIES)로 최신 블로그 글을 모은다.
 * 2) 글마다 단어를 뽑아(조사 제거) 몇 개의 글에 나왔는지 센다.
 * 3) 평범한 후기 글(BASELINE_QUERIES)에서도 자주 나오는 단어는 유행이 아니라 일반 단어라서 점수를 깎는다.
 *    점수 = 유행 글 등장 수 ÷ (일반 글 등장 수 + 1)
 * 4) 상위 후보를 넘기면, lib/trend-ranking.ts가 데이터랩 검색량이 실제로 오른 것만 남긴다.
 *
 * 형태소 분석기 없이 규칙으로 단어를 뽑기 때문에 엉뚱한 단어가 섞일 수 있다.
 * 그래서 데이터랩 검증을 거치고, 계속 걸리는 단어는 EXCLUDED_TREND_TERMS에 추가한다.
 */

/** 유행·오픈런·웨이팅 이야기가 모이는 검색어 */
const SEED_QUERIES = [
  "요즘 핫한 디저트",
  "요즘 유행 디저트",
  "오픈런 디저트",
  "품절대란 디저트",
  "웨이팅 맛집 요즘",
  "요즘 유행하는 음식",
  "신상 디저트 맛집",
  "요즘 뜨는 카페 메뉴",
  // 디저트만 보면 샌드위치·식당 브랜드(파작 등)를 놓쳐서 식당 쪽 유행 글도 모은다
  "오픈런 맛집",
  "요즘 핫플 맛집",
  "줄서서 먹는 맛집",
];

/**
 * 비교용 평범한 글 (여기서도 흔한 단어 = 유행어가 아님).
 * 기준 글이 적으면 "세상", "기사", "브랜드" 같은 일반 단어가 유행어로 잡히므로 일상·후기 글을 넉넉히 모은다.
 */
const BASELINE_QUERIES = ["카페 후기", "맛집 후기", "데이트 코스 후기", "일상 블로그", "주말 일상", "여행 후기", "제품 후기"];

/** 후보로 넘길 최대 개수 (데이터랩 5개 묶음 × 5회). 규칙 추출이라 잡음이 섞이니 넉넉히 넘기고 검색량으로 거른다 */
const MAX_CANDIDATES = 25;
/** 서로 다른 글 몇 개 이상에서 나와야 후보가 되는지 */
const MIN_POSTS = 3;

/** 단어 끝 조사·어미 (긴 것부터 하나만 뗀다). 떼어도 되는지는 wordsOf에서 확인한다 */
const JOSA = /(에서는|에서도|으로는|이라는|이라고|라는|라고|에서|으로|이랑|까지|부터|처럼|보다|에는|에게|한테|이나|인데|이에요|예요|입니다|이고|하고|들이|들은|들을|들도|들|랑|은|는|이|가|을|를|에|의|도|로|과|와|만|요)$/;

/**
 * 유행어가 아닌데 유행 글에 자주 나오는 말.
 * 마지막 두 줄은 가게 이름에 흔히 붙는 말 — 지역 검색에 "백년손님·단골손님·사랑빵손님"이 나와 먹거리 키워드 확인을 통과하고,
 * 이름에 그 말이 있으면 블로그 근거 확인도 그냥 통과해서 "🔥 요즘 뜨는 손님", "🔥 테이블"(더테이블·라따블)이 떴다 (11/29)
 */
const STOPWORDS = new Set(
  `맛집 카페 디저트 오픈런 웨이팅 후기 리뷰 추천 내돈내산 방문 메뉴 가격 위치 주차 영업시간 영업 오늘 어제 이번 요즘 최근 진짜 정말 너무 완전 최고 대박 인기 유행
  핫한 핫플 핫플레이스 신상 품절 대란 품절대란 줄서서 먹는 먹어 먹었 먹으러 먹고 맛있 맛있는 맛있어 맛있게 맛도 맛이 달달 달콤 빵집 베이커리 데이트 주말 평일 친구 가족
  포장 배달 매장 사장님 직원 시간 사람 사람들 블로그 포스팅 이웃 사진 오픈 대기 예약 구매 구입 판매 주문 시식 재구매 선물 택배 온라인 가게 맛 음식 간식 빵 커피 음료 케이크
  아이 우리 저희 그냥 제가 저도 같이 함께 처음 다시 정도 생각 느낌 하나 두개 세개 이렇게 그래서 그리고 하지만 근데 혹시 역시 꼭 바로 여기 거기 이곳 그곳 근처 주변
  유행하는 요즘핫한 디저트맛집 카페추천 맛집추천 서울맛집 서울카페 신상카페 신상맛집 핫한디저트 유행디저트 요즘유행 인스타 인스타그램 유튜브 틱톡 SNS 화제 난리
  분위기 인테리어 가성비 양도 가격대 리필 웨이팅이 대기열 번호표 캐치테이블 테이블링 네이버 예약제 오픈시간 마감 재료 소진 품절임박 한정 한정판 한정수량 출시 신메뉴
  월요일 화요일 수요일 목요일 금요일 토요일 일요일 오전 오후 아침 점심 저녁 1월 2월 3월 4월 5월 6월 7월 8월 9월 10월 11월 12월 년도 올해 작년
  요약 기사 뉴스 에디터 번쯤 한번쯤 정리 소개 총정리 모음 리스트 순위 랭킹 이유 비결 방법 종류 가지 브랜드 상품 제품 시즌 트렌드
  식감 사이 소식 비주얼 재고 코너 무엇 반찬 라인업 성공 사랑 등등 입맛 물가 오히려 한때 카운터 구성 퀄리티 사이즈 종류별 개수 가득 모양 색감 향 단맛 비율
  기본 기본맛 오리지널 대표 대표메뉴 시그니처 인기메뉴 대부분 다들 모두 각각 마지막 처음엔 요즘엔 요새 예전 옛날 지금 당시 이제 벌써 아직 계속 항상 가끔 자주
  얘기 이야기 비싼 싼 싶을 부터 구하기 매대 수량 바람 열풍 인기몰이 화제성 디저트류 빵류 음료류
  날씨 취향 생각보다 그래 그래도 그럼 근데 기분 하루 일상 여유 행복 추억 감성 분위기도 요리 과일 즐기 좋아 싫어 최애 인생
  생긴 새로생긴 아니고 아니라 먹을 먹기 서서 새벽 부쩍 즐기기 들어간 나온 올라온 만든 만들어 사러 사서 가서 와서 보러
  어디 어디서 어딘가 어떤 무슨 누구 언제 어떻게 뭐 뭔가 뭘 무엇을 이거 저거 그거 이것 저것 그것 여기서 거기서 저기 이런 저런 그런 이번주 이번엔 다음 다음주 지난주
  여러 몇 많이 조금 아마 혹은 또는 정말로 진짜로 그렇게 이렇게도 하면 해서 되는 있는 없는 같은 가능 필수 강추 존맛 꿀팁 팁 정보 공유 리얼 솔직 솔직후기
  손님 단골 고객 엄마 아빠 할머니 할매 할배 이모 삼촌 언니 오빠 누나 형님 식구 백년 천년
  테이블 키친 하우스 다이닝 라운지 스튜디오 가든 플레이스 스토어 상점 주방 부엌 정원 농장 공장 창고 연구소 클럽 살롱 공간 마을 테라스 그라운드 컴퍼니`
    .split(/\s+/)
    .filter(Boolean),
);

/** 지역명·카테고리 키워드도 유행어가 아니다 */
const PLACE_WORDS = new Set([
  ...PROVINCES.flatMap((p) => [p.name, ...p.hotspots.flatMap((h) => h.name.split(/[·\s]+/))]),
  ...CATEGORIES.flatMap((c) => [...c.keywords, ...c.label.split("/")]),
]);

function isCandidateWord(word: string) {
  if (!/^[가-힣]{2,8}$/.test(word)) return false;
  if (STOPWORDS.has(word) || PLACE_WORDS.has(word) || EXCLUDED_TREND_TERMS.some((t) => word.includes(t))) return false;
  // 대형 체인 이름은 유행어가 아니다 (11/30 "🔥 스타벅스"가 떠서 스타벅스 한국프레스센터점이 요즘 뜨는 곳에 올랐다)
  if (isChainBrand(word)) return false;
  // 동네·역·지점 이름 (성수동, 홍대입구역, 강남점 …)
  if (/(동|역|구|시|군|읍|면|점|로|길)$/.test(word) && word.length <= 4) return false;
  // 동사·형용사 활용형 (먹었는데, 맛있어서, 쫀득한, 세련된, 유행하, 있더라고, 확인해 …)
  if (/(했|었|았|는데|어서|아서|으면|하면|해서|니다|어요|아요|네요|에요|지만|고서|하는|되는|있는|없는|같은|싶은|더라고|더라|하다|이다|한|된|던|하|해|뀔|될|할|온)$/.test(word)) return false;
  if (/(많|좋|있|없|같|싶|크|작|맛있|예쁘|귀엽)고$/.test(word)) return false;
  // 부사·연결형 (예고없이, 같이, 알고, 보고 …)
  if (/(없이|같이|많이|깊이|높이|하게|롭게|스럽게|적으로|처럼)$/.test(word)) return false;
  if (/^(알|보|먹|가|오|하|사|놓|두|받|듣|찍|타|들|쓰|살|팔|굽|담|싸|사서|먹어|가서|와서)고$/.test(word)) return false;
  // 끝이 "다"인 동사·형용사 (갔다, 먹었다, 있다, 좋다 …)
  if (/(갔|왔|봤|했|었|았|였|있|없|좋|싶|같|많|크|작|맛있)다$/.test(word)) return false;
  // 말투 (왔어, 있잖아, 추천드려요, 파는 …)
  if (/(었어|았어|였어|왔어|봤어|잖아|드려요|드립니다|거든|더니|는)$/.test(word)) return false;
  // "부산맛집", "성수카페"처럼 지역+일반어 합성어
  if (word.length >= 4 && /(맛집|카페|디저트|추천|후기|여행|데이트|투어)$/.test(word)) return false;
  return true;
}

const tokenize = (text: string) => text.split(/[^가-힣A-Za-z0-9]+/).filter(Boolean);

/**
 * 글 하나의 고유 단어 집합 (같은 글에서 여러 번 나와도 1번).
 * 조사는 뗀 형태가 다른 글에 단독으로도 나올 때만 뗀다.
 * ("찹쌀떡이" → "찹쌀떡"은 떼지만, "두바이" → "두바", "무화과" → "무화"처럼 명사 끝을 자르지 않도록)
 */
function wordsOf(text: string, vocabulary: Set<string>) {
  const words = new Set<string>();
  for (const token of tokenize(text)) {
    const stripped = token.replace(JOSA, "");
    const word = stripped !== token && vocabulary.has(stripped) ? stripped : token;
    if (isCandidateWord(word)) words.add(word);
  }
  return words;
}

/** 단어별로 몇 개의 글에 나왔는지 */
async function documentFrequency(queries: string[], revalidate: number) {
  const settled = await Promise.allSettled(queries.map((q) => searchRecentBlogPosts(q, revalidate)));
  const posts = new Map<string, string>();
  for (const r of settled) if (r.status === "fulfilled") for (const p of r.value) posts.set(p.id, p.text);
  if (posts.size === 0) {
    const failed = settled.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
    throw failed?.reason ?? new Error("블로그 글을 가져오지 못했습니다");
  }
  const vocabulary = new Set([...posts.values()].flatMap(tokenize));
  const df = new Map<string, number>();
  for (const text of posts.values()) for (const w of wordsOf(text, vocabulary)) df.set(w, (df.get(w) ?? 0) + 1);
  return { df, postCount: posts.size };
}

/** food: 지역 검색으로 먹거리 키워드인지 확인한 결과 (lib/trend-ranking.ts에서 채움. 운영자 후보와 겹쳐 확인 안 했으면 없음) */
export type DiscoveredTerm = { term: string; posts: number; baselinePosts: number; score: number; food?: boolean };

/** 오늘의 후보 키워드 (점수 높은 순). lib/trend-ranking.ts에서 하루 한 번 부른다 */
export async function discoverTrendTerms(revalidate: number): Promise<DiscoveredTerm[]> {
  const [seed, baseline] = await Promise.all([
    documentFrequency(SEED_QUERIES, revalidate),
    documentFrequency(BASELINE_QUERIES, revalidate).catch(() => ({ df: new Map<string, number>(), postCount: 0 })),
  ]);

  const terms = [...seed.df.entries()]
    .filter(([, posts]) => posts >= MIN_POSTS)
    .map(([term, posts]) => {
      const baselinePosts = baseline.df.get(term) ?? 0;
      return { term, posts, baselinePosts, score: Math.round((posts / (baselinePosts + 1)) * 100) / 100 };
    })
    // 일반 후기에서 유행 글만큼 흔한 단어는 뺀다
    .filter((t) => t.score >= 1.5)
    .sort((a, b) => b.score - a.score || b.posts - a.posts);

  // "버터떡"과 "버터떡집"처럼 한 글자 차이로 겹치면 점수 높은 쪽만 남긴다
  // ("버터"와 "버터떡"처럼 더 차이 나면 다른 키워드로 본다)
  const overlaps = (a: string, b: string) => (a.includes(b) || b.includes(a)) && Math.abs(a.length - b.length) <= 1;
  const picked: DiscoveredTerm[] = [];
  for (const t of terms) {
    if (picked.some((p) => overlaps(p.term, t.term))) continue;
    picked.push(t);
    if (picked.length >= MAX_CANDIDATES) break;
  }
  return picked;
}
