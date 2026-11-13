"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CloseIcon } from "@/components/ui/icons";
import { forgetPoll, listMyPolls, MY_POLLS_EVENT, type MyPoll } from "@/lib/my-polls";
import type { PollData } from "@/lib/poll";

/** 한 번에 결과를 불러올 최근 투표 수 */
const SHOW = 5;

/** voters: null = 불러오는 중 / error: 현황을 못 불러옴 (줄을 누르면 결과 화면은 열린다) */
type Row = MyPoll & { voters: string[] | null; gone?: boolean; error?: boolean };

/** 홈의 "내가 만든 투표": 몇 명이 투표했는지 보고 결과 화면으로 다시 들어간다 (만든 투표가 없으면 안 보임) */
export default function MyPolls() {
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const list = listMyPolls().slice(0, SHOW);
      setRows(list.map((p) => ({ ...p, voters: null })));
      const next = await Promise.all(
        list.map(async (p): Promise<Row> => {
          try {
            const res = await fetch(`/api/polls/${p.id}`);
            if (res.status === 404) return { ...p, voters: [], gone: true };
            if (!res.ok) return { ...p, voters: null, error: true };
            const data = (await res.json()) as PollData;
            return { ...p, voters: data.votes.map((v) => v.name) };
          } catch {
            return { ...p, voters: null, error: true };
          }
        }),
      );
      if (!cancelled) setRows(next.filter((r) => !r.gone));
    }
    // 브라우저 저장소는 화면이 뜬 뒤에만 읽을 수 있다. 같은 탭에서 투표를 새로 만들거나(이벤트) 다른 탭에서 바꾸면(storage) 다시 읽는다
    void load();
    window.addEventListener(MY_POLLS_EVENT, load);
    window.addEventListener("storage", load);
    return () => {
      cancelled = true;
      window.removeEventListener(MY_POLLS_EVENT, load);
      window.removeEventListener("storage", load);
    };
  }, []);

  if (rows.length === 0) return null;

  return (
    <section aria-labelledby="my-polls" className="flex flex-col gap-3 rounded-card bg-white p-5 shadow-card">
      <h2 id="my-polls" className="text-lg font-bold text-ink">
        🗳️ 내가 만든 투표
      </h2>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-2">
            <Link href={`/vote/${r.id}`} className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-2xl bg-surface-soft px-4 py-3 hover:bg-brand-soft/60">
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[15px] font-bold text-ink">{r.title}</span>
                <span className="truncate text-xs text-ink-muted">
                  {r.error
                    ? "현황을 못 불러왔어요 · 눌러서 결과 보기"
                    : r.voters === null
                      ? "투표 현황 불러오는 중…"
                      : r.voters.length === 0
                        ? "아직 아무도 투표하지 않았어요"
                        : `${r.voters.join(", ")} 투표함`}
                </span>
              </span>
              <span className="shrink-0 text-sm font-bold text-brand">{r.voters && r.voters.length > 0 ? `${r.voters.length}명 · 결과 보기` : "열기"}</span>
            </Link>
            <button
              type="button"
              aria-label={`${r.title} 목록에서 지우기`}
              onClick={() => {
                forgetPoll(r.id);
                setRows((cur) => cur.filter((x) => x.id !== r.id));
              }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:text-danger"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-ink-muted">이 브라우저에서 만든 투표만 보여요. 투표는 만든 날부터 30일 동안 열려 있어요.</p>
    </section>
  );
}
