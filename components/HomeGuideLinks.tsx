import Link from "next/link";
import RegionTabs from "@/components/RegionTabs";
import { isChristmasSeason } from "@/lib/christmas";
import { PROVINCES } from "@/lib/course/regions";
import { isYearEndSeason } from "@/lib/yearend";
import { card, sectionDesc, sectionTitle } from "@/components/ui/toss";

/** 홈 탭으로 보여줄 지역 (검색량이 많은 곳부터). 나머지 시·도는 맨 아래 메뉴에서 */
const FEATURED_PROVINCES = ["seoul", "busan", "gyeonggi", "incheon", "daegu", "jeju", "gangwon"];

type Feature = { href: string; title: string; desc: string };

/**
 * 홈 아래 바로가기: 다른 기능 3개(카드) + 지역별 데이트 코스(시·도 탭).
 * 방문자에겐 다음에 갈 곳이고, 검색엔진에겐 홈에서 모든 가이드 페이지로 이어지는 링크(링크 글자 = 검색어)다.
 */
export default function HomeGuideLinks() {
  const regions = FEATURED_PROVINCES.map((id) => PROVINCES.find((p) => p.id === id)!)
    .filter(Boolean)
    .map((p) => ({ id: p.id, name: p.name, spots: p.hotspots.map((h) => ({ id: h.id, name: h.name })) }));

  const features: Feature[] = [
    { href: "/courses", title: "🏆 모두의 코스", desc: "다른 사람들이 짜서 올린 코스를 많이 본 순서로 구경하기" },
    { href: "/test", title: "💘 데이트 유형 테스트", desc: "1분 만에 내 데이트 유형과 딱 맞는 코스 받기" },
    ...(isChristmasSeason()
      ? [{ href: "/christmas", title: "크리스마스 데이트 코스", desc: "트리·일루미네이션 명소와 기념일 레스토랑" }]
      : []),
    ...(isYearEndSeason() ? [{ href: "/yearend", title: "연말·새해 데이트 코스", desc: "해넘이·카운트다운·해돋이 명소와 연말 디너" }] : []),
    { href: "/midpoint", title: "약속 장소 중간 지점 찾기", desc: "각자 출발지를 넣으면 모두에게 공평한 동네를 찾아요" },
    { href: "/glamping", title: "글램핑 1박 2일 코스", desc: "경기·강원·충청 글램핑장과 장보기·볼거리까지" },
  ];

  return (
    <>
      <section aria-label="다른 기능" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {features.map((f) => (
          <Link
            key={f.href}
            href={f.href}
            className="group flex flex-col gap-1 rounded-card bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-card-hover"
          >
            <span className="text-[15px] font-extrabold text-ink group-hover:text-brand">{f.title} →</span>
            <span className={sectionDesc}>{f.desc}</span>
          </Link>
        ))}
      </section>

      <section aria-labelledby="guide-links" className={card}>
        <div className="flex flex-col gap-1">
          <h2 id="guide-links" className={sectionTitle}>
            지역별 데이트 코스 · 가볼만한곳
          </h2>
          <p className={sectionDesc}>동네마다 리뷰 많은 맛집·카페·가볼만한곳과 반나절 코스 예시를 모았어요.</p>
        </div>
        <RegionTabs regions={regions} />
      </section>
    </>
  );
}
