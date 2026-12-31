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
 * (D) 리뷰 후속 — inputData 키 전부(값 동일)·건물 기준시가 쪽·부표3 채무 행·별지9호 피상속인 성명/㊶ 분납액,
 *     증여 부표1 A24 행이 화면과 같은 §47② 합산 회차로 좁혀진다(IG-073 — 다른 증여자·10년 도과 회차 제외).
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
import { useBuildingStdSnapshotStore } from "@/lib/stores/building-std-snapshot-store";
import { initialBuildingStdPriceForm } from "@/lib/calc/building-std-price-form";
import type { BuildingStdPriceFormState } from "@/lib/calc/building-std-price-form";
import { toDate } from "@/lib/api/date-coerce";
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
  useBuildingStdSnapshotStore.setState({ snapshots: {} });
});

/** react-pdf 엘리먼트 트리의 문자열 조각(함수 컴포넌트는 직접 실행해 펼친다). */
function collectText(node: ReactNode, acc: string[] = []): string[] {
  if (node == null || typeof node === "boolean") return acc;
  if (typeof node === "string" || typeof node === "number") { acc.push(String(node)); return acc; }
  if (Array.isArray(node)) { node.forEach((n) => collectText(n, acc)); return acc; }
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function") return collectText((el.type as (p: unknown) => ReactNode)(el.props), acc);
    collectText(el.props.children, acc);
  }
  return acc;
}

