import type { Metadata } from "next";
import Link from "next/link";
import NaverPhoto from "@/components/ui/NaverPhoto";
import { getGlampingAreaCover, GLAMPING_AREAS, GLAMPING_GROUPS, glampingGroup, isGlampingWinter } from "@/lib/glamping";
import { ogImage, SITE_NAME } from "@/lib/site";

const IMAGE = ogImage({ glamping: "all" });

/**
 * "경기도 글램핑", "서울 근교 글램핑"이 많이 검색된다 (네이버 데이터랩: "가평 글램핑"의 약 70%). 강원·충청까지 넓혔다.
 * 11~2월엔 "서울 근교 겨울 글램핑", "온수풀 글램핑"이 늘어 겨울 제목으로 (그릴 때마다 날짜를 보도록 함수로)
 */
export function generateMetadata(): Metadata {
  const winter = isGlampingWinter();
  const title = winter
    ? "서울 근교 겨울 글램핑 추천 순위 · 온수풀·불멍·애견동반 글램핑과 1박 2일 코스"
    : "서울 근교 글램핑 추천 순위 · 애견동반·수영장 글램핑과 근처 맛집까지 1박 2일 코스";
  const description = `${GLAMPING_AREAS.map((a) => a.name).join("·")} ${winter ? "겨울 글램핑장 인기 순위와 온수풀·불멍·난방 되는 글램핑" : "글램핑장 인기 순위와 애견동반·수영장 글램핑"}, 근처 마트·카페·맛집·볼거리를 1박 2일 코스로 묶었어요.`;
  return {
    title,
    description,
    alternates: { canonical: "/glamping" },
    openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title, description, url: "/glamping", images: [IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [IMAGE.url] },
  };
}

/** 목록은 하루 한 번 다시 그린다. 지역 카드 사진 검색은 7일 보관 (지역당 네이버 이미지 검색 1회, lib/naver-local.ts) */
export const revalidate = 86400;

/** /glamping — 글램핑 지역 목록 */
export default async function GlampingHub() {
  const covers = new Map(await Promise.all(GLAMPING_AREAS.map(async (a) => [a.id, await getGlampingAreaCover(a)] as const)));
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 pt-8 sm:px-6 sm:pt-12">
      <header className="flex flex-col gap-3">
        <span className="w-fit rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">🏕️ 1박 2일 글램핑 가이드</span>
        <h1 className="text-[28px] font-extrabold leading-[1.3] tracking-tight text-ink sm:text-4xl">
          경기·강원·충청 {isGlampingWinter() ? "겨울 글램핑" : "글램핑"}
          <br />
          1박 2일 코스까지 한 번에
        </h1>
        <p className="max-w-2xl text-base leading-7 text-ink-sub">
          글램핑장만 고르면 끝이 아니죠. 가는 길에 들를 볼거리와 장보기, 다음 날 브런치까지 입실·퇴실 시간에 맞춰 묶어 드려요.
        </p>
      </header>

      {/* 서울·경기 근교 / 강원 / 충청 으로 나눠서 */}
      {GLAMPING_GROUPS.map((group) => (
        <section key={group} className="flex flex-col gap-3">
          <h2 className="text-xl font-extrabold text-ink">{group} 글램핑</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {GLAMPING_AREAS.filter((a) => glampingGroup(a) === group).map((area) => (
              <li key={area.id}>
                <Link
                  href={`/glamping/${area.id}`}
                  prefetch={false}
                  className="flex h-full flex-col overflow-hidden rounded-card bg-white shadow-card transition-all duration-200 hover:-translate-y-1 hover:shadow-card-hover"
                >
                  <NaverPhoto photo={covers.get(area.id)} alt={`${area.name} 글램핑 사진`} className="aspect-[16/9] w-full" />
                  <span className="flex flex-1 flex-col gap-3 p-5">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                      <span className="text-xl font-extrabold text-ink">{area.name} 글램핑</span>
                      <span className="text-xs font-semibold text-ink-muted">서울에서 {area.fromSeoul}</span>
                    </span>
                    <span className="text-[15px] leading-6 text-ink-sub">{area.intro}</span>
                    <span className="flex flex-wrap gap-1.5">
                      {area.sights.map((s) => (
                        <span key={s} className="rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-ink-sub">
                          {s}
                        </span>
                      ))}
                    </span>
                    <span className="mt-auto text-sm font-bold text-brand">글램핑장 · 1박 2일 코스 보기 →</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="flex flex-col gap-3 rounded-card bg-white p-5 shadow-card">
        <h2 className="text-lg font-bold text-ink">B - Course 글램핑 가이드는 이렇게 달라요</h2>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-[15px] leading-7 text-ink-sub">
          <li>글램핑장 목록만이 아니라, 근처 볼거리 → 장보기 → 입실 → 다음 날 브런치까지 이어지는 1박 2일 코스를 자동으로 짜 드려요.</li>
          <li>예약이 마감될 때를 대비해 다른 글램핑장 2곳을 Plan B로 함께 넣어 드려요.</li>
          <li>입실·퇴실 시간에 맞춘 시간표를 만들고, 링크 하나로 일행에게 공유할 수 있어요.</li>
        </ul>
      </section>
    </main>
  );
}
