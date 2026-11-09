import type { Metadata } from "next";
import CourseBuilder from "@/components/course/CourseBuilder";
import { decodeCourse, SHARE_PARAM } from "@/lib/course/share";
import type { RegionSelection } from "@/lib/course/types";
import { findRegion } from "@/lib/region-guide";
import { isNaverSearchEnabled } from "@/lib/naver-local";
import { ogImage, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

/** ?region=seoul.seongsu (지역 가이드 페이지의 "코스 만들기") → 그 지역을 골라 둔 채 시작 */
function parseRegion(value: string | string[] | undefined): RegionSelection | null {
  if (typeof value !== "string") return null;
  const [provinceId, hotspotId] = value.split(".");
  const ref = findRegion(provinceId, hotspotId);
  return ref ? { provinceId: ref.province.id, hotspotId: ref.hotspot?.id ?? null } : null;
}

/**
 * 공유받은 코스 링크(?c=)는 미리보기에 코스 이름·장소가 보이게 한다.
 * 링크마다 내용이 달라 검색 결과에는 올리지 않는다 (noindex, canonical은 홈).
 */
export async function generateMetadata({ searchParams }: PageProps<"/">): Promise<Metadata> {
  const encoded = (await searchParams)[SHARE_PARAM];
  const course = typeof encoded === "string" ? decodeCourse(encoded) : null;
  if (!course || typeof encoded !== "string") return {};

  const names = course.stops.flatMap((s) => (s.place ? [s.place.name] : []));
  const title = course.title || `${names[0] ?? "친구가 보낸"} 코스`;
  const description = names.length ? `${names.join(" → ")} · B - Course에서 코스를 확인하세요` : SITE_DESCRIPTION;
  const image = ogImage({ [SHARE_PARAM]: encoded });
  return {
    // 같은 폴더의 layout 템플릿("%s | B - Course")은 이 페이지에 적용되지 않아 직접 붙인다
    title: { absolute: `${title} | ${SITE_NAME}` },
    description,
    robots: { index: false, follow: true },
    openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title, description, url: `/?${SHARE_PARAM}=${encoded}`, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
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
          {/* 친구가 보낸 링크와 글램핑 추천 코스 둘 다 ?c= 로 들어온다 */}
          {sharedCourse ? "코스 미리보기" : "데이트 · 약속 · 여행 코스 빌더"}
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
              {/* 좁은 화면에선 강제 줄바꿈 없이 자연스럽게 흐르게 ("정하면"만 한 줄에 남는 문제) */}
              <br className="hidden sm:inline" /> 그 앞뒤로 갈 곳을 주변에서 골라 코스를 완성해요.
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
