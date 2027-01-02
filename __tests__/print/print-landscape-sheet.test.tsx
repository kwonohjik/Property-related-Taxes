/**
 * 인쇄 레이아웃 — 넓은 양식의 가로 쪽(named page) 지정·열 묶음 인쇄·전역 print CSS 범위 (RO2612 F1 · 결정 D1)
 *
 * 인쇄 배치 자체(쪽 크기·잘림)는 jsdom이 재지 못한다 — 실측은 e2e/print-landscape-sheet.spec.ts(page.pdf)가 한다.
 * 여기서는 그 실측이 기대는 **배선**을 단언한다: 어떤 래퍼에 가로 클래스가 붙는가, 열이 넘칠 때 묶음 표가 생기는가,
 * globals.css의 named page·선택자 범위가 의도대로인가.
 */

import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, cleanup } from "@testing-library/react";
import {
  PRINT_LANDSCAPE_SHEET,
  PRINT_LANDSCAPE_BUDGET_PX,
  chunkColumnsForPrint,
} from "@/lib/print/landscape-sheet";
import { StockFilingFormTable } from "@/components/calc/stock-transfer/StockFilingFormTable";
import type { StockAggregateMeta } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import { FilingFormGrid, isFilingGridPrintWide } from "@/components/calc/results/transfer/FilingFormGrid";
import { ExitTaxHoldingReportForm } from "@/components/calc/results/ExitTaxHoldingReportForm";
import { GiftTaxValuationFormTable } from "@/components/calc/results/GiftTaxValuationFormTable";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { StockTransferAggregateResult } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";

afterEach(cleanup);

const ROOT = process.cwd();
const src = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const classes = (el: Element | null) => (el?.getAttribute("class") ?? "").split(/\s+/);

// ── 주식 신고서 fixture (stock-filing-form-multi-item.anchor.test.ts와 같은 최소 결과) ──
function stockRes(over: Partial<StockTransferResult> = {}): StockTransferResult {
  return {
    taxCategory: "unlisted_non_major",
    appliedSection94: "①3나_본문",
    section94_2Applied: false,
    isExempt: false,
    transferPrice: 500_000_000,
    acquisitionPrice: 100_000_000,
    acquisitionMode: "actual",
    usedEstimatedAcquisition: false,
    basicDeductionGroup: "stock",
    expenses: 0,
    expenseMode: "actual",
    transferIncome: 400_000_000,
    basicDeduction: 2_500_000,
    taxBase: 397_500_000,
    appliedRate: 0.2,
    calculatedTax: 79_500_000,
    underReportPenalty: 0,
    latePaymentPenalty: 0,
    electronicFilingCredit: 0,
    finalTax: 79_500_000,
    localIncomeTax: 7_950_000,
    holdingPeriodMonths: 36,
    holdingPeriodDays: 1_095,
    isShortTermHolding: false,
    lthdStartDate: null,
    acquiredBeforeListing: false,
    clause1BucketTaxBase: 0,
    clause1BucketTax: 0,
    clause9TaxBase: 0,
    clause9Tax: 0,
    warnings: [],
    appliedRules: [],
    ...over,
  } as StockTransferResult;
}

function stockMeta(n: number): StockAggregateMeta {
  const items = Array.from({ length: n }, () => stockRes());
  const aggregated = {
    items,
    totalTransferIncome: items.reduce((s, r) => s + r.transferIncome, 0),
    basicDeductionByGroup: { stock: 2_500_000, real_estate_and_other_asset: 0 },
    totalTaxBase: items.reduce((s, r) => s + r.taxBase, 0),
    totalCalculatedTax: items.reduce((s, r) => s + r.calculatedTax, 0),
    totalUnderReportPenalty: 0,
    electronicFilingCredit: 0,
    totalFinalTax: items.reduce((s, r) => s + r.finalTax, 0),
    totalLocalIncomeTax: 0,
  } as unknown as StockTransferAggregateResult;
  return { items, aggregated };
}

