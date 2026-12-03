"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import NaverPhoto from "@/components/ui/NaverPhoto";
import { badge, chip, segment, segmentItem } from "@/components/ui/toss";
import { logEvent } from "@/lib/analytics";
import { formatViews, itemMeta, themeOf, THEMES, timeAgo, type CommunityItem, type CommunityTheme } from "@/lib/community";

type Sort = "popular" | "recent";

/** 테마 코스(pick)는 누를 때 조회수를 센다 (올린 코스는 상세 화면이 뜰 때 센다) */
function countPickView(item: CommunityItem) {
  if (item.kind !== "pick") return;
  try {
    void fetch(`/api/courses/${item.id}/view`, { method: "POST", keepalive: true });
  } catch {
    // 못 세도 이동은 된다
  }
}

export function Thumb({ item, className }: { item: CommunityItem; className: string }) {
  const theme = themeOf(item.theme);
  return <NaverPhoto photo={item.cover} alt={item.title} fallback={theme.emoji} className={className} />;
}

export function Views({ views }: { views: number | null }) {
  if (views === null) return null;
  return (
    <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-ink-muted">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-none stroke-current stroke-2">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      <span className="sr-only">조회</span>
      {formatViews(views)}
    </span>
  );
}

function Byline({ item }: { item: CommunityItem }) {
  return item.kind === "pick" ? (
    <span className={badge("blue", "py-0.5 text-[11px]")}>B - Course 추천</span>
  ) : (
    <span className="flex min-w-0 items-center gap-1.5 text-xs text-ink-muted">
      {/* 로그인한 사람이 올린 코스 (서버가 로그인 쿠키로 확인해 mine을 붙여 준다) */}
      {item.mine && <span className={badge("green", "shrink-0 py-0.5 text-[11px]")}>내 코스</span>}
      <span className="truncate">
        <b className="font-semibold text-ink-sub">{item.nickname ?? "익명"}</b>
        {item.createdAt ? ` · ${timeAgo(item.createdAt)}` : ""}
      </span>
    </span>
  );
}

type Live = { posts: CommunityItem[]; pickViews: Record<string, number> };

/**
 * 모두의 코스 목록: 테마로 거르고, 인기순(조회수) / 최신순으로 본다.
 * 인기순 1~3위는 사진이 큰 카드로, 그 아래는 한 줄씩.
 * 테마 코스(picks)는 페이지에 미리 들어 있고, 사람들이 올린 코스와 조회수는 화면이 뜬 뒤 /api/courses에서 그때그때 받는다
 * (페이지에 같이 넣어 두면 방금 올린 코스가 한동안 안 보이고, 페이지를 새로 만드는 동안 이동이 멈춘 것처럼 보였다)
 */
