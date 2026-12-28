/**
 * N-34 — 2020.1.1. 전 기한후신고의 일괄공제 5억 고정(§21① 단서)을 화면·결과 카드가 엔진과 같은 술어로 안내한다.
 * N-45 — 주택부수토지 배율 미리보기가 상속개시일에 적용되는 값을 쓴다(수도권 주거 3배는 2022.1.1. 시행).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { Step4 } from "@/components/calc/inheritance/Step4Deductions";
import { CohabitDeductionFields } from "@/components/calc/inheritance/CohabitDeductionFields";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import type { Step4Autos } from "@/components/calc/inheritance/steps";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { DeductionBreakdownSection } from "@/components/calc/results/deduction-breakdown/DeductionBreakdownSection";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);

const SUGGEST = { value: 0, reason: "", breakdown: [], isApplicable: false };
const AUTOS: Step4Autos = {
  spouse: SUGGEST,
  netFin: SUGGEST,
  cohabit: { ...SUGGEST, securedDebt: 0 },
  farming: SUGGEST,
  legatee: SUGGEST,
};

describe("N-34 화면 — 기한후신고일에 따른 일괄공제 안내", () => {
  const show = (lateFilingDate: string, deathDate = "2018-06-01") => {
    const form: FormState = { ...INITIAL_FORM, deathDate, isFiledOnTime: false, isUnfiled: false, lateFilingDate };
    const { container } = render(<Step4 form={form} set={vi.fn()} autos={AUTOS} />);
    return {
      all: container.textContent ?? "",
      review: screen.getByTestId("inheritance-review-summary").textContent ?? "",
    };
  };

  it("2019-12-31(경계 전일) — 선택지 설명·검토 칩이 5억 고정", () => {
    const { all, review } = show("2019-12-31");
    expect(all).toContain("일괄공제 5억 고정 (§21① 단서)");
    expect(all).not.toContain("일괄공제 max 적용 (단서 미해당)");
    expect(review).toContain("일괄공제 5억(2020.1.1. 전 기한후신고 §21① 단서)");
  });

  it("2020-01-01(경계일) — 현행 문구", () => {
    const { all, review } = show("2020-01-01");
    expect(all).toContain("일괄공제 max 적용 (단서 미해당)");
    expect(review).toContain("일괄공제 / 기초+인적(큰 금액)");
  });

  it("신고일이 비고 2020년 전 상속 — 갈리는 기준일을 알린다 · 2020년 이후 상속은 현행 문구", () => {
    expect(show("").all).toContain("2019년까지 신고하면 일괄공제 5억 고정");
    cleanup();
    expect(show("", "2020-01-01").all).toContain("일괄공제 max 적용 (단서 미해당)");
  });
});

describe("N-34 결과 카드 — 5억 고정 사유", () => {
  const heirs: Heir[] = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
    id: `c${n}`,
    relation: "child",
    name: `자녀${n}`,
    birthDate: "1980-01-01",
  }));
  const run = (actualFilingDate: string) =>
    calcInheritanceTax({
      decedentType: "resident",
      deathDate: "2018-06-01",
      estateItems: [{ id: "cash", category: "cash", name: "현금", marketValue: 3_000_000_000 }],
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      preGiftsWithin10Years: [],
      heirs,
      deductionInput: { heirs, deathDate: "2018-06-01" },
      creditInput: { isFiledOnTime: false },
      filingPenalty: { filingStatus: "late", actualFilingDate, statutoryDeadline: "2018-12-31" },
    } satisfies InheritanceTaxInput);
  const card = (date: string) => {
    const { container } = render(<DeductionBreakdownSection result={run(date)} />);
    screen.getAllByRole("button").forEach((b) => fireEvent.click(b));
    return container.textContent ?? "";
  };

  it("2019-12-31 — 행과 일괄공제 카드 설명이 기한후신고 근거를 적는다", () => {
    const text = card("2019-12-31");
    expect(text).toContain("2020.1.1. 전 기한후신고 — 일괄공제 5억 고정 (§21① 단서)");
    expect(text).toContain("2020.1.1. 전 기한후신고로 일괄공제 5억원 고정");
    expect(text).not.toContain("무신고 — 일괄공제 5억 고정");
  });

  it("2020-01-01 — 고정 문구 없음", () => {
    expect(card("2020-01-01")).not.toContain("기한후신고 — 일괄공제 5억 고정");
  });
});

describe("N-45 화면 — 배율 미리보기", () => {
  const show = (deathDate: string) => {
    const form: FormState = {
      ...INITIAL_FORM,
      deathDate,
      ancillaryLandArea: "500",
      buildingFootprintArea: "100",
      ancillaryLandRegion: "metro_residential_commercial_industrial",
    };
    render(<CohabitDeductionFields form={form} set={vi.fn()} auto={AUTOS.cohabit} />);
    return screen.getByTestId("cohabit-ancillary-land-block").textContent ?? "";
  };

  it("2021-12-31(경계 전일) — 500㎡ 한도 × 5배, 초과 문구 없음, 당시 조문 표기", () => {
    const text = show("2021-12-31");
    expect(text).toContain("한도 면적: 500㎡");
    expect(text).toContain("× 5배)");
    expect(text).not.toContain("초과 200㎡");
    expect(text).toContain("건물 정착 면적 × 5배 (도시지역 §154⑦1호 — 2021.12.31. 이전 상속)");
    expect(text).not.toContain("§154⑦1호가");
  });

  it("2022-01-01(경계일) — 300㎡ 한도 × 3배, 초과 200㎡", () => {
    const text = show("2022-01-01");
    expect(text).toContain("한도 면적: 300㎡");
    expect(text).toContain("초과 200㎡");
    expect(text).toContain("건물 정착 면적 × 3배 (§154⑦1호가)");
  });
});
