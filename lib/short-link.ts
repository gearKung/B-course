import "server-only";
import { decodeCourse, SHARE_PARAM } from "@/lib/course/share";
import { isKvEnabled, redis } from "@/lib/kv";
import { decodeMidpoint, MIDPOINT_PARAM } from "@/lib/midpoint";

/**
 * 짧은 공유 링크: /s/abc12345 → /?c=…(코스) 또는 /midpoint?p=…(중간 지점 결과).
 * 코스 내용을 통째로 담은 주소는 카톡에 그대로 보이면 수백 자라 지저분해서, 내용은 저장소에 두고 짧은 주소만 보낸다.
 * 같은 내용이면 언제나 같은 주소(내용의 해시)라 여러 번 만들어도 저장소가 늘지 않는다.
 *
 * 키: short:{id} → 원래 주소("/?c=…"), 1년 보관 (다시 만들면 1년 연장)
 */

export const SHORT_TTL_SECONDS = 365 * 24 * 60 * 60;
const MAX_TARGET_LENGTH = 12_000;
/** 사이트 전체에서 하루에 새로 만들 수 있는 짧은 링크 수 (장난 방지) */
const CREATE_PER_DAY = 20_000;
const ID_LENGTH = 8;
const BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

export const isShortLinkEnabled = isKvEnabled;

/** 줄일 수 있는 주소인지: 사이트 안의 코스(?c=) / 중간 지점(?p=) 주소이고 내용이 올바를 것 */
export function validTarget(target: unknown): string | null {
  if (typeof target !== "string" || target.length > MAX_TARGET_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(target, "https://x.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "https://x.invalid") return null; // 다른 사이트 주소는 받지 않는다 (열린 리디렉트 방지)
  const course = url.pathname === "/" ? url.searchParams.get(SHARE_PARAM) : null;
  if (course && decodeCourse(course)) return `/?${SHARE_PARAM}=${course}`;
  const midpoint = url.pathname === "/midpoint" ? url.searchParams.get(MIDPOINT_PARAM) : null;
  if (midpoint && decodeMidpoint(midpoint)) return `/midpoint?${MIDPOINT_PARAM}=${midpoint}`;
  return null;
}

async function idFor(target: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(target)));
  return [...digest.slice(0, ID_LENGTH)].map((b) => BASE62[b % 62]).join("");
}

const kstDay = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, "");

export class ShortLinkLimitError extends Error {}

/** 짧은 주소 id를 만들어(이미 있으면 보관 기간만 연장) 돌려준다 */
export async function createShortLink(target: string): Promise<string> {
  const id = await idFor(target);
  const key = `short:${id}`;
  const dayKey = `short:created:${kstDay()}`;
  const [existing] = await redis([["GET", key]]);
  if (existing !== target) {
    const [count] = await redis([["INCR", dayKey], ["EXPIRE", dayKey, 26 * 3600, "NX"]]);
    if (Number(count) > CREATE_PER_DAY) throw new ShortLinkLimitError("오늘은 짧은 링크를 더 만들 수 없어요");
  }
  await redis([["SET", key, target, "EX", SHORT_TTL_SECONDS]]);
  return id;
}

export async function resolveShortLink(id: string): Promise<string | null> {
  if (!/^[0-9A-Za-z]{8}$/.test(id)) return null;
  const [target] = await redis([["GET", `short:${id}`]]);
  return typeof target === "string" ? target : null;
}
