/**
 * U-12 anchor — 상속·증여 결과 PDF가 inputData를 싣는다(비상장 별지4 부표3 등 누락 방지).
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-12」
 *
 * 결함: 결과뷰 handlePrintPdf가 generateResultPdf에 inputData를 넘기지 않아, 재산·상속인을 inputData에서만 읽는
 *       PDF 별지(비상장 부표3·상장 평가조서·별지9호·부표2)·상속인별 집계·건물 기준시가가 0쪽이었다.
 *
 * (A) 결과뷰 → generateResultPdf 인자: inputData에 V2 비상장 자산이 실린다.
 * (B) PDF 문서 트리: 그 inputData로 「비상장주식 별지4 부표3」 선택 시 법인별 Page가 생긴다(종전 표지 1쪽뿐).
 * (C) 이력 복원(JSON 왕복 → normalizeRestoredFormDates) 뒤 같은 결과뷰 경로도 쪽 수가 같다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { Page } from "@react-pdf/renderer";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
// 화면 서식의 개별 PDF 다운로드 버튼(next/dynamic → react-pdf web 전용 PDFDownloadLink)은 jsdom에서 throw — 빈 컴포넌트로 둔다.
vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { generateResultPdf } from "@/lib/pdf/generate-result-pdf";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { normalizeRestoredFormDates } from "@/components/calc/inheritance/normalize-restored-form-dates";
import type { EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import {
  EXAMPLE_INPUT,
  EXAMPLE_HEIRS,
  EXAMPLE_ESTATE_ITEMS,
  EXAMPLE_DEBT_ITEMS,
  EXAMPLE_PRIOR_GIFTS,
  DEATH_DATE,
} from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";

afterEach(() => {
  cleanup();
  vi.mocked(generateResultPdf).mockClear();
});

/** react-pdf 엘리먼트 트리의 Page 수(함수 컴포넌트는 직접 실행해 펼친다). */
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

// 사례 6 정식평가(V2) 입력 — __tests__/lib/pdf/unlisted-stock-besshi-pdf.test.tsx와 같은 값
const V2: UnlistedStockValuationInput = {
  corpName: "㈜향기",
  businessStartDate: new Date("2000-01-01"),
  evaluationDate: new Date("2024-01-20"),
  faceValuePerShare: 5_000,
  totalShares: 50_000,
  ownedShares: 26_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2023", fiscalYearEndDate: new Date("2023-12-31"), taxableIncome: 76_842_660 },
    { fiscalYearLabel: "2022", fiscalYearEndDate: new Date("2022-12-31"), taxableIncome: 62_416_500 },
    { fiscalYearLabel: "2021", fiscalYearEndDate: new Date("2021-12-31"), taxableIncome: -5_311_910 },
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
};

const STOCK: EstateItem = {
  id: "stock-u12",
  name: "㈜향기 주식",
  category: "unlisted_stock",
  marketValue: 0,
  unlistedStockValuationV2: V2,
} as EstateItem;

const UNLISTED_LABEL = "비상장주식 별지4 부표3 (정식평가)";
/** 사례 6 V2 한 법인의 별지 쪽 수(제1·2·4·5·6쪽) — UnlistedStockBesshiPages 단독 렌더로 잰 값 */
const UNLISTED_PAGES = 5;

async function clickPdf(label: string) {
  fireEvent.click(screen.getByLabelText(label));
  fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));
  await waitFor(() => expect(generateResultPdf).toHaveBeenCalledTimes(1));
  return vi.mocked(generateResultPdf).mock.calls[0][0];
}

