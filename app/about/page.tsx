import type { Metadata } from "next";
import Link from "next/link";
import InfoPage, { InfoSection } from "@/components/InfoPage";
import { CONTACT_EMAIL, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "서비스 소개 · 문의",
  description: `${SITE_NAME}는 데이트·친구 약속·여행 코스를 한 번에 짜는 서비스입니다. 추천 기준과 정보 출처, 문의 방법을 안내합니다.`,
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <InfoPage
      title="서비스 소개 · 문의"
      intro={`${SITE_NAME}는 "어디 가지?"를 빨리 정하도록 돕는 코스 짜기 서비스입니다. 가고 싶은 곳 하나만 정하면, 그 앞뒤로 갈 곳과 시간표, 막혔을 때 바로 갈 대체 장소까지 한 번에 묶어 드려요.`}
    >
      <InfoSection title="할 수 있는 것">
        <ul>
          <li>
            <b>코스 짜기</b>: 장소를 순서대로 담고, 두 장소 사이에 갈 곳은 동선에서 덜 벗어나는 곳으로 추천받아요.
          </li>
          <li>
            <b>시간표</b>: 시작 시각을 정하면 머무는 시간과 이동 시간을 더해 시간표를 짜요. 숙소를 넣으면 1박 2일 일정이 돼요.
          </li>
          <li>
            <b>Plan B</b>: 웨이팅이 길거나 만석일 때 바로 바꿔 갈 대체 장소를 2~3곳 저장해 둘 수 있어요.
          </li>
          <li>
            <b>공유</b>: 링크 하나나 카카오톡으로 일행에게 코스를 보내요. 받은 사람이 고쳐서 다시 보낼 수도 있어요.
          </li>
          <li>
            <b>가이드</b>: <Link href="/area/seoul">지역별 데이트 코스</Link>와 <Link href="/glamping">글램핑 1박 2일 코스</Link>를 모아 두었어요.
          </li>
        </ul>
      </InfoSection>

      <InfoSection title="장소를 추천하는 기준">
        <ul>
          <li>
            <b>인기 장소</b>: 최근 한 달 동안 네이버 블로그 후기가 많은 곳을 먼저 보여줘요. 편의점·병원 같은 생활 업종은 빼요.
          </li>
          <li>
            <b>요즘 뜨는</b>: 최근 일주일 네이버 검색량이 늘어난 메뉴·브랜드를 고르고, 그걸 실제로 파는 근처 가게를 찾아요.
          </li>
          <li>
            <b>글램핑</b>: 리뷰 많은 글램핑장을 숙소로 정하고, 가까운 볼거리·마트·카페·맛집을 묶어 1박 2일 코스를 만들어요.
          </li>
        </ul>
        <p>광고비를 받고 순위를 올려 주는 장소는 없어요.</p>
      </InfoSection>

      <InfoSection title="정보 출처">
        <p>
          장소 정보와 지도는 네이버 지도·검색 서비스, 검색량은 네이버 데이터랩을 이용해요. 영업시간·가격·예약은 바뀔 수 있으니 방문 전에 각 장소의 &lsquo;영업·웨이팅
          확인&rsquo; 링크로 확인해 주세요.
        </p>
      </InfoSection>

      <InfoSection title="문의">
        <p>
          잘못된 정보 신고, 제휴, 기능 제안은 이메일로 보내 주세요.
          <br />
          이메일: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
        <p>
          <Link href="/privacy">개인정보처리방침</Link> · <Link href="/terms">이용약관</Link>
        </p>
      </InfoSection>
    </InfoPage>
  );
}
