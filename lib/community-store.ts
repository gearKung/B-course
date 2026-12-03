import "server-only";
import { createHash } from "node:crypto";
import type { Provider, Session } from "@/lib/auth";
import {
  BOARD_SIZE,
  cleanText,
  isBlockedText,
  nameProblem,
  NICKNAME_MAX,
  TITLE_MAX,
  USER_THEMES,
  type CommunityItem,
  type CommunityTheme,
  type MyPostItem,
} from "@/lib/community";
import { isStayStop } from "@/lib/course/schedule";
import { decodeCourse, encodeCourse } from "@/lib/course/share";
import type { Place, PlacePhoto } from "@/lib/course/types";
import { isKvEnabled, redis } from "@/lib/kv";
import { withPhotos } from "@/lib/place-photos";
import { findRegion } from "@/lib/region-guide";

/**
 * 모두의 코스 저장소 (Upstash Redis, lib/kv.ts).
 *
 * 키 구조
 *   cc:post:{id}          → 올린 코스 JSON (StoredPost). 메모는 올린 사람이 고른 경우에만 같이 저장한다
 *   cc:views              → 정렬 집합 {id: 조회수} (올린 코스 + 테마 코스 "pick-…")
 *   cc:recent             → 정렬 집합 {id: 올린 시각} (최신순 목록)
 *   cc:seen:{id}:{사람}    → 같은 사람이 하루에 한 번만 조회수를 올리게 (하루 뒤 삭제)
 *   cc:reports:{id}       → 신고한 로그인 계정(작성자 번호) 집합. 서로 다른 3명이면 목록에서 숨긴다
 *   cc:dup:{작성자}:{코스}  → 같은 사람이 똑같은 코스를 또 올리면 처음 올린 글로 (30일)
 *   cc:name:{작성자}        → 표시 이름 (모두의 코스 작성자 이름. 바꾸면 예전 글에도 새 이름이 보인다)
 *   cc:name-owner:{이름}    → 그 표시 이름을 쓰는 작성자 (같은 이름은 한 사람만)
 *   cc:mine:{작성자}        → 정렬 집합 {id: 올린 시각} 그 사람이 올린 코스 ("내 코스" 화면). 신고로 숨겨져도 남기고, 지우면 뺀다
 *   cc:mine:indexed       → 작성자별 목록이 생기기 전에 올린 글을 한 번 채워 넣었는지
 * 코스는 카카오·네이버로 로그인한 사람만 올린다 (lib/auth.ts). 글에는 작성자 번호(회원 번호를 바꾼 값)와 올릴 때의 표시 이름을 남긴다
 * 조회수를 세는 "사람"은 IP를 그대로 두지 않고 해시로 줄여서 저장한다. 신고는 로그인한 계정으로 센다
 */

export const isCommunityEnabled = isKvEnabled;

type StoredPost = {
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
};

export type CommunityPost = Omit<StoredPost, "ownerHash"> & { views: number };

const POST = (id: string) => `cc:post:${id}`;
const NAME = (authorId: string) => `cc:name:${authorId}`;
/** 같은 이름 판단: 띄어쓰기·대소문자는 무시 ("김 완호" = "김완호") */
const NAME_OWNER = (name: string) => `cc:name-owner:${name.replace(/\s+/g, "").toLowerCase()}`;
/** 그 사람이 올린 코스 목록 */
const MINE = (authorId: string) => `cc:mine:${authorId}`;
const MINE_INDEXED = "cc:mine:indexed";
/** "내 코스" 화면에 보일 올린 코스 수 */
const MY_POSTS_MAX = 100;
const VIEWS = "cc:views";
const RECENT = "cc:recent";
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

type CreateInput = {
  course: unknown;
  /** 작성자 표시 이름 (처음 올릴 때 정하고, 바꾸면 계정에 저장) */
  displayName?: unknown;
  title: unknown;
  theme: unknown;
  region: unknown;
  /** true면 장소 메모도 같이 올린다 */
  includeMemos?: unknown;
  /** false면 시간표(시작 시각)를 빼고 올린다. 없으면 코스 그대로 */
  includeTimes?: unknown;
  /** 대표 사진으로 쓸 장소 id (그 장소 사진이 대표가 된다) */
  coverPlaceId?: unknown;
};

