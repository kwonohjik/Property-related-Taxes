/**
 * 상속재산을 넘는 입력의 검증 — 재산·추정상속재산만으로 엔진 STEP 1~2를 돌려 상한을 구한다.
 *  - valuateEstateForCheck: 비과세·불산입 검사(inheritance-validate-exemption.ts)와 함께 쓴다
 *  - directDeductionOverEstateIssue: 순 금융재산(§22)·영농상속재산(§18의3) 직접 입력 > 상속재산가액
 */
import { runEstateValuationSteps } from "@/lib/tax-engine/inheritance-tax-estate-steps";
import { injectSavingsAccrualForItems } from "@/lib/api/savings-accrual-route-inject";
import type { InheritanceDeductionInput, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

export type EstateCheckInput = Pick<
  InheritanceTaxInput,
  "estateItems" | "exemptions" | "deathDate" | "decedentType" | "foreignAddressHeir" | "presumedItems"
>;

/** 평가할 수 없는 입력이면 null — 그 입력의 검증이 따로 알린다. 금액은 본 계산과 같은 STEP 1~2 값이다 */
export function valuateEstateForCheck(input: EstateCheckInput) {
  try {
    return runEstateValuationSteps(
      {
        ...input,
        // §63④ auto 예금 미수이자 — ⑭ route와 같은 leaf·평가기준일
        estateItems: injectSavingsAccrualForItems(input.estateItems, input.deathDate, "deathDate"),
        funeralExpense: 0,
        funeralIncludesBongan: false,
        debts: 0,
        preGiftsWithin10Years: [],
        heirs: [],
        deductionInput: { heirs: [] },
        creditInput: { isFiledOnTime: true },
      },
      [], new Set(), [], [],
    );
  } catch {
    return null;
  }
}

type DirectDeductions = Pick<InheritanceDeductionInput, "netFinancialAssets" | "farmingAssetValue">;

const DIRECT_FIELDS = [
  ["netFinancialAssets", "순 금융재산"],
  ["farmingAssetValue", "영농상속재산"],
] as const;

/**
 * 순 금융재산·영농상속재산 직접 입력이 상속재산가액보다 큰 입력 — ⑧·⑫·4단계 진행이 같은 헬퍼를 쓴다.
 * 상한 = 재산 카드 평가액 합(의제상속재산 포함) + 추정상속재산 가산액. 두 공제 모두 상속재산 안에서만 생긴다.
 * 비거주자는 두 공제가 없어 남은 값을 계산에 쓰지 않으므로 보지 않는다.
 */
export function directDeductionOverEstateIssue(
  input: EstateCheckInput & { deductionInput: DirectDeductions },
): { field: keyof DirectDeductions; message: string } | null {
  if (input.decedentType === "non_resident") return null;
  if (!DIRECT_FIELDS.some(([key]) => (input.deductionInput[key] ?? 0) > 0)) return null;
  const estate = valuateEstateForCheck(input);
  if (!estate) return null;
  const presumed = (estate.presumedDetail?.items ?? []).reduce((s, r) => s + r.addedAmount, 0);
  const ceiling = estate.grossEstateValue + presumed;
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  for (const [key, label] of DIRECT_FIELDS) {
    const value = input.deductionInput[key] ?? 0;
    if (value <= ceiling) continue;
    return {
      field: key,
      message:
        `직접 입력한 ${label} ${won(value)}이 상속재산가액 ${won(ceiling)}보다 큽니다. ` +
        "빠진 재산을 재산 카드에 넣거나 금액을 고치세요(비우면 자동 계산).",
    };
  }
  return null;
}
