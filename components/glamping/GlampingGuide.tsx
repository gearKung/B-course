import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDistance, formatMinutes, TRAVEL_LABELS } from "@/lib/course/geo";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import { buildSchedule, formatClock } from "@/lib/course/schedule";
import type { Place, PlacePhoto } from "@/lib/course/types";
import NaverPhoto from "@/components/ui/NaverPhoto";
import { FEATURE_SECTIONS, findGlampingArea, getGlampingGuide, GLAMPING_AREAS, type Glamping, type GlampingArea } from "@/lib/glamping";
import { ogImage, SITE_NAME, SITE_URL } from "@/lib/site";

export function resolveAreaOrNotFound(id: string) {
  const area = findGlampingArea(id);
  if (!area) notFound();
  return area;
}

export function glampingMetadata(area: GlampingArea): Metadata {
  // 검색창에 치는 형태로: "가평 글램핑 추천 · 애견동반·수영장 글램핑장 · 1박 2일 코스"
  const title = `${area.name} 글램핑 추천 · 애견동반·수영장 글램핑장 · 1박 2일 코스`;
  const description = `${area.name} 글램핑장 인기 순위와 애견동반·수영장·계곡 글램핑, 근처 마트·카페·맛집·가볼만한곳을 1박 2일 코스로 묶었어요. ${area.intro}`;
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

/** 인기 글램핑장 카드: 휴대폰은 왼쪽 사진 + 오른쪽 글, 큰 화면은 위 사진 + 아래 글 */
function GlampingCard({ glamping, index }: { glamping: Glamping; index: number }) {
  return (
    <a
      href={naverPlaceSearchUrl(glamping)}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex h-full gap-3 overflow-hidden rounded-2xl bg-surface-soft p-2.5 transition-colors hover:bg-brand-soft/60 sm:flex-col sm:gap-0 sm:p-0"
    >
      <span className="relative shrink-0">
        <NaverPhoto
          photo={glamping.photo}
          alt={`${glamping.name} 사진`}
          className="h-28 w-28 rounded-xl sm:aspect-[16/10] sm:h-auto sm:w-full sm:rounded-none"
        />
        <span
          className={`absolute left-1.5 top-1.5 flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-xs font-extrabold shadow-sm ${
            index < 3 ? "bg-brand text-white" : "bg-white/95 text-ink"
          }`}
        >
          {index + 1}위
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1 sm:p-3.5">
        <span className="line-clamp-2 text-[15px] font-bold leading-snug text-ink">{glamping.name}</span>
        <span className="truncate text-xs text-ink-muted">
          {lastCategory(glamping)} · {shortAddress(glamping.address)}
        </span>
        {glamping.features.length > 0 && (
          <span className="mt-0.5 flex flex-wrap gap-1">
            {glamping.features.map((f) => (
              <span key={f} className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-ink-sub">
                {f}
              </span>
            ))}
          </span>
        )}
        <span className="mt-auto pt-1 text-xs font-semibold text-naver group-hover:underline">사진·가격·예약 확인 ↗</span>
      </span>
    </a>
  );
}

/** 맨 위 표지: 큰 사진 1장 + 작은 사진 2장 */
function CoverPhotos({ photos, name }: { photos: PlacePhoto[]; name: string }) {
  if (photos.length === 0) return null;
  const [main, ...rest] = photos;
  return (
    <div className={`grid h-52 gap-2 sm:h-80 ${rest.length ? "grid-cols-3 grid-rows-2" : "grid-cols-1"}`}>
      <NaverPhoto photo={main} alt={`${name} 글램핑 사진`} priority className={`h-full w-full rounded-2xl ${rest.length ? "col-span-2 row-span-2" : ""}`} />
      {rest.map((p, i) => (
        <NaverPhoto
          key={p.thumbnail}
          photo={p}
          alt={`${name} 글램핑 사진 ${i + 2}`}
          priority
          className={`h-full w-full rounded-2xl ${rest.length === 1 ? "row-span-2" : ""}`}
        />
      ))}
    </div>
  );
}

/** 글램핑 지역 페이지 본문 (서버 컴포넌트) */
export default async function GlampingGuide({ area }: { area: GlampingArea }) {
  const guide = await getGlampingGuide(area);
  const schedule = guide.course?.startTime ? buildSchedule(guide.course.stops, guide.course.startTime, guide.course.travelPref ?? "car") : null;
  const others = GLAMPING_AREAS.filter((a) => a.id !== area.id);
  // 시간표의 장소 옆에 붙일 사진 (글램핑장·근처 장소 목록에서 찾은 것)
  const photoById = new Map<string, PlacePhoto>();
  for (const p of [...guide.glampings, ...guide.nearby.flatMap((n) => n.places)]) if (p.photo) photoById.set(p.id, p.photo);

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
          {area.name} 글램핑 추천
          <br />
          1박 2일 코스까지 한 번에
        </h1>
        <p className="max-w-2xl text-base leading-7 text-ink-sub">
          {area.intro} 서울에서 {area.fromSeoul} 걸려요. 대표 볼거리는 {area.sights.join(", ")}이에요.
        </p>
        <CoverPhotos photos={guide.covers} name={area.name} />
        {guide.coursePath && (
          <Link
            href={guide.coursePath}
            className="flex h-14 w-full items-center justify-center rounded-2xl bg-brand text-base font-bold text-white transition-colors hover:bg-brand-strong sm:w-fit sm:px-8"
          >
            추천 1박 2일 코스로 시작하기 →
          </Link>
        )}
      </header>

      {guide.course && schedule && (
        <section className={`${card} ring-2 ring-brand/20`}>
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-bold text-ink">자동으로 짠 {area.name} 1박 2일 코스</h2>
            <p className="text-[13px] text-ink-muted">
              인기 1위 글램핑장을 숙소로, 그 근처 볼거리·장보기·카페·맛집을 묶었어요. 예약이 마감이면 Plan B 글램핑장으로 바꿔 쓰세요.
            </p>
          </div>
          <ol className="flex flex-col">
            {schedule.items.map((item, i) => (
              <li key={item.stop.key} className="flex flex-col">
                {(i === 0 || schedule.items[i - 1].day !== item.day) && (
                  <span
                    className={`mb-2 w-fit rounded-full px-2.5 py-0.5 text-xs font-bold ${item.day === 1 ? "bg-brand-soft text-brand" : "bg-ink text-white"} ${i > 0 ? "mt-2" : ""}`}
                  >
                    {item.day === 1 ? "첫째 날" : "둘째 날"}
                  </span>
                )}
                <div className="flex gap-3">
                  <span className="w-12 shrink-0 pt-1 text-right text-[15px] font-bold text-ink">{formatClock(item.arrive).text}</span>
                  <div className="flex min-w-0 flex-1 items-start gap-3 rounded-2xl bg-surface-soft px-3 py-2.5">
                    {photoById.has(item.stop.place.id) && (
                      <NaverPhoto photo={photoById.get(item.stop.place.id)} alt={item.stop.place.name} className="h-14 w-14 shrink-0 rounded-xl" />
                    )}
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-[15px] font-bold text-ink">
                        {item.overnight && "🏕️ "}
                        {item.stop.place.name}
                      </span>
                      <span className="text-xs text-ink-muted">{lastCategory(item.stop.place)}</span>
                    </span>
                    {item.overnight && (
                      <span className="text-[13px] text-ink-sub">
                        입실 {item.overnight.checkIn} · 다음 날 퇴실 {item.overnight.checkOut}
                      </span>
                    )}
                    {item.stop.memo && <span className="text-[13px] text-ink-sub">📝 {item.stop.memo}</span>}
                    {item.stop.alternates && item.stop.alternates.length > 0 && (
                      <span className="text-[13px] text-ink-sub">
                        <b className="font-semibold">Plan B</b> {item.stop.alternates.map((a) => a.name).join(", ")}
                      </span>
                    )}
                    </div>
                  </div>
                </div>
                {item.next && (
                  <span className="py-1.5 pl-[60px] text-xs text-ink-muted">
                    {TRAVEL_LABELS[item.next.mode].icon} {TRAVEL_LABELS[item.next.mode].label} {formatMinutes(item.next.minutes)} · {formatDistance(item.next.meters)}
                  </span>
                )}
              </li>
            ))}
          </ol>
          <p className="text-xs text-ink-muted">이동 시간은 거리로 계산한 예상치예요. 코스로 시작하면 장소를 바꾸거나 더할 수 있어요.</p>
        </section>
      )}

      <section className={card}>
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-bold text-ink">🏕️ {area.name} 인기 글램핑장</h2>
          <p className="text-[13px] text-ink-muted">
            네이버 리뷰가 많은 순이에요. 시설 태그는 블로그 글을 바탕으로 추정한 거라, 예약 전에 꼭 확인하세요.
          </p>
        </div>
        {guide.glampings.length === 0 ? (
          <p className="py-4 text-sm text-ink-muted">글램핑장 정보를 불러오지 못했어요. 잠시 후 다시 확인해주세요.</p>
        ) : (
          <ol className="grid gap-2.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {guide.glampings.map((g, i) => (
              <li key={g.id}>
                <GlampingCard glamping={g} index={i} />
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* "가평 애견동반 글램핑"처럼 많이 찾는 조건별로 따로 모아 보여준다 (해당하는 곳이 있을 때만) */}
      {FEATURE_SECTIONS.map(({ label, title }) => {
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
              <Link href={`/glamping/${a.id}`} className={chip}>
                {a.name} 글램핑
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
