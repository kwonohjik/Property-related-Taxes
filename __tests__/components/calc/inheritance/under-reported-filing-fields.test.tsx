/**
 * 상속세 5단계 「과소신고」 — 신고한 과세표준·빠뜨린 사전증여 입력과 ④ 변환 (세액공제 리뷰 N-02)
 */
import { useEffect } from "react";
import { useState } from "react";
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Step4 } from "@/components/calc/inheritance/Step4Deductions";
import { FilingCreditReportedFormula } from "@/components/calc/FilingCreditReportedFormula";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { priorGiftsForFiling } from "@/lib/calc/inheritance-reported-filing";
import { reportedTaxBaseInput } from "@/lib/calc/inheritance-reported-filing";
import type { FormState } from "@/components/calc/inheritance/shared";
import type { Step4Autos } from "@/components/calc/inheritance/steps";
import type { InheritanceTaxInput, PriorGift, TaxCreditResult } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const SUGGEST = { value: 0, reason: "", breakdown: [], isApplicable: false };
const AUTOS: Step4Autos = { spouse: SUGGEST, netFin: SUGGEST, cohabit: { ...SUGGEST, securedDebt: 0 }, farming: SUGGEST, legatee: SUGGEST };
const HEIRS = [{ id: "c1", relation: "child", name: "갑" }] as FormState["heirs"];
const gift = (over: Partial<PriorGift>): PriorGift =>
  ({ giftDate: "2020-05-01", isHeir: true, doneeId: "c1", giftAmount: 500_000_000, giftTaxPaid: 80_000_000, ...over }) as PriorGift;

const latest = { form: INITIAL_FORM };
function Harness({ initial }: { initial: Partial<FormState> }) {
  const [form, setForm] = useState<FormState>({ ...INITIAL_FORM, deathDate: "2024-03-15", heirs: HEIRS, isFiledOnTime: true, isUnfiled: false, ...initial });
  useEffect(() => {
    latest.form = form;
  }, [form]);
  return <Step4 form={form} set={(d) => setForm((p) => ({ ...p, ...d }))} autos={AUTOS} />;
}

describe("과소신고 입력", () => {
  it("UF-1 꺼져 있으면 칸이 없고, 켜면 「신고한 과세표준」이 「당초 신고세액」보다 먼저 나온다", () => {
    render(<Harness initial={{}} />);
    expect(screen.queryByTestId("reported-tax-base")).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: /과소신고/ }));
    const base = screen.getByTestId("reported-tax-base");
    const filed = screen.getByRole("textbox", { name: "당초 신고세액" });
    expect(base.compareDocumentPosition(filed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.change(base, { target: { value: "1495000000" } });
    expect(latest.form.reportedTaxBase.replace(/,/g, "")).toBe("1495000000");
  });

  it("UF-2 가산하는 증여만 묻는다 — 켜면 0(전부 빠뜨림), 일부 신고 금액을 넣을 수 있고 끄면 지운다", () => {
    render(<Harness initial={{ isUnderReported: true, priorGifts: [gift({ giftDate: "2010-01-01" }), gift({})] }} />);
    expect(screen.queryByTestId("unfiled-gift-0")).toBeNull(); // 상속개시 10년 전보다 앞선 증여
    const row = screen.getByTestId("unfiled-gift-1");
    expect(row.textContent).toContain("(갑) · 2020-05-01 · 500,000,000원");
    fireEvent.click(within(row).getByRole("switch"));
    expect(latest.form.priorGifts[1].filedGiftTaxBase).toBe(0);
    fireEvent.change(within(row).getByRole("textbox"), { target: { value: "225000000" } });
    expect(latest.form.priorGifts[1].filedGiftTaxBase).toBe(225_000_000);
    fireEvent.click(within(row).getByRole("switch"));
    expect(latest.form.priorGifts[1].filedGiftTaxBase).toBeUndefined();
  });

  it("UF-3 과소신고를 끄거나 신고 상태를 바꾸면 신고한 과세표준을 비운다", () => {
    render(<Harness initial={{ isUnderReported: true, reportedTaxBase: "100" }} />);
    fireEvent.click(screen.getByRole("switch", { name: /과소신고/ }));
    expect(latest.form.reportedTaxBase).toBe("");
    cleanup();
    render(<Harness initial={{ isUnderReported: true, reportedTaxBase: "100" }} />);
    fireEvent.click(screen.getByText("무신고"));
    expect(latest.form.reportedTaxBase).toBe("");
    expect(latest.form.isUnderReported).toBe(false);
  });
});

