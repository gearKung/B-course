import "server-only";
import type { Session } from "@/lib/auth";
import {
  CommunityError,
  deletePost,
  getDisplayName,
  hidePublished,
  linkPosts,
  MY_COURSES,
  parseShareSettings,
  publishCourse,
  publishedStatuses,
  setDisplayName,
  unlinkedPosts,
  updatePublished,
  type PublishedStatus,
  type StoredPost,
} from "@/lib/community-store";
import { PROVINCES } from "@/lib/course/regions";
import { decodeCourse } from "@/lib/course/share";
import type { CourseSnapshot, RegionSelection } from "@/lib/course/types";
import { redis } from "@/lib/kv";
import {
  isMyCourseId,
  LOGIN_HINT_COOKIE,
  MY_COURSES_MAX,
  shareBlocker,
  type MyCourseDetail,
  type MyCourseSummary,
  type ShareSettings,
  type SyncResult,
} from "@/lib/my-courses";

/**
 * 내 코스 저장소 (카카오·네이버로 로그인한 사람만, Upstash Redis).
 *
 * 키 구조
 *   mc:{작성자}           → 해시 {코스 id: StoredMyCourse JSON}. 메모·시간까지 담은 원본이라 본인만 본다
 *   mc:imported:{작성자}  → 내 코스가 생기기 전에 공개한 코스를 내 코스로 가져왔는지
 *   ratelimit:mc-save:{작성자} → 한 시간 저장 횟수
 * 모두의 코스에 보이는 코스(cc:post:{id})는 공개 범위만큼만 따로 만들어 둔다 (lib/community-store.ts).
 * 공개 중인 코스를 고쳐 저장하면 공개된 코스도 다시 만든다
 */

const IMPORTED = (authorId: string) => `mc:imported:${authorId}`;
/** 한 사람이 한 시간에 저장할 수 있는 횟수 (코스를 고칠 때마다 저장하므로 넉넉하게) */
const SAVE_PER_HOUR = 120;
/** 코스 본문 길이 상한 (공유 링크 모양. 장소 수십 곳 + 메모도 들어간다) */
const DATA_MAX = 12_000;

type StoredShare = { postId: string; settings: ShareSettings; syncError?: string | null };
type StoredMyCourse = {
  id: string;
  /** 코스 본문 (공유 링크와 같은 모양, 메모·시간 포함) */
  data: string;
  region: RegionSelection;
  title: string;
  placeNames: string[];
  savedAt: number;
  /** 모두의 코스에 공개한 적이 있으면: 공개 코스 id와 공개 범위 (켜고 끄는 상태는 공개 코스 쪽에 있다) */
  share?: StoredShare | null;
};

function isRegion(value: unknown): value is RegionSelection {
  const r = value as RegionSelection | null;
  return typeof r?.provinceId === "string" && r.provinceId.length < 40 && (r.hotspotId === null || (typeof r.hotspotId === "string" && r.hotspotId.length < 40));
}

function parseCourse(raw: unknown): StoredMyCourse | null {
  if (typeof raw !== "string") return null;
  try {
    const course = JSON.parse(raw) as StoredMyCourse;
    return course && isMyCourseId(course.id) && typeof course.data === "string" && isRegion(course.region) ? course : null;
  } catch {
    return null;
  }
}

const decode = (data: string) => (data.length < DATA_MAX ? decodeCourse(data) : null);
const placeNamesOf = (course: CourseSnapshot) => course.stops.flatMap((s) => (s.place ? [s.place.name] : []));
/** 코스 이름 (안 정했으면 첫 장소 이름으로. 이 브라우저에 저장할 때와 같은 규칙) */
const titleOf = (course: CourseSnapshot) => course.title.trim() || `${placeNamesOf(course)[0] ?? "새"} 코스`;

function toSummary(course: StoredMyCourse, statuses: Map<string, PublishedStatus | null>): MyCourseSummary {
  const status = course.share ? statuses.get(course.share.postId) : null;
  const decoded = decode(course.data);
  return {
    id: course.id,
    title: course.title,
    placeNames: course.placeNames,
    savedAt: course.savedAt,
    region: course.region,
    share:
      course.share && status
        ? { postId: course.share.postId, status: status.status, views: status.views, settings: course.share.settings, syncError: course.share.syncError ?? null }
        : null,
    blocked: decoded ? shareBlocker(decoded) : "코스를 읽지 못했어요",
  };
}

