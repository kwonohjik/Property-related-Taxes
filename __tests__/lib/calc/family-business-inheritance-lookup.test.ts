/**
 * FB-K10-LOOKUP — 가업상속공제 양도세 prefill mediator anchor
 *
 * 검증 범위:
 *   FB-K10-1: 정상 사례 → candidate + asset 추출
 *   FB-K10-2: deduction=0 → no_family_business warning
 *   FB-K10-3: appliedRate=0 → rate_zero warning
 *   FB-K10-4: deathDate > transferDate → transfer_before_inheritance warning
 *   FB-K10-5: 가업 자산 0건 (직접입력 모드) → no_assets warning
 *   FB-K10-6: candidateToPrefill 자산 1건 선택 → marketValue/rate/date prefill
 *   FB-K10-7: 정렬 — deathDate desc + createdAt desc
 *
 * 법령 근거:
 *   - 소득세법 §97의2④ + 시행령 §163의2③
 *   - 상증법 §18의2 (가업상속공제)
 */

import { describe, it, expect } from "vitest";
import {
  filterFamilyBusinessInheritanceCandidates,
  candidateToPrefill,
} from "@/lib/calc/family-business-inheritance-lookup";
import type { CalculationRecord } from "@/lib/storage/types";

// ============================================================
// fixture
// ============================================================

function makeInheritanceRecord(
  overrides: {
    id?: string;
    title?: string;
    deathDate?: string;
    deduction?: number;
    appliedRate?: number;
    operatingYears?: number;
    usedDirectInput?: boolean;
    estateItems?: Array<{
      id: string;
      name: string;
      familyBusinessCategory?: string;
      marketValue?: number;
    }>;
    createdAt?: string;
  } = {},
): CalculationRecord {
  return {
    id: overrides.id ?? "rec-1",
    userId: "local-user",
    taxType: "inheritance",
    title: overrides.title ?? "테스트 상속",
    inputData: {
      deathDate: overrides.deathDate ?? "2024-03-15",
      estateItems: overrides.estateItems ?? [
        {
          id: "asset-fb-1",
          name: "공장부지",
          familyBusinessCategory: "business_real_estate",
          marketValue: 5_000_000_000,
        },
        {
          id: "asset-fb-2",
          name: "법인주식",
          familyBusinessCategory: "corporate_stock",
          marketValue: 3_000_000_000,
        },
      ],
    },
    resultData: {
      result: {
        deductionDetail: {
          familyBusinessDetail: {
            deduction: overrides.deduction ?? 8_000_000_000,
            appliedRate: overrides.appliedRate ?? 1.0,
            operatingYears: overrides.operatingYears ?? 25,
            usedDirectInput: overrides.usedDirectInput ?? false,
          },
        },
      },
    },
    taxLawVersion: "2024-03-15",
    linkedCalculationId: null,
    clientId: null,
    createdAt: overrides.createdAt ?? "2024-04-01T00:00:00.000Z",
    updatedAt: overrides.createdAt ?? "2024-04-01T00:00:00.000Z",
  };
}

// ============================================================
// 단위 anchor — filterFamilyBusinessInheritanceCandidates
// ============================================================

