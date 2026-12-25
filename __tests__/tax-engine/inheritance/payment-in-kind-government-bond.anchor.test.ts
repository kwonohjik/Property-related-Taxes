/**
 * Pre-Do anchor — 물납 국채·공채 분류 (§74②1호 · §73⑤ 금융재산 제외)
 *
 * ## 법령 근거 (KoreanLaw 실측 — 상증령 MST 283637, 시행일 2026-02-27)
 *
 * 상증령 §73⑤ (법 §73①3호 위임) — **금융재산은 열거주의**:
 *   "금전과 금융회사등이 취급하는 예금·적금·부금·계금·출자금·특정금전신탁·보험금·공제금 및 어음"
 *   → **국채·공채는 열거에 없다** (어음은 있으나 채권은 없음).
 *
 * 상증령 §74①2호 — 물납 충당 가능 유가증권:
 *   "국채·공채·주권 및 내국법인이 발행한 채권 또는 증권 … **다만, 다음 각 목의 어느 하나에
 *    해당하는 유가증권은 제외한다.**"
 * 상증령 §74②1호 — 충당 순서 **1순위**: "국채 및 공채"
 *
 * → 국채·공채는 §74① 충당 자산이면서 §73⑤ 금융재산이 **아니다**. 이중계상 우려 없음
 *   (`inheritance-gift-estate.types.ts` 보류 주석의 검증 완료 — 2026-07-30).
 *
 * ## ⚠️ 가목 단서 — **상장 국채는 충당 대상이 아니다** (2026-07-30 추가 검증)
 *
 * MCP `get_law_text`는 이 조의 **목 단위 본문을 반환하지 않는다**. 법제처
 * `target=law&MST=283637&JO=007400` XML의 `<목내용>`으로 확보한 원문:
 *
 *   "가. **거래소에 상장된 것.** 다만, 최초로 거래소에 상장되어 물납허가통지서 발송일 전일
 *    현재 「자본시장과 금융투자업에 관한 법률」에 따라 처분이 제한된 경우에는 그러하지 아니하다."
 *
 * 이 단서는 제2호 **전체**(국채·공채 포함)에 걸린다 → 상장 국채는 §74①2호에서 제외되어
 * 충당 분자(요건1·한도1)에 들어가지 않고, §73①2호 한도2에서 **차감**된다(같은 문구
 * "거래소에 상장된 유가증권(법령에 따라 처분이 제한된 것은 제외한다)").
 * §74②2호가 "가목 단서 해당 유가증권(**제1호의 재산을 제외한다**)으로서 거래소에 상장된 것"
 * 이라며 1호를 빼는 것이 방증 — §74②1호의 "국채 및 공채"는 가목 관문 통과분을 가리킨다.
 *
 * 국고채는 통상 KRX 상장이라 이를 묻지 않으면 **납세자 유리 방향으로 과대**해진다
 * (충당 분자 과대 + 한도2 미차감) → `isGovernmentBondListed`로 명시 입력받는다(A-GB-2).
 *
 * ## 고정하는 결함 (현행 = 납세자 불리)
 *
 * `AssetCategory: "financial"`은 "예금·펀드·**채권** (§22 금융재산공제 대상)"로 정의되어
 * `classifyForPaymentInKind`가 `grossFinancialValue`로 보낸다. 그러나 §22 금융재산상속공제의
 * "금융재산"(금융실명법 기준·채권 포함)과 §73⑤ 물납 요건의 "금융재산"(열거·채권 제외)은
 * **정의가 다르다**. 같은 카테고리를 재사용해 물납 쪽에서 과대계상된다.
 *
 * 영향(둘 다 납세자 불리):
 *   - 요건3 `납부세액 > 금융재산` → 금융재산 과대 → **물납 부적격 오판정**
 *   - 한도2 `납부세액 − 순금융재산 − 상장유가증권` → 과대 차감 → **허용한도 과소**
 *
 * A-GB-1은 **Do 전 실패**한다(현행에 `isGovernmentBond` 없음). 구현 후 통과로 전환.
 */
