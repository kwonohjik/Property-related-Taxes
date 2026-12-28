/**
 * 배우자 실제 상속액 자동 계산 — 협의분할·담보채무·미배분 채무·비과세 anchor
 *
 * 계획서: docs/00-pm/inheritance-spouse-actual-split.plan.md §5 (A1~A14)
 * 규칙: 칸을 비우면 나눈 것은 나눈 대로, 나누지 않은 재산·공과금·채무·비과세는 법정상속분으로 나눈 것으로 계산한다
 *   (상속인별 배부표와 같은 규칙). 추정상속재산·사전증여·장례비는 넣지 않는다 — 집행기준 19-17-1.
 */
import { describe, expect, it } from "vitest";

import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  EstateItem,
  Heir,
  InheritanceTaxInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const spouse: Heir = { id: "s", relation: "spouse", name: "배우자", birthDate: "1950-01-01" };
const c1: Heir = { id: "c1", relation: "child", name: "자녀1", birthDate: "1980-01-01" };
const c2: Heir = { id: "c2", relation: "child", name: "자녀2", birthDate: "1982-01-01" };

function land(
  id: string,
  value: number,
  split?: Record<string, number>,
  extra: Partial<EstateItem> = {},
): EstateItem {
  return {
    id,
    category: "real_estate_land",
    name: id,
    marketValue: value,
    ...(split
      ? { heirAllocations: Object.entries(split).map(([heirId, amount]) => ({ heirId, amount })) }
      : {}),
    ...extra,
  } as EstateItem;
}

function run(over: Partial<InheritanceTaxInput>, spouseActualAmount?: number) {
  const heirs = over.heirs ?? [spouse, c1, c2];
  const r = calcInheritanceTax({
    decedentType: "resident",
    deathDate: "2026-06-10",
    estateItems: [],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    deductionInput: {
      heirs,
      ...(spouseActualAmount !== undefined ? { spouseActualAmount } : {}),
      ...over.deductionInput,
    },
    creditInput: { isFiledOnTime: true },
    ...over,
    heirs,
  } as InheritanceTaxInput);
  return {
    deduction: r.deductionDetail.spouseDeduction,
    finalTax: r.finalTax,
    detail: r.deductionDetail.spouseDeductionDetail,
    warnings: r.warnings ?? [],
    result: r,
  };
}

/** 자동값으로 계산한 결과 = 같은 금액을 직접 넣은 결과(다른 경로와의 대조) */
function expectSameAsManual(over: Partial<InheritanceTaxInput>, manual: number) {
  const auto = run(over);
  const typed = run(over, manual);
  expect(auto.deduction).toBe(typed.deduction);
  expect(auto.finalTax).toBe(typed.finalTax);
}

const spouseNotices = (r: { warnings: string[] }) =>
  r.warnings.filter((w) => w.startsWith("배우자 실제 상속액"));

const childAll = { estateItems: [land("토지", 40 * E, { c1: 20 * E, c2: 20 * E })] };
const mortgaged = (split?: Record<string, number>) =>
  land("건물부지", 20 * E, split, { mortgageAmount: 8 * E, deductSecuredClaimAsDebt: true });
const forestForChildren = land("임야", 30 * E, { c1: 15 * E, c2: 15 * E });

describe("배우자 몫이 0원 (N-01)", () => {
  it("A1: 자녀가 전부 받으면 5억", () => {
    const r = run(childAll);
    expect(r.detail?.actualAmountTable?.actualAmount).toBe(0);
    expect(r.deduction).toBe(5 * E);
    expect(r.finalTax).toBe(1_006_860_000);
    expectSameAsManual(childAll, 0);
  });

  it("A2: 받은 재산과 승계한 채무가 같으면 5억", () => {
    const over: Partial<InheritanceTaxInput> = {
      estateItems: [
        land("상가부지", 10 * E, { s: 10 * E }),
        land("대지", 50 * E, { c1: 25 * E, c2: 25 * E }),
      ],
      debtItems: [
        { id: "d", category: "personal", name: "채무", amount: 10 * E, heirAllocations: [{ heirId: "s", amount: 10 * E }] },
      ],
    };
    const r = run(over);
    expect(r.deduction).toBe(5 * E);
    expect(r.finalTax).toBe(1_491_375_000);
  });
});

