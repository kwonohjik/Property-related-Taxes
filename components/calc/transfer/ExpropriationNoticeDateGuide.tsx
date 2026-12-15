"use client";

import { CollapsibleHintCard, type HintCardTone } from "@/components/calc/shared/CollapsibleHintCard";

/**
 * 「사업인정고시일」 칸에 넣을 날짜 안내 — 집행기준 104의3-168의14-30·31·32·34·37·38.
 *
 * 같은 고시일을 두 화면이 쓴다: ② 양도정보 「공익수용」 카드(`ExpropriationBlock` — §77 감면·영 §168의14③3호 공용)와
 * 보유 상황 「무조건 사업용 판정」의 공익사업 토글(`UnconditionalExemptionSection`). 문구가 갈리지 않게 이 컴포넌트 하나를 둘이 쓴다.
 * 세액 계산은 바꾸지 않는다 — 어느 날을 입력해야 하는지만 알린다.
 */
export function ExpropriationNoticeDateGuide({ tone }: { tone: HintCardTone }) {
  return (
    <CollapsibleHintCard tone={tone} summary="어느 날을 사업인정고시일로 넣나요 (집행기준 104의3-168의14-30~38)">
      <ul className="list-disc space-y-1 pl-4" data-testid="expr-notice-date-guide">
        <li>국토교통부장관이 사업시행자·사업의 종류·사업지역·수용 또는 사용할 토지의 세목을 관보에 고시한 날입니다(-30).</li>
        <li>
          사업인정 없이 공익사업에 필요한 토지 전부를 협의매수한 경우에는 보상계획 공고일(공고를 생략했으면 토지 소유자에게
          보상계획을 통지한 날)을 넣습니다(-31).
        </li>
        <li>
          협의매수된 뒤에 사업인정고시가 났다면 협의매수일이 아니라 그 사업인정고시일을 넣습니다 — 양도일보다 늦은 날이어도
          그대로 입력합니다(-32).
        </li>
        <li>사업시행기간 연장으로 변경고시가 났어도 당초 고시일을 넣습니다(-34).</li>
        <li>
          「택지개발촉진법」 사업은 2007.7.20.까지는 개발계획 승인·고시일, 2007.7.21.부터는 예정지구 지정·고시일입니다(-37).
          판정 사례(-38): 예정지구 지정·고시(2006.11.1.) 뒤 「공공기관 지방이전에 따른 혁신도시 건설 및 지원에 관한
          특별법」으로 예정지구 지정·고시(2007.4.1.)된 경우는 2007.4.1. · 개발계획 승인·고시(2006.7.21.) 뒤 같은 법으로
          예정지구 지정·고시(2007.4.1.)된 경우는 2006.7.21.
        </li>
      </ul>
    </CollapsibleHintCard>
  );
}
