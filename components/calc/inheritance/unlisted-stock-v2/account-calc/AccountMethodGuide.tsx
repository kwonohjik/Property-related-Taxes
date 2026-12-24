"use client";

/** 「평가액 계산」에 없는 계정(재고·유가증권·유동부채·장부 밖 채무)의 평가 방법 안내 — 직접 입력 행용 */

import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";

export function AccountMethodGuide({ category }: { category: "asset" | "liability" }) {
  if (category === "asset") {
    return (
      <CollapsibleHintCard tone="sky" summary="재고자산·유가증권은 직접 입력합니다">
        <ul className="list-disc space-y-1 pl-4">
          <li>
            재고자산: 평가기준일에 다시 취득한다면 드는 금액으로 평가합니다. 확인되지 않으면 장부가액에 자본금과
            적립금조정명세서(을)의 유보금액을 가감한 금액입니다 (상증령 §52②1호, 서면-2016-상속증여-5455).
          </li>
          <li>유가증권: 시가 또는 상증법 §63에 따른 평가액입니다.</li>
          <li>재무상태표에 없는 자산은 「장부」 칸을 비워 두고 평가액만 넣습니다.</li>
        </ul>
      </CollapsibleHintCard>
    );
  }
  return (
    <CollapsibleHintCard tone="rose" summary="유동부채·장부에 없는 채무는 직접 입력합니다">
      <ul className="list-disc space-y-1 pl-4">
        <li>유동부채: 평가기준일 현재 지급할 의무가 확정된 금액입니다.</li>
        <li>
          장부에 없는 채무: 평가기준일 현재 법인이 갚을 의무가 확정된 채무면 「장부」 칸을 비워 두고 평가액에 채무액을
          넣습니다.
        </li>
      </ul>
    </CollapsibleHintCard>
  );
}
