"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import ShareForm, { defaultShareSettings, type ShareUser } from "@/components/community/ShareForm";
import Sheet from "@/components/ui/Sheet";
import Switch from "@/components/ui/Switch";
import { btn, card, sectionDesc, sectionTitle } from "@/components/ui/toss";
import { logEvent } from "@/lib/analytics";
import { formatViews } from "@/lib/community";
import { myCourses, NeedLogin, setLoginHint } from "@/lib/course/my-courses-client";
import { decodeCourse } from "@/lib/course/share";
import { hasUnsavedDraft, listSaved, OPEN_SAVED_PARAM, removeSaved, type SavedCourseEntry } from "@/lib/course/storage";
import type { CourseSnapshot } from "@/lib/course/types";
import { MY_COURSES_MAX, type MyCourseSummary, type ShareSettings } from "@/lib/my-courses";

/** 공개 설정 창에 띄운 코스 */
type Editing = { course: MyCourseSummary; snapshot: CourseSnapshot; initial: ShareSettings };

function savedLabel(ms: number) {
  const d = new Date(ms);
  return `${d.getMonth() + 1}.${d.getDate()} 저장`;
}

/** "시간표 공개 · 메모 나만 보기" */
function scopeLabel(settings: ShareSettings) {
  return `시간표 ${settings.includeTimes ? "공개" : "나만 보기"} · 메모 ${settings.includeMemos ? "공개" : "나만 보기"}`;
}

/**
 * "내 코스" 화면 (로그인했을 때): 계정에 저장한 코스 목록.
 * 코스마다 모두의 코스 공개 스위치(켜기·끄기)와 공개 설정(이름·테마·대표 사진·시간표·메모)을 언제든 바꾼다.
 * 끄면 목록에서만 빠지고 조회수는 보관했다가 다시 켜면 돌아온다. 이 브라우저에만 저장된 코스는 계정으로 옮길 수 있다
 */