export default function CourseBoard({ picks }: { picks: CommunityItem[] }) {
  const [theme, setTheme] = useState<CommunityTheme | "all">("all");
  const [sort, setSort] = useState<Sort>("popular");
  const [live, setLive] = useState<Live | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const ids = picks.map((p) => p.id).join(",");
    fetch(`/api/courses?picks=${encodeURIComponent(ids)}`, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<Live>) : Promise.reject(new Error(String(res.status)))))
      .then((data) => !cancelled && setLive({ posts: data.posts ?? [], pickViews: data.pickViews ?? {} }))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [picks]);

  const loading = !live && !failed;
  const items: CommunityItem[] = [...(live?.posts ?? []), ...picks.map((p) => ({ ...p, views: live?.pickViews[p.id] ?? 0 }))];
  // 올리기 창과 같은 테마 목록을 늘 같은 순서로 (코스가 아직 없는 테마도 보인다)
  const themes = THEMES;

  const list = items
    .filter((i) => theme === "all" || i.theme === theme)
    .sort((a, b) =>
      sort === "recent"
        ? (b.createdAt ?? 0) - (a.createdAt ?? 0) || b.views - a.views
        : b.views - a.views || (b.createdAt ?? 0) - (a.createdAt ?? 0) || (a.kind === "pick" ? -1 : 1),
    );
  const podium = sort === "popular" ? list.slice(0, 3) : [];
  const rest = sort === "popular" ? list.slice(3) : list;

  function open(item: CommunityItem, rank: number) {
    countPickView(item);
    logEvent("community_open", { kind: item.kind, theme: item.theme, rank });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label="테마로 거르기" className="scrollbar-none -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          <button type="button" aria-pressed={theme === "all"} onClick={() => setTheme("all")} className={chip(theme === "all", theme === "all" ? "" : "bg-white shadow-sm")}>
            전체
          </button>
          {themes.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={theme === t.id}
              onClick={() => setTheme(t.id)}
              className={chip(theme === t.id, theme === t.id ? "" : "bg-white shadow-sm")}
            >
              {t.emoji} {t.label}
            </button>
          ))}
        </div>
        <div role="radiogroup" aria-label="정렬" className={`${segment} w-fit shrink-0 bg-white shadow-sm`}>
          {(
            [
              ["popular", "인기순"],
              ["recent", "최신순"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={sort === id} onClick={() => setSort(id)} className={segmentItem(sort === id, sort === id ? "bg-surface shadow-none" : "")}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <p role="status" className="px-1 text-[13px] text-ink-muted">
          사람들이 올린 코스와 조회수를 불러오는 중…
        </p>
      )}
      {failed && (
        <p role="status" className="px-1 text-[13px] text-danger">
          사람들이 올린 코스를 불러오지 못했어요. 잠시 후 새로고침해 주세요.
        </p>
      )}
      {list.length === 0 && <p className="rounded-card bg-white p-8 text-center text-sm text-ink-muted shadow-card">아직 이 테마로 올라온 코스가 없어요.</p>}

      {podium.length > 0 && (
        <ol className="grid gap-3 sm:grid-cols-3" aria-label="인기 1~3위">
          {podium.map((item, i) => (
            <li key={item.id}>
              <Link
                href={item.href}
                prefetch={false}
                onClick={() => open(item, i + 1)}
                className="group flex h-full flex-col overflow-hidden rounded-card bg-white shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover"
              >
                <span className="relative">
                  <Thumb item={item} className="aspect-[16/9] w-full text-5xl" />
                  <span
                    className={`absolute left-3 top-3 flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-extrabold text-white shadow-sm ${
                      i === 0 ? "bg-brand" : "bg-ink/80"
                    }`}
                  >
                    {i + 1}위
                  </span>
                </span>
                <span className="flex flex-1 flex-col gap-1.5 p-4">
                  <span className="flex items-center justify-between gap-2">
                    <Byline item={item} />
                    <Views views={loading ? null : item.views} />
                  </span>
                  <span className="line-clamp-2 text-[17px] font-bold leading-snug text-ink group-hover:text-brand">{item.title}</span>
                  <span className="text-[13px] text-ink-sub">{itemMeta(item)}</span>
                  {item.places.length > 0 && <span className="line-clamp-1 text-xs text-ink-muted">{item.places.join(" → ")}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}

      {rest.length > 0 && (
        <ol className="flex flex-col overflow-hidden rounded-card bg-white shadow-card" start={podium.length + 1}>
          {rest.map((item, i) => {
            const rank = podium.length + i + 1;
            return (
              <li key={item.id} className="border-b border-line-soft last:border-b-0">
                <Link href={item.href} prefetch={false} onClick={() => open(item, rank)} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-soft sm:gap-4 sm:px-5">
                  {sort === "popular" && <span className="w-6 shrink-0 text-center text-[15px] font-bold text-ink-muted tabular-nums">{rank}</span>}
                  <Thumb item={item} className="h-14 w-14 shrink-0 rounded-xl text-2xl" />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[15px] font-bold text-ink">{item.title}</span>
                    <span className="truncate text-[13px] text-ink-sub">{itemMeta(item)}</span>
                    <span className="flex min-w-0 items-center gap-2">
                      <Byline item={item} />
                    </span>
                  </span>
                  <Views views={loading ? null : item.views} />
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
