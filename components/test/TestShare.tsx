"use client";

import { useEffect, useState } from "react";
import { logEvent } from "@/lib/analytics";
import { findDateType, type DateTypeId } from "@/lib/date-test";
import { KAKAO_JS_KEY, loadKakaoSdk, shareCourseToKakao } from "@/lib/kakao-share";

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/** 테스트 결과 공유: 카카오톡(결과 보기 + 나도 테스트하기) · 링크 · 인스타 스토리용 사진 */
export default function TestShare({ typeId, siteUrl }: { typeId: DateTypeId; siteUrl: string }) {
  const type = findDateType(typeId)!;
  const base = siteUrl.replace(/\/+$/, "");
  // 공유받은 사람이 들어오면 "친구의 결과예요 · 나도 해 보기"를 띄우려고 표시를 붙인다
  const resultUrl = `${base}/test/${type.id}?from=share`;
  const [kakao, setKakao] = useState<KakaoSdk | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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

  function flash(text: string) {
    setToast(text);
    setTimeout(() => setToast(null), 2400);
  }

  const shareTitle = `나는 ${type.emoji} ${type.name}! 너의 데이트 유형은?`;

  function shareKakao() {
    if (!kakao) return;
    logEvent("test_share", { type: type.id, via: "kakao" });
    try {
      shareCourseToKakao(kakao, {
        title: shareTitle,
        description: `${type.tagline} · 1분 데이트 유형 테스트하고 딱 맞는 데이트 코스 받기`,
        url: resultUrl,
        imageUrl: `${base}/og?test=${type.id}`,
        buttons: [
          { title: "결과 보기", url: resultUrl },
          { title: "나도 테스트하기", url: `${base}/test` },
        ],
      });
    } catch {
      flash("카카오톡 공유를 열지 못했어요. 링크 복사로 보내 주세요");
    }
  }

  async function shareLink() {
    logEvent("test_share", { type: type.id, via: "link" });
    if (navigator.share && isMobile()) {
      try {
        await navigator.share({ title: shareTitle, text: `${shareTitle}\n1분 테스트 👉`, url: resultUrl });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${shareTitle}\n1분 테스트 👉 ${resultUrl}`);
      flash("결과 링크를 복사했어요. 단톡방이나 SNS에 붙여넣어 보세요!");
    } catch {
      window.prompt("아래 링크를 복사해 보내세요", resultUrl);
    }
  }

  async function saveImage() {
    if (saving) return;
    setSaving(true);
    logEvent("test_share", { type: type.id, via: "image" });
    try {
      // v: 그림 모양을 바꿀 때마다 올린다 (같은 주소면 CDN이 예전 그림을 최대 7일 보여 준다)
      const res = await fetch(`/og?test=${type.id}&format=story&v=2`);
      if (!res.ok) throw new Error("image");
      const blob = await res.blob();
      const file = new File([blob], `데이트유형-${type.name}.png`, { type: "image/png" });
      if (isMobile() && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: shareTitle });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
        }
      }
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
      flash("결과 카드를 저장했어요. 인스타 스토리에 올려 보세요!");
    } catch {
      flash("사진을 만들지 못했어요. 잠시 후 다시 시도해 주세요");
    } finally {
      setSaving(false);
    }
  }

  const btn = "flex h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl text-[15px] font-bold transition-opacity hover:opacity-90 disabled:opacity-50";

  return (
    <div className="relative flex flex-col gap-2">
      {toast && (
        <p role="status" className="absolute -top-11 left-1/2 z-10 w-max max-w-[90vw] -translate-x-1/2 rounded-xl bg-ink/90 px-3 py-2 text-center text-xs font-medium text-white">
          {toast}
        </p>
      )}
      <div className="flex gap-2">
        {KAKAO_JS_KEY && (
          <button type="button" onClick={shareKakao} disabled={!kakao} className={`${btn} bg-[#FEE500] text-[#191919]`}>
            카카오톡 공유
          </button>
        )}
        <button type="button" onClick={shareLink} className={`${btn} bg-surface text-ink-sub`}>
          링크 복사
        </button>
      </div>
      {/* 세로로 쌓이는 줄이라 flex-1을 빼고 높이를 고정 (flex-1이면 높이가 0으로 줄어든다) */}
      <button
        type="button"
        onClick={saveImage}
        disabled={saving}
        className="flex h-12 w-full items-center justify-center gap-1.5 rounded-2xl bg-ink text-[15px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {saving ? "결과 카드 만드는 중…" : "📸 인스타 스토리용 결과 카드 저장"}
      </button>
    </div>
  );
}
