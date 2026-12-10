import { nightsLabel } from "@/lib/course/date";
import type { PlacePhoto } from "@/lib/course/types";

/**
 * 모두의 코스: 사람들이 올린 코스 + B - Course가 고른 테마 코스(글램핑·크리스마스·연말)를 조회수 순위로 보여 준다.
 * 화면·서버가 같이 쓰는 모양과 규칙 (저장은 lib/community-store.ts)
 */

export type CommunityTheme = "date" | "trip" | "christmas" | "glamping" | "anniversary" | "yearend";

/**
 * 테마(카테고리) 목록 하나를 모두의 코스 목록의 거르기 칩과 올리기 창의 테마 고르기가 같이 쓴다
 * (예전엔 목록은 코스가 있는 테마만, 올리기 창은 연말·새해를 뺀 5개라 서로 달랐다)
 */
export const THEMES: { id: CommunityTheme; label: string; emoji: string }[] = [
  { id: "date", label: "데이트", emoji: "💑" },
  { id: "trip", label: "여행·1박", emoji: "🧳" },
  { id: "christmas", label: "크리스마스", emoji: "🎄" },
  { id: "yearend", label: "연말·새해", emoji: "🎆" },
  { id: "glamping", label: "글램핑", emoji: "🏕️" },
  { id: "anniversary", label: "기념일", emoji: "💐" },
];

/** 올리는 사람이 고를 수 있는 테마 = 목록에 보이는 테마 전부 */
export const USER_THEMES: CommunityTheme[] = THEMES.map((t) => t.id);

export const isTheme = (value: unknown): value is CommunityTheme => THEMES.some((t) => t.id === value);
export const themeOf = (id: CommunityTheme) => THEMES.find((t) => t.id === id) ?? THEMES[0];

/** 게시판 한 칸 */
export type CommunityItem = {
  id: string;
  /** user: 사람들이 올린 코스 / pick: B - Course가 고른 테마 코스 (글램핑·크리스마스 페이지로 간다) */
  kind: "user" | "pick";
  title: string;
  /** 올린 사람 (없으면 익명) */
  nickname: string | null;
  theme: CommunityTheme;
  /** "성수·서울숲", "가평" */
  area: string;
  /** 앞쪽 장소 이름 몇 개 */
  places: string[];
  placeCount: number;
  nights: number;
  views: number;
  /** 올린 시각 (ms). 테마 코스는 없음 */
  createdAt: number | null;
  href: string;
  cover: PlacePhoto | null;
  /** 보고 있는 사람(로그인)이 올린 코스면 true → "내 코스" 꼬리표 */
  mine?: boolean;
  /** 검색 결과에서만: 검색어가 든 장소 이름 */
  hits?: string[];
};

/** 로그인하고 돌아왔을 때 주소의 ?login=… 결과 안내 (성공하면 붙지 않는다) */
export const LOGIN_RESULT: Record<string, string> = {
  cancel: "로그인을 취소했어요.",
  fail: "로그인하지 못했어요. 잠시 후 다시 시도해 주세요.",
  unavailable: "지금은 그 방법으로 로그인할 수 없어요.",
};

/** 로그아웃 뒤 "내 코스" 주소에 붙여 "로그아웃했어요"를 보여 준다 (/my?logout=1) */
export const LOGGED_OUT_PARAM = "logout";

export const TITLE_MAX = 30;
/** 표시 이름 (모두의 코스 작성자 이름) 길이 */
export const NICKNAME_MAX = 12;
export const NICKNAME_MIN = 2;

/** 남을 사칭하는 이름 (사이트·운영자처럼 보이는 이름) */
const RESERVED_NAME = /b\s*-?\s*course|비\s*코스|운영자|관리자|admin|공식/i;

/** 표시 이름 확인: 문제가 있으면 안내 문구, 괜찮으면 null */
export function nameProblem(name: string) {
  if (name.length < NICKNAME_MIN) return `표시 이름을 ${NICKNAME_MIN}글자 이상 적어 주세요`;
  if (/\*/.test(name)) return "표시 이름에 * 은 쓸 수 없어요";
  if (RESERVED_NAME.test(name)) return "운영자로 보일 수 있는 이름은 쓸 수 없어요";
  if (isBlockedText(name)) return "표시 이름에 쓸 수 없는 말(주소·전화번호·욕설 등)이 있어요";
  return null;
}

/** 로그인 닉네임을 표시 이름 기본값으로 쓸 수 있는지 (네이버 "85****"·"네이버 사용자"처럼 가려진 이름은 빈칸으로) */
export function suggestName(loginNickname: string) {
  const name = cleanText(loginNickname, NICKNAME_MAX);
  return /\*/.test(name) || /^(카카오|네이버) 사용자$/.test(name) || nameProblem(name) ? "" : name;
}
/** 순위에 보일 개수 */
export const BOARD_SIZE = 60;

/** 앞뒤 공백·줄바꿈을 정리하고 길이를 자른다 */
export function cleanText(value: unknown, max: number) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/**
 * 올리면 안 되는 글: 주소(광고)·전화번호·욕설.
 * 누구나 올리는 곳이라 최소한만 자동으로 막고, 나머지는 신고(3명이면 숨김)로 거른다
 */