import { describe, it, expect } from "vitest";
import { calcPaymentInKindAssessment } from "@/lib/tax-engine/credits/payment-in-kind";
import { derivePaymentInKindAssets } from "@/lib/tax-engine/credits/payment-in-kind";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import type { PaymentInKindInput } from "@/lib/tax-engine/types/inheritance-payment-in-kind.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift-estate.types";

// ─── 사안: 상속재산 30억 (부동산 16억 · 예금 4억 · 국채 5억 · 기타 5억), 납부세액 6억 ───
const FINAL_TAX = 600_000_000;
const GROSS_ESTATE = 3_000_000_000;
const REAL_ESTATE = 1_600_000_000;
const DEPOSIT = 400_000_000;
const GOV_BOND = 500_000_000;

function mkInput(over: Partial<PaymentInKindInput["assets"]>): PaymentInKindInput {
  return {
    finalTax: FINAL_TAX,
    grossEstateValue: GROSS_ESTATE,
    exemptAmount: 0,
    priorGiftToHeirTotal: 0,
    taxableEstateValue: GROSS_ESTATE,
    requestedAmount: 0,
    assets: {
      realEstateValue: REAL_ESTATE,
      eligibleSecuritiesValue: 0,
      governmentBondValue: 0,
      unlistedStockValue: 0,
      tradableListedValue: 0,
      restrictedListedValue: 0,
      grossFinancialValue: DEPOSIT,
      financialInstitutionDebt: 0,
      heirResidenceValue: 0,
      // §73④ 순액 — 담보채무 없음(= 총액) · U-48
      unlistedStockNetOfSecured: 0,
      heirResidenceNetOfSecured: 0,
      ineligibleManagementValue: 0, laterIneligibleValue: 0,
      ...over,
    },
  } as PaymentInKindInput;
}

// ══════════════════════════════════════════════════════════
describe("A-GB-0 — 분류에 따른 세액 영향 (수치 고정)", () => {
  it("오분류(국채를 §73⑤ 금융재산에 합산): 물납 부적격·한도 0", () => {
    const r = calcPaymentInKindAssessment(
      mkInput({ grossFinancialValue: DEPOSIT + GOV_BOND }),
    );
    // 요건3: 600,000,000 > 900,000,000 실패 → 부적격
    expect(r.eligible).toBe(false);
    expect(r.allowedLimit).toBe(0);
  });

  it("법령 분류(국채를 §74① 충당 유가증권): 적격·한도 2억", () => {
    const r = calcPaymentInKindAssessment(
      mkInput({ eligibleSecuritiesValue: GOV_BOND }),
    );
    // 요건3: 600,000,000 > 400,000,000 충족.
    // 한도2 = 600,000,000 − 400,000,000 − 0 = 200,000,000 → allowedLimit
    expect(r.eligible).toBe(true);
    expect(r.allowedLimit).toBe(200_000_000);
  });

  it("두 분류의 차이는 2억원 + 적격 판정 자체가 뒤집힌다", () => {
    const wrong = calcPaymentInKindAssessment(
      mkInput({ grossFinancialValue: DEPOSIT + GOV_BOND }),
    );
    const right = calcPaymentInKindAssessment(
      mkInput({ eligibleSecuritiesValue: GOV_BOND }),
    );
    expect(right.allowedLimit - wrong.allowedLimit).toBe(200_000_000);
    expect(wrong.eligible).toBe(false);
    expect(right.eligible).toBe(true);
  });
});

