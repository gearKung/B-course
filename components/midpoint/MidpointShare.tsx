"use client";

import { useEffect, useState } from "react";
import { logEvent } from "@/lib/analytics";
import { keepShortUrl, useShortUrl } from "@/lib/use-short-url";
import { KAKAO_JS_KEY, loadKakaoSdk, shareCourseToKakao } from "@/lib/kakao-share";
import type { MidpointPoint } from "@/lib/midpoint";

type Props = {
  /** 지금 결과를 다시 여는 링크 (/midpoint?p=…) */
  url: string;
  siteUrl: string;
  points: MidpointPoint[];
  /** 1위 동네 이름 ("서울 이태원·한남") */
  top: string;
};

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/** 중간 지점 결과를 단톡방에 보내는 버튼: 카카오톡 공유 · 링크 복사 */
export default function MidpointShare({ url: longUrl, siteUrl, points, top }: Props) {
  // 보낼 주소는 짧은 링크(/s/…)로 (미리 만들어 두고, 아직 없으면 긴 주소)
  const shortUrl = useShortUrl(longUrl);
  const url = shortUrl ?? longUrl;
  /** 짧은 링크로 보내면 1년 보관으로 늘린다 (미리 만들어 둔 것은 2일 뒤 사라짐) */
  const keep = () => shortUrl && keepShortUrl(longUrl);
  const [toast, setToast] = useState<string | null>(null);
  const [kakao, setKakao] = useState<KakaoSdk | null>(null);

  // 클릭 즉시 공유 팝업을 띄울 수 있도록 SDK를 미리 로드
  useEffect(() => {
    if (!KAKAO_JS_KEY) return;
    let cancelled = false;
    loadKakaoSdk()
      .then((sdk) => !cancelled && setKakao(sdk))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  function flash(message: string) {
    setToast(message);
    setTimeout(() => setToast(null), 2200);
  }

  const title = `약속 장소 추천: ${top}`;
  const from = `${points.map((p) => p.name).join(" · ")} 출발`;

  function handleKakao() {
    if (!kakao) return;
    logEvent("midpoint_share_kakao", { people: points.length });
    keep();
    // 공유 링크와 같은 ?p= 로 미리보기 이미지를 만든다 (app/og/route.tsx)
    // 미리보기 이미지는 결과 내용이 담긴 긴 주소(?p=)로 만든다
    const imageUrl = `${siteUrl.replace(/\/+$/, "")}/og${new URL(longUrl).search}`;
    try {
      shareCourseToKakao(kakao, { title, description: `${from} · 사람마다 걸리는 시간과 2·3위도 확인해 보세요`, url, imageUrl, buttonTitle: "결과 보기" });
    } catch {
      flash("카카오톡 공유를 열지 못했어요. 링크 복사로 공유해주세요");
    }
  }

  async function handleLink() {
    logEvent("midpoint_share_link", { people: points.length });
    keep();
    if (navigator.share && isMobile()) {
      try {
        await navigator.share({ title, text: `${title}\n${from}`, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      flash("링크를 복사했어요. 단톡방에 붙여넣어 보내세요!");
    } catch {
      window.prompt("아래 링크를 복사해 공유하세요", url);
    }
  }

  const base = "flex h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl text-[15px] font-bold transition-opacity hover:opacity-90 disabled:opacity-40";

  return (
    <div className="relative flex flex-col gap-2 border-t border-line-soft pt-4">
      <p className="text-sm font-bold text-ink">친구들에게 결과 보내기</p>
      {toast && (
        <p role="status" className="absolute -top-10 left-1/2 z-10 w-max max-w-[90vw] -translate-x-1/2 rounded-xl bg-ink/90 px-3 py-2 text-center text-xs font-medium text-white">
          {toast}
        </p>
      )}
      <div className="flex gap-2">
        {KAKAO_JS_KEY && (
          <button type="button" onClick={handleKakao} disabled={!kakao} className={`${base} bg-[#FEE500] text-[#191919]`}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 shrink-0 fill-current">
              <path d="M12 3C6.48 3 2 6.58 2 11c0 2.85 1.86 5.35 4.66 6.77l-.95 3.49c-.08.31.27.56.54.38l4.16-2.76c.52.07 1.05.12 1.59.12 5.52 0 10-3.58 10-8S17.52 3 12 3z" />
            </svg>
            카카오톡으로 보내기
          </button>
        )}
        <button type="button" onClick={handleLink} className={`${base} bg-surface text-ink-sub`}>
          링크 복사
        </button>
      </div>
    </div>
  );
}
