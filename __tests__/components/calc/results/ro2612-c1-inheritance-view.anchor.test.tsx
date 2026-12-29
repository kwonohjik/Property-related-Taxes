/**
 * RO2612 C1 — 상속 결과 화면 표시 결함 anchor (계산 결과 화면·인쇄·PDF 출력 리뷰 2026-12-07).
 *
 * 항목마다 화면 컴포넌트를 정적 렌더해 «같은 화면의 다른 값(집계표·별지9호·엔진 echo)»과 대조한다.
 * 엔진 세액은 바꾸지 않는다 — 표시만.
 */

import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { renderHook } from "@testing-library/react";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  InheritanceTaxInput,
  Heir,
  EstateItem,
  ShareholderInfo,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { InheritanceTaxSummaryCard } from "@/components/calc/results/inheritance/InheritanceTaxSummaryCard";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { buildInheritanceSummaryRows } from "@/lib/pdf/inheritance-summary-rows";
import { AllocationBreakdownSection } from "@/components/calc/results/allocation-breakdown/AllocationBreakdownSection";
import { ComputedTaxDetailCard } from "@/components/calc/results/allocation-breakdown/ComputedTaxDetailCard";
import { CorporateGiftCreditDetailCard } from "@/components/calc/results/allocation-breakdown/CorporateGiftCreditDetailCard";
import { TaxBaseShareDetailCard } from "@/components/calc/results/allocation-breakdown/TaxBaseShareDetailCard";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { EstateAllocationTable } from "@/components/calc/results/source-summary/EstateAllocationTable";
import { PriorGiftSummaryTable } from "@/components/calc/results/source-summary/PriorGiftSummaryTable";
import { FinancialDeductionDetailCard } from "@/components/calc/results/deduction-breakdown/FinancialDeductionDetailCard";
import { FamilyBusinessDetailCard } from "@/components/calc/results/deduction-breakdown/FamilyBusinessDetailCard";
import { DeductionBreakdownSection } from "@/components/calc/results/deduction-breakdown/DeductionBreakdownSection";
import { CohabitDeductionDetailCard } from "@/components/calc/results/deduction-breakdown/CohabitDeductionDetailCard";
import { InheritanceFilingFormTable } from "@/components/calc/results/InheritanceFilingFormTable";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { useInheritanceResultDerived } from "@/components/calc/results/useInheritanceResultDerived";
import { familyBusinessCap } from "@/lib/tax-engine/deductions/family-business";

const txt = (h: string) =>
  h
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const show = (c: any, props: any) => renderToStaticMarkup(createElement(c, props));

const DEATH = "2026-06-01";
const GAP: Heir = { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01", isHeir: true } as Heir;

function base(
  estateItems: EstateItem[],
  heirs: Heir[],
  over: Partial<InheritanceTaxInput> = {},
): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, deathDate: DEATH },
    creditInput: { isFiledOnTime: true },
    ...over,
  } as InheritanceTaxInput;
}
function land(id: string, value: number, allocs: { heirId: string; amount: number }[]): EstateItem {
  return { id, category: "real_estate_land", name: `토지${id}`, marketValue: value, heirAllocations: allocs } as EstateItem;
}

// 교재 C-2 — 자녀 5억 + 영리법인 5억 유증
const SH: ShareholderInfo[] = [{ id: "gap", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.4 } as ShareholderInfo];
const CORP: Heir = { id: "daehan", relation: "corporate", name: "법인대한", isHeir: false, isForProfit: true, shareholders: SH } as Heir;
const c2Heirs = [GAP, CORP];
const c2 = calcInheritanceTax(
  base(
    [land("e1", 500_000_000, [{ heirId: "gap", amount: 500_000_000 }]), land("e2", 500_000_000, [{ heirId: "daehan", amount: 500_000_000 }])],
    c2Heirs,
    { deductionInput: { heirs: c2Heirs, deathDate: DEATH, legateeAmountNonHeir: 500_000_000 } } as Partial<InheritanceTaxInput>,
  ),
);
const c2Table = buildSummaryTable(c2, c2Heirs);
const rowTotal = (id: string) => c2Table.rows.find((r) => r.rowId === id)?.total ?? 0;

