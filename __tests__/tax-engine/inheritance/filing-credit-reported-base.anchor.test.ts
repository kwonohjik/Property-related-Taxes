/**
 * 상증법 §69① 신고세액공제 — 과소신고면 신고한 과세표준에 대한 산출세액에만 준다 (상증령 §65의2 · 세액공제 리뷰 N-02)
 *
 * 비율 산식: 기획재정부 재산세제과-118(2014.2.12.) 질의2 을설 · 조심 2019서3302 주문 「결정한 산출세액에 결정한 과세표준에서
 *   신고한 과세표준(당초 과다신고한 과세표준은 차감)이 차지하는 비율을 곱한 금액」 · 사용자 결정 2026-12-25.
 * 빠뜨린 사전증여의 증여세액공제는 빼지 않는다: 서면4팀-144 · 조심 2013중2673 · 기준-2016-법령해석재산-0261(일부 신고).
 * 기대값은 docs/00-pm/inheritance-filing-credit-reported-base.plan.md §3 손계산이다.
 *
 * 수정 전: 과소신고를 켜도 결정 전체 산출세액 × 3%(시료 A0 25,140,000) — 정확히 신고했을 때와 같았다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";
import type { EstateItem, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

type R = ReturnType<typeof calcInheritanceTax>;
const EOK = 100_000_000;
const CHILD: Heir = { id: "c1", relation: "child", name: "자녀", birthDate: "1980-01-01" };
const CHILD2: Heir = { id: "c2", relation: "child", name: "둘째", birthDate: "1983-01-01" };

interface Case {
  heirs?: Heir[];
  cash?: number;
  items?: EstateItem[];
  gifts?: PriorGift[];
  /** undefined = 과소신고 아님 */
  reported?: number;
  filedTax?: number;
  death?: string;
  onTime?: boolean;
  status?: "on_time" | "late" | "none";
  exclusion?: "supplementary_valuation";
  over?: Partial<InheritanceTaxInput>;
}
function run(c: Case): R {
  const heirs = c.heirs ?? [CHILD];
  const deathDate = c.death ?? "2024-03-15";
  const gifts = c.gifts ?? [];
  const under = c.reported !== undefined;
  return calcInheritanceTax({
    decedentType: "resident", deathDate,
    estateItems: c.items ?? [{ id: "e", category: "cash", name: "현금", marketValue: c.cash ?? 30 * EOK }],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: gifts, heirs,
    deductionInput: { heirs, deathDate },
    creditInput: { isFiledOnTime: c.onTime ?? true, priorGifts: gifts, ...(under ? { reportedTaxBase: c.reported } : {}) },
    ...(under || c.status
      ? { filingPenalty: { filingStatus: c.status ?? "on_time", isUnderReported: under, originalFiledTax: c.filedTax ?? 0, underReportExclusion: c.exclusion } }
      : {}),
    ...c.over,
  } as unknown as InheritanceTaxInput);
}
const GIFT = (over: Partial<PriorGift> = {}): PriorGift =>
  ({ giftDate: "2020-05-01", isHeir: true, doneeId: "c1", doneeRelation: "lineal_descendant", giftAmount: 5 * EOK, giftTaxBase: 4.5 * EOK, giftTaxPaid: 80_000_000, ...over }) as PriorGift;

/** Σ⑭ = 요약 §69 · Σ⑮ = 결정세액 */
function expectAllocationTies(r: R) {
  const payers = Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer === true);
  expect(payers.reduce((s, h) => s + h.filingCredit, 0)).toBe(r.creditDetail.filingCredit);
  expect(payers.reduce((s, h) => s + h.finalTax, 0)).toBe(r.finalTax);
}
/** 신고분 산출세액 — 구현과 따로 정수로 계산 */
const portion = (tax: number, filed: number, decided: number) => Number((BigInt(tax) * BigInt(filed)) / BigInt(decided));
const pct3 = (n: number) => Number((BigInt(n) * 3n + 50n) / 100n);

