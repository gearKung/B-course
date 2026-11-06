"use client";

import { CloseIcon } from "@/components/ui/icons";
import type { SavedCourseEntry } from "@/lib/course/storage";

type Props = {
  entries: SavedCourseEntry[];
  /** 지금 편집 중인 코스가 이 목록의 어느 항목인지 */
  currentId: string | null;
  onLoad: (id: string) => void;
  onRemove: (id: string) => void;
};

function formatSavedAt(ms: number) {
  const d = new Date(ms);
  return `${d.getMonth() + 1}.${d.getDate()} 저장`;
}

/** 이 브라우저에 저장해 둔 코스 목록 */
export default function SavedCourses({ entries, currentId, onLoad, onRemove }: Props) {
  if (entries.length === 0) {
    return <p className="py-6 text-center text-sm text-ink-muted">아직 저장한 코스가 없어요. 코스를 만들고 &lsquo;저장&rsquo;을 눌러보세요.</p>;
  }

  return (
    <ul className="grid gap-2 md:grid-cols-2">
      {entries.map((entry) => {
        const current = entry.id === currentId;
        return (
          <li key={entry.id} className={`flex items-center gap-3 rounded-2xl p-3 ${current ? "bg-brand-soft" : "bg-surface-soft"}`}>
            <button type="button" onClick={() => onLoad(entry.id)} disabled={current} className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
              <span className="flex items-center gap-1.5">
                <span className="truncate text-[15px] font-bold text-ink">{entry.title}</span>
                {current && <span className="shrink-0 rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold text-white">편집 중</span>}
              </span>
              <span className="truncate text-xs text-ink-sub">{entry.placeNames.join(" → ") || "빈 코스"}</span>
              <span className="text-[11px] text-ink-muted">
                {entry.placeNames.length}곳 · {formatSavedAt(entry.savedAt)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => window.confirm(`'${entry.title}' 코스를 삭제할까요?`) && onRemove(entry.id)}
              aria-label={`${entry.title} 삭제`}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-white hover:text-danger"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