describe("FB-K10-LOOKUP — 가업상속공제 양도세 prefill mediator", () => {
  it("FB-K10-1: 정상 사례 → candidate 1건 · 부동산 화면은 사업용 자산만(법인 주식은 주식 화면 — F-2 소령 §163의2④2호)", () => {
    const { candidates, warnings } = filterFamilyBusinessInheritanceCandidates(
      [makeInheritanceRecord()],
      "2026-05-22",
    );
    expect(candidates).toHaveLength(1);
    expect(warnings).toHaveLength(0);
    const c = candidates[0];
    expect(c.deathDate).toBe("2024-03-15");
    expect(c.appliedRate).toBe(1.0);
    expect(c.deduction).toBe(8_000_000_000);
    expect(c.operatingYears).toBe(25);
    expect(c.usedDirectInput).toBe(false);
    expect(c.familyBusinessAssets).toHaveLength(1);
    expect(c.familyBusinessAssets[0].name).toBe("공장부지");
    expect(c.familyBusinessAssets[0].marketValue).toBe(5_000_000_000);

    // 같은 이력을 주식 화면에서 불러오면 법인 주식만 나온다(두 화면 합쳐 종전 2건 그대로).
    const stock = filterFamilyBusinessInheritanceCandidates([makeInheritanceRecord()], "2026-05-22", "stock");
    expect(stock.candidates[0].familyBusinessAssets).toHaveLength(1);
    expect(stock.candidates[0].familyBusinessAssets[0].category).toBe("corporate_stock");
  });

  it("FB-K10-2: deduction=0 → no_family_business warning + candidate 0", () => {
    const { candidates, warnings } = filterFamilyBusinessInheritanceCandidates(
      [makeInheritanceRecord({ deduction: 0 })],
      "2026-05-22",
    );
    expect(candidates).toHaveLength(0);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].reason).toBe("no_family_business");
  });

  it("FB-K10-3: appliedRate=0 → rate_zero warning (분모 0 가드)", () => {
    const { candidates, warnings } = filterFamilyBusinessInheritanceCandidates(
      [makeInheritanceRecord({ deduction: 1_000_000_000, appliedRate: 0 })],
      "2026-05-22",
    );
    expect(candidates).toHaveLength(0);
    expect(warnings[0].reason).toBe("rate_zero");
  });

  it("FB-K10-4: deathDate > transferDate → transfer_before_inheritance warning", () => {
    const { candidates, warnings } = filterFamilyBusinessInheritanceCandidates(
      [makeInheritanceRecord({ deathDate: "2027-01-01" })],
      "2026-05-22",
    );
    expect(candidates).toHaveLength(0);
    expect(warnings[0].reason).toBe("transfer_before_inheritance");
  });

  it("FB-K10-5: 가업 자산 0건 (직접입력 모드) → no_assets warning", () => {
    const { candidates, warnings } = filterFamilyBusinessInheritanceCandidates(
      [
        makeInheritanceRecord({
          usedDirectInput: true,
          estateItems: [
            { id: "asset-1", name: "주택", marketValue: 1_000_000_000 }, // familyBusinessCategory 없음
          ],
        }),
      ],
      "2026-05-22",
    );
    expect(candidates).toHaveLength(0);
    expect(warnings[0].reason).toBe("no_assets");
  });

  it("FB-K10-6: candidateToPrefill — 자산 1건 선택 → prefill payload", () => {
    const { candidates } = filterFamilyBusinessInheritanceCandidates(
      [makeInheritanceRecord()],
      "2026-05-22",
    );
    const prefill = candidateToPrefill(candidates[0], "asset-fb-1");
    expect(prefill).not.toBeNull();
    expect(prefill!.decedentAcquisitionPrice).toBe(0); // 사용자 별도 입력 필요
    expect(prefill!.inheritanceMarketValue).toBe(5_000_000_000);
    expect(prefill!.fbDeductionAppliedRate).toBe(1.0); // 구 레코드(finalValue 없음) — 이력 적용률 그대로
    expect(prefill!.inheritanceDate).toBe("2024-03-15");
    expect(prefill!.sourceCalculationId).toBe("rec-1");
    expect(prefill!.sourceItemId).toBe("asset-fb-1");
    // 부동산 화면에는 법인 주식이 후보로 없다
    expect(candidateToPrefill(candidates[0], "asset-fb-2")).toBeNull();
  });

  it("FB-K10-6b: candidateToPrefill — 존재하지 않는 itemId → null", () => {
    const { candidates } = filterFamilyBusinessInheritanceCandidates(
      [makeInheritanceRecord()],
      "2026-05-22",
    );
    expect(candidateToPrefill(candidates[0], "nonexistent")).toBeNull();
  });

  it("FB-K10-7: 정렬 — deathDate desc + createdAt desc", () => {
    const { candidates } = filterFamilyBusinessInheritanceCandidates(
      [
        makeInheritanceRecord({ id: "rec-a", deathDate: "2022-01-01", createdAt: "2024-01-01T00:00:00.000Z" }),
        makeInheritanceRecord({ id: "rec-b", deathDate: "2024-06-01", createdAt: "2024-08-01T00:00:00.000Z" }),
        makeInheritanceRecord({ id: "rec-c", deathDate: "2024-06-01", createdAt: "2024-10-01T00:00:00.000Z" }),
      ],
      "2026-05-22",
    );
    expect(candidates).toHaveLength(3);
    expect(candidates[0].calculationId).toBe("rec-c"); // 같은 deathDate에서 createdAt 더 최근
    expect(candidates[1].calculationId).toBe("rec-b");
    expect(candidates[2].calculationId).toBe("rec-a");
  });

  it("FB-K10-8: taxType !== inheritance → silent skip (warning 없음)", () => {
    const giftRecord = { ...makeInheritanceRecord(), taxType: "gift" as const };
    const { candidates, warnings } = filterFamilyBusinessInheritanceCandidates(
      [giftRecord],
      "2026-05-22",
    );
    expect(candidates).toHaveLength(0);
    expect(warnings).toHaveLength(0);
  });

  it("FB-K10-9: familyBusinessDetail 누락 → result_missing warning", () => {
    const rec = makeInheritanceRecord();
    (rec.resultData as Record<string, unknown>).result = { deductionDetail: {} };
    const { candidates, warnings } = filterFamilyBusinessInheritanceCandidates(
      [rec],
      "2026-05-22",
    );
    expect(candidates).toHaveLength(0);
    expect(warnings[0].reason).toBe("result_missing");
  });

  it("FB-K10-10: deathDate 누락 → death_date_missing warning", () => {
    const rec = makeInheritanceRecord();
    delete (rec.inputData as Record<string, unknown>).deathDate;
    const { warnings } = filterFamilyBusinessInheritanceCandidates([rec], "2026-05-22");
    expect(warnings[0].reason).toBe("death_date_missing");
  });
});

