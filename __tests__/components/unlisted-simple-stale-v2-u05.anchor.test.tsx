/**
 * U-05 anchor — 간편평가 항목에 남은 V2가 결과·인쇄·PDF·이력 조회·평가 도구에 «별지 부표3»으로 새지 않는다.
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-05」
 *
 * 결함: 모드 선택기는 간편으로 돌아가도 V2를 보존한다(StockItemEditor C-2/C-5 설계). ④·엔진은
 *       resolveActiveUnlistedValuation으로 V2를 빼고 V1(400,000,000원)으로 평가하는데, 결과뷰는 strip 전 폼 항목을 받아
 *       V2 존재만으로 별지 부표3(340,392,000원 기준)을 화면·인쇄 선택·PDF에 실었다. 이력 조회 모달은 같은 항목을
 *       V2 후보로 잡고 금액은 V1 값을 보였고, 주식 평가 도구도 별지를 찍었다.
 *
 * 수정: 결과뷰 경계(상속·증여)·PDF 별지 빌더·평가 도구·이력 조회·이력 제목이 모두 resolveActiveUnlistedValuation
 *       (활성 모드 단일 헬퍼)을 거친다. 폼 state(V2 보존)는 건드리지 않는다.
 *
 * 경로별 «간편 + 잔존 V2 → V2 별지 없음·간편 평가조서만» + 대조군 «정식 V2 → 별지 있음».
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { waitFor } from "@testing-library/react";
import { isValidElement } from "react";
import type { ReactElement } from "react";
import type { ReactNode } from "react";
import { Page } from "@react-pdf/renderer";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
// 화면 서식의 개별 PDF 다운로드 버튼(next/dynamic → react-pdf web 전용)은 jsdom에서 throw — 빈 컴포넌트로 둔다.
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
// 평가 도구의 이력 자동 저장(IndexedDB)은 이 anchor 밖 — 저장 훅만 비운다(스냅샷 추출 등 나머지는 실제 구현).
vi.mock("@/lib/storage/use-auto-save-calculation", async (orig) => ({
  ...(await orig<typeof import("@/lib/storage/use-auto-save-calculation")>()),
  useAutoSaveCalculation: () => ({ savedId: null }),
}));

import { generateResultPdf } from "@/lib/pdf/generate-result-pdf";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { StockValuationTool } from "@/components/calc/tools/StockValuationTool";
import { useStockValuationStore } from "@/lib/stores/calc-stock-valuation-store";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { computeStockValuation } from "@/lib/calc/stock-valuation";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { filterUnlistedStockCandidates } from "@/lib/calc/unlisted-stock-valuation-lookup";
import { extractStockValuationName } from "@/lib/storage/title-generator";
import { extractCardSummary } from "@/app/history/HistoryClient";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { buildBesshi1Data } from "@/lib/calc/deduction-besshi-data";
import { formatQuantity } from "@/components/calc/results/source-summary/source-summary-helpers";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { CalculationRecord } from "@/lib/storage/types";
import { toDate } from "@/lib/api/date-coerce";
import { EXAMPLE_INPUT } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";
import { EXAMPLE_HEIRS } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";
import { EXAMPLE_ESTATE_ITEMS } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";
import { EXAMPLE_DEBT_ITEMS } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";
import { EXAMPLE_PRIOR_GIFTS } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";
import { DEATH_DATE } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";

afterEach(() => {
  cleanup();
  vi.mocked(generateResultPdf).mockClear();
  useStockValuationStore.setState({ formData: { valuationDate: "", stockItems: [] } });
});

/** react-pdf 엘리먼트 트리의 Page 수(함수 컴포넌트는 직접 실행해 펼친다) — U-12 anchor와 같은 방식. */
function countPages(node: ReactNode): number {
  if (node == null || typeof node === "boolean" || typeof node === "string" || typeof node === "number") return 0;
  if (Array.isArray(node)) return node.reduce((a: number, n) => a + countPages(n), 0);
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (el.type === Page) return 1;
    if (typeof el.type === "function") return countPages((el.type as (p: unknown) => ReactNode)(el.props));
    return countPages(el.props.children);
  }
  return 0;
}