describe("view-inheritance-01 — 과세 요약 총 납부세액 = 별지9호 ㊶", () => {
  it("징수유예 + 과소신고가산세: 요약 카드 총 납부세액이 ㊶과 같다", () => {
    const heirs = [GAP];
    const items = [
      land("e1", 3_000_000_000, [{ heirId: "gap", amount: 3_000_000_000 }]),
      { id: "e2", category: "other", name: "국가지정문화유산", marketValue: 1_000_000_000, culturalHeritageType: "designated", heirAllocations: [{ heirId: "gap", amount: 1_000_000_000 }] },
    ] as EstateItem[];
    const r = calcInheritanceTax(
      base(items, heirs, { filingPenalty: { filingStatus: "on_time", isUnderReported: true, originalFiledTax: 0 } } as Partial<InheritanceTaxInput>),
    );
    expect(r.culturalHeritageDeferredTax ?? 0).toBeGreaterThan(0);
    expect(r.underreportPenalty ?? 0).toBeGreaterThan(0);
    const b41 = buildFilingForm9Data(r, heirs, DEATH).values?.["㊶"] as number;
    const s = txt(show(InheritanceTaxSummaryCard, { result: r }));
    const m = s.match(/총 납부세액 \([^)]*\) ([\d,]+)/);
    expect(m?.[1]).toBe(b41.toLocaleString());
    expect(s).toContain("징수유예");
    // PDF 과세 요약 마지막 행도 같은 값 (리뷰 지적: 화면만 고치면 PDF와 새로 어긋남)
    const rows = buildInheritanceSummaryRows(r);
    const total = rows.filter((x) => x.label.startsWith("총 납부세액")).at(-1);
    expect(total?.amount).toBe(b41);
    expect(total?.label).toContain("징수유예");
  });
});

describe("view-inheritance-04·05·06 — 영리법인 유증(교재 C-2)", () => {
  it("04: ⑩ 카드 ⓒ·머리 금액 = 집계표 ⑩c(유증 면제 제외), 낡은 「할증 포함」 안내 없음", () => {
    const s = txt(show(CorporateGiftCreditDetailCard, { result: c2, heirs: c2Heirs }));
    expect(rowTotal("row-10d-corpBequest")).toBeGreaterThan(0);
    expect(s).toContain(`ⓒ 공제할 증여세액 = ⓐ와 ⓑ 중 작은 금액 ${rowTotal("row-10c-corpCredit").toLocaleString()}`);
    expect(s).not.toContain(rowTotal("row-10d-corpBequest").toLocaleString() + " ▼");
    expect(s).not.toContain("할증 포함");
  });

  it("05: 배부대상 등식 성립 + 영리법인 ⑪ 행 표시 (Σ⑪ = 배부대상)", () => {
    const a = c2.heirAllocationResult!;
    const s = txt(show(ComputedTaxDetailCard, { result: c2, heirs: c2Heirs }));
    // 유증만 받은 영리법인 — 배부대상에서 빼는 것이 없어 0원 항을 적지 않는다
    expect(a.distributableTax).toBe(c2.computedTax);
    expect(s).toContain(`배부대상 산출세액 = ⑦ ${a.distributableTax.toLocaleString()}`);
    expect(s).not.toContain("영리법인 사전증여 증여세액공제");
    expect(s).toContain(`법인대한 ⑪ 산출세액 배부 (영리법인 유증분 — §3의2① 면제세액) ${a.perHeir.daehan.computedTaxShare.toLocaleString()}`);
  });

  it("06: *3 행이 집계표 *3과 같은 값", () => {
    const s = txt(show(TaxBaseShareDetailCard, { result: c2, heirs: c2Heirs }));
    const t3 = c2Table.rows.find((r) => r.rowId === "row-s3-afterCorpGifts")!.total!;
    expect(s).toContain(`*3 상속인등 과세표준상당액 (영리법인 제외) ${t3.toLocaleString()}`);
    // ⑪ 산식이 쓰는 분모는 따로 이름 붙여 남긴다
    expect(s).toContain(`⑪ 배부 분모 (영리법인 유증분 포함) ${c2.heirAllocationResult!.computedTaxShareDenominator.toLocaleString()}`);
  });
});

