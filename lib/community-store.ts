import "server-only";
import { createHash } from "node:crypto";
import type { Provider, Session } from "@/lib/auth";
import {
  BOARD_SIZE,
  bigrams,
  cleanText,
  isBlockedText,
  isTheme,
  matchesWords,
  nameProblem,
  NICKNAME_MAX,
  placeHits,
  searchFields,
  searchText,
  searchWords,
  TITLE_MAX,
  type CommunityItem,
  type CommunityTheme,
} from "@/lib/community";
import { courseDays } from "@/lib/course/schedule";
import { decodeCourse, encodeCourse } from "@/lib/course/share";
import type { Place, PlacePhoto, RegionSelection } from "@/lib/course/types";
import { isKvEnabled, redis } from "@/lib/kv";
import { shareBlocker, type ShareSettings, type ShareStatus } from "@/lib/my-courses";
import { withPhotos } from "@/lib/place-photos";
import { findRegion } from "@/lib/region-guide";

/**
 * 모두의 코스 저장소 (Upstash Redis, lib/kv.ts).
 *
 * 키 구조
 *   cc:post:{id}          → 공개한 코스 JSON (StoredPost). 메모·시간표는 올린 사람이 공개하기로 고른 경우에만 담는다
 *                           (원본은 계정의 내 코스 mc:{작성자}에 있다: lib/my-courses-store.ts. 공개를 끄면 private, 고쳐 저장하면 다시 만든다)
 *   cc:views              → 정렬 집합 {id: 조회수} (올린 코스 + 테마 코스 "pick-…")
 *   cc:recent             → 정렬 집합 {id: 올린 시각} (최신순 목록)
 *   cc:seen:{id}:{사람}    → 같은 사람이 하루에 한 번만 조회수를 올리게 (하루 뒤 삭제)
 *   cc:reports:{id}       → 신고한 로그인 계정(작성자 번호) 집합. 서로 다른 3명이면 목록에서 숨긴다
 *   cc:name:{작성자}        → 표시 이름 (모두의 코스 작성자 이름. 바꾸면 예전 글에도 새 이름이 보인다)
 *   cc:name-owner:{이름}    → 그 표시 이름을 쓰는 작성자 (같은 이름은 한 사람만)
 *   cc:mine:{작성자}        → 정렬 집합 {id: 올린 시각} 그 사람이 올린 코스 ("내 코스" 화면). 신고로 숨겨져도 남기고, 지우면 뺀다
 *   cc:mine:indexed       → 작성자별 목록이 생기기 전에 올린 글을 한 번 채워 넣었는지
 *   cc:q:{두 글자}          → 검색 색인: 그 두 글자가 든 코스 id 집합 (코스 이름·동네·테마·장소 이름 전부·시군구. "서울숲" → 서울, 울숲)
 *   cc:q:~{테마}           → 검색 색인: 그 테마 코스 id 집합 (검색하면서 테마로 거를 때)
 *   cc:profile:{열쇠}      → 작성자 번호 (작성자 페이지 /courses/by/{열쇠}. 열쇠는 작성자 번호를 한 번 더 바꾼 값이라 작성자 번호는 화면에 안 나간다)
 *   cc:q:indexed:v1       → 검색 기능 전에 올린 글을 한 번 색인에 넣었는지
 *                           (신고로 숨겨졌거나 공개를 끈 글은 색인에 남겨 두고 찾을 때 뺀다. 지운 글은 색인에서도 뺀다)
 * 코스는 카카오·네이버로 로그인한 사람만 올린다 (lib/auth.ts). 글에는 작성자 번호(회원 번호를 바꾼 값)와 올릴 때의 표시 이름을 남긴다
 * 조회수를 세는 "사람"은 IP를 그대로 두지 않고 해시로 줄여서 저장한다. 신고는 로그인한 계정으로 센다
 */

export const isCommunityEnabled = isKvEnabled;

export type StoredPost = {
  id: string;
  course: string;
  title: string;
  nickname: string | null;
  theme: CommunityTheme;
  area: string;
  places: string[];
  placeCount: number;
  nights: number;
  createdAt: number;
  /** 로그인 전(12월 초)에 올린 글만: 올린 브라우저에 준 지우기 열쇠의 해시 */
  ownerHash?: string;
  /** 올린 사람 (로그인). id는 회원 번호가 아닌 작성자 번호 */
  author?: { id: string; provider: Provider; nickname: string };
  hidden?: boolean;
  /** 장소 id → 사진 (올릴 때 한 번 찾아 둔다. 보는 사람마다 검색하지 않게) */
  photos?: Record<string, PlacePhoto>;
  /** 대표 사진 (코스 장소 사진 중 올린 사람이 고른 것. 사진 파일을 직접 올리게는 하지 않는다) */
  cover?: PlacePhoto | null;
  /** 올린 사람이 공개를 끈 코스: 목록·주소에서 빠진다 (지우지 않아 다시 켜면 조회수 그대로 돌아온다) */
  private?: boolean;
  /** 공개를 끌 때 보관해 둔 조회수 (꺼 둔 동안은 조회수 순위에서 빠져 있다) */
  keptViews?: number;
  /** 계정의 내 코스 중 어느 코스를 공개한 것인지 (lib/my-courses-store.ts) */
  sourceId?: string;
  /** 마지막으로 내용을 고친 시각 */
  updatedAt?: number;
  /** 검색 색인에 넣은 판 (SEARCH_VERSION). 같으면 고칠 때 바뀐 조각만 넣고 뺀다 */
  searchV?: number;
};

