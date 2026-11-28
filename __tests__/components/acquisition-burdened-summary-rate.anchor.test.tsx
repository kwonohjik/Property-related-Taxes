/**
 * V-3 anchor (계획: docs/00-pm/acquisition-residual-values.plan.md PR-3 · 결정 Q-3 (가))
 *
 * 부담부증여는 유상분·무상분을 따로 계산하는데, 최상위 `appliedRate`·`isSurcharged`는 분리 전 단일
 * 판정에서 나와 「적용세율 1%·중과 아님」으로 표시됐다(실제 유상분 8%·무상분 12%).
 * - 엔진: `burdenedGiftBreakdown`에 부분별 세율·중과 여부 echo, 최상위 `isSurcharged`·`surchargeReason` 정정
 * - 화면: 「과세 정보」 적용세율을 부분별로, 단일 세율 전제 카드(중과 흐름도·선형보간·주택 수 시나리오표) 숨김
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { AcquisitionTaxResultView } from "@/components/calc/results/AcquisitionTaxResultView";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

function burdened(over: Partial<AcquisitionTaxInput> = {}) {
  return calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "burdened_gift",
    acquiredBy: "individual",
    reportedPrice: 0,
    marketValue: 500_000_000,
    standardValue: 400_000_000,
    wholeHouseStandardValue: 400_000_000,
    encumbrance: 200_000_000,
    houseCountAfter: 2,
    isRegulatedArea: true,
    isMetropolitanRegion: true,
    areaSqm: 84,
    contractDate: "2026-11-01",
    ...over,
  } as AcquisitionTaxInput);
}

const text = (r: ReturnType<typeof burdened>) => {
  const { container } = render(<AcquisitionTaxResultView result={r} isRegulatedArea />);
  return (container.textContent ?? "").replace(/\s+/g, " ");
};

describe("V-3 엔진 — 부분별 세율 echo · 최상위 중과 정정", () => {
  it("조정 2주택 · 시가 5억 · 채무 2억 → 유상 8% · 무상 12% · 최상위 중과", () => {
    const r = burdened();
    expect(r.totalTax).toBe(54_000_000); // 세액 불변
    expect(r.burdenedGiftBreakdown).toMatchObject({
      onerousRate: 0.08, onerousSurcharged: true,
      gratuitousRate: 0.12, gratuitousSurcharged: true,
    });
    expect(r.isSurcharged).toBe(true);
    expect(r.surchargeReason).toMatch(/유상분.*8%.*무상분.*12%/);
    expect(r.surchargeDetail?.surchargeExceptions?.join(" ") ?? "").not.toContain("무상취득 — 다주택 중과");
  });

  it("비조정 1주택(중과 없음) → 부분별 기본세율 · 최상위 중과 아님", () => {
    const r = burdened({ isRegulatedArea: false, houseCountAfter: 1 });
    expect(r.burdenedGiftBreakdown?.onerousSurcharged).toBe(false);
    expect(r.burdenedGiftBreakdown?.gratuitousSurcharged).toBe(false);
    expect(r.isSurcharged).toBe(false);
  });
});

describe("V-3 화면 — 부분별 적용세율 · 단일 세율 카드 숨김", () => {
  it("과세 정보에 「유상분 8%」·「무상분 12%」, 「적용세율 1%」 없음", () => {
    const t = text(burdened());
    expect(t).toContain("유상분 8%");
    expect(t).toContain("무상분 12%");
    expect(t).not.toMatch(/적용세율\s*1%/);
  });

  it("중과 흐름도·주택 수 시나리오표가 나오지 않는다", () => {
    const t = text(burdened());
    expect(t).not.toContain("중과세율 결정 흐름");
    expect(t).not.toContain("보유 주택 수별 세율 시뮬레이션");
  });

  it("중과세 적용 카드에 합성 사유가 나온다", () => {
    expect(text(burdened())).toMatch(/중과세 적용.*유상분/);
  });
});
