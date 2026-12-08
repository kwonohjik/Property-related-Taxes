/**
 * anchor: RO2612 S4 — 종부세 결과 화면 잔여 (C3 후속 · 사용자 결정 4번)
 *
 * - view-acq-prop-comp-03 잔여: 별지5호(세부담상한초과세액 계산명세서)가 주택 상한(result.taxCap)이 있을 때만 나오고
 *   토지 열이 늘 빈칸이었다 — 토지 상한(종부세법 §15②)이 걸려도 서식 어디에도 안 나왔다.
 *   서식 원문(2022.9.23. 시행 시행규칙 별지 제5호서식 ⑬~㉑ · 현행 별지 제35호서식 ⑫~⑳)에
 *   종합합산토지·별도합산토지 칸이 있고 토지 상한비율은 150%.
 * - 2026-12 현행판 전환(RO2612 서식 대조): 칸 번호는 현행 별지 제35호서식 기준 ⑫~⑳ (구 ③ 추가공제 삭제로 구 ④ 이후
 *   한 칸씩 당김 — 2023. 3. 20. 개정, 별지 번호 변경은 2025. 3. 21. 개정). ⑯ 상한비율은 한 칸·실제 적용 비율 표기(☑ 없음).
 * - 다가구 구별 안분 명세 펼치기 버튼이 인쇄에 찍혔다 → 버튼 print:hidden, 인쇄 전용 소제목.
 * - HousingPayableTaxCalcCard ①: 지분만 있고 감면이 없어도 「과세 공시가격 : 15억원 = 10.5억원」 등식이 찍혔다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { ComprehensiveTaxResultView } from "@/components/calc/results/ComprehensiveTaxResultView";
import { HousingPayableTaxCalcCard } from "@/components/calc/results/comprehensive-payable-calc";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput, LandParcelInput } from "@/lib/tax-engine/types/comprehensive.types";
import type { ComprehensiveTaxResult } from "@/lib/tax-engine/types/comprehensive.types";
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";

afterEach(cleanup);

const cell = (c: HTMLElement, id: string) => c.querySelector(`[data-besshi-cell="${id}"]`)?.textContent ?? null;
const n = (v: number) => v.toLocaleString("ko-KR");

// 교재 사례11 별도합산 필지(직전 공시 없음) + 직전연도 총세액 1.5억 직접 입력 → §15② 상한 적용
const SEP: LandParcelInput[] = [
  { parcelId: "pc1", jurisdiction: "강원 평창군", area: 100_000, shareRatio: 0.5, officialPricePerSqm: 180_000 },
  { parcelId: "y1", jurisdiction: "경기 용인시", name: "용인-1", area: 100_000, shareRatio: 1, officialPricePerSqm: 140_000 },
  { parcelId: "y2", jurisdiction: "경기 용인시", name: "용인-2", area: 200_000, shareRatio: 1, officialPricePerSqm: 140_000 },
];
// 교재 사례10 종합합산 필지(직전 공시 있음 → 직전연도 상당액 자동계산)
const AGG: LandParcelInput[] = [
  { parcelId: "s1", jurisdiction: "서초구", area: 200, shareRatio: 0.5, officialPricePerSqm: 4_300_000, priorOfficialPricePerSqm: 3_200_000 },
  { parcelId: "p1", jurisdiction: "송파구", name: "송파구-1", area: 100, shareRatio: 1, officialPricePerSqm: 3_700_000, priorOfficialPricePerSqm: 3_300_000 },
  { parcelId: "p2", jurisdiction: "송파구", name: "송파구-2", area: 200, shareRatio: 1, officialPricePerSqm: 5_000_000, priorOfficialPricePerSqm: 4_000_000 },
];
const landOnly = (extra: Partial<ComprehensiveTaxInput>) =>
  calculateComprehensiveTax({ assessmentYear: 2022, isOneHouseOwner: false, properties: [], ...extra } as ComprehensiveTaxInput);

describe("view-acq-prop-comp-03 잔여 — 별지5호 토지 열·토지 상한 게이트", () => {
  it("주택 없이 별도합산 토지 상한만 걸려도 별지 제35호서식이 나오고 ⑫~⑳ 별도합산 칸이 채워진다", () => {
    const r = landOnly({ landSeparateParcels: SEP, landSeparatePreviousYearTotalTax: 150_000_000 });
    const sep = r.separateLandTax!;
    expect(r.taxCap).toBeUndefined();
    expect(sep.taxCap?.isApplied).toBe(true);
    const { container } = render(<ComprehensiveTaxResultView result={r} />);
    expect(container.querySelector('[data-print-id="filing-form-buppyo5"]')).not.toBeNull();
    expect(cell(container, "comp-b5-⑫-sep-land")).toBe(n(sep.taxBeforeCap!));
    // 직접 입력 — ⑬⑭ 빈칸, ⑮ 입력값
    expect(cell(container, "comp-b5-⑬-sep-land")).toBe("");
    expect(cell(container, "comp-b5-⑭-sep-land")).toBe("");
    expect(cell(container, "comp-b5-⑮-sep-land")).toBe("150,000,000");
    expect(cell(container, "comp-b5-⑯-sep-land")).toBe("150%");
    expect(cell(container, "comp-b5-⑰-sep-land")).toBe("225,000,000");
    expect(cell(container, "comp-b5-⑱-sep-land")).toBe(n(sep.currentYearTotalEquivalent!));
    expect(cell(container, "comp-b5-⑲-sep-land")).toBe("225,000,000");
    const excess = sep.taxBeforeCap! - sep.taxCap!.cappedTax;
    expect(excess).toBeGreaterThan(0);
    expect(cell(container, "comp-b5-⑳-sep-land")).toBe(n(excess));
    // 본표 ⑨ 별도합산 칸과 같은 값
    expect(cell(container, "comp-main-⑨-sep-land")).toBe(n(excess));
    // 주택 상한이 없으면 주택 ⑳은 빈칸(0으로 단정하지 않음)
    expect(cell(container, "comp-b5-⑳-housing")).toBe("");
  });

  it("종합합산 토지 자동계산(교재 사례10) — ⑫~⑳ 종합합산 칸", () => {
    const r = landOnly({ landAggregateParcels: AGG });
    const { container } = render(<ComprehensiveTaxResultView result={r} />);
    expect(container.querySelector('[data-print-id="filing-form-buppyo5"]')).not.toBeNull();
    expect(cell(container, "comp-b5-⑫-agg-land")).toBe("8,638,017");
    expect(cell(container, "comp-b5-⑬-agg-land")).toBe("4,575,000");
    expect(cell(container, "comp-b5-⑭-agg-land")).toBe("6,029,916");
    expect(cell(container, "comp-b5-⑮-agg-land")).toBe("10,604,916");
    expect(cell(container, "comp-b5-⑯-agg-land")).toBe("150%");
    expect(cell(container, "comp-b5-⑰-agg-land")).toBe("15,907,374");
    expect(cell(container, "comp-b5-⑱-agg-land")).toBe("14,438,017");
    expect(cell(container, "comp-b5-⑲-agg-land")).toBe("15,907,374");
    expect(cell(container, "comp-b5-⑳-agg-land")).toBe("0");
    // 별도합산 토지가 없으면 그 열은 빈칸
    expect(cell(container, "comp-b5-⑫-sep-land")).toBe("");
  });

  it("토지 상한도 주택 상한도 없으면 별지5호를 내지 않는다", () => {
    const r = landOnly({ landSeparateParcels: SEP });
    expect(r.separateLandTax?.taxCap).toBeUndefined();
    const { container } = render(<ComprehensiveTaxResultView result={r} />);
    expect(container.querySelector('[data-print-id="filing-form-buppyo5"]')).toBeNull();
  });
});

describe("다가구 구별 안분 명세 — 펼치기 버튼은 인쇄하지 않는다", () => {
  it("버튼 print:hidden · 인쇄 전용 소제목(hidden print:block)이 명세 앞에 있다", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: false,
      properties: [
        { propertyId: "p1", assessedValue: 2_000_000_000, exclusionType: "none", floorUnits: [{ label: "1층", area: 100 }, { label: "2층", area: 100 }] },
      ],
    } as ComprehensiveTaxInput);
    const { container } = render(<HousingPayableTaxCalcCard result={r} />);
    const btn = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("다가구 구별 안분 명세"))!;
    expect(btn.className).toContain("print:hidden");
    const caption = [...container.querySelectorAll("p")].find((p) => p.textContent === "다가구 구별 안분 명세 (2개 구)")!;
    expect(caption).toBeDefined();
    expect(caption.className).toContain("hidden print:block");
  });
});

describe("HousingPayableTaxCalcCard ① — 감면이 없으면 「과세 공시가격」 감면 산식 줄을 그리지 않는다", () => {
  const run = (assessedValue: number, reductionRate?: number) =>
    calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: false,
      properties: [{ propertyId: "p1", assessedValue, exclusionType: "none", ownershipRatio: 0.7, reductionRate }],
    } as ComprehensiveTaxInput);

  it("지분 70%만 — 감면 산식 줄 없음", () => {
    const r = run(1_500_000_000);
    expect(r.effectiveIncludedAssessedValue).toBeLessThan(r.includedAssessedValue);
    const { container } = render(<HousingPayableTaxCalcCard result={r} />);
    expect(container.textContent).not.toContain("과세 공시가격 :");
  });

  it("지분 70% + 감면 50% — 감면 산식 줄에 지분율도 들어가 등식이 맞는다", () => {
    const r = run(3_000_000_000, 0.5);
    expect(r.effectiveIncludedAssessedValue).toBe(1_050_000_000);
    const { container } = render(<HousingPayableTaxCalcCard result={r} />);
    expect(container.textContent).toContain("과세 공시가격 : 30억원×70%×(1−50%) = 10.5억원");
  });
});

describe("HousingPayableTaxCalcCard ① 지분 줄 — 감면이 함께 있어도 지분만 반영한 안분 공시가격 (RO2612 S4-comp 리뷰)", () => {
  it("30억원 · 지분 70% · 감면 50% — 지분 줄 21억원, 감면 산식 줄 10.5억원", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: false,
      properties: [{ propertyId: "p1", assessedValue: 3_000_000_000, exclusionType: "none", ownershipRatio: 0.7, reductionRate: 0.5 }],
    } as ComprehensiveTaxInput);
    const form = [{ ownershipRatio: "70" }] as PropertyEntry[];
    const { container } = render(<HousingPayableTaxCalcCard result={r} properties={form} />);
    const own = container.querySelector('[data-testid="payable-step1-ownership"]')!;
    expect(own.textContent).toContain("공시가격 × 지분율(70%) = 안분 공시가격 : 21억원");
    expect(container.textContent).toContain("과세 공시가격 : 30억원×70%×(1−50%) = 10.5억원");
  });

  it("지분 70%만(감면 없음) — 지분 줄은 종전대로 10.5억원", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: false,
      properties: [{ propertyId: "p1", assessedValue: 1_500_000_000, exclusionType: "none", ownershipRatio: 0.7 }],
    } as ComprehensiveTaxInput);
    const form = [{ ownershipRatio: "70" }] as PropertyEntry[];
    const { container } = render(<HousingPayableTaxCalcCard result={r} properties={form} />);
    const own = container.querySelector('[data-testid="payable-step1-ownership"]')!;
    expect(own.textContent).toContain("안분 공시가격 : 10.5억원");
  });
});

describe("별지5호 토지 열 — taxBeforeCap echo가 없는 옛 이력은 ⑫·⑳을 「0」으로 찍지 않는다 (RO2612 S4-comp 리뷰)", () => {
  it("종합합산 토지 상한은 있으나 taxBeforeCap·currentYearTotalEquivalent echo 없음 → ⑫·⑳ 빈칸", () => {
    const r = landOnly({ landAggregateParcels: AGG });
    const agg = r.aggregateLandTax!;
    expect(agg.taxCap).toBeDefined();
    // echo 도입 전(2026-06-13 전) 저장 이력 모사
    const legacy = {
      ...r,
      aggregateLandTax: { ...agg, taxBeforeCap: undefined, currentYearTotalEquivalent: undefined },
    } as unknown as ComprehensiveTaxResult;
    const { container } = render(<ComprehensiveTaxResultView result={legacy} />);
    expect(container.querySelector('[data-print-id="filing-form-buppyo5"]')).not.toBeNull();
    expect(cell(container, "comp-b5-⑫-agg-land")).toBe("");
    expect(cell(container, "comp-b5-⑳-agg-land")).toBe("");
    // 상한 echo(⑰⑲)는 그대로
    expect(cell(container, "comp-b5-⑰-agg-land")).toBe("15,907,374");
  });
});
