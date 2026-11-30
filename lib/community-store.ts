import "server-only";
import { createHash } from "node:crypto";
import { BOARD_SIZE, cleanText, isBlockedText, NICKNAME_MAX, TITLE_MAX, USER_THEMES, type CommunityItem, type CommunityTheme } from "@/lib/community";
import { isStayStop } from "@/lib/course/schedule";
import { decodeCourse, encodeCourse } from "@/lib/course/share";
import { isKvEnabled, redis } from "@/lib/kv";
import { findRegion } from "@/lib/region-guide";

/**
 * 모두의 코스 저장소 (Upstash Redis, lib/kv.ts).
 *
 * 키 구조
 *   cc:post:{id}          → 올린 코스 JSON (StoredPost). 메모는 빼고 저장한다
 *   cc:views              → 정렬 집합 {id: 조회수} (올린 코스 + 테마 코스 "pick-…")
 *   cc:recent             → 정렬 집합 {id: 올린 시각} (최신순 목록)
 *   cc:seen:{id}:{사람}    → 같은 사람이 하루에 한 번만 조회수를 올리게 (하루 뒤 삭제)
 *   cc:reports:{id}       → 신고한 사람 집합. 3명이면 목록에서 숨긴다
 *   cc:dup:{코스}          → 똑같은 코스를 또 올리면 처음 올린 글로 (30일)
 * "사람"은 IP를 그대로 두지 않고 해시로 줄여서 저장한다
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
  ownerHash: string;
  hidden?: boolean;
};

export type CommunityPost = Omit<StoredPost, "ownerHash"> & { views: number };

const POST = (id: string) => `cc:post:${id}`;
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
/** 조회·신고를 사람마다 한 번씩 세기 위한 표시 (IP 원문은 저장하지 않는다) */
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

function toPublic(post: StoredPost, views: number): CommunityPost {
  const { ownerHash: _owner, ...rest } = post;
  void _owner;
  return { ...rest, views };
}

export function postToItem(post: CommunityPost): CommunityItem {
  return {
    id: post.id,
    kind: "user",
    title: post.title,
    nickname: post.nickname,
    theme: post.theme,
    area: post.area,
    places: post.places,
    placeCount: post.placeCount,
    nights: post.nights,
    views: post.views,
    createdAt: post.createdAt,
    href: `/courses/${post.id}`,
    cover: null,
  };
}

type CreateInput = { course: unknown; title: unknown; nickname: unknown; theme: unknown; region: unknown };

/** 코스 올리기. 같은 코스를 또 올리면 처음 글을 돌려준다 (token은 null) */
export async function createPost(input: CreateInput, ip: string): Promise<{ id: string; token: string | null }> {
  const decoded = typeof input.course === "string" && input.course.length < 12_000 ? decodeCourse(input.course) : null;
  const places = decoded?.stops.flatMap((s) => (s.place ? [s.place] : [])) ?? [];
  if (!decoded || places.length < 2) throw new CommunityError("장소를 2곳 이상 담은 코스만 올릴 수 있어요");

  const title = cleanText(input.title, TITLE_MAX);
  const nickname = cleanText(input.nickname, NICKNAME_MAX) || null;
  if (title.length < 2) throw new CommunityError("코스 이름을 2글자 이상 적어 주세요");
  if (isBlockedText(title) || (nickname && isBlockedText(nickname))) {
    throw new CommunityError("이름에 쓸 수 없는 말(주소·전화번호·욕설 등)이 있어요");
  }

  // 메모(예약자 이름·연락처가 들어가기 쉽다)는 빼고, 제목은 올린 이름으로
  const course = { ...decoded, title, stops: decoded.stops.map((s) => ({ ...s, memo: "" })) };
  const encoded = encodeCourse(course);
  const nights = Math.max(decoded.nights ?? 0, places.filter((p) => isStayStop({ place: p, categoryId: null })).length);
  const theme: CommunityTheme = USER_THEMES.includes(input.theme as CommunityTheme) ? (input.theme as CommunityTheme) : nights > 0 ? "trip" : "date";
  const [provinceId, hotspotId] = typeof input.region === "string" ? input.region.split(".") : [];
  const region = provinceId && hotspotId ? findRegion(provinceId, hotspotId) : null;
  const area = region?.hotspot?.name ?? places[0].address.split(" ").slice(0, 2).join(" ");

  const dupKey = `cc:dup:${hash(encoded, 22)}`;
  const person = visitor(ip);
  const ipKey = `ratelimit:cc-create:${person}`;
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
    if (post && !post.hidden) return { id: existing, token: null };
  }
  if (Number(ipCount) > CREATE_PER_IP_HOUR) throw new CommunityError("코스를 너무 많이 올렸어요. 한 시간 뒤에 다시 올려 주세요", 429);
  if (Number(dayCount) > CREATE_PER_DAY) throw new CommunityError("오늘 올릴 수 있는 코스가 모두 찼어요. 내일 다시 올려 주세요", 429);

  const id = newId();
  const token = newId() + newId();
  const createdAt = Date.now();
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
    ownerHash: hash(token, 32),
  };
  await redis([
    ["SET", POST(id), JSON.stringify(post)],
    ["ZADD", VIEWS, "NX", 0, id],
    ["ZADD", RECENT, createdAt, id],
    ["SET", dupKey, id, "EX", 30 * DAY],
  ]);
  return { id, token };
}

