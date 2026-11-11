"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { logEvent } from "@/lib/analytics";

/** 크롬·삼성 인터넷 등이 "설치할 수 있음"을 알릴 때 주는 이벤트 (표준 타입에 아직 없다) */
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const noop = () => () => {};
/** 이미 홈 화면 앱으로 열었으면 버튼을 숨긴다 */
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
/** 아이폰·아이패드 사파리는 설치 이벤트가 없어 직접 방법을 알려 준다 */
const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);

/** 하단의 "홈 화면에 추가" 버튼. 설치할 수 있는 브라우저에서만 보인다 */
export default function InstallApp() {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [showIosHelp, setShowIosHelp] = useState(false);
  const standalone = useSyncExternalStore(noop, isStandalone, () => true);
  const ios = useSyncExternalStore(noop, isIos, () => false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // 브라우저 기본 안내 대신 버튼을 눌렀을 때 띄운다
      setPromptEvent(e as InstallPromptEvent);
    };
    const onInstalled = () => setPromptEvent(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (standalone || (!promptEvent && !ios)) return null;

  async function install() {
    if (!promptEvent) {
      setShowIosHelp((v) => !v);
      return;
    }
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    logEvent("install_app", { outcome });
    setPromptEvent(null);
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={install}
        className="flex h-10 w-fit items-center gap-2 rounded-xl bg-brand-soft px-4 text-sm font-bold text-brand transition-colors hover:bg-brand hover:text-white"
      >
        📲 홈 화면에 추가하기
      </button>
      {showIosHelp && (
        <p className="max-w-xs text-xs leading-5 text-ink-sub">
          사파리 아래쪽 <b>공유 버튼(□↑)</b>을 누르고 <b>&lsquo;홈 화면에 추가&rsquo;</b>를 고르면 앱처럼 바로 열 수 있어요.
        </p>
      )}
    </div>
  );
}
