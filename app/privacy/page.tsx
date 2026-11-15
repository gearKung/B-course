import type { Metadata } from "next";
import InfoPage, { InfoSection } from "@/components/InfoPage";
import { CONTACT_EMAIL, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "개인정보처리방침",
  description: `${SITE_NAME}가 이용자 정보를 어떻게 다루는지 안내합니다. 회원가입 없이 이용하며, 만든 코스는 이용자 브라우저에만 저장되고, 친구 투표(30일)와 공유한 코스의 짧은 링크(1년)만 서버에 보관됩니다.`,
  alternates: { canonical: "/privacy" },
};

const UPDATED = "2026년 11월 15일";

/**
 * 개인정보처리방침. 실제 동작과 맞게 쓸 것:
 * 회원가입 없음 / 코스는 브라우저 저장소(localStorage) / 공유 링크: 짧은 링크용으로 코스 내용 1년 보관 / 호스팅 접속 기록 /
 * 과도한 요청 차단용 IP 횟수(서버 메모리, 최대 하루) / 애드센스 쿠키 / 카카오·네이버 연동
 */
export default function PrivacyPage() {
  return (
    <InfoPage
      title="개인정보처리방침"
      updated={UPDATED}
      intro={`${SITE_NAME}(이하 "서비스")는 회원가입 없이 이용하는 코스 짜기 서비스입니다. 이름·전화번호·이메일 같은 개인정보를 이용자에게 직접 받지 않으며, 서비스 이용 중 처리되는 정보와 그 목적을 아래와 같이 안내합니다.`}
    >
      <InfoSection title="1. 처리하는 정보와 목적">
        <p>
          <b>만든 코스 (이용자 기기에만 저장)</b>
          <br />
          만들던 코스와 &lsquo;내 코스&rsquo;에 저장한 코스는 이용자 브라우저의 저장 공간에만 보관되며 서비스 서버로 보내지 않습니다. 브라우저의 사이트
          데이터를 지우거나 화면에서 코스를 삭제하면 사라집니다.
        </p>
        <p>
          <b>공유 링크</b>
          <br />
          코스나 중간 지점 결과를 공유하면 링크를 짧게 만들기 위해 그 내용(장소, 메모, 시간표, 출발지 이름)이 짧은 링크 저장소(Upstash)에 저장되고, 만든 날부터
          1년 동안 보관된 뒤 자동으로 삭제됩니다. 링크를 받은 사람은 내용을 볼 수 있으므로 메모에 다른 사람의 개인정보를 적지 마세요.
        </p>
        <p>
          <b>친구 투표</b>
          <br />
          &lsquo;친구들과 투표로 정하기&rsquo;를 쓰면 투표할 코스 내용, 투표한 사람이 적은 이름(별명), 고른 장소, 투표 시각, 같은 사람의 표를 고칠 수 있게 만든
          무작위 번호가 투표 저장소(Upstash)에 저장됩니다. 투표 링크를 가진 사람은 누구나 이름과 고른 장소를 볼 수 있으니 실명 대신 별명을 써 주세요. 투표는 만든
          날부터 30일이 지나면 자동으로 삭제됩니다.
        </p>
        <p>
          <b>접속 기록</b>
          <br />
          사이트를 운영하는 호스팅 업체(Vercel) 서버에 접속 IP 주소, 브라우저 종류, 접속 시각, 요청한 페이지가 자동으로 기록됩니다. 서비스 장애 대응과 보안을 위해
          사용됩니다. 또한 과도한 반복 요청을 막기 위해 IP 주소별 요청 횟수를 서버 메모리에 최대 하루 동안만 셉니다.
        </p>
        <p>
          <b>검색어</b>
          <br />
          장소를 검색하거나 추천을 볼 때, 검색어와 지역 이름이 장소 정보를 가져오기 위해 네이버 검색 서비스로 전달됩니다. 이 과정에서 이용자를 알아볼 수 있는 정보는
          함께 보내지 않습니다.
        </p>
      </InfoSection>

      <InfoSection title="2. 외부 서비스와 쿠키">
        <p>서비스는 아래 외부 서비스를 이용하며, 각 회사의 개인정보 처리 방침이 함께 적용됩니다.</p>
        <ul>
          <li>
            <b>Google 애드센스</b>: 광고를 보여주기 위해 쿠키를 사용할 수 있습니다. Google과 협력사는 이용자의 이 사이트 및 다른 사이트 방문 기록을 바탕으로 광고를
            보여줄 수 있습니다. 맞춤 광고는{" "}
            <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer">
              Google 광고 설정
            </a>
            에서 끌 수 있으며, 자세한 내용은{" "}
            <a href="https://policies.google.com/technologies/ads" target="_blank" rel="noopener noreferrer">
              Google 광고 정책
            </a>
            에서 확인할 수 있습니다.
          </li>
          <li>
            <b>카카오</b>: &lsquo;카카오톡으로 공유&rsquo;를 누르면 카카오의 공유 기능이 열립니다.
          </li>
          <li>
            <b>네이버</b>: 지도 표시와 장소·블로그·이미지 검색에 네이버 지도 및 검색 서비스를 이용합니다.
          </li>
          <li>
            <b>기상청(공공데이터포털)</b>: 오늘 비 소식을 알려 드리기 위해 고른 지역의 중심 좌표로 날씨 예보를 조회합니다. 이용자의 실제 위치나 개인정보는 보내지
            않습니다.
          </li>
          <li>
            <b>Vercel</b>: 사이트를 운영하는 호스팅 서비스입니다. 서비스 개선을 위해 Vercel 방문 통계로 페이지 방문 수와 버튼 사용 횟수(공유·저장 등)를 집계하며, 이
            통계는 쿠키를 쓰지 않고 개인을 알아볼 수 없는 형태로만 모입니다.
          </li>
        </ul>
        <p>
          쿠키는 브라우저 설정에서 저장을 거부하거나 삭제할 수 있습니다. 다만 거부하면 일부 기능(광고, 공유 등)이 제대로 동작하지 않을 수 있습니다.
        </p>
      </InfoSection>

      <InfoSection title="3. 해외에서 처리되는 정보">
        <p>
          서비스 운영 과정에서 접속 기록과 쿠키 정보가 해외 서버에서 처리될 수 있습니다. 호스팅은 Vercel Inc.(미국), 광고는 Google LLC(미국), 친구 투표·짧은 공유 링크 저장은 Upstash Inc.(미국)가 맡고 있으며, 각 회사의
          보관 기간과 보호 조치는 해당 회사 정책을 따릅니다.
        </p>
      </InfoSection>

      <InfoSection title="4. 보관 기간과 파기">
        <p>
          친구 투표(30일 뒤 자동 삭제)와 짧은 공유 링크(1년 뒤 자동 삭제)를 빼면 서비스는 이용자의 정보를 서버에 따로 저장하지 않습니다. 호스팅 업체의 접속 기록은 해당 업체 정책에 따라 일정 기간 보관 후 삭제되며, 요청 횟수 기록은
          하루가 지나면 사라집니다. 브라우저에 저장된 코스는 이용자가 직접 지울 수 있습니다.
        </p>
      </InfoSection>

      <InfoSection title="5. 이용자의 권리">
        <p>
          이용자는 브라우저 설정에서 쿠키와 사이트 데이터를 언제든지 삭제하거나 거부할 수 있습니다. 개인정보와 관련한 열람·정정·삭제 요청이나 궁금한 점은 아래 연락처로
          문의해 주세요.
        </p>
      </InfoSection>

      <InfoSection title="6. 만 14세 미만 아동">
        <p>서비스는 만 14세 미만 아동의 개인정보를 따로 수집하지 않습니다.</p>
      </InfoSection>

      <InfoSection title="7. 개인정보 보호책임자 및 문의">
        <p>
          개인정보 보호책임자: {SITE_NAME} 운영자
          <br />
          이메일: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
        <p>
          개인정보 침해에 대한 신고나 상담은 개인정보침해신고센터(국번 없이 118,{" "}
          <a href="https://privacy.kisa.or.kr" target="_blank" rel="noopener noreferrer">
            privacy.kisa.or.kr
          </a>
          )에도 할 수 있습니다.
        </p>
      </InfoSection>

      <InfoSection title="8. 방침의 변경">
        <p>이 방침이 바뀌면 이 페이지에 바뀐 내용과 시행일을 알립니다. 이 방침은 {UPDATED}부터 적용됩니다.</p>
      </InfoSection>
    </InfoPage>
  );
}
