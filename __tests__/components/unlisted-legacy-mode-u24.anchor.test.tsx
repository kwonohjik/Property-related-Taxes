/**
 * U-24 anchor — 레거시 비상장 항목(모드 미저장 + 간편 V1·정식 V2 공존)에서 모든 경로가 엔진과 같은 모드(간편)를 쓴다.
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-24」 · U-05 남은 한계(레거시)
 *
 * 결함(종전): 클라이언트 resolveUnlistedMode = `mode ?? (V2 ? formal : simple)` → 레거시 = formal.
 *   엔진 resolveUnlistedDisplayMode(커밋 6660e483f — 실제 사용자 store 사례로 V1 우선) → simple.
 *   ④는 V2를 남긴 채 보내고(엔진은 V1으로 평가), 결과뷰는 간편 평가조서를 숨기고 V2 별지를 냈다.
 * 수정: 클라이언트 헬퍼가 엔진 헬퍼에 위임(단일 소스). 새 항목(mode 저장)은 변화 없음.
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
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { generateResultPdf } from "@/lib/pdf/generate-result-pdf";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { computeStockValuation } from "@/lib/calc/stock-valuation";
import { resolveUnlistedDisplayMode } from "@/lib/calc/stock-valuation";
import { resolveUnlistedMode } from "@/lib/calc/unlisted-valuation-mode";
import { isSimpleModeUnlisted } from "@/lib/calc/unlisted-valuation-mode";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { filterUnlistedStockCandidates } from "@/lib/calc/unlisted-stock-valuation-lookup";
import { extractStockValuationName } from "@/lib/storage/title-generator";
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

/** 레거시 — 모드 미저장 + V1(청산 사유 순자산 400,000,000원) + V2(사례 6 340,392,000원) */
const LEGACY: EstateItem = {
  id: "stock-u24",
  name: "가나 주식",
  category: "unlisted_stock",
  marketValue: 0,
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
/** 새 항목 — 모드 저장(정식 명시 · 간편 복귀용 V1 남음 / 간편 명시 · V2 남음) */
const NEW_FORMAL: EstateItem = { ...LEGACY, unlistedValuationMode: "formal" };
const NEW_SIMPLE: EstateItem = { ...LEGACY, unlistedValuationMode: "simple" };
/** 레거시 — 모드 미저장 + V2 단독(V1 없음) */
const LEGACY_V2_ONLY: EstateItem = { ...LEGACY, unlistedStockData: undefined };

const BESSHI_LABEL = "비상장주식 별지4 부표3 (정식평가)";
const SIMPLE_LABEL = "비상장주식 평가조서 (간편평가)";

describe("U-24 두 헬퍼 — 같은 판정", () => {
  it("🔑 레거시(V1·V2 공존) → 둘 다 simple · 간편 평가조서 대상(종전 클라이언트 formal · isSimpleModeUnlisted false)", () => {
    expect(resolveUnlistedDisplayMode(LEGACY)).toBe("simple");
    expect(resolveUnlistedMode(LEGACY)).toBe("simple");
    expect(isSimpleModeUnlisted(LEGACY)).toBe(true);
  });

  it("새 항목·V2 단독 레거시·빈 항목 — 종전과 같은 판정", () => {
    const cases: Array<[EstateItem, "simple" | "formal"]> = [
      [NEW_FORMAL, "formal"],
      [NEW_SIMPLE, "simple"],
      [LEGACY_V2_ONLY, "formal"],
      [{ ...LEGACY, unlistedStockData: undefined, unlistedStockValuationV2: undefined }, "simple"],
    ];
    for (const [it, mode] of cases) {
      expect(resolveUnlistedMode(it)).toBe(mode);
      expect(resolveUnlistedDisplayMode(it)).toBe(mode);
    }
    expect(isSimpleModeUnlisted(NEW_FORMAL)).toBe(false);
    expect(isSimpleModeUnlisted(NEW_SIMPLE)).toBe(true);
  });
});

describe("U-24 ④ strip — 레거시는 V2를 빼고 V1을 남긴다 · 평가액은 그대로(엔진은 원래 V1)", () => {
  it("🔑 레거시 → V2 없음 · V1 그대로 · 400,000,000(종전 V2·V1 둘 다 실어 보냄 — 같은 400,000,000)", () => {
    const s = resolveActiveUnlistedValuation(LEGACY);
    expect(s.unlistedStockValuationV2).toBeUndefined();
    expect(s.unlistedStockData).toBe(LEGACY.unlistedStockData);
    expect(computeStockValuation(s, DEATH_DATE)).toBe(400_000_000);
    expect(computeStockValuation(LEGACY, DEATH_DATE)).toBe(400_000_000);
    // 폼 state는 그대로
    expect(LEGACY.unlistedStockValuationV2).toBe(V2);
  });

  it("새 항목 불변 — 정식 명시는 V1을 빼고 V2 340,392,000 · 간편 명시는 V2를 뺀다 · V2 단독 레거시는 동일 참조", () => {
    const f = resolveActiveUnlistedValuation(NEW_FORMAL);
    expect(f.unlistedStockData).toBeUndefined();
    expect(f.unlistedStockValuationV2).toBe(V2);
    expect(computeStockValuation(f, DEATH_DATE)).toBe(340_392_000);
    expect(resolveActiveUnlistedValuation(NEW_SIMPLE).unlistedStockValuationV2).toBeUndefined();
    expect(resolveActiveUnlistedValuation(LEGACY_V2_ONLY)).toBe(LEGACY_V2_ONLY);
  });
});

describe("U-24 상속세 결과뷰 — 레거시는 간편 평가조서만 · V2 별지 없음", () => {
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
  async function pdfPagesWithUnlistedBesshi(): Promise<number> {
    fireEvent.click(screen.getByLabelText("별지 제9호서식 (앞쪽)"));
    fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));
    await waitFor(() => expect(generateResultPdf).toHaveBeenCalledTimes(1));
    const args = vi.mocked(generateResultPdf).mock.calls[0][0];
    return countPages(
      ResultPdfDocument({ taxType: "inheritance", taxTypeLabel: "상속세", createdAt: "t", resultData: args.resultData, inputData: args.inputData, selectedSectionIds: ["unlisted-stock-besshi"] }),
    );
  }

  it("🔑 레거시 → 별지 섹션·인쇄 선택 없음 · 간편 평가조서 있음 · PDF 표지 1쪽(종전 별지 O·간편 X·1 + 5쪽)", async () => {
    renderView(LEGACY);
    expect(screen.queryByTestId("besshi-result-section")).toBeNull();
    expect(screen.getByTestId("unlisted-simple-valuation-section")).toBeTruthy();
    expect(screen.queryByLabelText(BESSHI_LABEL)).toBeNull();
    expect(screen.getByLabelText(SIMPLE_LABEL)).toBeTruthy();
    expect(await pdfPagesWithUnlistedBesshi()).toBe(1);
  });

  it("새 항목 정식 명시 → 별지 있음 · 간편 평가조서 없음(불변)", () => {
    renderView(NEW_FORMAL);
    expect(screen.getByTestId("besshi-result-section")).toBeTruthy();
    expect(screen.queryByTestId("unlisted-simple-valuation-section")).toBeNull();
  });
});

