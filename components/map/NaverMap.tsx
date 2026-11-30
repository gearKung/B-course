"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { LatLng, Place } from "@/lib/course/types";
import { loadNaverSdk } from "@/lib/naver-sdk";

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
  /** 장소가 없을 때 보여줄 중심 (지역 선택 등) */
  center?: LatLng;
  /** 컨테이너 높이/모서리 등 */
  className?: string;
  /** 작은 지도(모달 등)용 작은 확대/축소 버튼 */
  compact?: boolean;
  /** 장소들을 순서대로 잇는 선. 코스엔 켜고, 순서가 없는 점들(중간 지점 찾기의 출발지)엔 끈다 */
  showRoute?: boolean;
};

const DEFAULT_CENTER = { lat: 37.5665, lng: 126.978 };
const BRAND = "#3182F6";
const INK = "#191F28";

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function numberMarkerHtml(order: number, isAnchor: boolean, focused: boolean) {
  const size = isAnchor ? 34 : 28;
  const bg = isAnchor ? INK : BRAND;
  const ring = focused ? "box-shadow:0 0 0 5px rgba(49,130,246,.3);" : "box-shadow:0 2px 8px rgba(0,0,0,.2);";
  return `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};color:#fff;border:2.5px solid #fff;${ring}display:flex;align-items:center;justify-content:center;font:700 13px/1 Pretendard,system-ui,sans-serif;cursor:pointer">${order}</div>`;
}

function infoWindowHtml(stop: MapStop) {
  const { place } = stop;
  return `<div style="padding:12px 14px;max-width:240px;font:13px/1.45 Pretendard,system-ui,sans-serif;color:${INK};border-radius:14px">
    <div style="font-size:11px;font-weight:700;color:${BRAND}">${stop.isAnchor ? "메인 장소" : `${stop.order}번째 코스`}</div>
    <div style="font-size:15px;font-weight:700;margin:2px 0">${escapeHtml(place.name)}</div>
    <div style="color:#8B95A1;font-size:12px">${escapeHtml(place.address)}</div>
  </div>`;
}

export default function NaverMap({
  stops,
  focusedKey,
  onFocus,
  candidates = [],
  onCandidateClick,
  center,
  className = "h-80 sm:h-[420px]",
  compact = false,
  showRoute = true,
}: Props) {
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
          zoomControlOptions: { position: maps.Position.TOP_RIGHT, style: compact ? maps.ZoomControlStyle.SMALL : maps.ZoomControlStyle.LARGE },
          mapDataControl: false,
        });
        infoWindowRef.current = new maps.InfoWindow({
          content: "",
          borderWidth: 0,
          backgroundColor: "#fff",
          anchorColor: "#fff",
          pixelOffset: new maps.Point(0, -10),
        });
        setMap(instance);
      })
      .catch((err: Error) => !cancelled && setError(err.message));

    return () => {
      cancelled = true;
      // 지도 SDK가 제대로 안 떴을 때(열쇠가 허용되지 않은 주소 등) 정리하다 오류가 나도 화면 전체가 깨지지 않게
      try {
        infoWindowRef.current?.close();
        instance?.destroy();
      } catch {
        // 무시
      }
    };
  }, [clientId, compact]);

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
      showRoute && path.length > 1
        ? new maps.Polyline({
            map,
            path,
            strokeColor: BRAND,
            strokeWeight: 5,
            strokeOpacity: 0.85,
            strokeStyle: "solid",
            strokeLineCap: "round",
            endIcon: maps.PointingIcon.OPEN_ARROW,
            endIconSize: 14,
          })
        : null;

    try {
      if (path.length === 1) {
        map.panTo(path[0]);
      } else if (path.length > 1) {
        const bounds = new maps.LatLngBounds(path[0], path[0]);
        path.forEach((p) => bounds.extend(p));
        map.fitBounds(bounds, { top: 60, right: 40, bottom: 40, left: 40 });
      } else if (center) {
        map.panTo(new maps.LatLng(center.lat, center.lng));
      }
    } catch {
      // 지도 SDK가 제대로 안 떴을 때 화면 전체가 깨지지 않게
    }

    return () => {
      try {
        maps.Event.removeListener(listeners);
        markers.forEach((m) => m.setMap(null));
        polyline?.setMap(null);
      } catch {
        // 무시
      }
      markers.clear();
    };
    // stopsSignature가 stops의 지도 관련 내용을 대표한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, stopsSignature, center?.lat, center?.lng]);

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
      try {
        infoWindow.close();
      } catch {
        // 무시
      }
      return;
    }
    try {
      map.panTo(marker.getPosition(), { duration: 400, easing: "easeOutCubic" });
      infoWindow.setContent(infoWindowHtml(stop));
      infoWindow.open(map, marker);
    } catch {
      // 지도 SDK 오류는 화면을 깨지 않게 무시
    }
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
          content: `<div title="${escapeHtml(place.name)}" style="width:14px;height:14px;border-radius:9999px;background:#fff;border:3px solid ${BRAND};box-shadow:0 1px 4px rgba(0,0,0,.25);cursor:pointer"></div>`,
          anchor: new maps.Point(7, 7),
        },
      });
      listeners.push(maps.Event.addListener(marker, "click", () => handleCandidateClick(place)));
      return marker;
    });
    // 후보가 하나뿐이면(상세 보기) 그 장소로 이동
    if (markers.length === 1) map.panTo(markers[0].getPosition(), { duration: 300, easing: "easeOutCubic" });

    return () => {
      maps.Event.removeListener(listeners);
      markers.forEach((m) => m.setMap(null));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, candidatesSignature]);

  return (
    // isolate: 지도 SDK 컨트롤의 높은 z-index가 헤더/모달 위로 새어 나오지 않도록 쌓임 맥락을 가둔다
    <div className={`relative isolate w-full overflow-hidden bg-surface ${className}`}>
      <div ref={containerRef} className="h-full w-full" />
      {(error || !clientId) && (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-danger">
          {error ?? "NEXT_PUBLIC_NAVER_MAP_CLIENT_ID가 설정되지 않았습니다"}
        </p>
      )}
    </div>
  );
}