describe("일부 재산만 나눔 (N-03)", () => {
  it("A3: 미분할 2억은 법정상속분 3/7만 배우자 몫", () => {
    const over = { estateItems: [land("부지", 38 * E, { c1: 19 * E, c2: 19 * E }), land("토지", 2 * E)] };
    const r = run(over);
    expect(r.detail?.actualAmountTable?.actualAmount).toBe(85_714_285);
    expect(r.deduction).toBe(5 * E);
    expect(r.finalTax).toBe(1_006_860_000);
  });

  it("A4: 미분할 30억 × 3/5 = 18억", () => {
    const heirs = [spouse, c1];
    const over = { heirs, estateItems: [land("아파트", 20 * E, { c1: 20 * E }), land("토지", 30 * E)] };
    const r = run(over);
    expect(r.detail?.actualAmountTable?.actualAmount).toBe(18 * E);
    expect(r.deduction).toBe(18 * E);
    expect(r.finalTax).toBe(890_460_000);
    expectSameAsManual(over, 18 * E);
  });

  it("A13: 상속포기한 자녀는 나누지 않은 재산의 비율에서 빠진다", () => {
    // 포기 자녀1 제외 → 배우자 3/5. 한도는 포기 전 비율 3/7.
    const heirs = [spouse, { ...c1, isHeir: false }, c2];
    const r = run({ heirs, estateItems: [land("부지", 10 * E, { c2: 10 * E }), land("토지", 20 * E)] });
    expect(r.detail?.actualAmountTable?.actualAmount).toBe(12 * E);
  });

  it("빈 배열 배분은 나누지 않은 것으로 본다", () => {
    const heirs = [spouse, c1];
    const r = run({
      heirs,
      estateItems: [land("아파트", 20 * E, { c1: 20 * E }), { ...land("토지", 30 * E), heirAllocations: [] }],
    });
    expect(r.detail?.actualAmountTable?.actualAmount).toBe(18 * E);
  });
});

describe("담보채무 (N-04)", () => {
  it("A5: 배우자가 받은 재산의 담보채무 8억을 뺀다", () => {
    const over = { estateItems: [mortgaged({ s: 20 * E }), forestForChildren] };
    const r = run(over);
    expect(r.detail?.actualAmountTable).toMatchObject({
      spouseEstateValue: 20 * E,
      spouseDebtDeducted: 8 * E,
      actualAmount: 12 * E,
    });
    expect(r.deduction).toBe(12 * E);
    expect(r.finalTax).toBe(812_860_000);
  });

  it("A6: 담보 잡힌 재산을 나누지 않았으면 담보채무도 법정상속분 — (20억 − 8억) × 3/7", () => {
    const over = { estateItems: [mortgaged(), forestForChildren] };
    const r = run(over);
    expect(r.detail?.actualAmountTable?.actualAmount).toBe(514_285_714);
    expect(r.deduction).toBe(514_285_714);
    expect(r.finalTax).toBe(1_096_446_429);
    expectSameAsManual(over, 514_285_714);
  });
});

describe("담보채무 — 확인 필요 안내", () => {
  it("자녀가 저당 부동산을 받으면 배우자 몫에서 빼지 않고, 결정례가 있음을 알린다", () => {
    const r = run({
      estateItems: [
        land("토지", 15 * E, { s: 15 * E }),
        land("건물부지", 35 * E, { c1: 35 * E }, { mortgageAmount: 14 * E, deductSecuredClaimAsDebt: true }),
      ],
    });
    expect(r.deduction).toBe(15 * E);
    expect(spouseNotices(r)).toHaveLength(1);
    expect(spouseNotices(r)[0]).toMatch(/담보채무 자동공제분.*조심 2024서5679.*확인 필요/);
  });

  it("담보채무도 나누지 않은 것도 없으면 안내가 없다", () => {
    expect(spouseNotices(run(childAll))).toHaveLength(0);
  });
});