describe("view-inheritance-07 — 납세의무자 판정은 엔진 isTaxPayer", () => {
  it("(a) 비영리법인 수유자는 ⑪ 행에 나오고 ⑩ 카드에 나오지 않는다", () => {
    const C1: Heir = { id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true } as Heir;
    const NP: Heir = { id: "np1", relation: "corporate", name: "△△재단", isForProfit: false, isHeir: false } as Heir;
    const heirs = [C1, NP];
    const r = calcInheritanceTax(
      base(
        [land("A", 1_000_000_000, [{ heirId: "np1", amount: 1_000_000_000 }]), land("B", 1_000_000_000, [{ heirId: "c1", amount: 1_000_000_000 }])],
        heirs,
        { deductionInput: { heirs, deathDate: DEATH, legateeAmountNonHeir: 1_000_000_000 } } as Partial<InheritanceTaxInput>,
      ),
    );
    const np = r.heirAllocationResult!.perHeir.np1;
    expect(np.isTaxPayer).toBe(true);
    const s = txt(show(AllocationBreakdownSection, { result: r, heirs }));
    expect(s).toContain(`△△재단 ⑪ 산출세액 배부 ${np.computedTaxShare.toLocaleString()}`);
    expect(s).not.toContain("상속인·수유자 외 증여세액공제");
  });

  it("(b) 상속인 외 자연인(며느리)은 ⑩ 카드에 나오고 ⑪·⑫ 카드에 나오지 않는다", () => {
    const C1: Heir = { id: "c1", relation: "child", name: "아들", birthDate: "1970-01-01", isHeir: true } as Heir;
    const DIL: Heir = { id: "dil", relation: "other", name: "며느리", birthDate: "1972-01-01", isHeir: false } as Heir;
    const heirs = [C1, DIL];
    const gifts = [
      { giftDate: "2023-03-01", isHeir: false, giftAmount: 300_000_000, giftTaxPaid: 50_000_000, doneeId: "dil", beneficiaryType: "legatee", doneeRelation: "other_relative" },
    ] as unknown as PriorGift[];
    const r = calcInheritanceTax(
      base([land("B", 3_000_000_000, [{ heirId: "c1", amount: 3_000_000_000 }])], heirs, { preGiftsWithin10Years: gifts } as Partial<InheritanceTaxInput>),
    );
    const dil = r.heirAllocationResult!.perHeir.dil;
    expect(dil.isTaxPayer).toBe(false);
    expect(dil.nonHeirGiftCredit).toBe(50_000_000);
    const s = txt(show(AllocationBreakdownSection, { result: r, heirs }));
    expect(s).toContain("상속인·수유자 외 증여세액공제 (⑩) 50,000,000");
    expect(s).not.toContain("며느리 ⑪");
    expect(s).not.toContain("상속인·수유자 증여세액공제 (⑫)");
  });
});

describe("view-inheritance-08 — 협의분할 표 그룹 소계도 평가기준일로 평가", () => {
  it("2008 상속 임대토지: 부동산 소계 = 행 = 합계", () => {
    const items = [
      { id: "L1", category: "real_estate_land", name: "임대토지", standardPrice: 100_000_000, monthlyRent: 2_000_000, leaseDeposit: 0, heirAllocations: [{ heirId: "gap", amount: 1 }] },
    ] as unknown as EstateItem[];
    const s = txt(show(EstateAllocationTable, { estateItems: items, heirs: [GAP], deathDate: "2008-06-01" }));
    expect(s).toContain("133,333,333");
    expect(s).not.toContain("200,000,000");
  });
});

describe("view-inheritance-09 — 담보 금융저당은 차감 행", () => {
  it("(−) 표기·− 부호 + §22 대상 안내에 담보 금융저당 포함", () => {
    const items = [
      { id: "f1", category: "financial", name: "예금", marketValue: 500_000_000, heirAllocations: [{ heirId: "gap", amount: 500_000_000 }] },
      { id: "a1", category: "real_estate_apartment", name: "아파트", marketValue: 1_000_000_000, mortgageAmount: 200_000_000, deductSecuredClaimAsDebt: true, securedClaimIsFinancialDebt: true, heirAllocations: [{ heirId: "gap", amount: 1_000_000_000 }] },
    ] as unknown as EstateItem[];
    const r = calcInheritanceTax(base(items, [GAP]));
    const fdd = r.deductionDetail.financialDeductionDetail;
    const s = txt(
      show(FinancialDeductionDetailCard, { detail: fdd, triggerLabel: "금융재산 공제 (§22)", triggerValue: "x", estateItems: items, debtItems: [], deathDate: DEATH }),
    );
    expect(s).toContain("(−) 담보 금융저당 − 200,000,000");
    expect(s).toContain("채무 1건 (200,000,000)");
  });
});