/** 상증 건물 기준시가 스냅샷(`bsp-estate-{재산 id}`) — building-std-pdf-batch-timepoint anchor와 같은 입력 */
const BSP_SNAP: BuildingStdPriceFormState = {
  ...initialBuildingStdPriceForm,
  taxType: "inheritance_gift",
  valuationYear: "2025",
  builtYear: "2000",
  floorArea: "200",
  valStructureKey: "rc",
  valUsageNo: "1",
  valLandPrice: "2500000",
  landAreaM2: "130",
};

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

  function renderView(items: EstateItem[], extra: Partial<Parameters<typeof InheritanceTaxResultView>[0]> = {}) {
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
        {...extra}
      />,
    );
  }
  const inhDoc = (args: Parameters<typeof generateResultPdf>[0], inputData: Record<string, unknown> | undefined) =>
    ResultPdfDocument({ taxType: "inheritance", taxTypeLabel: "상속세", createdAt: "t", resultData: args.resultData, inputData, selectedSectionIds: args.selectedSectionIds });

  it("(D) inputData 키 전부 — 결과뷰 prop 그대로(비과세는 PDF 키 exemptions) · 건물 기준시가 스냅샷 · 계산서 0 → 1쪽", async () => {
    const snapKey = "bsp-estate-estate_apt_yeoksam";
    useBuildingStdSnapshotStore.setState({ snapshots: { [snapKey]: BSP_SNAP } });
    const exemptions = [{ id: "ex-1" }] as never;
    const familyBusinessInput = { sentinel: "fb" } as never;
    renderView(estateItems, { exemptions, familyBusinessInput, decedentName: "홍길동", decedentResidentNumber: "400101-1000000" });
    const args = await clickPdf("건물 기준시가 계산서");
    expect(args.inputData).toEqual({
      heirs: EXAMPLE_HEIRS,
      estateItems,
      debtItems: EXAMPLE_DEBT_ITEMS,
      priorGifts: EXAMPLE_PRIOR_GIFTS,
      exemptions,
      deathDate: DEATH_DATE,
      familyBusiness: familyBusinessInput,
      decedentName: "홍길동",
      decedentResidentNumber: "400101-1000000",
      decedentAddress: undefined,
      splitPaymentFilingAmount: undefined,
      paymentInKindFilingAmount: undefined,
      buildingStdSnapshots: { [snapKey]: BSP_SNAP },
    });
    expect(args.inputData?.exemptions).toBe(exemptions);
    expect(args.inputData?.familyBusiness).toBe(familyBusinessInput);
    expect(countPages(inhDoc(args, undefined))).toBe(1);
    expect(countPages(inhDoc(args, args.inputData))).toBe(2);
  });

  it("(D) 부표3 채무 명세 행·별지5호 피상속인 성명 — inputData로 실린다(수정 전 빈칸)", async () => {
    renderView(estateItems, { decedentName: "홍길동" });
    const args = await clickPdf("부표3·별지5호·별지1호·별지2호·별지6호의2 (채무·공과·장례·영농·가업·동거주택)");
    const debtName = EXAMPLE_DEBT_ITEMS[0].name;
    expect(collectText(inhDoc(args, undefined))).not.toContain(debtName);
    const text = collectText(inhDoc(args, args.inputData));
    expect(text).toContain(debtName);
    // 별지5호 「피상속인 성명」 + 별지1호 「성명」 + 별지6호의2 「피상속인 성명」 — 화면 DeductionBesshiFormsSection과 같은 인자(수정 전 0)
    expect(text.filter((t) => t === "홍길동")).toHaveLength(3);
  });

  it("(D) 별지9호 ⑦ 성명·㊶ 분납액 — 화면 서식과 같은 값이 PDF에도 찍힌다", async () => {
    renderView(estateItems, { decedentName: "홍길동", splitPaymentEnabled: true, splitPaymentAmount: "12,345,000" });
    const args = await clickPdf("별지 제9호서식 (앞쪽)");
    expect(args.inputData?.splitPaymentFilingAmount).toBe(12_345_000);
    const text = collectText(inhDoc(args, args.inputData));
    expect(text).toContain("홍길동");
    expect(text).toContain("12,345,000");
    // 연부연납 ON이면 분납 없음 — 화면 서식과 같은 판정
    cleanup();
    vi.mocked(generateResultPdf).mockClear();
    renderView(estateItems, { installmentEnabled: true, splitPaymentEnabled: true, splitPaymentAmount: "12,345,000" });
    const args2 = await clickPdf("별지 제9호서식 (앞쪽)");
    expect(args2.inputData?.splitPaymentFilingAmount).toBeUndefined();
  });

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

  it("(D) inputData 키 전부 — 재산·사전증여·증여일·현 증여자·건물 기준시가 스냅샷", async () => {
    const snapKey = "bsp-estate-cash-1";
    useBuildingStdSnapshotStore.setState({ snapshots: { [snapKey]: BSP_SNAP } });
    const items = input.giftItems as EstateItem[];
    const priorGifts = [{ giftDate: "2020-01-01", giftAmount: 30_000_000, donor: "father" as const }];
    render(
      <GiftTaxResultView result={result} onReset={() => {}} onBack={() => {}} estateItems={items} priorGifts={priorGifts} giftDate="2024-01-20" mainDonor="father" />,
    );
    const args = await clickPdf("건물 기준시가 계산서");
    expect(args.inputData).toEqual({
      giftItems: items,
      priorGifts,
      giftDate: "2024-01-20",
      donor: "father",
      buildingStdSnapshots: { [snapKey]: BSP_SNAP },
    });
    expect(args.inputData?.priorGifts).toBe(priorGifts);
    const doc = (inputData: Record<string, unknown> | undefined) =>
      countPages(ResultPdfDocument({ taxType: "gift", taxTypeLabel: "증여세", createdAt: "t", resultData: args.resultData, inputData, selectedSectionIds: args.selectedSectionIds }));
    expect(doc(undefined)).toBe(1);
    expect(doc(args.inputData)).toBe(2);
  });

  it("(D) 부표1 A24 행 = 화면과 같은 §47② 합산 회차(다른 증여자·10년 도과 제외) — PDF 1행 = 화면 1행", async () => {
    // 부(父) 2020-01-01 합산 · 조부 2020-06-01(다른 증여자 그룹) · 부 2010-01-01(10년 도과)
    const priorGifts = [
      { giftDate: "2020-01-01", giftAmount: 31_000_000, donor: "father" as const },
      { giftDate: "2020-06-01", giftAmount: 41_000_000, donor: "grandparent" as const },
      { giftDate: "2010-01-01", giftAmount: 51_000_000, donor: "father" as const },
    ];
    const { container } = render(
      <GiftTaxResultView result={result} onReset={() => {}} onBack={() => {}} estateItems={input.giftItems as EstateItem[]} priorGifts={priorGifts} giftDate="2024-01-20" mainDonor="father" />,
    );
    const screenA24 = Array.from(container.querySelectorAll('[data-testid="col-property-class"]')).filter((td) => td.textContent?.trim() === "A24");
    expect(screenA24).toHaveLength(1);
    const args = await clickPdf("증여재산 및 평가명세서 (부표1)");
    const pdfText = collectText(ResultPdfDocument({ taxType: "gift", taxTypeLabel: "증여세", createdAt: "t", resultData: args.resultData, inputData: args.inputData, selectedSectionIds: args.selectedSectionIds }));
    expect(pdfText.filter((t) => t === "A24")).toHaveLength(screenA24.length);
    expect(pdfText).toContain("31,000,000");
    expect(pdfText).not.toContain("41,000,000");
    expect(pdfText).not.toContain("51,000,000");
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