describe("상속인별로 나누지 않은 공과금·채무 (N-05)", () => {
  const estateItems = [land("건물부지", 20 * E, { s: 20 * E }), forestForChildren];

  it("A7: 합계 칸 채무 14억 × 3/7 = 6억을 뺀다", () => {
    const r = run({ estateItems, debts: 14 * E });
    expect(r.detail?.actualAmountTable).toMatchObject({
      spouseEstateValue: 20 * E,
      spouseDebtDeducted: 0,
      undivided: { estateValue: 0, debt: 14 * E, exempt: 0, spouseShare: -6 * E },
      actualAmount: 14 * E,
    });
    expect(r.deduction).toBe(14 * E);
    expect(r.finalTax).toBe(502_460_000);
    expect(spouseNotices(r)).toHaveLength(1);
    expect(spouseNotices(r)[0]).toMatch(/공과금·채무 1,400,000,000원.*확인 필요/);
  });

  it("A7: 채무 명세에 상속인을 고르지 않아도 같다", () => {
    const r = run({ estateItems, debtItems: [{ id: "d", category: "personal", name: "채무", amount: 14 * E }] });
    expect(r.deduction).toBe(14 * E);
    expect(r.finalTax).toBe(502_460_000);
  });

  it("장례비는 빼지 않는다", () => {
    const r = run({
      estateItems,
      debtItems: [
        { id: "f", category: "funeral", name: "장례비", amount: 10_000_000, heirAllocations: [{ heirId: "s", amount: 10_000_000 }] },
      ],
    });
    expect(r.detail?.actualAmountTable).toMatchObject({ spouseDebtDeducted: 0, actualAmount: 20 * E });
  });
});

describe("비과세·과세가액 불산입 (N-06)", () => {
  const estateItems = [
    land("금양임야", 2 * E, { s: 2 * E }),
    land("대지", 13 * E, { s: 13 * E }),
    land("임야", 35 * E, { c1: 17.5 * E, c2: 17.5 * E }),
  ];

  it("A8: 배우자가 받은 금양임야 2억을 뺀다", () => {
    const r = run({
      estateItems,
      exemptions: [
        { ruleId: "inh_forest_burial", claimedAmount: 2 * E, claimedAreaM2: 5000, heirAllocations: [{ heirId: "s", amount: 2 * E }] },
      ],
    });
    expect(r.detail?.actualAmountTable).toMatchObject({ spouseExemptDeducted: 2 * E, actualAmount: 13 * E });
    expect(r.deduction).toBe(13 * E);
    expect(r.finalTax).toBe(1_006_860_000);
  });

  it("A9: 공익법인 출연 불산입 5억을 뺀다", () => {
    const r = run({
      estateItems,
      exemptions: [
        { ruleId: "inh_public_interest", claimedAmount: 5 * E, heirAllocations: [{ heirId: "s", amount: 5 * E }] },
      ],
    });
    expect(r.deduction).toBe(10 * E);
    expect(r.finalTax).toBe(1_006_860_000);
  });

  it("면적 한도를 넘어 과세되는 금양임야는 빼지 않는다", () => {
    // 19,800㎡ 중 9,900㎡만 비과세 → 2억의 절반만 차감
    const r = run({
      estateItems,
      exemptions: [
        { ruleId: "inh_forest_burial", claimedAmount: 2 * E, claimedAreaM2: 19_800, heirAllocations: [{ heirId: "s", amount: 2 * E }] },
      ],
    });
    expect(r.detail?.actualAmountTable).toMatchObject({ spouseExemptDeducted: 1 * E, actualAmount: 14 * E });
  });
});