describe("view-inheritance-10 — 사전증여 요약 산출세액 = 엔진 ⑫a(giftTaxPaid)", () => {
  it("상속세 모드(giftTaxPaid만) 행·소계가 40,000,000", () => {
    const gifts = [
      { giftDate: "2020-03-01", isHeir: true, giftAmount: 300_000_000, giftTaxPaid: 40_000_000, doneeId: "gap", beneficiaryType: "heir", doneeRelation: "lineal_descendant" },
    ] as unknown as PriorGift[];
    const r = calcInheritanceTax(base([land("e1", 3_000_000_000, [{ heirId: "gap", amount: 3_000_000_000 }])], [GAP], { preGiftsWithin10Years: gifts } as Partial<InheritanceTaxInput>));
    expect(r.heirAllocationResult!.perHeir.gap.priorGiftComputedTax).toBe(40_000_000);
    const s = txt(show(PriorGiftSummaryTable, { priorGifts: gifts }));
    expect(s.match(/40,000,000/g)?.length).toBe(2);
  });
});

describe("view-inheritance-11 — 가업 한도표는 상속개시일 시기별", () => {
  const detailOf = (cap: number) =>
    ({ eligible: true, operatingYears: 25, appliedCap: cap, finalValue: 50_000_000_000, deduction: cap, appliedRate: 1, usedDirectInput: false, breakdown: [] }) as never;
  it("2020 상속: 200/300/500억", () => {
    const cap = familyBusinessCap(25, "2020-06-01");
    const s = txt(show(FamilyBusinessDetailCard, { detail: detailOf(cap), triggerLabel: "가업", triggerValue: "x", deathDate: "2020-06-01" }));
    expect(s).toContain("20년 이상~30년 미만 300억");
    expect(s).not.toContain("400억");
  });
  it("2016 상속: 15·20년 경계", () => {
    const cap = familyBusinessCap(25, "2016-06-01");
    const s = txt(show(FamilyBusinessDetailCard, { detail: detailOf(cap), triggerLabel: "가업", triggerValue: "x", deathDate: "2016-06-01" }));
    expect(s).toContain("10년 이상~15년 미만 200억");
    expect(s).toContain("15년 이상~20년 미만 300억");
    expect(s).toContain("20년 이상 500억");
  });
});

describe("view-inheritance-12 — 집계표 ⑭ 라벨 율 = 엔진 연도율", () => {
  it("2018 상속은 5%", () => {
    const D = "2018-06-01";
    const r = calcInheritanceTax(
      base([land("e1", 3_000_000_000, [{ heirId: "gap", amount: 3_000_000_000 }])], [GAP], { deathDate: D, deductionInput: { heirs: [GAP], deathDate: D } } as Partial<InheritanceTaxInput>),
    );
    const row = buildSummaryTable(r, [GAP]).rows.find((x) => x.rowId === "row-14-filingCredit")!;
    expect(row.label).toBe("신고세액공제 (⑬ × 5%)");
  });
});

describe("view-inheritance-13 — 입력 없는 가업·영농·동거주택 공제 행 미표시", () => {
  const r = calcInheritanceTax(base([land("e1", 1_000_000_000, [{ heirId: "gap", amount: 1_000_000_000 }])], [GAP]));
  it("평범한 상속엔 세 카드가 없다", () => {
    const s = txt(show(DeductionBreakdownSection, { result: r, heirs: [GAP], deathDate: DEATH }));
    expect(s).not.toContain("가업상속 공제");
    expect(s).not.toContain("영농상속 공제");
    expect(s).not.toContain("동거주택 공제");
  });
  it("미적용 사유(isExcluded)가 있으면 동거주택 카드는 그대로 나온다 (IG-076)", () => {
    const rr = {
      ...r,
      deductionDetail: {
        ...r.deductionDetail,
        cohabitDeductionDetail: { housingValue: 0, securedDebt: 0, base: 0, rate: 0, rawDeduction: 0, cap: 0, cappedDeduction: 0, isExcluded: true, exclusionReason: "sale_right" },
      },
    };
    const s = txt(show(DeductionBreakdownSection, { result: rr, heirs: [GAP], deathDate: DEATH }));
    expect(s).toContain("동거주택 공제");
  });
  it("동거주택 카드 문구 — 소계는 공제 기준액, 10년 미충족은 동거기간 사유", () => {
    const ok = txt(
      show(CohabitDeductionDetailCard, {
        detail: { housingValue: 500_000_000, securedDebt: 0, base: 500_000_000, rate: 1, rawDeduction: 500_000_000, cap: 600_000_000, cappedDeduction: 500_000_000 },
        triggerLabel: "동거주택 공제 (§23의2)",
        triggerValue: "x",
      }),
    );
    expect(ok).toContain("(공제 기준액 × 100%)와 6억원 중 작은 금액");
    const ten = txt(
      show(CohabitDeductionDetailCard, {
        detail: { housingValue: 0, securedDebt: 0, base: 0, rate: 0, rawDeduction: 0, cap: 0, cappedDeduction: 0, isExcluded: true, exclusionReason: "under_ten_years" },
        triggerLabel: "동거주택 공제 (§23의2)",
        triggerValue: "x",
      }),
    );
    expect(ten).not.toContain("선택 자산 종류");
    expect(ten).toContain("동거기간");
  });
});