export default function MyCourses({ initial, user }: { initial: MyCourseSummary[]; user: ShareUser }) {
  const router = useRouter();
  const [courses, setCourses] = useState(initial);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  /** 표시 이름은 공개할 때 바꿀 수 있어서 화면에서도 갖고 있는다 */
  const [me, setMe] = useState(user);
  /** 이 브라우저에만 저장된 코스 (계정으로 옮기기) */
  const [local, setLocal] = useState<SavedCourseEntry[]>([]);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    // 서버가 로그인을 확인한 화면이라 표시를 맞춰 둔다 (코스 만들기 화면이 계정의 내 코스를 쓰게)
    setLoginHint(true);
    // 브라우저 저장소는 화면이 뜬 뒤에만 읽을 수 있다
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLocal(listSaved());
  }, []);

  const replace = (next: MyCourseSummary) => setCourses((list) => list.map((c) => (c.id === next.id ? next : c)));

  /** 실패 안내. 로그인이 풀렸으면 화면을 다시 그려 로그인 버튼을 보여 준다 */
  function fail(err: unknown, fallback: string) {
    if (err instanceof NeedLogin) return router.refresh();
    setNotice({ tone: "error", text: err instanceof Error ? err.message : fallback });
  }

  async function openSettings(course: MyCourseSummary) {
    setBusyId(course.id);
    setNotice(null);
    setFormError(null);
    try {
      const detail = await myCourses.get(course.id);
      const snapshot = decodeCourse(detail.data);
      if (!snapshot) throw new Error("코스를 읽지 못했어요. 코스를 열어 다시 저장해 주세요.");
      setEditing({ course: detail, snapshot, initial: detail.share?.settings ?? defaultShareSettings(snapshot, detail.region) });
    } catch (err) {
      fail(err, "코스를 불러오지 못했어요");
    } finally {
      setBusyId(null);
    }
  }

  /** 스위치: 처음 켜면 공개 설정 창을 열고, 꺼 뒀던 코스는 바로 다시 켠다 */
  async function toggle(course: MyCourseSummary, on: boolean) {
    if (on && !course.share) return openSettings(course);
    setBusyId(course.id);
    setNotice(null);
    try {
      replace(await myCourses.share(course.id, { enabled: on }));
      logEvent(on ? "community_share_on" : "community_share_off");
      setNotice({ tone: "ok", text: on ? "다시 공개했어요. 조회수도 그대로예요." : "모두의 코스에서 내렸어요. 내 코스엔 그대로 있고, 다시 켜면 조회수도 돌아와요." });
    } catch (err) {
      fail(err, "공개 설정을 바꾸지 못했어요");
    } finally {
      setBusyId(null);
    }
  }

  /** 공개 설정 저장 (처음이면 공개, 꺼 둔 코스면 다시 공개) */
  async function submit(settings: ShareSettings, displayName: string) {
    if (!editing) return;
    const { course } = editing;
    setFormBusy(true);
    setFormError(null);
    try {
      replace(await myCourses.share(course.id, { enabled: true, settings, displayName }));
      // 표시 이름을 처음 정했거나 바꿨으면 위쪽 계정 칸도 새 이름으로 (목록은 이 화면이 들고 있어서 그대로)
      if (displayName.trim() !== me.displayName) router.refresh();
      setMe((u) => ({ ...u, displayName: displayName.trim(), suggestedName: displayName.trim() }));
      logEvent(course.share ? "community_share_update" : "community_publish", { theme: settings.theme, memos: settings.includeMemos, times: settings.includeTimes });
      setEditing(null);
      setNotice({ tone: "ok", text: course.share ? "공개 설정을 바꿨어요." : "모두의 코스에 공개했어요. 많이 볼수록 순위가 올라가요." });
    } catch (err) {
      if (err instanceof NeedLogin) return router.refresh();
      setFormError(err instanceof Error ? err.message : "공개하지 못했어요");
    } finally {
      setFormBusy(false);
    }
  }

  async function remove(course: MyCourseSummary) {
    const message = course.share
      ? `'${course.title}' 코스를 지울까요? 모두의 코스에 공개한 코스도 같이 지워지고 되돌릴 수 없어요.`
      : `'${course.title}' 코스를 지울까요? 되돌릴 수 없어요.`;
    if (!window.confirm(message)) return;
    setBusyId(course.id);
    setNotice(null);
    try {
      await myCourses.remove(course.id);
      setCourses((list) => list.filter((c) => c.id !== course.id));
    } catch (err) {
      fail(err, "지우지 못했어요");
    } finally {
      setBusyId(null);
    }
  }

  /** 코스 만들기 화면에서 열어 이어서 고친다 (/?saved=id) */
  function open(id: string) {
    if (hasUnsavedDraft() && !window.confirm("지금 만들던 코스는 저장되지 않았어요. 불러온 코스로 바꿀까요?")) return;
    logEvent("my_open_saved");
    router.push(`/?${OPEN_SAVED_PARAM}=${encodeURIComponent(id)}#course`);
  }

  /** 이 브라우저에만 저장된 코스를 계정으로 옮긴다 (옮긴 코스는 브라우저에서 지운다) */
  async function moveLocal() {
    setMoving(true);
    setNotice(null);
    try {
      const moved = await myCourses.importLocal(local.map(({ id, data, region, savedAt }) => ({ id, data, region, savedAt })));
      moved.forEach((id) => removeSaved(id));
      const left = listSaved();
      setLocal(left);
      setCourses(await myCourses.list());
      logEvent("my_import_local", { count: moved.length });
      setNotice(
        left.length > 0
          ? { tone: "error", text: `${moved.length}개를 옮겼어요. ${left.length}개는 내 코스가 가득 차서(최대 ${MY_COURSES_MAX}개) 옮기지 못했어요.` }
          : { tone: "ok", text: `${moved.length}개를 계정으로 옮겼어요. 이제 다른 기기에서도 보여요.` },
      );
    } catch (err) {
      fail(err, "코스를 옮기지 못했어요");
    } finally {
      setMoving(false);
    }
  }

  const editingShare = editing?.course.share ?? null;

  return (
    <section className={card} aria-labelledby="my-courses">
      <div className="flex flex-col gap-1">
        <h2 id="my-courses" className={sectionTitle}>
          내 코스 {courses.length > 0 && <span className="text-brand">{courses.length}</span>}
        </h2>
        <p className={sectionDesc}>
          계정에 저장돼 어느 기기에서든 볼 수 있어요. &lsquo;코스 수정&rsquo;을 누르면 코스 만들기 화면에서 고칠 수 있고, 스위치를 켜면 모두의 코스에 공개돼요.
        </p>
      </div>

      {local.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl bg-brand-soft/70 p-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-[13px] leading-5 text-ink-sub">
            <b className="font-bold text-ink">이 브라우저에만 저장된 코스가 {local.length}개 있어요.</b> 계정으로 옮기면 다른 기기에서도 보이고 모두의 코스에 공개할 수 있어요.
          </p>
          <button type="button" onClick={() => void moveLocal()} disabled={moving} className={btn("primary", "sm", "w-fit")}>
            {moving ? "옮기는 중…" : "계정으로 옮기기"}
          </button>
        </div>
      )}

      {notice && (
        <p role={notice.tone === "error" ? "alert" : "status"} className={`text-sm font-semibold ${notice.tone === "error" ? "text-danger" : "text-[#008a3e]"}`}>
          {notice.text}
        </p>
      )}

      {courses.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <p className="text-sm text-ink-muted">아직 저장한 코스가 없어요. 코스를 만들고 &lsquo;저장&rsquo;을 눌러 보세요.</p>
          <Link href="/#course" className={btn("primary", "md")}>
            코스 만들러 가기
          </Link>
        </div>
      ) : (
        <ul className="-mx-1 flex flex-col overflow-hidden rounded-2xl ring-1 ring-inset ring-line-soft">
          {courses.map((course) => {
            const share = course.share;
            const busy = busyId === course.id;
            const isPublic = share?.status === "public";
            const reported = share?.status === "reported";
            // 공개하려면 완성된 코스여야 한다 (끄는 건 언제든)
            const cannotShow = Boolean(course.blocked) && !isPublic;
            return (
              <li key={course.id} className="flex flex-col gap-3 border-b border-line-soft px-4 py-4 last:border-b-0">
                <div className="flex items-start gap-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[15px] font-bold text-ink">{course.title}</span>
                    <span className="truncate text-[13px] text-ink-sub">{course.placeNames.join(" → ") || "빈 코스"}</span>
                    <span className="text-xs text-ink-muted">
                      {course.placeNames.length}곳 · {savedLabel(course.savedAt)}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-col items-center gap-1">
                    <Switch
                      checked={isPublic}
                      onChange={(on) => void toggle(course, on)}
                      label={`${course.title} 모두의 코스에 공개`}
                      disabled={busy || reported || (cannotShow && !isPublic)}
                    />
                    <span className={`text-[11px] font-bold ${isPublic ? "text-brand" : "text-ink-muted"}`}>{isPublic ? "공개" : "나만 보기"}</span>
                  </div>
                </div>

                {/* 공개 상태 한 줄 */}
                {reported ? (
                  <p className="text-xs font-semibold text-danger">신고가 쌓여 숨겨졌어요. 다른 사람에게는 보이지 않아요.</p>
                ) : share ? (
                  <p className="text-xs text-ink-sub">
                    {isPublic ? (
                      <b className="font-semibold text-[#008a3e]">모두의 코스에 공개 중 · 조회 {formatViews(share.views)}</b>
                    ) : (
                      <b className="font-semibold text-ink-sub">공개 꺼 둠 · 조회 {formatViews(share.views)} 보관 중</b>
                    )}
                    <span className="text-ink-muted"> · {scopeLabel(share.settings)}</span>
                  </p>
                ) : course.blocked ? (
                  <p className="text-xs text-ink-muted">{course.blocked}</p>
                ) : null}
                {share?.syncError && isPublic && (
                  <p className="text-xs font-semibold text-danger">마지막으로 고친 내용은 반영하지 못했어요. {share.syncError} 모두의 코스에는 예전 코스가 보여요.</p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => open(course.id)} className={btn("weak", "sm")}>
                    ✏️ 코스 수정
                  </button>
                  <button type="button" onClick={() => void openSettings(course)} disabled={busy || reported || cannotShow} className={btn("gray", "sm")}>
                    공개 설정
                  </button>
                  {isPublic && share && (
                    <Link href={`/courses/${share.postId}`} className={btn("ghost", "sm")}>
                      공개된 코스 보기
                    </Link>
                  )}
                  <button type="button" onClick={() => void remove(course)} disabled={busy} className={btn("ghost", "sm", "ml-auto text-ink-muted hover:text-danger")}>
                    지우기
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <Sheet title={editingShare ? "공개 설정" : "모두의 코스에 공개하기"} onClose={() => setEditing(null)}>
          <ShareForm
            key={editing.course.id}
            course={editing.snapshot}
            region={editing.course.region}
            initial={editing.initial}
            user={me}
            submitLabel={!editingShare ? "공개하기" : editingShare.status === "private" ? "저장하고 다시 공개하기" : "공개 설정 저장"}
            busyLabel={editingShare ? "저장하는 중…" : "공개하는 중… (장소 사진도 같이 담고 있어요)"}
            busy={formBusy}
            error={formError}
            onSubmit={(settings, name) => void submit(settings, name)}
            footer={
              editingShare?.status === "public" ? (
                <button
                  type="button"
                  disabled={formBusy}
                  onClick={() => {
                    const course = editing.course;
                    setEditing(null);
                    void toggle(course, false);
                  }}
                  className={btn("ghost", "md", "w-full text-ink-muted")}
                >
                  공개 끄기 (내 코스엔 남고, 다시 켜면 조회수 그대로)
                </button>
              ) : null
            }
          />
        </Sheet>
      )}
    </section>
  );
}