function renderStock(n: number) {
  const { container } = render(
    n > 1 ? (
      <StockFilingFormTable result={stockRes()} aggregate={stockMeta(n)} />
    ) : (
      <StockFilingFormTable result={stockRes()} />
    ),
  );
  return container.querySelector('[data-print-section="stock-form-table"]')!;
}

const headLabels = (table: Element) =>
  [...table.querySelectorAll("thead th")].map((th) => (th.textContent ?? "").trim());

describe("chunkColumnsForPrint — 고정 열 + 묶음 열 합 ≤ 예산", () => {
  it("예산 안이면 한 묶음", () => {
    expect(chunkColumnsForPrint([150, 190, 190, 190], (w) => w, 220)).toEqual([[150, 190, 190, 190]]);
  });
  it("넘치면 앞에서부터 나눈다 — 순서·누락·중복 없음", () => {
    const cols = [150, 190, 190, 190, 190, 190];
    const chunks = chunkColumnsForPrint(cols, (w) => w, 220);
    expect(chunks).toEqual([[150, 190, 190, 190], [190, 190]]);
    expect(chunks.flat()).toEqual(cols);
    for (const c of chunks) expect(220 + c.reduce((s, w) => s + w, 0)).toBeLessThanOrEqual(PRINT_LANDSCAPE_BUDGET_PX);
  });
  it("한 열만으로 예산을 넘어도 빈 묶음 없이 혼자 한 묶음", () => {
    expect(chunkColumnsForPrint([2000, 100], (w) => w, 220)).toEqual([[2000], [100]]);
  });
});

describe("주식 신고서(r2-print-layout-01) — 다종목은 가로 쪽 · 4종목부터 열 묶음 인쇄", () => {
  it("단건(합계 열 하나 · 560px)은 세로 쪽 — 가로 클래스 없음", () => {
    const sec = renderStock(1);
    expect(classes(sec)).not.toContain(PRINT_LANDSCAPE_SHEET);
    expect(screen.queryAllByTestId("stock-form-print-chunk")).toHaveLength(0);
  });

  it("2종목(750px)은 가로 쪽 · 스크롤 래퍼는 인쇄에서 overflow를 푼다 · 표는 인쇄 폭 100%", () => {
    const sec = renderStock(2);
    expect(classes(sec)).toContain(PRINT_LANDSCAPE_SHEET);
    expect(classes(sec)).toContain("print:overflow-visible");
    expect(classes(sec.querySelector(".overflow-x-auto"))).toContain("print:overflow-visible");
    const table = sec.querySelector("table")!;
    expect(classes(table)).toContain("print:w-full!");
    // 화면 폭은 종전 px 그대로 — 열은 총폭 비율(220/750)
    expect(table.style.width).toBe("750px");
    expect(parseFloat((table.querySelector("col") as HTMLElement).style.width)).toBeCloseTo((220 / 750) * 100, 5);
    // 3종목(940px)까지는 묶지 않는다
    expect(screen.queryAllByTestId("stock-form-print-chunk")).toHaveLength(0);
  });

  it("5종목(1,320px)은 묶음 표로 인쇄 — 화면 표는 인쇄 제외 · 묶음마다 항목 열 · 종목 열 누락·중복 없음", () => {
    const sec = renderStock(5);
    const screenTable = sec.querySelector("table")!;
    expect(classes(screenTable)).toContain("print:hidden");

    const chunks = screen.getAllByTestId("stock-form-print-chunk");
    expect(chunks).toHaveLength(2);
    for (const c of chunks) {
      expect(classes(c)).toEqual(expect.arrayContaining(["hidden", "print:block"]));
      const t = c.querySelector("table")!;
      expect(headLabels(t)[0]).toBe("항목");
      expect(parseInt(t.style.width, 10)).toBeLessThanOrEqual(PRINT_LANDSCAPE_BUDGET_PX);
    }
    const screenData = headLabels(screenTable).slice(1);
    const chunkData = chunks.flatMap((c) => headLabels(c.querySelector("table")!).slice(1));
    expect(chunkData).toEqual(screenData);
    // 행 수도 같다 — 묶음 표가 행을 빠뜨리지 않는다
    for (const c of chunks) {
      expect(c.querySelectorAll("tbody tr")).toHaveLength(screenTable.querySelectorAll("tbody tr").length);
    }
  });
});

