/**
 * 내가 만든 투표 목록 (이 브라우저에만 저장). 투표 링크를 잃어버려도 홈에서 다시 열 수 있게 한다.
 * 투표 자체는 서버에 30일 보관되므로, 30일이 지난 항목은 목록에서도 뺀다.
 */
export type MyPoll = { id: string; title: string; createdAt: number };

const KEY = "bcourse:my-polls:v1";
const MAX = 20;
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function listMyPolls(now = Date.now()): MyPoll[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]") as MyPoll[];
    return Array.isArray(list) ? list.filter((p) => p && typeof p.id === "string" && now - p.createdAt < TTL_MS) : [];
  } catch {
    return [];
  }
}

/** 같은 탭에서 목록이 바뀌었음을 알리는 이벤트 (localStorage의 storage 이벤트는 다른 탭에만 온다) */
export const MY_POLLS_EVENT = "bcourse:my-polls";

function write(list: MyPoll[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // 저장 공간을 못 쓰면 목록만 못 남길 뿐 투표는 된다
  }
  window.dispatchEvent(new Event(MY_POLLS_EVENT));
}

export function rememberPoll(poll: MyPoll) {
  write([poll, ...listMyPolls().filter((p) => p.id !== poll.id)]);
}

export function forgetPoll(id: string) {
  write(listMyPolls().filter((p) => p.id !== id));
}