describe("재산·채무·비과세 가운데 일부만 나눔", () => {
  it("재산은 나누지 않고 비과세만 배우자에게 — 35억 × 3/7 − 7억 = 8억", () => {
    const r = run({
      estateItems: [land("토지", 35 * E)],
      exemptions: [{ ruleId: "inh_public_interest", claimedAmount: 7 * E, heirAllocations: [{ heirId: "s", amount: 7 * E }] }],
    });
    expect(r.detail?.actualAmountTable).toMatchObject({
      spouseExemptDeducted: 7 * E,
      undivided: { estateValue: 35 * E, spouseShare: 15 * E },
      actualAmount: 8 * E,
    });
  });

  it("맡은 채무가 받은 재산보다 많으면 0원", () => {
    const r = run({
      estateItems: [land("부지", 5 * E, { s: 5 * E }), forestForChildren],
      debtItems: [{ id: "d", category: "personal", name: "채무", amount: 10 * E, heirAllocations: [{ heirId: "s", amount: 10 * E }] }],
    });
    expect(r.detail?.actualAmountTable?.actualAmount).toBe(0);
    expect(r.deduction).toBe(5 * E);
  });

  it("나누지 않은 비과세도 면적 한도 안의 금액만 뺀다 — 토지 10억, 1억 × 3/7 차감", () => {
    const r = run({
      estateItems: [land("토지", 10 * E, { s: 10 * E }), forestForChildren],
      exemptions: [{ ruleId: "inh_forest_burial", claimedAmount: 2 * E, claimedAreaM2: 19_800 }],
    });
    expect(r.detail?.actualAmountTable?.undivided).toMatchObject({ exempt: 1 * E, spouseShare: -42_857_142 });
  });

  it("받은 사람을 고르지 않은 보험금이 있으면 수익자를 고르라고 알린다", () => {
    const r = run({
      estateItems: [
        land("토지", 10 * E, { s: 10 * E }),
        { id: "ins", category: "financial", name: "보험금", marketValue: 7 * E, deemedCategory: "insurance" } as EstateItem,
      ],
    });
    expect(r.detail?.actualAmountTable?.actualAmount).toBe(13 * E);
    expect(spouseNotices(r)[0]).toContain("수익자를 받은 사람으로 고르세요");
  });
});

describe("나눈 것이 하나도 없음 — 공과금·채무가 있으면 「확인 필요」", () => {
  it("채무가 있으면 알리고, 없으면 알리지 않는다", () => {
    const withDebt = run({ estateItems: [land("토지", 35 * E)], debts: 14 * E });
    expect(withDebt.detail?.defaultActualAmountTable?.actualAmount).toBe(9 * E);
    expect(spouseNotices(withDebt)).toHaveLength(1);
    expect(spouseNotices(withDebt)[0]).toMatch(/공과금·채무 1,400,000,000원.*확인 필요/);
    expect(spouseNotices(run({ estateItems: [land("토지", 35 * E)] }))).toHaveLength(0);
  });
});

describe("비과세 항목에 받은 사람을 고르지 않음", () => {
  const exemptions = [{ ruleId: "inh_forest_burial", claimedAmount: 2 * E, claimedAreaM2: 5000 }];

  it("재산을 모두 나눴어도 비과세는 법정상속분으로 빼고 그 사실을 알린다", () => {
    const r = run({
      estateItems: [
        land("금양임야", 2 * E, { c1: 2 * E }),
        land("대지", 13 * E, { s: 13 * E }),
        land("임야", 35 * E, { c1: 17.5 * E, c2: 17.5 * E }),
      ],
      exemptions,
    });
    // 13억 − 2억 × 3/7 (85,714,285)
    expect(r.detail?.actualAmountTable?.actualAmount).toBe(1_214_285_715);
    expect(r.warnings.some((w) => w.includes("비과세·불산입 재산 200,000,000원"))).toBe(true);
  });

  it("2022.12.31. 이전 상속의 지정문화재 비과세는 그 재산을 받은 사람 몫에서 뺀다", () => {
    const cultural = (split?: Record<string, number>) =>
      land("문화재", 10 * E, split, { culturalHeritageType: "designated" });
    const rest = [land("토지", 10 * E, { s: 10 * E }), land("임야", 30 * E, { c1: 15 * E, c2: 15 * E })];
    for (const estateItems of [[cultural({ s: 10 * E }), ...rest], [cultural(), ...rest]]) {
      const r = run({ deathDate: "2022-06-10", estateItems });
      expect(r.detail?.actualAmountTable?.actualAmount).toBe(10 * E);
      expect(r.finalTax).toBe(812_860_000);
    }
  });
});

describe("상속인 외 유증을 금액으로만 입력", () => {
  const bequest = (estateItems: EstateItem[], amount: number) =>
    run({ estateItems, deductionInput: { heirs: [spouse, c1, c2], legateeAmountNonHeir: amount } });

  it("모두 나눴으면 배우자가 나눠 받은 재산에서는 빼지 않는다", () => {
    const r = bequest([land("토지", 20 * E, { s: 20 * E }), forestForChildren], 10 * E);
    expect(r.detail?.actualAmountTable?.actualAmount).toBe(20 * E);
  });

  it("나누지 않은 재산에서 먼저 뺀다 — (10억 − 3억) × 3/7", () => {
    const r = bequest([forestForChildren, land("토지", 10 * E)], 3 * E);
    expect(r.detail?.actualAmountTable).toMatchObject({
      undivided: { estateValue: 10 * E, legateeDeducted: 3 * E },
      actualAmount: 3 * E,
    });
    expect(spouseNotices(r)[0]).toContain("재산 1,000,000,000원(상속인 외 유증 300,000,000원을 뺀 금액을 나눔)");
  });
});

