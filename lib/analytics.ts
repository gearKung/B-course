"use client";

import { track } from "@vercel/analytics";

/**
 * 방문자 분석(Vercel)에 "무엇을 눌렀는지" 남긴다. 페이지 방문 수는 자동으로 집계되고, 이건 그 외 행동용.
 * 개인을 알아볼 수 있는 값(코스 메모 등)은 보내지 않는다. 실패해도 사이트 동작에 영향이 없게 감싼다.
 * (버튼별 집계 화면은 Vercel 요금제에 따라 보이지 않을 수 있다)
 */
export type AnalyticsEvent =
  | "share_kakao"
  | "share_link"
  | "open_route"
  | "save_course"
  | "add_from_popular"
  | "add_place"
  | "use_plan_b"
  | "set_start_time"
  | "midpoint_search"
  | "midpoint_share_kakao"
  | "midpoint_share_link"
  | "install_app"
  | "set_course_date"
  | "community_open"
  | "community_search"
  | "community_publish"
  | "community_report"
  | "community_delete"
  | "community_login"
  | "community_share_update"
  | "community_share_on"
  | "community_share_off"
  | "my_open_saved"
  | "my_import_local"
  | "add_placeholder"
  | "photo_swipe"
  | "weather_indoor"
  | "auto_course"
  | "save_image"
  | "fill_course"
  | "poll_create"
  | "poll_share"
  | "poll_vote"
  | "poll_open_map"
  | "poll_suggest_place"
  | "test_start"
  | "test_complete"
  | "test_course"
  | "test_open_course"
  | "test_share"
  | "glamping_pick"
  | "glamping_start"
  | "glamping_filter"
  | "christmas_pick"
  | "christmas_start"
  | "yearend_pick"
  | "yearend_start"
  | "popular_guide_fallback";

export function logEvent(event: AnalyticsEvent, data?: Record<string, string | number | boolean>) {
  try {
    track(event, data);
  } catch {
    // 분석이 막혀 있어도(광고 차단기 등) 무시
  }
}