// 사례 6 정식평가(V2) — U-12 anchor와 같은 값 + §22② 최대주주 체크(V2 카드 안 칸)
const V2: UnlistedStockValuationInput = {
  corpName: "㈜향기",
  businessStartDate: toDate("2000-01-01", "businessStartDate"),
  evaluationDate: toDate("2024-01-20", "evaluationDate"),
  faceValuePerShare: 5_000,
  totalShares: 50_000,
  ownedShares: 26_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2023", fiscalYearEndDate: toDate("2023-12-31", "fiscalYearEndDate"), taxableIncome: 76_842_660 },
    { fiscalYearLabel: "2022", fiscalYearEndDate: toDate("2022-12-31", "fiscalYearEndDate"), taxableIncome: 62_416_500 },
    { fiscalYearLabel: "2021", fiscalYearEndDate: toDate("2021-12-31", "fiscalYearEndDate"), taxableIncome: -5_311_910 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 2_476_889_520, assetValuationDelta: 91_548_350,
    corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 65_400_500, preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 1_833_780_000, corporateTaxPayable: 32_627_890,
    farmingSurtax: 0, localIncomeTax: 3_262_780, dividendPayable: 0,
    retirementProvision: 445_785_000, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 301_770_000, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.10,
  isMaxShareholder: true,
  companySize: "large",
  isSection22MajorShareholder: true,
};

/** 간편평가로 돌아간 항목 — V1(청산 사유 순자산 400,000,000원) + 잔존 V2 */
const STALE: EstateItem = {
  id: "stock-u05",
  name: "가나 주식",
  category: "unlisted_stock",
  marketValue: 0,
  unlistedValuationMode: "simple",
  unlistedStockData: {
    totalShares: 10_000,
    ownedShares: 10_000,
    weightedNetIncome: 0,
    netAssetValue: 400_000_000,
    capitalizationRate: 0.1,
    assetValueOnlyReason: "liquidation",
  },
  unlistedStockValuationV2: V2,
};

/** 대조군 — 정식평가 명시(V1 칸은 새 카드 기본값) */
const FORMAL: EstateItem = {
  ...STALE,
  unlistedValuationMode: "formal",
  unlistedStockData: { totalShares: 0, ownedShares: 0, weightedNetIncome: 0, netAssetValue: 0, capitalizationRate: 0.1 },
};

const BESSHI_LABEL = "비상장주식 별지4 부표3 (정식평가)";
const SIMPLE_LABEL = "비상장주식 평가조서 (간편평가)";
/** 사례 6 V2 한 법인의 별지 쪽 수(제1·2·4·5·6쪽) — U-12 anchor 실측값 */
const UNLISTED_PAGES = 5;

describe("U-05 전제 — 엔진 평가액과 잔존 V2 평가액이 다르다", () => {
  it("V1(활성) 400,000,000원 · 잔존 V2 340,392,000원", () => {
    expect(computeStockValuation(STALE, DEATH_DATE)).toBe(400_000_000);
    expect(evaluateUnlistedStockV2(V2).totalValuation).toBe(340_392_000);
  });
});

describe("U-05 상속세 결과뷰 — 화면 별지·인쇄 선택·PDF·§22② 표시", () => {
  const result = calcInheritanceTax(EXAMPLE_INPUT);

  function renderView(stock: EstateItem) {
    return render(
      <InheritanceTaxResultView
        result={result}
        onReset={() => {}}
        onBack={() => {}}
        heirs={EXAMPLE_HEIRS}
        debtItems={EXAMPLE_DEBT_ITEMS as never}
        estateItems={[...EXAMPLE_ESTATE_ITEMS, stock]}
        priorGifts={EXAMPLE_PRIOR_GIFTS}
        deathDate={DEATH_DATE}
      />,
    );
  }

  /** 결과뷰가 PDF에 싣는 inputData로 「비상장주식 별지4 부표3」을 골랐을 때의 쪽 수 */
  async function pdfPagesWithUnlistedBesshi(): Promise<number> {
    fireEvent.click(screen.getByLabelText("별지 제9호서식 (앞쪽)"));
    fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));
    await waitFor(() => expect(generateResultPdf).toHaveBeenCalledTimes(1));
    const args = vi.mocked(generateResultPdf).mock.calls[0][0];
    return countPages(
      ResultPdfDocument({ taxType: "inheritance", taxTypeLabel: "상속세", createdAt: "t", resultData: args.resultData, inputData: args.inputData, selectedSectionIds: ["unlisted-stock-besshi"] }),
    );
  }

  it("간편 + 잔존 V2 → 별지 섹션·인쇄 선택 없음 · 간편 평가조서만 · PDF 표지 1쪽 · §22② 배지 1(Q-U24-1 b — 숨은 V2 §22② 체크를 직속 칸으로 이어받는다)", async () => {
    const { container } = renderView(STALE);
    expect(screen.queryByTestId("besshi-result-section")).toBeNull();
    expect(screen.getByTestId("unlisted-simple-valuation-section")).toBeTruthy();
    expect(screen.queryByLabelText(BESSHI_LABEL)).toBeNull();
    expect(screen.getByLabelText(SIMPLE_LABEL)).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="section22-excluded-badge"]')).toHaveLength(1);
    expect(await pdfPagesWithUnlistedBesshi()).toBe(1);
    // 폼 state는 그대로 — V2 보존 설계(C-2/C-5)를 지우지 않는다
    expect(STALE.unlistedStockValuationV2).toBe(V2);
  });

  it("대조군 정식 V2 → 별지 섹션·인쇄 선택 있음 · 간편 평가조서 없음 · PDF 1 + 5쪽 · §22② 배지 1", async () => {
    const { container } = renderView(FORMAL);
    expect(screen.getByTestId("besshi-result-section")).toBeTruthy();
    expect(screen.queryByTestId("unlisted-simple-valuation-section")).toBeNull();
    expect(screen.getByLabelText(BESSHI_LABEL)).toBeTruthy();
    expect(screen.queryByLabelText(SIMPLE_LABEL)).toBeNull();
    expect(container.querySelectorAll('[data-testid="section22-excluded-badge"]')).toHaveLength(1);
    expect(await pdfPagesWithUnlistedBesshi()).toBe(1 + UNLISTED_PAGES);
  });
});