describe("재산만 빠뜨린 과소신고 — 결정 30억 · 신고 20억(자녀 1명, 2024-03-15)", () => {
  it("RB-1 신고분 산출 502,128,256 · 공제 15,063,848 · 결정세액 822,936,152 · 가산세 39,807,615", () => {
    const r = run({ reported: 1_495_000_000, filedTax: 424_860_000 });
    expect(r.taxBase).toBe(2_495_000_000);
    expect(r.computedTax).toBe(838_000_000);
    expect(r.creditDetail.filingCreditReported).toEqual({
      reportedTaxBase: 1_495_000_000, taxBase: 2_495_000_000, reportedComputedTax: 502_128_256,
      giftTaxCredit: 0, specialTreatmentCredit: 0, corporateExemption: 0, base: 502_128_256,
    });
    expect(r.creditDetail.filingCredit).toBe(15_063_848);
    expect(r.finalTax).toBe(822_936_152);
    expect(r.underreportPenalty).toBe(39_807_615);
    // 결정 전체 기준 echo는 그대로 — 요약↔배부표 가드가 쓴다
    expect(r.creditDetail.filingCreditBase).toBe(838_000_000);
    expectAllocationTies(r);
    expect(r.breakdown.find((s) => s.label === "신고한 과세표준에 대한 산출세액")).toMatchObject({
      amount: 502_128_256, note: "838,000,000 × 1,495,000,000 / 2,495,000,000", lawRef: "상증령 §65의2",
    });
    expect(r.breakdown.find((s) => s.label === "신고세액공제 (3%)")?.amount).toBe(15_063_848);
    expect(r.warnings.filter((w) => w.includes("조심 2025서3928"))).toHaveLength(1);
  });

  it("RB-2 대조군 — 정확히 신고 25,140,000 · 20억만 있으면 당초 신고세액 424,860,000", () => {
    const exact = run({});
    expect(exact.creditDetail.filingCredit).toBe(25_140_000);
    expect(exact.creditDetail.filingCreditReported).toBeUndefined();
    expect(run({ cash: 20 * EOK }).finalTax).toBe(424_860_000);
  });

  it("RB-3 신고한 과세표준 0 → 공제 0 · 결정 과세표준과 같음(세액만 적게 신고) → 전액 공제, 비율 안내 없음", () => {
    expect(run({ reported: 0 }).creditDetail.filingCredit).toBe(0);
    const taxOnly = run({ reported: 2_495_000_000 });
    expect(taxOnly.creditDetail.filingCredit).toBe(25_140_000);
    expect(taxOnly.warnings.some((w) => w.includes("조심 2025서3928"))).toBe(false);
  });

  it("RB-4 신고한 과세표준이 결정 과세표준보다 크면 계산하지 않는다 — 과다신고분을 빼지 않은 값", () => {
    expect(() => run({ reported: 2_495_000_001 })).toThrow(TaxCalculationError);
    expect(() => run({ reported: 2_495_000_001 })).toThrow(/2,495,000,001원이 계산된 상속세 과세표준 2,495,000,000원보다 큽니다/);
  });

  it("RB-4b 결정 과세표준이 과세최저한 미만이라 0원이면 막지 않는다 — 세액·공제가 모두 0원", () => {
    const r = run({ cash: 505_400_000, reported: 300_000 });
    expect(r.taxBase).toBe(0);
    expect(r.finalTax).toBe(0);
    expect(r.creditDetail.filingCreditReported).toBeUndefined();
  });

  it("RB-5 가산세 적용제외 사유가 있어도 신고세액공제는 신고분에만 — 국심2000부0413", () => {
    const r = run({ reported: 1_495_000_000, filedTax: 424_860_000, exclusion: "supplementary_valuation" });
    expect(r.underreportPenalty).toBe(0);
    expect(r.creditDetail.filingCredit).toBe(15_063_848);
  });

  it("RB-6 기한후신고·무신고는 종전대로 공제 0 — 신고분을 계산하지 않는다", () => {
    for (const status of ["late", "none"] as const) {
      const r = run({ reported: 1_495_000_000, onTime: false, status });
      expect(r.creditDetail.filingCredit).toBe(0);
      expect(r.creditDetail.filingCreditReported).toBeUndefined();
    }
  });

  it("RB-7 상속인 2명(20억·10억) — ⑭를 ⑬ 비율로 나누고 합계가 요약과 같다", () => {
    const r = run({
      heirs: [CHILD, CHILD2], reported: 1_495_000_000,
      items: [{ id: "e", category: "cash", name: "현금", marketValue: 30 * EOK, heirAllocations: [{ heirId: "c1", amount: 20 * EOK }, { heirId: "c2", amount: 10 * EOK }] }] as EstateItem[],
    });
    const { c1, c2 } = r.heirAllocationResult!.perHeir;
    expect(c1.filingCredit + c2.filingCredit).toBe(15_063_848);
    expect(c1.filingCredit / c2.filingCredit).toBeCloseTo(c1.preFilingCreditTax / c2.preFilingCreditTax, 5);
    expectAllocationTies(r);
  });

  it("RB-8 2003.1.1. 전 개시분은 상증령 §65의2가 없어 상증법 §69를 적는다", () => {
    const at = (death: string) => run({ death, reported: 1_000_000_000 }).warnings.find((w) => w.includes("조심 2019서3302"))!;
    expect(at("2002-12-31")).toContain("(상증법 §69 ·");
    expect(at("2003-01-01")).toContain("(상증령 §65의2 ·");
  });
});

