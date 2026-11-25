import "server-only";
import { after } from "next/server";
import { isKvEnabled, redis } from "@/lib/kv";

/**
 * 모두가 같이 보는 계산 결과(동네 페이지 목록, 글램핑 가이드, 홈 인기 장소)를 Upstash 저장소에 오래 보관한다.
 *
 * 예전엔 Next.js 결과 보관(unstable_cache, lib/durable-cache.ts)을 썼는데 문제가 두 가지 있었다.
 * 1) 그 안에서 부른 네이버 검색은 하나씩 보관되지 않는다. Next.js가 "unstable_cache 안의 fetch는 no-store"로 다룬다
 *    (node_modules/next/dist/server/lib/patch-fetch.js). 그래서 하루에 한 번 다시 계산할 때마다 검색 수십~백 번을 전부 새로 했고,
 *    검색 결과 보관 기간(동네 7일, 사진 7일)이 소용없었다.
 * 2) Vercel에선 보관 기간이 끝나면 결과가 지워지고, 공간이 차면 오래 안 쓴 것부터 지워진다 (Vercel Runtime Cache 문서).
 *    그래서 하루가 지나면 결과가 사라져, 그날 처음 누른 사람이 네이버 검색 수십 번(약 11초)을 기다렸다.
 *
 * 여기선 "남겨 두는 기간(keep, 30일)"과 "새로 만들 때(fresh, 하루)"를 나누고, 계산은 보관 함수 밖에서 해서 검색이 하나씩 보관되게 한다:
 * - fresh 안: 보관된 결과를 그대로
 * - fresh 지남: 보관된 결과를 바로 내주고, 응답(또는 페이지)을 다 만든 뒤 새로 계산해 바꿔 둔다
 *   (실패하면 예전 결과를 계속 쓰고 10분 뒤에 다시 시도 — 하루 한도를 다 쓴 날에도 화면이 비지 않는다)
 * - 없음(30일 동안 아무도 안 본 조합): 그 자리에서 계산한다
 * 저장소가 연결돼 있지 않으면 그냥 계산한다
 */
type Stored<R> = { at: number; value: R };

/** 새로 계산하다 실패하면 이 시간(초) 동안은 다시 시도하지 않는다. 여러 서버가 같은 조합을 동시에 새로 만들지 않게 하는 표시도 겸한다 */
const REFRESH_LOCK_SECONDS = 600;

/** 하루 한 번 다시 그리는 페이지 안에서도 부르므로, 페이지를 "매번 새로 그리는 페이지"로 바꾸지 않는 방식으로 부른다 (lib/kv.ts) */
const kv = (commands: (string | number)[][]) => redis(commands, { keepStatic: true });

export function sharedResult<A extends string[], R>(options: {
  /** 저장 이름. 계산 방식을 바꾸면 끝 번호(v1 → v2)를 올려 예전 결과를 버린다 */
  name: string;
  /** 이 시간(초)이 지나면 뒤에서 새로 만든다 */
  fresh: number;
  /** 저장소에 남겨 두는 시간(초) */
  keep: number;
  /** 새로 계산 (네이버 검색). 실패하면 오류를 던져야 예전 결과가 남는다 */
  compute: (...args: A) => Promise<R>;
}) {
  const { name, fresh, keep, compute } = options;
  // 같은 서버에서 같은 조합을 동시에 두 번 계산하지 않게
  const running = new Map<string, Promise<R>>();
  const once = (key: string, args: A) => {
    const existing = running.get(key);
    if (existing) return existing;
    const job = compute(...args).finally(() => running.delete(key));
    running.set(key, job);
    return job;
  };
  const save = (key: string, value: R) =>
    kv([["SET", key, JSON.stringify({ at: Date.now(), value } satisfies Stored<R>), "EX", keep]]).catch((err) => {
      // 너무 크거나 저장소 오류면 보관만 못 할 뿐 화면은 그대로 나간다
      console.warn("[shared-result] 저장 실패", key, err instanceof Error ? err.message : err);
    });

  /** 결과와 그 결과가 만들어진 지 몇 초 지났는지 (사이트 앞단 보관 시간을 남은 만큼만 걸 때 쓴다) */
  return async (...args: A): Promise<{ value: R; age: number }> => {
    if (!isKvEnabled()) return { value: await compute(...args), age: 0 };
    const key = `shared:${name}:${args.join("|")}`;

    let stored: Stored<R> | null = null;
    try {
      const [raw] = await kv([["GET", key]]);
      stored = typeof raw === "string" ? (JSON.parse(raw) as Stored<R>) : null;
    } catch {
      stored = null; // 저장소 오류면 그냥 계산한다
    }

    if (stored) {
      const age = Math.max(0, Math.round((Date.now() - stored.at) / 1000));
      if (age > fresh) {
        after(async () => {
          const [locked] = await kv([["SET", `${key}:refreshing`, "1", "NX", "EX", REFRESH_LOCK_SECONDS]]).catch(() => [null]);
          if (locked !== "OK") return;
          try {
            await save(key, await once(key, args));
          } catch {
            // 예전 결과를 계속 쓴다 (10분 뒤 다시 시도)
          }
        });
      }
      return { value: stored.value, age };
    }

    const value = await once(key, args);
    await save(key, value);
    return { value, age: 0 };
  };
}
