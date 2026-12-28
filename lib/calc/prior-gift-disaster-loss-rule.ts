/**
 * 상속세 §24 3호 — 사전증여 기간 증여세 재해손실공제(상증법 §54) 수동 칸의 안내·⑧ 경고 (2026-12-19, 사용자 결정: 안내 + 비차단 경고, 엔진 무변경)
 *
 * §24 3호는 가산한 증여재산가액에서 「제53조, 제53조의2 또는 제54조에 따라 공제받은 금액」을 뺀 가액을 한도에서 뺀다.
 * 엔진(`inheritance-tax-deduction-step.ts` deductionLimitParams)의 공제 합계는 두 갈래다.
 *  - 「사전증여 증여재산공제 합계」(priorGiftDeductionTotal) 직접 입력이 꺼져 있으면 `computePriorGiftDeductionForLimit`가
 *    과세표준이 있는 행(이력에서 불러온 행·직접 입력 행)은 「가액 − 그 회차 과세표준」으로 센다 — 그 차액에 §54가 이미 들어 있다.
 *    과세표준이 빈 행은 §53(·§53의2)만 자동 도출하므로 §54는 수동 칸(disasterLossDeduction)으로만 들어간다.
 *  - 직접 입력이 켜져 있으면 그 값이 자동 도출을 통째로 대신한다 — 행 과세표준에 들어 있던 §54는 반영되지 않아
 *    모든 행의 §54를 수동 칸에 넣어야 한다.
 * 그래서 직접 입력이 꺼져 있는데 대상 행(§13 기간 안·특례 아닌 행)이 전부 과세표준 입력 행이면 수동 칸 금액이 두 번 빠질 수 있다 → 경고.
 * 차단하지 않는다(그 회차 §54를 과세표준 밖에서 따로 받은 경우를 화면이 구분할 수 없다).
 *
 * ④와 같은 게이트: 재해손실 칸은 `isManualItemActive` + `parseAmount(...) || undefined`로, 공제 합계 칸은 빈칸일 때만 undefined(0은 0원 — 사용자 결정 2026-12-25)로 엔진에 간다(InheritanceTaxForm buildInput).
 * 특례 행(조특법 §30의5⑨·§30의6⑤)은 §24 3호 가액·공제 어느 쪽에도 들어가지 않는다 — 엔진과 같은 술어로 뺀다.
 * 영리법인 행은 엔진 공제가 0(정제본 과세표준 = 가액)이라 이중 차감이 생기지 않으므로 판정에서 뺀다.
 */
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { isWithin13Cutoff } from "@/lib/tax-engine/inheritance-gift-common";
import { isManualItemActive } from "./inheritance-deduction-checklist";
import type { ChecklistFormSlice } from "./inheritance-deduction-checklist";
import { parseAmount } from "./number-parse";
import { normalizeInheritancePriorGifts } from "./prior-gift-auto-tax";

/** 「사전증여 증여재산공제 합계」 칸 안내 */
export const PRIOR_GIFT_DEDUCTION_TOTAL_DISASTER_HINT =
  `이 값을 입력하면 사전증여 행의 과세표준(이력에서 불러온 행 포함)으로 계산하는 공제를 쓰지 않습니다 — 그 과세표준에 들어 있던 ` +
  `증여세 재해손실공제(${GIFT.DISASTER_DEDUCTION})는 반영되지 않으니 「§24 분자 보정 — 사전증여 기간 §54 재해손실공제」 칸에 넣습니다.`;

/**
 * 「§24 분자 보정 — 사전증여 기간 §54 재해손실공제」 칸 안내. 이 칸은 §24 한도에만 쓰인다 — 상속인별 배분과 §28 한도는 행의 과세표준을
 * 읽으므로 행에 직접 넣게 안내한다(세액공제 리뷰 N-17, 사용자 결정 2026-12-28 — 안내만, 엔진 무변경). 행 과세표준을 직접 넣으면
 * §24 3호 공제도 「가액 − 과세표준」으로 §54까지 센다. 기납부 증여세 자동값은 §54를 모르므로 함께 고쳐야 한다.
 */
export const PRIOR_GIFT_DISASTER_LOSS_HINT =
  `증여세 재해손실공제(${GIFT.DISASTER_DEDUCTION}) 금액. 이 칸은 §24 한도에만 쓰이며 상속인별 배분·§28 한도에는 반영되지 않습니다. ` +
  "「사전증여 증여재산공제 합계」를 직접 입력하지 않았으면: 이 칸 대신 증여 행의 과세표준(§54를 뺀 금액)과 기납부 증여세를 " +
  "직접 입력하세요(이력에서 불러온 행은 이미 반영). " +
  "「사전증여 증여재산공제 합계」를 직접 입력했으면: 모든 사전증여 행의 §54 합계를 넣고, 행도 위처럼 입력하세요. " +
  "특례 증여의 §54는 넣지 않습니다. 상속세 §23 재해손실공제는 아래 토글에서 입력합니다.";

export const PRIOR_GIFT_DISASTER_LOSS_DOUBLE_WARNING =
  "「사전증여 증여재산공제 합계」를 직접 입력하지 않았고, 상속세 과세가액에 가산하는 사전증여(특례 증여 제외)가 모두 과세표준이 " +
  "입력된 행(이력에서 불러온 행 포함)입니다. 그 회차에 §54 재해손실공제를 받았다면 과세표준에 이미 반영되어 있어 이 칸의 금액이 " +
  "한 번 더 빠질 수 있습니다(이중 차감). 과세표준이 비어 있는 행의 §54만 넣거나, 이 칸을 비우세요. 계산은 입력한 값대로 진행합니다.";

export interface PriorGiftDisasterLossSlice extends ChecklistFormSlice {
  priorGifts: PriorGift[];
  deathDate: string;
}

/** ⑧ 비차단 경고 — 이중 차감 가능하면 문구, 아니면 null */
export function priorGiftDisasterLossDoubleCountWarning(form: PriorGiftDisasterLossSlice): string | null {
  if (!isManualItemActive(form, "disasterAdjust") || !(parseAmount(form.disasterLossDeduction) > 0)) return null;
  // 직접 입력이 켜져 있으면 행 과세표준의 §54가 빠지므로 모든 행의 §54가 이 칸에 와야 한다
  if (isManualItemActive(form, "priorGiftDeduction") && form.priorGiftDeductionTotal !== "") return null;
  if (!form.deathDate) return null;
  // 영리법인 행도 뺀다 — 정제(applyCorporateGiftTaxBase)가 과세표준 = 가액으로 채워 「가액 − 과세표준」 공제가 0이라 §54가 들어 있지 않고,
  // 화면에 과세표준 칸도 없어 경고 문구의 「과세표준이 입력된 행」에 해당하지 않는다.
  const rows = normalizeInheritancePriorGifts(form.priorGifts).filter(
    (g) => g.specialTreatmentType === undefined && g.beneficiaryType !== "corporate" && isWithin13Cutoff(g, form.deathDate),
  );
  if (rows.length === 0 || rows.some((g) => g.giftTaxBase === undefined)) return null;
  return PRIOR_GIFT_DISASTER_LOSS_DOUBLE_WARNING;
}
