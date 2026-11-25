import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AdUnit from "@/components/ui/AdUnit";
import NaverPhoto from "@/components/ui/NaverPhoto";
import { largerThumbnail } from "@/lib/course/photo-url";
import { formatRecentPosts } from "@/lib/course/format";
import { formatMinutes, TRAVEL_LABELS } from "@/lib/course/geo";
import { formatClock } from "@/lib/course/schedule";
import { buildSampleCourse, type SampleCourse } from "@/lib/sample-course";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import { PROVINCES } from "@/lib/course/regions";
import {
  findRegion,
  getGuideSections,
  regionFullName,
  regionKeyword,
  regionName,
  regionPath,
  regionStartPath,
  type GuideSection,
  type RegionRef,
} from "@/lib/region-guide";
import { regionIntro } from "@/lib/region-intros";
import { glampingAreaFor, hasGlampingIn } from "@/lib/glamping";
import { seasonLinks } from "@/lib/season-links";
import { ogImage, SITE_NAME, SITE_URL } from "@/lib/site";
import { isWinter, kstMonth } from "@/lib/kst-date";

/** 카테고리별 섹션 제목에 쓰는 검색어형 표현 ("성수 맛집", "성수 가볼만한곳", "서울 야경 명소") — 사람들이 치는 그대로 */
const SECTION_LABEL: Record<string, string> = {
  food: "맛집",
  cafe: "카페",
  tour: "가볼만한곳",
  night: "야경 명소",
  culture: "실내 데이트 (전시·박물관)",
};

/** 소개 문장의 장소 종류 나열. 야경 칸은 야경 명소가 넉넉한 곳에만 있어서 있을 때만 넣는다 (받침에 맞춰 "과/와") */
function placeKinds(name: string, hasNight: boolean) {
  return hasNight ? `${name} 맛집·카페·가볼만한곳·야경 명소와` : `${name} 맛집·카페·가볼만한곳과`;
}

/**
 * 실내 데이트를 찾는 이유: 겨울(11~2월)엔 "추운 날", 그 밖엔 "비 오는 날".
 * 12~2월엔 "OO 겨울 데이트", "추운 날 실내 데이트" 검색이 늘어 칸 제목·설명·안내 문구를 겨울에 맞춘다
 */
const indoorReason = (winter: boolean) => (winter ? "추운 날" : "비 오는 날");

function sectionTitle(name: string, section: GuideSection, winter: boolean) {
  const label = SECTION_LABEL[section.category.id] ?? section.category.label;
  return section.category.id === "culture" && winter ? `${name} 추운 날 ${label}` : `${name} ${label}`;
}

/** "서울 성동구 아차산로9길 8" → "성동구 아차산로9길" */
function shortAddress(address: string) {
  return address.split(" ").slice(1, 3).join(" ");
}

export function resolveRegionOrNotFound(provinceId: string, hotspotId?: string) {
  const ref = findRegion(provinceId, hotspotId);
  if (!ref) notFound();
  return ref;
}

/**
 * 검색 결과에 보일 가게 이름은 짧게: 지점명·동네 이름·"카페" 같은 꼬리말을 뗀다 (첫 단어는 남긴다)
 * "노티드 잠실롯데월드몰점" → "노티드", "블루보틀 성수 카페" → "블루보틀", "이태리국시 대전" → "이태리국시"
 */
function shortName(name: string, areaWords: string[]) {
  const [first, ...rest] = name.split(/\s+/);
  const kept = rest.filter((w) => !/.점$/.test(w) && !areaWords.includes(w) && !/^(카페|본점|직영점)$/.test(w));
  const short = [first, ...kept].join(" ");
  return short.length > 12 ? `${short.slice(0, 11)}…` : short;
}


