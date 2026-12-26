/**
 * anchor: 당시 규정으로 계산한 상속·증여 신고불성실가산세의 근거·산식 표시와 입력 안내 (별지9호 리뷰 N-38)
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { FilingPenaltyDetailCard } from "@/components/calc/results/shared/FilingPenaltyDetailCard";
import { FilingPenaltyFraudFields } from "@/components/calc/shared/FilingPenaltyFraudFields";
import { UnderReportedFilingFields } from "@/components/calc/inheritance/UnderReportedFilingFields";
import { GiftUnderReportedFields } from "@/components/calc/gift/GiftUnderReportedFields";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { buildInheritanceSummaryRows } from "@/lib/pdf/inheritance-summary-rows";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import type { GiftTaxInput, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const CHILD = { id: "c1", relation: "child", name: "자녀", birthDate: "1960-01-01" } as const;

function inh(deathDate: string): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate,
    estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 2_000_000_000 }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    heirs: [CHILD],
    preGiftsWithin10Years: [],
    deductionInput: { heirs: [CHILD], preferredMethod: "lump_sum" },
    creditInput: { isFiledOnTime: false, priorGifts: [] },
    filingPenalty: { filingStatus: "none" },
  } as unknown as InheritanceTaxInput;
}

const FORMULA = "산출세액(할증 포함) 438,000,000";

describe("결과 카드·PDF·신고서 항목 주석", () => {
  it("2006년 개시 — 카드에 구 상증법 §78①과 산식", () => {
    const r = calcInheritanceTax(inh("2006-05-10"));
    render(<FilingPenaltyDetailCard detail={r.filingPenaltyDetail!} />);
    expect(screen.getByText("구 상증법 §78①")).toBeTruthy();
    expect(screen.getByTestId("filing-penalty-era-basis").textContent).toContain(FORMULA);
  });

  it("2015-07-01 개시 — 산식 줄이 없다", () => {
    const r = calcInheritanceTax(inh("2015-07-01"));
    render(<FilingPenaltyDetailCard detail={r.filingPenaltyDetail!} />);
    expect(screen.queryByTestId("filing-penalty-era-basis")).toBeNull();
  });

  it("PDF 계산 내역 — 라벨은 당시 조문, 산식 행이 있다", () => {
    const rows = buildInheritanceSummaryRows(calcInheritanceTax(inh("2006-05-10")));
    expect(rows.find((x) => x.label === "신고불성실가산세 (구 상증법 §78①)")).toBeTruthy();
    expect(rows.find((x) => x.label.includes(FORMULA))?.amount).toBe(438_000_000);
  });

  it("별지9호 ㊴ 주석에 산식과 조문", () => {
    const data = buildFilingForm9Data(calcInheritanceTax(inh("2006-05-10")), [CHILD] as never);
    const row = data.rightRows.find((x) => x.number === "㊴")!;
    expect(row.note).toContain(FORMULA);
    expect(row.note).toContain("구 상증법 §78①");
  });

  it("별지10호 ㊼ 주석에 산식과 조문", () => {
    const r = calcGiftTax({
      giftDate: "2014-05-10",
      donorRelation: "lineal_descendant",
      donor: "mother",
      giftItems: [{ id: "g1", category: "cash", name: "현금", marketValue: 1_000_000_000 }],
      priorGiftsWithin10Years: [],
      isGenerationSkip: false,
      isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_descendant" },
      creditInput: { isFiledOnTime: false },
      filingPenalty: { filingStatus: "none" },
    } as unknown as GiftTaxInput);
    const row = r.besshi10Rows.find((x) => x.number === "㊼")!;
    expect(row.note).toContain("산출세액(할증 포함)");
    expect(row.note).toContain("구 국세기본법 §47의2");
  });
});

describe("입력 화면 안내", () => {
  it("역외거래 60%는 2015.7.1. 이후 상속·증여분", () => {
    render(
      <FilingPenaltyFraudFields
        filingStatus="none"
        penaltyReason="normal"
        fraudulentPortion=""
        underReportExclusion=""
        corporateAdjustmentByFraud={false}
        onChange={() => {}}
      />,
    );
    expect(screen.getByText(/역외거래 부정행위.*2015\.7\.1\. 이후 상속·증여분/)).toBeTruthy();
  });

  const form = {
    isUnderReported: true,
    reportedTaxBase: "",
    originalFiledTax: "",
    underReportExclusion: "",
    priorGifts: [],
    heirs: [],
    giftItems: [],
    stockItems: [],
    specialTreatment: "",
    donor: "mother",
  };
  const OLD = /과소신고 과세표준의 비율/;

  it.each([
    ["2015-06-30", true],
    ["2015-07-01", false],
  ])("상속 당초 신고세액 안내 — %s 개시", (deathDate, old) => {
    render(<UnderReportedFilingFields form={{ ...form, deathDate } as never} set={() => {}} />);
    expect(screen.queryByText(OLD) !== null).toBe(old);
    expect(screen.queryByText(/징수유예세액\(상증법 §70①1호\)을 빼고/) !== null).toBe(!old);
  });

  it.each([
    ["2015-06-30", true],
    ["2015-07-01", false],
  ])("증여 당초 신고세액 안내 — %s 증여", (giftDate, old) => {
    render(<GiftUnderReportedFields form={{ ...form, giftDate } as never} set={() => {}} />);
    expect(screen.queryByText(OLD) !== null).toBe(old);
    expect(screen.queryByText(/결정세액에서 이 금액을 뺀 값/) !== null).toBe(!old);
  });
});

describe("수정신고일 안내 — 수정신고일 시기별 감면표", () => {
  it("2019.12.31. 이전 수정신고의 50·20·10%를 함께 적는다 (국세기본법 §48②1호 2016 시행본)", () => {
    const form = {
      isUnderReported: true,
      deathDate: "2016-01-15",
      reportedTaxBase: "",
      originalFiledTax: "",
      underReportExclusion: "",
      amendedFilingDate: "",
      priorGifts: [],
      heirs: [],
    };
    render(<UnderReportedFilingFields form={form as never} set={() => {}} />);
    expect(screen.getByText(/90~10%.*2019\.12\.31\. 이전 수정신고는 50·20·10%/)).toBeTruthy();
  });
});
