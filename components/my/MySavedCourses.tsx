"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import SavedCourses from "@/components/course/SavedCourses";
import { btn, card, sectionDesc, sectionTitle } from "@/components/ui/toss";
import { logEvent } from "@/lib/analytics";
import { hasUnsavedDraft, listSaved, OPEN_SAVED_PARAM, removeSaved, type SavedCourseEntry } from "@/lib/course/storage";

/**
 * "내 코스" 화면의 저장한 코스 (이 브라우저에만 있는 목록).
 * 누르면 홈의 코스 만들기 화면에서 그 코스를 열어 이어서 고친다 (/?saved=id, components/course/CourseBuilder.tsx)
 */
export default function MySavedCourses() {
  const router = useRouter();
  const [entries, setEntries] = useState<SavedCourseEntry[] | null>(null);

  // 브라우저 저장소는 화면이 뜬 뒤에만 읽을 수 있다
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEntries(listSaved());
  }, []);

  function open(id: string) {
    if (hasUnsavedDraft() && !window.confirm("지금 만들던 코스는 저장되지 않았어요. 불러온 코스로 바꿀까요?")) return;
    logEvent("my_open_saved");
    router.push(`/?${OPEN_SAVED_PARAM}=${encodeURIComponent(id)}#course`);
  }

  function remove(id: string) {
    removeSaved(id);
    setEntries(listSaved());
  }

  return (
    <section className={card} aria-labelledby="my-saved">
      <div className="flex flex-col gap-1">
        <h2 id="my-saved" className={sectionTitle}>
          저장한 코스 {entries && entries.length > 0 && <span className="text-brand">{entries.length}</span>}
        </h2>
        <p className={sectionDesc}>이 브라우저에만 저장돼요. 누르면 코스 만들기 화면에서 이어서 고칠 수 있어요.</p>
      </div>
      {entries === null ? (
        <p className="py-6 text-center text-sm text-ink-muted">불러오는 중…</p>
      ) : (
        <SavedCourses entries={entries} currentId={null} onLoad={open} onRemove={remove} />
      )}
      {entries?.length === 0 && (
        <Link href="/#course" className={btn("primary", "md", "w-fit self-center")}>
          코스 만들러 가기
        </Link>
      )}
    </section>
  );
}
