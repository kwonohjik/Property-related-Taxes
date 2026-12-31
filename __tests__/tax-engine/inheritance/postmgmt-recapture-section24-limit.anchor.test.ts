/**
 * 가업·영농 사후관리 추징 — §24 공제 한도 다시 계산 (사용자 결정 2026-12-26)
 *
 * 법령: 상증법 §18의2⑤·§18의3④·⑥2호는 공제받은 금액을 「상속세 과세가액」에 산입해 상속세를 부과한다.
 *       §24는 공제할 금액의 한도를 과세가액에서 각 호를 뺀 금액으로 정한다.
 *
 * V = 당초 과세가액, R = 한도 적용 전 공제 합계, C = 당초 §24 공제적용한도액,
 * F = 감정평가수수료 공제액, A = 산입액
 *   C > 0: 한도에서 빼는 금액(§24 각 호, V − C)은 당초 판정 유지 → 산입 후 한도 = max(0, V + A − (V − C)) = C + A
 *   추징세액 = 상속세(다시 계산한 과세표준) − 상속세(당초 과세표준)
 *   C = 0: 공제로 줄어든 세액이 없어 「공제받은 금액 없음」 → 추징세액·이자상당액 0원 (사용자 결정 2026-12-26)
 *
 * 공통: 상속개시 2024-03-10 · 위반 2026-06-01 · 신고기한 2024-09-30 · 이자율 3.1% (609일)
 */
import { describe, expect, it } from "vitest";

import { buildAmendmentReturnData, calcFamilyBusinessPostMgmt } from "@/lib/tax-engine/credits/family-business-postmgmt-orchestrator";
import { calcFarmingPostMgmt } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { recalcAfterAddback } from "@/lib/tax-engine/deductions/inheritance-deduction-limit";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import {
  buildOriginalReturn,
  originalReturnFormFromParams,
  originalReturnQuery,
} from "@/lib/calc/postmgmt-original-return";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ViolationEvent } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { OriginalReturnForRecapture } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";
import type { FarmingPostMgmtViolation } from "@/lib/tax-engine/types/inheritance-farming.types";

const DEATH = "2024-03-10";
const VIOLATION_DATE = "2026-06-01";
const DEADLINE = "2024-09-30";
const RATE = 0.031;
const 억 = 100_000_000;

/** 당초 신고 내용 */
function ret(V: number, R: number, C: number, F = 0): OriginalReturnForRecapture {
  return { taxableEstateValue: V, rawTotalDeduction: R, deductionLimit: C, appraisalFee: F };
}

const CEASED: ViolationEvent = { date: VIOLATION_DATE, type: "business_cessation", cessationSubType: "business_pause" };

function disposal(disposed: number, date = VIOLATION_DATE): ViolationEvent {
  return { date, type: "asset_disposal", disposedAssetValue: disposed };
}

function fb(originalReturn: OriginalReturnForRecapture, deduction: number, violations: ViolationEvent[] = [CEASED]) {
  return calcFamilyBusinessPostMgmt({
    appliedDeduction: deduction,
    originalReturn,
    deathDate: DEATH,
    filingDeadline: DEADLINE,
    ofzExemptionActive: false,
    totalBusinessAssetValue: 50 * 억, // 상속개시일 현재 가업용자산 가액
    violations,
    annualInterestRate: RATE,
  });
}

function farm(originalReturn: OriginalReturnForRecapture, deduction: number, violation: FarmingPostMgmtViolation = "farming_ceased") {
  return calcFarmingPostMgmt(deduction, {
    violation,
    violationDate: VIOLATION_DATE,
    actDate: "2024-05-01", // ⑥2호(조세포탈·회계부정)만 읽는다
    inheritanceStartDate: DEATH,
    filingDeadline: DEADLINE,
    originalReturn,
    interestRate: RATE,
  });
}

const A1 = ret(50 * 억, 55 * 억, 50 * 억);
const A2 = ret(50 * 억, 85 * 억, 50 * 억);
const A3 = ret(11 * 억, 2_163_000_000, 11 * 억);
const A4 = ret(20 * 억, 3_703_000_000, 20 * 억);
const A5 = ret(70 * 억, 55 * 억, 70 * 억);

