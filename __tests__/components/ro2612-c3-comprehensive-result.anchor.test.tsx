/**
 * anchor: RO2612 C3 — 종합부동산세 결과 화면·신고서 서식·인쇄 결함 (계산 결과 출력 리뷰 2026-12-07)
 *
 * - print-wiring-01 신고서 서식 4종이 PrintSection 하나(filing-form-main)에 묶여 부표만 골라도 인쇄되지 않았다
 * - print-wiring-08 다가구 구별 안분 명세가 접혀 있으면 인쇄에서 빠지고 버튼 글자만 찍혔다
 * - view-02 별도합산 섹션 — §15② 세부담상한 행 없음 + 「결정세액 (세부담 상한 없음)」
 * - view-03 신고서 본표 ⑨ 별도합산 칸이 비었다
 * - view-04 주택분 과세표준 섹션이 지분·감면 전 공시가격으로 「공제 후 금액」을 다시 계산했다
 * - view-05 별지5호 ①·별지5호부표 ① 「감면후 공시가격」에 원공시가 들어갔다
 * - view-15 산출근거 억원·퍼센트가 소수 셋째 자리에서 반올림됐다
 * - view-16 「재산세 (참고)」가 주택분만인데 범위를 밝히지 않았다 → X-comp-total에서 토지분 재산세도 포함(사용자 결정)
 * - view-23 부표3 재산세 공제 소제목이 주택분 조문(§4의3)만 인용했다
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import { ComprehensiveTaxResultView } from "@/components/calc/results/ComprehensiveTaxResultView";
import { HousingPayableTaxCalcCard } from "@/components/calc/results/comprehensive-payable-calc";
import { eok, pct } from "@/components/calc/results/comprehensive-payable-calc/payable-calc-helpers";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import type { ComprehensiveTaxInput, LandParcelInput } from "@/lib/tax-engine/types/comprehensive.types";

afterEach(cleanup);

// 교재 사례3 — 공시 15억(직전 13억)·지분 70%
const case3 = () =>
  calculateComprehensiveTax({
    assessmentYear: 2022,
    isOneHouseOwner: false,
    properties: [{ propertyId: "p1", assessedValue: 1_500_000_000, exclusionType: "none", ownershipRatio: 0.7 }],
    previousYearAuto: { assessedValue: 1_300_000_000, isOneHouseOwner: false, ownershipRatio: 0.7 },
  } as ComprehensiveTaxInput);

// 교재 사례11 별도합산 필지(직전 공시 없이) + 직전연도 총세액 1.5억 직접 입력 → §15② 상한 적용
const SEP: LandParcelInput[] = [
  { parcelId: "pc1", jurisdiction: "강원 평창군", area: 100_000, shareRatio: 0.5, officialPricePerSqm: 180_000 },
  { parcelId: "y1", jurisdiction: "경기 용인시", name: "용인-1", area: 100_000, shareRatio: 1, officialPricePerSqm: 140_000 },
  { parcelId: "y2", jurisdiction: "경기 용인시", name: "용인-2", area: 200_000, shareRatio: 1, officialPricePerSqm: 140_000 },
];
const case11Capped = () =>
  calculateComprehensiveTax({
    assessmentYear: 2022,
    isOneHouseOwner: false,
    properties: [],
    landSeparateParcels: SEP,
    landSeparatePreviousYearTotalTax: 150_000_000,
  } as ComprehensiveTaxInput);

const cell = (c: HTMLElement, id: string) => c.querySelector(`[data-besshi-cell="${id}"]`)?.textContent ?? null;

describe("print-wiring-01 — 신고서 서식 4종은 각자 인쇄 선택 단위다", () => {
  it("서식마다 자기 id의 data-print-id 래퍼가 있다", () => {
    const r = case3();
    expect(r.taxCap).toBeDefined();
    expect(r.previousYearEquivalent).toBeDefined();
    const { container } = render(<ComprehensiveTaxResultView result={r} />);
    for (const id of ["filing-form-main", "filing-form-buppyo3", "filing-form-buppyo5", "filing-form-buppyo5sub"]) {
      expect(container.querySelector(`[data-print-id="${id}"]`), id).not.toBeNull();
    }
    // 부표3은 본표 래퍼 안에 있지 않다(본표만 골라도 부표3이 따라 인쇄되지 않게)
    const main = container.querySelector('[data-print-id="filing-form-main"]')!;
    expect(main.querySelector('[data-print-id="filing-form-buppyo3"]')).toBeNull();
    // 본표 「제출 서류」 1항에 「종합부동산세 과세표준 계산명세서 1부」가 원문으로 있으므로 글자가 아니라 부표 칸으로 본다 (RO2612 서식 대조)
    expect(main.querySelector('[data-besshi-cell^="comp-b3-"]')).toBeNull();
    expect(main.textContent).not.toContain("과세표준 계산명세서 (");
  });

  it("부표3만 선택 — 부표3 래퍼는 인쇄 대상, 본표 래퍼는 print:hidden, 서식 컨테이너는 숨기지 않는다", () => {
    const { container } = render(<ComprehensiveTaxResultView result={case3()} />);
    // 패널에서 부표3 하나만 체크
    fireEvent.click(screen.getByRole("checkbox", { name: /과세표준 계산명세서/ }));
    const b3 = container.querySelector('[data-print-id="filing-form-buppyo3"]')!;
    const main = container.querySelector('[data-print-id="filing-form-main"]')!;
    expect(b3.className).not.toContain("print:hidden");
    expect(main.className).toContain("print:hidden");
    let el: Element | null = b3.parentElement;
    while (el && el !== container) {
      expect(el.className ?? "").not.toContain("print:hidden");
      el = el.parentElement;
    }
  });

  it("서식을 하나도 안 고르면 서식 컨테이너 전체가 print:hidden", () => {
    const { container } = render(<ComprehensiveTaxResultView result={case3()} />);
    const b3 = container.querySelector('[data-print-id="filing-form-buppyo3"]')!;
    let hiddenAncestor = false;
    let el: Element | null = b3;
    while (el && el !== container) {
      if ((el.className ?? "").toString().includes("print:hidden")) hiddenAncestor = true;
      el = el.parentElement;
    }
    expect(hiddenAncestor).toBe(true);
  });
});

describe("print-wiring-08 — 다가구 구별 안분 명세는 접혀 있어도 인쇄된다", () => {
  it("펼치지 않은 상태에서 구별 안분 행이 DOM에 있고 hidden print:block · ▼ 펼치기 표시는 print:hidden", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: false,
      properties: [
        { propertyId: "p1", assessedValue: 2_000_000_000, exclusionType: "none", floorUnits: [{ label: "1층", area: 100 }, { label: "2층", area: 100 }] },
      ],
    } as ComprehensiveTaxInput);
    expect(r.properties[0].multiFamilyBreakdown?.length).toBe(2);
    const { container } = render(<HousingPayableTaxCalcCard result={r} />);
    const btn = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("다가구 구별 안분 명세"))!;
    // 펼치기 버튼은 인쇄하지 않고(RO2612 S4) 인쇄 전용 소제목 다음에 명세가 온다
    expect(btn.className).toContain("print:hidden");
    const detail = btn.nextElementSibling!.nextElementSibling!;
    expect(detail.className).toContain("hidden print:block");
    expect(detail.textContent).toContain("1층");
    expect(detail.textContent).toContain("안분 공시");
  });
});

describe("view-02 · view-03 — 별도합산 토지 세부담상한", () => {
  it("결과 섹션에 「세부담 상한 (150%)」 행 · 「세부담 상한 없음」 라벨 없음", () => {
    const r = case11Capped();
    expect(r.separateLandTax?.taxCap?.isApplied).toBe(true);
    const sec = render(<ComprehensiveTaxResultView result={r} />).container.querySelector('[data-print-id="separate-land"]')!;
    expect(sec.textContent).toContain("세부담 상한 (150%)");
    expect(sec.textContent).not.toContain("세부담 상한 없음");
  });

  it("신고서 본표 ⑨ 별도합산 칸 = 상한 전 세액 − 상한 적용 세액", () => {
    const r = case11Capped();
    const sep = r.separateLandTax!;
    const expected = (sep.taxBeforeCap ?? 0) - sep.taxCap!.cappedTax;
    expect(expected).toBeGreaterThan(0);
    const { container } = render(<ComprehensiveTaxResultView result={r} />);
    expect(cell(container, "comp-main-⑨-sep-land")).toBe(expected.toLocaleString("ko-KR"));
  });
});

describe("view-04 · view-05 — 지분 70%는 과세 공시가격(지분·감면 후)으로", () => {
  it("주택분 과세표준 섹션 — 과세 공시가격 1,050,000,000 · 공제 후 금액 450,000,000", () => {
    const r = case3();
    const sec = render(<ComprehensiveTaxResultView result={r} />).container.querySelector('[data-print-id="housing-tax-base"]')!;
    expect(sec.textContent).toContain("1,050,000,000");
    expect(sec.textContent).toContain("450,000,000");
    expect(sec.textContent).not.toContain("900,000,000");
  });

  it("별지5호 ① = 1,050,000,000 · 별지5호부표 ① = 직전 감면·지분 후 910,000,000", () => {
    const r = case3();
    const { container } = render(<ComprehensiveTaxResultView result={r} />);
    expect(cell(container, "comp-b5-①-housing")).toBe("1,050,000,000");
    expect(cell(container, "comp-b5sub-①-housing")).toBe("910,000,000");
  });
});

describe("view-15 — 억원·퍼센트 표기는 반올림하지 않는다", () => {
  it("eok · pct", () => {
    expect(eok(200_740_000)).toBe("2.0074억원");
    expect(eok(1_234_567_890)).toBe("12.3456789억원");
    expect(eok(240_000_000)).toBe("2.4억원");
    expect(pct(0.00123456)).toBe("0.123456%");
    expect(pct(0.006)).toBe("0.6%");
  });
});

describe("view-16 — 재산세 (참고)에 토지분 재산세도 넣는다 (사용자 결정 · X-comp-total)", () => {
  it("토지만(사례11 별도합산): 「재산세 (참고)」 140,400,000 · 「종합 납부 합계」 101,520,000 + 140,400,000", () => {
    const sec = render(<ComprehensiveTaxResultView result={case11Capped()} />).container.querySelector('[data-print-id="grand-total"]')!;
    const t = sec.textContent ?? "";
    expect(t).not.toContain("주택분 재산세 (참고)");
    expect(t).toContain("재산세 (참고)");
    expect(t).toContain("주택분·토지분");
    expect(t).toContain("140,400,000");
    expect(t).toContain((101_520_000 + 140_400_000).toLocaleString());
  });

  it("주택만: 비고는 「재산세 별도 고지」 — 토지분이 섞인 것처럼 「주택분·토지분」을 쓰지 않는다", () => {
    const sec = render(<ComprehensiveTaxResultView result={case3()} />).container.querySelector('[data-print-id="grand-total"]')!;
    const t = sec.textContent ?? "";
    expect(t).toContain("재산세 별도 고지");
    expect(t).not.toContain("주택분·토지분");
  });

  it("주택 + 종부세 비대상 종합합산 토지(재산세 입력): 토지 재산세가 합계에 들어가므로 「주택분·토지분 재산세 별도 고지」", () => {
    const r = calculateComprehensiveTax({
      assessmentYear: 2022,
      isOneHouseOwner: false,
      properties: [{ propertyId: "p1", assessedValue: 1_500_000_000, exclusionType: "none" }],
      landAggregate: { totalOfficialValue: 400_000_000, propertyTaxBase: 280_000_000, propertyTaxAmount: 1_000_000 },
    } as ComprehensiveTaxInput);
    expect(r.aggregateLandTax!.isSubjectToTax, "전제: 비대상").toBe(false);
    const t = render(<ComprehensiveTaxResultView result={r} />).container.querySelector('[data-print-id="grand-total"]')!.textContent ?? "";
    expect(t).toContain("주택분·토지분 재산세 별도 고지");
  });
});

describe("view-23 — 부표3 재산세 공제 소제목은 토지분 조문도 인용한다", () => {
  it("「시행령 §4의3·§5의3」", () => {
    const t = render(<ComprehensiveTaxResultView result={case3()} />).container.textContent ?? "";
    expect(t).toContain("재산세 비율 안분 공제 (시행령 §4의3·§5의3)");
  });
});