describe("U-05 증여세 결과뷰 — 화면 별지·인쇄 선택·PDF", () => {
  const input = {
    giftDate: "2024-01-20",
    donorRelation: "lineal_ascendant_adult",
    donor: "father",
    giftItems: [{ id: "cash-1", category: "cash", name: "현금", marketValue: 100_000_000 }],
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: true },
  } as unknown as GiftTaxInput;
  const result = calcGiftTax(input);

  function renderView(stock: EstateItem) {
    render(
      <GiftTaxResultView
        result={result}
        onReset={() => {}}
        onBack={() => {}}
        estateItems={[...(input.giftItems as EstateItem[]), stock]}
        priorGifts={[]}
        giftDate="2024-01-20"
      />,
    );
  }

  async function pdfPagesWithUnlistedBesshi(): Promise<number> {
    fireEvent.click(screen.getByLabelText("증여재산 및 평가명세서 (부표1)"));
    fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));
    await waitFor(() => expect(generateResultPdf).toHaveBeenCalledTimes(1));
    const args = vi.mocked(generateResultPdf).mock.calls[0][0];
    return countPages(
      ResultPdfDocument({ taxType: "gift", taxTypeLabel: "증여세", createdAt: "t", resultData: args.resultData, inputData: args.inputData, selectedSectionIds: ["unlisted-stock-besshi"] }),
    );
  }

  it("간편 + 잔존 V2 → 별지 섹션·인쇄 선택 없음 · 간편 평가조서만 · PDF 표지 1쪽(수정 전 섹션 O·선택 O·6쪽)", async () => {
    renderView(STALE);
    expect(screen.queryByTestId("besshi-result-section")).toBeNull();
    expect(screen.getByTestId("unlisted-simple-valuation-section")).toBeTruthy();
    expect(screen.queryByLabelText(BESSHI_LABEL)).toBeNull();
    expect(screen.getByLabelText(SIMPLE_LABEL)).toBeTruthy();
    expect(await pdfPagesWithUnlistedBesshi()).toBe(1);
  });

  it("대조군 정식 V2 → 별지 섹션·인쇄 선택 있음 · PDF 1 + 5쪽", async () => {
    renderView(FORMAL);
    expect(screen.getByTestId("besshi-result-section")).toBeTruthy();
    expect(screen.queryByTestId("unlisted-simple-valuation-section")).toBeNull();
    expect(screen.getByLabelText(BESSHI_LABEL)).toBeTruthy();
    expect(await pdfPagesWithUnlistedBesshi()).toBe(1 + UNLISTED_PAGES);
  });
});

