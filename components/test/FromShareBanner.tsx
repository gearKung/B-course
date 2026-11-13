"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { findDateType, type DateTypeId } from "@/lib/date-test";

const noop = () => () => {};
const fromShare = () => new URLSearchParams(window.location.search).get("from") === "share";

/** 친구가 보낸 결과 링크로 들어온 사람에게: "친구의 결과예요 · 나도 테스트하기" (받은 사람이 다음 참여자가 되게) */
export default function FromShareBanner({ typeId }: { typeId: DateTypeId }) {
  const shared = useSyncExternalStore(noop, fromShare, () => false);
  const type = findDateType(typeId)!;
  if (!shared) return null;
  return (
    <div className="flex flex-col items-center gap-2 rounded-card bg-brand px-5 py-4 text-center text-white shadow-card">
      <span className="text-[15px] font-bold">
        친구의 결과는 {type.emoji} {type.name}! 나는 어떤 유형일까?
      </span>
      <Link href="/test" className="flex h-11 items-center rounded-xl bg-white px-6 text-[15px] font-extrabold text-brand hover:opacity-90">
        나도 1분 테스트하기 →
      </Link>
    </div>
  );
}
