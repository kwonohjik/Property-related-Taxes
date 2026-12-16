/**
 * 종부세 주택 카드 「재산세 부과세액 (직접입력)」 안내 — 집행기준 9-4의3-2
 *
 * 공제 재산세는 지방세법 §112①1호 세액(본세)이다(종부세법 시행령 §4의3①). 도시지역분(§112①2호)·
 * 지방교육세가 든 고지서 합계를 넣으면 공제가 과다해진다 — 칸 설명이 「본세만」을 말해야 한다.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { PropertyCardEditor } from "@/components/calc/PropertyCardEditor";
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";

afterEach(cleanup);

const property = {
  id: "p1",
  assessedValue: "",
  location: "non_metro",
  exclusionType: "none",
  section8para4Type: "none",
  reductionRate: "",
  ownershipRatio: "100",
  appurtenantSplitEnabled: false,
  propertyTaxAmount: "",
  multiFamilyEnabled: false,
  floorUnits: [],
} as unknown as PropertyEntry;

describe("재산세 부과세액 직접입력 칸 안내", () => {
  it("본세만 — 도시지역분·지방교육세 제외, 탄력세율·상한·감면 적용 후", () => {
    render(
      <PropertyCardEditor property={property} isCorporate={false} capMode="none" onUpdate={vi.fn()} />,
    );
    const hint = screen.getByTestId("comprehensive-property-tax-amount-hint").textContent ?? "";
    expect(hint).toContain("재산세 본세만");
    expect(hint).toContain("도시지역분·지방교육세 제외");
    expect(hint).toContain("탄력세율·세부담 상한·감면 적용 후");
  });
});
