/**
 * 상증법 §69① 상속세 신고세액공제 — 총액 × 율, 원 미만 반올림 + 상속인별 ⑭ 최대잔여법 배분 anchor (RO2612 별건 1)
 *
 * 법령(KoreanLaw MCP 원문): §69① 「제67조에 따라 상속세 과세표준을 신고한 경우에는 상속세산출세액(…)에서 다음 각 호의
 *   금액을 공제한 금액의 100분의 3에 상당하는 금액을 공제한다.」 — 공제 대상은 신고 1건의 총액이다. 원 미만 끝수 처리를
 *   정한 명문 규정은 없다(국고금 관리법 §47은 과세표준·수입 단계만).
 * 교재(상속세 계산 사례, 피상속인 문00) 책 1867쪽: 「신고세액 공제금액 = 31,971,966원 = (1,507,732,198원 − 442,000,000원) × 3%」
 *   — 1,065,732,198 × 3% = 31,971,965.94를 반올림한 총액. 책 1859쪽 표 ⑭(상속인별)는 합계가 그 총액과 같다.
 * 사용자 결정(2026-12-09): 총액 × 율에서 원 미만 반올림, 상속인별 ⑭는 합계 = 총액이 되도록 최대잔여법
 *   (각자 수학적 내림 → 남는 원을 나머지 큰 순 → 과세표준 상당액(⑥) 큰 순 → 입력 순서로 1원씩).
 *
 * 수정 전(상속인별 반올림 합): 김남산 §69 8,740,799·결정세액 282,619,201(교재 282,619,200),
 *   24-3 특례 사례 §69 12,840,001·결정세액 415,159,999, 결과 breakdown 「신고세액공제」 행 ≠ creditDetail.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { allocateFilingCreditByLargestRemainder } from "@/lib/tax-engine/inheritance-allocation-filing-credit";
import { calcFilingCredit } from "@/lib/tax-engine/credits/filing-credit";
import { calcInheritanceTaxCredits } from "@/lib/tax-engine/inheritance-gift-tax-credit";
import { EXAMPLE_INPUT, HEIR_ID } from "./fixtures/comprehensive-case-pdf.fixture";
import type {
  EstateItem,
  Heir,
  HeirTaxBreakdown,
  InheritanceTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

type R = ReturnType<typeof calcInheritanceTax>;
const payers = (r: R) => Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer === true);
const sum14 = (r: R) => payers(r).reduce((s, h) => s + h.filingCredit, 0);
const sum15 = (r: R) => payers(r).reduce((s, h) => s + h.finalTax, 0);
const fc = (r: R, id: string) => r.heirAllocationResult!.perHeir[id].filingCredit;

// ── 김남산 (e2e/inheritance-textbook-taxbase-nam-san.spec.ts 입력을 엔진 입력으로 옮김 — 사전증여 증여세 0 명시)
const NS_HEIRS = [
  { id: "sp", relation: "spouse", name: "배우자", birthDate: "1951-01-01" },
  { id: "c1", relation: "child", name: "아들", birthDate: "1976-01-01" },
  { id: "c2", relation: "child", name: "딸", birthDate: "1979-01-01" },
] as Heir[];
const NS_GIFT = [
  { giftDate: "2017-06-26", isHeir: true, doneeId: "c1", doneeRelation: "lineal_descendant", giftAmount: 50_000_000, giftTaxPaid: 0 },
] as PriorGift[];
const NAM_SAN = {
  decedentType: "resident",
  deathDate: "2026-06-14",
  estateItems: [
    { id: "a", category: "real_estate_land", name: "토지A", marketValue: 500_000_000 },
    { id: "b", category: "real_estate_commercial", name: "상가A", marketValue: 200_000_000 },
    { id: "c", category: "real_estate_land", name: "토지B", marketValue: 1_380_000_000 },
  ],
  presumedItems: [{ id: "p", category: "real_estate", amountWithin1Y: 300_000_000, amountWithin2Y: 0, verifiedUseAmount: 220_000_000 }],
  funeralExpense: 25_000_000,
  funeralBonganExpense: 8_000_000,
  funeralIncludesBongan: false,
  debts: 6_600_000,
  preGiftsWithin10Years: NS_GIFT,
  heirs: NS_HEIRS,
  deductionInput: { heirs: NS_HEIRS, deathDate: "2026-06-14", spouseActualAmount: 500_000_000 },
  creditInput: { priorGifts: NS_GIFT, isFiledOnTime: true },
} as unknown as InheritanceTaxInput;

describe("김남산 교재 — 산출세액 291,360,000 × 3% = 8,740,800 → 결정세액 282,619,200", () => {
  const r = calcInheritanceTax(NAM_SAN);

  it("과세표준 1,128,400,000 · 산출세액 291,360,000", () => {
    expect(r.taxBase).toBe(1_128_400_000);
    expect(r.computedTax).toBe(291_360_000);
  });

  it("§69 8,740,800 · 결정세액 282,619,200(교재) — 수정 전 8,740,799 · 282,619,201", () => {
    expect(r.creditDetail.filingCredit).toBe(8_740_800);
    expect(r.finalTax).toBe(282_619_200);
  });

  it("상속인별 ⑭ 3,746,057 / 2,497,372 / 2,497,371 — Σ⑭ = 요약 §69, Σ⑮ = 결정세액", () => {
    // 아들·딸 ⑬ 83,245,714·⑥ 322,399,999로 같다 → 나머지·⑥ 동률 → 입력 순서(아들)가 +1
    expect(fc(r, "sp")).toBe(3_746_057);
    expect(fc(r, "c1")).toBe(2_497_372);
    expect(fc(r, "c2")).toBe(2_497_371);
    expect(sum14(r)).toBe(r.creditDetail.filingCredit);
    expect(sum15(r)).toBe(r.finalTax);
  });

  it("결과 breakdown 「신고세액공제 (3%)」 행 금액 = creditDetail.filingCredit", () => {
    const row = r.breakdown.find((s) => s.label === "신고세액공제 (3%)");
    expect(row?.amount).toBe(r.creditDetail.filingCredit);
  });
});

describe("문00 종합사례 — 책 1867 총액 31,971,966 · 책 1859 표 상속인별 ⑭", () => {
  const r = calcInheritanceTax(EXAMPLE_INPUT);

  it("§69 = round-half-up(1,065,732,198 × 3%) = 31,971,966 · 결정세액 1,033,760,232", () => {
    expect(r.creditDetail.filingCreditBase).toBe(1_065_732_198);
    expect(r.creditDetail.filingCredit).toBe(31_971_966);
    expect(r.finalTax).toBe(1_033_760_232);
  });

  it("상속인별 ⑭ 13,387,771 / 8,554,434 / 7,077,325 / 2,952,436 (책 1859 표)", () => {
    // 내림값 합 31,971,964, 남는 2원 → 나머지 .66(손녀)·.60(배우자)
    expect(fc(r, HEIR_ID.spouse)).toBe(13_387_771);
    expect(fc(r, HEIR_ID.son)).toBe(8_554_434);
    expect(fc(r, HEIR_ID.son2)).toBe(7_077_325);
    expect(fc(r, HEIR_ID.granddaughter)).toBe(2_952_436);
    expect(sum14(r)).toBe(31_971_966);
    expect(sum15(r)).toBe(r.finalTax);
  });

  it("결과 breakdown 「신고세액공제 (3%)」 행 31,971,966 = creditDetail.filingCredit — 끝수 .94라 절사면 31,971,965", () => {
    // 김남산은 끝수가 없어 반올림 방식을 가리지 못한다. creditDetail·finalTax는 reconcile이 Σ⑭로 다시 맞추므로
    // 요약 §69의 roundHalfUp 배선은 reconcile이 고치지 않는 이 행에서만 드러난다(RO2612 별건 1 리뷰).
    const row = r.breakdown.find((s) => s.label === "신고세액공제 (3%)");
    expect(row?.amount).toBe(31_971_966);
    expect(row?.amount).toBe(r.creditDetail.filingCredit);
  });
});

describe("calcInheritanceTaxCredits 요약 §69 — 배부표 없이 직접 호출해도 총액 반올림", () => {
  it("기준 1,065,732,198 × 3% = 31,971,965.94 → 31,971,966 (절사면 31,971,965)", () => {
    // 가드 불일치·배부표 없는 경로는 reconcile이 요약 §69를 덮어쓰지 않아 이 값이 그대로 결과가 된다
    const credit = calcInheritanceTaxCredits({
      creditInput: { isFiledOnTime: true },
      computedTax: 1_065_732_198,
      generationSkipSurcharge: 0,
      taxableEstateValue: 3_000_000_000,
      taxBase: 2_900_000_000,
      deathDate: "2023-03-05",
    });
    expect(credit.filingCreditBase).toBe(1_065_732_198);
    expect(credit.filingCredit).toBe(31_971_966);
    expect(credit.breakdown.find((s) => s.label === "신고세액공제 (3%)")?.amount).toBe(31_971_966);
  });
});

describe("집행기준 28-20의4-2(2009-04-01 개시, 율 10%) — §28 7,000,000 · §69 250,000 · 결정세액 2,250,000", () => {
  // §28 = 9,500,000 × 7천만 / 9,500만 = 7,000,000(⑫b 단일 반올림) · §69 = (9,500,000 − 7,000,000) × 10% = 250,000.
  //   ⑫b만 고치면 §69 상속인별 반올림 합 250,001 → 2,249,999, §69만 고치면 §28 6,999,999 → 2,250,001.
  const H = [
    { id: "sp", name: "배우자", relation: "spouse", birthDate: "1950-01-01" },
    { id: "s1", name: "장남", relation: "child", birthDate: "1975-01-01" },
    { id: "s2", name: "차남", relation: "child", birthDate: "1977-01-01" },
  ] as Heir[];
  const G = [
    { giftDate: "2008-04-01", isHeir: true, doneeId: "s1", doneeRelation: "lineal_descendant", giftAmount: 100_000_000, giftTaxPaid: 13_000_000 },
  ] as PriorGift[];
  const r = calcInheritanceTax({
    decedentType: "resident", deathDate: "2009-04-01",
    estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 1_000_000_000 }] as EstateItem[],
    heirs: H, preGiftsWithin10Years: G, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    deductionInput: { heirs: H, deathDate: "2009-04-01" }, creditInput: { priorGifts: G, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);

  it("공제와 결정세액이 둘 다 공식 사례값", () => {
    expect(r.computedTax).toBe(9_500_000);
    expect(r.creditDetail.giftTaxCredit).toBe(7_000_000);
    expect(r.creditDetail.filingCreditBase).toBe(2_500_000);
    expect(r.creditDetail.filingCredit).toBe(250_000);
    expect(r.finalTax).toBe(2_250_000);
    expect(sum14(r)).toBe(250_000);
    expect(sum15(r)).toBe(r.finalTax);
  });
});

describe("음수 ⑬ 상속인 —음수 ⑭ 유지(Σ⑬ 보존 설계), 내림은 −∞ 방향", () => {
  // special-prior-gift-24-3-exclusion 입력: 배우자 ⑬ −131,069,212 · 장남 ⑬ 559,069,212 · 요약 기준 428,000,000
  //   과세표준 2,095,000,000 · 산출 678,000,000 · 가목 2,095,000,000 − 2,500,000,000 = −405,000,000. 장남은 받은 재산 없이
  //   장례비 200만을 분담해 다목 0(사용자 결정 2026-12-25 N-06) → 가목 전부 배우자 97/97 → ⑪ 678,000,000 × −405/2,095.
  //   수정 전 배우자 −133,828,563(= 678,000,000 × −405 × 97/95 ÷ 2,095) · 장남 561,828,563.
  const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
  const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" };
  const G = [
    { giftDate: "2020-01-01", isHeir: true, doneeId: "ch", doneeRelation: "lineal_descendant", giftAmount: 3_000_000_000,
      giftTaxBase: 2_500_000_000, giftTaxPaid: 250_000_000, specialTreatmentType: "startup" },
  ] as PriorGift[];
  const r = calcInheritanceTax({
    decedentType: "resident", deathDate: "2026-01-01",
    estateItems: [{ id: "a", category: "cash", name: "현금", marketValue: 100_000_000, heirAllocations: [{ heirId: "sp", amount: 100_000_000 }] }] as EstateItem[],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: G, heirs: [SP, CH],
    deductionInput: { heirs: [SP, CH], spouseActualAmount: 100_000_000 }, creditInput: { priorGifts: G, isFiledOnTime: true },
  } as InheritanceTaxInput);

  it("§69 12,840,000 · 결정세액 415,160,000 — 수정 전 12,840,001 · 415,159,999", () => {
    expect(r.creditDetail.filingCreditBase).toBe(428_000_000);
    expect(r.creditDetail.filingCredit).toBe(12_840_000);
    expect(r.finalTax).toBe(415_160_000);
  });

  it("배우자 ⑭ −3,932,076(−3,932,076.36을 −3,932,077로 내림 + 나머지 .64가 더 커 1원) · 장남 ⑭ 16,772,076 · Σ⑭ = 요약", () => {
    expect(r.heirAllocationResult!.perHeir.sp.preFilingCreditTax).toBe(-131_069_212);
    expect(fc(r, "sp")).toBe(-3_932_076);
    expect(fc(r, "ch")).toBe(16_772_076);
    expect(sum14(r)).toBe(12_840_000);
    expect(sum15(r)).toBe(r.finalTax);
  });
});

describe("요약 §69 = round-half-up(기준 × 율) · Σ⑭ = 요약 · Σ⑮ = 결정세액 격자", () => {
  const SPOUSE = { id: "s1", relation: "spouse", name: "배우자", birthDate: "1950-01-01", isHeir: true } as Heir;
  const CHILD = { id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true } as Heir;
  const CHILD2 = { ...CHILD, id: "c2", name: "자녀2" } as Heir;
  const land = (id: string, amount: number, allocs: Array<[string, number]>) =>
    ({ id, category: "real_estate_land", name: id, marketValue: amount, heirAllocations: allocs.map(([heirId, a]) => ({ heirId, amount: a })) }) as EstateItem;
  const inp = (heirs: Heir[], items: EstateItem[], deathDate = "2026-06-01", isFiledOnTime = true) =>
    ({ decedentType: "resident", deathDate, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
      // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 자동 계산이 아니다
      preGiftsWithin10Years: [], heirs, deductionInput: { heirs, spouseActualAmount: 3_000_000_000, deathDate }, creditInput: { isFiledOnTime } }) as InheritanceTaxInput;
  const grid = (deathDate: string, isFiledOnTime = true) =>
    Array.from({ length: 40 }, (_, k) => {
      const v = 1_000_000_000 + (k + 1) * 37_123_457;
      const a = Math.floor((v * 37) / 100);
      const b = Math.floor((v * 41) / 100);
      return calcInheritanceTax(inp([SPOUSE, CHILD, CHILD2], [land("x", v, [["s1", a], ["c1", b], ["c2", v - a - b]])], deathDate, isFiledOnTime));
    });

  it.each([
    ["2026-06-01", 3],
    ["2018-06-01", 5],
    ["2017-06-01", 7],
    ["2016-06-01", 10],
  ])("%s 개시 — 율 %i퍼센트 40건 요약·배분 불변식", (deathDate, pct) => {
    for (const r of grid(deathDate)) {
      const base = r.creditDetail.filingCreditBase!;
      expect(r.creditDetail.filingCredit).toBe(Math.floor((base * pct + 50) / 100));
      expect(sum14(r)).toBe(r.creditDetail.filingCredit);
      expect(sum15(r)).toBe(r.finalTax);
      for (const h of payers(r)) {
        const lo = Math.floor((h.preFilingCreditTax * pct) / 100);
        expect(h.filingCredit - lo).toBeGreaterThanOrEqual(0);
        expect(h.filingCredit - lo).toBeLessThanOrEqual(1);
      }
    }
  });

  it("기한 내 미신고 — 전원 ⑭ 0, ⑮ = ⑬", () => {
    for (const r of grid("2026-06-01", false).slice(0, 5)) {
      expect(r.creditDetail.filingCredit).toBe(0);
      for (const h of payers(r)) {
        expect(h.filingCredit).toBe(0);
        expect(h.finalTax).toBe(h.preFilingCreditTax);
      }
    }
  });

  it("징수유예(69-1 P2) — 기준 = Σ(⑬ − 징수유예 몫), §69 6,252,391 · Σ⑭ = 요약", () => {
    const heritage = { ...land("e2", 1_000_000_000, [["c1", 1_000_000_000]]), category: "other", culturalHeritageType: "designated" } as EstateItem;
    const r = calcInheritanceTax(inp([SPOUSE, CHILD], [land("e1", 3_000_000_000, [["s1", 1_500_000_000], ["c1", 1_500_000_000]]), heritage]));
    expect(r.creditDetail.filingCredit).toBe(6_252_391);
    expect(r.finalTax).toBe(271_747_609);
    expect(sum14(r)).toBe(r.creditDetail.filingCredit);
    expect(sum15(r)).toBe(r.finalTax);
  });
});

describe("최대잔여법 단위 — 동률 규칙·나머지 0·범위", () => {
  const h = (heirId: string, pre: number, taxBaseShare: number, culturalDeferralShare?: number) =>
    ({ heirId, preFilingCreditTax: pre, taxBaseShare, filingCredit: 0, finalTax: 0, isTaxPayer: true,
      ...(culturalDeferralShare ? { culturalDeferralShare } : {}) }) as HeirTaxBreakdown;
  const run = (rows: HeirTaxBreakdown[], pct = 3, isFiledOnTime = true) => {
    const perHeir = Object.fromEntries(rows.map((r) => [r.heirId, r]));
    allocateFilingCreditByLargestRemainder({ perHeir, payerIds: rows.map((r) => r.heirId), isFiledOnTime, filingRatePct: pct });
    return perHeir;
  };

  it("②단계 — 나머지가 같으면 과세표준 상당액(⑥)이 큰 상속인이 +1(입력 순서와 반대여도)", () => {
    // 50 × 3% = 1.5 — 두 사람 나머지 50 동률, 목표 round(3.0) = 3, 내림 합 2 → 1원 남음
    const p = run([h("a", 50, 100), h("b", 50, 200)]);
    expect(p.a.filingCredit).toBe(1);
    expect(p.b.filingCredit).toBe(2);
    expect(p.b.finalTax).toBe(48);
  });

  it("③단계 — 나머지·⑥ 모두 같으면 입력 순서", () => {
    const p = run([h("a", 50, 100), h("b", 50, 100)]);
    expect(p.a.filingCredit).toBe(2);
    expect(p.b.filingCredit).toBe(1);
  });

  it("음수 ⑬은 −∞ 방향으로 내린다 — −4,014,856.89 → −4,014,857(나머지 .11), 남는 1원은 나머지 .89인 상속인에게", () => {
    // 위 통합 시료의 수정 전 값. 0 쪽 절사면 음수 상속인 −4,014,856이 된다
    const p = run([h("sp", -133_828_563, 1), h("ch", 561_828_563, 2)]);
    expect(p.sp.filingCredit).toBe(-4_014_857);
    expect(p.ch.filingCredit).toBe(16_854_857);
  });

  it("나머지 0인 상속인(⑬ = 0 포함)은 +1을 받지 않는다", () => {
    // 100 × 3% = 3(나머지 0) · 0 · 17 × 3% = 0.51 → 목표 round(3.51) = 4 → 17 쪽이 +1
    const p = run([h("a", 100, 900), h("z", 0, 800), h("b", 17, 1)]);
    expect(p.a.filingCredit).toBe(3);
    expect(p.z.filingCredit).toBe(0);
    expect(p.b.filingCredit).toBe(1);
  });

  it("징수유예 몫을 뺀 기준으로 계산하고 ⑮ = ⑬ − ⑭", () => {
    // a 기준 1,000,000 → 30,000 · b 117 → 3.51 · 목표 round(30,003.51) = 30,004
    const p = run([h("a", 1_000_050, 10, 50), h("b", 117, 1)]);
    expect(p.a.filingCredit).toBe(30_000);
    expect(p.b.filingCredit).toBe(4);
    expect(p.a.finalTax).toBe(970_050);
  });

  it.each([10, 7, 5, 3])("율 %i퍼센트 — Σ⑭ = round-half-up(Σ기준 × 율)", (pct) => {
    const rows = [h("a", 123_457, 3), h("b", 98_761, 2), h("c", 55_555, 1)];
    const total = 123_457 + 98_761 + 55_555;
    const p = run(rows, pct);
    const s = p.a.filingCredit + p.b.filingCredit + p.c.filingCredit;
    expect(s).toBe(Math.floor((total * pct + 50) / 100));
  });

  it("기한 내 신고가 아니면 전원 0", () => {
    const p = run([h("a", 1_000, 1), h("b", 2_000, 2)], 3, false);
    expect(p.a.filingCredit).toBe(0);
    expect(p.b.finalTax).toBe(2_000);
  });
});

describe("calcFilingCredit roundHalfUp — 기본은 절사(증여세 §69② 불변), 상속 경로만 반올림", () => {
  it("1,065,732,198 × 3%: 기본 31,971,965(절사) · roundHalfUp 31,971,966 · breakdown 행도 같은 값", () => {
    const base = { isFiledOnTime: true, taxBeforeFilingCredit: 1_065_732_198, referenceDate: "2023-03-05" };
    expect(calcFilingCredit(base).creditAmount).toBe(31_971_965);
    const r = calcFilingCredit({ ...base, roundHalfUp: true });
    expect(r.creditAmount).toBe(31_971_966);
    expect(r.breakdown.find((s) => s.label === "신고세액공제 (3%)")?.amount).toBe(31_971_966);
  });

  it("2017 개시 7%: 123,456,789 × 7% = 8,641,975.23 → 반올림도 8,641,975 · 0.5는 올림", () => {
    expect(calcFilingCredit({ isFiledOnTime: true, taxBeforeFilingCredit: 123_456_789, referenceDate: "2017-06-01", roundHalfUp: true }).creditAmount).toBe(8_641_975);
    expect(calcFilingCredit({ isFiledOnTime: true, taxBeforeFilingCredit: 50, referenceDate: "2026-01-01", roundHalfUp: true }).creditAmount).toBe(2);
    expect(calcFilingCredit({ isFiledOnTime: true, taxBeforeFilingCredit: 50, referenceDate: "2026-01-01" }).creditAmount).toBe(1);
  });
});
