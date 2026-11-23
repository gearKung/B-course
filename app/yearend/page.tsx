import type { Metadata } from "next";
import Link from "next/link";
import AreaTabs from "@/components/AreaTabs";
import SeasonPlanner from "@/components/season/SeasonPlanner";
import AdUnit from "@/components/ui/AdUnit";
import CoverPhotos from "@/components/ui/CoverPhotos";
import { ogImage, SITE_NAME, SITE_URL } from "@/lib/site";
import { getYearEndAreas, type YearEndArea } from "@/lib/yearend";

// 하루 한 번 네이버에서 다시 찾는다 (lib/yearend.ts의 YEAREND_REVALIDATE와 같게)
export const revalidate = 86400;

// "연말 데이트", "12월 데이트 코스", "해돋이 명소", "카운트다운", "제야의 종"이 12월 중순부터 많이 검색된다.
// 연도를 넣으면 지난해 글보다 최신으로 보인다 (1월에는 막 지난 연말 기준)
const END_YEAR = (() => {
  const kst = new Date(Date.now() + 9 * 3600_000);
  return kst.getUTCMonth() === 0 ? kst.getUTCFullYear() - 1 : kst.getUTCFullYear();
})();
const TITLE = `${END_YEAR} 연말 데이트 코스 · ${END_YEAR + 1} 새해 해돋이 명소와 카운트다운 명소`;
const DESCRIPTION =
  "보신각 제야의 종, 롯데월드타워 카운트다운, 한강 해넘이, 남산·응봉산·해운대·정동진 해돋이까지 연말·새해 명소와 근처 연말 디너 레스토랑을 사진과 함께 모았어요. 명소를 고르면 12월 31일 저녁 코스와 1월 1일 해돋이 코스가 바로 나와요.";
const IMAGE = ogImage({ season: "yearend" });

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/yearend" },
  openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title: TITLE, description: DESCRIPTION, url: "/yearend", images: [IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE.url] },
};

const TIPS = [
  "12월 31일 밤 보신각·롯데월드타워·광안리 주변은 교통 통제와 인파로 붐벼요. 대중교통으로 가고, 지하철 연장 운행이나 무정차 통과 안내를 미리 확인하세요.",
  "연말 디너는 일찍 마감돼요. 미리 예약하고, Plan B 레스토랑을 2~3곳 저장해 두세요.",
  "12월 31일 해 지는 시각은 서울 기준 오후 5시 20분쯤이에요. 해넘이 명소엔 조금 일찍 도착해 자리를 잡으세요.",
  "1월 1일 해 뜨는 시각은 서울 7시 47분, 부산 7시 32분, 강릉 7시 40분쯤이에요. 30분 전에는 도착하고, 새벽엔 무척 추우니 핫팩·담요를 챙기세요.",
  "해돋이를 본 뒤엔 근처 카페에서 몸을 녹이고, 새해 첫 식사는 1월 1일 영업 여부를 꼭 확인하세요.",
];

const FAQ = [
  {
    q: "연말·새해 명소는 어떻게 골랐나요?",
    a: "보신각·롯데월드타워·N서울타워·해수욕장처럼 해마다 연말 행사나 해돋이로 유명한 곳을 동네마다 넣고, 네이버에서 해돋이·해넘이·카운트다운·야경으로 찾은 곳 중 블로그 후기에 연말·새해 이야기가 함께 나온 곳을 골랐어요. 매일 다시 찾아 갱신해요.",
  },
  {
    q: "타종·불꽃·카운트다운 행사 일정은 어디서 확인하나요?",
    a: "행사 여부와 시간, 교통 통제는 해마다 달라요. 명소 카드의 '행사·운영 시간 확인'을 누르면 네이버 지도로 이동하니, 가기 전에 꼭 확인해 주세요.",
  },
  {
    q: "해돋이 코스는 어떻게 보나요?",
    a: "산·공원·해변·전망대처럼 해돋이를 볼 수 있는 명소를 고르면 코스 위에 '1월 1일 해돋이' 버튼이 생겨요. 누르면 새벽 해돋이 → 근처 카페 → 새해 첫 식사 코스로 바뀌어요. '이 코스로 시작하기'를 누르면 장소를 바꾸거나 더할 수 있어요.",
  },
];

function jsonLd(areas: YearEndArea[]) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
    ...areas
      .filter((a) => a.spots.length > 0)
      .map((a) => ({
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: `${a.hotspot.name.replace(/·/g, " ")} 연말·새해 데이트 명소`,
        url: `${SITE_URL}/yearend#${a.hotspot.id}`,
        itemListElement: a.spots.map((p, i) => ({
          "@type": "ListItem",
          position: i + 1,
          item: { "@type": "Place", name: p.name, address: p.address },
        })),
      })),
  ];
}

