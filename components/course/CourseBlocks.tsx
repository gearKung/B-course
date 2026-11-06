"use client";

import { Fragment, useState } from "react";
import { AddPlaceBlock, InsertBetween } from "@/components/course/AddPlaceBlock";
import PlaceCard from "@/components/course/PlaceCard";
import { distanceMeters } from "@/lib/course/geo";
import type { CourseAction, CourseState } from "@/lib/course/types";

type Props = {
  state: CourseState;
  dispatch: (action: CourseAction) => void;
};

/**
 * [+] [카드] (+) [카드] [+] 형태의 코스 블록.
 * md 이상: 가로 스냅 스크롤 / 모바일: 세로 타임라인
 */
export default function CourseBlocks({ state, dispatch }: Props) {
  const { stops, anchorKey, focusedKey } = state;
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  const insertAt = (index: number) => dispatch({ type: "openPicker", target: { type: "insert", index } });

  function endDrag() {
    setDragIndex(null);
    setOverIndex(null);
  }

  if (stops.length === 0) {
    return <AddPlaceBlock label="첫 장소 담기" hint="가고 싶은 메인 장소부터 골라요" onClick={() => insertAt(0)} />;
  }

  return (
    <ol className="scrollbar-thin -mx-5 flex flex-col px-5 md:flex-row md:items-stretch md:overflow-x-auto md:scroll-px-5 md:snap-x md:snap-mandatory md:pb-4 md:pt-2">
      <li className="flex md:shrink-0">
        <AddPlaceBlock label="맨 앞에 추가" onClick={() => insertAt(0)} />
      </li>
      <li aria-hidden="true" className="h-3 w-3 shrink-0" />

      {stops.map((stop, i) => {
        const prev = stops[i - 1]?.place;
        return (
          <Fragment key={stop.key}>
            {i > 0 && (
              <li className="flex md:shrink-0">
                <InsertBetween
                  label={`${i}번과 ${i + 1}번 사이에 추가`}
                  distance={prev && stop.place ? distanceMeters(prev, stop.place) : null}
                  onClick={() => insertAt(i)}
                />
              </li>
            )}
            <li className="flex md:shrink-0">
              <PlaceCard
                stop={stop}
                order={i + 1}
                isAnchor={stop.key === anchorKey}
                isFirst={i === 0}
                isLast={i === stops.length - 1}
                focused={stop.key === focusedKey}
                dragging={dragIndex === i}
                dropTarget={overIndex === i && dragIndex !== null && dragIndex !== i}
                onFocus={() => dispatch({ type: "focusStop", key: stop.key })}
                onPick={() => dispatch({ type: "openPicker", target: { type: "replace", key: stop.key } })}
                onMove={(delta) => dispatch({ type: "moveStop", from: i, to: i + delta })}
                onRemove={() => dispatch({ type: "removeStop", key: stop.key })}
                onMemoChange={(memo) => dispatch({ type: "setMemo", key: stop.key, memo })}
                onAddAlternate={() => dispatch({ type: "openPicker", target: { type: "alternate", key: stop.key } })}
                onUseAlternate={(placeId) => dispatch({ type: "useAlternate", key: stop.key, placeId })}
                onRemoveAlternate={(placeId) => dispatch({ type: "removeAlternate", key: stop.key, placeId })}
                dragHandleProps={{
                  draggable: true,
                  onDragStart: (e) => {
                    setDragIndex(i);
                    e.dataTransfer.effectAllowed = "move";
                    const card = e.currentTarget.closest("[data-stop-card]");
                    if (card) e.dataTransfer.setDragImage(card, 24, 24);
                  },
                  onDragEnd: endDrag,
                }}
                dropZoneProps={{
                  onDragOver: (e) => {
                    if (dragIndex === null) return;
                    e.preventDefault();
                    setOverIndex(i);
                  },
                  onDragLeave: () => setOverIndex((cur) => (cur === i ? null : cur)),
                  onDrop: (e) => {
                    e.preventDefault();
                    if (dragIndex !== null) dispatch({ type: "moveStop", from: dragIndex, to: i });
                    endDrag();
                  },
                }}
              />
            </li>
          </Fragment>
        );
      })}

      <li aria-hidden="true" className="h-3 w-3 shrink-0" />
      <li className="flex md:shrink-0">
        <AddPlaceBlock label="마지막에 추가" onClick={() => insertAt(stops.length)} />
      </li>
    </ol>
  );
}
