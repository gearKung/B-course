import "server-only";

/**
 * Upstash Redis (REST API, 패키지 없이 fetch로 호출). 친구 투표·짧은 공유 링크가 같이 쓴다.
 * Vercel 대시보드 → Storage(Marketplace) → Upstash Redis를 연결하면 아래 환경변수가 자동으로 들어간다.
 *   KV_REST_API_URL / KV_REST_API_TOKEN  (또는 UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN)
 * 키가 없으면 운영 환경에선 기능을 숨기고, 로컬 개발(next dev/start)에선 서버 메모리에 임시 저장해 시험할 수 있게 한다.
 */

const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
const useMemory = !url || !token;
const isProduction = process.env.VERCEL_ENV === "production";

/** 저장소를 쓸 수 있는지 (운영에선 Upstash가 연결돼 있어야, 로컬에선 메모리로 시험) */
export function isKvEnabled() {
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

/**
 * keepStatic: 하루 한 번 다시 그리는 페이지(동네·글램핑) 안에서 부를 때 true.
 * "no-store"를 걸면 Next.js가 그 페이지를 매 방문마다 새로 그리는 페이지로 바꿔 버려서, 이때는 보관 설정을 아예 넘기지 않는다
 * (설정이 없으면 보관하지 않고 매번 부르되 페이지 갱신 방식은 건드리지 않는다)
 */
export async function redis(commands: Command[], options: { keepStatic?: boolean } = {}): Promise<unknown[]> {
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
    ...(options.keepStatic ? {} : { cache: "no-store" as const }),
  });
  if (!res.ok) throw new Error(`저장소 오류 (${res.status})`);
  const results = (await res.json()) as { result?: unknown; error?: string }[];
  const failed = results.find((r) => r.error);
  if (failed) throw new Error(`저장소 오류: ${failed.error}`);
  return results.map((r) => r.result);
}
