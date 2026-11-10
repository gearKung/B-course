import type { Metadata } from "next";
import InfoPage, { InfoSection } from "@/components/InfoPage";
import { CONTACT_EMAIL, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "이용약관",
  description: `${SITE_NAME} 이용약관입니다. 장소 정보의 출처와 정확성, 이용자가 지켜야 할 점을 안내합니다.`,
  alternates: { canonical: "/terms" },
};

const UPDATED = "2026년 11월 10일";

export default function TermsPage() {
  return (
    <InfoPage title="이용약관" updated={UPDATED} intro={`${SITE_NAME}(이하 "서비스")를 이용하기 전에 아래 내용을 확인해 주세요.`}>
      <InfoSection title="1. 서비스 내용">
        <p>
          서비스는 데이트·약속·여행 코스를 짜도록 돕는 무료 서비스입니다. 장소 검색과 추천, 코스 순서·시간표 만들기, 대체 장소(Plan B) 저장, 링크 공유, 지역별 코스
          가이드와 글램핑 1박 2일 가이드를 제공합니다. 회원가입 없이 누구나 이용할 수 있습니다.
        </p>
      </InfoSection>

      <InfoSection title="2. 정보의 정확성">
        <ul>
          <li>장소 정보와 지도는 네이버 지도·검색 서비스의 공개 정보를 바탕으로 하며, 실제와 다를 수 있습니다.</li>
          <li>영업시간, 휴무, 가격, 예약 가능 여부는 서비스가 알 수 없으니 방문 전 해당 장소에 직접 확인해 주세요.</li>
          <li>이동 시간은 거리로 계산한 예상치이며 실제 교통 상황과 다를 수 있습니다.</li>
          <li>
            &lsquo;최근 한 달 후기&rsquo;, &lsquo;요즘 뜨는&rsquo;, 글램핑 시설 표시(반려견 동반·수영장 등)는 블로그 글과 검색량을 바탕으로 추정한 값이며, 광고 글이
            섞이거나 실제와 다를 수 있습니다.
          </li>
        </ul>
      </InfoSection>

      <InfoSection title="3. 이용자가 지켜야 할 점">
        <ul>
          <li>프로그램 등을 이용해 서비스에 반복적으로 대량 요청을 보내거나, 서비스 운영을 방해하는 행위를 하지 않아야 합니다.</li>
          <li>공유 링크의 코스 이름·메모에 다른 사람의 개인정보나 불쾌감을 주는 내용을 적지 않아야 합니다.</li>
          <li>서비스의 화면과 내용을 허락 없이 상업적으로 복제·배포하지 않아야 합니다.</li>
        </ul>
        <p>위 사항을 어기면 서비스 이용이 제한될 수 있습니다.</p>
      </InfoSection>

      <InfoSection title="4. 저작권">
        <p>
          서비스의 화면 구성과 글은 {SITE_NAME}에 저작권이 있습니다. 지도와 장소 정보는 © NAVER Corp.에, 장소 사진과 블로그 글은 각 원저작자에게 저작권이 있으며,
          서비스는 이를 보여주기만 합니다.
        </p>
      </InfoSection>

      <InfoSection title="5. 광고">
        <p>서비스에는 Google 애드센스 광고가 실릴 수 있으며, 광고 내용과 광고주와의 거래는 서비스가 책임지지 않습니다.</p>
      </InfoSection>

      <InfoSection title="6. 책임의 제한">
        <p>
          서비스는 무료로 제공되며, 정보의 오류나 서비스 중단, 이용자가 서비스 정보를 믿고 한 행동(방문, 예약 등)으로 생긴 손해에 대해 고의나 중대한 과실이 없는 한
          책임지지 않습니다.
        </p>
      </InfoSection>

      <InfoSection title="7. 약관의 변경과 문의">
        <p>
          약관이 바뀌면 이 페이지에 바뀐 내용과 시행일을 알립니다. 궁금한 점은 <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>로 문의해 주세요. 이 약관은{" "}
          {UPDATED}부터 적용됩니다.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