describe("U-05 PDF 별지 빌더 — 저장 폼 그대로(strip 전) inputData를 받아도 활성 모드만 싣는다", () => {
  const inhResult = calcInheritanceTax(EXAMPLE_INPUT) as unknown as Record<string, unknown>;
  const inhPages = (stock: EstateItem) =>
    countPages(ResultPdfDocument({ taxType: "inheritance", taxTypeLabel: "상속세", createdAt: "t", resultData: inhResult, inputData: { estateItems: [], stockItems: [stock] }, selectedSectionIds: ["unlisted-stock-besshi"] }));
  const giftPages = (stock: EstateItem) =>
    countPages(ResultPdfDocument({ taxType: "gift", taxTypeLabel: "증여세", createdAt: "t", resultData: inhResult, inputData: { giftItems: [], stockItems: [stock] }, selectedSectionIds: ["unlisted-stock-besshi"] }));

  it("상속 — 간편 + 잔존 V2 표지 1쪽 · 정식 1 + 5쪽", () => {
    expect(inhPages(STALE)).toBe(1);
    expect(inhPages(FORMAL)).toBe(1 + UNLISTED_PAGES);
  });

  it("증여 — 간편 + 잔존 V2 표지 1쪽 · 정식 1 + 5쪽", () => {
    expect(giftPages(STALE)).toBe(1);
    expect(giftPages(FORMAL)).toBe(1 + UNLISTED_PAGES);
  });
});

describe("U-05 이력 조회 모달 후보 — 간편 항목의 잔존 V2를 후보로 잡지 않는다", () => {
  function record(stock: EstateItem): CalculationRecord {
    return {
      id: "r1",
      userId: "local-user",
      taxType: "inheritance",
      title: "상속 이력",
      // 이력 저장은 JSON 왕복 — Date는 문자열로 남는다
      inputData: { estateItems: [JSON.parse(JSON.stringify(stock))] },
      resultData: { valuationResults: [{ estateItemId: stock.id, valuatedAmount: 400_000_000, breakdown: [] }] },
      taxLawVersion: "2024-01-01",
      linkedCalculationId: null,
      clientId: null,
      createdAt: "2024-01-21T00:00:00.000Z",
      updatedAt: "2024-01-21T00:00:00.000Z",
    } as CalculationRecord;
  }

  it("간편 + 잔존 V2 → 후보 0건 · V2 없는 간편 항목과 같은 input_missing(수정 전 V2 후보 1건 · 금액 V1 400,000,000)", () => {
    const r = filterUnlistedStockCandidates([record(STALE)], null, undefined, []);
    expect(r.candidates).toHaveLength(0);
    expect(r.warnings.map((w) => w.reason)).toEqual(["input_missing"]);
  });

  it("대조군 정식 V2 → 후보 1건", () => {
    const r = filterUnlistedStockCandidates([record(FORMAL)], null, undefined, []);
    expect(r.candidates).toHaveLength(1);
    expect(r.candidates[0].corpName).toBe("㈜향기");
  });
});

