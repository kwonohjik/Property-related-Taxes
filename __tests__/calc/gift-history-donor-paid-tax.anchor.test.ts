/**
 * 증여세 이력 → 증여 계산 불러오기: 증여자가 대신 낸 증여세(§36① 재차증여)도 §47② 합산 가액이다.
 * 이력의 ⑤·⑦·과세가액에는 들어 있으므로 행 가액에서 빼면 합산액은 작고 §58 공제는 대납분 세액까지 뺀다.
 * 기대값은 「앞 회차 ⑤ + 이번 증여」에 현행 세율을 적용한 손계산(× 97% 신고세액공제)이다.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcGiftTaxWithDonorPaidTax } from "@/lib/tax-engine/gift-tax-grossup";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { LEGACY_UNPAID_TAX_PRIOR_ROUND_MESSAGE } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";

const EOK = 100_000_000;
const cash = (v: number): EstateItem => ({ id: "c" + v, category: "cash", name: "현금", marketValue: v }) as EstateItem;

function gift(giftDate: string, items: EstateItem[], o: Partial<FormState> = {}): FormState {
  return { ...INITIAL_FORM, giftDate, donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: items, ...o } as FormState;
}
const paid = (giftDate: string, items: EstateItem[], o: Partial<FormState> = {}) =>
  gift(giftDate, items, { donorPaysGiftTax: true, donorHasJointLiability: false, ...o } as Partial<FormState>);

function calc(form: FormState) {
  const input = buildGiftTaxInput(form);
  return form.donorPaysGiftTax ? calcGiftTaxWithDonorPaidTax(input) : calcGiftTax(input);
}
function rec(id: string, form: FormState): CalculationRecord {
  return {
    id, taxType: "gift", clientId: null, title: id, createdAt: "2026-02-01T00:00:00Z",
    inputData: JSON.parse(JSON.stringify(form)),
    resultData: JSON.parse(JSON.stringify(calc(form))),
  } as unknown as CalculationRecord;
}
const lookup = (records: CalculationRecord[], date: string, exclude: string[] = []) =>
  filterPriorGiftCandidates(records, date, null, exclude, "father");
const load = (records: CalculationRecord[], date: string): PriorGift[] =>
  lookup(records, date).candidates.flatMap((c) => candidateToPriorGifts(c));
const load2 = (donor: PriorGift["donor"], records: CalculationRecord[], date: string): PriorGift[] =>
  filterPriorGiftCandidates(records, date, null, [], donor).candidates.flatMap((c) => candidateToPriorGifts(c));
/** 고치기 전 불러오기가 만든 행 — 대납액이 빠진 순액. 출처 표시는 그대로 */
const netOnly = (rows: PriorGift[], paidTax: number): PriorGift[] =>
  rows.map((r) => ({ ...r, giftAmount: r.giftAmount - paidTax }));

function run(form: FormState) {
  for (let s = 0; s <= 5; s++) expect(validateStep(s, form)).toBeNull();
  expect(giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(form)))).success).toBe(true);
  return calc(form);
}

describe("대납 이력 → 증여 불러오기", () => {
  it.each([
    // 앞 증여, 이번 증여, 대납액, 결정세액(고치기 전)
    [3 * EOK, 2 * EOK, 48_138_958, 38_800_000], // 29,461,043
    [5 * EOK, 1 * EOK, 102_609_309, 29_100_000], // 0
    [5 * EOK, 5 * EOK, 102_609_309, 150_603_104], // 115,640,692
    [30 * EOK, 10 * EOK, 1_911_747_573, 485_000_000], // 0
  ])("앞 %i · 이번 %i — 행 가액과 그 회차 과세가액에 대납액 %i 포함", (prior, now, paidTax, finalTax) => {
    const rows = load([rec("P", paid("2019-09-02", [cash(prior)]))], "2024-03-01");
    expect([rows[0].giftAmount, rows[0].roundGiftTaxableValue]).toEqual([prior + paidTax, prior + paidTax]);
    expect(run(gift("2024-03-01", [cash(now)], { priorGifts: rows })).finalTax).toBe(finalTax);
  });

  it("[대조군] 연대납세의무로 낸 세금은 더하지 않는다", () => {
    const joint = rec("J", paid("2019-09-02", [cash(3 * EOK)], { donorHasJointLiability: true } as Partial<FormState>));
    expect(load([joint], "2024-03-01")[0].giftAmount).toBe(3 * EOK);
    expect(lookup([joint], "2024-03-01").candidates[0].donorPaidTax).toBeUndefined();
  });

  it("이미 추가한 이력은 가산할 금액을 알려 준다", () => {
    const first = rec("P", paid("2019-09-02", [cash(3 * EOK)]));
    expect(lookup([first], "2024-03-01", ["P"]).warnings[0].message).toBe(
      "P(증여일 2019-09-02): 이미 사전증여 목록에 추가된 회차 — 증여자가 대신 낸 증여세 48,138,958원도 가산합니다(상증법 §36①). " +
        "가산할 금액은 348,138,958원입니다. 행의 증여재산가액이 이보다 작으면 행을 삭제하고 다시 불러오세요" +
        "(대신 낸 증여세를 별도 행으로 넣어 두었으면 그 행도 삭제하세요)",
    );
  });
});

