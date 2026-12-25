/**
 * U-48 anchor (비상장주식 리뷰 2026-11-28 · 결정 (가) 2026-11-29) — 상증령 §73④ 비상장주식 물납 한도.
 *
 * 법령(KoreanLaw MCP 상증령 제73조 ④): 「상속세 납부세액에서 상속세 과세가액[비상장주식등과 상속개시일 현재 상속인이
 *   거주하는 주택 및 그 부수토지의 가액(해당 자산에 담보된 채무액을 차감한 가액을 말한다)을 차감한 금액을 말한다]을
 *   차감한 금액을 초과할 수 없다」.
 * 종전: 과세가액(이미 §14 채무 차감)에서 비상장·거주주택 **총액**을 빼 담보채무가 이중으로 빠졌다 → 한도 과대.
 * 지금: 그 자산에 연결된 §14 자동공제 채무(collateralDebtDetail.amount = 저당 + 임대보증금, 공제를 켠 항목만)를
 *   자산별로 max(0, 평가액 − 채무) 한 §73④ 전용 순액으로 계산. 총액 필드는 충당순서용으로 그대로.
 * 실측 사례: finalTax 5억 · 과세가액 20억 · 비상장 10억 · 거주주택 8억(담보 4억) → 300,000,000 → 0원.
 * 물납 허용한도(allowedLimit)·별지9호 ㊵(acceptedRequest)·충당순서는 불변(결정세액 finalTax는 입력 — 이 엔진은 세액을 바꾸지 않는다).
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { derivePaymentInKindAssets } from "@/lib/tax-engine/credits/payment-in-kind";
import { calcPaymentInKindAssessment } from "@/lib/tax-engine/credits/payment-in-kind";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { DerivedCollateralDebt } from "@/lib/tax-engine/types/inheritance-gift.types";

const items = (lease = 0) =>
  [
    { id: "u", category: "unlisted_stock", name: "비상장", unlistedStockData: { totalShares: 1, ownedShares: 1 } },
    {
      id: "h", category: "real_estate_apartment", name: "거주아파트", isHeirResidenceProperty: true,
      deductSecuredClaimAsDebt: true, mortgageAmount: 400_000_000 - lease, leaseDeposit: lease || undefined,
    },
    { id: "l", category: "real_estate_land", name: "토지" },
  ] as unknown as EstateItem[];

const debt = (amount: number): DerivedCollateralDebt =>
  ({ estateItemId: "h", creditorName: "은행", amount, financialDebtAmount: 0 }) as DerivedCollateralDebt;

const result = (collateral: DerivedCollateralDebt[]) =>
  ({
    valuationResults: [
      { estateItemId: "u", valuatedAmount: 1_000_000_000 },
      { estateItemId: "h", valuatedAmount: 800_000_000 },
      { estateItemId: "l", valuatedAmount: 400_000_000 }, // 납부세액 5억보다 적어야 비상장주식이 물납 재산에 든다(§74①2호나목)
    ],
    collateralDebtDetail: collateral,
  }) as unknown as Pick<InheritanceTaxResult, "valuationResults" | "collateralDebtDetail">;

const assess = (collateral: DerivedCollateralDebt[], lease = 0) => {
  const assets = derivePaymentInKindAssets(items(lease), result(collateral), 0);
  return {
    assets,
    r: calcPaymentInKindAssessment({
      finalTax: 500_000_000,
      grossEstateValue: 2_200_000_000,
      exemptAmount: 0,
      priorGiftToHeirTotal: 0,
      taxableEstateValue: 2_000_000_000,
      assets,
      requestedAmount: 500_000_000,
    }),
  };
};

describe("U-48 §73④ 비상장 물납 한도 — 담보채무 차감 순액", () => {
  it("실측 사례: 거주주택 8억(담보 4억) → 한도 0원 (종전 300,000,000)", () => {
    const { assets, r } = assess([debt(400_000_000)]);
    expect(assets.heirResidenceValue).toBe(800_000_000); // 총액 — 충당순서용 유지
    expect(assets.heirResidenceNetOfSecured).toBe(400_000_000);
    expect(assets.unlistedStockNetOfSecured).toBe(1_000_000_000);
    // 5억 − (20억 − 10억 − 4억) = 5억 − 6억 < 0 → 0
    expect(r.unlistedStockCap).toBe(0);
  });

  it("담보채무 없음 → 순액 = 총액 · 한도 = 5억 − (20억 − 10억 − 8억) = 300,000,000", () => {
    const { assets, r } = assess([]);
    expect(assets.heirResidenceNetOfSecured).toBe(800_000_000);
    expect(r.unlistedStockCap).toBe(300_000_000);
  });

  it("허용한도·㊵ 물납액·충당순서는 불변(담보채무 유무 무관)", () => {
    const a = assess([debt(400_000_000)]).r;
    const b = assess([]).r;
    expect(a.allowedLimit).toBe(b.allowedLimit);
    expect(a.acceptedRequest).toBe(b.acceptedRequest);
    expect(a.fillOrder).toEqual(b.fillOrder);
    expect(a.fillOrder.find((s) => s.order === 6)?.availableValue).toBe(800_000_000);
  });

  it("채무가 평가액보다 크면 그 자산은 0(다른 자산으로 넘기지 않는다)", () => {
    const { assets } = assess([debt(900_000_000)]);
    expect(assets.heirResidenceNetOfSecured).toBe(0);
    expect(assets.unlistedStockNetOfSecured).toBe(1_000_000_000);
  });

  it("임대보증금이 들어간 채무를 빼면 「확인 필요」 안내 · 저당만이면 없음", () => {
    const withLease = assess([debt(400_000_000)], 100_000_000).r;
    expect(withLease.warnings.some((w) => w.includes("상증령 §73④") && w.includes("확인 필요"))).toBe(true);
    const mortgageOnly = assess([debt(400_000_000)]).r;
    expect(mortgageOnly.warnings.some((w) => w.includes("상증령 §73④"))).toBe(false);
  });

  it("비상장주식이 없으면 임대보증금 채무가 있어도 §73④ 안내 없음(한도가 걸리지 않는다)", () => {
    const noUnlisted = items(100_000_000).filter((it) => it.id !== "u");
    const res = result([debt(400_000_000)]);
    const assets = derivePaymentInKindAssets(
      noUnlisted,
      { ...res, valuationResults: res.valuationResults.filter((v) => v.estateItemId !== "u") },
      0,
    );
    expect(assets.unlistedStockValue).toBe(0);
    const r = calcPaymentInKindAssessment({
      finalTax: 500_000_000, grossEstateValue: 1_400_000_000, exemptAmount: 0,
      priorGiftToHeirTotal: 0, taxableEstateValue: 1_000_000_000, assets, requestedAmount: 500_000_000,
    });
    expect(r.warnings.some((w) => w.includes("상증령 §73④"))).toBe(false);
  });
});