export type CommunityPost = Omit<StoredPost, "ownerHash"> & { views: number };

const POST = (id: string) => `cc:post:${id}`;
const NAME = (authorId: string) => `cc:name:${authorId}`;
/** 같은 이름 판단: 띄어쓰기·대소문자는 무시 ("김 완호" = "김완호") */
const NAME_OWNER = (name: string) => `cc:name-owner:${name.replace(/\s+/g, "").toLowerCase()}`;
/** 그 사람이 올린 코스 목록 */
const MINE = (authorId: string) => `cc:mine:${authorId}`;
const MINE_INDEXED = "cc:mine:indexed";
const PROFILE = (key: string) => `cc:profile:${key}`;
/** 계정의 내 코스 (해시: 코스 id → JSON). 저장·목록은 lib/my-courses-store.ts, 여기서는 공개한 코스를 지울 때 연결만 끊는다 */
export const MY_COURSES = (authorId: string) => `mc:${authorId}`;
/** 공개한 코스를 고치는 횟수 (고쳐 저장할 때마다 반영하므로 넉넉하게, 사람마다 한 시간에) */
const UPDATE_PER_HOUR = 60;
const VIEWS = "cc:views";
const RECENT = "cc:recent";
const SEARCH = (term: string) => `cc:q:${term}`;
const SEARCH_INDEXED = "cc:q:indexed:v1";
const SEARCH_VERSION = 1;
const REPORT_LIMIT = 3;
const CREATE_PER_IP_HOUR = 5;
const CREATE_PER_DAY = 300;
const DAY = 86_400;

export class CommunityError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

const hash = (text: string, length = 16) => createHash("sha256").update(text).digest("base64url").slice(0, length);
/** 조회수를 사람마다 하루 한 번씩 세기 위한 표시 (IP 원문은 저장하지 않는다) */
const visitor = (ip: string) => hash(`bcourse:${ip}`);
const kstDay = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10).replace(/-/g, "");

function newId() {
  const chars = "abcdefghijkmnpqrstuvwxyz23456789";
  return [...crypto.getRandomValues(new Uint8Array(8))].map((b) => chars[b % chars.length]).join("");
}

export const isPostId = (id: string) => /^[a-z2-9]{8}$/.test(id);

/** 작성자 페이지 주소 열쇠: 작성자 번호를 한 번 더 바꾼 값 (작성자 번호는 내 코스 저장소 이름이라 화면에 보내지 않는다) */
const profileKeyOf = (authorId: string) => hash(`profile:${authorId}`, 10);
export const isProfileKey = (key: string) => /^[A-Za-z0-9_-]{10}$/.test(key);

function parsePost(raw: unknown): StoredPost | null {
  if (typeof raw !== "string") return null;
  try {
    const post = JSON.parse(raw) as StoredPost;
    return post && typeof post.id === "string" && typeof post.course === "string" ? post : null;
  } catch {
    return null;
  }
}

/** 작성자가 정해 둔 표시 이름 (없으면 null) */
export async function getDisplayName(authorId: string): Promise<string | null> {
  const [name] = await redis([["GET", NAME(authorId)]]);
  return typeof name === "string" && name ? name : null;
}

/** 표시 이름 정하기 (같은 이름은 한 사람만). 다른 사람이 쓰는 이름이면 오류 */
export async function setDisplayName(authorId: string, raw: unknown): Promise<string> {
  const name = cleanText(raw, NICKNAME_MAX);
  const problem = nameProblem(name);
  if (problem) throw new CommunityError(problem);
  const current = await getDisplayName(authorId);
  if (current === name) return name;
  const [reserved] = await redis([["SET", NAME_OWNER(name), authorId, "NX"]]);
  if (reserved !== "OK") {
    const [owner] = await redis([["GET", NAME_OWNER(name)]]);
    if (owner !== authorId) throw new CommunityError("이미 다른 사람이 쓰는 이름이에요. 다른 이름을 적어 주세요", 409);
  }
  // 예전 이름은 다른 사람이 쓸 수 있게 풀어 준다
  const release = current && NAME_OWNER(current) !== NAME_OWNER(name) ? [["DEL", NAME_OWNER(current)]] : [];
  await redis([["SET", NAME(authorId), name], ...release]);
  return name;
}

/** 글의 작성자 이름을 지금 표시 이름으로 바꿔 준다 (이름을 바꾸면 예전 글에도 새 이름) */
async function withCurrentNames(posts: StoredPost[]): Promise<StoredPost[]> {
  const ids = [...new Set(posts.flatMap((p) => (p.author ? [p.author.id] : [])))];
  if (ids.length === 0) return posts;
  const [names] = await redis([["MGET", ...ids.map(NAME)]]);
  const byId = new Map(ids.map((id, i) => [id, (names as unknown[])?.[i]]));
  return posts.map((p) => {
    const name = p.author ? byId.get(p.author.id) : null;
    return typeof name === "string" && name && p.author ? { ...p, nickname: name, author: { ...p.author, nickname: name } } : p;
  });
}