/** 장소마다 사진 한 장 (같은 숙소를 두 번 담았으면 한 번만 찾는다). 못 찾은 곳은 빠진다 */
async function placePhotos(places: Place[]): Promise<Record<string, PlacePhoto>> {
  const unique = [...new Map(places.map((p) => [p.id, p])).values()];
  const found = await withPhotos(unique).catch(() => []);
  return Object.fromEntries(found.flatMap((p) => (p.photo ? [[p.id, p.photo] as const] : [])));
}

/** 코스 올리기 (로그인한 사람만). 같은 사람이 같은 코스를 또 올리면 처음 글을 돌려준다 */
export async function createPost(input: CreateInput, session: Session | null): Promise<{ id: string }> {
  if (!session) throw new CommunityError("카카오나 네이버로 로그인하고 올려 주세요", 401);
  const decoded = typeof input.course === "string" && input.course.length < 12_000 ? decodeCourse(input.course) : null;
  const places = decoded?.stops.flatMap((s) => (s.place ? [s.place] : [])) ?? [];
  if (!decoded || places.length < 2) throw new CommunityError("장소를 2곳 이상 담은 코스만 올릴 수 있어요");
  // 완성된 코스만: 장소를 정하지 않은 칸(☕ 카페 비워 둠, 빈 숙소 칸)이 있으면 올릴 수 없다
  if (decoded.stops.some((s) => !s.place)) throw new CommunityError("아직 장소를 정하지 않은 칸이 있어요. 모든 칸을 채운 뒤 올려 주세요");

  const title = cleanText(input.title, TITLE_MAX);
  if (title.length < 2) throw new CommunityError("코스 이름을 2글자 이상 적어 주세요");
  if (isBlockedText(title)) throw new CommunityError("코스 이름에 쓸 수 없는 말(주소·전화번호·욕설 등)이 있어요");

  // 메모는 예약자 이름·연락처가 들어가기 쉬워서 기본은 빼고, 올린 사람이 고르면 같이 올린다 (쓸 수 없는 말은 막는다)
  const includeMemos = input.includeMemos === true;
  if (includeMemos && decoded.stops.some((s) => s.memo && isBlockedText(s.memo))) {
    throw new CommunityError("메모에 쓸 수 없는 말(주소·전화번호·욕설 등)이 있어요. 그 메모를 고치거나 메모 없이 올려 주세요");
  }
  // 작성자 이름 = 표시 이름 (적은 이름을 계정에 저장. 다른 사람이 쓰는 이름이면 여기서 막힌다)
  const nickname = await setDisplayName(session.id, input.displayName);
  // 시간표를 빼면 시작 시각을 지운다 (보는 사람에겐 장소 순서와 이동 시간만 보인다)
  const startTime = input.includeTimes === false ? null : decoded.startTime;
  const course = { ...decoded, title, startTime, stops: decoded.stops.map((s) => ({ ...s, memo: includeMemos ? s.memo : "" })) };
  const encoded = encodeCourse(course);
  const nights = Math.max(decoded.nights ?? 0, places.filter((p) => isStayStop({ place: p, categoryId: null })).length);
  const theme: CommunityTheme = USER_THEMES.includes(input.theme as CommunityTheme) ? (input.theme as CommunityTheme) : nights > 0 ? "trip" : "date";
  const [provinceId, hotspotId] = typeof input.region === "string" ? input.region.split(".") : [];
  const region = provinceId && hotspotId ? findRegion(provinceId, hotspotId) : null;
  const area = region?.hotspot?.name ?? places[0].address.split(" ").slice(0, 2).join(" ");

  const dupKey = `cc:dup:${session.id}:${hash(encoded, 22)}`;
  // 올리기 횟수는 사람(작성자 번호)마다 센다
  const ipKey = `ratelimit:cc-create:${session.id}`;
  const dayKey = `cc:created:${kstDay()}`;
  const [existing, ipCount, , dayCount] = await redis([
    ["GET", dupKey],
    ["INCR", ipKey],
    ["EXPIRE", ipKey, 3600, "NX"],
    ["INCR", dayKey],
    ["EXPIRE", dayKey, 26 * 3600, "NX"],
  ]);
  if (typeof existing === "string" && isPostId(existing)) {
    const [still] = await redis([["GET", POST(existing)]]);
    const post = parsePost(still);
    if (post && !post.hidden) return { id: existing };
  }
  if (Number(ipCount) > CREATE_PER_IP_HOUR) throw new CommunityError("코스를 너무 많이 올렸어요. 한 시간 뒤에 다시 올려 주세요", 429);
  if (Number(dayCount) > CREATE_PER_DAY) throw new CommunityError("오늘 올릴 수 있는 코스가 모두 찼어요. 내일 다시 올려 주세요", 429);

  const id = newId();
  const createdAt = Date.now();
  // 장소 사진은 올릴 때 한 번 찾아 둔다 (올리기 창에서 이미 본 사진이라 대부분 보관된 검색 결과를 다시 쓴다)
  const photos = await placePhotos(places);
  const coverPlace = typeof input.coverPlaceId === "string" ? photos[input.coverPlaceId] : undefined;
  // 대표 사진은 고른 장소 사진, 없으면 사진이 있는 첫 장소 (사진 파일을 직접 받지 않아 부적절한 사진·저장소 가득 참을 막는다)
  const cover: PlacePhoto | null = coverPlace ?? places.map((p) => photos[p.id]).find(Boolean) ?? null;
  const post: StoredPost = {
    id,
    course: encoded,
    title,
    nickname,
    theme,
    area,
    places: places.slice(0, 4).map((p) => p.name),
    placeCount: places.length,
    nights,
    createdAt,
    author: { id: session.id, provider: session.provider, nickname },
    photos,
    cover,
  };
  await redis([
    ["SET", POST(id), JSON.stringify(post)],
    ["ZADD", VIEWS, "NX", 0, id],
    ["ZADD", RECENT, createdAt, id],
    ["ZADD", MINE(session.id), createdAt, id],
    ["SET", dupKey, id, "EX", 30 * DAY],
  ]);
  return { id };
}