describe("대납 회차를 합산한 뒤 회차", () => {
  const r1 = rec("R1", paid("2017-05-10", [cash(2 * EOK)]));
  const D1 = 22_850_123;
  const second = (priorGifts: PriorGift[]) => rec("R2", paid("2020-05-10", [cash(2 * EOK)], { priorGifts }));

  it("새로 계산해 저장한 2회차 → 3회차 결정세액 21,435,941", () => {
    const r2 = second(load([r1], "2020-05-10"));
    const rows = load([r1, r2], "2024-03-01");
    expect(run(gift("2024-03-01", [cash(1 * EOK)], { priorGifts: rows })).finalTax).toBe(21_435_941);
  });

  it("대납액을 빼고 합산해 저장한 2회차는 증여·상속 모드 모두 후보에서 뺀다", () => {
    const old = second(netOnly(load([r1], "2020-05-10"), D1));
    const expected = { calculationId: "R2", reason: "legacy_unpaid_tax_prior_round", message: `R2: ${LEGACY_UNPAID_TAX_PRIOR_ROUND_MESSAGE}` };
    const g = lookup([r1, old], "2024-03-01");
    expect(g.candidates.map((c) => c.calculationId)).toEqual(["R1"]);
    expect(g.warnings).toContainEqual(expected);
    const i = filterInheritancePriorGiftCandidates([r1, old], "2026-03-01", []);
    expect(i.candidates.map((c) => c.calculationId)).toEqual(["R1"]);
    expect(i.warnings).toContainEqual(expected);
  });

  it("대납액을 같은 증여일의 별도 행으로 넣어 계산한 2회차는 남기고, 그 회차 과세표준도 한 행으로 불러온 것과 같다", () => {
    const [netRow] = netOnly(load([r1], "2020-05-10"), D1);
    const paidRow = {
      giftDate: netRow.giftDate, donor: netRow.donor, doneeRelation: netRow.doneeRelation, isHeir: true,
      giftAmount: D1, giftTaxBase: netRow.giftTaxBase, computedTax: netRow.computedTax, giftTaxPaid: 0,
    } as PriorGift;
    const split = second([netRow, paidRow]);
    const whole = second(load([r1], "2020-05-10"));
    const taxBaseOfSecond = (r2: CalculationRecord) => {
      const found = filterInheritancePriorGiftCandidates([r1, r2], "2026-03-01", []);
      expect(found.warnings.map((w) => w.reason)).not.toContain("legacy_unpaid_tax_prior_round");
      return found.candidates.find((c) => c.calculationId === "R2")!.roundTaxBase;
    };
    expect(taxBaseOfSecond(split)).toBe(taxBaseOfSecond(whole));
    expect(lookup([r1, split], "2024-03-01").candidates.map((c) => c.calculationId)).toEqual(["R2", "R1"]);
  });

  it("[대조군] 그 2회차가 앞 회차를 합산하지 않았으면(다른 증여자 그룹) 남긴다", () => {
    const other = rec("O", gift("2020-05-10", [cash(2 * EOK)], {
      donor: "lineal_descendant", donorRelation: "lineal_descendant",
      priorGifts: netOnly(load([r1], "2020-05-10"), D1),
    } as unknown as Partial<FormState>));
    const found = filterPriorGiftCandidates([r1, other], "2024-03-01", null, [], "lineal_descendant");
    expect(found.warnings.map((w) => w.reason)).not.toContain("legacy_unpaid_tax_prior_round");
  });

  // §53 공제 구분이 같으면(부·조부) 다른 증여자 행도 공제 순차 배분으로 ⑤에 닿는다 — 증여자로 걸러 남기지 않는다
  it("다른 증여자(조부) 계산에 든 부의 행에 대납액이 빠졌어도 뺀다", () => {
    const grand = { donor: "grandparent", donorRelation: "lineal_ascendant_adult" } as unknown as Partial<FormState>;
    const g1 = load2("grandparent", [rec("G1", gift("2019-05-10", [cash(1 * EOK)], grand))], "2020-05-10");
    const r2 = rec("R2", gift("2020-05-10", [cash(2 * EOK)], {
      ...grand,
      priorGifts: [...netOnly(load([r1], "2020-05-10"), D1), ...g1.map((p) => ({ ...p, sameDonorAsCurrent: true }))],
    } as Partial<FormState>));
    const found = filterPriorGiftCandidates([r1, r2], "2024-03-01", null, [], "grandparent");
    expect(found.warnings.map((w) => w.reason)).toContain("legacy_unpaid_tax_prior_round");
  });

  it("대납액을 별도 행으로 넣은 감면 농지 2회차에는 「다른 가액으로 합산」 안내를 붙이지 않는다", () => {
    const farm = { id: "f", category: "real_estate_land", name: "농지", appraisedValue: 10 * EOK, isFarmlandGiftReduction: true } as EstateItem;
    const f = rec("F", paid("2021-05-10", [farm, cash(1 * EOK)]));
    const [row] = load([f], "2022-05-10");
    const paidTax = lookup([f], "2022-05-10").candidates[0].donorPaidTax!;
    const rows = [
      { ...row, giftAmount: row.giftAmount - paidTax, farmlandTaxablePortion: row.farmlandTaxablePortion! - paidTax },
      { giftDate: row.giftDate, donor: row.donor, doneeRelation: row.doneeRelation, isHeir: true, giftAmount: paidTax,
        giftTaxBase: row.giftTaxBase, computedTax: row.computedTax, giftTaxPaid: 0 } as PriorGift,
    ];
    const r2 = rec("R2", gift("2022-05-10", [cash(1 * EOK)], { priorGifts: rows }));
    const found = lookup([f, r2], "2024-03-01").candidates.find((c) => c.calculationId === "R2")!;
    expect(row.farmlandTaxablePortion).toBeLessThan(row.giftAmount);
    expect(found.staleFarmlandRound).toBeFalsy();
  });

  it("상속 모드 — 새 2회차의 앞 행(가액 = 순액 + 대납액)에서도 직전 감정평가수수료를 옮긴다", () => {
    const apt = (v: number, id: string): EstateItem => ({ id, category: "real_estate_apartment", name: id, appraisedValue: v }) as EstateItem;
    const fee = (amount: number) => ({ appraisalRealEstateFee: String(amount) }) as Partial<FormState>;
    const a = rec("A", paid("2018-05-10", [apt(3 * EOK, "a")], fee(3_000_000)));
    const b = rec("B", paid("2020-05-10", [apt(2 * EOK, "b")], { priorGifts: load([a], "2020-05-10"), ...fee(2_000_000) }));
    const rowB = filterInheritancePriorGiftCandidates([a, b], "2026-03-01", [])
      .candidates.filter((c) => c.calculationId === "B")
      .flatMap((c) => candidateToPriorGifts(c, { forInheritance: true }))[0];
    expect([rowB.giftAppraisalFee, rowB.giftPriorAppraisalFee]).toEqual([2_000_000, 2_000_000]);
  });
});

describe("대납한 감면 농지 회차", () => {
  const farm = { id: "f", category: "real_estate_land", name: "논", marketValue: 10 * EOK, isFarmlandGiftReduction: true } as EstateItem;
  const round = rec("F", paid("2021-05-10", [farm]));

  it("과세부분 ㉯에도 대납액을 더한다 — ⑧·⑫ 통과", () => {
    const [candidate] = lookup([round], "2024-03-01").candidates;
    const [row] = load([round], "2024-03-01");
    expect(row.farmlandTaxablePortion).toBe(candidate.farmland!.taxablePortion + candidate.donorPaidTax!);
    run(gift("2024-03-01", [cash(1 * EOK)], { priorGifts: [row] }));
  });
});