// ══════════════════════════════════════════════════════════
describe("A-GB-1 [Do 전 실패] — isGovernmentBond flag 자동도출", () => {
  const estateItems = [
    { id: "re1", category: "real_estate_land", name: "토지", marketValue: REAL_ESTATE },
    { id: "fin1", category: "financial", name: "예금", marketValue: DEPOSIT },
    // 국채 — financial 카테고리로 입력하되 §73⑤ 열거 외임을 flag로 표시
    {
      id: "gb1",
      category: "financial",
      name: "국고채권",
      marketValue: GOV_BOND,
      isGovernmentBond: true,
    },
  ] as unknown as EstateItem[];

  const result = {
    valuationResults: [
      { estateItemId: "re1", valuatedAmount: REAL_ESTATE },
      { estateItemId: "fin1", valuatedAmount: DEPOSIT },
      { estateItemId: "gb1", valuatedAmount: GOV_BOND },
    ],
    collateralDebtDetail: [],
  } as unknown as Parameters<typeof derivePaymentInKindAssets>[1];

  it("국채는 grossFinancialValue에서 제외된다 (§73⑤ 열거 외)", () => {
    const a = derivePaymentInKindAssets(estateItems, result, 0);
    expect(a.grossFinancialValue).toBe(DEPOSIT);
  });

  it("국채는 governmentBondValue로 분리 집계된다 (§74②1호 1순위)", () => {
    const a = derivePaymentInKindAssets(estateItems, result, 0);
    expect(a.governmentBondValue).toBe(GOV_BOND);
  });

  it("flag 없는 예금은 종전대로 금융재산이다 (회귀 가드)", () => {
    const onlyDeposit = derivePaymentInKindAssets(
      [estateItems[1]],
      {
        valuationResults: [{ estateItemId: "fin1", valuatedAmount: DEPOSIT }],
        collateralDebtDetail: [],
      } as unknown as Parameters<typeof derivePaymentInKindAssets>[1],
      0,
    );
    expect(onlyDeposit.grossFinancialValue).toBe(DEPOSIT);
    expect(onlyDeposit.governmentBondValue).toBe(0);
  });

  it("자동도출 결과로 계산하면 적격·한도 2억 (법령 분류와 일치)", () => {
    const a = derivePaymentInKindAssets(estateItems, result, 0);
    const r = calcPaymentInKindAssessment({
      finalTax: FINAL_TAX,
      grossEstateValue: GROSS_ESTATE,
      exemptAmount: 0,
      priorGiftToHeirTotal: 0,
      taxableEstateValue: GROSS_ESTATE,
      requestedAmount: 0,
      assets: a,
    } as PaymentInKindInput);
    expect(r.eligible).toBe(true);
    expect(r.allowedLimit).toBe(200_000_000);
  });

  it("충당순서 1호(국채·공채)에 실제 가액이 표시된다 (§74②1호)", () => {
    const a = derivePaymentInKindAssets(estateItems, result, 0);
    const r = calcPaymentInKindAssessment({
      finalTax: FINAL_TAX,
      grossEstateValue: GROSS_ESTATE,
      exemptAmount: 0,
      priorGiftToHeirTotal: 0,
      taxableEstateValue: GROSS_ESTATE,
      requestedAmount: 0,
      assets: a,
    } as PaymentInKindInput);
    const first = r.fillOrder.find((s) => s.order === 1);
    expect(first?.availableValue).toBe(GOV_BOND);
  });
});

