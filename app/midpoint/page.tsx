import type { Metadata } from "next";
import Link from "next/link";
import MidpointFinder from "@/components/midpoint/MidpointFinder";
import { decodeMidpoint, findMeetingSpots, MIDPOINT_PARAM, toMidpointPeople } from "@/lib/midpoint";
import { isNaverSearchEnabled } from "@/lib/naver-local";
import { ogImage, SITE_NAME, SITE_URL } from "@/lib/site";

// "약속 장소 중간 찾기", "중간지점 찾기"는 "데이트 코스"만큼 검색된다 (네이버 데이터랩)
const TITLE = "약속 장소 중간 지점 찾기 · 다 같이 비슷하게 걸리는 동네 추천";
const DESCRIPTION =
  "각자 출발역만 넣으면 가장 멀리 사는 사람도 덜 걸리는 공평한 약속 장소를 찾아 드려요. 2~5명, 사람마다 걸리는 시간 비교와 그 동네 맛집·카페 코스까지 한 번에.";
const IMAGE = ogImage();

const BASE_METADATA: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/midpoint" },
  openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title: TITLE, description: DESCRIPTION, url: "/midpoint", images: [IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE.url] },
};

function sharedPoints(value: string | string[] | undefined) {
  return typeof value === "string" ? decodeMidpoint(value) : null;
}

/**
 * 공유받은 결과 링크(?p=)는 미리보기에 1위 동네와 출발지가 보이게 한다.
 * 링크마다 내용이 달라 검색 결과에는 올리지 않는다 (noindex, canonical은 /midpoint).
 */
export async function generateMetadata({ searchParams }: PageProps<"/midpoint">): Promise<Metadata> {
  const encoded = (await searchParams)[MIDPOINT_PARAM];
  const points = sharedPoints(encoded);
  const [top] = points ? findMeetingSpots(toMidpointPeople(points)) : [];
  if (!points || !top || typeof encoded !== "string") return BASE_METADATA;

  const title = `약속 장소 추천: ${top.province.name} ${top.hotspot.name}`;
  const description = `${points.map((p) => p.name).join(" · ")}에서 출발하는 ${points.length}명에게 가장 공평한 약속 장소예요. 사람마다 걸리는 시간과 2·3위도 확인해 보세요.`;
  const image = ogImage({ [MIDPOINT_PARAM]: encoded });
  return {
    title: { absolute: `${title} | ${SITE_NAME}` },
    description,
    alternates: { canonical: "/midpoint" },
    robots: { index: false, follow: true },
    openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title, description, url: `/midpoint?${MIDPOINT_PARAM}=${encoded}`, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

const FAQ = [
  {
    q: "중간 지점은 어떻게 정하나요?",
    a: "지도상 정가운데가 아니라, 사람들이 실제로 많이 만나는 동네(홍대, 강남, 잠실 등) 중에서 가장 오래 걸리는 사람의 이동 시간이 가장 짧은 곳을 골라요. 시간이 비슷하면 사람 사이 차이가 적은 곳을 먼저 보여줘요.",
  },
  {
    q: "이동 시간은 정확한가요?",
    a: "거리로 어림한 대중교통 기준 예상치예요. 노선과 환승에 따라 실제 시간은 달라질 수 있으니, 정한 뒤 네이버 지도 길찾기로 확인해 주세요.",
  },
  {
    q: "몇 명까지 넣을 수 있나요?",
    a: "2명부터 5명까지 넣을 수 있어요. 출발지는 역 이름, 동네 이름, 장소 이름 모두 검색돼요.",
  },
  {
    q: "약속 장소를 정한 다음엔요?",
    a: "추천된 동네에서 '이 동네로 코스 짜기'를 누르면 그 동네 맛집·카페·가볼만한곳으로 코스와 시간표가 자동으로 만들어져요. 그대로 친구들에게 투표를 보내 어디 갈지 함께 정할 수 있어요.",
  },
];

const FAQ_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

/** /midpoint — 약속 장소 중간 지점 찾기 */
export default async function MidpointPage({ searchParams }: PageProps<"/midpoint">) {
  const initialPoints = sharedPoints((await searchParams)[MIDPOINT_PARAM]);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 sm:px-6 sm:pt-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(FAQ_JSON_LD).replace(/</g, "\\u003c") }} />
      <header className="flex flex-col gap-2">
        <span className="w-fit rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">
          {initialPoints ? "친구가 보낸 약속 장소 · 출발지를 바꿔 다시 찾을 수 있어요" : "약속 장소 정하기"}
        </span>
        <h1 className="text-[24px] font-extrabold leading-snug tracking-tight text-ink sm:text-[30px]">약속 장소 중간 지점 찾기</h1>
        <p className="max-w-2xl text-[15px] leading-7 text-ink-sub">
          각자 어디서 출발하는지 넣으면, 가장 멀리서 오는 친구도 덜 걸리는 공평한 약속 장소를 찾아 드려요. 정한 동네에서 바로 맛집·카페 코스까지 짤 수 있어요.
        </p>
      </header>

      {/* 공유 링크가 바뀌면(헤더에서 새로 들어오는 등) 처음부터 다시 그린다 */}
      <MidpointFinder
        key={initialPoints ? JSON.stringify(initialPoints) : "new"}
        naverSearchEnabled={isNaverSearchEnabled()}
        initialPoints={initialPoints}
        siteUrl={SITE_URL}
      />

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
          약속 장소를 정했다면 <Link href="/" className="font-bold text-brand hover:underline">코스 만들기</Link>나{" "}
          <Link href="/area/seoul" className="font-bold text-brand hover:underline">지역별 데이트 코스</Link>도 참고해 보세요.
        </p>
      </section>
    </main>
  );
}
