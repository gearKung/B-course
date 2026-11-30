"use client";

import { useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import { addDays, daysBetween, todayKst } from "@/lib/course/date";
import { MAX_NIGHTS } from "@/lib/course/schedule";

type Props = {
  /** 시작 날짜 "YYYY-MM-DD" */
  start: string;
  nights: number;
  onChange: (start: string, nights: number) => void;
};

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
/** 1년 뒤까지 고를 수 있다 */
const MAX_AHEAD_DAYS = 365;

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/**
 * 달력에서 하루 또는 기간 고르기 (토스 달력처럼).
 * 한 번 누르면 그날 하루, 이어서 뒷날을 누르면 그날까지 여행 (예: 24일 → 26일 = 2박 3일).
 * 기간이 정해진 뒤 다시 누르면 새로 고르기 시작한다
 */
export default function RangeCalendar({ start, nights, onChange }: Props) {
  const today = todayKst();
  const last = addDays(today, MAX_AHEAD_DAYS);
  const [view, setView] = useState(() => {
    const [y, m] = start.split("-").map(Number);
    return { y, m: m - 1 };
  });
  /** 시작일만 누른 상태 (다음에 누르는 날이 마지막 날) */
  const [picking, setPicking] = useState(false);
  const end = addDays(start, nights);

  const firstWeekday = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const cells: (string | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => ymd(view.y, view.m, i + 1)),
  ];
  const thisMonth = today.slice(0, 7);
  const viewMonth = `${view.y}-${pad(view.m + 1)}`;
  const move = (delta: number) =>
    setView(({ y, m }) => {
      const next = new Date(Date.UTC(y, m + delta, 1));
      return { y: next.getUTCFullYear(), m: next.getUTCMonth() };
    });

  function tap(day: string) {
    const diff = daysBetween(start, day);
    if (picking && diff > 0 && diff <= MAX_NIGHTS) {
      onChange(start, diff);
      setPicking(false);
      return;
    }
    if (picking && diff === 0) {
      setPicking(false);
      return;
    }
    onChange(day, 0);
    setPicking(true);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <button
          type="button"
          onClick={() => move(-1)}
          disabled={viewMonth <= thisMonth}
          aria-label="이전 달"
          className="flex h-9 w-9 items-center justify-center rounded-full text-ink-sub hover:bg-surface disabled:opacity-25"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <span className="text-base font-bold text-ink">
          {view.y}년 {view.m + 1}월
        </span>
        <button
          type="button"
          onClick={() => move(1)}
          disabled={viewMonth >= last.slice(0, 7)}
          aria-label="다음 달"
          className="flex h-9 w-9 items-center justify-center rounded-full text-ink-sub hover:bg-surface disabled:opacity-25"
        >
          <ChevronRightIcon className="h-5 w-5" />
        </button>
      </div>

      <div className="grid grid-cols-7 text-center text-xs font-semibold text-ink-muted">
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={`py-1 ${i === 0 ? "text-danger" : i === 6 ? "text-brand" : ""}`}>
            {w}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-1" role="grid" aria-label={`${view.y}년 ${view.m + 1}월`}>
        {cells.map((day, i) => {
          if (!day) return <span key={`blank-${i}`} />;
          const disabled = day < today || day > last;
          const isStart = day === start;
          const isEnd = nights > 0 && day === end;
          const inside = nights > 0 && day > start && day < end;
          const weekday = i % 7;
          // 기간은 시작~끝을 연한 띠로 잇는다 (시작 칸은 오른쪽 절반, 끝 칸은 왼쪽 절반만)
          const band = inside
            ? "bg-brand-soft"
            : isStart && nights > 0
              ? "bg-gradient-to-r from-transparent from-50% to-brand-soft to-50%"
              : isEnd
                ? "bg-gradient-to-r from-brand-soft from-50% to-transparent to-50%"
                : "";
          return (
            <span key={day} className={`flex justify-center ${band}`}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => tap(day)}
                aria-pressed={isStart || isEnd}
                aria-label={`${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일${day === today ? " 오늘" : ""}`}
                className={`relative flex h-10 w-10 flex-col items-center justify-center rounded-full text-[15px] font-semibold transition-colors disabled:text-line ${
                  isStart || isEnd
                    ? "bg-brand text-white"
                    : inside
                      ? "text-brand-strong"
                      : `hover:bg-surface ${weekday === 0 ? "text-danger" : weekday === 6 ? "text-brand" : "text-ink"}`
                }`}
              >
                {Number(day.slice(8))}
                {day === today && !isStart && !isEnd && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-brand" aria-hidden="true" />}
              </button>
            </span>
          );
        })}
      </div>
      <p className="px-1 text-xs text-ink-muted" aria-live="polite">
        {picking ? `마지막 날을 누르면 여행 기간이 돼요 (최대 ${MAX_NIGHTS}박)` : "하루만 가면 그날만, 여행이면 첫날과 마지막 날을 눌러 주세요"}
      </p>
    </div>
  );
}
