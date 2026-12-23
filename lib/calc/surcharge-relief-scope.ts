/**
 * 다주택 중과 가산율 완화(「소득세법」 §104⑧ · 2027~2028년 양도 · 부칙 §14② 2026.5.10.~12.31. 양도) 질문의 범위 — ⑤ 노출과 ④ 전송이 같은 술어를 쓴다.
 *
 * 폼으로는 중과가 확정되지 않는다(각 호 배제 · 위기취득 등은 엔진이 가린다). 그래서 «걸릴 수 있는» 주택에 묻고, 엔진은 가산율이 실제로 걸린
 * 주택에서만 답을 읽는다. 답하지 않으면 모름이다 — 원칙 가산율로 계산하고 완화 시 세액을 병기하므로 ⑧은 막지 않는다.
 */
import { amendment2027FormFacts } from "./amendment-2027-form-notices";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { extendedFilingDeadline, getFilingDeadline, isAllBurdenedGift } from "./filing-deadline";
import { isRetroSurchargeReliefPeriod, isSurchargeReliefPeriod, type SurchargeReliefAnswer } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";

/** 완화 대상인지 물어야 하는 자산 카드의 위치(`form.assets` 순서) */
export function surchargeReliefAssetIndexes(form: TransferFormData): number[] {
  return amendment2027FormFacts(form).flatMap(({ facts, surchargePossible }, i) =>
    surchargePossible && !facts.isUnregistered && isSurchargeReliefPeriod(facts.transferDate) ? [i] : [],
  );
}

/** 질문 카드가 2026년 양도분(부칙 §14②)인가 — 신고 시기를 함께 묻는다. */
export function asksFiledFrom2027(form: TransferFormData): boolean {
  const transferDate = toOptionalDate(form.transferDate);
  return !!transferDate && isRetroSurchargeReliefPeriod(transferDate) && surchargeReliefAssetIndexes(form).length > 0;
}

/** ④ 자산별 전송 값 — 질문이 뜨지 않는 카드에 남은 답은 싣지 않는다. 신고 시기는 신고 단위라 자산마다 같은 값이다. */
export function surchargeReliefPayload(
  form: TransferFormData,
  index: number,
): { surchargeReliefHouse?: SurchargeReliefAnswer; filedFrom2027?: SurchargeReliefAnswer } {
  if (!surchargeReliefAssetIndexes(form).includes(index)) return {};
  const house = form.assets[index]?.surchargeReliefHouse;
  return {
    ...(house ? { surchargeReliefHouse: house } : {}),
    ...(form.filedFrom2027 && asksFiledFrom2027(form) ? { filedFrom2027: form.filedFrom2027 } : {}),
  };
}

/** 2026년 귀속 양도소득의 확정신고 기간(소득세법 §110①) */
const FINAL_RETURN_2026 = { from: "2027-05-01", until: "2027-05-31" };

/**
 * ⑧ «예»인데 신고일 칸이 **기한후신고**인 경우만 막는다 — 2027년 날짜인데 예정신고기한 안도, 확정신고 기간 안도 아닐 때.
 * - 2026년 신고일은 막지 않는다: 예정신고를 마친 사람이 2027년에 확정신고하는 경우다(Q-5). 신고일을 지우게 하면 다건의 기납부세액 자동 산정
 *   (`multi-prior-filed.ts`)이 0이 되고, 2027년 날짜로 고치게 하면 무신고 가산세가 켜진다(`derivePenaltyFields`).
 * - 무신고 가산세(`filingType`)로도 막지 않는다: 예정신고 없이 확정신고한 사람도 예정신고 무신고 가산세를 계산한다.
 * - 수정신고 · 경정청구는 당초 신고를 기준으로 답한다. 주택 답이 모두 «아님»이면 신고 시기가 세액을 바꾸지 않는다.
 */
export function filedFrom2027Issue(form: TransferFormData): { field: "filedFrom2027"; message: string } | undefined {
  if (form.filedFrom2027 !== "yes" || form.amendmentMode || !form.filingDate || form.filingDate < "2027-01-01" || !asksFiledFrom2027(form)) return undefined;
  if (surchargeReliefAssetIndexes(form).every((i) => form.assets[i].surchargeReliefHouse === "no")) return undefined;
  const preliminary = getFilingDeadline(form.transferDate, isAllBurdenedGift(form.assets));
  const onTime =
    (!!preliminary && form.filingDate <= extendedFilingDeadline(preliminary)) ||
    (form.filingDate >= FINAL_RETURN_2026.from && form.filingDate <= extendedFilingDeadline(FINAL_RETURN_2026.until));
  if (onTime) return undefined;
  return {
    field: "filedFrom2027",
    message:
      `신고일(${form.filingDate})은 예정신고기한이 지났고 확정신고 기간(2027.5.1.~5.31.)도 아니어서 기한후신고입니다. 기한후신고에는 완화 가산율을 적용하지 않습니다 — ` +
      "확정신고를 할 예정이면 그 날짜를 넣거나 신고일을 비우고, 아니면 「아니오」로 답하세요. 수정신고·경정청구를 계산하는 중이면 당초 신고일을 넣거나 비우세요.",
  };
}