function toPublic(post: StoredPost, views: number): CommunityPost {
  const { ownerHash: _owner, ...rest } = post;
  void _owner;
  return { ...rest, views };
}

/** 게시판 한 칸으로. session을 주면 그 사람이 올린 글에 mine 표시 ("내 코스" 꼬리표) */
export function postToItem(post: CommunityPost, session: Session | null = null): CommunityItem {
  return {
    ...(isAuthor(post, session) ? { mine: true } : {}),
    id: post.id,
    kind: "user",
    title: post.title,
    nickname: post.author?.nickname ?? post.nickname,
    theme: post.theme,
    area: post.area,
    places: post.places,
    placeCount: post.placeCount,
    nights: post.nights,
    views: post.views,
    createdAt: post.createdAt,
    href: `/courses/${post.id}`,
    cover: post.cover ?? null,
  };
}

/* ---------- 검색 색인 ---------- */

type Searchable = Pick<StoredPost, "course" | "title" | "area" | "theme" | "places">;

/**
 * 검색해 볼 글: 코스 이름·동네·테마·장소 이름 전부(목록용 places는 앞 4곳뿐이라 코스 원본에서 꺼낸다)·장소 주소의 시군구("마포구").
 * names: 장소 이름 (어느 장소로 찾아졌는지 보여 줄 때)
 */
function searchSource(post: Searchable): { names: string[]; fields: string[] } {
  const places = decodeCourse(post.course)?.stops.flatMap((s) => (s.place ? [s.place] : [])) ?? [];
  const names = places.length > 0 ? places.map((p) => p.name) : post.places;
  const districts = new Set(places.flatMap((p) => p.address.split(" ").slice(0, 3).filter((t) => /(시|도|군|구|동|읍|면)$/.test(t))));
  return { names, fields: [...searchFields({ ...post, places: names }), ...[...districts].map(searchText)] };
}

const searchTerms = (post: Searchable) => new Set([...searchSource(post).fields.flatMap(bigrams), `~${post.theme}`]);

/**
 * 색인 고치기: before(지금 색인에 든 글) → after(새 글). 없어진 조각은 빼고 새 조각은 넣는다.
 * full: before가 색인에 다 들어 있는지 모를 때(검색 기능 전에 공개를 꺼 둔 글 등) after 조각을 전부 다시 넣는다
 */
function indexCommands(id: string, before: Searchable | null, after: Searchable | null, full = false): (string | number)[][] {
  const old = before ? searchTerms(before) : new Set<string>();
  const next = after ? searchTerms(after) : new Set<string>();
  return [
    ...[...next].filter((t) => full || !old.has(t)).map((t) => ["SADD", SEARCH(t), id]),
    ...[...old].filter((t) => !next.has(t)).map((t) => ["SREM", SEARCH(t), id]),
  ];
}

/** 검색 기능 전에 올린 공개 코스를 한 번 색인에 넣는다 (최신 글 목록 cc:recent에 있는 글. 저장소 요청이 너무 커지지 않게 20개씩) */
async function indexOldSearch() {
  const [idsRaw] = await redis([["ZREVRANGE", RECENT, 0, -1]]);
  const ids = Array.isArray(idsRaw) ? (idsRaw as string[]).filter(isPostId) : [];
  for (let i = 0; i < ids.length; i += 20) {
    const [raws] = await redis([["MGET", ...ids.slice(i, i + 20).map(POST)]]);
    const adds = (Array.isArray(raws) ? raws : []).flatMap((raw) => {
      const post = parsePost(raw);
      return post ? indexCommands(post.id, null, post) : [];
    });
    if (adds.length) await redis(adds);
  }
  await redis([["SET", SEARCH_INDEXED, "1"]]);
}

export type SearchSort = "popular" | "recent";
export type SearchPage = { posts: (CommunityPost & { hits: string[] })[]; total: number; next: number | null };

/**
 * 모두의 코스 검색: 검색어 낱말을 모두 담은 공개 코스를 조회수(popular) 또는 최신(recent) 순으로, offset부터 limit개.
 * 색인으로 후보를 좁히고 → 순위를 매긴 뒤 → 보여 줄 만큼만 글을 읽어 낱말이 정말 붙어 있는지 확인한다.
 * total: 찾은 코스 수 / next: 더 보기 offset (없으면 null)
 */