describe("[SR24] 가업 사후관리 — §24 한도 다시 계산", () => {
  it("A1 가업 50억 · 자녀1 → 추징 17.9억", () => {
    const r = fb(A1, 50 * 억);
    expect(r.totalRecapture).toBe(1_790_000_000);
    expect(r.totalInterest).toBe(92_584_684);
    expect(r.recalculation).toEqual({
      originalTaxBase: 0,
      estateValueAfter: 100 * 억,
      deductionLimitAfter: 100 * 억,
      deductionAfter: 55 * 억,
      taxBaseAfter: 45 * 억,
    });
  });

  it("A2 가업 50억 · 배우자 + 자녀1 → 추징 4.4억", () => {
    const r = fb(A2, 50 * 억);
    expect(r.totalRecapture).toBe(440_000_000);
    expect(r.totalInterest).toBe(22_758_246);
    expect(r.recalculation?.taxBaseAfter).toBe(15 * 억);
  });

  it("A3 가업 10억 · 되살아나는 다른 공제가 산입액을 다 덮는다 → 추징 0", () => {
    const r = fb(A3, 10 * 억);
    expect(r.totalRecapture).toBe(0);
    expect(r.totalInterest).toBe(0);
    expect(r.recalculation?.deductionLimitAfter).toBe(21 * 억);
    expect(r.recalculation?.taxBaseAfter).toBe(0);
  });

  it("A5 대조(한도 미적용) → 산입액을 과세표준에 더한 것과 같다 (23.5억)", () => {
    const r = fb(A5, 50 * 억);
    expect(r.recalculation?.originalTaxBase).toBe(15 * 억);
    expect(r.totalRecapture).toBe(2_350_000_000);
    expect(r.totalInterest).toBe(121_549_726);
  });

  it("A6 여러 위반 — 처분 20억/50억 뒤 미종사 = 4.4억 + 13.5억", () => {
    const r = fb(A1, 50 * 억, [disposal(20 * 억), CEASED]);
    expect(r.perViolationDetail.map((d) => d.recapture)).toEqual([440_000_000, 1_350_000_000]);
    expect(r.totalRecapture).toBe(1_790_000_000);
  });

  it("A6 처분 30억/50억 → 8.4억", () => {
    expect(fb(A1, 50 * 억, [disposal(30 * 억)]).totalRecapture).toBe(840_000_000);
  });

  it.each([20 * 억, 30 * 억])("A6 배우자 있는 사건(A2)의 처분 %i → 추징 0", (disposed) => {
    expect(fb(A2, 50 * 억, [disposal(disposed)]).totalRecapture).toBe(0);
  });

  it("A7 당초 5억 이하 → 산입 후 5억 초과: §24 3호는 당초 판정 유지(추징 0) + 확인 필요 표시", () => {
    const r = fb(ret(5 * 억, 7 * 억, 5 * 억), 2 * 억);
    expect(r.totalRecapture).toBe(0);
    expect(r.recalculation?.section24ThresholdCrossed).toBe(true);
  });

  it("A7 대조 — 당초부터 5억 초과이거나 산입 후에도 5억 이하면 표시하지 않는다", () => {
    expect(fb(A1, 50 * 억).recalculation?.section24ThresholdCrossed).toBeUndefined();
    expect(fb(ret(3 * 억, 7 * 억, 3 * 억), 2 * 억).recalculation?.section24ThresholdCrossed).toBeUndefined();
  });

  it("한도액 > 0 · 과세가액보다 작음 → 산입 후 한도 = 당초 한도 + 산입액, 산식 상세의 차감액 = 과세가액 − 한도액", () => {
    const original = ret(53 * 억, 55 * 억, 50.5 * 억);
    const r = fb(original, 10 * 억);
    expect(r.recalculation?.deductionLimitAfter).toBe(60.5 * 억);
    expect(r.recalculation?.taxBaseAfter).toBe(8 * 억);
    const limitRow = farm(original, 10 * 억).breakdown.find((s) => s.label.startsWith("다시 계산한 §24 공제 한도"));
    expect(limitRow?.amount).toBe(60.5 * 억);
    expect(limitRow?.note).toBe("§24 각 호 차감액 250,000,000원");
  });

  it("감정평가수수료 공제액은 당초·재계산 양쪽에서 뺀다 (A5 − 500만원)", () => {
    const r = recalcAfterAddback(ret(70 * 억, 55 * 억, 70 * 억, 5_000_000), 50 * 억);
    expect(r.originalTaxBase).toBe(1_495_000_000);
    expect(r.taxBaseAfter).toBe(6_495_000_000);
  });
});

describe("[SR24] 영농 사후관리 — 같은 재계산", () => {
  it("A4 영농 20억 · 배우자 + 자녀1 → 추징 4,940만", () => {
    const r = farm(A4, 20 * 억);
    expect(r.recaptureAmount).toBe(49_400_000);
    expect(r.interestAmount).toBe(2_555_130);
    expect(r.recalculation?.taxBaseAfter).toBe(297_000_000);
    expect(r.breakdown.find((s) => s.label.startsWith("당초 과세표준"))?.amount).toBe(0);
    expect(r.breakdown.find((s) => s.label.startsWith("다시 계산한 §24 공제 한도"))?.amount).toBe(40 * 억);
    expect(r.breakdown.find((s) => s.label.startsWith("다시 계산한 과세표준"))?.amount).toBe(297_000_000);
  });

  it("조세포탈 형 확정(§18의3⑥2호)도 같은 금액", () => {
    expect(farm(A4, 20 * 억, "tax_fraud_conviction").recaptureAmount).toBe(49_400_000);
  });
});

