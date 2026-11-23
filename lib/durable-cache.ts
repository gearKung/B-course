import "server-only";
import { unstable_cache } from "next/cache";

/**
 * 배포해도 남는 결과 보관 (Next.js unstable_cache). 보관 기간이 지나면 예전 결과를 내주고 다시 계산하며, 다시 계산이 실패하면 예전 결과를 계속 쓴다.
 *
 * unstable_cache는 저장 열쇠에 "함수 코드 글자(cb.toString())"를 넣는다. 빌드할 때 코드가 압축되며 이름이 바뀌어서,
 * 다른 파일만 고쳐 배포해도 열쇠가 달라져 보관이 통째로 날아가고 동네 페이지 121개가 네이버를 다시 부를 수 있다.
 * 그래서 함수의 글자를 이름(name)으로 고정해 열쇠가 이름과 인자로만 정해지게 한다.
 * → 계산 방식을 바꿨을 때만 이름 끝 번호(v1 → v2)를 올려 예전 결과를 버린다
 */
export function durableCache<A extends unknown[], R>(fn: (...args: A) => Promise<R>, name: string, revalidate: number) {
  const wrapped = (...args: A) => fn(...args);
  Object.defineProperty(wrapped, "toString", { value: () => name });
  return unstable_cache(wrapped, [name], { revalidate });
}