export async function searchPosts(
  query: string,
  { sort, theme, offset, limit }: { sort: SearchSort; theme: CommunityTheme | null; offset: number; limit: number },
): Promise<SearchPage> {
  const { words } = searchWords(query);
  const keys = [...new Set(words.flatMap(bigrams))].map(SEARCH);
  if (keys.length === 0) return { posts: [], total: 0, next: null };
  if (theme) keys.push(SEARCH(`~${theme}`));

  const [done, first] = await redis([
    ["GET", SEARCH_INDEXED],
    ["SINTER", ...keys],
  ]);
  let found = first;
  if (!done) {
    await indexOldSearch();
    [found] = await redis([["SINTER", ...keys]]);
  }
  const ids = Array.isArray(found) ? (found as string[]).filter(isPostId) : [];
  if (ids.length === 0) return { posts: [], total: 0, next: null };

  // 순위: 조회수·올린 시각 (최신 목록에 없으면 신고로 숨겨졌거나 공개를 끈 글이라 뺀다). 아주 흔한 말이면 후보가 많아 1,000개씩 나눠 묻는다
  const CHUNK = 1000;
  const scoreCommands: (string | number)[][] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    scoreCommands.push(["ZMSCORE", VIEWS, ...chunk], ["ZMSCORE", RECENT, ...chunk]);
  }
  const scores = (await redis(scoreCommands)) as (unknown[] | null)[];
  const ranked = ids.flatMap((id, i) => {
    const at = scores[Math.floor(i / CHUNK) * 2 + 1]?.[i % CHUNK];
    if (at === null || at === undefined) return [];
    return [{ id, views: Number(scores[Math.floor(i / CHUNK) * 2]?.[i % CHUNK]) || 0, at: Number(at) || 0 }];
  });
  ranked.sort((a, b) => (sort === "recent" ? b.at - a.at : b.views - a.views || b.at - a.at));

  const page = ranked.slice(offset, offset + limit);
  const next = offset + limit < ranked.length ? offset + limit : null;
  if (page.length === 0) return { posts: [], total: ranked.length, next: null };
  const [raws] = await redis([["MGET", ...page.map((p) => POST(p.id))]]);
  const matched = page.flatMap((p, i) => {
    const post = parsePost((raws as unknown[] | null)?.[i]);
    if (!post || post.hidden || post.private) return [];
    const { names, fields } = searchSource(post);
    // 조각은 다 들었는데 낱말로 붙어 있지 않은 글("서울"과 "울숲"이 따로 있는 글)은 뺀다
    if (!matchesWords(fields, words)) return [];
    return [{ post, views: p.views, hits: placeHits(names, words) }];
  });
  const named = await withCurrentNames(matched.map((m) => m.post));
  return { posts: named.map((post, i) => ({ ...toPublic(post, matched[i].views), hits: matched[i].hits })), total: ranked.length, next };
}

/** 장소마다 사진 한 장 (같은 숙소를 두 번 담았으면 한 번만 찾는다). 이미 찾아 둔 사진(known)은 다시 찾지 않는다. 못 찾은 곳은 빠진다 */
async function placePhotos(places: Place[], known: Record<string, PlacePhoto> = {}): Promise<Record<string, PlacePhoto>> {
  const unique = [...new Map(places.map((p) => [p.id, p])).values()];
  const kept = unique.flatMap((p) => (known[p.id] ? [[p.id, known[p.id]] as const] : []));
  const missing = unique.filter((p) => !known[p.id]);
  const found = missing.length > 0 ? await withPhotos(missing).catch(() => []) : [];
  return Object.fromEntries([...kept, ...found.flatMap((p) => (p.photo ? [[p.id, p.photo] as const] : []))]);
}

/** 대표 사진: 고른 장소 사진, 없으면 사진이 있는 첫 장소 (사진 파일을 직접 받지 않아 부적절한 사진·저장소 가득 참을 막는다) */
function coverOf(places: Place[], photos: Record<string, PlacePhoto>, coverPlaceId: string | null): PlacePhoto | null {
  return (coverPlaceId ? photos[coverPlaceId] : undefined) ?? places.map((p) => photos[p.id]).find(Boolean) ?? null;
}

/** 화면에서 받은 공개 범위를 확인한다 (이름 길이·쓸 수 없는 말은 buildPublic에서) */
export function parseShareSettings(raw: unknown): ShareSettings {
  const r = (raw ?? {}) as Record<string, unknown>;
  return {
    title: cleanText(r.title, TITLE_MAX),
    theme: isTheme(r.theme) ? r.theme : "date",
    coverPlaceId: typeof r.coverPlaceId === "string" && r.coverPlaceId ? r.coverPlaceId.slice(0, 64) : null,
    includeMemos: r.includeMemos === true,
    includeTimes: r.includeTimes !== false,
  };
}

type PublicCourse = { encoded: string; title: string; theme: CommunityTheme; area: string; places: Place[]; nights: number };

/**
 * 내 코스 원본(메모·시간 포함) + 공개 범위 → 모두의 코스에 보일 내용.
 * 메모는 공개하기로 고른 경우에만, 시간표(시작 시각)도 고른 경우에만 담는다. 공개할 수 없는 코스면 CommunityError
 */
