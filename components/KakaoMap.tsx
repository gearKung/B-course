"use client";

import { useEffect, useRef } from "react";

type KakaoLatLng = unknown;

interface KakaoMapsNamespace {
  load: (callback: () => void) => void;
  LatLng: new (lat: number, lng: number) => KakaoLatLng;
  LatLngBounds: new () => { extend: (position: KakaoLatLng) => void };
  Map: new (
    container: HTMLElement,
    options: { center: KakaoLatLng; level: number }
  ) => { setBounds: (bounds: unknown) => void };
  Marker: new (options: { position: KakaoLatLng; map: unknown }) => unknown;
  CustomOverlay: new (options: {
    position: KakaoLatLng;
    content: string;
  }) => { setMap: (map: unknown) => void };
}

declare global {
  interface Window {
    kakao: { maps: KakaoMapsNamespace };
  }
}

type Stop = {
  name: string;
  lat: number;
  lng: number;
};

const SCRIPT_ID = "kakao-maps-sdk";

function loadKakaoSdk(appkey: string) {
  return new Promise<void>((resolve, reject) => {
    if (window.kakao?.maps) {
      resolve();
      return;
    }

    const existing = document.getElementById(SCRIPT_ID);
    if (existing) {
      existing.addEventListener("load", () => window.kakao.maps.load(() => resolve()));
      return;
    }

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${appkey}&autoload=false`;
    script.onload = () => window.kakao.maps.load(() => resolve());
    script.onerror = () => reject(new Error("카카오맵 SDK 로드 실패"));
    document.head.appendChild(script);
  });
}

export default function KakaoMap({ stops }: { stops: Stop[] }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const appkey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
    if (!appkey || !containerRef.current || stops.length === 0) return;

    let cancelled = false;

    loadKakaoSdk(appkey).then(() => {
      if (cancelled || !containerRef.current) return;

      const { kakao } = window;
      const center = new kakao.maps.LatLng(stops[0].lat, stops[0].lng);
      const map = new kakao.maps.Map(containerRef.current, { center, level: 5 });
      const bounds = new kakao.maps.LatLngBounds();

      stops.forEach((stop, i) => {
        const position = new kakao.maps.LatLng(stop.lat, stop.lng);
        bounds.extend(position);

        const marker = new kakao.maps.Marker({ position, map });
        const label = new kakao.maps.CustomOverlay({
          position,
          content: `<div style="padding:2px 6px;background:#e11d48;color:#fff;font-size:12px;border-radius:9999px;transform:translateY(-28px)">${i + 1}. ${stop.name}</div>`,
        });
        label.setMap(map);
        void marker;
      });

      map.setBounds(bounds);
    });

    return () => {
      cancelled = true;
    };
  }, [stops]);

  return (
    <div
      ref={containerRef}
      className="h-72 w-full rounded-xl border border-zinc-200 dark:border-zinc-800"
    />
  );
}