describe("view-inheritance-14 — 비거주자 인적공제 상세 미표시", () => {
  it("인적공제 0 아래 130,000,000 산식이 나오지 않는다", () => {
    const SP: Heir = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1955-01-01", isHeir: true } as Heir;
    const KID: Heir = { id: "gap", relation: "child", name: "갑", birthDate: "2015-01-01", isHeir: true } as Heir;
    const heirs = [SP, KID];
    const r = calcInheritanceTax(
      base([land("e1", 3_000_000_000, [{ heirId: "sp", amount: 1_500_000_000 }, { heirId: "gap", amount: 1_500_000_000 }])], heirs, {
        decedentType: "non_resident",
        deductionInput: { heirs, deathDate: DEATH, decedentType: "non_resident" },
      } as Partial<InheritanceTaxInput>),
    );
    expect(r.deductionDetail.personalDeductionTotal).toBe(0);
    const s = txt(show(DeductionBreakdownSection, { result: r, heirs, deathDate: DEATH }));
    expect(s).not.toContain("130,000,000");
    expect(s).toContain("비거주자");
  });
});

describe("pdf-besshi-inheritance-08 — 창업자금 배지 조문 = 조특법 §30의5⑨", () => {
  it("사전증여재산 명세 배지", () => {
    const gifts = [
      { giftDate: "2010-03-01", isHeir: true, giftAmount: 300_000_000, giftTaxPaid: 0, doneeId: "gap", beneficiaryType: "heir", doneeRelation: "lineal_descendant", specialTreatmentType: "startup" },
    ] as unknown as PriorGift[];
    const s = txt(show(InheritanceFilingFormTable, { priorGifts: gifts, heirs: [GAP], deathDate: DEATH, priorGiftAggregated: 300_000_000 }));
    expect(s).toContain("조특법 §30의5⑨ 기간무관 가산");
    expect(s).not.toContain("§30의5⑧");
  });
});

describe("print-wiring-06 — 세액공제 행 산출근거는 접혀도 DOM에 있다(인쇄 펼침)", () => {
  it("§69 산식 div가 hidden print:block으로 마운트", () => {
    const r = calcInheritanceTax(base([land("e1", 3_000_000_000, [{ heirId: "gap", amount: 3_000_000_000 }])], [GAP]));
    const html = show(TaxCreditBreakdownCard, { credit: r.creditDetail, taxBeforeCredit: r.computedTax });
    expect(html).toContain("▼ 산출근거");
    expect(html).toMatch(/hidden print:block/);
  });
});

describe("pdf-besshi-inheritance-11 — 부표2 선택 가능 술어 = 렌더 술어", () => {
  it("영리법인 유증만 있으면 부표2를 선택지에 두지 않는다", () => {
    const heirs = [CORP];
    const items = [land("e2", 500_000_000, [{ heirId: "daehan", amount: 500_000_000 }])];
    const r = calcInheritanceTax(base(items, heirs, { deductionInput: { heirs, deathDate: DEATH, legateeAmountNonHeir: 500_000_000 } } as Partial<InheritanceTaxInput>));
    expect(r.heirAllocationResult).toBeTruthy();
    const { result } = renderHook(() =>
      useInheritanceResultDerived({
        result: r,
        heirs,
        estateItems: items,
        priorGifts: [],
        deathDate: DEATH,
        installmentEnabled: false,
        paymentInKindEnabled: false,
        paymentInKindIneligibleAmount: "", paymentInKindLaterIneligibleAmount: "",
        paymentInKindRequestedAmount: "",
        paymentInKindApplicationDate: "",
        lateFilingDate: "", isUnfiled: false,
      }),
    );
    expect(result.current.availablePrintIds.has("besshi-buppyo-2")).toBe(false);
  });
});