function buildPublic(data: string, region: RegionSelection | null, settings: ShareSettings): PublicCourse {
  const decoded = data.length < 12_000 ? decodeCourse(data) : null;
  if (!decoded) throw new CommunityError("코스를 읽지 못했어요. 코스를 다시 저장해 주세요");
  const blocker = shareBlocker(decoded);
  if (blocker) throw new CommunityError(blocker);
  const places = decoded.stops.flatMap((s) => (s.place ? [s.place] : []));

  const title = cleanText(settings.title, TITLE_MAX);
  if (title.length < 2) throw new CommunityError("코스 이름을 2글자 이상 적어 주세요");
  if (isBlockedText(title)) throw new CommunityError("코스 이름에 쓸 수 없는 말(주소·전화번호·욕설 등)이 있어요");
  // 메모는 예약자 이름·연락처가 들어가기 쉬워서 고른 경우에만 (쓸 수 없는 말은 막는다)
  if (settings.includeMemos && decoded.stops.some((s) => s.memo && isBlockedText(s.memo))) {
    throw new CommunityError("메모에 쓸 수 없는 말(주소·전화번호·욕설 등)이 있어요. 그 메모를 고치거나 메모는 빼고 공개해 주세요");
  }

  // 묵는 밤: 고른 기간과 코스의 날 수(장소를 담은 마지막 날, 그날 밤 숙소가 있으면 다음 날까지) 중 큰 쪽
  const nights = Math.max(decoded.nights ?? 0, courseDays(decoded.stops, decoded.nights ?? 0).endDay - 1);
  // 시간표를 빼면 시작 시각을 지운다 (보는 사람에겐 장소 순서와 이동 시간만 보인다)
  const startTime = settings.includeTimes ? decoded.startTime : null;
  const course = { ...decoded, title, nights, startTime, stops: decoded.stops.map((s) => ({ ...s, memo: settings.includeMemos ? s.memo : "" })) };
  const found = region?.hotspotId ? findRegion(region.provinceId, region.hotspotId) : null;
  const area = found?.hotspot?.name ?? places[0].address.split(" ").slice(0, 2).join(" ");
  return { encoded: encodeCourse(course), title, theme: settings.theme, area, places, nights };
}

/** 공개 코스에 담기는 내용 (새로 만들 때와 고칠 때 같이 쓴다) */
function publicFields(pub: PublicCourse, photos: Record<string, PlacePhoto>, coverPlaceId: string | null) {
  return {
    course: pub.encoded,
    title: pub.title,
    theme: pub.theme,
    area: pub.area,
    places: pub.places.slice(0, 4).map((p) => p.name),
    placeCount: pub.places.length,
    nights: pub.nights,
    photos,
    cover: coverOf(pub.places, photos, coverPlaceId),
  };
}

/**
 * 내 코스를 모두의 코스에 처음 공개한다 (로그인한 사람만). 장소 사진은 이때 한 번 찾아 둔다.
 * sourceId: 공개한 내 코스 id / nickname: 작성자 표시 이름 (미리 정해 둔 것)
 */
export async function publishCourse(
  session: Session,
  sourceId: string,
  nickname: string,
  data: string,
  region: RegionSelection | null,
  settings: ShareSettings,
): Promise<string> {
  const pub = buildPublic(data, region, settings);
  // 새로 공개하는 횟수는 사람(작성자 번호)마다, 그리고 하루 전체로 센다
  const rateKey = `ratelimit:cc-create:${session.id}`;
  const dayKey = `cc:created:${kstDay()}`;
  const [count, , dayCount] = await redis([
    ["INCR", rateKey],
    ["EXPIRE", rateKey, 3600, "NX"],
    ["INCR", dayKey],
    ["EXPIRE", dayKey, 26 * 3600, "NX"],
  ]);
  if (Number(count) > CREATE_PER_IP_HOUR) throw new CommunityError("코스를 너무 많이 공개했어요. 한 시간 뒤에 다시 해 주세요", 429);
  if (Number(dayCount) > CREATE_PER_DAY) throw new CommunityError("오늘 공개할 수 있는 코스가 모두 찼어요. 내일 다시 해 주세요", 429);

  const id = newId();
  const createdAt = Date.now();
  const photos = await placePhotos(pub.places);
  const post: StoredPost = {
    id,
    ...publicFields(pub, photos, settings.coverPlaceId),
    nickname,
    createdAt,
    author: { id: session.id, provider: session.provider, nickname },
    sourceId,
    searchV: SEARCH_VERSION,
  };
  await redis([
    ["SET", POST(id), JSON.stringify(post)],
    ["ZADD", VIEWS, "NX", 0, id],
    ["ZADD", RECENT, createdAt, id],
    ["ZADD", MINE(session.id), createdAt, id],
    ...indexCommands(id, null, post),
  ]);
  return id;
}

/** 작성자 본인의 공개 코스 (없거나 남의 글이면 null) */
async function ownPost(id: string, session: Session): Promise<StoredPost | null> {
  if (!isPostId(id)) return null;
  const [raw] = await redis([["GET", POST(id)]]);
  const post = parsePost(raw);
  return post && post.author?.id === session.id ? post : null;
}

/**
 * 공개한 코스 고치기: 내 코스를 고쳐 저장했거나 공개 범위를 바꿨을 때. 주소·조회수·올린 시각은 그대로다.
 * show: 공개를 꺼 둔 코스면 다시 켠다 (보관한 조회수로 순위에 돌아온다). 신고로 숨겨진 코스는 내용만 고치고 숨김은 그대로.
 * 공개 코스가 없어졌으면 false
 */