/** /yearend — 연말·새해 데이트 코스 (하루 한 번 갱신) */
export default async function YearEndPage() {
  const areas = await getYearEndAreas();
  const shown = areas.filter((a) => a.spots.length > 0 || a.dinner.length > 0);
  // 표지: 동네 대표 명소(보신각·롯데월드타워·N서울타워 …) 사진 3장
  const covers = shown
    .flatMap((a) => a.spots.slice(0, 1))
    .flatMap((p) => (p.photo ? [p.photo] : []))
    .slice(0, 3);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 pt-8 sm:px-6 sm:pt-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(shown)).replace(/</g, "\\u003c") }} />

      <header className="flex flex-col gap-3">
        <span className="w-fit rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">🎆 연말 · 새해 데이트</span>
        <h1 className="text-[28px] font-extrabold leading-[1.3] tracking-tight text-ink sm:text-4xl">
          연말 데이트 코스
          <br />
          해넘이·카운트다운·해돋이 명소
        </h1>
        <p className="max-w-2xl text-base leading-7 text-ink-sub">
          올해 마지막 날과 새해 첫날은 어디서 보낼까요? 동네별로 해넘이·카운트다운·해돋이 명소와 근처 연말 디너 레스토랑을 모았어요. 명소를 고르면 12월
          31일 저녁 코스와 1월 1일 해돋이 코스를 시간표로 바로 짜 드려요.
        </p>
        <CoverPhotos photos={covers} alt="연말·새해 데이트 명소 사진" />
      </header>

      {shown.length === 0 ? (
        <p className="rounded-card bg-white p-5 text-sm text-ink-muted shadow-card">명소 정보를 불러오지 못했어요. 잠시 후 다시 확인해주세요.</p>
      ) : (
        // 동네 탭: 한 번에 한 동네만. 다른 탭 내용도 HTML에는 남아 검색에 잡힌다
        <AreaTabs label="동네 고르기" tabs={shown.map((a) => ({ id: a.hotspot.id, label: a.hotspot.name }))}>
          {shown.map((a) => {
            const kw = a.hotspot.name.replace(/·/g, " ");
            return (
              <section key={a.hotspot.id} className="flex flex-col gap-4 rounded-card bg-white p-5 shadow-card">
                <div className="flex flex-col gap-1">
                  <h2 className="text-lg font-bold text-ink">
                    🎆 {a.province.name} {kw} 연말·새해 데이트
                  </h2>
                  <p className="text-[13px] text-ink-muted">
                    해마다 연말 행사·해돋이로 유명한 곳과, 블로그 후기에 연말·새해 이야기가 함께 나온 명소예요. 행사 일정은 가기 전에 확인해 주세요.
                  </p>
                </div>
                {a.spots.length === 0 && <p className="text-sm text-ink-muted">아직 올해 후기가 쌓이지 않았어요. 아래 레스토랑으로 연말 데이트 코스를 짜 보세요.</p>}
                <SeasonPlanner
                  variant="yearend"
                  areaId={a.hotspot.id}
                  keyword={kw}
                  spots={a.spots}
                  dinner={a.dinner}
                  courses={a.courses}
                  morningCourses={a.morningCourses}
                  photos={a.photos}
                />
                <div className="flex flex-wrap gap-2">
                  {a.courses.length === 0 && (
                    <Link
                      href={`/?region=${a.province.id}.${a.hotspot.id}&auto=1`}
                      className="flex h-11 items-center rounded-xl bg-brand px-4 text-sm font-bold text-white transition-colors hover:bg-brand-strong"
                    >
                      이 동네 데이트 코스 자동으로 짜기 →
                    </Link>
                  )}
                  <Link
                    href={`/area/${a.province.id}/${a.hotspot.id}`}
                    prefetch={false}
                    className="flex h-11 items-center rounded-xl bg-surface px-4 text-sm font-bold text-ink-sub transition-colors hover:bg-line-soft"
                  >
                    {kw} 카페·가볼만한곳 더 보기
                  </Link>
                </div>
              </section>
            );
          })}
        </AreaTabs>
      )}

      {shown.length > 0 && <AdUnit />}

      <section className="flex flex-col gap-3 rounded-card bg-white p-5 shadow-card">
        <h2 className="text-lg font-bold text-ink">연말·새해 데이트 코스 짜는 팁</h2>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-[15px] leading-7 text-ink-sub">
          {TIPS.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3 rounded-card bg-white p-5 shadow-card">
        <h2 className="text-lg font-bold text-ink">자주 묻는 질문</h2>
        <dl className="flex flex-col gap-4">
          {FAQ.map((f) => (
            <div key={f.q} className="flex flex-col gap-1">
              <dt className="text-[15px] font-bold text-ink">{f.q}</dt>
              <dd className="text-[15px] leading-7 text-ink-sub">{f.a}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-ink-sub">
          크리스마스 데이트를 찾는다면{" "}
          <Link href="/christmas" className="font-bold text-brand hover:underline">
            크리스마스 트리·일루미네이션 명소
          </Link>
          도 보세요. 친구들과 만난다면{" "}
          <Link href="/midpoint" className="font-bold text-brand hover:underline">
            약속 장소 중간 지점 찾기
          </Link>
          로 모이기 좋은 동네부터 정해 보세요.
        </p>
      </section>
    </main>
  );
}