async function summarize(courses: StoredMyCourse[]): Promise<MyCourseSummary[]> {
  const statuses = await publishedStatuses(courses.flatMap((c) => (c.share ? [c.share.postId] : [])));
  return courses.map((c) => toSummary(c, statuses));
}

async function readAll(session: Session): Promise<StoredMyCourse[]> {
  const [flat] = await redis([["HGETALL", MY_COURSES(session.id)]]);
  // [코스 id, 값, 코스 id, 값, …]
  const list = Array.isArray(flat) ? (flat as unknown[]) : [];
  const out: StoredMyCourse[] = [];
  for (let i = 1; i < list.length; i += 2) {
    const course = parseCourse(list[i]);
    if (course) out.push(course);
  }
  return out;
}

async function readOne(session: Session, id: unknown): Promise<StoredMyCourse | null> {
  if (!isMyCourseId(id)) return null;
  const [raw] = await redis([["HGET", MY_COURSES(session.id), id]]);
  return parseCourse(raw);
}

const write = (session: Session, course: StoredMyCourse) => redis([["HSET", MY_COURSES(session.id), course.id, JSON.stringify(course)]]);

/** 저장 횟수 세기 (한 사람이 한 시간에 SAVE_PER_HOUR번까지) */
async function countSave(session: Session) {
  const key = `ratelimit:mc-save:${session.id}`;
  const [count] = await redis([
    ["INCR", key],
    ["EXPIRE", key, 3600, "NX"],
  ]);
  if (Number(count) > SAVE_PER_HOUR) throw new CommunityError("너무 자주 저장했어요. 잠시 뒤에 다시 저장해 주세요", 429);
}

/** 내 코스 목록 (최근에 저장한 순). 처음 열 때 예전에 공개한 코스를 내 코스로 가져온다 */
export async function listMyCourses(session: Session): Promise<MyCourseSummary[]> {
  await importOldPosts(session);
  const courses = (await readAll(session)).sort((a, b) => b.savedAt - a.savedAt);
  return summarize(courses);
}

/** 코스 하나 (본문까지: 코스 만들기 화면에서 열거나 공개 설정 창에서 쓴다) */
export async function getMyCourse(session: Session, id: unknown): Promise<MyCourseDetail | null> {
  const course = await readOne(session, id);
  if (!course) return null;
  const [summary] = await summarize([course]);
  return { ...summary, data: course.data };
}

/**
 * 내 코스 저장 (같은 id면 덮어쓴다). 공개 중인 코스면 모두의 코스에 보이는 내용도 같이 고친다 (주소·조회수는 그대로).
 * 공개할 수 없는 내용이 되면(빈 칸이 생김 등) 공개된 코스는 예전 내용 그대로 두고 이유를 남긴다 (sync.failed)
 */
export async function saveMyCourse(session: Session, id: unknown, data: unknown, region: unknown): Promise<{ course: MyCourseSummary; sync: SyncResult }> {
  if (!isMyCourseId(id)) throw new CommunityError("잘못된 코스예요");
  const decoded = typeof data === "string" ? decode(data) : null;
  if (!decoded || typeof data !== "string") throw new CommunityError("코스를 읽지 못했어요. 새로고침한 뒤 다시 저장해 주세요");
  if (!isRegion(region)) throw new CommunityError("지역을 다시 골라 주세요");
  await countSave(session);

  const key = MY_COURSES(session.id);
  const [raw, count] = await redis([
    ["HGET", key, id],
    ["HLEN", key],
  ]);
  const existing = parseCourse(raw);
  if (!existing && Number(count) >= MY_COURSES_MAX) {
    throw new CommunityError(`내 코스는 ${MY_COURSES_MAX}개까지 저장할 수 있어요. 안 쓰는 코스를 지운 뒤 저장해 주세요`, 409);
  }
  const course: StoredMyCourse = {
    id,
    data,
    region: { provinceId: region.provinceId, hotspotId: region.hotspotId },
    title: titleOf(decoded),
    placeNames: placeNamesOf(decoded),
    savedAt: Date.now(),
    share: existing?.share ?? null,
  };

  let sync: SyncResult = { status: "none" };
  const share = course.share;
  if (share) {
    const status = (await publishedStatuses([share.postId])).get(share.postId);
    if (!status) {
      // 공개 코스가 지워졌으면 연결만 끊는다
      course.share = null;
    } else if (status.status === "public") {
      try {
        const updated = await updatePublished(share.postId, session, data, course.region, share.settings);
        course.share = updated ? { ...share, syncError: null } : null;
        if (updated) sync = { status: "ok" };
      } catch (err) {
        const message = err instanceof CommunityError ? err.message : "모두의 코스에 반영하지 못했어요. 잠시 뒤에 다시 저장해 주세요";
        if (!(err instanceof CommunityError)) console.warn("[my-courses] 공개 코스 반영 실패", err instanceof Error ? err.message : err);
        course.share = { ...share, syncError: message };
        sync = { status: "failed", error: message };
      }
    } else {
      // 공개를 꺼 뒀거나 신고로 숨겨졌으면 지금 반영하지 않고, 다시 켤 때 그때 내용으로 만든다
      course.share = { ...share, syncError: null };
    }
  }
  await write(session, course);
  const [summary] = await summarize([course]);
  return { course: summary, sync };
}