describe("U-24 증여세 결과뷰", () => {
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

  it("🔑 레거시 → 별지 섹션·인쇄 선택 없음 · 간편 평가조서 있음", () => {
    render(
      <GiftTaxResultView
        result={result}
        onReset={() => {}}
        onBack={() => {}}
        estateItems={[...(input.giftItems as EstateItem[]), LEGACY]}
        priorGifts={[]}
        giftDate="2024-01-20"
      />,
    );
    expect(screen.queryByTestId("besshi-result-section")).toBeNull();
    expect(screen.getByTestId("unlisted-simple-valuation-section")).toBeTruthy();
    expect(screen.queryByLabelText(BESSHI_LABEL)).toBeNull();
    expect(screen.getByLabelText(SIMPLE_LABEL)).toBeTruthy();
  });
});

describe("U-24 PDF 별지 빌더·이력 조회·이력 제목 — 저장 폼 그대로의 레거시", () => {
  const inhResult = calcInheritanceTax(EXAMPLE_INPUT) as unknown as Record<string, unknown>;
  const pages = (taxType: "inheritance" | "gift", stock: EstateItem) =>
    countPages(ResultPdfDocument({ taxType, taxTypeLabel: "t", createdAt: "t", resultData: inhResult, inputData: { estateItems: [], giftItems: [], stockItems: [JSON.parse(JSON.stringify(stock))] }, selectedSectionIds: ["unlisted-stock-besshi"] }));

  it("PDF — 레거시 표지 1쪽(종전 1 + 5쪽) · 정식 명시 1 + 5쪽", () => {
    expect(pages("inheritance", LEGACY)).toBe(1);
    expect(pages("gift", LEGACY)).toBe(1);
    expect(pages("inheritance", NEW_FORMAL)).toBe(1 + 5);
  });

  it("이력 조회 후보 — 레거시 0건(종전 V2 후보 1건) · 정식 명시 1건", () => {
    const record = (stock: EstateItem) =>
      ({
        id: "r1",
        userId: "local-user",
        taxType: "inheritance",
        title: "상속 이력",
        inputData: { estateItems: [JSON.parse(JSON.stringify(stock))] },
        resultData: { valuationResults: [{ estateItemId: stock.id, valuatedAmount: 400_000_000, breakdown: [] }] },
        taxLawVersion: "2024-01-01",
        linkedCalculationId: null,
        clientId: null,
        createdAt: "2024-01-21T00:00:00.000Z",
        updatedAt: "2024-01-21T00:00:00.000Z",
      }) as CalculationRecord;
    expect(filterUnlistedStockCandidates([record(LEGACY)], null, undefined, []).candidates).toHaveLength(0);
    expect(filterUnlistedStockCandidates([record(NEW_FORMAL)], null, undefined, []).candidates).toHaveLength(1);
  });

  it("이력 제목 — 레거시는 종목명(종전 V2 법인명 ㈜향기)", () => {
    expect(extractStockValuationName({ stockItems: [JSON.parse(JSON.stringify(LEGACY))] })).toBe("가나 주식");
    expect(extractStockValuationName({ stockItems: [JSON.parse(JSON.stringify(NEW_FORMAL))] })).toBe("㈜향기");
  });
});