describe("양도 신고서 격자(r2-print-layout-04 · r2-transfer-new-02) — 가로 판정 · 7열부터 묶음", () => {
  const cols = (n: number) => [
    { key: "total", label: "합계" },
    ...Array.from({ length: n - 1 }, (_, i) => ({ key: `a${i}`, label: `양도 ${i + 1}번 (지분 50%)` })),
  ];
  const rows = (n: number) => [
    { label: "양도가액", values: Object.fromEntries(cols(n).map((c) => [c.key, 1_790_000_000])) },
  ];

  it("가로 판정 — 국내 160+130×n: 3열(550) 세로 · 4열(680) 가로 · 국외 230+150×n: 3열(680) 가로", () => {
    expect(isFilingGridPrintWide(3)).toBe(false);
    expect(isFilingGridPrintWide(4)).toBe(true);
    expect(isFilingGridPrintWide(2, 230, 150)).toBe(false);
    expect(isFilingGridPrintWide(3, 230, 150)).toBe(true);
  });

  it("세로 격자 — 인쇄는 종전 그대로(width:auto · 열 px), 화면은 열 폭의 합까지 펼친다", () => {
    const { container } = render(<FilingFormGrid columns={cols(3)} rows={rows(3)} />);
    const t = container.querySelector("table")!;
    expect(classes(t)).not.toContain("print:w-full!");
    expect(classes(t)).toContain("print:w-auto!");
    expect(t.style.width).toBe("max-content"); // auto면 좁은 상자에서 항목 열만 51px로 눌렸다
    expect((t.querySelector("col") as HTMLElement).style.width).toBe("160px");
  });

  it("6열(940px)은 한 표 · 인쇄 폭 100% · 열은 CSS 변수 비율(print:w-(--print-col-w)!)", () => {
    const { container } = render(<FilingFormGrid columns={cols(6)} rows={rows(6)} />);
    expect(container.querySelectorAll("table")).toHaveLength(1);
    const t = container.querySelector("table")!;
    expect(classes(t)).toContain("print:w-full!");
    const col = t.querySelector("col") as HTMLElement;
    expect(classes(col)).toContain("print:w-(--print-col-w)!");
    expect(col.style.width).toBe("160px");
    expect(parseFloat(col.style.getPropertyValue("--print-col-w"))).toBeCloseTo((160 / 940) * 100, 5);
  });

  it("7열(1,070px)은 묶음 표 2개(6+1) — 마지막 자산 열이 묶음에 있다", () => {
    const { container } = render(<FilingFormGrid columns={cols(7)} rows={rows(7)} />);
    const chunks = screen.getAllByTestId("filing-form-print-chunk");
    expect(chunks).toHaveLength(2);
    expect(classes(container.querySelector("table"))).toContain("print:hidden");
    expect(headLabels(chunks[0].querySelector("table")!)).toHaveLength(1 + 6);
    expect(headLabels(chunks[1].querySelector("table")!)).toEqual(["항목", "양도 6번 (지분 50%)"]);
    expect(chunks[1].textContent).toContain("1,790,000,000");
  });

  it("신고서 래퍼(FilingFormTable·ForeignFilingFormTable)가 격자와 같은 판정으로 가로 클래스를 단다", () => {
    for (const rel of [
      "components/calc/results/transfer/FilingFormTable.tsx",
      "components/calc/results/foreign-realestate/ForeignFilingFormTable.tsx",
    ]) {
      const s = src(rel);
      expect(s, rel).toMatch(/isFilingGridPrintWide\([^)]*\) && PRINT_LANDSCAPE_SHEET/);
      expect(s, rel).toContain('"overflow-x-auto print:overflow-visible"');
      expect(s, rel).toContain('"inline-block min-w-full print:block"');
    }
  });
});