export async function getPost(id: string): Promise<CommunityPost | null> {
  if (!isPostId(id)) return null;
  const [raw, views] = await redis([
    ["GET", POST(id)],
    ["ZSCORE", VIEWS, id],
  ]);
  const post = parsePost(raw);
  return post && !post.hidden ? toPublic(post, Number(views) || 0) : null;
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

/** 신고: 3명이 신고하면 목록·주소에서 숨긴다 (지우진 않아 운영자가 되살릴 수 있다) */
export async function reportPost(id: string, ip: string): Promise<"reported" | "hidden" | null> {
  const [raw] = await redis([["GET", POST(id)]]);
  const post = parsePost(raw);
  if (!post || post.hidden) return null;
  const key = `cc:reports:${id}`;
  const [, count] = await redis([
    ["SADD", key, visitor(ip)],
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

/** 올린 사람이 지우기 (올릴 때 받은 열쇠가 맞아야) */
export async function deletePost(id: string, token: string): Promise<boolean> {
  const [raw] = await redis([["GET", POST(id)]]);
  const post = parsePost(raw);
  if (!post || hash(token, 32) !== post.ownerHash) return false;
  await redis([
    ["DEL", POST(id)],
    ["ZREM", VIEWS, id],
    ["ZREM", RECENT, id],
  ]);
  return true;
}

/**
 * 게시판 목록: 조회수 위쪽 + 최신 글, 그리고 테마 코스(pick-…)의 조회수.
 * keepStatic: 1분마다 다시 그리는 게시판 페이지에서 부른다 (lib/kv.ts)
 */
export async function loadBoard(pickIds: string[]): Promise<{ posts: CommunityPost[]; pickViews: Map<string, number> }> {
  const [topRaw, recentRaw] = await redis(
    [
      ["ZREVRANGE", VIEWS, 0, BOARD_SIZE * 2, "WITHSCORES"],
      ["ZREVRANGE", RECENT, 0, BOARD_SIZE - 1],
    ],
    { keepStatic: true },
  );
  const top = Array.isArray(topRaw) ? (topRaw as string[]) : [];
  const views = new Map<string, number>();
  for (let i = 0; i + 1 < top.length; i += 2) views.set(top[i], Number(top[i + 1]) || 0);
  const ids = [...new Set([...[...views.keys()].filter(isPostId).slice(0, BOARD_SIZE), ...(Array.isArray(recentRaw) ? (recentRaw as string[]) : [])])];
  const missing = [...ids, ...pickIds].filter((id) => !views.has(id));

  const commands: (string | number)[][] = [];
  if (ids.length) commands.push(["MGET", ...ids.map(POST)]);
  if (missing.length) commands.push(["ZMSCORE", VIEWS, ...missing]);
  const results = commands.length ? await redis(commands, { keepStatic: true }) : [];
  const raws = ids.length ? (results[0] as unknown[]) : [];
  const scores = missing.length ? (results[ids.length ? 1 : 0] as unknown[]) : [];
  missing.forEach((id, i) => views.set(id, Number(scores?.[i]) || 0));

  const posts = raws.flatMap((raw) => {
    const post = parsePost(raw);
    return post && !post.hidden ? [toPublic(post, views.get(post.id) ?? 0)] : [];
  });
  return { posts, pickViews: new Map(pickIds.map((id) => [id, views.get(id) ?? 0])) };
}
