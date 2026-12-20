/**
 * 상속세 PDF 「계산 내역」 = 결과 카드 「상속세 과세 요약」 행 구성 (#3841 카드 수정의 PDF 짝).
 *
 * 종전 PDF는 상속재산가액 → 비과세 → 과세가액으로 건너뛰어 추정상속재산·장례비·채무·사전증여 행이 없었다 —
 * PDF 행을 더해도 과세가액이 나오지 않았다.
 *
 * (P-1) 행 합계: 과세가액 앞 행을 부호대로 더하면 과세가액이다(종합 사례 — 추정·채무·장례비·사전증여 모두 있음).
 * (P-2) 카드와 같은 라벨·순서(종합 사례·현금 단일 사례) — 한쪽만 고치면 깨진다.
 * (P-3) PDF 문서 트리에 그 행들이 실제로 찍힌다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { buildInheritanceSummaryRows } from "@/lib/pdf/inheritance-summary-rows";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import {
  EXAMPLE_INPUT,
  EXAMPLE_HEIRS,
  EXAMPLE_ESTATE_ITEMS,
  EXAMPLE_DEBT_ITEMS,
  EXAMPLE_PRIOR_GIFTS,
  DEATH_DATE,
} from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";

afterEach(cleanup);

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

/** 결과 카드 「상속세 과세 요약」의 행 라벨(화면 순서). */
function cardLabels(result: InheritanceTaxResult): string[] {
  render(
    <InheritanceTaxResultView
      result={result}
      onReset={() => {}}
      onBack={() => {}}
      heirs={EXAMPLE_HEIRS}
      debtItems={EXAMPLE_DEBT_ITEMS as never}
      estateItems={EXAMPLE_ESTATE_ITEMS}
      priorGifts={EXAMPLE_PRIOR_GIFTS}
      deathDate={DEATH_DATE}
    />,
  );
  const rowsBox = screen.getByRole("heading", { name: "상속세 과세 요약" }).parentElement!.nextElementSibling!;
  return Array.from(rowsBox.children).map((row) => row.querySelector("span")!.textContent!);
}

const COMPREHENSIVE = calcInheritanceTax(EXAMPLE_INPUT);

const CASH_ONLY: InheritanceTaxInput = {
  decedentType: "resident",
  deathDate: "2026-06-01",
  estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 1_000_000_000 }],
  funeralExpense: 0,
  funeralIncludesBongan: false,
  debts: 0,
  preGiftsWithin10Years: [],
  heirs: EXAMPLE_HEIRS,
  deductionInput: { heirs: EXAMPLE_HEIRS, deathDate: "2026-06-01" },
  creditInput: { isFiledOnTime: true },
};

describe("상속세 PDF 계산 내역 ↔ 결과 카드 행 구성", () => {
  it("P-1 과세가액 앞 행을 부호대로 더하면 과세가액 — 추정·장례비·채무·사전증여 행 포함", () => {
    const r = COMPREHENSIVE;
    expect(r.presumedInheritanceDetail?.total ?? 0).toBeGreaterThan(0);
    expect(r.deductedBeforeAggregation).toBeGreaterThan(0);
    expect(r.priorGiftAggregated).toBeGreaterThan(0);

    const rows = buildInheritanceSummaryRows(r);
    const cut = rows.findIndex((row) => row.label === "상속세 과세가액");
    const sum = rows
      .slice(0, cut)
      .reduce((a, row) => a + (row.sign === "-" ? -row.amount : row.amount), 0);
    expect(sum).toBe(r.taxableEstateValue);
    expect(rows.map((row) => row.label)).toEqual(
      expect.arrayContaining(["추정상속재산 합산", "장례비·채무 차감", "사전증여재산 합산"]),
    );
  });

  it.each([
    ["종합 사례", COMPREHENSIVE],
    ["현금 단일", calcInheritanceTax(CASH_ONLY)],
  ])("P-2 %s — 카드 라벨·순서 = PDF 행 라벨·순서", (_name, r) => {
    expect(buildInheritanceSummaryRows(r).map((row) => row.label)).toEqual(cardLabels(r));
  });

  it("P-2b §25② 과세최저한 미만 — 화면 카드·PDF 모두 과세표준 행에 안내 (같은 라벨)", () => {
    // 배우자 공제 최소 5억 + 일괄공제 5억 + 장례비 최소 500만원 = 1,005,000,000 → 과세표준(적용 전) 499,999
    const r = calcInheritanceTax({
      ...CASH_ONLY,
      estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 1_005_499_999 }],
    });
    expect(r.belowTaxBaseMinimum).toEqual({ rawTaxBase: 499_999, minimum: 500_000 });
    const label = "과세표준 (상증법 §25② 과세최저한 50만원 미만(499,999) — 과세 없음)";
    const card = cardLabels(r);
    expect(card).toContain(label);
    expect(buildInheritanceSummaryRows(r).map((row) => row.label)).toEqual(card);
  });

  it("P-3 PDF 문서 트리에 행 라벨과 부호 붙은 금액이 찍힌다", () => {
    const r = COMPREHENSIVE;
    const text = collectText(
      ResultPdfDocument({
        taxType: "inheritance",
        taxTypeLabel: "상속세",
        createdAt: "2026-12-01",
        resultData: r as never,
        selectedSectionIds: ["tax-summary"],
      }),
    ).join("");
    for (const row of buildInheritanceSummaryRows(r)) {
      expect(text).toContain(row.label);
      expect(text).toContain(`${row.sign ? `${row.sign} ` : ""}${row.amount.toLocaleString("ko-KR")}`);
    }
  });
});