// ══════════════════════════════════════════════════════════
describe("A-GB-2 — 상장 국채는 충당 대상이 아니다 (§74①2호가목 본문)", () => {
  function items(listed: boolean) {
    return [
      { id: "re1", category: "real_estate_land", name: "토지", marketValue: REAL_ESTATE },
      { id: "fin1", category: "financial", name: "예금", marketValue: DEPOSIT },
      {
        id: "gb1",
        category: "financial",
        name: "국고채권",
        marketValue: GOV_BOND,
        isGovernmentBond: true,
        isGovernmentBondListed: listed,
      },
    ] as unknown as EstateItem[];
  }
  const valuation = {
    valuationResults: [
      { estateItemId: "re1", valuatedAmount: REAL_ESTATE },
      { estateItemId: "fin1", valuatedAmount: DEPOSIT },
      { estateItemId: "gb1", valuatedAmount: GOV_BOND },
    ],
    collateralDebtDetail: [],
  } as unknown as Parameters<typeof derivePaymentInKindAssets>[1];

  function assess(listed: boolean) {
    const a = derivePaymentInKindAssets(items(listed), valuation, 0);
    return {
      assets: a,
      r: calcPaymentInKindAssessment({
        finalTax: FINAL_TAX,
        grossEstateValue: GROSS_ESTATE,
        exemptAmount: 0,
        priorGiftToHeirTotal: 0,
        taxableEstateValue: GROSS_ESTATE,
        requestedAmount: 0,
        assets: a,
      } as PaymentInKindInput),
    };
  }

  it("상장 국채는 tradableListedValue로 간다 — 충당 분자 제외", () => {
    const { assets } = assess(true);
    expect(assets.tradableListedValue).toBe(GOV_BOND);
    expect(assets.governmentBondValue).toBe(0);
    // §73⑤ 금융재산에서는 상장 여부와 무관하게 항상 빠진다(열거에 채권 없음)
    expect(assets.grossFinancialValue).toBe(DEPOSIT);
  });

  it("비상장 국채는 governmentBondValue로 간다 — 충당 1순위", () => {
    const { assets } = assess(false);
    expect(assets.governmentBondValue).toBe(GOV_BOND);
    expect(assets.tradableListedValue).toBe(0);
    expect(assets.grossFinancialValue).toBe(DEPOSIT);
  });

  it("🔴 상장 여부가 허용한도를 가른다 — 묻지 않으면 2억 과대", () => {
    // 상장: 한도2 = 6억 − 4억(예금) − 5억(상장 국채) = 음수 → 0
    expect(assess(true).r.allowedLimit).toBe(0);
    // 비상장: 한도2 = 6억 − 4억 − 0 = 2억
    expect(assess(false).r.allowedLimit).toBe(200_000_000);
  });

  it("적격 판정(요건3)은 상장 여부와 무관하다 — §73⑤ 제외가 공통이므로", () => {
    // 요건3 = 납부세액 > 금융재산. 국채가 금융재산에서 빠지는 것은 상장 여부와 무관하다.
    // → PR의 핵심 성과(부적격 오판정 정정)는 두 경로 모두에서 유지된다.
    expect(assess(true).r.eligible).toBe(true);
    expect(assess(false).r.eligible).toBe(true);
  });

  it("상장 국채는 충당순서 1호에 표시되지 않는다 (§74②1호는 가목 통과분)", () => {
    expect(assess(true).r.fillOrder.find((s) => s.order === 1)?.availableValue).toBe(0);
    expect(assess(false).r.fillOrder.find((s) => s.order === 1)?.availableValue).toBe(
      GOV_BOND,
    );
  });

  it("⑫ Zod — isGovernmentBondListed가 파싱 결과에 살아남는다", () => {
    const parsed = estateItemSchema.parse({
      id: "gb1",
      category: "financial",
      name: "국고채권",
      marketValue: GOV_BOND,
      isGovernmentBond: true,
      isGovernmentBondListed: true,
    });
    expect(
      (parsed as { isGovernmentBondListed?: boolean }).isGovernmentBondListed,
    ).toBe(true);
  });
});

// ══════════════════════════════════════════════════════════
describe("⑫ Zod 침묵 strip 가드 — isGovernmentBond 통과", () => {
  // z.object는 정의되지 않은 키를 **에러 없이 제거**한다. 스키마 누락 시 엔진에 도달하지 않고
  // 테스트도 통과해버리므로(침묵 오답), 통과 여부를 명시적으로 고정한다.
  const govBondItem = {
    id: "gb1",
    category: "financial",
    name: "국고채권",
    marketValue: GOV_BOND,
    isGovernmentBond: true,
  };

  it("financial 카테고리에서 isGovernmentBond가 파싱 결과에 살아남는다", () => {
    const parsed = estateItemSchema.parse(govBondItem);
    expect((parsed as { isGovernmentBond?: boolean }).isGovernmentBond).toBe(true);
  });

  it("미지정 시 undefined (optional — 기존 데이터 호환)", () => {
    const parsed = estateItemSchema.parse({
      id: "fin1",
      category: "financial",
      name: "예금",
      marketValue: DEPOSIT,
    });
    expect((parsed as { isGovernmentBond?: boolean }).isGovernmentBond).toBeUndefined();
  });
});
