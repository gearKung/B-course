import type { Metadata } from "next";
import Link from "next/link";
import AreaTabs from "@/components/AreaTabs";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import { getChristmasAreas, type ChristmasArea } from "@/lib/christmas";
import { ogImage, SITE_NAME, SITE_URL } from "@/lib/site";

// 하루 한 번 네이버에서 다시 찾는다 (lib/christmas.ts의 CHRISTMAS_REVALIDATE와 같게)
export const revalidate = 86400;

// "크리스마스 데이트 코스", "크리스마스 데이트", "연말 데이트", "서울 크리스마스 명소"가 11~12월에 많이 검색된다
// 연도를 넣으면 지난해 글보다 최신으로 보인다 (12월 이후 다음 해 1월까지는 그해 크리스마스 기준)
const CHRISTMAS_YEAR = (() => {
  const kst = new Date(Date.now() + 9 * 3600_000);
  return kst.getUTCMonth() === 0 ? kst.getUTCFullYear() - 1 : kst.getUTCFullYear();
})();
const TITLE = `${CHRISTMAS_YEAR} 크리스마스 데이트 코스 · 서울 트리·일루미네이션 명소와 근처 레스토랑`;
const DESCRIPTION =
  "명동·종로·잠실·여의도·성수·강남·해운대·서면의 크리스마스 트리, 일루미네이션, 크리스마스 마켓과 근처 기념일 레스토랑을 모았어요. 고른 곳으로 크리스마스 데이트 코스와 시간표를 짜고 링크로 공유하세요.";
const IMAGE = ogImage({ season: "christmas" });

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/christmas" },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: SITE_NAME,
    title: TITLE,
    description: DESCRIPTION,
    url: "/christmas",
    images: [IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [IMAGE.url],
  },
};

const TIPS = [
  "크리스마스이브·당일 저녁은 인기 식당이 일찍 마감돼요. 저녁은 미리 예약하고, 웨이팅이 긴 곳은 Plan B 식당을 2~3곳 저장해 두세요.",
  "트리·일루미네이션은 해가 진 뒤(오후 5시 이후)가 예뻐요. 낮엔 카페·전시, 해 질 무렵 트리, 저녁 식사 순서가 동선이 편해요.",
  "명동·종로처럼 사람이 몰리는 곳은 대중교통이 빨라요. 시간표를 대중교통 기준으로 짜고 이동 시간을 넉넉히 잡으세요.",
  "추운 날엔 실내 데이트(전시·박물관)를 Plan B로 넣어 두면, 날씨가 나빠도 코스를 바로 바꿀 수 있어요.",
];

const FAQ = [
  {
    q: "크리스마스 명소는 어떻게 골랐나요?",
    a: "동네마다 크리스마스 트리·일루미네이션·크리스마스 마켓으로 네이버에서 찾은 곳 중, 블로그 후기에 그 장소와 '크리스마스'가 함께 나온 곳만 골랐어요. 매일 다시 찾아 갱신해요.",
  },
  {
    q: "트리 점등이나 행사 기간은 어디서 확인하나요?",
    a: "장소마다 점등·운영 기간이 해마다 달라요. 장소 이름을 누르면 네이버 지도로 이동하니, 가기 전에 운영 시간과 행사 기간을 꼭 확인해 주세요.",
  },
  {
    q: "코스는 어떻게 만들어요?",
    a: "동네마다 있는 '이 동네 데이트 코스 자동으로 짜기'를 누르면 그 동네 인기 장소로 코스와 시간표가 바로 만들어져요. 여기 나온 트리 명소나 디너 레스토랑으로 장소를 바꿔 담고, 친구에게 링크나 투표로 보내면 돼요.",
  },
];

function jsonLd(areas: ChristmasArea[]) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
    ...areas
      .filter((a) => a.spots.length > 0)
      .map((a) => ({
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: `${a.hotspot.name.replace(/·/g, " ")} 크리스마스 데이트 명소`,
        url: `${SITE_URL}/christmas#${a.hotspot.id}`,
        itemListElement: a.spots.map((p, i) => ({
          "@type": "ListItem",
          position: i + 1,
          item: { "@type": "Place", name: p.name, address: p.address },
        })),
      })),
  ];
}

/** "서울 중구 명동길 74" → "중구 명동길" */
function shortAddress(address: string) {
  return address.split(" ").slice(1, 3).join(" ");
}

