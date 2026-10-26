import CourseBuilder from "@/components/course/CourseBuilder";
import { decodeCourse, SHARE_PARAM } from "@/lib/course/share";

export default async function Home({ searchParams }: PageProps<"/">) {
  const encoded = (await searchParams)[SHARE_PARAM];
  const sharedCourse = typeof encoded === "string" ? decodeCourse(encoded) : null;

  return (
    <div className="flex flex-1 flex-col bg-gradient-to-b from-rose-50 via-white to-white dark:from-zinc-950 dark:via-black dark:to-black">
      <header className="mx-auto w-full max-w-6xl px-6 pt-10">
        <span className="text-lg font-bold tracking-tight text-rose-600 dark:text-rose-400">bcourse</span>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center gap-10 px-6 py-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-zinc-900 sm:text-4xl dark:text-zinc-50">
            {sharedCourse ? (
              <>
                {sharedCourse.title || "친구가 보낸 코스"}
                <br />
                <span className="text-xl font-semibold text-zinc-500 sm:text-2xl">그대로 가거나, 바꿔서 다시 공유해요</span>
              </>
            ) : (
              <>
                연말 약속, 코스까지
                <br />
                순식간에 정해드려요
              </>
            )}
          </h1>
          {!sharedCourse && (
            <p className="max-w-md text-base leading-7 text-zinc-500 dark:text-zinc-400">
              가고 싶은 곳 하나만 정하면, 그 앞뒤로 갈 곳을 주변에서 골라 코스를 완성해요.
            </p>
          )}
        </div>

        <CourseBuilder sharedCourse={sharedCourse} />
      </main>
    </div>
  );
}