/**
 * 공개 켜기·끄기와 공개 범위 바꾸기.
 * - 켜기(enabled: true): 처음이면 공개 코스를 새로 만들고, 꺼 뒀던 코스면 지금 내용·범위로 고쳐서 다시 보여 준다 (조회수 그대로)
 * - 끄기(enabled: false): 목록·주소에서 뺀다 (지우지 않는다). 범위를 같이 보내면 범위만 바꿔 두고 다시 켤 때 쓴다
 * 작성자 이름(표시 이름)은 처음 공개할 때 정하고, 바꾸면 예전에 공개한 코스에도 새 이름이 보인다
 */
export async function shareMyCourse(session: Session, id: unknown, input: { enabled?: unknown; settings?: unknown; displayName?: unknown }): Promise<MyCourseSummary> {
  const course = await readOne(session, id);
  if (!course) throw new CommunityError("없는 코스예요. 새로고침해 주세요", 404);
  const settings = input.settings !== undefined && input.settings !== null ? parseShareSettings(input.settings) : course.share?.settings;

  if (input.enabled !== true) {
    if (course.share) {
      const hidden = await hidePublished(course.share.postId, session);
      course.share = hidden ? { ...course.share, settings: settings ?? course.share.settings } : null;
      await write(session, course);
    }
    return (await summarize([course]))[0];
  }

  if (!settings) throw new CommunityError("공개 범위를 골라 주세요");
  // 표시 이름: 보냈으면 계정에 저장(같은 이름은 한 사람만), 안 보냈으면 정해 둔 이름
  const nickname = typeof input.displayName === "string" ? await setDisplayName(session.id, input.displayName) : await getDisplayName(session.id);
  if (!nickname) throw new CommunityError("작성자로 보일 표시 이름을 적어 주세요");

  let postId = course.share?.postId ?? null;
  if (postId && !(await updatePublished(postId, session, course.data, course.region, settings, true))) postId = null;
  if (!postId) postId = await publishCourse(session, course.id, nickname, course.data, course.region, settings);
  course.share = { postId, settings, syncError: null };
  await write(session, course);
  return (await summarize([course]))[0];
}

/** 내 코스 지우기. 모두의 코스에 공개한 코스도 같이 지운다 */
export async function removeMyCourse(session: Session, id: unknown): Promise<boolean> {
  const course = await readOne(session, id);
  if (!course) return false;
  if (course.share) await deletePost(course.share.postId, session, "");
  await redis([["HDEL", MY_COURSES(session.id), course.id]]);
  return true;
}

/**
 * 이 브라우저에 저장해 둔 코스를 계정으로 옮긴다 (로그인하기 전에 저장한 코스).
 * id가 같은 코스가 계정에 이미 있으면 계정 쪽을 둔다. 옮겼거나 이미 있는 코스 id 목록을 돌려준다 (그 코스는 브라우저에서 지워도 된다)
 */
export async function importLocalCourses(session: Session, entries: unknown): Promise<string[]> {
  if (!Array.isArray(entries)) throw new CommunityError("잘못된 요청이에요");
  await countSave(session);
  const key = MY_COURSES(session.id);
  const existing = new Set((await readAll(session)).map((c) => c.id));
  let room = MY_COURSES_MAX - existing.size;
  const done: string[] = [];
  const commands: (string | number)[][] = [];
  for (const raw of entries.slice(0, 60)) {
    const e = (raw ?? {}) as Record<string, unknown>;
    if (!isMyCourseId(e.id) || typeof e.data !== "string" || !isRegion(e.region)) continue;
    if (existing.has(e.id)) {
      done.push(e.id);
      continue;
    }
    if (room <= 0) break;
    const decoded = decode(e.data);
    if (!decoded) continue;
    const savedAt = Number(e.savedAt) > 0 && Number(e.savedAt) <= Date.now() ? Number(e.savedAt) : Date.now();
    const course: StoredMyCourse = {
      id: e.id,
      data: e.data,
      region: { provinceId: e.region.provinceId, hotspotId: e.region.hotspotId },
      title: titleOf(decoded),
      placeNames: placeNamesOf(decoded),
      savedAt,
      share: null,
    };
    commands.push(["HSET", key, course.id, JSON.stringify(course)]);
    existing.add(course.id);
    done.push(course.id);
    room -= 1;
  }
  if (commands.length > 0) await redis(commands);
  return done;
}