describe("U-05 주식 평가 도구 — 평가조서·이력 제목", () => {
  function renderTool(stock: EstateItem) {
    useStockValuationStore.setState({ formData: { valuationDate: "2024-01-20", stockItems: [stock] } });
    render(<StockValuationTool />);
  }

  it("간편 + 잔존 V2 → 별지 섹션 없음 · 간편 안내만 · 합계 V1 400,000,000(수정 전 별지 O + 「생성되지 않습니다」 안내가 함께)", () => {
    renderTool(STALE);
    expect(screen.queryByTestId("besshi-result-section")).toBeNull();
    expect(screen.getByTestId("stock-valuation-v1-notice")).toBeTruthy();
    expect(screen.getByTestId("stock-valuation-total").textContent).toContain("400,000,000");
  });

  it("대조군 정식 V2 → 별지 섹션 있음 · 간편 안내 없음", () => {
    renderTool(FORMAL);
    expect(screen.getByTestId("besshi-result-section")).toBeTruthy();
    expect(screen.queryByTestId("stock-valuation-v1-notice")).toBeNull();
  });

  it("이력 제목·목록 요약 — 간편이면 종목명, 정식이면 V2 법인명(수정 전 간편도 ㈜향기)", () => {
    expect(extractStockValuationName({ stockItems: [JSON.parse(JSON.stringify(STALE))] })).toBe("가나 주식");
    expect(extractStockValuationName({ stockItems: [JSON.parse(JSON.stringify(FORMAL))] })).toBe("㈜향기");
  });

  it("이력 목록 카드 요약 — 같은 헬퍼(간편이면 종목명, 정식이면 V2 법인명)", () => {
    const summary = (stock: EstateItem) =>
      extractCardSummary("stock_valuation", { stockItems: [JSON.parse(JSON.stringify(stock))], valuationDate: "2024-01-20" });
    expect(summary(STALE).address).toBe("가나 주식");
    expect(summary(FORMAL).address).toBe("㈜향기");
  });
});

describe("U-05 후속 — 수량 칸은 엔진이 평가한 모드의 주식수를 읽는다", () => {
  /** 정식평가 명시 + 간편 복귀용 V1(10,000주)이 남은 항목 */
  const FORMAL_WITH_V1: EstateItem = { ...FORMAL, unlistedStockData: STALE.unlistedStockData };
  function besshi1Row(stock: EstateItem, amount: number) {
    const result = {
      deductionDetail: { familyBusinessDetail: { deduction: 100_000_000, operatingYears: 20 } },
      valuationResults: [{ estateItemId: stock.id, valuatedAmount: amount }],
    } as unknown as InheritanceTaxResult;
    return buildBesshi1Data(result, [{ ...stock, familyBusinessCategory: "corporate_stock" }])!.assetRows[0];
  }

  it("별지1 가업상속 재산 — 간편 10,000주·단가 40,000 / 정식 26,000주(수정 전 간편도 V2 26,000주·단가 15,384)", () => {
    const simple = besshi1Row(STALE, 400_000_000);
    expect(simple.quantity).toBe("10,000주");
    expect(simple.unitPrice).toBe(40_000);
    expect(besshi1Row(resolveActiveUnlistedValuation(STALE), 400_000_000).quantity).toBe("10,000주");
    expect(besshi1Row(resolveActiveUnlistedValuation(FORMAL_WITH_V1), 340_392_000).quantity).toBe("26,000주");
  });

  it("상속개시자료 요약 수량 — 간편 10,000주 / 정식 26,000주(수정 전 정식은 V1 10,000주 또는 빈칸)", () => {
    expect(formatQuantity(STALE)).toBe("10,000주");
    expect(formatQuantity(FORMAL_WITH_V1)).toBe("26,000주");
    expect(formatQuantity(resolveActiveUnlistedValuation(FORMAL_WITH_V1))).toBe("26,000주");
  });
});