function PlaceRow({
  place,
  index,
}: {
  place: { name: string; category: string; address: string };
  index: number;
}) {
  return (
    <li>
      <a
        href={naverPlaceSearchUrl(place)}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-3 rounded-2xl bg-surface-soft p-3 transition-colors hover:bg-brand-soft/60"
      >
        <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-ink/80 px-1.5 text-xs font-bold text-white">
          {index + 1}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[15px] font-bold text-ink">
            {place.name}
          </span>
          <span className="truncate text-xs text-ink-muted">
            {place.category.split(" > ").slice(-1)[0]} ·{" "}
            {shortAddress(place.address)}
          </span>
        </span>
      </a>
    </li>
  );
}

/** /christmas — 크리스마스·연말 데이트 코스 (하루 한 번 갱신) */
export default async function ChristmasPage() {
  const areas = await getChristmasAreas();
  const shown = areas.filter((a) => a.spots.length > 0 || a.dinner.length > 0);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 pt-8 sm:px-6 sm:pt-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd(shown)).replace(/</g, "\\u003c"),
        }}
      />

      <header className="flex flex-col gap-3">
        <span className="w-fit rounded-full bg-danger/10 px-3 py-1 text-xs font-bold text-danger">
          🎄 크리스마스 · 연말 데이트
        </span>
        <h1 className="text-[28px] font-extrabold leading-[1.3] tracking-tight text-ink sm:text-4xl">
          크리스마스 데이트 코스
          <br />
          트리·일루미네이션 명소 모음
        </h1>
        <p className="max-w-2xl text-base leading-7 text-ink-sub">
          올해 크리스마스는 어디서 보낼까요? 동네별로 크리스마스
          트리·일루미네이션·크리스마스 마켓 명소와 근처 기념일 레스토랑을
          모았어요. 마음에 드는 동네를 골라 낮엔 카페, 해 질 무렵 트리, 저녁
          식사까지 시간표로 짜 보세요.
        </p>
      </header>

      {shown.length === 0 ? (
        <p className="rounded-card bg-white p-5 text-sm text-ink-muted shadow-card">
          명소 정보를 불러오지 못했어요. 잠시 후 다시 확인해주세요.
        </p>
      ) : (
        // 동네 탭: 한 번에 한 동네만 (휴대폰에서 8개 동네가 길게 이어지지 않게). 다른 탭 내용도 HTML에는 남아 검색에 잡힌다
        <AreaTabs
          label="동네 고르기"
          tabs={shown.map((a) => ({ id: a.hotspot.id, label: a.hotspot.name }))}
        >
          {shown.map((a) => {
            const kw = a.hotspot.name.replace(/·/g, " ");
            return (
              <section
                key={a.hotspot.id}
                className="flex flex-col gap-4 rounded-card bg-white p-5 shadow-card"
              >
                <div className="flex flex-col gap-1">
                  <h2 className="text-lg font-bold text-ink">
                    🎄 {a.province.name} {kw} 크리스마스 데이트
                  </h2>
                  <p className="text-[13px] text-ink-muted">
                    블로그 후기에 &lsquo;크리스마스&rsquo;와 함께 나온
                    트리·일루미네이션·마켓 명소예요. 점등 기간은 가기 전에
                    확인해 주세요.
                  </p>
                </div>
                {a.spots.length > 0 ? (
                  <ol className="grid gap-2 sm:grid-cols-2">
                    {a.spots.map((p, i) => (
                      <PlaceRow key={p.id} place={p} index={i} />
                    ))}
                  </ol>
                ) : (
                  <p className="text-sm text-ink-muted">
                    아직 올해 후기가 쌓이지 않았어요. 아래 레스토랑으로 연말
                    데이트 코스를 짜 보세요.
                  </p>
                )}
                {a.dinner.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <h3 className="text-[15px] font-bold text-ink">
                      🍷 {kw} 크리스마스 디너 레스토랑
                    </h3>
                    <ol className="grid gap-2 sm:grid-cols-2">
                      {a.dinner.map((p, i) => (
                        <PlaceRow key={p.id} place={p} index={i} />
                      ))}
                    </ol>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/?region=${a.province.id}.${a.hotspot.id}&auto=1`}
                    className="flex h-11 items-center rounded-xl bg-brand px-4 text-sm font-bold text-white transition-colors hover:bg-brand-strong"
                  >
                    이 동네 데이트 코스 자동으로 짜기 →
                  </Link>
                  <Link
                    href={`/area/${a.province.id}/${a.hotspot.id}`}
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

      <section className="flex flex-col gap-3 rounded-card bg-white p-5 shadow-card">
        <h2 className="text-lg font-bold text-ink">
          크리스마스 데이트 코스 짜는 팁
        </h2>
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
          친구들과 만난다면{" "}
          <Link
            href="/midpoint"
            className="font-bold text-brand hover:underline"
          >
            약속 장소 중간 지점 찾기
          </Link>
          로 모이기 좋은 동네부터 정해 보세요.
        </p>
      </section>
    </main>
  );
}
