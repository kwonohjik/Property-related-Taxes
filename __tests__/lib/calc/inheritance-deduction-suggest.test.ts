/**
 * 상속세 자동 채움 헬퍼 — anchor 테스트
 *
 * 계획서: docs/00-pm/inheritance-additional-deduction-autofill.plan.md §8.2
 */

import { describe, expect, it } from "vitest";

import {
  suggestCohabitHouseCandidates,
  suggestFamilyBusinessValue,
  suggestFarmingAssetValue,
  suggestNetFinancialAssets,
  suggestPriorGiftDeductionTotal,
} from "@/lib/calc/inheritance-deduction-suggest";
import { suggestSpouseActualAmount } from "@/lib/calc/spouse-actual-suggest";
import { suggestSection24Amounts } from "@/lib/calc/section24-suggest";
import type {
  DebtItem,
  EstateItem,
  Heir,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";

// ============================================================
// 헬퍼
// ============================================================

function asset(over: Partial<EstateItem>): EstateItem {
  return {
    id: over.id ?? "a1",
    category: over.category ?? "financial",
    name: over.name ?? "예금",
    ...over,
  };
}

function debt(over: Partial<DebtItem>): DebtItem {
  return {
    id: over.id ?? "d1",
    category: over.category ?? "financial",
    name: over.name ?? "은행대출",
    amount: over.amount ?? 0,
    ...over,
  };
}

function heir(over: Partial<Heir>): Heir {
  return {
    id: over.id ?? "h1",
    relation: over.relation ?? "child",
    ...over,
  };
}

function gift(over: Partial<PriorGift>): PriorGift {
  return {
    giftDate: over.giftDate ?? "2020-01-01",
    isHeir: over.isHeir ?? true,
    giftAmount: over.giftAmount ?? 0,
    giftTaxPaid: over.giftTaxPaid ?? 0,
    ...over,
  };
}

// ============================================================
// ADS-1 ~ ADS-5: 순 금융재산
// ============================================================

describe("suggestNetFinancialAssets — 순 금융재산 §22", () => {
  it("ADS-1: 예금 5천만(default true) + 부동산 10억(default false) → 5천만", () => {
    const items = [
      asset({ id: "a1", category: "financial", marketValue: 50_000_000 }),
      asset({
        id: "a2",
        category: "real_estate_land",
        standardPrice: 1_000_000_000,
      }),
    ];
    const r = suggestNetFinancialAssets(items, []);
    expect(r.value).toBe(50_000_000);
    expect(r.isApplicable).toBe(true);
  });

  it("ADS-2: 예금 5천만 + 금융기관 대출 3천만(financial) → 2천만", () => {
    const items = [asset({ category: "financial", marketValue: 50_000_000 })];
    const debts = [debt({ category: "financial", amount: 30_000_000 })];
    const r = suggestNetFinancialAssets(items, debts);
    expect(r.value).toBe(20_000_000);
  });

  it("ADS-2b: 예금 5천만 + 사적채무 3천만(personal) → 5천만 (§19④ 제외, override 불가)", () => {
    const items = [asset({ category: "financial", marketValue: 50_000_000 })];
    const debts = [
      debt({
        category: "personal",
        amount: 30_000_000,
        isFinancialDebtForDeduction: true, // override 시도 — 강제 false
      }),
    ];
    const r = suggestNetFinancialAssets(items, debts);
    expect(r.value).toBe(50_000_000);
  });

  it("ADS-3: 보험금 2억(insurance) + 퇴직금 1억(retirement) → 2억", () => {
    const items = [
      asset({
        id: "a1",
        category: "cash",
        deemedCategory: "insurance",
        marketValue: 200_000_000,
      }),
      asset({
        id: "a2",
        category: "cash",
        deemedCategory: "retirement",
        marketValue: 100_000_000,
      }),
    ];
    const r = suggestNetFinancialAssets(items, []);
    expect(r.value).toBe(200_000_000);
  });

  it("ADS-4: 채무가 자산보다 큼 → 0 (음수 차단)", () => {
    const items = [asset({ category: "financial", marketValue: 10_000_000 })];
    const debts = [debt({ category: "financial", amount: 20_000_000 })];
    const r = suggestNetFinancialAssets(items, debts);
    expect(r.value).toBe(0);
    expect(r.notes?.some((n) => n.includes("차감 채무가 자산보다"))).toBe(true);
  });

  it("ADS-5: debtItems undefined (legacy 모드) → debts=0 + 안내", () => {
    const items = [asset({ category: "financial", marketValue: 50_000_000 })];
    const r = suggestNetFinancialAssets(items, undefined);
    expect(r.value).toBe(50_000_000);
    expect(r.notes?.some((n) => n.includes("협의분할 모드"))).toBe(true);
  });

  it("자산·채무 모두 0건 → isApplicable=false", () => {
    const r = suggestNetFinancialAssets([], []);
    expect(r.isApplicable).toBe(false);
  });

  it("trust + cash_trust → 포함", () => {
    const items = [
      asset({
        id: "a1",
        category: "other",
        deemedCategory: "trust",
        trustType: "cash_trust",
        marketValue: 300_000_000,
      }),
    ];
    const r = suggestNetFinancialAssets(items, []);
    expect(r.value).toBe(300_000_000);
  });

  it("trust + real_estate → 미포함", () => {
    const items = [
      asset({
        id: "a1",
        category: "other",
        deemedCategory: "trust",
        trustType: "real_estate",
        marketValue: 500_000_000,
      }),
    ];
    const r = suggestNetFinancialAssets(items, []);
    expect(r.value).toBe(0);
    expect(r.isApplicable).toBe(false);
  });
});

// ============================================================
// CDA-3: 담보채무 §22 순금융 제안 차감 (collateral-debt-auto-deduction)
// ============================================================

describe("suggestNetFinancialAssets — 담보채무 §22 차감 (CDA-3)", () => {
  it("CDA-3: 예금 3억 + 주택 저당 1.5억(opt-in ON·금융채무) → 순금융 1.5억", () => {
    const items = [
      asset({ id: "a1", category: "financial", marketValue: 300_000_000 }),
      asset({
        id: "a2",
        category: "real_estate_apartment",
        name: "주택",
        marketValue: 2_000_000_000,
        mortgageAmount: 150_000_000,
        deductSecuredClaimAsDebt: true,
        securedClaimIsFinancialDebt: true,
      }),
    ];
    const r = suggestNetFinancialAssets(items, []);
    // 금융자산 3억 − 담보 저당 1.5억 = 1.5억
    expect(r.value).toBe(150_000_000);
  });

  it("CDA-3-nonfin: 저당이 금융채무 아님(securedClaimIsFinancialDebt 미설정) → 차감 0, 순금융 3억", () => {
    const items = [
      asset({ id: "a1", category: "financial", marketValue: 300_000_000 }),
      asset({
        id: "a2",
        category: "real_estate_apartment",
        name: "주택",
        marketValue: 2_000_000_000,
        mortgageAmount: 150_000_000,
        deductSecuredClaimAsDebt: true,
      }),
    ];
    const r = suggestNetFinancialAssets(items, []);
    expect(r.value).toBe(300_000_000);
  });

  it("CDA-3-lease: 임대보증금 담보(금융채무 ON이어도) → §22 차감 0", () => {
    const items = [
      asset({ id: "a1", category: "financial", marketValue: 300_000_000 }),
      asset({
        id: "a2",
        category: "real_estate_building",
        name: "상가",
        marketValue: 2_000_000_000,
        leaseDeposit: 200_000_000,
        deductSecuredClaimAsDebt: true,
        securedClaimIsFinancialDebt: true,
      }),
    ];
    const r = suggestNetFinancialAssets(items, []);
    // 임대보증금은 §19④ 금융회사 채무 아님 → 차감 0
    expect(r.value).toBe(300_000_000);
  });

  it("CDA-3-off: opt-in OFF → 담보채무 §22 차감 없음 (회귀)", () => {
    const items = [
      asset({ id: "a1", category: "financial", marketValue: 300_000_000 }),
      asset({
        id: "a2",
        category: "real_estate_apartment",
        name: "주택",
        marketValue: 2_000_000_000,
        mortgageAmount: 150_000_000,
        securedClaimIsFinancialDebt: true,
      }),
    ];
    const r = suggestNetFinancialAssets(items, []);
    expect(r.value).toBe(300_000_000);
  });
});

// ============================================================
// ADS-6 ~ ADS-7: 사전증여 증여재산공제
// ============================================================

describe("suggestPriorGiftDeductionTotal — §53", () => {
  it("ADS-6: 배우자 회차 1건 6억 → 6억 (한도)", () => {
    const r = suggestPriorGiftDeductionTotal([
      gift({ doneeRelation: "spouse", giftAmount: 600_000_000 }),
    ]);
    expect(r.value).toBe(600_000_000);
  });

  it("ADS-7: 직계비속 회차 2건 합 5천만 한도", () => {
    const r = suggestPriorGiftDeductionTotal([
      gift({ doneeRelation: "lineal_descendant", giftAmount: 30_000_000 }),
      gift({ doneeRelation: "lineal_descendant", giftAmount: 40_000_000 }),
    ]);
    // 합 7천만 → 한도 5천만 적용
    expect(r.value).toBe(50_000_000);
  });

  it("배우자 + 직계비속 혼합 → 합산 (6억 + 5천만)", () => {
    const r = suggestPriorGiftDeductionTotal([
      gift({ doneeRelation: "spouse", giftAmount: 1_000_000_000 }),
      gift({ doneeRelation: "lineal_descendant", giftAmount: 100_000_000 }),
    ]);
    expect(r.value).toBe(600_000_000 + 50_000_000);
  });

  it("doneeRelation 미입력 → 자동 합계 제외 + 안내", () => {
    const r = suggestPriorGiftDeductionTotal([
      gift({ giftAmount: 100_000_000 }),  // doneeRelation undefined
    ]);
    expect(r.value).toBe(0);
    expect(r.notes?.some((n) => n.includes("관계 미입력"))).toBe(true);
  });

  it("사전증여 0건 → isApplicable=false", () => {
    const r = suggestPriorGiftDeductionTotal([]);
    expect(r.isApplicable).toBe(false);
  });
});

// ============================================================
// ADS-8: 가업상속재산가액
// ============================================================

describe("suggestFamilyBusinessValue — §18의2", () => {
  it("ADS-8: isFamilyBusinessAsset=true 2건 합산", () => {
    const items = [
      asset({
        id: "a1",
        category: "unlisted_stock",
        marketValue: 2_000_000_000,
        isFamilyBusinessAsset: true,
      }),
      asset({
        id: "a2",
        category: "other",
        marketValue: 1_000_000_000,
        isFamilyBusinessAsset: true,
      }),
      asset({
        id: "a3",
        category: "real_estate_land",
        standardPrice: 500_000_000,
        // 가업자산 아님 — 제외
      }),
    ];
    const r = suggestFamilyBusinessValue(items);
    expect(r.value).toBe(3_000_000_000);
  });

  it("isFamilyBusinessAsset=true 자산 없음 → isApplicable=false", () => {
    const r = suggestFamilyBusinessValue([
      asset({ category: "financial", marketValue: 100_000_000 }),
    ]);
    expect(r.isApplicable).toBe(false);
  });
});

// ============================================================
// ADS-9: 상속외자 유증
// ============================================================

const suggestLegateeAmountNonHeir = (items: EstateItem[], heirs: Heir[]) => suggestSection24Amounts(items, heirs).legatee;

describe("suggestSection24Amounts — 1호 상속인 외 유증", () => {
  it("ADS-9: legatee 분배 합 (heir 분배 제외)", () => {
    const heirs = [
      heir({ id: "h1", relation: "spouse" }),
      heir({ id: "h2", relation: "child" }),
      heir({ id: "h3", relation: "legatee" }),  // 손녀 등
    ];
    const items = [
      asset({
        id: "a1",
        marketValue: 1_000_000_000,
        heirAllocations: [
          { heirId: "h1", amount: 400_000_000 },
          { heirId: "h2", amount: 400_000_000 },
          { heirId: "h3", amount: 200_000_000 },
        ],
      }),
    ];
    const r = suggestLegateeAmountNonHeir(items, heirs);
    expect(r.value).toBe(200_000_000);
  });

  it("협의분할 없음 → isApplicable=false", () => {
    const heirs = [heir({ id: "h3", relation: "legatee" })];
    const items = [asset({ marketValue: 100_000_000 })];
    const r = suggestLegateeAmountNonHeir(items, heirs);
    expect(r.isApplicable).toBe(false);
  });

  it("상속외자 없음 → isApplicable=false", () => {
    const heirs = [heir({ id: "h1", relation: "spouse" })];
    const items = [
      asset({
        marketValue: 100_000_000,
        heirAllocations: [{ heirId: "h1", amount: 100_000_000 }],
      }),
    ];
    const r = suggestLegateeAmountNonHeir(items, heirs);
    expect(r.isApplicable).toBe(false);
  });

  it("C-1: 대습상속인 며느리(isHeir:false + substituteGroupId) 분배액은 상속외자 유증에서 제외", () => {
    const heirs = [
      heir({ id: "s", relation: "spouse" }),
      heir({
        id: "dil",
        relation: "other",
        isHeir: false,
        substituteGroupId: "g1",
        substituteForRelation: "child",
        substituteRole: "spouse",
      }),
    ];
    const items = [
      asset({
        id: "a1",
        marketValue: 500_000_000,
        heirAllocations: [
          { heirId: "s", amount: 300_000_000 },
          { heirId: "dil", amount: 200_000_000 },
        ],
      }),
    ];
    const r = suggestLegateeAmountNonHeir(items, heirs);
    // 수정 전: 며느리 isHeir:false 잔재 → 비상속인 분류 → 200,000,000이 상속외자 유증으로 오집계
    //   → §19 배우자 법정지분 numerator 축소 → 법 근거 없이 불리(과세) 프리필.
    // 수정 후: 대습상속인 → 상속인 → 상속외자 0.
    expect(r.value).toBe(0);
    expect(r.isApplicable).toBe(false);
  });
});

const isStatutoryHeir = (h: Heir) => statutoryHeirIds([h]).has(h.id);

describe("statutoryHeirIds — 대습상속인 편입 단일진실 (C-1)", () => {
  it("대습 며느리(isHeir:false + substituteGroupId) → true (isHeir:false 잔재 무시)", () => {
    expect(
      isStatutoryHeir(
        heir({ id: "dil", relation: "other", isHeir: false, substituteGroupId: "g1" }),
      ),
    ).toBe(true);
  });
  it("일반 기타(isHeir:false, 대습 아님) → false (회귀: 비상속인 유지)", () => {
    expect(isStatutoryHeir(heir({ id: "o", relation: "other", isHeir: false }))).toBe(
      false,
    );
  });
  it("수유자(legatee) → false", () => {
    expect(isStatutoryHeir(heir({ id: "l", relation: "legatee" }))).toBe(false);
  });
  it("영리법인(corporate) → false", () => {
    expect(isStatutoryHeir(heir({ id: "c", relation: "corporate" }))).toBe(false);
  });
  it("자녀(isHeir 미설정) → true (회귀)", () => {
    expect(isStatutoryHeir(heir({ id: "ch", relation: "child" }))).toBe(true);
  });
});

// ============================================================
// ADS-10: 배우자 실제 상속액
// ============================================================

// ============================================================
// ADS-11: 동거주택 후보
// ============================================================

// ============================================================
// FS-1 ~ FS-6: 영농상속재산가액
// ============================================================

describe("suggestFarmingAssetValue — 영농상속재산 §18의3", () => {
  it("FS-1: 농지 5억 + 초지 2억 → 7억", () => {
    const items = [
      asset({ id: "a1", category: "real_estate_land", farmingCategory: "farmland", standardPrice: 500_000_000 }),
      asset({ id: "a2", category: "real_estate_land", farmingCategory: "pasture", standardPrice: 200_000_000 }),
    ];
    const r = suggestFarmingAssetValue(items);
    expect(r.value).toBe(700_000_000);
    expect(r.isApplicable).toBe(true);
  });

  it("FS-2: 농지 5억 + 저당 1억 → 4억 (§16⑤ 단서)", () => {
    const items = [
      asset({
        id: "a1",
        category: "real_estate_land",
        farmingCategory: "farmland",
        standardPrice: 500_000_000,
        mortgageAmount: 100_000_000,
      }),
    ];
    const r = suggestFarmingAssetValue(items);
    expect(r.value).toBe(400_000_000);
  });

  it("FS-3: farmingCategory 미설정 자산 → 제외", () => {
    const items = [
      asset({ id: "a1", category: "real_estate_land", standardPrice: 500_000_000 }),  // farmingCategory undefined
      asset({ id: "a2", category: "real_estate_land", farmingCategory: "farmland", standardPrice: 200_000_000 }),
    ];
    const r = suggestFarmingAssetValue(items);
    expect(r.value).toBe(200_000_000);
  });

  it("FS-4: 영농 자산 0건 → isApplicable=false", () => {
    const r = suggestFarmingAssetValue([
      asset({ id: "a1", category: "real_estate_land", standardPrice: 500_000_000 }),
    ]);
    expect(r.isApplicable).toBe(false);
  });

  it("FS-5: 담보가 자산보다 큼 → 0 (음수 차단)", () => {
    const items = [
      asset({
        id: "a1",
        category: "real_estate_land",
        farmingCategory: "farmland",
        standardPrice: 100_000_000,
        mortgageAmount: 200_000_000,
      }),
    ];
    const r = suggestFarmingAssetValue(items);
    expect(r.value).toBe(0);
  });

  it("FS-6: 농지 35억 → suggestion=35억 + 30억 한도 안내", () => {
    const items = [
      asset({
        id: "a1",
        category: "real_estate_land",
        farmingCategory: "farmland",
        marketValue: 3_500_000_000,
      }),
    ];
    const r = suggestFarmingAssetValue(items);
    expect(r.value).toBe(3_500_000_000);
    expect(r.notes?.some((n) => n.includes("30억 한도"))).toBe(true);
  });

  // ============================================================
  // FL-1 ~ FL-3: §16⑤마목 단서 — 마을어업·협동양식업 면허 제외 (PR-RE-1, 2026-05-24)
  // ============================================================

  it("FL-1: fishing_right + fishingLicenseExcluded 미입력 → 포함 (legacy 호환)", () => {
    const items = [
      asset({
        id: "a1",
        category: "real_estate_land",
        farmingCategory: "fishing_right",
        standardPrice: 300_000_000,
      }),
    ];
    const r = suggestFarmingAssetValue(items);
    expect(r.value).toBe(300_000_000);
    expect(r.isApplicable).toBe(true);
    expect(r.notes?.some((n) => n.includes("마을어업"))).toBeFalsy();
  });

  it("FL-2: fishing_right + fishingLicenseExcluded=true → 제외 + 안내", () => {
    const items = [
      asset({
        id: "a1",
        category: "real_estate_land",
        farmingCategory: "fishing_right",
        standardPrice: 300_000_000,
        fishingLicenseExcluded: true,
      }),
      asset({
        id: "a2",
        category: "real_estate_land",
        farmingCategory: "farmland",
        standardPrice: 500_000_000,
      }),
    ];
    const r = suggestFarmingAssetValue(items);
    expect(r.value).toBe(500_000_000); // a1 제외, a2만 합산
    expect(r.notes?.some((n) => n.includes("마을어업·협동양식업 면허"))).toBe(true);
    expect(r.notes?.some((n) => n.includes("1건 제외"))).toBe(true);
  });

  it("FL-3: fishing_vessel + fishingLicenseExcluded=true → 무시 (어선은 단서 미적용)", () => {
    const items = [
      asset({
        id: "a1",
        category: "real_estate_land",
        farmingCategory: "fishing_vessel",
        standardPrice: 200_000_000,
        fishingLicenseExcluded: true, // fishing_vessel에는 의미 없음
      }),
    ];
    const r = suggestFarmingAssetValue(items);
    expect(r.value).toBe(200_000_000); // 어선은 면허 단서 비대상이므로 포함
    expect(r.notes?.some((n) => n.includes("마을어업"))).toBeFalsy();
  });

  // ============================================================
  // FQ-1 ~ FQ-6: §16⑤ 본문 자격자 분배분 (PR-F, 2026-05-21)
  // ============================================================

  it("FQ-1: qualifiedHeirIds=undefined → 전체 영농자산 합 (legacy 호환)", () => {
    const items = [
      asset({
        id: "a1",
        category: "real_estate_land",
        farmingCategory: "farmland",
        standardPrice: 1_000_000_000,
        heirAllocations: [
          { heirId: "h1", amount: 600_000_000 },
          { heirId: "h2", amount: 400_000_000 },
        ],
      }),
    ];
    const r = suggestFarmingAssetValue(items, undefined);
    expect(r.value).toBe(1_000_000_000);
  });

  it("FQ-2: qualifiedHeirIds=['h1'] + heirAllocations → h1 분배분만(6억)", () => {
    const items = [
      asset({
        id: "a1",
        category: "real_estate_land",
        farmingCategory: "farmland",
        standardPrice: 1_000_000_000,
        heirAllocations: [
          { heirId: "h1", amount: 600_000_000 },
          { heirId: "h2", amount: 400_000_000 },
        ],
      }),
    ];
    const r = suggestFarmingAssetValue(items, { type: "personal", decedentEightYearFarming: true, decedentResidenceMet: true, heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true, qualifiedHeirIds: ["h1"] });
    expect(r.value).toBe(600_000_000);
  });

  it("FQ-3: qualifiedHeirIds=[] → 0 + 자격자 0명 안내", () => {
    const items = [
      asset({
        id: "a1",
        category: "real_estate_land",
        farmingCategory: "farmland",
        standardPrice: 1_000_000_000,
        heirAllocations: [{ heirId: "h1", amount: 1_000_000_000 }],
      }),
    ];
    const r = suggestFarmingAssetValue(items, { type: "personal", decedentEightYearFarming: true, decedentResidenceMet: true, heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true, qualifiedHeirIds: [] });
    expect(r.value).toBe(0);
    expect(r.notes?.some((n) => n.includes("자격 충족 상속인 0명"))).toBe(true);
  });

  // 종전 기대값은 전액 10억 — 나누지 않은 자산은 자격자의 법정상속분만(사용자 결정 2026-12-25)
  it("FQ-4: heirAllocations 미입력 + qualifiedHeirIds=['h1'] → h1의 법정상속분", () => {
    const items = [
      asset({
        id: "a1",
        category: "real_estate_land",
        farmingCategory: "farmland",
        standardPrice: 1_000_000_000,
        // heirAllocations 미입력
      }),
    ];
    const r = suggestFarmingAssetValue(items, { type: "personal", decedentEightYearFarming: true, decedentResidenceMet: true, heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true, qualifiedHeirIds: ["h1"] }, undefined, [
      heir({ id: "h1" }),
      heir({ id: "h2" }),
    ]);
    expect(r.value).toBe(500_000_000);
  });

  it("FQ-5: 다중 자산 × 자격자 ['h1','h2'] 합산", () => {
    const items = [
      asset({
        id: "a1",
        category: "real_estate_land",
        farmingCategory: "farmland",
        standardPrice: 1_000_000_000,
        heirAllocations: [
          { heirId: "h1", amount: 500_000_000 },
          { heirId: "h2", amount: 300_000_000 },
          { heirId: "h3", amount: 200_000_000 },
        ],
      }),
      asset({
        id: "a2",
        category: "real_estate_land",
        farmingCategory: "pasture",
        standardPrice: 400_000_000,
        heirAllocations: [
          { heirId: "h1", amount: 200_000_000 },
          { heirId: "h3", amount: 200_000_000 },
        ],
      }),
    ];
    const r = suggestFarmingAssetValue(items, {
      type: "personal", decedentEightYearFarming: true, decedentResidenceMet: true,
      heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true,
      qualifiedHeirIds: ["h1", "h2"],
    });
    // a1: h1(5억) + h2(3억) = 8억, a2: h1(2억) + (h2 분배 없음) = 2억 → 10억
    expect(r.value).toBe(1_000_000_000);
  });

  it("FQ-6: 자격자 분배분 + 담보 비례 차감 (§16⑤ 단서)", () => {
    const items = [
      asset({
        id: "a1",
        category: "real_estate_land",
        farmingCategory: "farmland",
        standardPrice: 1_000_000_000,
        mortgageAmount: 100_000_000,
        heirAllocations: [
          { heirId: "h1", amount: 600_000_000 },
          { heirId: "h2", amount: 400_000_000 },
        ],
      }),
    ];
    const r = suggestFarmingAssetValue(items, { type: "personal", decedentEightYearFarming: true, decedentResidenceMet: true, heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true, qualifiedHeirIds: ["h1"] });
    // h1 분배 = 6억. 담보 비례 = 1억 × 6/10 = 6천만. → 6억 − 6천만 = 5.4억
    expect(r.value).toBe(540_000_000);
  });
});

describe("suggestCohabitHouseCandidates", () => {
  it("ADS-11: 주택 2건 + isCohabitant=true 자녀 1명 → 후보 2건 isApplicable", () => {
    const heirs = [
      heir({ id: "h1", relation: "child", isCohabitant: true }),
      heir({ id: "h2", relation: "child" }),
    ];
    const items = [
      asset({
        id: "a1",
        category: "real_estate_apartment",
        name: "강남 아파트",
        standardPrice: 800_000_000,
      }),
      asset({
        id: "a2",
        category: "real_estate_building",
        name: "본가 단독주택",
        standardPrice: 500_000_000,
      }),
      asset({
        id: "a3",
        category: "real_estate_land",
        standardPrice: 300_000_000,
      }),
    ];
    const r = suggestCohabitHouseCandidates(items, heirs);
    expect(r.candidates.length).toBe(2);
    expect(r.hasCohabitantChild).toBe(true);
    expect(r.isApplicable).toBe(true);
  });

  it("동거 자녀 없음 → isApplicable=false", () => {
    const heirs = [heir({ id: "h1", relation: "child" })];
    const items = [
      asset({
        id: "a1",
        category: "real_estate_apartment",
        standardPrice: 800_000_000,
      }),
    ];
    const r = suggestCohabitHouseCandidates(items, heirs);
    expect(r.isApplicable).toBe(false);
    expect(r.hasCohabitantChild).toBe(false);
  });

  it("주택 없음 → 후보 0건", () => {
    const heirs = [heir({ id: "h1", relation: "child", isCohabitant: true })];
    const items = [
      asset({ id: "a1", category: "real_estate_land", standardPrice: 100_000_000 }),
    ];
    const r = suggestCohabitHouseCandidates(items, heirs);
    expect(r.candidates.length).toBe(0);
    expect(r.isApplicable).toBe(false);
  });

  // §23의2① 「상속주택가액」 = 상속재산 평가액 — deriveCohabitHouseStdPrice(C-7·C-8)와 같은 기준
  it("시가만 입력 (3억) → 후보 포함 · houseValue 3억", () => {
    const heirs = [heir({ id: "h1", relation: "child", isCohabitant: true })];
    const items = [
      asset({ id: "a1", category: "real_estate_apartment", marketValue: 300_000_000 }),
    ];
    const r = suggestCohabitHouseCandidates(items, heirs, "2026-06-06");
    expect(r.candidates).toEqual([{ itemId: "a1", name: expect.any(String), houseValue: 300_000_000 }]);
    expect(r.isApplicable).toBe(true);
  });

  it("시가 5억 + 기준시가 3억 → houseValue 5억 (시가 우선)", () => {
    const heirs = [heir({ id: "h1", relation: "child", isCohabitant: true })];
    const items = [
      asset({
        id: "a1",
        category: "real_estate_building",
        marketValue: 500_000_000,
        standardPrice: 300_000_000,
      }),
    ];
    const r = suggestCohabitHouseCandidates(items, heirs, "2026-06-06");
    expect(r.candidates[0]?.houseValue).toBe(500_000_000);
  });

  it("평가액 0 또는 미입력(시가·기준시가 모두 없음) → 후보 제외", () => {
    const heirs = [heir({ id: "h1", relation: "child", isCohabitant: true })];
    const items = [
      asset({ id: "a1", category: "real_estate_apartment" }),  // standardPrice undefined
      asset({
        id: "a2",
        category: "real_estate_apartment",
        standardPrice: 0,
      }),
    ];
    const r = suggestCohabitHouseCandidates(items, heirs);
    expect(r.candidates.length).toBe(0);
  });
});

describe("suggestSpouseActualAmount", () => {
  it("ADS-10: 협의분할 spouse 분배 합", () => {
    const heirs = [
      heir({ id: "h1", relation: "spouse" }),
      heir({ id: "h2", relation: "child" }),
    ];
    const items = [
      asset({
        id: "a1",
        marketValue: 1_000_000_000,
        heirAllocations: [
          { heirId: "h1", amount: 600_000_000 },
          { heirId: "h2", amount: 400_000_000 },
        ],
      }),
    ];
    const r = suggestSpouseActualAmount(items, heirs);
    expect(r.value).toBe(600_000_000);
  });

  it("배우자 없음 → isApplicable=false", () => {
    const r = suggestSpouseActualAmount([], [heir({ relation: "child" })]);
    expect(r.isApplicable).toBe(false);
  });

  it("협의분할 없음 → isApplicable=false (엔진 fallback 안내)", () => {
    const heirs = [heir({ id: "h1", relation: "spouse" })];
    const items = [asset({ marketValue: 100_000_000 })];
    const r = suggestSpouseActualAmount(items, heirs);
    expect(r.isApplicable).toBe(false);
    expect(r.reason).toContain("법정상속분");
  });
});
