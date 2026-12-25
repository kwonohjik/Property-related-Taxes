/**
 * 상속세 물납 (상증법 §73 / 상증령 §73·§74) anchor — Pre-Do
 * 설계: docs/02-design/features/inheritance-payment-in-kind.engine.design.md §6
 *
 * 분모 확정(조심2016서3563·2024중4490):
 *   - 납부세액 = 산출세액 − 세액공제 = finalTax (산출세액 아님)
 *   - §73①1호 분모 estateBase = grossEstateValue − exemptAmount + priorGiftToHeirTotal (해당 상속재산가액)
 *   - §73④ 비상장 캡 기준 = taxableEstateValue (과세가액, ≠1호 분모)
 *
 * ⚠️ Pre-Do: calcPaymentInKindAssessment 미구현 → 본 파일은 실패(모듈 미존재) 확보가 목적.
 *   PIK-12(거주자 신고기한)는 엔진 input에 decedentType 없어 UI E2E로 이관.
 *   PIK-14(산출세액≠납부세액)는 input에 산출세액 필드 없어 PIK-05에 통합(finalTax 기준 확인).
 */
import { describe, it, expect } from "vitest";
import {
  calcPaymentInKindAssessment,
  derivePaymentInKindAssets,
  isPaymentInKindEligible,
} from "@/lib/tax-engine/credits/payment-in-kind";
import type {
  EstateItem,
  InheritanceTaxResult,
  PaymentInKindInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";

// §4.3 예시: 상속재산 20억 · 납부세액 4억 · 충당가능 부동산·유가증권 15억(부동산14+처분제한상장1)
const base: PaymentInKindInput = {
  finalTax: 400_000_000,
  grossEstateValue: 2_000_000_000,
  exemptAmount: 0,
  priorGiftToHeirTotal: 0,
  taxableEstateValue: 2_000_000_000,
  assets: {
    realEstateValue: 1_400_000_000,
    eligibleSecuritiesValue: 100_000_000, // 처분제한 상장(충당가능)
    governmentBondValue: 0,
    unlistedStockValue: 200_000_000,
    tradableListedValue: 50_000_000,
    restrictedListedValue: 0, // 처분제한 없는 상장(§73①2호 차감)
    grossFinancialValue: 200_000_000,
    financialInstitutionDebt: 0,
    heirResidenceValue: 100_000_000,
    // §73④ 순액 — 담보채무 없음(= 총액) · U-48
    unlistedStockNetOfSecured: 200_000_000,
    heirResidenceNetOfSecured: 100_000_000,
    ineligibleManagementValue: 0, laterIneligibleValue: 0,
  },
};

describe("물납 — 요건 판정 (§73①1~3호)", () => {
  it("PIK-01 납부세액 2천만원 이하 → 부적격(요건2)", () => {
    const input = { ...base, finalTax: 20_000_000 };
    expect(isPaymentInKindEligible(input)).toBe(false);
    expect(calcPaymentInKindAssessment(input).eligible).toBe(false);
  });

  it("PIK-02 경계 — 정확히 2천만원 부적격, 초과 충족(요건2)", () => {
    expect(
      calcPaymentInKindAssessment({ ...base, finalTax: 20_000_000 }).requirement
        .meetsMinTax,
    ).toBe(false);
    expect(
      calcPaymentInKindAssessment({ ...base, finalTax: 20_000_001 }).requirement
        .meetsMinTax,
    ).toBe(true);
  });

  it("PIK-03 부동산·유가증권 ≤ 상속재산 1/2 → 부적격(요건1)", () => {
    // 충당가능 = 8억+1억 = 9억 ≤ estateBase/2 = 10억
    const r = calcPaymentInKindAssessment({
      ...base,
      assets: { ...base.assets, realEstateValue: 800_000_000 },
    });
    expect(r.requirement.realEstateSecuritiesValue).toBe(900_000_000);
    expect(r.requirement.halfThreshold).toBe(1_000_000_000);
    expect(r.requirement.meetsOverHalf).toBe(false);
    expect(r.eligible).toBe(false);
  });

  it("PIK-04 납부세액 ≤ 금융재산 → 부적격(요건3)", () => {
    // finalTax 1.5억 ≤ netFinancial 2억
    const r = calcPaymentInKindAssessment({ ...base, finalTax: 150_000_000 });
    expect(r.requirement.meetsTaxOverFinancial).toBe(false);
    expect(r.eligible).toBe(false);
  });
});

describe("물납 — 허용한도 min 산식 (상증령 §73①)", () => {
  it("PIK-05 적격 + allowed = min(1호 안분, 2호 차감) = 1.5억", () => {
    const r = calcPaymentInKindAssessment(base);
    expect(r.eligible).toBe(true);
    expect(r.estateBase).toBe(2_000_000_000); // gross − 비과세 + 사전증여
    // 1호: 4억 × 15억 / 20억 = 3억
    expect(r.limit1).toBe(300_000_000);
    // 2호: 4억 − 2억(순금융) − 0.5억(처분제한없는 상장) = 1.5억
    expect(r.limit2).toBe(150_000_000);
    expect(r.allowedLimit).toBe(150_000_000);
    // PIK-14 통합: limit은 finalTax(결정세액) 기준 — 산출세액 아님
  });

  it("PIK-06 1호 < 2호 → allowed = limit1", () => {
    // 충당가능 11억(부동산10+상장1, >10억 요건1 충족), 순금융 1억·상장차감 0
    const r = calcPaymentInKindAssessment({
      ...base,
      assets: {
        ...base.assets,
        realEstateValue: 1_000_000_000,
        grossFinancialValue: 100_000_000,
        tradableListedValue: 0,
        restrictedListedValue: 0,
      },
    });
    expect(r.limit1).toBe(220_000_000); // 4억 × 11억 / 20억
    expect(r.limit2).toBe(300_000_000); // 4억 − 1억 − 0
    expect(r.allowedLimit).toBe(220_000_000);
  });

  it("PIK-13 분모 보정 — 사전증여·비과세 반영 estateBase", () => {
    // gross 18억 − 비과세 1억 + 사전증여(상속인) 3억 = 20억
    const r = calcPaymentInKindAssessment({
      ...base,
      grossEstateValue: 1_800_000_000,
      exemptAmount: 100_000_000,
      priorGiftToHeirTotal: 300_000_000,
    });
    expect(r.estateBase).toBe(2_000_000_000);
    expect(r.limit1).toBe(300_000_000); // 4억 × 15억 / 20억
    expect(r.requirement.halfThreshold).toBe(1_000_000_000);
  });
});

describe("물납 — 비상장 별도 캡 (§73④, 기준=과세가액)", () => {
  it("PIK-07 비상장 캡 = max(0, finalTax − (과세가액 − 비상장 − 거주주택))", () => {
    // 과세가액 5억 − 비상장 3억 − 거주주택 1억 = 1억 → cap = 4억 − 1억 = 3억
    const r = calcPaymentInKindAssessment({
      ...base,
      taxableEstateValue: 500_000_000,
      assets: {
        ...base.assets,
        unlistedStockValue: 300_000_000,
        heirResidenceValue: 100_000_000,
        // §73④ 순액 — 담보채무 없음(= 총액) · U-48
        unlistedStockNetOfSecured: 300_000_000,
        heirResidenceNetOfSecured: 100_000_000,
      },
    });
    expect(r.unlistedStockCap).toBe(300_000_000);
  });

  it("PIK-07b 다른 재산으로 충당 가능 시 캡 = 0", () => {
    const r = calcPaymentInKindAssessment(base);
    // max(0, 4억 − (20억 − 2억 − 1억)) = max(0, 4억 − 17억) = 0
    expect(r.unlistedStockCap).toBe(0);
  });
});

describe("물납 — 충당순서 (상증령 §74②)", () => {
  it("PIK-08 6단계 — 비상장 5위·상속인 거주주택 6위", () => {
    const r = calcPaymentInKindAssessment(base);
    expect(r.fillOrder).toHaveLength(6);
    expect(r.fillOrder.map((s) => s.order)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(r.fillOrder[4].order).toBe(5); // 비상장주식
    expect(r.fillOrder[5].order).toBe(6); // 상속인 거주 주택·부수토지
  });
});

describe("물납 — 보정·경고·희망액", () => {
  it("PIK-09 처음부터 부적당 → 분자·요건1 차감(§71 · 조심2018서2437)", () => {
    const r = calcPaymentInKindAssessment({
      ...base,
      assets: { ...base.assets, ineligibleManagementValue: 500_000_000 },
    });
    // 충당가능 = 15억 − 5억 = 10억
    expect(r.requirement.realEstateSecuritiesValue).toBe(1_000_000_000);
    expect(r.requirement.meetsOverHalf).toBe(false); // 10억 > 10억 거짓(경계)
  });

  it("PIK-09b 상속 뒤 부적당 → 한도에서만 차감, 요건1은 차감 前(§73③)", () => {
    const r = calcPaymentInKindAssessment({
      ...base,
      assets: { ...base.assets, laterIneligibleValue: 500_000_000 },
    });
    // 요건1 15억 > 10억 · 한도① = 4억 × (15억 − 5억) ÷ 20억 = 2억
    expect(r.requirement.realEstateSecuritiesValue).toBe(1_500_000_000);
    expect(r.requirement.meetsOverHalf).toBe(true);
    expect(r.limit1).toBe(200_000_000);
  });

  it("PIK-10 비상장 보유 → 충당순서 최후순위·관리처분 경고(§74②5호·§71)", () => {
    const r = calcPaymentInKindAssessment(base);
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  it("PIK-11 희망액 > 허용한도 → acceptedRequest = 허용한도", () => {
    const r = calcPaymentInKindAssessment({
      ...base,
      requestedAmount: 300_000_000,
    });
    expect(r.allowedLimit).toBe(150_000_000);
    expect(r.acceptedRequest).toBe(150_000_000); // 별지9호 ㊵
  });
});

// PIK-12 신청기한(거주자 6개월 / 비거주자 9개월): 엔진 input에 decedentType 없음
//   → UI E2E(e2e/inheritance-payment-in-kind.spec.ts PIK-UI)로 이관. 엔진 anchor 제외.

// ============================================================
// 갭4 — 상속인 거주주택 자동분류 (§74②6호). KoreanLaw §73·§74 검증 2026-06-19.
//   subset 태그: realEstateValue에 유지(요건1 분자) + heirResidenceValue 별도 추적.
//   §74②3호 "국내부동산(제6호 제외)" → 충당순서 3호서 거주주택 제외, 6호 분리.
// ============================================================
describe("물납 — 상속인 거주주택 자동분류 (§74②6호, 갭4)", () => {
  const estateItems = [
    {
      id: "h1",
      category: "real_estate_apartment",
      name: "거주아파트",
      isHeirResidenceProperty: true,
    },
    { id: "h2", category: "real_estate_land", name: "나대지" },
  ] as unknown as EstateItem[];
  const valResult = {
    valuationResults: [
      { estateItemId: "h1", valuatedAmount: 500_000_000 },
      { estateItemId: "h2", valuatedAmount: 900_000_000 },
    ],
  } as unknown as Pick<InheritanceTaxResult, "valuationResults">;

  const mkInput = (assets: PaymentInKindInput["assets"]): PaymentInKindInput => ({
    finalTax: 400_000_000,
    grossEstateValue: 2_000_000_000,
    exemptAmount: 0,
    priorGiftToHeirTotal: 0,
    taxableEstateValue: 2_000_000_000,
    assets,
  });

  it("[4-1] flag=true → heirResidenceValue=평가액, realEstate에 포함(subset)", () => {
    const a = derivePaymentInKindAssets(estateItems, valResult, 0);
    expect(a.heirResidenceValue).toBe(500_000_000);
    expect(a.realEstateValue).toBe(1_400_000_000); // 거주주택 포함 — 요건1 분자(§73①1호)
  });

  it("[4-1b] 충당순서 — 순위3 국내부동산은 거주주택 제외(§74②3호), 순위6은 거주주택", () => {
    const a = derivePaymentInKindAssets(estateItems, valResult, 0);
    const r = calcPaymentInKindAssessment(mkInput(a));
    expect(r.fillOrder.find((s) => s.order === 3)!.availableValue).toBe(900_000_000);
    expect(r.fillOrder.find((s) => s.order === 6)!.availableValue).toBe(500_000_000);
  });

  it("[4-5] 요건1 분자·eligible·limit1은 거주주택 flag 영향 없음 (numeric 불변)", () => {
    const withFlag = derivePaymentInKindAssets(estateItems, valResult, 0);
    const noFlag = derivePaymentInKindAssets(
      estateItems.map((i) => ({ ...i, isHeirResidenceProperty: false })) as EstateItem[],
      valResult,
      0,
    );
    const rWith = calcPaymentInKindAssessment(mkInput(withFlag));
    const rNo = calcPaymentInKindAssessment(mkInput(noFlag));
    expect(rWith.requirement.realEstateSecuritiesValue).toBe(
      rNo.requirement.realEstateSecuritiesValue,
    );
    expect(rWith.eligible).toBe(rNo.eligible);
    expect(rWith.limit1).toBe(rNo.limit1);
  });

  it("[4-3] §73④ 비상장 캡 — heirResidenceValue 차감 반영", () => {
    const cap = (heirResidenceValue: number) =>
      calcPaymentInKindAssessment({
        finalTax: 400_000_000,
        grossEstateValue: 2_000_000_000,
        exemptAmount: 0,
        priorGiftToHeirTotal: 0,
        taxableEstateValue: 600_000_000,
        assets: {
          realEstateValue: 1_400_000_000,
          eligibleSecuritiesValue: 0,
          governmentBondValue: 0,
          unlistedStockValue: 300_000_000,
          tradableListedValue: 0,
          restrictedListedValue: 0,
          grossFinancialValue: 0,
          financialInstitutionDebt: 0,
          heirResidenceValue,
          // §73④ 순액 — 담보채무 없음(= 총액) · U-48
          unlistedStockNetOfSecured: 300_000_000,
          heirResidenceNetOfSecured: heirResidenceValue,
          ineligibleManagementValue: 0, laterIneligibleValue: 0,
        },
      }).unlistedStockCap;
    // cap = max(0, 400M − (600M − 300M − heirResidence))
    expect(cap(0)).toBe(100_000_000);
    expect(cap(500_000_000)).toBe(600_000_000);
  });
});

// ============================================================
// H-41 — §74①2호나목 단서: 비상장주식 조건부 충당가능 유가증권(요건1/한도1 분자)
//   부동산+충당유가증권으로 finalTax 충당이 부족한 경우에만 비상장 산입.
// ============================================================
describe("물납 — 비상장 조건부 충당가능 (§74①2호나목 단서, H-41)", () => {
  const unlistedHeavy = (over: Partial<PaymentInKindInput["assets"]> = {}) => ({
    finalTax: 400_000_000,
    grossEstateValue: 2_000_000_000,
    exemptAmount: 0,
    priorGiftToHeirTotal: 0,
    taxableEstateValue: 2_000_000_000,
    assets: {
      realEstateValue: 100_000_000, // 부동산 1억 (부족)
      eligibleSecuritiesValue: 0,
      governmentBondValue: 0,
      unlistedStockValue: 1_200_000_000, // 비상장 12억 (위주)
      tradableListedValue: 0,
      restrictedListedValue: 0,
      grossFinancialValue: 0,
      financialInstitutionDebt: 0,
      heirResidenceValue: 0,
      // §73④ 순액 — 담보채무 없음(= 총액) · U-48
      unlistedStockNetOfSecured: 1_200_000_000,
      heirResidenceNetOfSecured: 0,
      ineligibleManagementValue: 0, laterIneligibleValue: 0,
      ...over,
    },
  });

  it("H-41a: 비상장-위주 상속 — 부동산<finalTax → 비상장 산입 → 요건1 충족·물납 자격", () => {
    const r = calcPaymentInKindAssessment(unlistedHeavy());
    // baseEligible 1억 < finalTax 4억 → 비상장 12억 산입 → 분자 13억
    expect(r.requirement.realEstateSecuritiesValue).toBe(1_300_000_000);
    expect(r.requirement.halfThreshold).toBe(1_000_000_000);
    expect(r.requirement.meetsOverHalf).toBe(true); // 종전(비상장 미산입) 1억 → 거부였음
    expect(r.eligible).toBe(true);
    expect(r.limit1).toBe(260_000_000); // 4억 × 13억 / 20억
  });

  it("H-41b: 부동산이 finalTax 충당 충분 → 비상장 미산입(조건부 제외)", () => {
    // 부동산 5억 ≥ finalTax 4억 → 비상장 12억 분자 제외 → 분자 5억
    const r = calcPaymentInKindAssessment(
      unlistedHeavy({ realEstateValue: 500_000_000 }),
    );
    expect(r.requirement.realEstateSecuritiesValue).toBe(500_000_000);
  });
});

// ============================================================
// H-43 — §73①2호 한도2 금융회사 채무(§10①1호) 차감 + 요건3 gross/한도2 net 분리
// ============================================================
describe("물납 — 금융회사 채무 차감·gross/net 분리 (§73①2호, H-43)", () => {
  it("H-43a: 한도2 = finalTax − (금융재산 − 금융회사채무) − 상장 (채무 차감으로 한도 확대)", () => {
    const r = calcPaymentInKindAssessment({
      ...base,
      assets: {
        ...base.assets,
        grossFinancialValue: 200_000_000,
        financialInstitutionDebt: 100_000_000, // §10①1호 금융회사 채무
      },
    });
    // 한도2 = 4억 − (2억 − 1억) − 0.5억(상장) = 2.5억 (종전 채무 미차감 시 1.5억)
    expect(r.limit2).toBe(250_000_000);
    // limit1 = 4억 × 15억 / 20억 = 3억 → allowed = min(3억, 2.5억) = 2.5억
    expect(r.allowedLimit).toBe(250_000_000);
  });

  it("H-43b: 요건3은 gross 금융재산 기준 (금융회사 채무 차감 前)", () => {
    // finalTax 1.5억, gross 2억, 채무 1억(net 1억). 요건3 gross 기준 → 1.5억 > 2억 거짓
    const r = calcPaymentInKindAssessment({
      ...base,
      finalTax: 150_000_000,
      assets: {
        ...base.assets,
        grossFinancialValue: 200_000_000,
        financialInstitutionDebt: 100_000_000,
      },
    });
    expect(r.requirement.financialValue).toBe(200_000_000); // gross echo
    expect(r.requirement.meetsTaxOverFinancial).toBe(false); // net(1억) 오적용이면 true였음
    expect(r.eligible).toBe(false);
  });

  it("H-43c (자동도출): collateralDebtDetail.financialDebtAmount → financialInstitutionDebt 합산", () => {
    const items = [
      { id: "d1", category: "deposit", name: "예금" },
    ] as unknown as EstateItem[];
    const valResult = {
      valuationResults: [{ estateItemId: "d1", valuatedAmount: 300_000_000 }],
      collateralDebtDetail: [
        { estateItemId: "x", creditorName: "은행", amount: 200_000_000, financialDebtAmount: 120_000_000 },
        { estateItemId: "y", creditorName: "임대", amount: 100_000_000, financialDebtAmount: 0 },
      ],
    } as unknown as Pick<InheritanceTaxResult, "valuationResults" | "collateralDebtDetail">;
    const a = derivePaymentInKindAssets(items, valResult, 0);
    expect(a.grossFinancialValue).toBe(300_000_000);
    expect(a.financialInstitutionDebt).toBe(120_000_000); // 저당 금융채무만(임대보증금 0 제외)
  });
});