describe("FB-K10-11 — 자산명이 빈 비상장 가업 주식의 후보 이름", () => {
  // 이력 inputData는 JSON 저장본 — 날짜는 문자열이다
  const v2 = {
    corpName: " ㈜비상장 ",
    businessStartDate: "2000-01-01",
    evaluationDate: "2024-03-15",
    faceValuePerShare: 5_000,
    totalShares: 10_000,
    ownedShares: 5_000,
    isRealEstateHeavy: false,
    fiscalYears: [
      { fiscalYearLabel: "2023", fiscalYearEndDate: "2023-12-31", taxableIncome: 500_000_000 },
      { fiscalYearLabel: "2022", fiscalYearEndDate: "2022-12-31", taxableIncome: 300_000_000 },
      { fiscalYearLabel: "2021", fiscalYearEndDate: "2021-12-31", taxableIncome: 100_000_000 },
    ],
    capitalChanges: [],
    netAssetValueRaw: {
      bsTotalAssets: 1_000_000_000, assetValuationDelta: 0,
      corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
      prepaidExpenses: 0, preGiftRetainedEarnings: 0,
      bsTotalLiabilities: 0, corporateTaxPayable: 0,
      farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
      retirementProvision: 0, otherProvision: 0,
      reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
    },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "large",
  };

  function namesOf(item: Record<string, unknown>) {
    const rec = makeInheritanceRecord({ estateItems: [] });
    (rec.inputData as Record<string, unknown>).stockItems = [
      { id: "stock-1", category: "unlisted_stock", familyBusinessCategory: "corporate_stock", ...item },
    ];
    const { candidates } = filterFamilyBusinessInheritanceCandidates([rec], "2026-06-01", "stock");
    return candidates[0]?.familyBusinessAssets.map((a) => a.name);
  }

  it("정식평가 — 법인명을 이름으로 쓴다", () => {
    expect(namesOf({ name: "", unlistedValuationMode: "formal", unlistedStockValuationV2: v2 })).toEqual(["㈜비상장"]);
  });

  it("법인명도 비면 「자산 N」", () => {
    expect(
      namesOf({ name: "  ", unlistedValuationMode: "formal", unlistedStockValuationV2: { ...v2, corpName: "" } }),
    ).toEqual(["자산 1"]);
  });

  it("간편평가 — 숨은 정식평가 법인명은 쓰지 않는다", () => {
    expect(
      namesOf({ name: "", unlistedValuationMode: "simple", marketValue: 500_000_000, unlistedStockValuationV2: v2 }),
    ).toEqual(["자산 1"]);
  });
});