describe("국외전출세 별지84·104호(r2-print-layout-03) — 가로 쪽 · 인쇄에서 min-width·overflow 해제", () => {
  it("별지 제104호 — 서식 루트가 가로 · 보유 현황 표 print:min-w-0 · 스크롤 래퍼 print:overflow-visible", () => {
    const { container } = render(<ExitTaxHoldingReportForm holdings={[]} departureDate="" />);
    expect(classes(container.firstElementChild)).toContain(PRINT_LANDSCAPE_SHEET);
    const table = screen.getByRole("table", { name: "국외전출자 주식등 보유 현황" });
    expect(classes(table)).toContain("print:min-w-0");
    expect(classes(table.parentElement)).toContain("print:overflow-visible");
  });

  it("별지 제84호 세율구분별 표 — 같은 배선", () => {
    const s = src("components/calc/results/ExitTaxBucketFilingTable.tsx");
    expect(s).toContain("${PRINT_LANDSCAPE_SHEET}`}\n      data-testid=\"exit-tax-bucket-filing-table\"");
    expect(s).toContain('<div className="overflow-x-auto print:overflow-visible">');
    expect(s).toContain("w-full min-w-[750px] print:min-w-0");
  });
});

describe("증여 부표1·상속 부표2 나·운용소득 표 — 가로 쪽 · 고정폭 인쇄 해제", () => {
  it("증여 부표1(r2-print-layout-02) — 가로 래퍼 안에 277mm 서식 · 인쇄에서 폭 100%", () => {
    const { container } = render(
      <GiftTaxValuationFormTable
        valuationResults={[{ estateItemId: "i1", method: "market_value", valuatedAmount: 350_000_000, breakdown: [] } as never]}
        estateItems={[{ id: "i1", category: "cash", name: "현금" }]}
        grossGiftValue={350_000_000}
        exemptAmount={0}
        aggregatedGiftValue={350_000_000}
      />,
    );
    const wrapper = container.firstElementChild!;
    expect(classes(wrapper)).toContain(PRINT_LANDSCAPE_SHEET);
    const form = wrapper.firstElementChild as HTMLElement;
    expect(form.style.width).toBe("277mm");
    expect(classes(form)).toContain("print:w-full!");
  });

  it("상속 부표2(r2-print-layout-05) — 상속인 시트 전체가 가로 · 나 표 두 곳 모두 print:w-full!", () => {
    expect(src("components/calc/inheritance/besshi-buppyo-2/Buppyo2HeirSheet.tsx")).toContain(
      'className={`mb-6 ${PRINT_LANDSCAPE_SHEET}`}',
    );
    const na = src("components/calc/inheritance/besshi-buppyo-2/Buppyo2NaTable.tsx");
    expect(na.match(/className="border-collapse print:w-full!"\n\s+style=\{\{ width: "277mm" \}\}/g)).toHaveLength(2);
  });

  it("운용소득 사용 명세(r2-aux-results-01) — 5년 평균 표만 가로 · 스크롤 래퍼 print:overflow-visible", () => {
    const s = src("app/calc/public-interest-penalty/OperatingIncomeResultTable.tsx");
    expect(s).toContain("result.fiveYear && PRINT_LANDSCAPE_SHEET");
    expect(s).toContain('<div className="overflow-x-auto print:overflow-visible">');
  });
});

describe("상속 별지 서식 — 쪽 나눔", () => {
  const base = "components/calc/inheritance/";

  it("부표2 — 카드 머리글·테두리는 인쇄에서 뺀다(가로 시트 앞 빈 세로 쪽 방지)", () => {
    const s = src(`${base}besshi-buppyo-2/BesshiBuppyo2Section.tsx`);
    expect(s).toContain("print:border-none");
    expect(s).toContain("px-4 py-3 print:hidden");
    expect(s).toContain("hidden px-4 pb-4 print:block print:p-0");
  });

  it("별지9호·부표3·별지5호·1호·2호·6호의2 — 새 쪽에서 시작한다", () => {
    for (const rel of ["filing-form-9/FilingForm9CoverSection.tsx", "deduction-besshi/DeductionBesshiFormsSection.tsx"]) {
      expect(src(base + rel), rel).toContain("print-new-page-after-selection");
    }
    for (const name of ["Besshi5FormTable", "Besshi1FormTable", "Besshi2FormTable", "Besshi6_2FormTable"]) {
      expect(src(`${base}deduction-besshi/${name}.tsx`), name).toContain("print:break-before-page");
    }
  });
});