/**
 * 검색 결과 제목·설명. 검색어만 나열한 제목은 광고 페이지처럼 보여 잘 눌리지 않아서,
 * 페이지에 실린 실제 가게 이름·개수·이번 달을 넣는다 (블로그 글처럼 구체적이고 최신으로 보이게)
 *   제목: "성수 서울숲 데이트 코스 추천 11월 · 성수다락·어니언 등 32곳"
 *   설명: "리뷰 많은 순으로 고른 성수 서울숲 맛집 성수다락·…, 카페 어니언·…, 가볼만한곳 서울숲까지. 마음에 드는 곳을 고르면 동선과 시간표가 바로 짜져요."
 * 장소를 못 불러오면(네이버 오류) 예전처럼 검색어형 제목을 쓴다
 */
export async function regionMetadata(ref: RegionRef): Promise<Metadata> {
  const kw = regionKeyword(ref);
  const areaWords = [...kw.split(" "), ref.province.name];
  const sections = await getGuideSections(ref).catch(() => [] as GuideSection[]);
  const pick = (id: string, n: number) => (sections.find((s) => s.category.id === id)?.places ?? []).slice(0, n).map((p) => shortName(p.name, areaWords));
  const total = new Set(sections.flatMap((s) => s.places.map((p) => p.id))).size;
  const [food, cafe, tour, night] = [pick("food", 2), pick("cafe", 2), pick("tour", 1), pick("night", 1)];
  const headline = [...new Set([food[0], cafe[0]].filter(Boolean))];
  const reason = indoorReason(isWinter());

  let title = `${kw} 데이트 코스 추천 · 가볼만한곳 · 맛집 · 카페`;
  let description = `${kw} 데이트 코스 짜기: 리뷰 많은 ${kw} 맛집·카페·가볼만한곳과 ${reason} 실내 데이트(전시·박물관)까지 모았어요. 고른 곳으로 동선과 시간표를 짜고 링크로 공유하세요.`;
  if (headline.length > 0 && total >= 4) {
    title = `${kw} 데이트 코스 추천 ${kstMonth()}월 · ${headline.join("·")} 등 ${total}곳`;
    const parts = [
      food.length ? `맛집 ${food.join("·")}` : "",
      cafe.length ? `카페 ${cafe.join("·")}` : "",
      tour.length ? `가볼만한곳 ${tour[0]}` : "",
      // 12월 "OO 야경" 검색에 걸리도록 야경 칸이 있으면 대표 한 곳 ("야경 N서울타워")
      night.length ? `야경 ${night[0]}` : "",
    ].filter(Boolean);
    description = `리뷰 많은 순으로 고른 ${kw} ${parts.join(", ")}까지. ${reason} 실내 데이트 장소도 있어요. 마음에 드는 곳을 고르면 동선과 시간표가 바로 짜져요.`;
  }
  const path = regionPath(ref);
  const image = ogImage({ region: `${ref.province.id}${ref.hotspot ? `.${ref.hotspot.id}` : ""}` });
  return {
    title,
    description,
    // 레이아웃의 canonical("/")을 그대로 두면 지역 페이지가 홈의 중복으로 취급된다
    alternates: { canonical: path },
    openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title, description, url: path, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

function jsonLd(ref: RegionRef, sections: GuideSection[]) {
  const name = regionName(ref);
  const crumbs = [
    { name: SITE_NAME, url: SITE_URL },
    { name: ref.province.name, url: `${SITE_URL}/area/${ref.province.id}` },
    ...(ref.hotspot ? [{ name: ref.hotspot.name, url: `${SITE_URL}${regionPath(ref)}` }] : []),
  ];
  return [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.url })),
    },
    ...sections
      .filter((s) => s.places.length > 0)
      .map((section) => ({
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: `${sectionTitle(name, section, isWinter())} 인기 순위`,
        itemListOrder: "https://schema.org/ItemListOrderDescending",
        itemListElement: section.places.map((place, i) => ({
          "@type": "ListItem",
          position: i + 1,
          item: {
            "@type": "LocalBusiness",
            name: place.name,
            address: place.address,
            ...(place.photo ? { image: largerThumbnail(place.photo.thumbnail) } : {}),
          },
        })),
      })),
  ];
}

