/**
 * @vitest-environment jsdom
 *
 * 비상장주식 이력 조회 모달 — 마법사가 실제로 저장한 모양(form.stockItems · 엔진 valuationResults)의
 * 이력이 후보 카드로 뜨고, 카드 금액이 그 이력의 엔진 평가액인가.
 * 짝: `__tests__/calc/unlisted-stock-valuation-lookup-stockitems.anchor.test.ts`(route 결과 기반 후보 수·금액).
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { within } from "@testing-library/react";

vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: vi.fn() },
}));

import { calculationRepository } from "@/lib/storage/calculation-repository";
import { UnlistedStockHistoryModal } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockHistoryModal";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { toDate } from "@/lib/api/date-coerce";
import type { CalculationRecord } from "@/lib/storage/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

afterEach(() => cleanup());

const d = (s: string) => toDate(s, "anchor");

const V2: UnlistedStockValuationInput = {
  corpName: "㈜비상장",
  businessStartDate: d("2000-01-01"),
  evaluationDate: d("2025-06-30"),
  faceValuePerShare: 5_000,
  totalShares: 10_000,
  ownedShares: 5_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2024", fiscalYearEndDate: d("2024-12-31"), taxableIncome: 500_000_000 },
    { fiscalYearLabel: "2023", fiscalYearEndDate: d("2023-12-31"), taxableIncome: 300_000_000 },
    { fiscalYearLabel: "2022", fiscalYearEndDate: d("2022-12-31"), taxableIncome: 100_000_000 },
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

const formal = (id: string, corpName: string): EstateItem =>
  ({
    id,
    category: "unlisted_stock",
    name: "비상장",
    unlistedValuationMode: "formal",
    unlistedStockData: { totalShares: 0, ownedShares: 0, weightedNetIncome: 0, netAssetValue: 0, capitalizationRate: 0.1 },
    unlistedStockValuationV2: { ...V2, corpName },
  }) as unknown as EstateItem;

const cash = { id: "m", category: "cash", name: "현금", marketValue: 100_000_000 } as EstateItem;

const subForm = (stockItems: EstateItem[]): GiftSubFormState => {
  const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
  return { ...base, giftDate: "2025-05-15", donor: "grandparent", stockItems };
};

/** 증여 마법사 자동 저장 모양 — inputData = 폼 전체, resultData = 건 0 엔진 결과 */
function giftRecord(): CalculationRecord {
  const form: FormState = {
    ...INITIAL_FORM,
    giftDate: "2025-06-30",
    donor: "father",
    giftItems: [cash],
    stockItems: [formal("stk-main", "㈜비상장")],
    simultaneousGiftForms: [subForm([formal("stk-sub", "㈜추가")])],
  };
  const result = calcGiftTax(buildGiftTaxInput(form));
  return {
    id: "r1",
    userId: "local-user",
    taxType: "gift",
    title: "증여 이력",
    inputData: form as unknown as Record<string, unknown>,
    resultData: result as unknown as Record<string, unknown>,
    taxLawVersion: "2025-06-30",
    linkedCalculationId: null,
    clientId: null,
    createdAt: "2025-07-01T00:00:00.000Z",
    updatedAt: "2025-07-01T00:00:00.000Z",
  };
}

describe("이력 조회 모달 — form.stockItems 저장 이력의 후보 카드", () => {
  it("건 0 주식 카드: 엔진 평가액 표시 · 추가 건 주식 카드: 금액 없음 안내 (수정 전 「이력이 없습니다」)", async () => {
    vi.mocked(calculationRepository.list).mockResolvedValue([giftRecord()]);
    render(
      <UnlistedStockHistoryModal
        open={true}
        onOpenChange={() => {}}
        currentCorpName={undefined}
        currentClientId={null}
        excludeCalculationIds={[]}
        onSelect={() => {}}
      />,
    );
    await screen.findByTestId("same-corp-section");
    expect(screen.queryByTestId("empty-history-notice")).toBeNull();

    const main = within(screen.getByTestId("candidate-card-r1-stk-main"));
    expect(main.getByText("㈜비상장")).toBeInTheDocument();
    expect(main.getByText("272,631원")).toBeInTheDocument();
    expect(main.getByText("1,363,155,000원")).toBeInTheDocument();

    const sub = within(screen.getByTestId("candidate-card-r1-stk-sub"));
    expect(sub.getByText("㈜추가")).toBeInTheDocument();
    expect(sub.getByText(/평가 결과 누락/)).toBeInTheDocument();
  });
});