describe("④ 변환", () => {
  it("UF-4 정기신고 + 과소신고일 때만 보낸다 — 빈칸은 보내지 않고 0원은 보낸다", () => {
    expect(reportedTaxBaseInput("on_time", { isUnderReported: true, reportedTaxBase: "1,495,000,000" })).toEqual({ reportedTaxBase: 1_495_000_000 });
    expect(reportedTaxBaseInput("on_time", { isUnderReported: true, reportedTaxBase: "0" })).toEqual({ reportedTaxBase: 0 });
    expect(reportedTaxBaseInput("on_time", { isUnderReported: true, reportedTaxBase: "" })).toEqual({});
    expect(reportedTaxBaseInput("on_time", { isUnderReported: false, reportedTaxBase: "5" })).toEqual({});
    expect(reportedTaxBaseInput("late", { isUnderReported: true, reportedTaxBase: "5" })).toEqual({});
  });

  it("UF-5 과소신고가 아니면 빠뜨린 증여 표시를 뗀다", () => {
    const gifts = [gift({ filedGiftTaxBase: 0 }), gift({})];
    expect(priorGiftsForFiling("on_time", true, gifts)).toBe(gifts);
    expect(priorGiftsForFiling("on_time", false, gifts).map((g) => g.filedGiftTaxBase)).toEqual([undefined, undefined]);
    expect(priorGiftsForFiling("none", true, gifts)[0].filedGiftTaxBase).toBeUndefined();
  });
});

describe("상속인별 배부표 ⑭", () => {
  it("UF-8 라벨에 신고분 비율을 넣고, 고지에 비율의 두 금액을 적는다", () => {
    const heirs = [{ id: "c1", relation: "child", name: "갑", birthDate: "1980-01-01" }] as FormState["heirs"];
    const at = (reported?: number) => {
      const r = calcInheritanceTax({
        decedentType: "resident", deathDate: "2024-03-15", estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 3_000_000_000 }],
        funeralExpense: 0, funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: [], heirs, deductionInput: { heirs },
        creditInput: { isFiledOnTime: true, reportedTaxBase: reported },
        ...(reported ? { filingPenalty: { filingStatus: "on_time", isUnderReported: true, originalFiledTax: 0 } } : {}),
      } as unknown as InheritanceTaxInput);
      return buildSummaryTable(r, heirs);
    };
    const under = at(1_495_000_000);
    expect(JSON.stringify(under.rows.map((r) => r.label))).toContain("⑬ × 신고분 비율 × 3%");
    const note = buildAllocationNotices(under, 0).find((n) => n.key === "filing-credit-reported-note")!.text;
    expect(note).toContain("502,128,256원 ÷ 결정된 세액 전체의 신고세액공제 기준 838,000,000원");
    // 정확히 신고 · 세액만 적게 신고(신고한 과세표준 = 결정 과세표준 — 비율 1)는 적지 않는다
    for (const same of [at(), at(2_495_000_000)]) {
      expect(JSON.stringify(same.rows.map((r) => r.label))).not.toContain("신고분 비율");
      expect(buildAllocationNotices(same, 0).some((n) => n.key === "filing-credit-reported-note")).toBe(false);
    }
  });
});

describe("결과 산식", () => {
  const credit = (over: Partial<TaxCreditResult>) =>
    ({ giftTaxCredit: 0, specialTreatmentCredit: 0, foreignTaxCredit: 0, shortTermReinheritCredit: 0, filingCredit: 0, filingCreditRate: 0.03, totalComputedTaxWithSurcharge: 638_000_000, ...over }) as TaxCreditResult;
  const detail = { reportedTaxBase: 1_495_000_000, taxBase: 1_995_000_000, reportedComputedTax: 478_100_250, giftTaxCredit: 0, specialTreatmentCredit: 0, corporateExemption: 0, base: 478_100_250 };
  const text = () => screen.getByTestId("filing-credit-reported-formula").textContent!;

  it("UF-6 빠뜨린 증여 — 비율·금액·빼지 않는다는 안내", () => {
    render(<FilingCreditReportedFormula credit={credit({ giftTaxCredit: 80_000_000, filingCredit: 14_343_008 })} detail={detail} />);
    for (const t of ["1,495,000,000", "1,995,000,000", "638,000,000", "478,100,250", "14,343,008", "신고 때 빠뜨린 사전증여의 증여세액공제는 여기서 빼지 않습니다"]) expect(text()).toContain(t);
  });

  it("UF-7 전부 신고한 증여는 빼고, 뺄 금액이 더 크면 0원으로 본다고 적는다", () => {
    render(<FilingCreditReportedFormula credit={credit({ giftTaxCredit: 80_000_000 })} detail={{ ...detail, reportedComputedTax: 50_000_000, giftTaxCredit: 80_000_000, base: 0 }} />);
    expect(text()).toContain("− 신고한 증여의 증여세액공제 80,000,000");
    expect(text()).toContain("뺄 금액이 더 커서 0원으로 봅니다");
    expect(text()).not.toContain("여기서 빼지 않습니다");
  });
});
