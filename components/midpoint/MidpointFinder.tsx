"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import PlaceSearch from "@/components/course/PlaceSearch";
import NaverMap, { type MapStop } from "@/components/map/NaverMap";
import MidpointShare from "@/components/midpoint/MidpointShare";
import { CloseIcon, PlusIcon } from "@/components/ui/icons";
import Sheet from "@/components/ui/Sheet";
import { logEvent } from "@/lib/analytics";
import { formatMinutes } from "@/lib/course/geo";
import type { Place } from "@/lib/course/types";
import { card, sectionTitle } from "@/components/ui/toss";
import {
  buildMidpointUrl,
  centroid,
  findMeetingSpots,
  MAX_PEOPLE,
  MIN_PEOPLE,
  midpointLabel as labelOf,
  type MidpointPoint,
} from "@/lib/midpoint";

type Person = { id: number; place: Place | null };

type Props = {
  naverSearchEnabled: boolean;
  /** 공유받은 링크(?p=)의 출발지들. 있으면 그대로 채운 채 결과를 바로 보여준다 */
  initialPoints?: MidpointPoint[] | null;
  /** 공유 링크의 주소 (대표 도메인) */
  siteUrl: string;
};

function initialPeople(points: MidpointPoint[] | null | undefined): Person[] {
  if (!points?.length) {
    return [
      { id: 1, place: null },
      { id: 2, place: null },
    ];
  }
  return points.map((p, i) => ({ id: i + 1, place: { id: `shared-${i}`, name: p.name, lat: p.lat, lng: p.lng, category: "", address: "" } }));
}