/** 인기 순위로 자동으로 묶은 반나절 코스 예시 (시간표 + Plan B + 그대로 열기) */
function SampleCourseCard({ name, sample, winter }: { name: string; sample: SampleCourse; winter: boolean }) {
  return (
    <section className="flex flex-col gap-4 rounded-card bg-white p-5 shadow-card">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold text-ink">🗓️ {name} 데이트 코스 예시 (반나절)</h2>
        <p className="text-[13px] text-ink-muted">위 인기 순위에서 서로 가까운 곳끼리 묶었어요. 열어서 장소를 바꾸거나 시간을 고칠 수 있어요.</p>
      </div>
      <ol className="flex flex-col">
        {sample.schedule.items.map((item, i) => {
          const alt = item.stop.alternates?.[0];
          return (
            <li key={item.stop.key} className="flex gap-3">
              <div className="flex w-14 shrink-0 flex-col items-end pt-0.5">
                <span className="text-sm font-extrabold tabular-nums text-ink">{formatClock(item.arrive).text}</span>
              </div>
              <div className="flex flex-col items-center">
                <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-brand" />
                {item.next && <span className="w-px flex-1 bg-line" />}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 pb-4">
                <span className="text-xs font-bold text-brand">{sample.labels[i]}</span>
                <span className="truncate text-[15px] font-bold text-ink">{item.stop.place.name}</span>
                <span className="truncate text-xs text-ink-muted">
                  {item.stop.place.category.split(" > ").slice(-1)[0]} · {shortAddress(item.stop.place.address)} · {formatMinutes(item.stay)} 머무르기
                </span>
                {alt && (
                  <span className="text-xs text-ink-sub">
                    {winter ? "🧣 추우면" : "☔ 비 오면"} Plan B: {alt.name}
                  </span>
                )}
                {item.next && (
                  <span className="mt-1.5 w-fit rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink-sub">
                    {TRAVEL_LABELS[item.next.mode].icon} {TRAVEL_LABELS[item.next.mode].label} {formatMinutes(item.next.minutes)}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <Link
        href={sample.href}
        className="flex h-12 w-full items-center justify-center rounded-2xl bg-brand-soft text-[15px] font-bold text-brand transition-colors hover:bg-brand hover:text-white sm:w-fit sm:px-6"
      >
        이 코스 그대로 열어서 고치기 →
      </Link>
    </section>
  );
}

const chip =
  "inline-flex h-9 items-center rounded-full bg-white px-3.5 text-sm font-semibold text-ink-sub shadow-sm transition-colors hover:bg-brand-soft hover:text-brand";

/** 지역 안내 페이지 본문 (서버 컴포넌트) */
export default async function RegionGuide({ region }: { region: RegionRef }) {
  const sections = await getGuideSections(region);
  const name = regionKeyword(region);
  const winter = isWinter();
  const intro = regionIntro(region.province.id, region.hotspot?.id ?? null);
  const glamping = region.hotspot ? glampingAreaFor(region.province.id, region.hotspot.id) : null;
  const glampingLink = glamping
    ? { href: `/glamping/${glamping.id}`, label: `🏕️ ${glamping.name} 글램핑 추천 · 1박 2일 코스 보기 →` }
    : !region.hotspot && hasGlampingIn(region.province.id)
      ? { href: "/glamping", label: `🏕️ ${region.province.name} 글램핑 추천 · 1박 2일 코스 보기 →` }
      : null;
  const sample = buildSampleCourse(name, Object.fromEntries(sections.map((s) => [s.category.id, s.places])), {
    planBMemo: winter ? "추우면 Plan B 실내 장소로" : undefined,
  });
  const full = regionFullName(region);
  const hasNight = sections.some((s) => s.category.id === "night");
  const kinds = placeKinds(name, hasNight);
  const { province, hotspot } = region;
  // 시·도 페이지: 세부 지역 / 세부 지역 페이지: 같은 시·도의 다른 동네
  const nearbySpots = province.hotspots.filter((h) => h.id !== hotspot?.id);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 pt-8 sm:px-6 sm:pt-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(region, sections)).replace(/</g, "\\u003c") }}
      />

      <nav aria-label="현재 위치" className="text-sm text-ink-muted">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-brand">
              홈
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li>{hotspot ? <Link href={`/area/${province.id}`} className="hover:text-brand">{province.name}</Link> : province.name}</li>
          {hotspot && (
            <>
              <li aria-hidden="true">›</li>
              <li className="text-ink-sub">{hotspot.name}</li>
            </>
          )}
        </ol>
      </nav>

      <header className="flex flex-col gap-4">
        <span className="w-fit rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">지역별 코스 가이드</span>
        <h1 className="text-[28px] font-extrabold leading-[1.3] tracking-tight text-ink sm:text-4xl">
          {name} 데이트 코스
          <br />
          가볼만한곳 · 맛집 추천
        </h1>
        {/* 동네마다 다른 소개 (lib/region-intros.ts). 같은 틀의 문장만 있으면 검색엔진이 비슷한 페이지로 본다 */}
        {intro && <p className="max-w-2xl text-base leading-7 text-ink">{intro}</p>}
        <p className="max-w-2xl text-base leading-7 text-ink-sub">
          {intro ? (
            <>
              네이버 리뷰가 많은 {kinds} {indoorReason(winter)} 가기 좋은 전시·박물관 같은 실내 데이트 장소를 모아 뒀어요.
            </>
          ) : (
            <>
              {full}에서 데이트나 친구 약속 장소를 찾고 있다면, 네이버 리뷰가 많은 {name} 맛집·카페·가볼만한곳
              {hasNight ? "·야경 명소" : ""}부터 살펴보세요. {indoorReason(winter)}엔
              전시·박물관 같은 실내 데이트 장소도 모아 뒀어요.
            </>
          )}{" "}
          마음에 드는 곳을 골라 앞뒤 코스와 시간표까지 한 번에 짤 수 있어요.
        </p>
        <Link
          href={regionStartPath(region)}
          className="flex h-14 w-full items-center justify-center rounded-2xl bg-brand text-base font-bold text-white transition-colors hover:bg-brand-strong sm:w-fit sm:px-8"
        >
          {name}에서 코스 만들기 →
        </Link>
        {/* 시즌 동안: 크리스마스·연말 페이지의 이 동네 탭으로 (lib/season-links.ts) */}
        {seasonLinks(province.id, hotspot?.id ?? null, name).map((s) => (
          <Link
            key={s.href}
            href={s.href}
            className={`flex w-fit items-center rounded-full px-3.5 py-2 text-[13px] font-bold transition-colors ${
              s.variant === "christmas" ? "bg-danger/10 text-danger hover:bg-danger/15" : "bg-brand-soft text-brand hover:bg-brand-soft/70"
            }`}
          >
            {s.label}
          </Link>
        ))}
        {/* 글램핑 페이지가 있는 동네(가평·양평·강릉 …)면 그 글램핑 1박 2일 가이드로, 시·도 페이지면 글램핑 목록으로 (서로 잇기: 사이트 안 연결) */}
        {glampingLink && (
          <Link
            href={glampingLink.href}
            prefetch={false}
            className="flex w-fit items-center rounded-full bg-white px-3.5 py-2 text-[13px] font-bold text-ink-sub shadow-sm transition-colors hover:bg-brand-soft hover:text-brand"
          >
            {glampingLink.label}
          </Link>
        )}
      </header>

      {nearbySpots.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-base font-bold text-ink">{hotspot ? `${province.name}의 다른 동네` : `${province.name} 세부 지역`}</h2>
          <ul className="flex flex-wrap gap-2">
            {nearbySpots.map((h) => (
              <li key={h.id}>
                <Link href={`/area/${province.id}/${h.id}`} prefetch={false} className={chip}>
                  {h.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sections.length === 0 ? (
        <p className="rounded-card bg-white p-5 text-sm text-ink-muted shadow-card">장소 정보를 불러오지 못했어요. 잠시 후 다시 확인해주세요.</p>
      ) : (
        sections.map((section) => (
          <section key={section.category.id} className="flex flex-col gap-4 rounded-card bg-white p-5 shadow-card">
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-bold text-ink">
                {section.category.emoji} {sectionTitle(name, section, winter)} 인기 순위
              </h2>
              <p className="text-[13px] text-ink-muted">최근 한 달 블로그 후기 수와 네이버 리뷰 수를 함께 반영한 순위예요.</p>
            </div>
            {section.places.length === 0 ? (
              <p className="py-4 text-sm text-ink-muted">아직 찾은 장소가 없어요.</p>
            ) : (
              <ol className="grid gap-2 sm:grid-cols-2">
                {section.places.map((place, i) => (
                  <li key={place.id}>
                    <a
                      href={naverPlaceSearchUrl(place)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-3 rounded-2xl bg-surface-soft p-2.5 transition-colors hover:bg-brand-soft/60"
                    >
                      {/* 대표 사진 + 순위 (사진이 없으면 업종 그림 글자) */}
                      <span className="relative shrink-0">
                        <NaverPhoto
                          photo={place.photo}
                          alt={`${place.name} 사진`}
                          fallback={section.category.emoji}
                          className="h-16 w-16 rounded-xl text-2xl"
                        />
                        <span className="absolute -left-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-ink px-1.5 text-[11px] font-bold text-white ring-2 ring-white">
                          {i + 1}
                        </span>
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-[15px] font-bold text-ink">{place.name}</span>
                        <span className="truncate text-xs text-ink-muted">
                          {place.category.split(" > ").slice(-1)[0]} · {shortAddress(place.address)}
                        </span>
                        {place.recentPosts === 0 && <span className="text-xs text-ink-muted">최근 한 달 후기 적음 · 방문 전 확인</span>}
                        {(place.recentPosts || place.isNewHot) && (
                          <span className="text-xs text-ink-sub">
                            {place.recentPosts ? `최근 한 달 후기 ${formatRecentPosts(place.recentPosts)}` : ""}
                            {place.isNewHot && <b className="ml-1.5 font-bold text-brand-strong">🆕 새로 뜨는 곳</b>}
                          </span>
                        )}
                      </span>
                    </a>
                  </li>
                ))}
              </ol>
            )}
          </section>
        ))
      )}

      {sections.length > 0 && <AdUnit />}

      {sample && <SampleCourseCard name={name} sample={sample} winter={winter} />}

      <section className="flex flex-col gap-3 rounded-card bg-white p-5 shadow-card">
        <h2 className="text-lg font-bold text-ink">{name} 코스, 이렇게 짜 보세요</h2>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-[15px] leading-7 text-ink-sub">
          <li>꼭 가고 싶은 곳 하나를 메인으로 정해요. 위 순위에서 골라도 좋아요.</li>
          <li>메인 장소 앞뒤로 근처 카페·식당을 붙이면 이동이 짧아져요. 1km 안이면 걸어서 갈 수 있어요.</li>
          <li>웨이팅이 긴 곳은 Plan B 후보를 2~3곳 저장해 두면 바로 옮겨 갈 수 있어요.</li>
          <li>시작 시간을 정하면 머무는 시간과 이동 시간을 더해 시간표가 완성돼요. 링크나 카카오톡으로 공유하세요.</li>
        </ol>
        <Link href={regionStartPath(region)} className="mt-1 w-fit text-sm font-bold text-brand hover:underline">
          {name}에서 코스 만들기 →
        </Link>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-bold text-ink">다른 지역 코스 가이드</h2>
        <ul className="flex flex-wrap gap-2">
          {PROVINCES.filter((p) => p.id !== province.id).map((p) => (
            <li key={p.id}>
              <Link href={`/area/${p.id}`} prefetch={false} className={chip}>
                {p.name}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
