/**
 * @vitest-environment jsdom
 *
 * 국외전출세 2호·혼합 지방소득세의 경정 공제 표시 (ST-67) — 결과 카드 3줄 · 신고서 30행 주석 · 「신고서 항목 주석」 두 경로
 *
 * 설계: docs/02-design/features/stock-review-high-D.ui.design.md §2.3·§2.5·§2.6 — 수치는 설계의 손계산이다.
 *   67-1 국외주식 1,000주 전량 양도: 지방 산출 21,437,500 − 4,000,000 = 17,437,500 · 참고 14,350,000 · 총 160,937,500
 *   67-2 코스닥 10,000주(미양도) + 위 국외주식: 29,937,500 − 4,000,000 = 25,937,500 · 참고 22,837,500 · 총 254,312,500
 */
import "fake-indexeddb/auto";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { ExitTaxResultCard } from "@/components/calc/results/ExitTaxResultCard";
import { exitBucketFilingAnnotationLines } from "@/components/calc/results/ExitTaxBucketFilingTable";
import { stockFilingAnnotationLines } from "@/components/calc/stock-transfer/stock-filing-annotations";
import { buildRows, deriveColumns } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import { buildExitTaxApiBody } from "@/lib/calc/stock-transfer-tax-api-foreign-exit";
import { buildExitTaxEngineInput } from "@/lib/api/stock-transfer-exit-tax-engine-input";
import { calculateExitTax } from "@/lib/tax-engine/stock-transfer/exit-tax";
import { toStockTransferResultFromExitTax } from "@/lib/tax-engine/stock-transfer/exit-tax-filing-adapter";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { exitForm, F1, F1_SOLD, H1 } from "../../../_helpers/exit-tax-2027-form";

const resultOf = (form: StockTransferFormData) => calculateExitTax(buildExitTaxEngineInput(buildExitTaxApiBody(form)));

const single = () => resultOf(exitForm({ etHoldings: [F1({ actualTransfer: F1_SOLD })] }));
const mixed = () =>
  resultOf(
    exitForm({
      etHoldings: [H1(), F1({ actualTransfer: F1_SOLD })],
      etBasicDeductionAllocClause1: "2,500,000",
      etBasicDeductionAllocClause2b: "0",
    }),
  );

/** 결과 카드의 «라벨 → 값» 한 줄 */
function rowValue(out: string, label: string): string | undefined {
  const doc = new DOMParser().parseFromString(out, "text/html");
  const span = [...doc.querySelectorAll("span")].find((s) => s.textContent === label);
  return span?.parentElement?.querySelector(":scope > div > span")?.textContent ?? undefined;
}
const card = (r: ReturnType<typeof single>) => renderToStaticMarkup(<ExitTaxResultCard result={r} />);

const CREDIT = "지방소득세 세액공제 = (조정공제 + 외국납부세액공제 + 비거주자 세액공제) × 10% (지방세특례제한법 §167의2①)";
const PAID = "지방소득세 = 지방 산출세액 − 지방소득세 세액공제 (0보다 작으면 0 · 10원 미만 절사)";
const REF = "참고: (산출세액 − 경정 공제) × 10%로 본 지방소득세 (10원 미만 절사)";
const TOTAL = "총 납부세액 = 결정세액 + 지방소득세";

describe("⑦ 결과 카드 — 지방 산출 − 공제 = 납부", () => {
  it("67-1 2호 단일", () => {
    const out = card(single());
    expect(rowValue(out, "지방 산출세액 = 과세표준에 지방세법 §103의3⑧ 표 적용")).toBe("21,437,500");
    expect(rowValue(out, CREDIT)).toBe("4,000,000");
    expect(rowValue(out, PAID)).toBe("17,437,500");
    expect(rowValue(out, REF)).toBe("14,350,000");
    expect(rowValue(out, TOTAL)).toBe("160,937,500");
    expect(out).toContain("두 값이 다를 수 있습니다 — 확인 필요");
  });

  it("67-2 혼합", () => {
    const out = card(mixed());
    const head =
      "지방 산출세액 = 1호 구분은 산출세액 × 10%, 2호 구분은 지방세법 §103의3⑧ 표 — 구분별 10원 미만 절사의 합";
    expect(rowValue(out, head)).toBe("29,937,500");
    expect(rowValue(out, CREDIT)).toBe("4,000,000");
    expect(rowValue(out, PAID)).toBe("25,937,500");
    expect(rowValue(out, REF)).toBe("22,837,500");
    expect(rowValue(out, TOTAL)).toBe("254,312,500");
  });

  it("공제 없는 2호(매도 전)는 현행 라벨 그대로", () => {
    const out = card(resultOf(exitForm()));
    expect(rowValue(out, "지방소득세 = 과세표준에 지방세법 §103의3⑧ 표 적용 (10원 미만 절사)")).toBe("21,437,500");
    expect(rowValue(out, "참고: 산출세액 × 10%로 본 지방소득세 (10원 미만 절사)")).toBe("18,350,000");
    expect(out).not.toContain("지방소득세 세액공제");
    expect(out).not.toContain("§167의2");
  });
});

describe("신고서 30행 주석 · 항목 주석", () => {
  const adapted = (r: ReturnType<typeof single>) => toStockTransferResultFromExitTax(r, { departureDate: new Date("2027-01-01"), totalShareCount: 1_000 });
  const note30 = (r: ReturnType<typeof single>) => {
    const a = adapted(r);
    const { columns } = deriveColumns(a, undefined);
    return buildRows(a, columns, undefined).find((row) => row.label === "30. 지방소득세")?.labelNote;
  };

  it("30행 — 2호 + 공제", () => {
    expect(note30(single())).toBe(
      "지방세법 §103의3 — 과세표준에 지방세법 §103의3⑧ 표 적용 − 조정·외국납부·비거주자 공제 × 10% (지방세특례제한법 §167의2①), 10원 절사",
    );
  });

  it("30행 — 2호 매도 전은 현행 문구", () => {
    expect(note30(resultOf(exitForm()))).toBe("지방세법 §103의3 — 과세표준에 지방세법 §103의3⑧ 표 적용, 10원 절사");
  });

  const SENTENCE =
    "지방 산출세액 21,437,500에서 경정 공제의 10% 4,000,000(지방세특례제한법 §167의2①)를 뺀 값(17,437,500), 10원 미만 절사. 참고값 — (산출세액 − 경정 공제) × 10%는 14,350,000이며";

  it("항목 주석 — 구분 1개(25행 표)", () => {
    const line = stockFilingAnnotationLines(adapted(single())).find((l) => l.startsWith("지방소득세:"));
    expect(line).toContain(SENTENCE);
    expect(line).toContain("확인 필요");
  });

  it("항목 주석 — 구분 2개(세율구분별 표)", () => {
    const line = exitBucketFilingAnnotationLines(mixed()).find((l) => l.startsWith("지방소득세:"));
    expect(line).toContain("지방 산출세액 29,937,500에서");
    expect(line).toContain("뺀 값(25,937,500)");
    expect(line).toContain("(산출세액 − 경정 공제) × 10%는 22,837,500이며");
  });

  it("항목 주석 — 공제 없으면 현행 문장", () => {
    const line = exitBucketFilingAnnotationLines(resultOf(exitForm())).find((l) => l.startsWith("지방소득세:"));
    expect(line).toContain("표를 과세표준에 직독한 값(21,437,500), 10원 미만 절사. 참고값 — 산출세액 × 10%는 18,350,000이며");
  });
});