describe("U-12 상속세 — 결과뷰 PDF 호출에 inputData가 실린다", () => {
  const result = calcInheritanceTax(EXAMPLE_INPUT);
  const estateItems = [...EXAMPLE_ESTATE_ITEMS, STOCK];

  function renderView(items: EstateItem[]) {
    render(
      <InheritanceTaxResultView
        result={result}
        onReset={() => {}}
        onBack={() => {}}
        heirs={EXAMPLE_HEIRS}
        debtItems={EXAMPLE_DEBT_ITEMS as never}
        estateItems={items}
        priorGifts={EXAMPLE_PRIOR_GIFTS}
        deathDate={DEATH_DATE}
      />,
    );
  }

  it("(A)+(B) 비상장 별지 선택 → inputData.estateItems에 V2 자산 · PDF Page = 표지 1 + 법인 5", async () => {
    renderView(estateItems);
    const args = await clickPdf(UNLISTED_LABEL);
    expect(args.selectedSectionIds).toEqual(["unlisted-stock-besshi"]);
    const items = (args.inputData?.estateItems ?? []) as EstateItem[];
    expect(items.filter((it) => it.unlistedStockValuationV2)).toHaveLength(1);
    expect(args.inputData?.heirs).toBe(EXAMPLE_HEIRS);
    expect(args.inputData?.deathDate).toBe(DEATH_DATE);

    const doc = (inputData: Record<string, unknown> | undefined) =>
      countPages(ResultPdfDocument({ taxType: "inheritance", taxTypeLabel: "상속세", createdAt: "t", resultData: args.resultData, inputData, selectedSectionIds: args.selectedSectionIds }));
    expect(doc(undefined)).toBe(1); // 수정 전 — 표지 1쪽뿐(별지 0쪽)
    expect(doc(args.inputData)).toBe(1 + UNLISTED_PAGES);
  });

  it("(B) 별지9호·부표2도 inputData(상속인)로 실린다 — 수정 전 0쪽", async () => {
    renderView(estateItems);
    fireEvent.click(screen.getByLabelText("별지 제9호서식 (앞쪽)"));
    const args = await clickPdf("별지 제9호서식 부표2 (상속인별)");
    const doc = (inputData: Record<string, unknown> | undefined) =>
      countPages(ResultPdfDocument({ taxType: "inheritance", taxTypeLabel: "상속세", createdAt: "t", resultData: args.resultData, inputData, selectedSectionIds: args.selectedSectionIds }));
    expect(doc(undefined)).toBe(1);
    expect(doc(args.inputData)).toBe(1 + 1 + EXAMPLE_HEIRS.length - 1); // 별지9호 1 + 부표2 상속인별(영리법인 제외 4장)
  });

  it("(C) 이력 복원(JSON 왕복 → 날짜 정규화) 뒤 같은 경로도 비상장 별지 5쪽", async () => {
    const restored = normalizeRestoredFormDates(JSON.parse(JSON.stringify({ estateItems: [], stockItems: [STOCK] })));
    renderView([...EXAMPLE_ESTATE_ITEMS, ...(restored.stockItems as EstateItem[])]);
    const args = await clickPdf(UNLISTED_LABEL);
    expect(
      countPages(ResultPdfDocument({ taxType: "inheritance", taxTypeLabel: "상속세", createdAt: "t", resultData: args.resultData, inputData: args.inputData, selectedSectionIds: args.selectedSectionIds })),
    ).toBe(1 + UNLISTED_PAGES);
  });
});

describe("U-12 증여세 — 결과뷰 PDF 호출에 inputData가 실린다", () => {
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

  function renderView(items: EstateItem[]) {
    render(
      <GiftTaxResultView
        result={result}
        onReset={() => {}}
        onBack={() => {}}
        estateItems={items}
        priorGifts={[]}
        giftDate="2024-01-20"
      />,
    );
  }

  it("(A)+(B) 비상장 별지 선택 → inputData.giftItems에 V2 자산 · PDF Page = 표지 1 + 법인 5", async () => {
    renderView([...(input.giftItems as EstateItem[]), STOCK]);
    const args = await clickPdf(UNLISTED_LABEL);
    const items = (args.inputData?.giftItems ?? []) as EstateItem[];
    expect(items.filter((it) => it.unlistedStockValuationV2)).toHaveLength(1);
    expect(args.inputData?.giftDate).toBe("2024-01-20");
    const doc = (inputData: Record<string, unknown> | undefined) =>
      countPages(ResultPdfDocument({ taxType: "gift", taxTypeLabel: "증여세", createdAt: "t", resultData: args.resultData, inputData, selectedSectionIds: args.selectedSectionIds }));
    expect(doc(undefined)).toBe(1);
    expect(doc(args.inputData)).toBe(1 + UNLISTED_PAGES);
  });

  it("(C) 이력 복원(JSON 왕복 → 날짜 정규화) 뒤 같은 경로도 비상장 별지 5쪽", async () => {
    const restored = normalizeRestoredFormDates(JSON.parse(JSON.stringify({ giftItems: [], stockItems: [STOCK] })));
    renderView([...(input.giftItems as EstateItem[]), ...(restored.stockItems as EstateItem[])]);
    const args = await clickPdf(UNLISTED_LABEL);
    expect(
      countPages(ResultPdfDocument({ taxType: "gift", taxTypeLabel: "증여세", createdAt: "t", resultData: args.resultData, inputData: args.inputData, selectedSectionIds: args.selectedSectionIds })),
    ).toBe(1 + UNLISTED_PAGES);
  });
});
