/**
 * PR-0d 영업권 보완 입력 검증 — ⑧(validateUnlistedStockV2·stock-valuation-tool)과 ⑫(Zod superRefine)가 같은 leaf를 쓴다.
 * 판정 술어는 엔진과 같은 헬퍼(resolveGoodwillExclusionReason·resolveGoodwillProviso).
 */

import type {
  UnlistedGoodwillInputs,
  UnlistedNetAssetOnlyReason,
} from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { resolveSection54_4_2ByBusinessStart } from "@/lib/tax-engine/property-valuation/section-54-4-2-business-period";
import { isSection54_4_2ByBusinessStart } from "@/lib/tax-engine/property-valuation/section-54-4-2-business-period";
import { resolveGoodwillExclusionReason } from "@/lib/tax-engine/property-valuation/goodwill-section-55-3-2";
import { resolveGoodwillProviso } from "@/lib/tax-engine/property-valuation/goodwill-section-55-3-2";
import { netAssetOnlyReasonsOf } from "@/lib/tax-engine/property-valuation/net-asset-only-reasons";
import { PRE2020_PROVISO_UNSUPPORTED_MESSAGE } from "@/lib/tax-engine/property-valuation/goodwill-section-55-3-2";
import { toOptionalDate } from "@/lib/api/date-coerce";

export const PURCHASED_INTANGIBLE_INVALID_MESSAGE =
  "「아」 매입 무체재산권 금액(감가상각 후)은 0 이상 원 단위 정수여야 합니다.";

const SLOT_LABEL = ["1년전", "2년전", "3년전"] as const;

export function personalPeriodAmountMissingMessage(index: number): string {
  return `영업권 가중평균의 ${SLOT_LABEL[index]} 개인사업 기간 순손익액을 입력하세요(법인전환 연도는 개인 + 법인 합계).`;
}

export interface GoodwillInputsSubject {
  goodwillInputs?: UnlistedGoodwillInputs;
  netAssetOnlyReasons?: UnlistedNetAssetOnlyReason[];
  netAssetOnlyReason?: UnlistedNetAssetOnlyReason;
  businessStartDate?: unknown;
}

export interface GoodwillInputsIssue {
  /** goodwillInputs 아래 경로 */
  path: (string | number)[];
  message: string;
}

/**
 * @param evaluationDate 상속개시일·증여일(평가기준일) — 입력값 ?? fallback으로 호출처가 정한다
 */
export function goodwillInputsIssue(
  subject: GoodwillInputsSubject,
  evaluationDate: unknown,
): GoodwillInputsIssue | null {
  const g = subject.goodwillInputs;
  if (!g) return null;
  const intangible = g.purchasedIntangibleNet;
  if (intangible !== undefined && !(Number.isInteger(intangible) && intangible >= 0)) {
    return { path: ["purchasedIntangibleNet"], message: PURCHASED_INTANGIBLE_INVALID_MESSAGE };
  }
  const evalDate = toOptionalDate(evaluationDate);
  const autoLt3y = isSection54_4_2ByBusinessStart(
    resolveSection54_4_2ByBusinessStart(subject.businessStartDate, evalDate),
  );
  const proviso = resolveGoodwillProviso({
    inputs: g,
    goodwillReason: resolveGoodwillExclusionReason(netAssetOnlyReasonsOf(subject), autoLt3y),
    evaluationDate: evalDate,
  });
  if (proviso.pre2020Unsupported) {
    return { path: ["section55_3_2Proviso"], message: PRE2020_PROVISO_UNSUPPORTED_MESSAGE };
  }
  if (proviso.personalPeriodApplies) {
    for (let i = 0; i < 3; i++) {
      const slot = g.personalPeriodSlots?.[i];
      if (slot && !(typeof slot.amount === "number" && Number.isInteger(slot.amount))) {
        return { path: ["personalPeriodSlots", i, "amount"], message: personalPeriodAmountMissingMessage(i) };
      }
    }
  }
  return null;
}

/** ⑧ 메시지 */
export function validateGoodwillInputs(
  subject: GoodwillInputsSubject | undefined,
  evaluationDate: unknown,
  itemName: string,
): string | null {
  if (!subject) return null;
  const issue = goodwillInputsIssue(subject, evaluationDate);
  return issue ? `비상장주식 "${itemName}" — 영업권: ${issue.message}` : null;
}
