"use client";

import { useState } from "react";
import { SEOUL_AREAS } from "@/lib/seoul-areas";
import KakaoMap from "@/components/KakaoMap";

const MOODS = [
  { id: "couple", label: "연인" },
  { id: "friend", label: "친구" },
  { id: "team", label: "회식" },
  { id: "etc", label: "기타 모임" },
];

type Stop = {
  category: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  url: string;
  distance: number;
};

export default function Home() {
  const [area, setArea] = useState(SEOUL_AREAS[0].name);
  const [planned, setPlanned] = useState("");
  const [mood, setMood] = useState(MOODS[0].id);
  const [stops, setStops] = useState<Stop[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    setLoading(true);
    setError(null);
    setStops(null);

    try {
      const res = await fetch("/api/course", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ area, mood }),
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error ?? "코스를 불러오지 못했습니다");
      }

      setStops(data.stops);
    } catch (err) {
      setError(err instanceof Error ? err.message : "코스를 불러오지 못했습니다");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-gradient-to-b from-rose-50 via-white to-white dark:from-zinc-950 dark:via-black dark:to-black">
      <header className="mx-auto w-full max-w-3xl px-6 pt-10">
        <span className="text-lg font-bold tracking-tight text-rose-600 dark:text-rose-400">
          bcourse
        </span>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center gap-10 px-6 py-14">
        <div className="flex flex-col items-center gap-3 text-center">
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-zinc-900 sm:text-4xl dark:text-zinc-50">
            연말 약속, 코스까지
            <br />
            순식간에 정해드려요
          </h1>
          <p className="max-w-md text-base leading-7 text-zinc-500 dark:text-zinc-400">
            예약 꽉 찬 연말, 하나만 정해도 나머지 코스를 바로 추천해드려요.
            서울 지역으로 빠르게 시작해보세요.
          </p>
        </div>

        <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                지역
              </label>
              <select
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-rose-400 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              >
                {SEOUL_AREAS.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                이미 정한 일정 (선택)
              </label>
              <input
                value={planned}
                onChange={(e) => setPlanned(e.target.value)}
                placeholder="예: 저녁 식사만 예약했어요"
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-rose-400 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              />
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                분위기
              </label>
              <div className="flex flex-wrap gap-2">
                {MOODS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMood(m.id)}
                    className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
                      mood === m.id
                        ? "border-rose-500 bg-rose-500 text-white"
                        : "border-zinc-300 text-zinc-600 hover:border-rose-300 dark:border-zinc-700 dark:text-zinc-300"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading}
              className="mt-2 rounded-lg bg-zinc-900 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {loading ? "코스 찾는 중..." : "코스 추천받기"}
            </button>
            {error && (
              <p className="text-center text-xs text-red-500">{error}</p>
            )}
          </div>
        </div>

        {stops && stops.length > 0 && (
          <div className="flex w-full max-w-md flex-col gap-4">
            <KakaoMap stops={stops} />
            <ol className="flex flex-col gap-2">
              {stops.map((stop, i) => (
                <li
                  key={stop.name}
                  className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-500 text-xs font-bold text-white">
                    {i + 1}
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-medium text-rose-500">
                      {stop.category}
                    </span>
                    <a
                      href={stop.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-semibold text-zinc-900 hover:underline dark:text-zinc-100"
                    >
                      {stop.name}
                    </a>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      {stop.address}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
      </main>
    </div>
  );
}