/** 장소 좌표에서 가장 가까운 동네 (예전 공개 코스엔 고른 동네가 남아 있지 않아서) */
function nearestRegion(lat: number, lng: number): RegionSelection {
  let best: RegionSelection = { provinceId: PROVINCES[0].id, hotspotId: null };
  let bestDistance = Infinity;
  const squash = Math.cos((lat * Math.PI) / 180);
  for (const province of PROVINCES) {
    for (const hotspot of province.hotspots) {
      const distance = (hotspot.lat - lat) ** 2 + ((hotspot.lng - lng) * squash) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { provinceId: province.id, hotspotId: hotspot.id };
      }
    }
  }
  return best;
}

/** 대표 사진이 어느 장소 사진인지 (예전 공개 코스엔 사진만 남아 있다) */
function coverPlaceIdOf(post: StoredPost): string | null {
  if (!post.cover || !post.photos) return null;
  return Object.entries(post.photos).find(([, photo]) => photo.url === post.cover?.url)?.[0] ?? null;
}

/**
 * 내 코스가 생기기 전에 공개한 코스를 내 코스로 가져온다 (사람마다 한 번).
 * 원본이 따로 없어서 공개했던 내용 그대로 가져온다 (공개하지 않았던 메모·시간표는 없다)
 */
async function importOldPosts(session: Session) {
  const [done] = await redis([["GET", IMPORTED(session.id)]]);
  if (done) return;
  const posts = await unlinkedPosts(session, MY_COURSES_MAX);
  if (posts.length > 0) {
    const key = MY_COURSES(session.id);
    const [count] = await redis([["HLEN", key]]);
    const room = Math.max(0, MY_COURSES_MAX - (Number(count) || 0));
    const commands: (string | number)[][] = [];
    const links: { post: StoredPost; sourceId: string }[] = [];
    for (const post of posts.slice(0, room)) {
      const decoded = decode(post.course);
      if (!decoded) continue;
      const id = `c${post.id}`;
      const first = decoded.stops.find((s) => s.place)?.place;
      const course: StoredMyCourse = {
        id,
        data: post.course,
        region: first ? nearestRegion(first.lat, first.lng) : { provinceId: PROVINCES[0].id, hotspotId: null },
        title: post.title,
        placeNames: placeNamesOf(decoded),
        savedAt: post.createdAt,
        share: {
          postId: post.id,
          settings: {
            title: post.title,
            theme: post.theme,
            coverPlaceId: coverPlaceIdOf(post),
            includeMemos: decoded.stops.some((s) => s.memo.trim()),
            includeTimes: Boolean(decoded.startTime),
          },
          syncError: null,
        },
      };
      commands.push(["HSET", key, id, JSON.stringify(course)]);
      links.push({ post, sourceId: id });
    }
    if (commands.length > 0) await redis(commands);
    await linkPosts(links);
  }
  await redis([["SET", IMPORTED(session.id), "1"]]);
}

/* ---------- API 응답 ---------- */

const NO_STORE = { "Cache-Control": "no-store" };

/** 로그인이 필요할 때. 로그인 표시 쿠키도 지워서 화면이 다음부터 이 브라우저 저장으로 돌아가게 한다 */
export function needLogin() {
  return Response.json(
    { error: "카카오나 네이버로 로그인해 주세요" },
    { status: 401, headers: { ...NO_STORE, "Set-Cookie": `${LOGIN_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax` } },
  );
}

/** 오류 응답: 안내할 수 있는 오류(CommunityError)면 그 문구, 아니면 기록을 남기고 일반 안내 */
export function failure(err: unknown, fallback: string) {
  if (err instanceof CommunityError) return Response.json({ error: err.message }, { status: err.status, headers: NO_STORE });
  console.warn("[my-courses]", fallback, err instanceof Error ? err.message : err);
  return Response.json({ error: fallback }, { status: 500, headers: NO_STORE });
}

export const ok = (body: unknown) => Response.json(body, { headers: NO_STORE });
