import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import type { Place, PlacePhoto } from "@/lib/course/types";
import GlampingPlanner from "@/components/glamping/GlampingPlanner";
import AdUnit from "@/components/ui/AdUnit";
import CoverPhotos from "@/components/ui/CoverPhotos";
import NaverPhoto from "@/components/ui/NaverPhoto";
import {
  featureSections,
  findGlampingArea,
  getGlampingGuide,
  GLAMPING_AREAS,
  isGlampingWinter,
  WINTER_FEATURES,
  type GlampingArea,
} from "@/lib/glamping";
import { findRegion } from "@/lib/region-guide";
import { ogImage, SITE_NAME, SITE_URL } from "@/lib/site";

export function resolveAreaOrNotFound(id: string) {
  const area = findGlampingArea(id);
  if (!area) notFound();
  return area;
}

export function glampingMetadata(area: GlampingArea): Metadata {
  // 검색창에 치는 형태로: "가평 글램핑 추천 · 애견동반·수영장 글램핑장 · 1박 2일 코스"
  // 11~2월엔 "가평 겨울 글램핑", "온수풀 글램핑", "불멍 글램핑"이 많이 검색돼 겨울 제목으로
  const title = isGlampingWinter()
    ? `${area.name} 겨울 글램핑 추천 · 온수풀·불멍·애견동반 글램핑장 · 1박 2일 코스`
    : `${area.name} 글램핑 추천 · 애견동반·수영장 글램핑장 · 1박 2일 코스`;
  const description = isGlampingWinter()
    ? `${area.name} 겨울 글램핑장 인기 순위와 온수풀·스파, 불멍, 난방 잘 되는 글램핑, 근처 마트·카페·맛집·가볼만한곳을 1박 2일 코스로 묶었어요. ${area.intro}`
    : `${area.name} 글램핑장 인기 순위와 애견동반·수영장·계곡 글램핑, 근처 마트·카페·맛집·가볼만한곳을 1박 2일 코스로 묶었어요. ${area.intro}`;
  const path = `/glamping/${area.id}`;
  const image = ogImage({ glamping: area.id });
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title, description, url: path, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

/** "경기 가평군 가평읍 북한강변로 123" → "가평읍 북한강변로" */
function shortAddress(address: string) {
  return address.split(" ").slice(2, 4).join(" ");
}

const lastCategory = (p: Place) => p.category.split(" > ").slice(-1)[0];

const card = "flex flex-col gap-4 rounded-card bg-white p-5 shadow-card";
const chip =
  "inline-flex h-9 items-center rounded-full bg-white px-3.5 text-sm font-semibold text-ink-sub shadow-sm transition-colors hover:bg-brand-soft hover:text-brand";

/** 업종별 사진 대신 보일 그림 글자 */
const EMOJI: Record<string, string> = { tour: "🏞️", cafe: "☕", food: "🍽️", stay: "🏕️" };

function PlaceRow({
  place,
  index,
  extra,
  photo,
  emoji,
}: {
  place: Place;
  index?: number;
  extra?: React.ReactNode;
  /** undefined면 사진 칸 없이 (마트처럼), null이면 그림 글자 */
  photo?: PlacePhoto | null;
  emoji?: string;
}) {
  return (
    <a
      href={naverPlaceSearchUrl(place)}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-3 rounded-2xl bg-surface-soft p-2.5 transition-colors hover:bg-brand-soft/60"
    >
      {photo !== undefined ? (
        <span className="relative shrink-0">
          <NaverPhoto photo={photo} alt={place.name} fallback={emoji} className="h-16 w-16 rounded-xl text-2xl" />
          {index !== undefined && (
            <span className="absolute -left-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-ink px-1.5 text-[11px] font-bold text-white ring-2 ring-white">
              {index + 1}
            </span>
          )}
        </span>
      ) : (
        index !== undefined && (
          <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-ink/80 px-1.5 text-xs font-bold text-white">{index + 1}</span>
        )
      )}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-[15px] font-bold text-ink">{place.name}</span>
        <span className="truncate text-xs text-ink-muted">
          {lastCategory(place)} · {shortAddress(place.address)}
        </span>
        {extra}
      </span>
    </a>
  );
}


/** 글램핑 지역 페이지 본문 (서버 컴포넌트) */
export default async function GlampingGuide({ area }: { area: GlampingArea }) {
  const guide = await getGlampingGuide(area);
  const winter = isGlampingWinter();
  const others = GLAMPING_AREAS.filter((a) => a.id !== area.id);

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: SITE_NAME, item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "글램핑", item: `${SITE_URL}/glamping` },
        { "@type": "ListItem", position: 3, name: area.name, item: `${SITE_URL}/glamping/${area.id}` },
      ],
    },
    ...(guide.glampings.length
      ? [
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: `${area.name} 인기 글램핑장`,
            itemListElement: guide.glampings.map((g, i) => ({
              "@type": "ListItem",
              position: i + 1,
              item: { "@type": "LodgingBusiness", name: g.name, address: g.address },
            })),
          },
        ]
      : []),
  ];

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 pt-8 sm:px-6 sm:pt-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      <nav aria-label="현재 위치" className="text-sm text-ink-muted">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-brand">
              홈
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li>
            <Link href="/glamping" className="hover:text-brand">
              글램핑
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li className="text-ink-sub">{area.name}</li>
        </ol>
      </nav>

      <header className="flex flex-col gap-4">
        <span className="w-fit rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">🏕️ 1박 2일 글램핑 가이드</span>
        <h1 className="text-[28px] font-extrabold leading-[1.3] tracking-tight text-ink sm:text-4xl">
          {area.name} {winter ? "겨울 글램핑 추천" : "글램핑 추천"}
          <br />
          1박 2일 코스까지 한 번에
        </h1>
        <p className="max-w-2xl text-base leading-7 text-ink-sub">
          {area.intro} 서울에서 {area.fromSeoul} 걸려요. 대표 볼거리는 {area.sights.join(", ")}이에요.
          {winter && " 겨울엔 아래 조건 버튼으로 온수풀·불멍·난방 되는 글램핑장을 골라 보세요."}
        </p>
        <CoverPhotos photos={guide.covers} alt={`${area.name} 글램핑 사진`} />
        {guide.courses.length > 0 && (
          <a
            href="#course"
            className="flex h-14 w-full items-center justify-center rounded-2xl bg-brand text-base font-bold text-white transition-colors hover:bg-brand-strong sm:w-fit sm:px-8"
          >
            추천 1박 2일 코스 보기 ↓
          </a>
        )}
        {/* 같은 동네의 데이트 가이드로 (서로 잇기: 사이트 안 연결). 글램핑 지역 id는 동네 페이지 id와 같다 */}
        {findRegion(area.provinceId, area.id) && (
          <Link
            href={`/area/${area.provinceId}/${area.id}`}
            prefetch={false}
            className="flex w-fit items-center rounded-full bg-white px-3.5 py-2 text-[13px] font-bold text-ink-sub shadow-sm transition-colors hover:bg-brand-soft hover:text-brand"
          >
            📍 {area.name} 데이트 코스 · 맛집·카페·가볼만한곳 보기 →
          </Link>
        )}
      </header>

      <GlampingPlanner
        areaName={area.name}
        glampings={guide.glampings}
        courses={guide.courses}
        photos={guide.photos}
        priorityFeatures={winter ? WINTER_FEATURES : []}
      />

      {guide.glampings.length > 0 && <AdUnit />}

      {/* "가평 애견동반 글램핑"처럼 많이 찾는 조건별로 따로 모아 보여준다 (해당하는 곳이 있을 때만) */}
      {featureSections(winter).map(({ label, title }) => {
        const matched = guide.glampings.filter((g) => g.features.includes(label));
        if (matched.length === 0) return null;
        return (
          <section key={label} className={card}>
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-bold text-ink">
                {area.name} {title}
              </h2>
              <p className="text-[13px] text-ink-muted">블로그 후기에서 {label.replace(/^\S+\s/, "")} 이야기가 나온 글램핑장이에요. 조건은 예약 전에 꼭 확인하세요.</p>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {matched.map((g) => (
                <li key={g.id}>
                  <PlaceRow place={g} photo={g.photo} emoji={EMOJI.stay} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {guide.marts.length > 0 && (
        <section className={card}>
          <h2 className="text-lg font-bold text-ink">🛒 장보기 (마트)</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {guide.marts.map((m) => (
              <li key={m.id}>
                <PlaceRow place={m} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {guide.nearby.some((n) => n.places.length > 0) && (
        <section className="grid gap-5 lg:grid-cols-3">
          {guide.nearby.map((n) => (
            <div key={n.category} className={card}>
              <h2 className="text-lg font-bold text-ink">
                {area.name} {n.title}
              </h2>
              {n.places.length === 0 ? (
                <p className="text-sm text-ink-muted">찾은 장소가 없어요.</p>
              ) : (
                <ol className="flex flex-col gap-2">
                  {n.places.map((p, i) => (
                    <li key={p.id}>
                      <PlaceRow place={p} index={i} photo={p.photo} emoji={EMOJI[n.category]} />
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </section>
      )}

      <section className={card}>
        <h2 className="text-lg font-bold text-ink">글램핑 1박 2일, 이렇게 준비하세요</h2>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-[15px] leading-7 text-ink-sub">
          <li>입실은 보통 오후 3시 전후, 퇴실은 다음 날 오전 11시 전후예요. 글램핑장마다 다르니 예약할 때 확인하세요.</li>
          <li>입실 전 시간은 근처 볼거리나 카페로 채우고, 마지막에 마트에 들러 고기·간식을 사 가면 동선이 깔끔해요.</li>
          <li>반려견 동반, 개별 바비큐, 수영장 여부는 글램핑장마다 달라요. 위 태그는 참고만 하고 예약 페이지에서 확인하세요.</li>
          <li>인기 글램핑장은 주말 예약이 빨리 마감돼요. 2~3곳을 Plan B로 저장해 두면 바로 바꿀 수 있어요.</li>
          <li>다음 날은 퇴실 후 근처 브런치 카페나 맛집에 들렀다가 돌아오면 여유로워요.</li>
        </ol>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-bold text-ink">다른 지역 글램핑</h2>
        <ul className="flex flex-wrap gap-2">
          {others.map((a) => (
            <li key={a.id}>
              <Link href={`/glamping/${a.id}`} prefetch={false} className={chip}>
                {a.name} 글램핑
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