describe("사전증여가 있는 과소신고 — 신고한 증여의 증여세액공제만 뺀다", () => {
  it("RB-9 증여는 신고하고 재산을 빠뜨림 — 502,128,256 − 80,000,000 → 공제 12,663,848 · 결정세액 745,336,152 · 가산세 39,807,615", () => {
    const r = run({ cash: 25 * EOK, gifts: [GIFT()], reported: 1_495_000_000, filedTax: 347_260_000 });
    expect(r.creditDetail.giftTaxCredit).toBe(80_000_000);
    expect(r.creditDetail.filingCreditReported?.base).toBe(422_128_256);
    expect(r.creditDetail.filingCredit).toBe(12_663_848);
    expect(r.finalTax).toBe(745_336_152);
    expect(r.underreportPenalty).toBe(39_807_615);
    expectAllocationTies(r);
  });

  it("RB-10 증여를 통째로 빠뜨림 — 뺄 공제 0 → 478,100,250 × 3% = 14,343,007.5 → 14,343,008 · 결정세액 543,656,992", () => {
    const r = run({ cash: 20 * EOK, gifts: [GIFT({ filedGiftTaxBase: 0 })], reported: 1_495_000_000, filedTax: 424_860_000 });
    expect(r.creditDetail.giftTaxCredit).toBe(80_000_000);
    expect(r.creditDetail.filingCreditReported).toMatchObject({ reportedComputedTax: 478_100_250, giftTaxCredit: 0, base: 478_100_250 });
    expect(r.creditDetail.filingCredit).toBe(14_343_008);
    expect(r.finalTax).toBe(543_656_992);
    expect(r.underreportPenalty).toBe(11_879_699);
    expectAllocationTies(r);
  });

  it("RB-11 증여의 절반만 신고 — 증여세액공제도 절반(40,000,000)만 뺀다 → 15,301,654", () => {
    const r = run({ cash: 20 * EOK, gifts: [GIFT({ filedGiftTaxBase: 225_000_000 })], reported: 1_720_000_000 });
    expect(r.creditDetail.filingCreditReported).toMatchObject({ reportedComputedTax: 550_055_137, giftTaxCredit: 40_000_000, base: 510_055_137 });
    expect(r.creditDetail.filingCredit).toBe(15_301_654);
    expect(r.finalTax).toBe(542_698_346);
    // 계산 단계만 나오는 PDF에서도 검산된다: 550,055,137 − 40,000,000 = 510,055,137
    const step = (label: string) => r.breakdown.find((s) => s.label.startsWith(label))?.amount;
    expect(step("신고한 과세표준분에서 뺀 증여세액공제")).toBe(-40_000_000);
    expect(step("신고세액공제 기준세액")).toBe(510_055_137);
  });

  it("RB-12 과세표준을 비운 증여(§53 자동 도출 4.5억)도 같은 값 · 신고 금액이 그보다 크면 계산하지 않는다", () => {
    const auto = (filedGiftTaxBase: number) =>
      run({ cash: 20 * EOK, gifts: [GIFT({ giftTaxBase: undefined, filedGiftTaxBase })], reported: 1_720_000_000 });
    expect(auto(225_000_000).creditDetail.filingCredit).toBe(15_301_654);
    expect(() => auto(450_000_001)).toThrow(/증여세 과세표준 450,000,000원보다 큽니다/);
  });

  it("RB-13 과소신고가 아니면 빠뜨린 증여 표시를 읽지 않는다", () => {
    const filed = run({ cash: 20 * EOK, gifts: [GIFT({ filedGiftTaxBase: 0 })] });
    expect(filed.creditDetail.filingCredit).toBe(run({ cash: 20 * EOK, gifts: [GIFT()] }).creditDetail.filingCredit);
    expect(filed.creditDetail.filingCreditReported).toBeUndefined();
  });

  it("RB-14 창업자금 특례 증여 — 빠뜨리면 특례 공제도 빼지 않는다 · 음수 ⑬ 상속인이 있어도 합계가 맞는다", () => {
    const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
    const SPECIAL: Case = {
      death: "2026-01-01", heirs: [SP, CHILD],
        items: [{ id: "a", category: "cash", name: "현금", marketValue: EOK, heirAllocations: [{ heirId: "sp", amount: EOK }] }] as EstateItem[],
        gifts: [GIFT({ giftDate: "2020-01-01", giftAmount: 30 * EOK, giftTaxBase: 25 * EOK, giftTaxPaid: 250_000_000, specialTreatmentType: "startup" })],
        over: { deductionInput: { heirs: [SP, CHILD], spouseActualAmount: EOK } } as Partial<InheritanceTaxInput>,
      };
    const special = (filedGiftTaxBase?: number) =>
      run({ ...SPECIAL, reported: 1_000_000_000, gifts: SPECIAL.gifts!.map((g) => ({ ...g, filedGiftTaxBase })) });
    const all = special();
    const tax = portion(all.computedTax, 1_000_000_000, all.taxBase);
    expect(all.creditDetail.filingCreditReported).toMatchObject({ reportedComputedTax: tax, specialTreatmentCredit: 250_000_000, base: tax - 250_000_000 });
    expect(all.heirAllocationResult!.perHeir.sp.preFilingCreditTax).toBeLessThan(0);
    expectAllocationTies(all);
    // 신고한 과세표준이 결정과 같고 빠뜨린 증여가 없으면 상속인별 ⑭도 정확히 신고했을 때와 같다
    const same = run({ ...SPECIAL, reported: all.taxBase });
    const exact = run({ ...SPECIAL, reported: undefined });
    expect(Object.values(same.heirAllocationResult!.perHeir).map((h) => h.filingCredit)).toEqual(
      Object.values(exact.heirAllocationResult!.perHeir).map((h) => h.filingCredit),
    );
    const omitted = special(0);
    expect(omitted.creditDetail.filingCreditReported).toMatchObject({ specialTreatmentCredit: 0, base: tax });
    expect(omitted.creditDetail.filingCredit).toBe(pct3(tax));
    expectAllocationTies(omitted);
  });
});

