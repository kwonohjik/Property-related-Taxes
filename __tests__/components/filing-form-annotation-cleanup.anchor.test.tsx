/**
 * anchor — 신고서 양식에는 항목명과 값만, 칸 주석은 상세명세서 「신고서 항목 주석」으로 (2026-12-18 사용자 요청 · P1)
 *
 * 계획서: `docs/02-design/features/filing-form-annotation-cleanup.plan.md`
 * 발단(이미지 6): 환산취득가 단건 신고서 「필요경비」 칸 아래 붉은 글씨 「자본적지출·양도비 N은 필요경비개산공제로 갈음되어 차감되지 않습니다
 * (소득세법 시행령 §163⑥)」(R19). 그 문장은 상세명세서 본문에 없어 「신고서 항목 주석」 그룹으로 옮긴다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { FilingFormTable } from "@/components/calc/results/transfer/FilingFormTable";
import { DetailedCalculationStatementCard } from "@/components/calc/results/transfer/DetailedCalculationStatementCard";
import { filingFormAnnotations } from "@/components/calc/results/transfer/filing-annotations";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { buildSingleFilingHeadPdfRows } from "@/components/calc/results/transfer/filing-head-pdf-rows";
import { buildSingleFilingNotePdfLines } from "@/components/calc/results/transfer/filing-head-pdf-rows";
import { TransferSection } from "@/lib/pdf/ResultPdfTransferSections";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";

afterEach(cleanup);
const rates = makeMockRates();

const R19 = "자본적지출·양도비 25,000,000은 필요경비개산공제로 갈음되어 차감되지 않습니다 (소득세법 시행령 §163⑥)";

/** 환산취득가 본문 — 자본적지출 20,000,000 + 양도비 5,000,000은 개산공제로 갈음된다(엔진은 차감하지 않는다). */
function estimated() {
  const result = calculateTransferTax(
    baseTransferInput({
      propertyType: "housing",
      transferPrice: 900_000_000,
      transferDate: new Date("2024-06-01"),
      acquisitionDate: new Date("2015-06-01"),
      useEstimatedAcquisition: true,
      isOneHousehold: false,
      householdHousingCount: 2,
      residencePeriodMonths: 0,
      isNonBusinessLand: false,
      standardPriceAtAcquisition: 100_000_000,
      standardPriceAtTransfer: 300_000_000,
      capitalExpenditure: 20_000_000,
      transferExpense: 5_000_000,
      expenses: 25_000_000,
    } as Partial<TransferTaxInput>),
    rates,
  );
  const formData = {
    transferDate: "2024-06-01",
    filingDate: "2024-08-31",
    contractTotalPrice: "900000000",
    assets: [{ ...makeDefaultAsset(1), acquisitionDate: "2015-06-01", directExpenses: "25000000" }],
  } as unknown as TransferFormData;
  return { result, formData };
}

describe("P1 — 신고서 양식 칸에는 값만", () => {
  it("🔴 이미지 6 — 「필요경비」 칸 아래 붉은 주석이 신고서 양식에 없다 · 칸 값은 그대로", () => {
    const { result, formData } = estimated();
    const { container } = render(<FilingFormTable result={result} formData={formData} />);
    const text = container.textContent ?? "";
    expect(text).not.toContain("필요경비개산공제로 갈음");
    expect(container.querySelector('[data-testid="filing-rose-note"]')).toBeNull();
    const expenseRow = [...container.querySelectorAll("tr")].find((tr) => tr.querySelector("td")?.textContent?.trim() === "필요경비")!;
    // 항목명 칸 + 합계 칸 — 합계 칸 글자는 금액(개산공제)뿐이다
    expect(expenseRow.querySelectorAll("td")[1].textContent).toMatch(/^[\d,]+$/);
  });

  it("🔴 같은 문장이 상세명세서 「신고서 항목 주석」에 「필요경비 — 주석」으로 한 번 실린다", () => {
    const { result, formData } = estimated();
    const anns = filingFormAnnotations({ result, formData });
    expect(anns).toContainEqual({ item: "필요경비", text: R19, inStatement: false });
    const { getByTestId, getAllByTestId } = render(
      <DetailedCalculationStatementCard result={result} formData={formData} filingAnnotations={anns} />,
    );
    expect(getByTestId("statement-filing-annotations").textContent).toContain("신고서 항목 주석");
    const lines = getAllByTestId("statement-filing-annotation").map((li) => li.textContent);
    expect(lines.filter((l) => l?.includes("필요경비개산공제로 갈음"))).toEqual([`필요경비 — ${R19}`]);
  });

  it("짝 — 상세명세서 본문에 같은 문장이 있는 주석(`inStatement`)은 그룹에 다시 싣지 않는다", () => {
    const flagged = [{ item: "취득가액", text: "감가상각비 1을 공제한 취득가액입니다", inStatement: true }];
    const { queryByTestId } = render(<DetailedCalculationStatementCard {...estimated()} filingAnnotations={flagged} />);
    expect(queryByTestId("statement-filing-annotations")).toBeNull();
  });

  it("짝 — 주석이 없으면 그룹도 없다", () => {
    const { result, formData } = estimated();
    const { queryByTestId } = render(<DetailedCalculationStatementCard result={result} formData={formData} filingAnnotations={[]} />);
    expect(queryByTestId("statement-filing-annotations")).toBeNull();
  });
});

/** react-pdf 요소 트리의 글자(함수 컴포넌트는 펼친다) */
const pdfText = (n: unknown): string => {
  if (n == null || typeof n === "boolean") return "";
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(pdfText).join(" ");
  const el = n as { type?: unknown; props?: { children?: unknown } };
  if (typeof el.type === "function") return pdfText((el.type as (p: unknown) => unknown)(el.props));
  return pdfText(el.props?.children);
};

describe("P2 — 결과 PDF: 신고서 양식 섹션에는 항목·금액만, 주석은 「계산 상세 주석」", () => {
  it("🔴 환산 필요경비 주석(R19)이 PDF 「계산 상세 주석」에 실리고 신고서 양식 섹션에는 ※ 줄이 없다", () => {
    const { result, formData } = estimated();
    const args = { result, formData, asset: formData.assets[0] };
    const notes = buildSingleFilingNotePdfLines(args);
    expect(notes).toContain(`필요경비 — ${R19}`);
    const text = pdfText(
      TransferSection({ r: result as unknown as Record<string, unknown>, headRows: buildSingleFilingHeadPdfRows(args), filingNotes: notes }),
    );
    const filingPart = text.slice(text.indexOf("신고서 양식"), text.indexOf("계산 상세 주석"));
    expect(text.indexOf("계산 상세 주석")).toBeGreaterThan(0);
    expect(filingPart).not.toContain("※");
    expect(text.slice(text.indexOf("계산 상세 주석"))).toContain(`※ 필요경비 — ${R19}`);
  });
});
