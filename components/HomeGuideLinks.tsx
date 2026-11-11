import Link from "next/link";
import { PROVINCES } from "@/lib/course/regions";
import { GLAMPING_AREAS } from "@/lib/glamping";

/** 홈 화면에서 크게 보여줄 지역 (검색량이 많은 곳부터) */
const FEATURED_PROVINCES = ["seoul", "busan", "gyeonggi", "daegu", "incheon", "jeju", "gangwon"];

const chip =
  "inline-flex h-9 items-center rounded-full bg-surface px-3.5 text-sm font-semibold text-ink-sub transition-colors hover:bg-brand-soft hover:text-brand";

/**
 * 홈 아래 "지역별 데이트 코스 · 글램핑" 바로가기.
 * 방문자에겐 지역 가이드로 가는 길이고, 검색엔진에겐 홈에서 모든 가이드 페이지로 이어지는 링크(링크 글자 = 검색어)다.
 */
export default function HomeGuideLinks() {
  const featured = FEATURED_PROVINCES.map((id) => PROVINCES.find((p) => p.id === id)!).filter(Boolean);

  return (
    <section aria-labelledby="guide-links" className="flex flex-col gap-6 rounded-card bg-white p-5 shadow-card">
      <div className="flex flex-col gap-1">
        <h2 id="guide-links" className="text-lg font-extrabold text-ink">
          지역별 데이트 코스 · 가볼만한곳
        </h2>
        <p className="text-[13px] leading-5 text-ink-muted">
          동네마다 리뷰 많은 맛집·카페·가볼만한곳과 비 오는 날 실내 데이트 장소를 모았어요. 마음에 드는 곳으로 바로 코스를 짤 수 있어요.
        </p>
      </div>

      <div className="flex flex-col gap-4">
        {featured.map((p) => (
          <div key={p.id} className="flex flex-col gap-2">
            <Link href={`/area/${p.id}`} className="w-fit py-1.5 text-[15px] font-bold text-ink hover:text-brand">
              {p.name} 데이트 코스 →
            </Link>
            <ul className="flex flex-wrap gap-2">
              {p.hotspots.map((h) => (
                <li key={h.id}>
                  <Link href={`/area/${p.id}/${h.id}`} className={chip}>
                    {h.name.replace(/·/g, " ")} 데이트
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-1 border-t border-line-soft pt-5">
        <Link href="/christmas" className="w-fit py-1.5 text-[15px] font-bold text-ink hover:text-brand">
          🎄 크리스마스 데이트 코스 · 트리 명소 →
        </Link>
        <p className="text-[13px] text-ink-muted">명동·종로·잠실·성수 등 트리·일루미네이션 명소와 근처 기념일 레스토랑을 모았어요.</p>
      </div>

      <div className="flex flex-col gap-1 border-t border-line-soft pt-5">
        <Link href="/midpoint" className="w-fit py-1.5 text-[15px] font-bold text-ink hover:text-brand">
          📍 약속 장소 중간 지점 찾기 →
        </Link>
        <p className="text-[13px] text-ink-muted">각자 출발지를 넣으면 모두에게 공평한 약속 동네를 찾아 드려요.</p>
      </div>

      <div className="flex flex-col gap-2 border-t border-line-soft pt-5">
        <Link href="/glamping" className="w-fit py-1.5 text-[15px] font-bold text-ink hover:text-brand">
          🏕️ 경기·강원·충청 글램핑 1박 2일 →
        </Link>
        <ul className="flex flex-wrap gap-2">
          {GLAMPING_AREAS.map((a) => (
            <li key={a.id}>
              <Link href={`/glamping/${a.id}`} className={chip}>
                {a.name} 글램핑
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
