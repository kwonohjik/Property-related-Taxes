/**
 * 수유자 = 유증을 받은 자(상증법 §2 5호) — 배부 분모·납부의무자 (세액공제 리뷰 Q-3 · N-13·N-15, 사용자 결정 2026-12-28)
 *
 * N-13 유증도 받은 영리법인: 상증령 §3①2호는 「수유자가 아닌 자」에게 증여한 재산의 과세표준만 분모에서 뺀다 → 그 법인의 사전증여는 남긴다.
 *   상속인 ⑪은 같은 재산을 비영리법인(자연인 수유자와 같은 계산)이 받았을 때와 같다.
 *   법인의 사전증여분 산출세액 중 증여세액공제를 넘는 금액은 §3의2①(영리법인 제외)에 따라 납부의무자가 없다 — 직접 해석례 없음(확인 필요).
 * N-15 유증 없이 사전증여만 받은 비영리법인·「수유자」 카드: 납부의무자가 아니다 → 비상속인 카드와 같은 계산.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { buildInheritanceSummaryRows } from "@/lib/pdf/inheritance-summary-rows";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-08-01";
const GAP = { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01" };
const GRAND = { id: "g", relation: "legatee", name: "손녀", birthDate: "2000-01-01", isHeir: false, isGenerationSkipBeneficiary: true };
const corp = (isForProfit: boolean) => ({ id: "z", relation: "corporate", name: "법인z", isHeir: false, isForProfit });
const LEGATEE = { id: "z", relation: "legatee", name: "사위", birthDate: "1975-01-01", isHeir: false };
const OTHER = { id: "z", relation: "other", name: "며느리", birthDate: "1975-01-01", isHeir: false };
const land = (to: string, v: number) => ({ id: `e-${to}`, category: "real_estate_land", name: `토지-${to}`, marketValue: v, heirAllocations: [{ heirId: to, amount: v }] });
const gift = (amount: number, tax: number, corporate: boolean, over: object = {}) => ({
  giftDate: "2024-02-01", giftAmount: amount, giftTaxBase: amount, isHeir: false, doneeId: "z",
  ...(corporate
    ? { beneficiaryType: "corporate", giftTaxPaid: 0, corporateGiftComputedTax: tax }
    : { beneficiaryType: "legatee", giftTaxPaid: tax }),
  ...over,
});
function run(heirs: object[], items: object[], gifts: object[], over: object = {}, credit: object = {}) {
  const hs = heirs as Heir[];
  const r = calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: gifts, heirs, deductionInput: { heirs }, creditInput: { priorGifts: gifts, isFiledOnTime: true, ...credit }, ...over,
  } as unknown as InheritanceTaxInput);
  const per = r.heirAllocationResult!.perHeir;
  const table = buildSummaryTable(r, hs);
  return {
    r, per, hs, z: per.z,
    sum15: Object.values(per).filter((p) => p.isTaxPayer !== false).reduce((s, p) => s + p.finalTax, 0),
    row: (id: string) => table.rows.find((x) => x.rowId === id),
    form: buildFilingForm9Data(r, hs, DEATH),
  };
}

describe("N-13 — 유증과 사전증여를 함께 받은 영리법인", () => {
  const items = [land("gap", 15e8), land("z", 5e8)];
  const forProfit = run([GAP, corp(true)], items, [gift(3e8, 5e7, true)]);
  const nonProfit = run([GAP, corp(false)], items, [gift(3e8, 5e7, false)]);

  it("상속인 ⑪ 348,264,519 — 비영리법인이 받았을 때와 같다 (종전 380,681,704)", () => {
    expect(forProfit.per.gap.computedTaxShare).toBe(348_264_519);
    expect(nonProfit.per.gap.computedTaxShare).toBe(348_264_519);
    expect(forProfit.r.heirAllocationResult!.computedTaxShareDenominator).toBe(forProfit.r.taxBase);
  });

  it("영리법인 ⑪ = 유증분 면제 + 사전증여분(공제 5천만 + 넘는 금액) · 결정세액 = Σ⑮", () => {
    const { r, z, sum15 } = forProfit;
    const giftTax = z.corporateLegateeGiftTaxShare!;
    expect(giftTax).toBe(Math.round((r.computedTax * 3e8) / r.taxBase));
    expect(z.corporateLegateeGiftCredit).toBe(5e7);
    expect(z.corporateLegateeGiftExcess).toBe(giftTax - 5e7);
    expect(z.computedTaxShare).toBe(giftTax + z.corporateBequestExemption!);
    expect(z.computedTaxShare + forProfit.per.gap.computedTaxShare).toBe(r.computedTax);
    expect(r.corporateExemption).toMatchObject({ amount: z.computedTaxShare, priorGiftCreditAmount: 5e7, legateeGiftExcess: giftTax - 5e7 });
    expect(r.finalTax).toBe(337_816_583); // 348,264,519 − 3% (종전 369,261,253)
    expect(sum15).toBe(r.finalTax);
  });

  it("부표 5 ⑤는 유증분만 · 넘는 금액은 경고로 알린다", () => {
    const { r, z } = forProfit;
    expect(r.corporateExemption!.perCorporateBreakdown).toMatchObject([{ inheritedAmount: 5e8, exemptionAmount: z.corporateBequestExemption }]);
    const w = r.warnings.filter((x) => x.includes("서일46014-11596"));
    expect(w).toHaveLength(1);
    expect(w[0]).toContain(z.corporateLegateeGiftExcess!.toLocaleString("ko-KR"));
    expect(w[0]).toContain("확인 필요");
  });

  it("집계표 — ⑩b 합계 = 열 합 · ⑩c 5천만 · ⑩e · *3 = 상속인 열", () => {
    const { row, z, per } = forProfit;
    expect(row("row-10b-corpLimit")).toMatchObject({ total: z.corporateLegateeGiftTaxShare, perHeir: { z: z.corporateLegateeGiftTaxShare } });
    expect(row("row-10c-corpCredit")).toMatchObject({ total: 5e7, perHeir: { z: 5e7 } });
    expect(row("row-10e-corpLegateeGiftExcess")).toMatchObject({ total: z.corporateLegateeGiftExcess, perHeir: { z: z.corporateLegateeGiftExcess, gap: null } });
    expect(row("row-s3-afterCorpGifts")!.total).toBe(per.gap.taxBaseShare);
  });

  it("별지 제9호 — ㉕ − ㉘ = 결정세액, ㉟에 넘는 금액을 넣고 주석을 단다", () => {
    const { r, z, form } = forProfit;
    expect(form.values["㉚"]).toBe(5e7);
    expect(form.values["㉟"]).toBe(z.corporateBequestExemption! + z.corporateLegateeGiftExcess!);
    expect(form.values["㉕"] - form.values["㉘"]).toBe(r.finalTax);
    expect(form.leftRows.find((x) => x.number === "㉟")!.note).toContain("확인 필요");
    // 오른쪽 「면제세액」 칸은 작성방법 14 「유증받은 가액에 대하여 면제받은 상속세액」 — 부표 5 ⑤와 같다
    expect(form.rightRows.find((x) => x.label.includes("면제세액"))!.amount).toBe(z.corporateBequestExemption);
    const rows = buildInheritanceSummaryRows(r);
    const amount = (t: string) => rows.find((x) => x.label.includes(t))?.amount;
    expect(amount("영리법인 면제")).toBe(z.corporateBequestExemption);
    expect(amount("증여세액공제를 넘는 금액")).toBe(z.corporateLegateeGiftExcess);
  });

  it("유증이 없으면 종전대로 — 분모에서 빼고 §28② 전단 한도", () => {
    const { r, z, sum15 } = run([GAP, corp(true)], [land("gap", 20e8)], [gift(3e8, 5e7, true)]);
    expect(z.corporateLegateeGiftTaxShare).toBeUndefined();
    expect(r.heirAllocationResult!.computedTaxShareDenominator).toBe(r.taxBase - 3e8);
    expect(r.corporateExemption).toMatchObject({ amount: 5e7, priorGiftCreditAmount: 5e7 });
    expect(sum15).toBe(r.finalTax);
  });

  it("§28① 단서 — 과세가액 5억 이하면 공제 0, 제척기간 만료분도 공제에서만 빠진다 (상속인 몫은 그대로)", () => {
    const small = run([GAP, corp(true)], [land("gap", 1e8), land("z", 2.5e8)], [gift(1e8, 1e7, true)], { deductionInput: { heirs: [], legateeAmountNonHeir: 4.45e8 } });
    expect(small.r.taxableEstateValue).toBeLessThanOrEqual(5e8);
    expect(small.r.taxBase).toBeGreaterThan(0);
    expect(small.z.corporateLegateeGiftCredit).toBe(0);
    expect(small.sum15).toBe(small.r.finalTax);
    const barred = run([GAP, corp(true)], items, [gift(3e8, 5e7, true, { giftTaxTimeBarred: true })]);
    expect(barred.z.corporateLegateeGiftCredit).toBe(0);
    expect(barred.per.gap.computedTaxShare).toBe(348_264_519);
  });

  it("세대생략 할증 분모에 남긴다(§27 「수유자가 받은 증여재산을 포함」) — 비영리법인이 받았을 때와 같다", () => {
    const withGrand = [land("gap", 15e8), land("z", 5e8), land("g", 5e8)];
    const a = run([GAP, GRAND, corp(true)], withGrand, [gift(3e8, 5e7, true)]);
    const b = run([GAP, GRAND, corp(false)], withGrand, [gift(3e8, 5e7, false)]);
    expect(a.r.generationSkipDetail!.excludedGifts).toBeUndefined();
    expect(a.r.generationSkipSurcharge).toBe(b.r.generationSkipSurcharge);
    expect(a.per.gap.finalTax).toBe(b.per.gap.finalTax);
    expect(a.sum15).toBe(a.r.finalTax);
  });

  it("과소신고 — 신고 때 빠뜨린 법인 사전증여의 몫은 신고분 기준에서 빼지 않는다", () => {
    const o = (filedGiftTaxBase: number) =>
      run([GAP, corp(true)], items, [gift(3e8, 5e7, true, { filedGiftTaxBase })],
        { filingPenalty: { filingStatus: "on_time", isUnderReported: true, reportedTaxAmount: 1 } }, { reportedTaxBase: 1_495_000_000 });
    const omitted = o(0);
    const filed = o(3e8);
    const diff = omitted.r.creditDetail.filingCreditReported!.base - filed.r.creditDetail.filingCreditReported!.base;
    expect(diff).toBe(omitted.z.corporateLegateeGiftTaxShare);
  });
});

describe("N-15 — 유증 없이 사전증여만 받은 비영리법인·수유자 카드", () => {
  const items = [land("gap", 12e8)];
  const g = gift(4e8, 7e7, false);
  it.each([["비영리법인", corp(false)], ["수유자", LEGATEE]])("%s — 비상속인 카드와 같다: 갑 201,760,000 · 본인 0 (종전 171,154,064 · 30,605,936)", (_, card) => {
    const x = run([GAP, card], items, [g]);
    const other = run([GAP, OTHER], items, [g]);
    expect(x.per.gap.finalTax).toBe(201_760_000);
    expect(x.per.gap.finalTax).toBe(other.per.gap.finalTax);
    expect(x.z).toMatchObject({ isTaxPayer: false, computedTaxShare: 0, finalTax: 0, nonHeirGiftCredit: 7e7 });
    expect(x.r.finalTax).toBe(other.r.finalTax);
    expect(x.sum15).toBe(x.r.finalTax);
    expect(x.row("row-10c-corpCredit")).toMatchObject({ total: 7e7, perHeir: { z: 7e7 } });
    expect(x.form.declarant?.name).toBe("갑");
    expect(x.r.warnings.filter((w) => w.includes("수유자로 보지 않았습니다"))).toHaveLength(1);
    expect(other.r.warnings.some((w) => w.includes("수유자로 보지 않았습니다"))).toBe(false);
  });

  it("세대생략 할증 47,919,732 · 결정세액 364,642,140 (종전 37,804,749 · 354,830,607)", () => {
    const x = run([GAP, GRAND, corp(false)], [land("gap", 9e8), land("g", 6e8)], [g]);
    expect(x.r.generationSkipSurcharge).toBe(47_919_732);
    expect(x.r.finalTax).toBe(364_642_140);
    expect(x.sum15).toBe(x.r.finalTax);
  });

  it("유증을 받았으면 납부의무자 — 비과세 재산만 받거나 채무만 맡아도 배부에서 빼지 않는다", () => {
    const bequest = run([GAP, corp(false)], [land("gap", 12e8), land("z", 1e8)], [g]);
    expect(bequest.z.isTaxPayer).toBe(true);
    const debt = run([GAP, LEGATEE], items, [g], {
      debtItems: [{ id: "d", category: "personal", name: "채무", amount: 1e8, heirAllocations: [{ heirId: "z", amount: 1e8 }] }],
    });
    expect(debt.z.isTaxPayer).toBe(true);
  });
});

describe("상속인이 된 손자녀(「수유자 + 세대생략」 카드) — 배분받은 것이 없어도 상속인이라 납부의무자(§2 4호)", () => {
  const RENOUNCED = { id: "c", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: false };
  const gc = (id: string) => ({ ...GRAND, id, name: `손자녀${id}` });
  it("자녀 전원 포기 · 토지 20억 미배분 → 손자녀 ⑪ 638,000,000 · ⑮ 804,518,000 · 포기한 자녀 0", () => {
    const { heirAllocations: _, ...unassigned } = land("x", 20e8);
    const x = run([RENOUNCED, gc("a")], [unassigned], []);
    expect(x.per.a).toMatchObject({ isTaxPayer: true, computedTaxShare: 638_000_000, finalTax: 804_518_000 });
    expect(x.per.c.computedTaxShare).toBe(0);
    expect(x.sum15).toBe(x.r.finalTax);
    expect(x.form.declarant?.name).toBe("손자녀a");
  });
  it("사전증여만 받은 손자녀도 할증 분모에 남고 「수유자로 보지 않았습니다」 안내가 없다", () => {
    const g = { giftDate: "2024-02-01", giftAmount: 3e8, giftTaxBase: 3e8, priorGiftTaxBaseInputMode: "manual", isHeir: true, beneficiaryType: "heir", doneeId: "b", giftTaxPaid: 5e7 };
    const x = run([RENOUNCED, gc("a"), gc("b")], [land("a", 20e8)], [g]);
    expect(x.r.generationSkipSurcharge).toBe(197_922_222);
    expect(x.r.finalTax).toBe(878_744_555);
    expect(x.per.b.finalTax).toBe(47_612_418);
    expect(x.r.warnings.some((w) => w.includes("수유자로 보지 않았습니다"))).toBe(false);
  });
});

describe("과세가액 5억 이하 — 가산 증여 과세표준이 과세표준보다 클 때(가목 음수)", () => {
  const EUL = { ...GAP, id: "eul", name: "을" };
  const heirGift = (amount: number, over: object = {}) => ({
    giftDate: "2024-02-01", giftAmount: amount, giftTaxBase: amount, priorGiftTaxBaseInputMode: "manual", isHeir: true, beneficiaryType: "heir", doneeId: "gap", giftTaxPaid: 0, ...over,
  });
  it("법인 몫이 커져 결정세액이 줄어드는 문언 계산으로 넘어가지 않는다 — 갑 ⑮ 4,102,662 = 비영리법인이 받았을 때", () => {
    const items = [land("gap", 3e7), land("eul", 5e7), land("z", 8e7)];
    const a = run([GAP, EUL, corp(true)], items, [gift(1.5e8, 0, true), heirGift(1e8)]);
    const b = run([GAP, EUL, corp(false)], items, [gift(1.5e8, 0, false), heirGift(1e8)]);
    expect(a.r.computedTax).toBe(8_000_000);
    expect(a.r.heirAllocationResult!.negativeShareKeptLiteral).toBeUndefined();
    expect(a.per.gap).toMatchObject({ computedTaxShare: 4_229_548, finalTax: 4_102_662 });
    expect(b.per.gap.finalTax).toBe(4_102_662);
    expect(a.r.finalTax).toBe(4_102_662);
    expect(a.sum15).toBe(a.r.finalTax);
  });
  it("신고 때 빠뜨린 법인 몫은 실제로 뺀 금액을 넘지 않는다", () => {
    const x = run([GAP, corp(true)], [land("gap", 6e7), land("z", 1e8)], [heirGift(1.2e8), gift(2e8, 0, true, { filedGiftTaxBase: 0 })],
      { filingPenalty: { filingStatus: "on_time", isUnderReported: true, reportedTaxAmount: 1 } }, { reportedTaxBase: 1e7 });
    expect(x.r.creditDetail.filingCreditReported).toMatchObject({ corporateExemption: 0, base: 1_000_000 });
    expect(x.r.creditDetail.filingCredit).toBe(30_000);
  });
  it("채무가 상속재산 이상이라 나눌 순재산이 없으면 법인 몫을 직접배부 비율까지만 뺀다 — 산출세액을 넘지 않는다", () => {
    const x = run([GAP, corp(true)], [land("z", 2e8)], [heirGift(1e8), gift(3.5e8, 0, true)], {
      debtItems: [{ id: "d", category: "personal", name: "채무", amount: 2.5e8, heirAllocations: [{ heirId: "gap", amount: 2.5e8 }] }],
    });
    expect(x.r.heirAllocationResult!.indirectDistributionBase).toBeLessThanOrEqual(0);
    expect(x.z.corporateLegateeGiftTaxShare).toBe(Math.round((x.r.computedTax * 3.5e8) / 4.5e8));
    expect(x.r.finalTax).toBeGreaterThan(0);
    expect(x.form.values["㉕"] - x.form.values["㉘"]).toBe(x.r.finalTax);
  });
});

describe("안내·물납", () => {
  const items = [land("gap", 15e8), land("z", 5e8)];
  it("주주 납부분·외국납부세액공제가 있으면 넘는 금액을 넣지 않았다는 것과 순서를 함께 알린다", () => {
    const z = { ...corp(true), shareholders: [{ id: "gap", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.4 }] };
    const w = (x: ReturnType<typeof run>) => x.r.warnings.find((t) => t.includes("서일46014-11596"))!;
    const plain = w(run([GAP, corp(true)], items, [gift(3e8, 5e7, true)]));
    expect(plain).not.toContain("지분상당액");
    expect(plain).not.toContain("외국납부");
    const full = w(run([GAP, z], items, [gift(3e8, 5e7, true)], {}, { foreignTaxPaid: 1e8, foreignInheritanceTaxBase: 5e8 }));
    expect(full).toContain("지분상당액(상증법 §3의2②)은 유증분만으로 계산했고");
    expect(full).toContain("외국납부·단기재상속세액공제를 빼기 전");
  });
  it("레거시 전역 세대생략 입력은 넘는 금액을 빼지 않았다고 알린다", () => {
    const hs = [GAP, corp(true)];
    const r = calcInheritanceTax({
      decedentType: "resident", deathDate: DEATH, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0, isGenerationSkip: true, generationSkipAssetAmount: 3e8,
      preGiftsWithin10Years: [gift(3e8, 5e7, true)], heirs: hs, deductionInput: { heirs: hs }, creditInput: { priorGifts: [gift(3e8, 5e7, true)], isFiledOnTime: true },
    } as unknown as InheritanceTaxInput);
    expect(r.heirAllocationResult).toBeUndefined();
    expect(r.corporateExemption!.amount).toBe(5e7);
    expect(r.warnings.some((w) => w.includes("증여세액공제를 넘는 금액도 빼지 않았습니다"))).toBe(true);
  });
  it("물납 재산(§73①1호 「상속인 및 수유자가 받은 증여재산」) — 유증 없는 수유자 카드의 증여는 넣지 않는다", () => {
    const g = gift(4e8, 7e7, false, { propertyCategory: "real_estate_land" });
    const totals = (its: object[]) => run([GAP, LEGATEE], its, [g]).r.paymentInKindGifts;
    expect(totals([land("gap", 12e8)])).toBeUndefined();
    expect(totals([land("gap", 12e8), land("z", 1e8)])?.total).toBe(4e8);
  });
});