export async function updatePublished(
  id: string,
  session: Session,
  data: string,
  region: RegionSelection | null,
  settings: ShareSettings,
  show = false,
): Promise<boolean> {
  const post = await ownPost(id, session);
  if (!post) return false;
  const pub = buildPublic(data, region, settings);
  const rateKey = `ratelimit:cc-update:${session.id}`;
  const [count] = await redis([
    ["INCR", rateKey],
    ["EXPIRE", rateKey, 3600, "NX"],
  ]);
  if (Number(count) > UPDATE_PER_HOUR) throw new CommunityError("공개한 코스를 너무 자주 고쳤어요. 잠시 뒤에 다시 해 주세요", 429);

  // 이미 찾아 둔 사진은 그대로 쓰고, 새로 담은 장소만 찾는다
  const photos = await placePhotos(pub.places, post.photos ?? {});
  const restore = show && Boolean(post.private) && !post.hidden;
  const next: StoredPost = { ...post, ...publicFields(pub, photos, settings.coverPlaceId), updatedAt: Date.now(), searchV: SEARCH_VERSION };
  if (restore) {
    delete next.private;
    delete next.keptViews;
  }
  await redis([
    ["SET", POST(id), JSON.stringify(next)],
    // 검색 색인: 바뀐 이름·장소·테마만 고친다 (색인 판이 없는 예전 글이면 전부 다시 넣는다)
    ...indexCommands(id, post, next, post.searchV !== SEARCH_VERSION),
    ...(restore
      ? [
          ["ZADD", VIEWS, post.keptViews ?? 0, id],
          ["ZADD", RECENT, post.createdAt, id],
        ]
      : []),
  ]);
  return true;
}

/** 공개 끄기: 목록·주소에서 빼고 조회수는 보관한다 (다시 켜면 그대로 돌아온다). 공개 코스가 없어졌으면 false */
export async function hidePublished(id: string, session: Session): Promise<boolean> {
  const post = await ownPost(id, session);
  if (!post) return false;
  if (post.private) return true;
  const [views] = await redis([["ZSCORE", VIEWS, id]]);
  await redis([
    ["SET", POST(id), JSON.stringify({ ...post, private: true, keptViews: Number(views) || 0 } satisfies StoredPost)],
    ["ZREM", VIEWS, id],
    ["ZREM", RECENT, id],
  ]);
  return true;
}

export type PublishedStatus = { status: ShareStatus; views: number };

/** 공개 코스들의 지금 상태 ("내 코스" 화면). 지워져서 없으면 null */
export async function publishedStatuses(ids: string[]): Promise<Map<string, PublishedStatus | null>> {
  const valid = [...new Set(ids.filter(isPostId))];
  if (valid.length === 0) return new Map();
  const [raws, scores] = await redis([
    ["MGET", ...valid.map(POST)],
    ["ZMSCORE", VIEWS, ...valid],
  ]);
  return new Map(
    valid.map((id, i): [string, PublishedStatus | null] => {
      const post = parsePost((raws as unknown[] | null)?.[i]);
      if (!post) return [id, null];
      const status: ShareStatus = post.hidden ? "reported" : post.private ? "private" : "public";
      const views = post.private ? (post.keptViews ?? 0) : Number((scores as unknown[] | null)?.[i]) || 0;
      return [id, { status, views }];
    }),
  );
}

/** 내 코스와 연결되기 전에 공개한 코스 (내 코스 화면이 생기기 전에 올린 글). 가져와서 내 코스로 만든다 */
export async function unlinkedPosts(session: Session, limit: number): Promise<StoredPost[]> {
  await indexOldPosts();
  const [idsRaw] = await redis([["ZREVRANGE", MINE(session.id), 0, limit - 1]]);
  const ids = Array.isArray(idsRaw) ? (idsRaw as string[]).filter(isPostId) : [];
  if (ids.length === 0) return [];
  const [raws] = await redis([["MGET", ...ids.map(POST)]]);
  return (Array.isArray(raws) ? raws : []).flatMap((raw) => {
    const post = parsePost(raw);
    return post && post.author?.id === session.id && !post.sourceId ? [post] : [];
  });
}

/** 가져온 공개 코스에 어느 내 코스인지 적어 둔다 */
export async function linkPosts(links: { post: StoredPost; sourceId: string }[]) {
  if (links.length === 0) return;
  await redis(links.map(({ post, sourceId }) => ["SET", POST(post.id), JSON.stringify({ ...post, sourceId } satisfies StoredPost)]));
}

/** 공개 코스를 지우면 내 코스와의 연결도 끊는다 (내 코스는 남고 "공개 안 함"이 된다) */
async function unlinkSource(post: StoredPost) {
  if (!post.sourceId || !post.author) return;
  const key = MY_COURSES(post.author.id);
  const [raw] = await redis([["HGET", key, post.sourceId]]);
  if (typeof raw !== "string") return;
  try {
    const course = JSON.parse(raw) as { share?: { postId?: string } | null };
    if (course.share?.postId !== post.id) return;
    await redis([["HSET", key, post.sourceId, JSON.stringify({ ...course, share: null })]]);
  } catch {
    // 깨진 내 코스는 그대로 둔다
  }
}

