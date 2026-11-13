"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { logEvent } from "@/lib/analytics";
import { QUESTIONS, scoreTest } from "@/lib/date-test";

export const TEST_RESULT_KEY = "bcourse:test-result:v1";

/** 데이트 유형 테스트: 시작 → 질문 8개(하나씩) → 결과 페이지(/test/유형)로 이동 */
export default function DateTest() {
  const router = useRouter();
  const [step, setStep] = useState(-1); // -1 = 시작 화면
  const [answers, setAnswers] = useState<number[]>([]);
  const [finishing, setFinishing] = useState(false);

  function start() {
    setStep(0);
    setAnswers([]);
    logEvent("test_start");
  }

  function answer(choice: number) {
    const next = [...answers.slice(0, step), choice];
    setAnswers(next);
    if (step + 1 < QUESTIONS.length) {
      setStep(step + 1);
      return;
    }
    const type = scoreTest(next);
    setFinishing(true);
    try {
      localStorage.setItem(TEST_RESULT_KEY, type);
    } catch {
      // 저장 못 해도 결과는 볼 수 있다
    }
    logEvent("test_complete", { type });
    router.push(`/test/${type}`);
  }

  if (step < 0) {
    return (
      <section className="flex flex-col items-center gap-5 rounded-card bg-white px-5 py-10 text-center shadow-card">
        <span className="text-6xl" aria-hidden="true">
          💘
        </span>
        <div className="flex flex-col gap-2">
          <p className="text-[15px] leading-7 text-ink-sub">
            질문 {QUESTIONS.length}개, 1분이면 끝나요.
            <br />
            결과에 맞는 <b className="text-ink">실제 데이트 코스</b>를 동네별로 바로 짜 드려요.
          </p>
        </div>
        <button
          type="button"
          onClick={start}
          className="h-14 w-full max-w-xs rounded-2xl bg-brand text-lg font-bold text-white transition-colors hover:bg-brand-strong"
        >
          테스트 시작하기
        </button>
      </section>
    );
  }

  const q = QUESTIONS[step];
  return (
    <section className="flex flex-col gap-5 rounded-card bg-white p-5 shadow-card sm:p-7" aria-live="polite">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setStep(Math.max(-1, step - 1))}
          className="h-9 shrink-0 rounded-lg px-2 text-sm font-semibold text-ink-muted hover:text-ink"
          aria-label="이전 질문"
        >
          ← 이전
        </button>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface" role="progressbar" aria-valuemin={0} aria-valuemax={QUESTIONS.length} aria-valuenow={step + 1}>
          <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${((step + 1) / QUESTIONS.length) * 100}%` }} />
        </div>
        <span className="shrink-0 text-sm font-bold text-ink-sub">
          {step + 1} / {QUESTIONS.length}
        </span>
      </div>
      <h2 className="text-[21px] font-extrabold leading-snug text-ink sm:text-2xl">Q{step + 1}. {q.q}</h2>
      <ul className="flex flex-col gap-2.5">
        {q.options.map((o, i) => (
          <li key={o.label}>
            <button
              type="button"
              disabled={finishing}
              onClick={() => answer(i)}
              className={`flex min-h-14 w-full items-center rounded-2xl border-2 px-5 py-3 text-left text-[16px] font-semibold transition-colors disabled:opacity-60 ${
                answers[step] === i ? "border-brand bg-brand-soft/50 text-ink" : "border-line-soft text-ink hover:border-brand hover:bg-brand-soft/30"
              }`}
            >
              {o.label}
            </button>
          </li>
        ))}
      </ul>
      {finishing && <p className="text-center text-sm text-ink-muted">결과를 불러오는 중…</p>}
    </section>
  );
}
