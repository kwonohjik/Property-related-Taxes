/**
 * 가업·영농 사후관리 추징 — §24 공제 한도 다시 계산 (사용자 결정 2026-12-26)
 *
 * 법령: 상증법 §18의2⑤·§18의3④·⑥2호는 공제받은 금액을 「상속세 과세가액」에 산입해 상속세를 부과한다.
 *       §24는 공제할 금액의 한도를 과세가액에서 각 호를 뺀 금액으로 정한다.
 *
 * V = 당초 과세가액, R = 한도 적용 전 공제 합계, S = §24 각 호 합계(한도에서 빼는 금액, 잘리기 전),
 * C = 당초 §24 한도 = max(0, V − S), F = 감정평가수수료 공제액, A = 산입액
 *   S는 당초 판정을 유지한다 → 산입 후 한도 = max(0, V + A − S)
 *   C > 0이면 S = V − C라 산입 후 한도 = C + A. C = 0이면 S를 따로 알아야 한다(S ≥ V).
 *   추징세액 = 상속세(다시 계산한 과세표준) − 상속세(당초 과세표준)
 *
 * 공통: 상속개시 2024-03-10 · 위반 2026-06-01 · 신고기한 2024-09-30 · 이자율 3.1% (609일)
 */
import { describe, expect, it } from "vitest";

import { calcFamilyBusinessPostMgmt } from "@/lib/tax-engine/credits/family-business-postmgmt-orchestrator";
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

/** 당초 신고 내용 — 한도 적용 전 차감액 S를 직접 준다 */
function retS(V: number, R: number, S: number, F = 0): OriginalReturnForRecapture {
  return { taxableEstateValue: V, rawTotalDeduction: R, limitSubtraction: S, appraisalFee: F };
}

/** 한도액 C > 0인 신고 — S = V − C */
function ret(V: number, R: number, C: number, F = 0): OriginalReturnForRecapture {
  return retS(V, R, V - C, F);
}

const CEASED: ViolationEvent = { date: VIOLATION_DATE, type: "business_cessation", cessationSubType: "business_pause" };

function disposal(disposed: number, date = VIOLATION_DATE): ViolationEvent {
  return { date, type: "asset_disposal", disposedAssetValue: disposed, totalBusinessAssetValue: 50 * 억 };
}

