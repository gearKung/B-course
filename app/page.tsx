import CourseBuilder from "@/components/course/CourseBuilder";
import { decodeCourse, SHARE_PARAM } from "@/lib/course/share";
import { isNaverSearchEnabled } from "@/lib/naver-local";
import { SITE_URL } from "@/lib/site";

export default async function Home({ searchParams }: PageProps<"/">) {
  const encoded = (await searchParams)[SHARE_PARAM];
  const sharedCourse = typeof encoded === "string" ? decodeCourse(encoded) : null;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 pt-8 sm:px-6 sm:pt-12">
      <div className="flex flex-col gap-3">
        <span className="w-fit rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">
          {sharedCourse ? "공유받은 코스" : "데이트 · 약속 · 여행 코스 빌더"}
        </span>
        <h1 className="text-[28px] font-extrabold leading-[1.3] tracking-tight text-ink sm:text-4xl">
          {sharedCourse ? (
            sharedCourse.title || "친구가 보낸 코스"
          ) : (
            <>
              만날 곳부터 갈 곳까지
              <br />
              코스로 한 번에 정해요
            </>
          )}
        </h1>
        <p className="max-w-2xl text-base leading-7 text-ink-sub">
          {sharedCourse ? (
            "그대로 가거나, 장소를 바꿔서 다시 공유해요."
          ) : (
            <>
              데이트, 친구 약속, 주말 여행까지. 가고 싶은 곳 하나만 정하면
              <br />
              그 앞뒤로 갈 곳을 주변에서 골라 코스를 완성해요.
            </>
          )}
        </p>
      </div>

      <CourseBuilder sharedCourse={sharedCourse} naverSearchEnabled={isNaverSearchEnabled()} siteUrl={SITE_URL} />
    </main>
  );
}