describe("[SR24] 당초 공제적용한도액 0원 — 공제받은 금액 없음 (추징·이자 0원)", () => {
  const ZERO = ret(5 * 억, 15 * 억, 0);
  const TWO = [disposal(20 * 억, "2026-05-01"), CEASED];

  it("가업 — 여러 위반 + 양도세 상당액 공제를 넣어도 전부 0, 산입·재계산 값 없음", () => {
    const r = calcFamilyBusinessPostMgmt({
      appliedDeduction: 10 * 억,
      originalReturn: ZERO,
      deathDate: DEATH,
      filingDeadline: DEADLINE,
      ofzExemptionActive: false,
      violations: TWO,
      cgtCreditAmount: 1 * 억,
      annualInterestRate: RATE,
    });
    expect(r.noDeductionBenefit).toBe(true);
    expect([r.totalRecapture, r.totalInterest, r.totalAddback, r.cgtCreditApplied, r.netRecapture]).toEqual([0, 0, 0, 0, 0]);
    expect(r.perViolationDetail.map((d) => [d.exempted, d.recapture, d.interest])).toEqual([
      [false, 0, 0],
      [false, 0, 0],
    ]);
    expect(r.recalculation).toBeUndefined();
    expect(buildAmendmentReturnData(r, VIOLATION_DATE).netPayable).toBe(0);
  });

  it("가업 — 과세가액 0원(경계)도 같다 · 5년 경과처럼 이미 면제인 건만 있으면 표시하지 않는다", () => {
    expect(fb(ret(0, 15 * 억, 0), 10 * 억).totalRecapture).toBe(0);
    const late = fb(ZERO, 10 * 억, [{ ...CEASED, date: "2029-03-11" }]);
    expect(late.perViolationDetail[0].exemptionReason).toBe("outside_five_year_period");
    expect(late.noDeductionBenefit).toBeUndefined();
  });

  it.each(["farming_ceased", "tax_fraud_conviction"] as const)("영농 %s — 추징 대상 아님, 산입 행 없음", (violation) => {
    const r = farm(ZERO, 10 * 억, violation);
    expect(r.recaptureRequired).toBe(false);
    expect(r.noDeductionBenefit).toBe(true);
    expect([r.taxableAmountAddback, r.recaptureAmount, r.interestAmount, r.totalRecapture]).toEqual([0, 0, 0, 0]);
    expect(r.recalculation).toBeUndefined();
    const text = r.breakdown.map((s) => `${s.label} ${s.note ?? ""}`).join("\n");
    expect(text).toContain("공제적용한도액 0원 — 공제받은 금액 없음");
    expect(text).not.toMatch(/산입|다시 계산|차감액|신고기한/);
    expect(r.breakdown.every((s) => s.amount === 0)).toBe(true);
  });

  // 공제 합계 < 공제받은 금액은 화면(buildOriginalReturn)이 막는 입력이다. 정상 입력은 0원 분기가 없어도
  // 「당초 한도 + 산입액」 식이 0에 가까워져, 금액으로 분기를 가려내는 것은 이 입력뿐이다(분기 없으면 3.5억).
  it("엔진 직접 호출 — 공제 합계 < 공제받은 금액이어도 가업·영농 추징·이자 0원", () => {
    const short = ret(5 * 억, 0, 0);
    const business = fb(short, 10 * 억);
    expect([business.totalRecapture, business.totalInterest]).toEqual([0, 0]);
    const farming = farm(short, 10 * 억);
    expect([farming.recaptureAmount, farming.interestAmount]).toEqual([0, 0]);
  });

  it("한도액 > 0이면 표시하지 않는다", () => {
    expect(fb(A1, 50 * 억).noDeductionBenefit).toBeUndefined();
    expect(farm(A4, 20 * 억).noDeductionBenefit).toBeUndefined();
  });
});