export async function getPost(id: string): Promise<CommunityPost | null> {
  if (!isPostId(id)) return null;
  const [raw, views] = await redis([
    ["GET", POST(id)],
    ["ZSCORE", VIEWS, id],
  ]);
  const post = parsePost(raw);
  if (!post || post.hidden) return null;
  const [named] = await withCurrentNames([post]);
  return toPublic(named, Number(views) || 0);
}

/** 조회수 +1 (같은 사람은 하루에 한 번). 없는 글이면 null */
export async function addView(id: string, ip: string): Promise<number | null> {
  const seenKey = `cc:seen:${id}:${visitor(ip)}`;
  const [first] = await redis([["SET", seenKey, 1, "NX", "EX", DAY]]);
  if (first !== "OK") {
    const [views] = await redis([["ZSCORE", VIEWS, id]]);
    return views === null ? null : Number(views);
  }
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
  if (!post || post.hidden) return null;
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

/** 올린 사람이 지우기: 로그인한 작성자 본인, 또는 로그인 전에 올린 글이면 그 브라우저의 열쇠 */
export async function deletePost(id: string, session: Session | null, token: string): Promise<boolean> {
  const [raw] = await redis([["GET", POST(id)]]);
  const post = parsePost(raw);
  if (!post || !isOwner(post, session, token)) return false;
  await redis([
    ["DEL", POST(id)],
    ["ZREM", VIEWS, id],
    ["ZREM", RECENT, id],
    ...(post.author ? [["ZREM", MINE(post.author.id), id]] : []),
  ]);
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

/** "내 코스" 화면: 로그인한 사람이 올린 코스 (최신순). 신고로 숨겨진 글도 hidden으로 같이 보여 준다 */
export async function loadMyPosts(session: Session): Promise<MyPostItem[]> {
  await indexOldPosts();
  const [idsRaw] = await redis([["ZREVRANGE", MINE(session.id), 0, MY_POSTS_MAX - 1]]);
  const ids = Array.isArray(idsRaw) ? (idsRaw as string[]).filter(isPostId) : [];
  if (ids.length === 0) return [];
  const [raws, scores] = await redis([
    ["MGET", ...ids.map(POST)],
    ["ZMSCORE", VIEWS, ...ids],
  ]);
  const views = new Map(ids.map((id, i) => [id, Number((scores as unknown[] | null)?.[i]) || 0]));
  const stored = (Array.isArray(raws) ? raws : []).flatMap((raw) => {
    const post = parsePost(raw);
    return post && post.author?.id === session.id ? [post] : [];
  });
  return (await withCurrentNames(stored)).map((post) => ({ ...postToItem(toPublic(post, views.get(post.id) ?? 0), session), hidden: Boolean(post.hidden) }));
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
    return post && !post.hidden ? [post] : [];
  });
  const posts = (await withCurrentNames(stored)).map((post) => toPublic(post, views.get(post.id) ?? 0));
  return { posts, pickViews: new Map(pickIds.map((id) => [id, views.get(id) ?? 0])) };
}
