/**
 * 종부세 주택 카드 재산세 감면율 칸 — 세율 주택 수 안내 (2026-12-16 사용자 결정 3안)
 *
 * 100% 경감(과세권 있음)은 영 §4의3③3호 제외 목록에 없어 주택 수 포함. 비과세·과세면제(과세권 포기)는
 * 같은 감면율 칸(§6③ 공시가격 의제 100%)으로 입력되어 엔진이 포함해 계산하지만, 포함 여부는 확인 필요.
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

describe("재산세 감면율 칸 — 세율 주택 수 안내", () => {
  it("100% 경감은 포함 · 비과세·과세면제는 확인 필요(계산기는 포함)", () => {
    render(
      <PropertyCardEditor property={property} isCorporate={false} capMode="none" onUpdate={vi.fn()} />,
    );
    const hint = screen.getByTestId("comprehensive-reduction-house-count-hint").textContent ?? "";
    expect(hint).toContain("100% 경감 주택도 세율 적용 주택 수에는 포함");
    expect(hint).toContain("비과세·과세면제 주택(과세권 없음)");
    expect(hint).toContain("이 계산기는 포함해 계산합니다");
  });
});
