import CourseBuilder from "@/components/course/CourseBuilder";
import { decodeCourse, SHARE_PARAM } from "@/lib/course/share";
import type { RegionSelection } from "@/lib/course/types";
import { findRegion } from "@/lib/region-guide";
import { isNaverSearchEnabled } from "@/lib/naver-local";
import { SITE_URL } from "@/lib/site";

/** ?region=seoul.seongsu (지역 가이드 페이지의 "코스 만들기") → 그 지역을 골라 둔 채 시작 */
function parseRegion(value: string | string[] | undefined): RegionSelection | null {
  if (typeof value !== "string") return null;
  const [provinceId, hotspotId] = value.split(".");
  const ref = findRegion(provinceId, hotspotId);
  return ref ? { provinceId: ref.province.id, hotspotId: ref.hotspot?.id ?? null } : null;
}

export default async function Home({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const encoded = params[SHARE_PARAM];
  const sharedCourse = typeof encoded === "string" ? decodeCourse(encoded) : null;
  const initialRegion = parseRegion(params.region);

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

      <CourseBuilder
        sharedCourse={sharedCourse}
        initialRegion={initialRegion}
        naverSearchEnabled={isNaverSearchEnabled()}
        siteUrl={SITE_URL}
      />
    </main>
  );
}
