import type { Metadata } from "next";
import Link from "next/link";
import CourseBuilder from "@/components/course/CourseBuilder";
import HomeGuideLinks from "@/components/HomeGuideLinks";
import { decodeCourse, SHARE_PARAM } from "@/lib/course/share";
import type { RegionSelection } from "@/lib/course/types";
import { isChristmasSeason } from "@/lib/christmas";
import { isAfterChristmas } from "@/lib/yearend";
import { isPollEnabled } from "@/lib/poll-store";
import { findRegion } from "@/lib/region-guide";
import { isNaverSearchEnabled } from "@/lib/naver-local";
import { ogImage, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

/** 검색엔진에 사이트 이름·대표 주소를 알려 준다 (검색 결과에 "B - Course"로 표시되도록) */
const WEBSITE_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  alternateName: ["비코스", "B코스"],
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  inLanguage: "ko-KR",
};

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
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pt-6 sm:px-6 sm:pt-8">
      {/* 시간표 화면이 주인공이 되도록 머리말은 한 줄로 (설명은 검색엔진용 description에) */}
      <div className="flex flex-col gap-2">
        {sharedCourse && (
          // 친구가 보낸 링크와 글램핑 추천 코스 둘 다 ?c= 로 들어온다
          <span className="w-fit rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">코스 미리보기 · 고쳐서 다시 공유할 수 있어요</span>
        )}
        <h1 className="text-[22px] font-extrabold leading-snug tracking-tight text-ink sm:text-[26px]">
          {sharedCourse ? sharedCourse.title || "친구가 보낸 코스" : "만날 곳부터 갈 곳까지, 코스로 한 번에"}
        </h1>
        {/* 처음 온 사람에게 사이트로 할 수 있는 일을 3단계로 (친구 투표는 코스를 만들기 전엔 안 보여서 여기서 알린다) */}
        {!sharedCourse && (
          <ol aria-label="이렇게 써요" className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-ink-sub">
            {[
              "코스 짜기 (자동·직접)",
              isPollEnabled() ? "친구에게 투표 보내기" : "친구에게 링크 보내기",
              "결과대로 확정·길찾기",
            ].map((step, i, all) => (
              <li key={step} className="flex items-center gap-1.5">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-white">{i + 1}</span>
                <span className="font-semibold">{step}</span>
                {i < all.length - 1 && <span aria-hidden="true" className="text-ink-muted">→</span>}
              </li>
            ))}
          </ol>
        )}
        {/* 방문자를 가장 많이 데려오는 유형 테스트: 첫 화면에 크게 */}
        {!sharedCourse && (
          <Link
            href="/test"
            className="flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-[#ff5f8f] to-[#3182f6] px-4 py-3 text-white shadow-card transition-opacity hover:opacity-95"
          >
            <span className="flex min-w-0 flex-col">
              <span className="text-[15px] font-extrabold">💘 1분 데이트 유형 테스트</span>
              <span className="truncate text-[13px] text-white/85">나는 어떤 데이트를 좋아할까? 결과에 맞는 코스까지 짜 드려요</span>
            </span>
            <span className="shrink-0 rounded-xl bg-white px-3 py-1.5 text-sm font-extrabold text-[#ff5f8f]">시작 →</span>
          </Link>
        )}
        {/* 11~12월: 크리스마스 페이지로 가는 한 줄 배너. 크리스마스가 지나면(12/26~1/1) 연말·새해 페이지로 */}
        {!sharedCourse && isAfterChristmas() && (
          <Link
            href="/yearend"
            className="flex w-fit items-center gap-1.5 rounded-full bg-brand-soft px-3.5 py-2 text-[13px] font-bold text-brand transition-colors hover:bg-brand-soft/70"
          >
            🎆 연말·새해 데이트 코스 · 해넘이·해돋이 명소 보러 가기 →
          </Link>
        )}
        {!sharedCourse && isChristmasSeason() && !isAfterChristmas() && (
          <Link
            href="/christmas"
            className="flex w-fit items-center gap-1.5 rounded-full bg-danger/10 px-3.5 py-2 text-[13px] font-bold text-danger transition-colors hover:bg-danger/15"
          >
            🎄 크리스마스 데이트 코스 · 트리 명소 보러 가기 →
          </Link>
        )}
      </div>

      <CourseBuilder
        sharedCourse={sharedCourse}
        initialRegion={initialRegion}
        naverSearchEnabled={isNaverSearchEnabled()}
        pollsEnabled={isPollEnabled()}
        autoStart={!sharedCourse && initialRegion !== null && params.auto === "1"}
        siteUrl={SITE_URL}
      />

      {/* 공유 링크로 들어온 화면엔 빼고, 처음 들어온 홈에만 지역 가이드 바로가기 */}
      {!sharedCourse && (
        <>
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(WEBSITE_JSON_LD).replace(/</g, "\\u003c") }} />
          <HomeGuideLinks />
        </>
      )}
    </main>
  );
}
