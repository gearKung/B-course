import GlampingGuide, { glampingMetadata, resolveAreaOrNotFound } from "@/components/glamping/GlampingGuide";

/**
 * /glamping/gapyeong — 지역별 글램핑 1박 2일 가이드.
 * 첫 방문 때 만들고 하루 동안 그대로 보여준 뒤 다시 만든다 (ISR). lib/glamping.ts의 DAY와 같은 값.
 */
export const revalidate = 86400;

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/glamping/[area]">) {
  const { area } = await params;
  return glampingMetadata(resolveAreaOrNotFound(area));
}

export default async function Page({ params }: PageProps<"/glamping/[area]">) {
  const { area } = await params;
  return <GlampingGuide area={resolveAreaOrNotFound(area)} />;
}
