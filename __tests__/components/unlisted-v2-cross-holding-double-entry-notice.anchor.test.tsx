/**
 * @vitest-environment jsdom
 *
 * U-13 후속 anchor — 상호출자·10% 초과 보유주식 ②평가차액 자동 주입과 사용자 입력 평가차액의 이중 가산.
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-13」 남은 한계
 *
 * 엔진(unlisted-orchestrator STEP 6)은 ② = 사용자 평가차액(행 합 또는 총액) + 주입액 Σ(Max(장부, 보충적) − 장부)로
 * 순자산을 계산한다. 같은 주식의 차액을 행·총액에 또 넣으면 두 번 더해진다(실측 마 1,300,000,000 → 1,800,000,000).
 * 행의 계정과목은 자유 입력이라 «그 주식 행»을 식별할 필드가 없다 → 엔진·⑧·⑫는 조용히 빼거나 막지 않고,
 * 입력 화면이 주입 대상 주식을 알려 다시 넣지 않게 한다(평가차액 칸 + 상호출자 결과 카드).
 *
 * 시나리오(U-13 문서): 자산 10억·부채 2억, B법인 50% 보유(장부 1억)·상대 입력(순자산 20억−부채 5억·10만주·순손익 0)
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { UnlistedStockV2Card } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { selectCrossHoldingInjectionTargets } from "@/lib/tax-engine/property-valuation/cross-holding-equations";
import { toDate } from "@/lib/api/date-coerce";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { OtherUnlistedHolding } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";

afterEach(cleanup);

const ZERO_RAW = {
  bsTotalAssets: 0, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
  prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0, corporateTaxPayable: 0, farmingSurtax: 0,
  localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0, otherProvision: 0, reserveExcluded: 0,
  allowanceExcluded: 0, deferredTaxAdjustment: 0,
};

const COUNTERPARTY = {
  netAssetExStock: 2_000_000_000, totalLiabilities: 500_000_000, issuedShares: 100_000,
  netIncomePerShare: 0, isRealEstateHeavy: false, netAssetOnly: false, crossHeldOfTarget: 0,
};

const B_OVER10: OtherUnlistedHolding = {
  rowId: "b", issuerCorpName: "B법인", holdingShares: 50_000, totalShares: 100_000, bookValue: 100_000_000,
  counterparty: COUNTERPARTY,
};

function makeInput(
  holdings: OtherUnlistedHolding[] | undefined,
  raw: Partial<UnlistedStockValuationInput["netAssetValueRaw"]> = {},
): UnlistedStockValuationInput {
  return {
    corpName: "A법인",
    businessStartDate: toDate("2000-01-01", "businessStartDate"),
    evaluationDate: toDate("2024-01-20", "evaluationDate"),
    faceValuePerShare: 5_000,
    totalShares: 100_000,
    ownedShares: 10_000,
    isRealEstateHeavy: false,
    fiscalYears: [
      { fiscalYearLabel: "2023", fiscalYearEndDate: toDate("2023-12-31", "fiscalYearEndDate"), taxableIncome: 0 },
      { fiscalYearLabel: "2022", fiscalYearEndDate: toDate("2022-12-31", "fiscalYearEndDate"), taxableIncome: 0 },
      { fiscalYearLabel: "2021", fiscalYearEndDate: toDate("2021-12-31", "fiscalYearEndDate"), taxableIncome: 0 },
    ],
    capitalChanges: [],
    netAssetValueRaw: { ...ZERO_RAW, bsTotalAssets: 1_000_000_000, bsTotalLiabilities: 200_000_000, ...raw },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "small",
    otherUnlistedHoldings: holdings,
  };
}

describe("엔진 — 사용자 평가차액을 조용히 빼지 않는다(그래서 화면 안내가 필요하다)", () => {
  it("주입만: 주입액 500,000,000 · 마 1,300,000,000 · 총평가액 104,000,000", () => {
    const r = evaluateUnlistedStockV2(makeInput([B_OVER10]));
    expect(r.crossHoldingReflection?.assetValuationDeltaInjection).toBe(500_000_000);
    expect(r.netAssetTotal).toBe(1_300_000_000);
    expect(r.totalValuation).toBe(104_000_000);
  });

  it("같은 주식 차액을 행에도 넣으면 두 번 더해진다: 마 1,800,000,000 · 총평가액 144,000,000", () => {
    const rows = [
      { rowId: "r1", category: "asset" as const, accountName: "B법인 주식", bookAmount: 100_000_000, evaluationAmount: 600_000_000 },
    ];
    const r = evaluateUnlistedStockV2(makeInput([B_OVER10], { evaluationDeltaRows: rows }));
    expect(r.netAssetTotal).toBe(1_800_000_000);
    expect(r.totalValuation).toBe(144_000_000);
  });

  it("같은 차액을 총액 칸에 넣어도 같다: 마 1,800,000,000 · 총평가액 144,000,000", () => {
    const r = evaluateUnlistedStockV2(makeInput([B_OVER10], { assetValuationDelta: 500_000_000 }));
    expect(r.netAssetTotal).toBe(1_800_000_000);
    expect(r.totalValuation).toBe(144_000_000);
  });
});

describe("참 상호출자(상대가 평가대상 주식 a > 0 보유) — 중복 입력은 주입액 자체도 키운다", () => {
  // 사용자 ② 입력이 TARGET 순자산(netAssetExStock)으로 들어가 상대 평가 → 주입액까지 연립식으로 번진다.
  const CROSS: OtherUnlistedHolding = { ...B_OVER10, counterparty: { ...COUNTERPARTY, crossHeldOfTarget: 20_000 } };
  const rows = [
    { rowId: "r1", category: "asset" as const, accountName: "B법인 주식", bookAmount: 100_000_000, evaluationAmount: 600_000_000 },
  ];

  it("주입만: 주입액 216,250,000 · 마 1,016,250,000 · 총평가액 81,290,000", () => {
    const r = evaluateUnlistedStockV2(makeInput([CROSS]));
    expect(r.crossHoldingReflection?.assetValuationDeltaInjection).toBe(216_250_000);
    expect(r.netAssetTotal).toBe(1_016_250_000);
    expect(r.totalValuation).toBe(81_290_000);
  });

  it("같은 주식 행 중복: 주입액 224,350,000(+8,100,000) · 마 1,524,350,000 · 총평가액 121,940,000", () => {
    const r = evaluateUnlistedStockV2(makeInput([CROSS], { evaluationDeltaRows: rows }));
    expect(r.crossHoldingReflection?.assetValuationDeltaInjection).toBe(224_350_000);
    expect(r.netAssetTotal).toBe(1_524_350_000);
    expect(r.totalValuation).toBe(121_940_000);
  });
});

describe("주입 대상 술어 — 엔진과 화면이 같은 집합을 본다", () => {
  const LE10: OtherUnlistedHolding = { ...B_OVER10, rowId: "c", issuerCorpName: "C법인", holdingShares: 10_000 };
  const NO_CP: OtherUnlistedHolding = { ...B_OVER10, rowId: "d", issuerCorpName: "D법인", counterparty: undefined };

  it("상대 입력 + 10% 초과만 대상 · 엔진 appliedHoldings와 같다", () => {
    const holdings = [B_OVER10, LE10, NO_CP];
    expect(selectCrossHoldingInjectionTargets(holdings).map((h) => h.rowId)).toEqual(["b"]);
    const r = evaluateUnlistedStockV2(makeInput(holdings));
    expect(r.crossHoldingReflection?.appliedHoldings.map((h) => h.rowId)).toEqual(["b"]);
  });
});

describe("입력 화면 안내", () => {
  it("🔴 주입 대상이 있으면 평가차액 칸에 「B법인」 중복 입력 안내 + 상호출자 결과 카드 안내", () => {
    render(<UnlistedStockV2Card input={makeInput([B_OVER10])} onChange={() => {}} />);
    const notice = screen.getByTestId("valuation-delta-cross-holding-notice");
    expect(notice.textContent).toContain("「B법인」");
    expect(notice.textContent).toContain("두 번 더해집니다");
    expect(screen.getByTestId("cross-holding-double-entry-notice").textContent).toContain("두 번 더해집니다");
    // 6번 순자산가액 표 ② 칸(총액 모드에서 편집 가능 — 같은 assetValuationDelta)에도 같은 대상 안내
    const netAssetNotice = screen.getByTestId("net-asset-delta-cross-holding-notice");
    expect(netAssetNotice.textContent).toContain("「B법인」");
    expect(netAssetNotice.textContent).toContain("두 번 더해집니다");
    expect(netAssetNotice.textContent).toContain("미리보기에는 이 자동 주입액이");
  });

  it("주입액 0(장부가액 50억 ≥ 보충적 평가액): 결과 카드 «이미 더해졌습니다» 안내 없음 · 표 안내는 조건형 문구", () => {
    const input = makeInput([{ ...B_OVER10, bookValue: 5_000_000_000 }]);
    expect(evaluateUnlistedStockV2(input).crossHoldingReflection?.assetValuationDeltaInjection).toBe(0);
    render(<UnlistedStockV2Card input={input} onChange={() => {}} />);
    expect(screen.queryByTestId("cross-holding-double-entry-notice")).toBeNull();
    for (const id of ["valuation-delta-cross-holding-notice", "net-asset-delta-cross-holding-notice"]) {
      expect(screen.getByTestId(id).textContent).toContain("장부가액보다 크면 그 차액이");
    }
  });

  it("발행법인명이 비면 결과 카드와 같은 순번 이름(rowId 노출 없음)", () => {
    render(<UnlistedStockV2Card input={makeInput([{ ...B_OVER10, issuerCorpName: " " }])} onChange={() => {}} />);
    const text = screen.getByTestId("valuation-delta-cross-holding-notice").textContent ?? "";
    expect(text).toContain("「발행법인 1」");
  });

  it("대조군: 10% 이하·상대 미입력 보유만 있으면 안내 없음(엔진도 주입하지 않음)", () => {
    const holdings = [
      { ...B_OVER10, holdingShares: 10_000 },
      { ...B_OVER10, rowId: "d", counterparty: undefined },
    ];
    render(<UnlistedStockV2Card input={makeInput(holdings)} onChange={() => {}} />);
    expect(screen.queryByTestId("valuation-delta-cross-holding-notice")).toBeNull();
    expect(screen.queryByTestId("cross-holding-double-entry-notice")).toBeNull();
    expect(screen.queryByTestId("net-asset-delta-cross-holding-notice")).toBeNull();
    expect(evaluateUnlistedStockV2(makeInput(holdings)).crossHoldingReflection).toBeUndefined();
  });
});