describe("바뀌지 않는 것", () => {
  it("A11: 직접 입력(0·10억)이 우선하고 자동 표는 싣지 않는다", () => {
    const estateItems = [land("토지", 40 * E, { s: 20 * E, c1: 10 * E, c2: 10 * E })];
    const zero = run({ estateItems }, 0);
    expect(zero.deduction).toBe(5 * E);
    expect(zero.detail?.actualAmountTable).toBeUndefined();
    const ten = run({ estateItems }, 10 * E);
    expect(ten.deduction).toBe(10 * E);
    expect(ten.detail?.actualAmountTable).toBeUndefined();
    expect(ten.detail?.typedActualAmount).toBe(10 * E);
    // 자동값과 같은 금액을 넣으면(「이 값으로 채우기」) 산출표를 함께 보인다
    expect(run({ estateItems }, 20 * E).detail?.actualAmountTable?.actualAmount).toBe(20 * E);
  });

  it("가정 안내는 자동 산출값을 쓴 때만 낸다 — 다른 금액을 직접 넣으면 없다", () => {
    const over = { estateItems: [land("건물부지", 20 * E, { s: 20 * E }), forestForChildren], debts: 14 * E };
    expect(spouseNotices(run(over, 14 * E))).toHaveLength(1);
    // 다른 금액이면 가정 안내는 없다. 채무·비과세를 뺀 금액(6억)을 넘으면 그 안내만 낸다(N-33)
    const typed = spouseNotices(run(over, 10 * E));
    expect(typed).toHaveLength(1);
    expect(typed[0]).toContain("뺀 금액 600,000,000원");
    expect(spouseNotices(run(over, 6 * E))).toHaveLength(0);
  });

  it("A12: 중견기업 가업상속공제 200% 판정도 본 계산과 같은 값을 쓴다", () => {
    const familyBusiness = {
      heirId: "c1",
      businessType: "corporate", operatingYears: 20, enterpriseSize: "medium", averageRevenue3Y: 400_000_000_000,
      isEligibleIndustry: true, decedentMajorShareholdingMet: true, isListedOnExchange: false,
      decedentCEORequirementMet: true, heirIsAdult: true, heirTwoYearEngagement: true,
      heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true, unrelatedAssetsAcknowledged: true,
      postManagementAcknowledged: true, heirOtherEstateValue: 1 * E, heirDebt: 0,
    } as InheritanceTaxInput["deductionInput"]["familyBusiness"];
    const stock = {
      id: "fb", category: "unlisted_stock", name: "가업 법인주식", marketValue: 10 * E,
      familyBusinessCategory: "corporate_stock", isFamilyBusinessAsset: true,
      heirAllocations: [{ heirId: "c1", amount: 10 * E }],
    } as EstateItem;
    const over = {
      estateItems: [stock, land("토지", 21 * E)],
      deductionInput: { heirs: [spouse, c1, c2], familyBusiness },
    };
    const auto = run(over).result;
    const typed = run({ ...over, deductionInput: { ...over.deductionInput, spouseActualAmount: 9 * E } }).result;
    expect(auto.deductionDetail.spouseDeduction).toBe(9 * E);
    expect(auto.deductionDetail.familyBusinessDetail!.mediumGuard!.taxIfNoFBD).toBeGreaterThan(0);
    expect(auto.deductionDetail.familyBusinessDetail!.mediumGuard).toEqual(
      typed.deductionDetail.familyBusinessDetail!.mediumGuard,
    );
    expect(auto.finalTax).toBe(typed.finalTax);
  });

  it("A14: 비거주자는 배우자공제 0", () => {
    const r = run({ estateItems: [mortgaged({ s: 20 * E }), land("토지", 10 * E)], decedentType: "non_resident" });
    expect(r.deduction).toBe(0);
    expect(spouseNotices(r)).toHaveLength(0);
  });
});