describe("[SR24] 본 계산 결과 → 당초 신고 내용 → 추징 (배우자 없는 사건)", () => {
  const C1: Heir = { id: "c1", relation: "child", name: "자녀1", birthDate: "1970-01-01", isHeir: true };

  function mainResult(businessAsset: number, otherAsset: number, over: Partial<InheritanceTaxInput> = {}) {
    const input: InheritanceTaxInput = {
      decedentType: "resident",
      deathDate: DEATH,
      estateItems: [
        { id: "biz", category: "cash", name: "가업 자산", marketValue: businessAsset },
        // 500만원 = 장례비 최소 공제액 상쇄
        { id: "etc", category: "cash", name: "그 밖", marketValue: otherAsset + 5_000_000 },
      ],
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      preGiftsWithin10Years: [],
      heirs: [C1],
      deductionInput: { heirs: [C1], deathDate: DEATH, familyBusinessDirectAmount: businessAsset },
      creditInput: { isFiledOnTime: true },
    };
    return calcInheritanceTax({ ...input, ...over });
  }

  function fromResult(businessAsset: number, otherAsset: number, over: Partial<InheritanceTaxInput> = {}) {
    const result = mainResult(businessAsset, otherAsset, over);
    const deduction = result.deductionDetail.familyBusinessDeduction;
    const form = originalReturnFormFromParams(new URLSearchParams(originalReturnQuery(result)));
    const built = buildOriginalReturn(form, deduction);
    if (!built.value) throw new Error(built.error);
    return { result, deduction, originalReturn: built.value };
  }

  it("A1 → 당초 {50억, 55억, 50억, 0} · 추징 17.9억", () => {
    const { deduction, originalReturn } = fromResult(50 * 억, 0);
    expect(originalReturn).toEqual(A1);
    expect(fb(originalReturn, deduction).totalRecapture).toBe(1_790_000_000);
  });

  it("A5 → 당초 {70억, 55억, 70억, 0} · 당초 과세표준 = 본 계산 과세표준 · 추징 23.5억", () => {
    const { result, deduction, originalReturn } = fromResult(50 * 억, 20 * 억);
    expect(originalReturn).toEqual(A5);
    const r = fb(originalReturn, deduction);
    expect(r.recalculation?.originalTaxBase).toBe(result.taxBase);
    expect(r.totalRecapture).toBe(2_350_000_000);
  });

  // V 5억 = 자산 20억 − 채무 15억, 상속인 아닌 자에게 유증 10억 → 당초 §24 한도 0
  const clipped: Partial<InheritanceTaxInput> = {
    debts: 15 * 억,
    deductionInput: { heirs: [C1], deathDate: DEATH, familyBusinessDirectAmount: 10 * 억, legateeAmountNonHeir: 10 * 억 },
  };

  it("한도액이 0인 사건 — 링크는 네 값만 싣고 추징 0", () => {
    const { result, deduction, originalReturn } = fromResult(10 * 억, 10 * 억, clipped);
    expect(result.deductionDetail.deductionLimitDetail?.ceiling).toBe(0);
    expect(originalReturnQuery(result)).toBe("&estateValue=500000000&rawDeduction=1500000000&deductionLimit=0&appraisalFee=0");
    expect(originalReturn).toEqual(ret(5 * 억, 15 * 억, 0));
    expect(fb(originalReturn, deduction).totalRecapture).toBe(0);
  });
});

describe("[SR24] A8 직접 입력 검증 (buildOriginalReturn)", () => {
  const ok = {
    taxableEstateValue: "500000000",
    rawTotalDeduction: "700000000",
    deductionLimit: "500000000",
    appraisalFee: "",
  };

  it("과세가액 5억 이하도 추가 칸 없이 통과 · 감정평가수수료 빈칸 = 0", () => {
    expect(buildOriginalReturn(ok, 2 * 억).value).toEqual(ret(5 * 억, 7 * 억, 5 * 억, 0));
  });

  it.each([
    ["과세가액 빈칸", { taxableEstateValue: "" }],
    ["공제 합계 빈칸", { rawTotalDeduction: "" }],
    ["한도액 빈칸", { deductionLimit: "" }],
    ["한도액 > 과세가액", { deductionLimit: "600000000" }],
  ])("%s → 오류", (_name, patch) => {
    expect(buildOriginalReturn({ ...ok, ...patch }, 2 * 억).error).toBeTruthy();
  });

  it("공제받은 금액 > 공제 합계 → 오류", () => {
    expect(buildOriginalReturn(ok, 8 * 억).error).toContain("합계");
  });

  it.each([
    ["한도액 0", "500000000"],
    ["한도액 0 · 과세가액 0", "0"],
  ])("%s → 그 밖의 값 없이 통과", (_name, taxableEstateValue) => {
    const built = buildOriginalReturn({ ...ok, taxableEstateValue, deductionLimit: "0" }, 2 * 억);
    expect(built.value).toEqual(ret(Number(taxableEstateValue), 7 * 억, 0));
  });

  it("URL 값은 0 이상의 정수 문자열만 받는다", () => {
    const form = originalReturnFormFromParams(
      new URLSearchParams("estateValue=abc&rawDeduction=-5&deductionLimit=0&appraisalFee=1.5"),
    );
    expect(form).toEqual({ taxableEstateValue: "", rawTotalDeduction: "", deductionLimit: "0", appraisalFee: "" });
  });
});