describe("app/globals.css — named page · 선택자 범위", () => {
  const css = src("app/globals.css");
  const printBlock = css.slice(css.indexOf("@media print {"));

  it("가로 named page — A4 가로 · .print-landscape-sheet가 그 쪽을 쓴다", () => {
    expect(css).toMatch(/@page landscape-sheet \{\s*size: A4 landscape;/);
    expect(printBlock).toMatch(/\.print-landscape-sheet \{\s*page: landscape-sheet;/);
  });

  it("named page 조상은 인쇄에서 block·max-width 해제 — print:hidden 안의 양식은 제외", () => {
    expect(printBlock).toMatch(
      /:is\(\.flex, \.inline-flex, \.grid, \.inline-grid\):has\(\s*:is\(\.print-landscape-sheet, \.print-page-besshi-form4\):not\(\.print\\:hidden \*\)\s*\) \{\s*display: block;/,
    );
    expect(printBlock).toMatch(/max-width: none;\s*overflow: visible;/);
  });

  it("헤더 숨김은 앱 셸 헤더만(r2-print-layout-07 · pdf-besshi-inheritance-09) — 요소 선택자 header 단독 금지", () => {
    expect(printBlock).toContain("header[data-site-header],");
    expect(printBlock).not.toMatch(/(^|\n)\s*header,/);
    expect(src("app/layout.tsx")).toMatch(/<header data-site-header /);
  });

  it("카드 테두리 덮어쓰기는 print:border* 를 가진 요소를 제외한다(r2-print-layout-06)", () => {
    expect(printBlock).toContain('.rounded-xl:not([class*="print:border"]),');
    expect(printBlock).toContain('.rounded-lg:not([class*="print:border"]) {');
  });

  it("비상장 별지(pdf-besshi-gift-stock-10) — 전역 @page 주입 없음 · 자기 named page", () => {
    expect(css).toMatch(/@page besshi-form4 \{\s*size: A4 portrait;\s*margin: 15mm;/);
    const view = src("components/calc/inheritance/unlisted-stock-v2/BesshiForm4Buppyo3PrintView.tsx");
    expect(view).not.toMatch(/@page\s*\{/); // 이름 없는 전역 @page
    expect(view).not.toContain("style jsx");
    expect(view).toContain('className="print-page-besshi-form4 ');
  });
});

describe("별지 제10호(r2-print-layout-09)·결과 화면 조작부(print-wiring-09)", () => {
  it("별지 제10호 2단 그리드는 인쇄에서도 2단", () => {
    expect(src("components/calc/results/GiftTaxFilingFormTable.tsx")).toContain(
      "grid grid-cols-1 md:grid-cols-2 print:grid-cols-2",
    );
  });

  it.each([
    ["components/calc/shared/SaveButton.tsx", '" print:hidden "'],
    ["components/calc/shared/ResetButton.tsx", '"print:hidden inline-flex'],
    ["components/calc/shared/HomeButton.tsx", '"print:hidden " +'],
    ["components/calc/shared/WizardNav.tsx", '"print:hidden inline-flex'],
    ["components/calc/StepIndicator.tsx", '"flex items-center gap-1 mb-6 print:hidden"'],
    ["components/calc/shared/LoginPromptBanner.tsx", "px-4 py-3 text-sm print:hidden"],
  ])("%s — 인쇄 제외", (rel, needle) => {
    expect(src(rel)).toContain(needle);
  });

  it("CtaButton 두 톤 모두 인쇄 제외", () => {
    const s = src("components/calc/shared/WizardNav.tsx");
    expect(s).toMatch(/const CTA_SOLID =\s*"print:hidden /);
    expect(s).toMatch(/const CTA_OUTLINE =\s*"print:hidden /);
  });
});
