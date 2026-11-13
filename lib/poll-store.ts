import "server-only";
import { MAX_VOTERS, POLL_TTL_SECONDS, type PollData, type PollVote } from "@/lib/poll";

/**
 * 친구 투표 저장소: Upstash Redis (REST API, 패키지 없이 fetch로 호출).
 * Vercel 대시보드 → Storage(Marketplace) → Upstash Redis를 연결하면 아래 환경변수가 자동으로 들어간다.
 *   KV_REST_API_URL / KV_REST_API_TOKEN  (또는 UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN)
 * 키가 없으면 운영 환경에선 투표 기능을 숨기고, 로컬 개발(next dev/start)에선 서버 메모리에 임시 저장해 시험할 수 있게 한다.
 *
 * 키 구조 (모두 30일 뒤 자동 삭제)
 *   poll:{id}        → { course, title, createdAt } JSON
 *   poll:{id}:votes  → 해시 { 투표자ID: { name, picks, at } JSON }
 */

const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
const useMemory = !url || !token;
const isProduction = process.env.VERCEL_ENV === "production";

/** 투표 기능을 켤 수 있는지 (운영에선 저장소가 연결돼 있어야) */
export function isPollEnabled() {
  return !useMemory || !isProduction;
}

/* ---------- 로컬 시험용 메모리 저장소 ---------- */
// Next는 페이지·API마다 모듈을 따로 묶어서, 모듈 변수에 두면 투표 만들기(API)와 투표 화면(페이지)이 서로 다른 저장소를 본다.
// 같은 서버 프로세스 안에서 공유하도록 globalThis에 둔다
const globalStore = globalThis as typeof globalThis & { __pollMemory?: { kv: Map<string, string>; hash: Map<string, Map<string, string>> } };
globalStore.__pollMemory ??= { kv: new Map(), hash: new Map() };
const memory = globalStore.__pollMemory.kv;
const memoryHash = globalStore.__pollMemory.hash;

type Command = (string | number)[];

async function redis(commands: Command[]): Promise<unknown[]> {
  if (useMemory) {
    return commands.map(([cmd, key, ...args]) => {
      const k = String(key);
      switch (String(cmd).toUpperCase()) {
        case "SET":
          memory.set(k, String(args[0]));
          return "OK";
        case "GET":
          return memory.get(k) ?? null;
        case "HSET": {
          const h = memoryHash.get(k) ?? new Map<string, string>();
          h.set(String(args[0]), String(args[1]));
          memoryHash.set(k, h);
          return 1;
        }
        case "HGETALL":
          return [...(memoryHash.get(k) ?? new Map()).entries()].flat();
        case "HLEN":
          return memoryHash.get(k)?.size ?? 0;
        case "HEXISTS":
          return memoryHash.get(k)?.has(String(args[0])) ? 1 : 0;
        case "INCR": {
          const next = Number(memory.get(k) ?? 0) + 1;
          memory.set(k, String(next));
          return next;
        }
        default:
          return 1; // EXPIRE 등은 메모리에선 무시
      }
    });
  }
  const res = await fetch(`${url}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`투표 저장소 오류 (${res.status})`);
  const results = (await res.json()) as { result?: unknown; error?: string }[];
  const failed = results.find((r) => r.error);
  if (failed) throw new Error(`투표 저장소 오류: ${failed.error}`);
  return results.map((r) => r.result);
}

/** 짧고 추측하기 어려운 투표 주소 (영문·숫자 10자) */
function newId() {
  const chars = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return [...bytes].map((b) => chars[b % chars.length]).join("");
}

/** 투표 만들기 상한: 같은 IP 한 시간 / 사이트 전체 하루 (저장소가 장난으로 가득 차지 않게) */
const CREATE_PER_IP_HOUR = 10;
const CREATE_PER_DAY = 2000;

export class PollLimitError extends Error {}

/** 한국 날짜 "20261113" (하루 상한 키) */
const kstDay = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, "");

export async function createPoll(course: string, title: string, ip: string): Promise<string> {
  const ipKey = `ratelimit:poll-create:${ip.replace(/[^0-9a-fA-F:.]/g, "").slice(0, 45) || "unknown"}`;
  const dayKey = `polls:created:${kstDay()}`;
  const [ipCount, , dayCount] = await redis([
    ["INCR", ipKey],
    ["EXPIRE", ipKey, 3600, "NX"],
    ["INCR", dayKey],
    ["EXPIRE", dayKey, 26 * 3600, "NX"],
  ]);
  if (Number(ipCount) > CREATE_PER_IP_HOUR) throw new PollLimitError("투표를 너무 많이 만들었어요. 한 시간 뒤에 다시 시도해주세요");
  if (Number(dayCount) > CREATE_PER_DAY) throw new PollLimitError("오늘 만들 수 있는 투표가 모두 찼어요. 내일 다시 시도해주세요");

  const id = newId();
  const meta = JSON.stringify({ course, title, createdAt: Date.now() });
  await redis([["SET", `poll:${id}`, meta, "EX", POLL_TTL_SECONDS]]);
  return id;
}

export async function getPoll(id: string): Promise<PollData | null> {
  if (!/^[a-z0-9]{10}$/.test(id)) return null;
  const [meta, flat] = await redis([
    ["GET", `poll:${id}`],
    ["HGETALL", `poll:${id}:votes`],
  ]);
  if (typeof meta !== "string") return null;
  const { course, title, createdAt } = JSON.parse(meta) as { course: string; title: string; createdAt: number };
  const votes: PollVote[] = [];
  const list = Array.isArray(flat) ? (flat as string[]) : [];
  for (let i = 0; i + 1 < list.length; i += 2) {
    try {
      votes.push(JSON.parse(list[i + 1]) as PollVote);
    } catch {
      // 깨진 표는 건너뛴다
    }
  }
  votes.sort((a, b) => a.at - b.at);
  return { id, course, title, createdAt, votes };
}

/**
 * 투표하기(같은 투표자 ID면 고쳐 쓰기). 인원이 꽉 찼으면 false.
 * 표도 투표를 만든 날부터 30일에 함께 지워지도록 만든 시각 기준으로 만료를 건다 (투표할 때마다 30일이 늘어나지 않게)
 */
export async function saveVote(id: string, createdAt: number, voterId: string, vote: PollVote): Promise<boolean> {
  const key = `poll:${id}:votes`;
  const [count, exists] = await redis([
    ["HLEN", key],
    ["HEXISTS", key, voterId],
  ]);
  if (!exists && Number(count) >= MAX_VOTERS) return false;
  await redis([
    ["HSET", key, voterId, JSON.stringify(vote)],
    ["EXPIREAT", key, Math.ceil(createdAt / 1000) + POLL_TTL_SECONDS],
  ]);
  return true;
}