/** 사람마다 출발지를 고르면, 모두에게 공평한 약속 동네 3곳을 추천한다 (lib/midpoint.ts) */
export default function MidpointFinder({ naverSearchEnabled, initialPoints, siteUrl }: Props) {
  const [people, setPeople] = useState<Person[]>(() => initialPeople(initialPoints));
  const [editing, setEditing] = useState<number | null>(null);
  const nextId = Math.max(...people.map((p) => p.id)) + 1;

  const chosen = people.flatMap((p, i) => (p.place ? [{ label: labelOf(i), point: p.place }] : []));
  // 후보 동네 100여 곳 계산이라 그릴 때마다 바로 계산해도 가볍다
  const spots = findMeetingSpots(chosen);
  const ready = chosen.length >= MIN_PEOPLE;
  const points: MidpointPoint[] = chosen.map(({ point: { name, lat, lng } }) => ({ name, lat, lng }));
  const shareUrl = ready ? buildMidpointUrl(siteUrl, points) : null;

  // 주소창도 지금 결과의 링크로 맞춰 둔다 (주소를 그대로 복사해 보내도 같은 결과가 보이게)
  const pathWithQuery = shareUrl ? `/midpoint${new URL(shareUrl).search}` : "/midpoint";
  useEffect(() => {
    if (`${window.location.pathname}${window.location.search}` !== pathWithQuery) window.history.replaceState(null, "", pathWithQuery);
  }, [pathWithQuery]);

  function pick(place: Place) {
    if (editing === null) return;
    const next = people.map((p) => (p.id === editing ? { ...p, place } : p));
    setPeople(next);
    setEditing(null);
    if (next.filter((p) => p.place).length >= MIN_PEOPLE) logEvent("midpoint_search", { people: next.filter((p) => p.place).length });
  }

  // 지도: 사람 출발지 = 번호 핀, 추천 동네 = 후보 표시
  const mapStops: MapStop[] = people.flatMap((p, i) => (p.place ? [{ key: String(p.id), order: i + 1, place: p.place, isAnchor: false }] : []));
  const spotPlaces: Place[] = spots.map((s, i) => ({
    id: `spot-${s.hotspot.id}`,
    name: `${i + 1}위 ${s.hotspot.name}`,
    category: "약속 장소 추천",
    address: `${s.province.name} ${s.hotspot.name}`,
    lat: s.hotspot.lat,
    lng: s.hotspot.lng,
  }));

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <section className={card}>
          <h2 className={sectionTitle}>어디서 출발해요?</h2>
          <ol className="flex flex-col gap-2">
            {people.map((p, i) => (
              <li key={p.id} className="flex items-center gap-2">
                <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-brand px-2 text-[13px] font-extrabold text-white">{i + 1}</span>
                <button
                  type="button"
                  onClick={() => setEditing(p.id)}
                  className={`flex h-12 min-w-0 flex-1 items-center justify-between gap-2 rounded-2xl px-4 text-left text-[15px] transition-colors ${
                    p.place ? "bg-surface-soft font-bold text-ink" : "bg-surface text-ink-muted hover:bg-line-soft"
                  }`}
                >
                  <span className="truncate">
                    <span className="mr-2 text-xs font-bold text-ink-sub">{labelOf(i)}</span>
                    {/* 폭이 좁은 휴대폰(360)에선 괄호 설명까지 넣으면 끝이 잘려서 뺀다 */}
                    {p.place ? (
                      p.place.name
                    ) : (
                      <>
                        출발지 고르기<span className="max-[389px]:hidden"> (역·동네·장소)</span>
                      </>
                    )}
                  </span>
                  {p.place && <span className="shrink-0 text-xs font-semibold text-brand">바꾸기</span>}
                </button>
                {people.length > MIN_PEOPLE && (
                  <button
                    type="button"
                    onClick={() => setPeople(people.filter((x) => x.id !== p.id))}
                    aria-label={`${labelOf(i)} 빼기`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:text-danger"
                  >
                    <CloseIcon className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ol>
          {people.length < MAX_PEOPLE && (
            <button
              type="button"
              onClick={() => setPeople([...people, { id: nextId, place: null }])}
              className="flex h-11 items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-line text-sm font-bold text-ink-muted hover:border-brand hover:text-brand"
            >
              <PlusIcon className="h-4 w-4" /> 사람 추가 (최대 {MAX_PEOPLE}명)
            </button>
          )}
        </section>

        <section aria-live="polite" className={card}>
          <h2 className={sectionTitle}>모두에게 공평한 약속 장소</h2>
          {!ready ? (
            <p className="py-4 text-sm text-ink-muted">두 사람 이상 출발지를 고르면, 가장 멀리서 오는 사람도 덜 걸리는 동네를 찾아 드려요.</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {spots.map((s, i) => (
                <li key={s.hotspot.id} className="flex flex-col gap-3 rounded-2xl bg-surface-soft p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="flex items-baseline gap-2">
                      <span className="text-sm font-extrabold text-brand">{i + 1}위</span>
                      <span className="text-[17px] font-extrabold text-ink">
                        {s.province.name} {s.hotspot.name}
                      </span>
                    </span>
                    <span className="text-xs font-semibold text-ink-sub">가장 오래 걸리는 사람 약 {formatMinutes(s.worst)}</span>
                  </div>
                  {/* 공유받은 사람도 알아보게 "나/친구" 대신 출발지 이름으로 보여준다 */}
                  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-sub">
                    {chosen.map((c, j) => (
                      <li key={`${c.label}-${j}`} className="max-w-full truncate">
                        {c.point.name} <b className="font-bold text-ink">{formatMinutes(s.minutes[j])}</b>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/?region=${s.province.id}.${s.hotspot.id}&auto=1`}
                      className="flex h-10 items-center rounded-xl bg-brand px-4 text-sm font-bold text-white hover:bg-brand-strong"
                    >
                      이 동네로 코스 짜기
                    </Link>
                    <Link
                      href={`/area/${s.province.id}/${s.hotspot.id}`}
                      className="flex h-10 items-center rounded-xl bg-white px-4 text-sm font-bold text-ink-sub shadow-sm hover:text-brand"
                    >
                      맛집·카페 보기
                    </Link>
                  </div>
                </li>
              ))}
            </ol>
          )}
          {ready && shareUrl && spots[0] && (
            <MidpointShare url={shareUrl} siteUrl={siteUrl} points={points} top={`${spots[0].province.name} ${spots[0].hotspot.name}`} />
          )}
          <p className="text-xs text-ink-muted">이동 시간은 거리로 어림한 대중교통 기준 예상치예요. 실제 노선·환승에 따라 달라질 수 있어요.</p>
        </section>
      </div>

      {ready && (
        <aside aria-label="출발지와 추천 장소 지도" className="overflow-hidden rounded-card bg-white shadow-card lg:sticky lg:top-20 lg:w-[400px] lg:shrink-0">
          <NaverMap
            className="h-72 lg:h-[520px]"
            stops={mapStops}
            focusedKey={null}
            onFocus={() => {}}
            center={centroid(chosen.map((c) => c.point))}
            candidates={spotPlaces}
            showRoute={false}
          />
        </aside>
      )}

      {editing !== null && (
        <Sheet title={`${labelOf(people.findIndex((p) => p.id === editing))} 출발지`} onClose={() => setEditing(null)}>
          <PlaceSearch
            origin={null}
            keywordEnabled={naverSearchEnabled}
            actionLabel="선택"
            usedIds={new Set()}
            onSelect={pick}
            onOpenDetail={pick}
          />
        </Sheet>
      )}
    </div>
  );
}
