"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Place } from "@/lib/course/types";

export type MapStop = {
  key: string;
  order: number;
  place: Place;
  isAnchor: boolean;
};

type Props = {
  stops: MapStop[];
  focusedKey: string | null;
  onFocus: (key: string) => void;
  /** 현재 열린 슬롯의 추천 후보 (작은 마커로 표시) */
  candidates?: Place[];
  onCandidateClick?: (place: Place) => void;
};

const SCRIPT_ID = "naver-maps-sdk";
const DEFAULT_CENTER = { lat: 37.5665, lng: 126.978 };
const ROSE = "#e11d48";

let sdkPromise: Promise<void> | null = null;

function loadNaverSdk(clientId: string) {
  if (window.naver?.maps) return Promise.resolve();
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise<void>((resolve, reject) => {
    window.navermap_authFailure = () => reject(new Error("네이버 지도 인증 실패: Client ID와 서비스 URL 등록을 확인하세요"));

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${clientId}`;
    script.onload = () => resolve();
    script.onerror = () => {
      sdkPromise = null;
      reject(new Error("네이버 지도 SDK 로드 실패"));
    };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function numberMarkerHtml(order: number, isAnchor: boolean, focused: boolean) {
  const size = isAnchor ? 34 : 28;
  const bg = isAnchor ? "#18181b" : ROSE;
  const ring = focused ? "box-shadow:0 0 0 4px rgba(225,29,72,.35);" : "box-shadow:0 2px 6px rgba(0,0,0,.3);";
  return `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};color:#fff;border:2px solid #fff;${ring}display:flex;align-items:center;justify-content:center;font:700 13px/1 system-ui,sans-serif;cursor:pointer">${isAnchor ? "★" : order}</div>`;
}

function infoWindowHtml(stop: MapStop) {
  const { place } = stop;
  return `<div style="padding:10px 12px;max-width:220px;font:12px/1.4 system-ui,sans-serif;color:#18181b">
    <div style="font-size:11px;font-weight:600;color:${ROSE}">${stop.isAnchor ? "★ 메인 장소" : `${stop.order}번째 코스`}</div>
    <div style="font-size:14px;font-weight:700;margin:2px 0">${escapeHtml(place.name)}</div>
    <div style="color:#71717a">${escapeHtml(place.address)}</div>
  </div>`;
}

export default function NaverMap({ stops, focusedKey, onFocus, candidates = [], onCandidateClick }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<naver.maps.Map | null>(null);
  const [error, setError] = useState<string | null>(null);
  const markersRef = useRef(new Map<string, naver.maps.Marker>());
  const infoWindowRef = useRef<naver.maps.InfoWindow | null>(null);

  const handleMarkerClick = useEffectEvent((key: string) => onFocus(key));
  const handleCandidateClick = useEffectEvent((place: Place) => onCandidateClick?.(place));

  const clientId = process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID;

  // 1) SDK 로드 + 지도 생성 (한 번)
  useEffect(() => {
    if (!clientId) return;

    let cancelled = false;
    let instance: naver.maps.Map | null = null;

    loadNaverSdk(clientId)
      .then(() => {
        if (cancelled || !containerRef.current || !window.naver) return;
        const { maps } = window.naver;
        instance = new maps.Map(containerRef.current, {
          center: new maps.LatLng(DEFAULT_CENTER.lat, DEFAULT_CENTER.lng),
          zoom: 14,
          zoomControl: true,
          zoomControlOptions: { position: maps.Position.TOP_RIGHT },
          mapDataControl: false,
        });
        infoWindowRef.current = new maps.InfoWindow({
          content: "",
          borderWidth: 0,
          backgroundColor: "#fff",
          pixelOffset: new maps.Point(0, -8),
        });
        setMap(instance);
      })
      .catch((err: Error) => !cancelled && setError(err.message));

    return () => {
      cancelled = true;
      infoWindowRef.current?.close();
      instance?.destroy();
    };
  }, [clientId]);

  // 2) 번호 마커 + 경로 폴리라인. 장소/순서가 바뀔 때만 다시 그린다 (메모 수정 등에는 반응하지 않음)
  const stopsSignature = stops.map((s) => `${s.key}:${s.order}:${s.isAnchor}:${s.place.lat},${s.place.lng}`).join("|");
  useEffect(() => {
    if (!map || !window.naver) return;
    const { maps } = window.naver;
    const markers = markersRef.current;

    const listeners: naver.maps.MapEventListener[] = [];
    const path: naver.maps.LatLng[] = [];

    for (const stop of stops) {
      const position = new maps.LatLng(stop.place.lat, stop.place.lng);
      path.push(position);
      const marker = new maps.Marker({
        map,
        position,
        title: stop.place.name,
        zIndex: stop.isAnchor ? 200 : 100,
        icon: { content: numberMarkerHtml(stop.order, stop.isAnchor, false), anchor: new maps.Point(stop.isAnchor ? 17 : 14, stop.isAnchor ? 17 : 14) },
      });
      listeners.push(maps.Event.addListener(marker, "click", () => handleMarkerClick(stop.key)));
      markers.set(stop.key, marker);
    }

    const polyline =
      path.length > 1
        ? new maps.Polyline({
            map,
            path,
            strokeColor: ROSE,
            strokeWeight: 4,
            strokeOpacity: 0.8,
            strokeStyle: "shortdash",
            strokeLineCap: "round",
            endIcon: maps.PointingIcon.OPEN_ARROW,
            endIconSize: 14,
          })
        : null;

    if (path.length === 1) {
      map.panTo(path[0]);
    } else if (path.length > 1) {
      const bounds = new maps.LatLngBounds(path[0], path[0]);
      path.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, { top: 60, right: 40, bottom: 40, left: 40 });
    }

    return () => {
      maps.Event.removeListener(listeners);
      markers.forEach((m) => m.setMap(null));
      markers.clear();
      polyline?.setMap(null);
    };
    // stopsSignature가 stops의 지도 관련 내용을 대표한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, stopsSignature]);

  // 3) 포커스된 장소로 부드럽게 이동 + 인포윈도우
  useEffect(() => {
    const infoWindow = infoWindowRef.current;
    if (!map || !window.naver || !infoWindow) return;
    const { maps } = window.naver;

    markersRef.current.forEach((marker, key) => {
      const stop = stops.find((s) => s.key === key);
      if (!stop) return;
      const size = stop.isAnchor ? 17 : 14;
      // 포커스 링 갱신을 위해 아이콘을 다시 그린다
      marker.setIcon({
        content: numberMarkerHtml(stop.order, stop.isAnchor, key === focusedKey),
        anchor: new maps.Point(size, size),
      });
    });

    const stop = stops.find((s) => s.key === focusedKey);
    const marker = focusedKey ? markersRef.current.get(focusedKey) : undefined;
    if (!stop || !marker) {
      infoWindow.close();
      return;
    }
    map.panTo(marker.getPosition(), { duration: 400, easing: "easeOutCubic" });
    infoWindow.setContent(infoWindowHtml(stop));
    infoWindow.open(map, marker);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, focusedKey, stopsSignature]);

  // 4) 추천 후보 마커
  const candidatesSignature = candidates.map((c) => c.id).join("|");
  useEffect(() => {
    if (!map || !window.naver || candidates.length === 0) return;
    const { maps } = window.naver;

    const listeners: naver.maps.MapEventListener[] = [];
    const markers = candidates.map((place) => {
      const marker = new maps.Marker({
        map,
        position: new maps.LatLng(place.lat, place.lng),
        title: place.name,
        zIndex: 50,
        icon: {
          content: `<div title="${escapeHtml(place.name)}" style="width:14px;height:14px;border-radius:9999px;background:#fff;border:3px solid ${ROSE};box-shadow:0 1px 3px rgba(0,0,0,.3);cursor:pointer"></div>`,
          anchor: new maps.Point(7, 7),
        },
      });
      listeners.push(maps.Event.addListener(marker, "click", () => handleCandidateClick(place)));
      return marker;
    });

    return () => {
      maps.Event.removeListener(listeners);
      markers.forEach((m) => m.setMap(null));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, candidatesSignature]);

  return (
    <div className="relative h-72 w-full overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100 sm:h-96 dark:border-zinc-800 dark:bg-zinc-900">
      <div ref={containerRef} className="h-full w-full" />
      {(error || !clientId) && (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-xs text-red-500">
          {error ?? "NEXT_PUBLIC_NAVER_MAP_CLIENT_ID가 설정되지 않았습니다"}
        </p>
      )}
    </div>
  );
}
