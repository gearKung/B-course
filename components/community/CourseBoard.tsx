"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import NaverPhoto from "@/components/ui/NaverPhoto";
import { badge, btn, chip, segment, segmentItem } from "@/components/ui/toss";
import { logEvent } from "@/lib/analytics";
import {
  formatViews,
  itemMeta,
  matchesWords,
  placeHits,
  SEARCH_MAX,
  searchFields,
  searchWords,
  themeOf,
  THEMES,
  timeAgo,
  type CommunityItem,
  type CommunityTheme,
} from "@/lib/community";

type Sort = "popular" | "recent";

/** 검색 결과 (url: 그 결과를 받은 검색 주소. 검색어·테마·정렬이 바뀌면 다시 받는다) */
type Found = { url: string; posts: CommunityItem[]; total: number; next: number | null; failed: boolean };

const noop = () => () => {};
/** 주소의 ?q= (검색 결과 주소를 보내거나, 코스를 봤다가 뒤로 와도 같은 검색이 보이게) */
const queryInUrl = () => (new URLSearchParams(window.location.search).get("q") ?? "").slice(0, SEARCH_MAX);

async function fetchSearch(url: string, signal?: AbortSignal): Promise<Omit<Found, "url" | "failed">> {
  const res = await fetch(url, { cache: "no-store", signal });
  if (!res.ok) throw new Error(String(res.status));
  const data = (await res.json()) as Partial<Found>;
  return { posts: data.posts ?? [], total: data.total ?? 0, next: data.next ?? null };
}

function sortItems(items: CommunityItem[], sort: Sort) {
  return items.sort((a, b) =>
    sort === "recent"
      ? (b.createdAt ?? 0) - (a.createdAt ?? 0) || b.views - a.views
      : b.views - a.views || (b.createdAt ?? 0) - (a.createdAt ?? 0) || (a.kind === "pick" ? -1 : 1),
  );
}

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

/** 목록 한 줄 (rank: 인기 순위 번호, 검색 결과에선 null). 검색 결과면 검색어가 든 장소를 같이 보여 준다 */
function Row({ item, rank, views, onOpen }: { item: CommunityItem; rank: number | null; views: number | null; onOpen: () => void }) {
  return (
    <Link href={item.href} prefetch={false} onClick={onOpen} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-soft sm:gap-4 sm:px-5">
      {rank !== null && <span className="w-6 shrink-0 text-center text-[15px] font-bold text-ink-muted tabular-nums">{rank}</span>}
      <Thumb item={item} className="h-14 w-14 shrink-0 rounded-xl text-2xl" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-bold text-ink">{item.title}</span>
        <span className="truncate text-[13px] text-ink-sub">{itemMeta(item)}</span>
        {item.hits && item.hits.length > 0 && (
          <span className="truncate text-xs font-semibold text-brand-strong">
            <span aria-hidden="true">📍 </span>
            <span className="sr-only">찾은 장소: </span>
            {item.hits.join(" · ")}
          </span>
        )}
        <span className="flex min-w-0 items-center gap-2">
          <Byline item={item} />
        </span>
      </span>
      <Views views={views} />
    </Link>
  );
}

type Live = { posts: CommunityItem[]; pickViews: Record<string, number> };

/**
 * 모두의 코스 목록: 테마로 거르고, 인기순(조회수) / 최신순으로 본다.
 * 인기순 1~3위는 사진이 큰 카드로, 그 아래는 한 줄씩.
 * 테마 코스(picks)는 페이지에 미리 들어 있고, 사람들이 올린 코스와 조회수는 화면이 뜬 뒤 /api/courses에서 그때그때 받는다
 * (페이지에 같이 넣어 두면 방금 올린 코스가 한동안 안 보이고, 페이지를 새로 만드는 동안 이동이 멈춘 것처럼 보였다)
 *
 * 검색: 코스 이름·동네·장소 이름으로 찾는다. 사람들이 올린 코스는 /api/courses/search(저장소 색인)에서, 테마 코스는 여기서 거른다.
 * 글자를 치다 잠깐(0.3초) 멈추면 찾고, 검색어는 주소(?q=)에도 남긴다. 테마·정렬은 검색 결과에도 그대로 적용된다
 */
