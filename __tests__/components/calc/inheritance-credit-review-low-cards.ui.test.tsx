/**
 * 상속세 세액공제 리뷰 low — 결과 카드·입력 화면 문구 (docs/review/inheritance-tax-credit-2026-12/report.md)
 *
 *   N-57  외국납부세액공제가 줄어든 사유를 사실대로 (증여세액공제가 없는데 「§28 차감 후」라고 적었다)
 *   N-58  외국세액 칸 — 환산 기준일 · 가산세 제외와 그 근거
 *   N-59  같은 날 재상속 = 「1년 이내」
 *   N-60  신고세액공제율은 상속개시일별 (2016년까지 10% · 2017년 7% · 2018년 5% · 2019년부터 3%)
 *   N-62  기한 후 신고이고 공제 합계가 0원이면 신고세액공제 0원 사유가 화면·집계표에 있다
 *   N-65  2003~2019년 개시분 단기재상속 표 문구
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { ForeignTaxCreditSection } from "@/components/calc/inheritance/ForeignTaxCreditSection";
import { ShortTermReinheritSection } from "@/components/calc/inheritance/ShortTermReinheritSection";
import { InheritanceReviewSummary } from "@/components/calc/inheritance/InheritanceReviewSummary";
import { Step4 } from "@/components/calc/inheritance/Step4Deductions";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import type { Step4Autos } from "@/components/calc/inheritance/steps";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { InheritanceHeirAllocationSection } from "@/lib/pdf/sections/inheritance-heir-allocation-section";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem, GiftTaxInput, Heir, InheritanceTaxInput, InheritanceTaxResult, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" } as Heir;
const GC: Heir = {
  id: "gc", relation: "legatee", name: "손자", isHeir: false, isGenerationSkipBeneficiary: true, birthDate: "2000-01-01",
} as Heir;
const cash = (heirId: string, v: number): EstateItem =>
  ({ id: `c-${heirId}`, category: "cash", name: "현금", marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;
const gift = (over: Partial<PriorGift> = {}): PriorGift =>
  ({
    giftDate: "2022-01-01", isHeir: true, doneeId: "ch", giftAmount: 300_000_000, giftTaxBase: 250_000_000,
    priorGiftTaxBaseInputMode: "manual", giftTaxPaid: 40_000_000, ...over,
  }) as PriorGift;

function run(
  o: { items?: EstateItem[]; heirs?: Heir[]; gifts?: PriorGift[]; deathDate?: string; credit?: Record<string, unknown> } = {},
) {
  const heirs = o.heirs ?? [CH];
  const gifts = o.gifts ?? [];
  return calcInheritanceTax({
    decedentType: "resident", deathDate: o.deathDate ?? "2026-05-01", estateItems: o.items ?? [cash("ch", 2_500_000_000)],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: gifts, heirs, deductionInput: { heirs },
    creditInput: { priorGifts: gifts, isFiledOnTime: true, ...o.credit },
  } as InheritanceTaxInput);
}
const card = (r: InheritanceTaxResult) =>
  render(
    <TaxCreditBreakdownCard
      credit={r.creditDetail}
      taxBeforeCredit={r.creditDetail.totalComputedTaxWithSurcharge ?? r.computedTax}
      computedTax={r.computedTax}
      isInheritance
    />,
  );
const text = () => document.body.textContent!.replace(/\s+/g, " ");

describe("N-57 외국납부세액공제가 줄어든 사유", () => {
  const FOREIGN = { foreignTaxPaid: 900_000_000, foreignInheritanceTaxBase: 3_000_000_000 };
  const reason = () => screen.getByTestId("foreign-credit-clamp-reason").textContent;

  it("증여세액공제가 없으면 산출세액까지만 공제했다고 적는다 · 「작은 금액」은 줄이기 전 금액", () => {
    card(run({ credit: FOREIGN }));
    expect(reason()).toBe("※ 산출세액까지만 공제 → 638,000,000");
    expect(text()).toContain("중 작은 금액 = 900,000,000");
    expect(text()).not.toContain("선행 공제(증여세액공제");
  });

  it("세대생략 할증이 있으면 「할증 제외」 638,000,000 · 옛 이력(상한 echo 없음)은 「할증 포함」", () => {
    const r = run({ items: [cash("ch", 1_500_000_000), cash("gc", 1_000_000_000)], heirs: [CH, GC], credit: FOREIGN });
    card(r);
    expect(reason()).toBe("※ 산출세액(세대생략 할증 제외)까지만 공제 → 638,000,000");
    cleanup();
    const old = structuredClone(r);
    delete old.creditDetail.taxCreditCap;
    old.creditDetail.foreignTaxCredit = old.creditDetail.foreignCreditDetail!.creditAmount = 714_713_426;
    card(old);
    expect(reason()).toBe("※ 산출세액(세대생략 할증 포함)까지만 공제 → 714,713,426");
  });

  it("영리법인 사전증여의 증여세액공제 때문에 줄면 그 이름을 적는다", () => {
    const co = { id: "co", relation: "corporate", name: "법인", isHeir: false, isForProfit: true } as unknown as Heir;
    const g = gift({ isHeir: false, doneeId: "co", beneficiaryType: "corporate", giftTaxPaid: 0, corporateGiftComputedTax: 40_000_000 } as Partial<PriorGift>);
    card(run({ heirs: [CH, co], gifts: [g], credit: { foreignTaxPaid: 3_000_000_000, foreignInheritanceTaxBase: 9_000_000_000 } }));
    expect(reason()).toContain("※ 영리법인 사전증여의 증여세액공제 뒤 남은 산출세액까지만 공제");
  });

  it("증여세액공제·조특법 특례 증여세가 있으면 그 이름만 적는다", () => {
    const credit = { foreignTaxPaid: 3_000_000_000, foreignInheritanceTaxBase: 9_000_000_000 };
    card(run({ gifts: [gift()], credit }));
    expect(reason()).toContain("※ 증여세액공제 뒤 남은 산출세액까지만 공제");
    cleanup();
    card(run({ gifts: [gift({ specialTreatmentType: "startup" })], credit }));
    expect(reason()).toContain("※ 조특법 특례 증여세 공제 뒤 남은 산출세액까지만 공제");
  });
});

describe("공제가 0원이 된 사유", () => {
  it("영리법인 사전증여 공제가 산출세액을 다 써 공제 합계가 0원이어도 외국납부세액공제 사유를 보인다", () => {
    const co = { id: "co", relation: "corporate", name: "법인", isHeir: false, isForProfit: true } as unknown as Heir;
    const g = gift({
      isHeir: false, doneeId: "co", beneficiaryType: "corporate", giftAmount: 705_000_000, giftTaxBase: 705_000_000, giftTaxPaid: 0,
      corporateGiftComputedTax: 400_000_000,
    } as Partial<PriorGift>);
    const r = run({ items: [cash("ch", 292_501_041)], heirs: [CH, co], gifts: [g], credit: { foreignTaxPaid: 877_000_000, foreignInheritanceTaxBase: 9_000_000_000 } });
    if (r.creditDetail.taxCreditCap !== 0) throw new Error(`시료가 상한 0원이 아니다: ${r.creditDetail.taxCreditCap}`);
    expect(r.totalTaxCredit).toBe(0);
    card(r);
    expect(screen.getByTestId("foreign-credit-clamp-reason").textContent).toBe(
      "※ 영리법인 사전증여의 증여세액공제 뒤 남은 산출세액까지만 공제 → 0",
    );
  });
});

describe("증여세 — 외국납부세액공제가 줄어든 사유", () => {
  it("세대생략 증여 — 할증을 뺀 산출세액까지만 공제했다고 적는다", () => {
    const r = calcGiftTax({
      giftDate: "2025-03-10", donorRelation: "lineal_ascendant_adult", donor: "grandparent", priorGiftsWithin10Years: [],
      giftItems: [{ id: "a", category: "cash", name: "현금", marketValue: 500_000_000 }], isGenerationSkip: true, isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_ascendant_adult" },
      creditInput: { isFiledOnTime: true, foreignTaxPaid: 500_000_000, foreignGiftTaxBase: 900_000_000 },
    } as unknown as GiftTaxInput);
    expect(r.creditDetail.foreignTaxCredit).toBe(80_000_000);
    render(<TaxCreditBreakdownCard credit={r.creditDetail} taxBeforeCredit={104_000_000} computedTax={r.computedTax} />);
    expect(screen.getByTestId("foreign-credit-clamp-reason").textContent).toBe(
      "※ 산출세액(세대생략 할증 제외)까지만 공제 → 80,000,000 (한도 계산액 160,000,000, 남은 산출세액 80,000,000)",
    );
  });
});

describe("N-58 외국세액 칸 안내", () => {
  it("환산 기준일·가산세 제외, 가산세 근거는 증여세 회신임을 밝힌다", () => {
    render(<ForeignTaxCreditSection form={{ ...INITIAL_FORM, deathDate: "2026-05-01" }} set={() => {}} />);
    expect(text()).toContain("세금을 납부한 날의 기준환율 또는 재정환율로 환산한 원화 금액이고, 가산세는 뺍니다");
    const note = screen.getByTestId("foreign-credit-fx-penalty-note").textContent!.replace(/\s+/g, " ");
    expect(note).toContain("별지 제7호서식");
    expect(note).toContain("증여세 회신(재산세과-517");
    expect(note).toContain("상속세를 직접 다룬 회신은 확인하지 못했습니다(확인 필요)");
  });
});

const REINHERIT = {
  shortTermReinheritTaxPaid: 500_000_000,
  shortTermReinheritPriorEstateValue: 4_000_000_000,
  shortTermReinheritAssets: [
    { name: "토지", priorValue: 1_000_000_000 },
    { name: "주식", priorValue: 500_000_000 },
  ],
};

describe("N-59 같은 날 재상속의 경과 구간", () => {
  it("입력 화면·결과 카드 모두 「1년 이내」", () => {
    render(
      <ShortTermReinheritSection
        form={{ ...INITIAL_FORM, deathDate: "2026-05-01", shortTermReinheritPriorDeathDate: "2026-05-01" }}
        set={() => {}}
      />,
    );
    expect(text()).toContain("경과 구간 1년 이내 → 공제율 100%");
    cleanup();
    card(run({ items: [cash("ch", 5_000_000_000)], credit: { ...REINHERIT, shortTermReinheritPriorDeathDate: "2026-05-01" } }));
    expect(text()).toContain("경과 구간 1년 이내 → 공제율 100%");
    expect(text()).not.toContain("0년 이내");
  });
});

describe("N-65 단기재상속 표 — 2003~2019년 개시분", () => {
  it("합계에서 한 번 빼는 구간은 재산별 구분·1차가 문구를 쓰지 않는다 · 공제액 140,000,000 그대로", () => {
    const r = run({
      items: [cash("ch", 5_000_000_000)],
      deathDate: "2015-06-01",
      credit: { ...REINHERIT, shortTermReinheritPriorDeathDate: "2013-03-01", shortTermReinheritPriorTaxEquivalent: 100_000_000 },
    });
    expect(r.creditDetail.shortTermReinheritCredit).toBe(140_000_000);
    card(r);
    expect(text()).not.toContain("재산별 구분 계산");
    expect(text()).not.toContain("재상속분(1차가)");
    expect(text()).toContain("상당액을 뺀 재상속분");
    expect(text()).toContain("구 상증법 §30③ — 재상속분 재산 합계에서 전의 상속세 상당액을 한 번 빼고 한 줄로 계산");
  });
  it("2020년 이후 개시분은 종전 문구", () => {
    card(run({ items: [cash("ch", 5_000_000_000)], credit: { ...REINHERIT, shortTermReinheritPriorDeathDate: "2024-01-01" } }));
    expect(text()).toContain("재상속분(1차가)");
    expect(text()).toContain("상증법 §30②1호·집행 30-22-1② — 재산별 구분 계산");
  });
});

describe("N-60 상속개시일별 신고세액공제율", () => {
  const S = { value: 0, reason: "", breakdown: [], isApplicable: false };
  const AUTOS: Step4Autos = { spouse: S, netFin: S, cohabit: { ...S, securedDebt: 0 }, farming: S, legatee: S };
  const at = (deathDate: string): FormState => ({ ...INITIAL_FORM, deathDate, isFiledOnTime: true, isUnfiled: false });

  it.each([
    ["2016-12-31", "신고세액공제 10%"],
    ["2017-06-01", "신고세액공제 7%"],
    ["2018-06-01", "신고세액공제 5%"],
    ["2026-05-01", "신고세액공제 3%"],
    ["", "신고세액공제"],
  ])("상속개시일 「%s」 → 「%s」", (deathDate, label) => {
    render(<InheritanceReviewSummary form={at(deathDate)} autos={AUTOS} />);
    expect(screen.getByText(label)).toBeTruthy();
    cleanup();
    render(<Step4 form={at(deathDate)} set={vi.fn()} autos={AUTOS} />);
    expect(text()).toContain(`— ${label} 적용 · 일괄공제는`);
  });
});

describe("N-28 외국납부세액공제 요약 — 국외 과세표준을 비우면 그렇게 적는다", () => {
  const S = { value: 0, reason: "", breakdown: [], isApplicable: false };
  const AUTOS: Step4Autos = { spouse: S, netFin: S, cohabit: { ...S, securedDebt: 0 }, farming: S, legatee: S };
  it.each([
    ["150,000,000", "", "외국납부세액공제(국외 과세표준 미입력)"],
    ["150,000,000", "600,000,000", "외국납부세액공제"],
    ["0", "", null],
  ])("외국세액 「%s」 · 국외 과세표준 「%s」 → %s", (foreignTaxPaid, foreignInheritanceTaxBase, label) => {
    const form: FormState = { ...INITIAL_FORM, deathDate: "2025-07-01", foreignTaxPaid, foreignInheritanceTaxBase };
    render(<InheritanceReviewSummary form={form} autos={AUTOS} />);
    if (label) expect(screen.getByText(label)).toBeTruthy();
    else expect(screen.queryByText(/외국납부세액공제/)).toBeNull();
  });

  it("비거주자는 값이 남아 있어도 적지 않는다", () => {
    const form: FormState = { ...INITIAL_FORM, deathDate: "2025-07-01", decedentType: "non_resident", foreignTaxPaid: "150,000,000" };
    render(<InheritanceReviewSummary form={form} autos={AUTOS} />);
    expect(screen.queryByText(/외국납부세액공제/)).toBeNull();
  });
});

describe("N-62 기한 후 신고 — 신고세액공제 0원 사유", () => {
  const REASON = "신고세액공제 = 0 (상증법 §69 — 법정신고기한 내에 신고하지 않음)";
  const ROW14 = "신고세액공제 (법정신고기한 내 신고가 아니라 공제 없음)";
  const view = (r: InheritanceTaxResult, heirs = [CH]) =>
    render(
      <InheritanceTaxResultView
        result={r} heirs={heirs} estateItems={[cash("ch", 2_500_000_000)]} priorGifts={[]} deathDate="2026-05-01"
        onReset={() => {}} onBack={() => {}}
      />,
    );
  const row14 = (r: InheritanceTaxResult) => buildSummaryTable(r, [CH]).rows.find((x) => x.rowId === "row-14-filingCredit")!;

  it("공제 합계 0원 — 과세 요약에 사유, ⑭ 라벨은 산식 대신 사유", () => {
    const r = run({ credit: { isFiledOnTime: false } });
    expect(r.totalTaxCredit).toBe(0);
    expect(r.finalTax).toBe(638_000_000);
    expect([row14(r).label, row14(r).total]).toEqual([ROW14, null]);
    view(r);
    expect(screen.getByTestId("filing-credit-zero-note").textContent).toBe(REASON);
    expect(text()).toContain(ROW14);
    expect(text()).not.toContain("⑬ × 3%");
  });

  it("신고 여부·할증 포함 세액 echo가 없는 옛 이력도 사유와 ⑭ 라벨이 함께 나온다", () => {
    const r = run({ credit: { isFiledOnTime: false } });
    const creditDetail = { ...r.creditDetail! } as Record<string, unknown>;
    delete creditDetail.isFiledOnTime;
    delete creditDetail.totalComputedTaxWithSurcharge;
    const old = { ...r, creditDetail } as unknown as InheritanceTaxResult;
    expect(row14(old).label).toBe(ROW14);
    view(old);
    expect(screen.getByTestId("filing-credit-zero-note").textContent).toBe(REASON);
  });

  it("PDF 집계표도 같은 라벨", () => {
    const r = run({ credit: { isFiledOnTime: false } });
    const tree = JSON.stringify(InheritanceHeirAllocationSection({ result: r, heirs: [CH] }));
    expect(tree).toContain(ROW14);
    expect(tree).not.toContain("⑬ × 3%");
  });

  it("기한 내 신고는 종전 그대로 · 세액이 0원이면 사유를 적지 않는다", () => {
    const onTime = run();
    expect(row14(onTime).label).toBe("신고세액공제 (⑬ × 3%)");
    view(onTime);
    expect(screen.queryByTestId("filing-credit-zero-note")).toBeNull();
    cleanup();
    view(run({ items: [cash("ch", 300_000_000)], credit: { isFiledOnTime: false } }));
    expect(screen.queryByTestId("filing-credit-zero-note")).toBeNull();
  });
});
