/**
 * 가업이 둘 이상이면 사후관리 추징은 «위반한 기업에서 공제받은 금액»만 산입한다
 * (상증법 §18의2⑤⑧2호 · 상증령 §15⑩㉕). 기업별 산입·40% 기준을 직접 정한 명문은 확인하지 못해 「확인 필요」를 함께 낸다.
 * 당초 신고: 과세가액 199.95억 · 공제 합계 155억 · 한도 199.95억 (주 가업 30년 100억 + 추가 가업 12년 50억)
 */
import { describe, expect, it } from "vitest";

import {
  buildFamilyBusinessPostMgmtMeta,
  calcFamilyBusinessPostMgmt,
} from "@/lib/tax-engine/credits/family-business-postmgmt-orchestrator";
import { familyBusinessPostMgmtInputError } from "@/lib/tax-engine/credits/family-business-postmgmt-input";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  FamilyBusinessPostMgmtInput,
  ViolationEvent,
} from "@/lib/tax-engine/types/inheritance-family-business-postmgmt.types";
import type { EstateItem, FamilyBusinessInheritanceInput, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { FB_ADDITIONAL_MET } from "@/__tests__/_helpers/fb-additional-met";

const E = 100_000_000;
type Unit = NonNullable<FamilyBusinessPostMgmtInput["businesses"]>[number];

const units = (main: Partial<Unit> = {}, add: Partial<Unit> = {}): Unit[] => [
  { key: 0, deduction: 100 * E, ofzExempt: false, ...main },
  { key: 1, deduction: 50 * E, ofzExempt: false, ...add },
];
const input = (violations: ViolationEvent[], over: Partial<FamilyBusinessPostMgmtInput> = {}): FamilyBusinessPostMgmtInput => ({
  appliedDeduction: 150 * E,
  originalReturn: {
    taxableEstateValue: 19_995_000_000,
    rawTotalDeduction: 15_500_000_000,
    deductionLimit: 19_995_000_000,
    appraisalFee: 0,
  },
  deathDate: "2026-06-01",
  filingDeadline: "2026-12-31",
  ofzExemptionActive: false,
  annualInterestRate: 0.031,
  businesses: units(),
  violations,
  ...over,
});
const pause = (businessKey?: number): ViolationEvent => ({
  date: "2028-06-30", type: "business_cessation", cessationSubType: "business_pause", businessKey,
});
const disposal = (businessKey: number, disposedAssetValue: number): ViolationEvent => ({
  date: "2028-06-30", type: "asset_disposal", disposedAssetValue, businessKey,
});
const triple = (r: ReturnType<typeof calcFamilyBusinessPostMgmt>) => [r.totalAddback, r.totalRecapture, r.totalInterest];

describe("위반한 기업의 공제분만 산입", () => {
  it("P0 기업 목록이 없으면 합계 공제액 전부", () => {
    const r = calcFamilyBusinessPostMgmt(input([pause()], { businesses: undefined }));
    expect(triple(r)).toEqual([150 * E, 75 * E, 348_431_506]);
    // 남는 안내는 추징세액의 할증·세액공제 미반영 1건뿐이다
    expect(r.confirmationNeeded).toHaveLength(1);
    expect(r.confirmationNeeded?.[0]).toContain("산출세액의 증가분");
  });

  it("P1 추가 가업 휴업 — 50억만", () => {
    const r = calcFamilyBusinessPostMgmt(input([pause(1)]));
    expect(triple(r)).toEqual([50 * E, 25 * E, 116_143_835]);
    expect(r.confirmationNeeded?.join(" ")).toContain("위반한 기업에서 공제받은 금액만");
  });

  it("P2 주 가업 휴업 — 100억만", () => {
    expect(triple(calcFamilyBusinessPostMgmt(input([pause(0)])))).toEqual([100 * E, 50 * E, 232_287_671]);
  });

  it("P3 추가 가업 자산 40억 중 20억 처분 — 그 기업 공제분의 50%", () => {
    const r = calcFamilyBusinessPostMgmt(
      input([disposal(1, 20 * E)], { businesses: units({}, { totalBusinessAssetValue: 40 * E }) }),
    );
    expect(triple(r)).toEqual([25 * E, 12.5 * E, 58_071_917]);
    expect(r.disposalByBusiness).toEqual([
      { key: 1, total: 40 * E, priorAssessed: 0, counted: 20 * E, thresholdReached: true },
    ]);
    expect(r.disposalSummary).toBeUndefined();
  });

  it("P4 40% 기준은 기업별 — 다른 기업의 처분과 합산하지 않는다", () => {
    const r = calcFamilyBusinessPostMgmt(
      input([disposal(0, 8 * E), disposal(1, 12 * E)], {
        businesses: units({ totalBusinessAssetValue: 10 * E }, { totalBusinessAssetValue: 40 * E }),
      }),
    );
    expect(r.perViolationDetail.map((d) => d.exemptionReason)).toEqual([undefined, "below_disposal_threshold"]);
    expect(r.totalAddback).toBe(80 * E);
  });

  it("P5 기회발전특구 면제(§15⑪1호)는 그 기업의 것만", () => {
    const ceo = (businessKey: number): ViolationEvent => ({
      date: "2028-06-30", type: "business_cessation", cessationSubType: "ceo_not_serving", businessKey,
    });
    const businesses = units({}, { ofzExempt: true });
    const exempt = calcFamilyBusinessPostMgmt(input([ceo(1)], { businesses }));
    expect([exempt.totalAddback, exempt.perViolationDetail[0].exemptionReason]).toEqual([0, "ofz_exemption"]);
    expect(calcFamilyBusinessPostMgmt(input([ceo(0)], { businesses })).totalAddback).toBe(100 * E);
  });

  it("P6 기업을 고르지 않으면 계산하지 않는다", () => {
    for (const key of [undefined, 7]) {
      const bad = input([pause(key)]);
      expect(familyBusinessPostMgmtInputError(bad)).toBe("위반한 기업을 고르세요.");
      expect(() => calcFamilyBusinessPostMgmt(bad)).toThrow("위반한 기업을 고르세요.");
    }
  });

  it("같은 기업의 두 번째 위반은 그 기업에 남은 금액까지만, 다른 기업은 따로", () => {
    const r = calcFamilyBusinessPostMgmt(input([pause(1), pause(1), pause(0)]));
    expect(r.perViolationDetail.map((d) => d.recapture)).toEqual([25 * E, 0, 50 * E]);
    expect(r.totalAddback).toBe(150 * E);
  });

  it("조세포탈·회계부정(⑧2호)도 고른 기업의 공제분", () => {
    const r = calcFamilyBusinessPostMgmt(
      input([{ date: "2028-06-30", type: "fraud_conviction", actDate: "2027-01-02", businessKey: 1 }]),
    );
    expect(r.totalAddback).toBe(50 * E);
  });

  it("처분 가액 칸은 그 기업의 것을 요구한다", () => {
    expect(familyBusinessPostMgmtInputError(input([disposal(1, 20 * E)]))).toBe(
      "추가 가업 1: 상속개시일 현재 가업용자산 가액을 입력하세요.",
    );
    expect(
      familyBusinessPostMgmtInputError(
        input([disposal(1, 50 * E)], { businesses: units({}, { totalBusinessAssetValue: 40 * E }) }),
      ),
    ).toContain("추가 가업 1: 처분한 자산 가액");
  });

  it("공제받은 금액이 없는 기업 — 가액을 묻지 않고 0원, 행에 사유", () => {
    const r = calcFamilyBusinessPostMgmt(input([disposal(1, 20 * E)], { businesses: units({ deduction: 150 * E }, { deduction: 0 }) }));
    expect(r.totalRecapture).toBe(0);
    expect(r.perViolationDetail[0].note).toBe("이 가업에서 공제받은 금액이 없습니다");
  });

  it("종전 부과분은 기업별 — 2023 전 상속", () => {
    const r = calcFamilyBusinessPostMgmt(
      input([{ date: "2023-06-30", type: "asset_disposal", disposedAssetValue: 4 * E, businessKey: 1 }], {
        deathDate: "2021-06-01",
        filingDeadline: "2021-12-31",
        pre2023AssessmentStatus: "asset_disposal_only",
        priorAssessedDisposalValue: 20 * E,
        businesses: units({}, { totalBusinessAssetValue: 40 * E, priorAssessedDisposalValue: 20 * E }),
      }),
    );
    expect([r.priorAssessedAddback, r.totalAddback]).toEqual([25 * E, 5 * E]);
  });
});

describe("본 계산 → 사후관리 정보", () => {
  const A: Heir = { id: "A", relation: "child", name: "A", birthDate: "1980-01-01", isHeir: true };
  const asset = (id: string, value: number): EstateItem =>
    ({ id, category: "real_estate_building", name: id, marketValue: value, areaSqm: 1000, familyBusinessCategory: "business_real_estate" }) as EstateItem;
  const ITEMS = [asset("공장", 100 * E), asset("창고", 50 * E), { id: "현금", category: "cash", name: "현금", marketValue: 50 * E } as EstateItem];
  const OFZ = { isInOpportunityDevelopmentZone: true, ofzWorkforceRatio50PlusMet: true };
  type Add = NonNullable<FamilyBusinessInheritanceInput["additionalFamilyBusinesses"]>[number];

  const result = (main: Partial<FamilyBusinessInheritanceInput> = {}, add: Partial<Add> = {}) => {
    const fb: FamilyBusinessInheritanceInput = {
      businessType: "individual", operatingYears: 30, enterpriseSize: "sme", totalAssets: 1000 * E, averageRevenue3Y: 2000 * E,
      isEligibleIndustry: true, decedentCEORequirementMet: true, heirIsAdult: true, heirTwoYearEngagement: true,
      heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true, unrelatedAssetsAcknowledged: true,
      postManagementAcknowledged: true, heirId: "A",
      additionalFamilyBusinesses: [
        { ...FB_ADDITIONAL_MET, operatingYears: 12, businessValue: 0, estateItemIds: ["창고"], label: "B가업", enterpriseSize: "sme", totalAssets: 1000 * E, ...add },
      ],
      ...main,
    };
    return calcInheritanceTax({
      decedentType: "resident", deathDate: "2026-06-01", estateItems: ITEMS, heirs: [A], funeralExpense: 0,
      funeralIncludesBongan: false, debts: 0, debtItems: [], preGiftsWithin10Years: [],
      deductionInput: { heirs: [A], familyBusiness: fb },
      creditInput: { isFiledOnTime: true, priorGifts: [] },
    });
  };

  it("가업이 둘이면 기업별 공제분을 싣는다 — 일부만 특구면 전체 면제 표시는 끈다", () => {
    const meta = result(OFZ).familyBusinessPostMgmtMeta!;
    expect(meta.appliedDeduction).toBe(150 * E);
    expect(meta.businesses).toEqual([
      { key: 0, operatingYears: 30, deduction: 100 * E, ofzExempt: true },
      { key: 1, operatingYears: 12, deduction: 50 * E, ofzExempt: false },
    ]);
    expect(meta.ofzExemptionActive).toBe(false);
  });

  it("10년 미만 추가 가업은 목록에 넣지 않고, 그 가업이 특구가 아니어도 주 가업의 특구 면제를 지우지 않는다", () => {
    const meta = result(OFZ, { operatingYears: 8 }).familyBusinessPostMgmtMeta!;
    expect(meta.businesses).toBeUndefined();
    expect(meta.ofzExemptionActive).toBe(true);
  });

  it("직접 입력한 공제액에는 기업별 공제분이 없다", () => {
    const detail = result().deductionDetail.familyBusinessDetail!;
    const meta = buildFamilyBusinessPostMgmtMeta({
      familyBusinessDeduction: 150 * E,
      familyBusinessDetail: { ...detail, usedDirectInput: true, multipleBusinessDetail: undefined },
      estateItems: ITEMS,
      deathDate: "2026-06-01",
      baseTaxableAmount: 0,
    })!;
    expect(meta.businesses).toBeUndefined();
  });
});