export async function getPost(id: string): Promise<CommunityPost | null> {
  if (!isPostId(id)) return null;
  const [raw, views] = await redis([
    ["GET", POST(id)],
    ["ZSCORE", VIEWS, id],
  ]);
  const post = parsePost(raw);
  // 신고로 숨겨졌거나 올린 사람이 공개를 끈 코스는 주소로도 볼 수 없다
  if (!post || post.hidden || post.private) return null;
  const [named] = await withCurrentNames([post]);
  return toPublic(named, Number(views) || 0);
}

/* ---------- 작성자의 코스 (작성자 페이지 · 상세 화면 아래 "다른 코스") ---------- */

/**
 * 작성자가 공개한 코스: 작성자별 목록(cc:mine)에서 최근 올린 순으로 count개를 읽어, 신고로 숨겨졌거나 공개를 끈 글은 뺀다.
 * 이름은 그 사람의 지금 표시 이름으로 맞춘다. more: 목록에 더 있음
 */
async function publicPostsOf(authorId: string, count: number): Promise<{ posts: CommunityPost[]; more: boolean; name: string | null }> {
  await indexOldPosts();
  const [idsRaw, nameRaw] = await redis([
    ["ZREVRANGE", MINE(authorId), 0, count],
    ["GET", NAME(authorId)],
  ]);
  const name = typeof nameRaw === "string" && nameRaw ? nameRaw : null;
  const all = Array.isArray(idsRaw) ? (idsRaw as string[]).filter(isPostId) : [];
  const ids = all.slice(0, count);
  if (ids.length === 0) return { posts: [], more: false, name };
  const [raws, scores] = await redis([
    ["MGET", ...ids.map(POST)],
    ["ZMSCORE", VIEWS, ...ids],
  ]);
  const posts = ids.flatMap((id, i) => {
    const post = parsePost((raws as unknown[] | null)?.[i]);
    if (!post || post.hidden || post.private || post.author?.id !== authorId) return [];
    const named = name && post.author ? { ...post, nickname: name, author: { ...post.author, nickname: name } } : post;
    return [toPublic(named, Number((scores as unknown[] | null)?.[i]) || 0)];
  });
  return { posts, more: all.length > count, name };
}

export type AuthorShelf = { key: string; name: string; posts: CommunityPost[]; more: boolean };

/**
 * 상세 화면 아래 "이 사람의 다른 코스": 최근 올린 20개 중 조회수 많은 순으로 limit개 (보고 있는 코스는 빼고).
 * 작성자 페이지 열쇠도 여기서 저장해 둔다 (작성자 페이지 링크는 이 화면에서 처음 보이므로, 링크를 누르면 늘 찾을 수 있다).
 * 로그인 기능 전에 올린 글(작성자 없음)이면 null
 */
export async function authorShelf(post: CommunityPost, limit = 4): Promise<AuthorShelf | null> {
  if (!post.author) return null;
  const authorId = post.author.id;
  const key = profileKeyOf(authorId);
  const [, { posts }] = await Promise.all([redis([["SET", PROFILE(key), authorId, "NX"]]), publicPostsOf(authorId, 20)]);
  const others = posts.filter((p) => p.id !== post.id).sort((a, b) => b.views - a.views || b.createdAt - a.createdAt);
  return { key, name: post.author.nickname, posts: others.slice(0, limit), more: others.length > limit };
}

export type AuthorProfile = { name: string; posts: CommunityPost[]; more: boolean; isMe: boolean };

/** 작성자 페이지 /courses/by/{열쇠}: 그 사람이 공개한 코스 (최근 올린 100개까지). 모르는 열쇠이거나 공개한 코스가 없으면 null */
export async function getAuthorProfile(key: string, session: Session | null): Promise<AuthorProfile | null> {
  if (!isProfileKey(key)) return null;
  const [authorId] = await redis([["GET", PROFILE(key)]]);
  if (typeof authorId !== "string" || !authorId) return null;
  const { posts, more, name } = await publicPostsOf(authorId, 100);
  if (posts.length === 0) return null;
  return { name: name ?? posts[0].author?.nickname ?? posts[0].nickname ?? "익명", posts, more, isMe: session?.id === authorId };
}

/** 조회수 +1 (같은 사람은 하루에 한 번). 없는 글이면 null */
export async function addView(id: string, ip: string): Promise<number | null> {
  const seenKey = `cc:seen:${id}:${visitor(ip)}`;
  const [score, first] = await redis([
    ["ZSCORE", VIEWS, id],
    ["SET", seenKey, 1, "NX", "EX", DAY],
  ]);
  // 사람들이 올린 코스는 순위에 있는(공개 중인) 글만 센다. 없는 글·공개를 끈 글에 조회수가 새로 생기지 않게
  if (isPostId(id) && score === null) return null;
  if (first !== "OK") return score === null ? null : Number(score);
  const [views] = await redis([["ZINCRBY", VIEWS, 1, id]]);
  return Number(views);
}

/**
 * 신고: 로그인한 사람만, 계정(작성자 번호)마다 한 번씩 센다. 서로 다른 3명이 신고하면 목록·주소에서 숨긴다 (지우진 않아 운영자가 되살릴 수 있다).
 * 예전엔 로그인 없이 접속 주소(IP)로 세서, 휴대폰 데이터·와이파이를 바꿔 가며 혼자서도 남의 글을 숨길 수 있었다
 */
