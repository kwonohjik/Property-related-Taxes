/**
 * 다주택 중과 가산율 완화(「소득세법」 §104⑧ · 2027~2028년 양도) 질문의 범위 — ⑤ 노출과 ④ 전송이 같은 술어를 쓴다.
 *
 * 폼으로는 중과가 확정되지 않는다(각 호 배제 · 위기취득 등은 엔진이 가린다). 그래서 «걸릴 수 있는» 주택에 묻고, 엔진은 가산율이 실제로 걸린
 * 주택에서만 답을 읽는다. 답하지 않으면 모름이다 — 원칙 가산율로 계산하고 완화 시 세액을 병기하므로 ⑧은 막지 않는다.
 */
import { amendment2027FormFacts } from "./amendment-2027-form-notices";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { isSurchargeReliefPeriod, type SurchargeReliefAnswer } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";

/** 완화 대상인지 물어야 하는 자산 카드의 위치(`form.assets` 순서) */
export function surchargeReliefAssetIndexes(form: TransferFormData): number[] {
  return amendment2027FormFacts(form).flatMap(({ facts, surchargePossible }, i) =>
    surchargePossible && !facts.isUnregistered && isSurchargeReliefPeriod(facts.transferDate) ? [i] : [],
  );
}

/** ④ 자산별 전송 값 — 질문이 뜨지 않는 카드에 남은 답은 싣지 않는다. */
export function surchargeReliefPayload(form: TransferFormData, index: number): SurchargeReliefAnswer | undefined {
  const answer = form.assets[index]?.surchargeReliefHouse;
  return answer && surchargeReliefAssetIndexes(form).includes(index) ? answer : undefined;
}