describe("다른 공제·할증이 섞인 과소신고 — 전부 빼고 알린다(해석례 없음)", () => {
  const CORP: Heir = { id: "co", relation: "corporate", name: "법인", isHeir: false, isForProfit: true, shareholders: [] };
  const land = (id: string, amount: number, heirId: string, over: Partial<EstateItem> = {}): EstateItem =>
    ({ id, category: "real_estate_land", name: id, marketValue: amount, heirAllocations: [{ heirId, amount }], ...over }) as EstateItem;

  it("RB-15 영리법인 사전증여 — 신고했으면 그 공제를 빼고, 빠뜨렸으면 빼지 않는다", () => {
    const corp = (reported: number, filedGiftTaxBase?: number) =>
      run({
        death: "2026-06-01", heirs: [CHILD, CORP], reported, items: [land("e1", 20 * EOK, "c1")],
        gifts: [GIFT({ giftDate: "2023-01-01", isHeir: false, doneeId: "co", beneficiaryType: "corporate", doneeRelation: undefined, giftTaxBase: 5 * EOK, giftTaxPaid: 0, corporateGiftComputedTax: 90_000_000, filedGiftTaxBase } as Partial<PriorGift>)],
      });
    const filed = corp(1_800_000_000);
    const exempt = filed.creditDetail.filingCreditReported!.corporateExemption;
    expect(exempt).toBeGreaterThan(0);
    const tax = portion(filed.computedTax, 1_800_000_000, filed.taxBase);
    expect(filed.creditDetail.filingCredit).toBe(pct3(tax - exempt));
    const omitted = corp(1_495_000_000, 0);
    expect(omitted.creditDetail.filingCreditReported!.corporateExemption).toBe(0);
    expect(omitted.creditDetail.filingCredit).toBe(pct3(portion(omitted.computedTax, 1_495_000_000, omitted.taxBase)));
    expectAllocationTies(filed);
    expectAllocationTies(omitted);

    // 5억 증여를 빠뜨렸다면서 신고한 과세표준을 1.95억만 줄인 입력 — 신고분 기준이 결정 전체 기준을 넘어 그 금액으로 줄이고 알린다
    const capped = corp(1_800_000_000, 0);
    expect(capped.creditDetail.filingCreditBase).toBe(548_000_000);
    expect(capped.creditDetail.filingCreditReported).toMatchObject({ base: 548_000_000, uncappedBase: tax });
    expect(capped.creditDetail.filingCredit).toBe(16_440_000);
    expect(capped.warnings.some((w) => w.includes("상한을 정한 규정·해석례는 찾지 못했습니다(확인 필요)"))).toBe(true);
    expectAllocationTies(capped);
  });

  it("RB-16 영리법인 유증 면제·문화유산 징수유예는 전부 빼고 「확인 필요」를 낸다", () => {
    const r = run({
      death: "2026-06-01", heirs: [CHILD, CORP], reported: 3_000_000_000,
      items: [land("e1", 25 * EOK, "c1"), land("e2", 10 * EOK, "c1", { category: "other", culturalHeritageType: "designated" } as Partial<EstateItem>), land("e3", 5 * EOK, "co")],
      over: { deductionInput: { heirs: [CHILD, CORP], deathDate: "2026-06-01", legateeAmountNonHeir: 5 * EOK } } as Partial<InheritanceTaxInput>,
    });
    const d = r.creditDetail.filingCreditReported!;
    expect(r.creditDetail.filingCreditCulturalDeferral).toBeGreaterThan(0);
    expect(d.corporateExemption).toBeGreaterThan(0);
    expect(d.base).toBe(portion(r.computedTax, 3_000_000_000, r.taxBase) - d.corporateExemption - r.creditDetail.filingCreditCulturalDeferral!);
    expect(r.creditDetail.filingCredit).toBe(pct3(d.base));
    expect(r.warnings.some((w) => w.includes("영리법인이 유증받은 재산의 면제세액") && w.includes("징수유예") && w.includes("확인 필요"))).toBe(true);
    expectAllocationTies(r);
  });

  it("RB-17 세대생략 할증 — 할증도 같은 비율로 신고분에 넣고 알린다", () => {
    const GC: Heir = { id: "gc", relation: "legatee", name: "손녀", birthDate: "2000-01-01", isHeir: false, isGenerationSkipBeneficiary: true };
    const r = run({
      death: "2026-06-01", heirs: [CHILD, GC], reported: 2_000_000_000, items: [land("e1", 25 * EOK, "c1"), land("e2", 5 * EOK, "gc")],
      over: { deductionInput: { heirs: [CHILD, GC], deathDate: "2026-06-01", legateeAmountNonHeir: 5 * EOK } } as Partial<InheritanceTaxInput>,
    });
    expect(r.generationSkipSurcharge).toBeGreaterThan(0);
    const tax = portion(r.computedTax + r.generationSkipSurcharge, 2_000_000_000, r.taxBase);
    expect(r.creditDetail.filingCreditReported!.reportedComputedTax).toBe(tax);
    expect(r.creditDetail.filingCredit).toBe(pct3(tax));
    expect(r.warnings.some((w) => w.startsWith("세대생략 할증(") && w.includes("확인 필요"))).toBe(true);
    expectAllocationTies(r);
  });

  it("RB-18 외국납부세액공제가 신고분보다 크면 신고분 기준 0 — 음수 공제가 생기지 않는다", () => {
    const r = run({
      reported: EOK,
      over: { creditInput: { isFiledOnTime: true, reportedTaxBase: EOK, foreignTaxPaid: 3 * EOK, foreignInheritanceTaxBase: 20 * EOK } } as Partial<InheritanceTaxInput>,
    });
    expect(r.creditDetail.foreignTaxCredit).toBe(3 * EOK);
    expect(r.creditDetail.filingCreditReported!.base).toBe(0);
    expect(r.creditDetail.filingCredit).toBe(0);
    expectAllocationTies(r);
  });
});