function fb(originalReturn: OriginalReturnForRecapture, deduction: number, violations: ViolationEvent[] = [CEASED]) {
  return calcFamilyBusinessPostMgmt({
    appliedDeduction: deduction,
    originalReturn,
    deathDate: DEATH,
    filingDeadline: DEADLINE,
    ofzExemptionActive: false,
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

  // 한도액 0 — S ≥ V라 C만으로는 산입 후 한도를 알 수 없다. 산입 후 과세표준 = max(당초, min(V + A, S)) (R ≥ 한도일 때)
  it("한도액 0 · S = V (경계) → 산입 후 한도 = 산입액, 과세표준 불변 → 추징 0", () => {
    const r = fb(retS(5 * 억, 15 * 억, 5 * 억), 10 * 억);
    expect(r.recalculation?.deductionLimitAfter).toBe(10 * 억);
    expect(r.recalculation?.taxBaseAfter).toBe(5 * 억);
    expect(r.totalRecapture).toBe(0);
  });

  it("한도액 0 · S > V → 산입 후 한도 = V + A − S, 추징 1.5억", () => {
    const r = fb(retS(5 * 억, 15 * 억, 10 * 억), 10 * 억);
    expect(r.recalculation).toMatchObject({
      originalTaxBase: 5 * 억,
      estateValueAfter: 15 * 억,
      deductionLimitAfter: 5 * 억,
      taxBaseAfter: 10 * 억,
    });
    expect(r.totalRecapture).toBe(150_000_000);
    const farming = farm(retS(5 * 억, 15 * 억, 10 * 억), 10 * 억);
    expect(farming.recaptureAmount).toBe(150_000_000);
    const limitRow = farming.breakdown.find((s) => s.label.startsWith("다시 계산한 §24 공제 한도"));
    expect(limitRow?.amount).toBe(5 * 억);
    expect(limitRow?.note).toBe("§24 각 호 차감액 1,000,000,000원");
  });

  it("한도액 0 · S > V + A → 산입 후에도 한도 0, 산입액 전부가 과세표준에 더해진다", () => {
    const r = recalcAfterAddback(retS(5 * 억, 15 * 억, 20 * 억), 10 * 억);
    expect(r.deductionLimitAfter).toBe(0);
    expect(r.taxBaseAfter).toBe(15 * 억);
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

  // V 5억 = 자산 20억 − 채무 15억, 상속인 아닌 자에게 유증 10억 → S 10억 > V, C 0
  const clipped: Partial<InheritanceTaxInput> = {
    debts: 15 * 억,
    deductionInput: { heirs: [C1], deathDate: DEATH, familyBusinessDirectAmount: 10 * 억, legateeAmountNonHeir: 10 * 억 },
  };

  it("한도액이 0으로 잘린 사건 — 링크가 잘리기 전 차감액을 싣고, 추징 = 산입액을 재산으로 넣은 본 계산 증가분 1.5억", () => {
    const { result, deduction, originalReturn } = fromResult(10 * 억, 10 * 억, clipped);
    expect(result.deductionDetail.deductionLimitDetail?.ceiling).toBe(0);
    expect(originalReturnQuery(result)).toContain("&deductionLimit=0&limitSubtraction=1000000000");
    expect(originalReturn).toEqual(retS(5 * 억, 15 * 억, 10 * 억));

    const rerun = mainResult(10 * 억, 10 * 억, {
      ...clipped,
      estateItems: [
        { id: "biz", category: "cash", name: "가업 자산", marketValue: 10 * 억 },
        { id: "etc", category: "cash", name: "그 밖", marketValue: 10 * 억 + 5_000_000 },
        { id: "addback", category: "cash", name: "산입액", marketValue: 10 * 억 },
      ],
    });
    expect(rerun.computedTax - result.computedTax).toBe(150_000_000);
    expect(fb(originalReturn, deduction).totalRecapture).toBe(150_000_000);
  });

  it("한도액이 0이 아닌 사건의 링크에는 차감액을 싣지 않는다", () => {
    expect(originalReturnQuery(mainResult(50 * 억, 0))).not.toContain("limitSubtraction");
  });
});

describe("[SR24] A8 직접 입력 검증 (buildOriginalReturn)", () => {
  const ok = {
    taxableEstateValue: "500000000",
    rawTotalDeduction: "700000000",
    deductionLimit: "500000000",
    limitSubtraction: "",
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

  // 한도액 0은 음수가 0으로 잘린 값 — 차감액 S를 따로 받는다(자동 추정 금지)
  const zero = { ...ok, deductionLimit: "0" };

  it.each([
    ["빈칸", undefined],
    ["빈 문자열", ""],
  ])("한도액 0 · 차감액 %s → 오류", (_name, limitSubtraction) => {
    const built = buildOriginalReturn({ ...zero, limitSubtraction: limitSubtraction ?? "" }, 2 * 억);
    expect(built.value).toBeUndefined();
    expect(built.error).toContain("빼는 금액을 입력하세요");
  });

  it("한도액 0 · 차감액 < 과세가액 → 모순이라 오류", () => {
    expect(buildOriginalReturn({ ...zero, limitSubtraction: "499999999" }, 2 * 억).error).toContain("작으면");
  });

  it("한도액 0 · 차감액 = 과세가액(경계) · 초과 → 통과", () => {
    expect(buildOriginalReturn({ ...zero, limitSubtraction: "500000000" }, 2 * 억).value).toEqual(retS(5 * 억, 7 * 억, 5 * 억));
    expect(buildOriginalReturn({ ...zero, limitSubtraction: "900000000" }, 2 * 억).value).toEqual(retS(5 * 억, 7 * 억, 9 * 억));
  });

  it("한도액 > 0이면 차감액 칸 값은 읽지 않고 과세가액 − 한도액을 쓴다", () => {
    const form = { ...ok, deductionLimit: "400000000", limitSubtraction: "999999999" };
    expect(buildOriginalReturn(form, 2 * 억).value).toEqual(retS(5 * 억, 7 * 억, 1 * 억));
  });

  it("과세가액 0은 미입력이 아니다 (차감액 0 = 과세가액)", () => {
    const built = buildOriginalReturn({ ...zero, taxableEstateValue: "0", limitSubtraction: "0" }, 2 * 억);
    expect(built.value).toEqual(retS(0, 7 * 억, 0));
  });

  it("URL 값은 0 이상의 정수 문자열만 받는다", () => {
    const form = originalReturnFormFromParams(
      new URLSearchParams("estateValue=abc&rawDeduction=-5&deductionLimit=0&limitSubtraction=-1&appraisalFee=1.5"),
    );
    expect(form).toEqual({
      taxableEstateValue: "",
      rawTotalDeduction: "",
      deductionLimit: "0",
      limitSubtraction: "",
      appraisalFee: "",
    });
  });
});
