"use client";

import { useState, type ReactNode } from "react";
import { getCategory } from "@/lib/course/categories";
import { distanceMeters } from "@/lib/course/geo";
import type { CourseAction, CourseState, CourseStop } from "@/lib/course/types";

type Props = {
  state: CourseState;
  dispatch: (action: CourseAction) => void;
  /** 열린 슬롯 아래에 렌더링할 추천 패널 */
  renderRecommender: (stop: CourseStop) => ReactNode;
};

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-zinc-800 dark:hover:text-zinc-200";

function AddSlotButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-zinc-300 py-2.5 text-sm font-medium text-zinc-500 transition-colors hover:border-rose-400 hover:text-rose-500 dark:border-zinc-700"
    >
      <span className="text-base leading-none">+</span> {label}
    </button>
  );
}

function Leg({ from, to }: { from: CourseStop; to: CourseStop }) {
  if (!from.place || !to.place) return <div className="h-3" />;
  const m = distanceMeters(from.place, to.place);
  return (
    <div className="flex items-center gap-2 py-1 pl-[1.15rem] text-[11px] text-zinc-400">
      <span className="h-4 border-l-2 border-dotted border-zinc-300 dark:border-zinc-700" />
      {m < 1000 ? `${m}m` : `${(m / 1000).toFixed(1)}km`} · 도보 약 {Math.max(1, Math.round((m * 1.3) / 67))}분
    </div>
  );
}

/** 앵커 기준 앞/뒤 슬롯 조립 + 순서 재정렬(드래그 / 화살표) */
export default function CourseTimeline({ state, dispatch, renderRecommender }: Props) {
  const { stops, anchorKey, activeSlotKey, focusedKey } = state;
  const anchorName = stops.find((s) => s.key === anchorKey)?.place?.name ?? "메인 장소";
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  function handleDrop(to: number) {
    if (dragIndex !== null) dispatch({ type: "moveStop", from: dragIndex, to });
    setDragIndex(null);
    setOverIndex(null);
  }

  return (
    <div className="flex flex-col">
      <AddSlotButton label={`${anchorName} 방문 전 코스 추가`} onClick={() => dispatch({ type: "addSlot", position: "before" })} />
      <div className="h-3" />

      <ol className="flex flex-col">
        {stops.map((stop, i) => {
          const isAnchor = stop.key === anchorKey;
          const isActive = stop.key === activeSlotKey;
          const category = getCategory(stop.categoryId);

          return (
            <li key={stop.key}>
              {i > 0 && <Leg from={stops[i - 1]} to={stop} />}
              <div
                data-stop-card
                onDragOver={(e) => {
                  e.preventDefault();
                  setOverIndex(i);
                }}
                onDragLeave={() => setOverIndex((cur) => (cur === i ? null : cur))}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDrop(i);
                }}
                className={`flex flex-col gap-2 rounded-xl border bg-white p-3 transition-all dark:bg-zinc-900 ${
                  isAnchor ? "border-zinc-900 dark:border-zinc-200" : "border-zinc-200 dark:border-zinc-800"
                } ${focusedKey === stop.key ? "ring-2 ring-rose-300 dark:ring-rose-800" : ""} ${
                  overIndex === i && dragIndex !== null && dragIndex !== i ? "border-rose-400 bg-rose-50 dark:bg-rose-950/30" : ""
                } ${dragIndex === i ? "opacity-40" : ""}`}
              >
                <div className="flex items-start gap-2">
                  <span
                    draggable
                    onDragStart={(e) => {
                      setDragIndex(i);
                      e.dataTransfer.effectAllowed = "move";
                      const card = e.currentTarget.closest("[data-stop-card]");
                      if (card) e.dataTransfer.setDragImage(card, 16, 16);
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setOverIndex(null);
                    }}
                    className="cursor-grab select-none pt-0.5 text-zinc-300 active:cursor-grabbing"
                    title="드래그해서 순서 변경"
                  >
                    ⠿
                  </span>
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
                      isAnchor ? "bg-zinc-900 dark:bg-zinc-100 dark:text-zinc-900" : stop.place ? "bg-rose-500" : "bg-zinc-300 dark:bg-zinc-700"
                    }`}
                  >
                    {isAnchor ? "★" : i + 1}
                  </span>

                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-xs font-medium text-rose-500">
                      {isAnchor ? "메인 장소" : category ? `${category.emoji} ${category.label}` : "코스"}
                    </span>
                    {stop.place ? (
                      <button
                        type="button"
                        onClick={() => dispatch({ type: "focusStop", key: stop.key })}
                        className="truncate text-left text-sm font-semibold text-zinc-900 hover:underline dark:text-zinc-100"
                      >
                        {stop.place.name}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => dispatch({ type: "openSlot", key: isActive ? null : stop.key })}
                        className="text-left text-sm font-medium text-zinc-400 hover:text-rose-500"
                      >
                        {isActive ? "장소를 골라주세요 ↓" : "탭해서 장소 고르기"}
                      </button>
                    )}
                    {stop.place && <span className="truncate text-xs text-zinc-500 dark:text-zinc-400">{stop.place.address}</span>}
                  </div>

                  <div className="flex shrink-0 items-center">
                    <button type="button" className={iconButton} disabled={i === 0} onClick={() => dispatch({ type: "moveStop", from: i, to: i - 1 })} aria-label="위로">
                      ↑
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      disabled={i === stops.length - 1}
                      onClick={() => dispatch({ type: "moveStop", from: i, to: i + 1 })}
                      aria-label="아래로"
                    >
                      ↓
                    </button>
                    {!isAnchor && stop.place && (
                      <button type="button" className={iconButton} onClick={() => dispatch({ type: "clearSlot", key: stop.key })} aria-label="다시 고르기" title="다시 고르기">
                        ↺
                      </button>
                    )}
                    {!isAnchor && (
                      <button type="button" className={iconButton} onClick={() => dispatch({ type: "removeStop", key: stop.key })} aria-label="삭제">
                        ✕
                      </button>
                    )}
                  </div>
                </div>

                {stop.place && (
                  <input
                    value={stop.memo}
                    onChange={(e) => dispatch({ type: "setMemo", key: stop.key, memo: e.target.value })}
                    placeholder="메모 (예: 7시 예약, 창가 자리)"
                    maxLength={60}
                    className="ml-8 rounded-md border border-transparent bg-zinc-50 px-2 py-1 text-xs text-zinc-700 outline-none placeholder:text-zinc-400 focus:border-rose-300 dark:bg-zinc-800 dark:text-zinc-200"
                  />
                )}

                {isActive && renderRecommender(stop)}
              </div>
            </li>
          );
        })}
      </ol>

      <div className="h-3" />
      <AddSlotButton label={`${anchorName} 방문 후 코스 추가`} onClick={() => dispatch({ type: "addSlot", position: "after" })} />
    </div>
  );
}
