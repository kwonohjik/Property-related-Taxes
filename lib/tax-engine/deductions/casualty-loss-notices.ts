/**
 * 상속 재해손실공제(§23) 결과 고지 — 결과 「주의 사항」·PDF. 계산을 바꾸지 않는다. 증여(§54) 문구와 같은 구성이다.
 */
import { farmingAssetExclusion } from "@/lib/calc/farming-asset-eligibility";
import { INH } from "../legal-codes";
import { isLegacyNonTaxableCulturalHeritage } from "../inheritance-legacy-cultural-nontaxable";
import { computeLegalShares } from "../inheritance-legal-share";
import type { InheritanceDeductionResult, InheritanceTaxInput } from "../types/inheritance-gift.types";

/** 신고서 제출 안내 — 상증령 §20③ */
export const CASUALTY_LOSS_FILING_NOTICE = `재해손실공제(${INH.DISASTER_DEDUCTION})를 받으려면 재해손실 공제신고서(별지 제6호서식)에 재난 사실을 입증하는 서류를 첨부해 상속세 과세표준신고와 함께 제출해야 합니다 (${INH.DISASTER_DEDUCTION_ENF}③).`;

/** 보전 가능액이 있는 경우 — 법 §23① 단서와 별지 제6호서식 ③(① − ②)의 관계 */
export const CASUALTY_LOSS_COMPENSATED_NOTICE = `보험금·구상권 등으로 보전받을 수 있는 금액이 입력돼 재해손실재산가액에서 뺀 금액만 공제했습니다 (별지 제6호서식 ③ 차감액 = ① − ②). ${INH.DISASTER_DEDUCTION}① 단서는 보전받을 수 있는 경우에는 공제하지 않는다고 읽힐 여지가 있어 확인 필요합니다.`;

/** 법 §23① 「거주자의 사망으로 상속이 개시되는 경우」 */
export const CASUALTY_LOSS_NON_RESIDENT_NOTICE = `재해손실공제(${INH.DISASTER_DEDUCTION})는 거주자가 사망한 경우에만 적용합니다. 비거주자의 상속에는 공제하지 않습니다.`;

/** 일부 훼손 — 손실가액은 손실된 부분의 가액이다(상증령 §20②). 재는 방법은 확인 필요 */
export const CASUALTY_LOSS_PARTIAL_DAMAGE_NOTICE =
  "재해손실재산가액은 재난으로 손실된 상속재산의 가액입니다(상증령 §20②). 일부만 훼손된 재산은 그 재산의 평가액 전부가 아니라 손실된 부분의 가액을 넣었는지 확인하세요. 일부 훼손의 손실가액을 재는 방법을 정한 규정·해석례는 확인하지 못했습니다(확인 필요).";

export function casualtyLossNotices(
  result: Pick<
    InheritanceDeductionResult,
    | "casualtyLossDeduction"
    | "casualtyLossDeductionDetail"
    | "cohabitationDeduction"
    | "farmingDeduction"
    | "familyBusinessDeduction"
    | "spouseDeduction"
  >,
  input: Pick<InheritanceTaxInput, "estateItems" | "heirs" | "decedentType" | "deathDate" | "deductionInput">,
  exemptAmount: number,
): string[] {
  const detail = result.casualtyLossDeductionDetail;
  if (!detail) return [];
  if (input.decedentType === "non_resident") return [CASUALTY_LOSS_NON_RESIDENT_NOTICE];
  if (!detail.isWithinFilingDeadline) return [];
  const out: string[] = [];
  if (detail.compensatedValue > 0) out.push(CASUALTY_LOSS_COMPENSATED_NOTICE);
  if (result.casualtyLossDeduction <= 0) return out;
  out.push(CASUALTY_LOSS_FILING_NOTICE);
  out.push(CASUALTY_LOSS_PARTIAL_DAMAGE_NOTICE);

  // 같은 재산에 다른 공제가 함께 적용된 경우 — 겹침을 다룬 조문·해석례를 찾지 못했다
  const spouseId = input.heirs.find((h) => h.relation === "spouse")?.id;
  const spouseInherits = computeLegalShares(input.heirs).shares.some((s) => s.heirId === spouseId && s.numerator > 0);
  const lost = input.estateItems.filter((i) => detail.items.some((d) => d.estateItemId === i.id && d.netDeduction > 0));
  const overlaps = [
    result.cohabitationDeduction > 0 && lost.some((i) => i.isCohabitantHouse) && "동거주택 상속공제",
    result.farmingDeduction > 0 &&
      // 영농상속재산에서 빠진 자산은 겹치지 않는다
      lost.some((i) => i.farmingCategory && farmingAssetExclusion(i, input.deductionInput.farming?.type, input.deathDate) === null) &&
      "영농상속공제",
    result.familyBusinessDeduction > 0 && lost.some((i) => i.familyBusinessCategory) && "가업상속공제",
    result.spouseDeduction > 0 &&
      // 나누지 않은 재산은 법정상속분만큼 배우자 몫이다(상속을 포기했으면 아니다)
      lost.some((i) => (spouseInherits && !i.heirAllocations?.length) || i.heirAllocations?.some((a) => a.heirId === spouseId && a.amount > 0)) &&
      "배우자 상속공제",
    lost.some((i) => i.culturalHeritageType && !isLegacyNonTaxableCulturalHeritage(i, input.deathDate)) && "문화유산 등 징수유예",
    exemptAmount > 0 && "비과세·과세가액 불산입",
  ].filter((x): x is string => !!x);
  if (overlaps.length > 0) {
    out.push(
      `재해손실공제를 다음과 함께 적용했습니다: ${overlaps.join(", ")}. 재난으로 손실된 재산에 겹쳐 적용됐는지 확인하세요 — 같은 재산에 겹칠 때의 처리를 직접 답한 해석례는 찾지 못했습니다(확인 필요).`,
    );
  }
  return out;
}