export async function reportPost(id: string, session: Session): Promise<"reported" | "hidden" | null> {
  const [raw] = await redis([["GET", POST(id)]]);
  const post = parsePost(raw);
  if (!post || post.hidden || post.private) return null;
  const key = `cc:reports:${id}`;
  const [, count] = await redis([
    ["SADD", key, session.id],
    ["SCARD", key],
  ]);
  if (Number(count) < REPORT_LIMIT) return "reported";
  await redis([
    ["SET", POST(id), JSON.stringify({ ...post, hidden: true })],
    ["ZREM", VIEWS, id],
    ["ZREM", RECENT, id],
  ]);
  return "hidden";
}

/**
 * 올린 사람이 지우기: 로그인한 작성자 본인, 또는 로그인 전에 올린 글이면 그 브라우저의 열쇠.
 * 공개 코스만 지우고 계정의 내 코스는 남긴다 (내 코스에서 "공개 안 함"으로 보인다)
 */
export async function deletePost(id: string, session: Session | null, token: string): Promise<boolean> {
  const [raw] = await redis([["GET", POST(id)]]);
  const post = parsePost(raw);
  if (!post || !isOwner(post, session, token)) return false;
  await redis([
    ["DEL", POST(id)],
    ["ZREM", VIEWS, id],
    ["ZREM", RECENT, id],
    ...(post.author ? [["ZREM", MINE(post.author.id), id]] : []),
    ...indexCommands(id, post, null),
  ]);
  await unlinkSource(post);
  return true;
}

/** 이 사람이 그 글을 올렸는지 */
function isOwner(post: Pick<StoredPost, "author" | "ownerHash">, session: Session | null, token = "") {
  if (session && post.author && post.author.id === session.id) return true;
  return Boolean(token && post.ownerHash && hash(token, 32) === post.ownerHash);
}

/** 화면에서 "내가 올린 코스 지우기"를 보여 줄지 (로그인한 작성자 본인) */
export const isAuthor = (post: Pick<CommunityPost, "author">, session: Session | null) => Boolean(session && post.author?.id === session.id);

/**
 * 작성자별 목록(cc:mine:…)을 만들기 전에 올린 글을 한 번 채워 넣는다.
 * 최신 글 목록(cc:recent)에 있는 글만 본다 (신고로 숨겨졌거나 지운 글은 거기 없다)
 */
async function indexOldPosts() {
  const [done] = await redis([["GET", MINE_INDEXED]]);
  if (done) return;
  const [idsRaw] = await redis([["ZREVRANGE", RECENT, 0, -1]]);
  const ids = Array.isArray(idsRaw) ? (idsRaw as string[]).filter(isPostId) : [];
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const [raws] = await redis([["MGET", ...chunk.map(POST)]]);
    const adds = (Array.isArray(raws) ? raws : []).flatMap((raw) => {
      const post = parsePost(raw);
      return post?.author ? [["ZADD", MINE(post.author.id), post.createdAt, post.id]] : [];
    });
    if (adds.length) await redis(adds);
  }
  await redis([["SET", MINE_INDEXED, "1"]]);
}

/**
 * 게시판 목록: 조회수 위쪽 + 최신 글, 그리고 테마 코스(pick-…)의 조회수.
 * 게시판 화면이 뜬 뒤 /api/courses로 그때그때 읽는다 (페이지에 넣어 두면 방금 올린 코스가 바로 안 보였다)
 */
export async function loadBoard(pickIds: string[]): Promise<{ posts: CommunityPost[]; pickViews: Map<string, number> }> {
  const [topRaw, recentRaw] = await redis([
    ["ZREVRANGE", VIEWS, 0, BOARD_SIZE * 2, "WITHSCORES"],
    ["ZREVRANGE", RECENT, 0, BOARD_SIZE - 1],
  ]);
  const top = Array.isArray(topRaw) ? (topRaw as string[]) : [];
  const views = new Map<string, number>();
  for (let i = 0; i + 1 < top.length; i += 2) views.set(top[i], Number(top[i + 1]) || 0);
  const ids = [...new Set([...[...views.keys()].filter(isPostId).slice(0, BOARD_SIZE), ...(Array.isArray(recentRaw) ? (recentRaw as string[]) : [])])];
  const missing = [...ids, ...pickIds].filter((id) => !views.has(id));

  const commands: (string | number)[][] = [];
  if (ids.length) commands.push(["MGET", ...ids.map(POST)]);
  if (missing.length) commands.push(["ZMSCORE", VIEWS, ...missing]);
  const results = commands.length ? await redis(commands) : [];
  const raws = ids.length ? (results[0] as unknown[]) : [];
  const scores = missing.length ? (results[ids.length ? 1 : 0] as unknown[]) : [];
  missing.forEach((id, i) => views.set(id, Number(scores?.[i]) || 0));

  const stored = raws.flatMap((raw) => {
    const post = parsePost(raw);
    return post && !post.hidden && !post.private ? [post] : [];
  });
  const posts = (await withCurrentNames(stored)).map((post) => toPublic(post, views.get(post.id) ?? 0));
  return { posts, pickViews: new Map(pickIds.map((id) => [id, views.get(id) ?? 0])) };
}