export default function CourseBoard({ picks }: { picks: CommunityItem[] }) {
  const [theme, setTheme] = useState<CommunityTheme | "all">("all");
  const [sort, setSort] = useState<Sort>("popular");
  const [live, setLive] = useState<Live | null>(null);
  const [failed, setFailed] = useState(false);

  // 검색: typed(입력칸 글자) → 잠깐 멈추거나 엔터를 누르면 term(찾는 말). 둘 다 아직 없으면 주소의 ?q=
  const fromUrl = useSyncExternalStore(noop, queryInUrl, () => "");
  const [typed, setTyped] = useState<string | null>(null);
  const [term, setTerm] = useState<string | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [moreState, setMoreState] = useState<"idle" | "loading" | "failed">("idle");
  const inputRef = useRef<HTMLInputElement>(null);
  const query = typed ?? fromUrl;
  const active = (term ?? fromUrl).trim();
  const { words, skipped } = searchWords(active);
  const searching = words.length > 0;
  const searchUrl = searching ? `/api/courses/search?${new URLSearchParams({ q: words.join(" "), sort, ...(theme === "all" ? {} : { theme }) })}` : "";

  useEffect(() => {
    if (typed === null) return;
    const timer = setTimeout(() => setTerm(typed), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  // 주소창에도 검색어를 남긴다 (기록은 쌓지 않고 바꿔 끼운다).
  // 검색어를 치기 전엔 건드리지 않는다: 처음 그릴 때는 주소의 ?q=를 아직 못 읽어 빈칸이라, 그대로 쓰면 받은 검색 주소가 지워진다
  useEffect(() => {
    if (term === null) return;
    const q = term.trim();
    const url = new URL(window.location.href);
    if ((url.searchParams.get("q") ?? "") === q) return;
    if (q) url.searchParams.set("q", q);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
  }, [term]);

  useEffect(() => {
    if (!searchUrl) return;
    const ctrl = new AbortController();
    fetchSearch(searchUrl, ctrl.signal)
      .then((page) => {
        setFound({ url: searchUrl, ...page, failed: false });
        logEvent("community_search", { results: page.total });
      })
      .catch(() => !ctrl.signal.aborted && setFound({ url: searchUrl, posts: [], total: 0, next: null, failed: true }));
    return () => ctrl.abort();
  }, [searchUrl]);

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
  const pickItems = picks.map((p) => ({ ...p, views: live?.pickViews[p.id] ?? 0 }));
  const items: CommunityItem[] = [...(live?.posts ?? []), ...pickItems];
  // 올리기 창과 같은 테마 목록을 늘 같은 순서로 (코스가 아직 없는 테마도 보인다)
  const themes = THEMES;
  const inTheme = (i: CommunityItem) => theme === "all" || i.theme === theme;

  const list = sortItems(items.filter(inTheme), sort);
  const podium = sort === "popular" ? list.slice(0, 3) : [];
  const rest = sort === "popular" ? list.slice(3) : list;

  // 검색 결과: 사람들이 올린 코스(서버) + 테마 코스(여기서 거름). 새 결과가 오기 전엔 앞 결과를 흐리게 둔다
  const current = found && found.url === searchUrl ? found : null;
  const shown = searching ? (current ?? found) : null;
  const pending = searching && !current;
  const pickFound = searching ? pickItems.filter((p) => inTheme(p) && matchesWords(searchFields(p), words)).map((p) => ({ ...p, hits: placeHits(p.places, words) })) : [];
  const results = sortItems([...(shown && !shown.failed ? shown.posts : []), ...pickFound], sort);
  const resultCount = (current && !current.failed ? current.total : 0) + pickFound.length;
  // 결과가 없을 때 눌러 볼 동네 (테마 코스의 동네 이름 앞부분: "성수·서울숲" → "성수")
  const suggestions = [...new Set(picks.map((p) => p.area.split(/[·\s]/)[0]).filter((a) => a.length >= 2))].slice(0, 8);

  function open(item: CommunityItem, rank: number) {
    countPickView(item);
    logEvent("community_open", { kind: item.kind, theme: item.theme, rank, search: searching });
  }

  function search(text: string) {
    setTyped(text);
    setTerm(text);
    setMoreState("idle");
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    search(query);
    // 휴대폰에서 엔터(검색)를 누르면 자판을 내려 결과가 보이게
    inputRef.current?.blur();
  }

  function clear() {
    search("");
    inputRef.current?.focus();
  }

  async function more() {
    if (!current || current.next === null || moreState === "loading") return;
    const url = current.url;
    setMoreState("loading");
    try {
      const page = await fetchSearch(`${url}&offset=${current.next}`);
      // 조회수가 그새 바뀌어 순위가 밀리면 같은 코스가 또 올 수 있어 한 번만
      setFound((f) => (f && f.url === url ? { ...f, posts: [...f.posts, ...page.posts.filter((p) => !f.posts.some((x) => x.id === p.id))], total: page.total, next: page.next } : f));
      setMoreState("idle");
    } catch {
      setMoreState("failed");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form role="search" onSubmit={submit} className="relative">
        <label htmlFor="course-search" className="sr-only">
          모두의 코스 검색
        </label>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 fill-none stroke-ink-muted stroke-[2.2]">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" strokeLinecap="round" />
        </svg>
        <input
          ref={inputRef}
          id="course-search"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          maxLength={SEARCH_MAX}
          onChange={(e) => {
            setTyped(e.target.value);
            setMoreState("idle");
          }}
          placeholder="코스 이름, 동네, 장소로 찾기"
          className="h-[52px] w-full rounded-2xl bg-white pl-12 pr-12 text-base sm:text-[15px] font-semibold text-ink shadow-sm outline-none ring-brand placeholder:font-normal placeholder:text-ink-muted focus:ring-2 [&::-webkit-search-cancel-button]:appearance-none"
        />
        {query && (
          <button
            type="button"
            onClick={clear}
            aria-label="검색어 지우기"
            className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface hover:text-ink-sub"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current stroke-[2.4]">
              <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </form>
      {active && !searching && <p className="-mt-2 px-1 text-[13px] text-ink-muted">두 글자 이상 적으면 찾아 드려요.</p>}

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

      {searching && (
        <section aria-label="검색 결과" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1">
            <p role="status" className="text-[15px] text-ink-sub">
              ‘<b className="font-bold text-ink">{active}</b>’{" "}
              {pending ? (
                "찾는 중…"
              ) : (
                <>
                  검색 결과 <b className="font-bold text-brand">{resultCount.toLocaleString("ko-KR")}</b>개
                </>
              )}
            </p>
            {skipped.length > 0 && <p className="text-xs text-ink-muted">한 글자 낱말({skipped.join(", ")})은 빼고 찾았어요</p>}
          </div>
          {current?.failed && <p className="px-1 text-[13px] text-danger">사람들이 올린 코스를 검색하지 못했어요. 잠시 후 다시 찾아 주세요.</p>}

          {!pending && !current?.failed && results.length === 0 && (
            <div className="flex flex-col items-center gap-3 rounded-card bg-white px-5 py-10 text-center shadow-card">
              <span aria-hidden="true" className="text-4xl">
                🔍
              </span>
              <p className="text-[15px] font-bold text-ink">‘{active}’에 맞는 코스가 아직 없어요</p>
              <p className="text-[13px] leading-5 text-ink-muted">동네나 장소 이름처럼 짧은 말로 찾아보세요.</p>
              {theme !== "all" && (
                <button type="button" onClick={() => setTheme("all")} className={btn("weak", "sm")}>
                  모든 테마에서 찾기
                </button>
              )}
              {suggestions.length > 0 && (
                <div role="group" aria-label="이 동네로 찾아보기" className="flex max-w-xl flex-wrap justify-center gap-1.5">
                  {suggestions.map((s) => (
                    <button key={s} type="button" onClick={() => search(s)} className={chip(false)}>
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {results.length > 0 && (
            <ol aria-busy={pending} className={`flex flex-col overflow-hidden rounded-card bg-white shadow-card transition-opacity ${pending ? "opacity-50" : ""}`}>
              {results.map((item, i) => (
                <li key={item.id} className="border-b border-line-soft last:border-b-0">
                  <Row item={item} rank={null} views={item.kind === "pick" && loading ? null : item.views} onOpen={() => open(item, i + 1)} />
                </li>
              ))}
            </ol>
          )}
          {current && !current.failed && current.next !== null && (
            <button type="button" onClick={more} disabled={moreState === "loading"} className={btn("gray", "lg", "w-full bg-white shadow-sm")}>
              {moreState === "loading"
                ? "불러오는 중…"
                : moreState === "failed"
                  ? "불러오지 못했어요 · 다시 눌러 주세요"
                  : `더 보기 (${Math.max(0, current.total - current.posts.length).toLocaleString("ko-KR")}개 더)`}
            </button>
          )}
        </section>
      )}

      {!searching && loading && (
        <p role="status" className="px-1 text-[13px] text-ink-muted">
          사람들이 올린 코스와 조회수를 불러오는 중…
        </p>
      )}
      {!searching && failed && (
        <p role="status" className="px-1 text-[13px] text-danger">
          사람들이 올린 코스를 불러오지 못했어요. 잠시 후 새로고침해 주세요.
        </p>
      )}
      {!searching && list.length === 0 && <p className="rounded-card bg-white p-8 text-center text-sm text-ink-muted shadow-card">아직 이 테마로 올라온 코스가 없어요.</p>}

      {!searching && podium.length > 0 && (
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="인기 1~3위">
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

      {!searching && rest.length > 0 && (
        <ol className="flex flex-col overflow-hidden rounded-card bg-white shadow-card" start={podium.length + 1}>
          {rest.map((item, i) => {
            const rank = podium.length + i + 1;
            return (
              <li key={item.id} className="border-b border-line-soft last:border-b-0">
                <Row item={item} rank={sort === "popular" ? rank : null} views={loading ? null : item.views} onOpen={() => open(item, rank)} />
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
