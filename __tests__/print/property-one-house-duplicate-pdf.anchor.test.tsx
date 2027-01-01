/**
 * 재산세 PDF — 특례세율과 전세사기피해주택 경감 중복 배제의 선택 사유가 실린다 (지방세법 §111의2④).
 */
import { describe, it, expect } from "vitest";
import type { ReactNode } from "react";
import { isValidElement } from "react";
import { PropertyCalcPdf } from "@/lib/pdf/ResultPdfDocument";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";

function texts(node: ReactNode): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (isValidElement(node)) return texts((node.props as { children?: ReactNode }).children);
  return [];
}

function pdfText(area: number) {
  const r = calculatePropertyTax({
    objectType: "housing",
    publishedPrice: 500_000_000,
    isOneHousehold: true,
    targetDate: "2027-06-01",
    isJeonseFraudVictimHouse: true,
    jeonseFraudExclusiveArea: area,
    jeonseFraudFirstLiabilityYear: 2027,
  });
  return texts(PropertyCalcPdf({ r: r as never })).join("\n");
}

describe("중복 배제 선택 사유 PDF", () => {
  it.each([
    [70, "전세사기피해주택 경감 미적용", "427,500"],
    [50, "1세대 1주택 특례세율 미적용", "285,000"],
  ])("%i㎡ → %s", (area, label, amount) => {
    const t = pdfText(area);
    expect(t).toContain(label);
    expect(t).toContain("§111의2④");
    expect(t).toContain(amount);
  });
});