const BLOCKED = [
  /https?:|www\.|\.(com|net|kr|io|me|ly|gg)\b/i,
  /0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/,
  /카톡\s*(아이디|id)|오픈\s*채팅|텔레그램/i,
  /시발|씨발|ㅅㅂ|병신|ㅂㅅ|좆|존나|개새|미친년|미친놈|썅|섹스|야동|성인|도박|토토|카지노|대출/,
];

export function isBlockedText(text: string) {
  const compact = text.replace(/\s+/g, "");
  return BLOCKED.some((re) => re.test(text) || re.test(compact));
}

/* ---------- 검색 (화면·서버가 같은 규칙으로) ---------- */

/** 검색어 길이 상한 */
export const SEARCH_MAX = 40;

/**
 * 검색용으로 글자를 맞춘다: 대소문자·전각 글자를 맞추고 띄어쓰기·기호·쓰다 만 낱자(ㅅ, ㅏ)를 뺀다.
 * "카페 어니언" → "카페어니언", "성수·서울숲" → "성수서울숲" (띄어 쓰든 붙여 쓰든 같이 찾게)
 */
export function searchText(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ᄀ-ᇿ㄰-㆏]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/**
 * 검색어 → 찾을 낱말 (띄어 쓴 단위). 낱말을 모두 담은 코스를 찾는다.
 * 한 글자 낱말("숲", "역")은 빼고 찾는다 (두 글자씩 끊어 둔 색인으로 찾아서). 빠진 낱말은 skipped로 알려 준다
 */
export function searchWords(query: string): { words: string[]; skipped: string[] } {
  const all = [...new Set(query.slice(0, SEARCH_MAX).split(/\s+/).map(searchText).filter(Boolean))].slice(0, 5);
  return { words: all.filter((w) => w.length >= 2), skipped: all.filter((w) => w.length < 2) };
}

/** 두 글자씩 끊은 조각 ("서울숲" → 서울, 울숲). 저장소의 검색 색인은 이 조각마다 코스 id를 모아 둔다 */
export function bigrams(text: string): string[] {
  const chars = [...text];
  return [...new Set(chars.slice(0, -1).map((c, i) => c + chars[i + 1]))];
}

/** 검색해 볼 글 (searchText로 맞춘 것): 코스 이름·동네·테마·장소 이름 */
export function searchFields(item: { title: string; area: string; theme: CommunityTheme; places: string[] }) {
  return [item.title, item.area, themeOf(item.theme).label, ...item.places].map(searchText).filter(Boolean);
}

/** 낱말을 모두 담았는지 (한 낱말은 한 칸 안에 붙어 있어야: 코스 이름에 "성", 장소에 "수"면 아니다) */
export const matchesWords = (fields: string[], words: string[]) => words.every((w) => fields.some((f) => f.includes(w)));

/** 검색어가 든 장소 이름 (목록에 "📍 카페 어니언 성수"처럼 왜 찾아졌는지 보여 준다) */
export const placeHits = (places: string[], words: string[]) => places.filter((p) => words.some((w) => searchText(p).includes(w))).slice(0, 3);

/** "성수·서울숲 · 4곳 · 당일" */
export function itemMeta(item: Pick<CommunityItem, "area" | "placeCount" | "nights">) {
  return [item.area, item.placeCount ? `${item.placeCount}곳` : null, nightsLabel(item.nights)].filter(Boolean).join(" · ");
}

/** 조회수 "1.2만" */
export function formatViews(views: number) {
  if (views >= 10000) return `${(views / 10000).toFixed(views >= 100000 ? 0 : 1).replace(/\.0$/, "")}만`;
  return views.toLocaleString("ko-KR");
}

/** 올린 지 얼마나 됐는지 "방금", "3시간 전", "2일 전", "11월 3일" */
export function timeAgo(at: number, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "방금";
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}일 전`;
  const d = new Date(at + 9 * 3_600_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}

/** 내가 올린 코스 (이 브라우저). 지우기 열쇠를 같이 보관한다 */
export const MY_POSTS_KEY = "bcourse:my-posts:v1";
export type MyPost = { id: string; token: string; title: string; at: number };

export function readMyPosts(): MyPost[] {
  try {
    const list = JSON.parse(localStorage.getItem(MY_POSTS_KEY) ?? "[]") as MyPost[];
    return Array.isArray(list) ? list.filter((p) => typeof p?.id === "string" && typeof p?.token === "string") : [];
  } catch {
    return [];
  }
}

export function writeMyPosts(list: MyPost[]) {
  try {
    localStorage.setItem(MY_POSTS_KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    // 저장 못 해도 올리기는 된다 (지우기만 못 함)
  }
}

/** 방금 올린 코스를 "내가 올린 코스"에 (지우기 열쇠와 함께) */
export function rememberMyPost(id: string, token: string, title: string) {
  writeMyPosts([{ id, token, title, at: Date.now() }, ...readMyPosts().filter((p) => p.id !== id)]);
}
