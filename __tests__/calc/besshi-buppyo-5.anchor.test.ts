/**
 * 별지 제9호서식 부표 5 「영리법인 상속세 면제 및 납부 명세서」 데이터 anchor.
 * 설계: docs/02-design/features/inheritance-buppyo-1-5.ui.design.md §1.3 · §2.6 · §4.1(A9·A10)
 */
import { describe, it, expect } from "vitest";
import { buildBuppyo5Data } from "@/lib/calc/besshi-buppyo-5-data";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ShareholderInfo } from "@/lib/tax-engine/types/inheritance-gift.types";

const GAP: Heir = { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01", isHeir: true, residentNumber: "700101-1234567" };
const corp = (id: string, shareholders: ShareholderInfo[], over: Partial<Heir> = {}): Heir => ({
  id, relation: "corporate", name: `법인${id}`, isHeir: false, isForProfit: true, shareholders, ...over,
});
const SH: ShareholderInfo[] = [
  // ⑧·⑨는 연결된 상속인에게서 — 저장된 옛 이름·번호는 쓰지 않는다
  { id: "s-gap", relation: "heir", heirRef: "gap", name: "옛이름", residentNumber: "000000-0000000", shareRatio: 0.4 },
  { id: "s-eul", relation: "lineal_descendant_of_heir", name: "을", shareRatio: 0.3 },
];
const land = (id: string, value: number, heirId: string): EstateItem => ({
  id, category: "real_estate_land", name: `토지${id}`, marketValue: value, heirAllocations: [{ heirId, amount: value }],
});

function calc(deathDate: string, heirs: Heir[], estateItems: EstateItem[], gifts: PriorGift[] = []) {
  return calcInheritanceTax({
    decedentType: "resident", deathDate, estateItems, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: gifts, heirs, deductionInput: { heirs, deathDate }, creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput);
}

/** 별지9호 영리법인 블록 · ㊱ */
function form9Corporate(result: InheritanceTaxResult, heirs: Heir[]) {
  const data = buildFilingForm9Data(result, heirs, result.appliedLawDate);
  const rows = data.rightRows;
  const at = rows.findIndex((r) => r.number === "㊱");
  return { value: rows[at - 2].amount, exempted: rows[at - 1].amount, payment: rows[at].amount };
}

const sum = <T,>(list: T[], f: (x: T) => number) => list.reduce((s, x) => s + f(x), 0);

describe("부표 5 — 교재 사례(토지 5억 전부 유증 · 주주 40%·30%)", () => {
  const heirs = [
    GAP,
    corp("daehan", SH, { name: "(주)대한", businessRegistrationNumber: "123-45-67890", businessAddress: "서울특별시 강남구" }),
  ];
  const result = calc("2026-06-01", heirs, [land("e1", 500_000_000, "daehan")]);
  const data = buildBuppyo5Data(result, heirs)!;

  it("가. ①~⑥ — 엔진 값 그대로", () => {
    expect(data.sheets).toHaveLength(1);
    expect(data.sheets[0]).toMatchObject({
      name: "(주)대한", bizNo: "123-45-67890", address: "서울특별시 강남구",
      value: 500_000_000, exempted: 89_000_000, tenPercent: 50_000_000,
    });
  });

  it("나. ⑦~⑪ — 연결 상속인의 이름·번호, 지분율, 납부세액, 계", () => {
    expect(data.sheets[0].rows).toEqual([
      { shareholderId: "s-gap", relation: "상속인", name: "갑", residentNumber: "700101-1234567", ratioText: "40%", payment: 15_600_000 },
      { shareholderId: "s-eul", relation: "상속인의 직계비속", name: "을", residentNumber: "", ratioText: "30%", payment: 11_700_000 },
    ]);
    expect(data.sheets[0].ratioTotalText).toBe("70%");
    expect(data.sheets[0].paymentTotal).toBe(27_300_000);
  });

  it("A9 · 별지9호 영리법인 블록·㊱과 같다", () => {
    expect(form9Corporate(result, heirs)).toEqual({ value: 500_000_000, exempted: 89_000_000, payment: 27_300_000 });
  });

  it("주석 없음 — 채워진 사례", () => {
    expect(data.notes).toEqual([]);
  });
});

describe("부표 5 — 영리법인 2곳 + 사전증여만 있는 법인 1곳", () => {
  const heirs = [
    GAP,
    corp("a", [{ id: "a1", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.33333 }]),
    corp("b", [
      { id: "b1", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.1 },
      { id: "b2", relation: "heir_spouse", name: "병", shareRatio: 0.2 },
    ]),
    corp("g", SH),
  ];
  const gift: PriorGift = {
    id: "g1", giftDate: "2024-03-10", isHeir: false, giftAmount: 200_000_000, giftTaxPaid: 0, doneeId: "g",
    beneficiaryType: "corporate", corporateGiftComputedTax: 30_000_000,
  } as PriorGift;
  const result = calc(
    "2026-03-10",
    heirs,
    [land("e1", 1_000_000_000, "a"), land("e2", 500_000_000, "b"), land("e3", 1_500_000_000, "gap")],
    [gift],
  );
  const data = buildBuppyo5Data(result, heirs)!;

  it("법인마다 1장 — 사전증여만 있는 법인은 장이 없다", () => {
    expect(data.sheets.map((s) => s.corporateId)).toEqual(["a", "b"]);
    expect(result.corporateExemption!.priorGiftCreditAmount).toBeGreaterThan(0);
  });

  it("고정값 — ⑤ 법인별 면제세액과 ⑪ (손계산: (⑤−⑥)×⑩ 절사)", () => {
    expect(data.sheets.map((s) => [s.exempted, s.tenPercent, s.paymentTotal])).toEqual([
      [296_494_157, 100_000_000, 65_497_397],
      [148_247_078, 50_000_000, 29_474_122],
    ]);
  });

  it("A9 · 장 합계 = 별지9호 유증 등 재산가액·면제세액·㊱", () => {
    const form9 = form9Corporate(result, heirs);
    expect(sum(data.sheets, (s) => s.value)).toBe(1_500_000_000);
    expect(form9.value).toBe(1_500_000_000);
    expect(sum(data.sheets, (s) => s.exempted)).toBe(form9.exempted);
    expect(sum(data.sheets, (s) => s.paymentTotal)).toBe(form9.payment);
    expect(form9.payment).toBeGreaterThan(0);
  });

  it("A10 · ⑥ = floor(④×10%) · ⑪ = floor(max(0, ⑤−⑥)×⑩)", () => {
    for (const s of data.sheets) {
      expect(s.tenPercent).toBe(Math.floor(s.value / 10));
      const base = Math.max(0, s.exempted - s.tenPercent);
      const ratios = { a1: 33_333, b1: 10_000, b2: 20_000 } as Record<string, number>;
      for (const r of s.rows) {
        expect(r.payment).toBe(Number((BigInt(base) * BigInt(ratios[r.shareholderId])) / BigInt(100_000)));
      }
    }
  });

  it("지분율은 입력 자릿수 그대로 · 0.1+0.2 합은 30%", () => {
    expect(data.sheets[0].rows[0].ratioText).toBe("33.333%");
    expect(data.sheets[0].ratioTotalText).toBe("33.333%");
    expect(data.sheets[1].ratioTotalText).toBe("30%");
  });

  it("상속인의 배우자 주주 → ⑦ 구분과 서식 작성방법의 차이를 주석", () => {
    expect(data.sheets[1].rows[1].relation).toBe("상속인의 배우자");
    expect(data.notes.some((n) => n.includes("작성방법 4"))).toBe(true);
  });
});

describe("부표 5 — 빈 칸·주석·장 없음", () => {
  const items = [land("e1", 500_000_000, "d")];

  it("주주 0명 — 값은 빈칸, 미입력 주석", () => {
    const heirs = [GAP, corp("d", [], { name: "" })];
    const data = buildBuppyo5Data(calc("2026-06-01", heirs, items), heirs)!;
    expect(data.sheets[0]).toMatchObject({ name: "", bizNo: "", address: "", rows: [], ratioTotalText: "", paymentTotal: 0 });
    expect(data.notes.join()).toContain("주주를 입력하지 않아");
  });

  it("2013.12.31. 이전 개시 — 납부의무 없음 주석", () => {
    const heirs = [GAP, corp("d", [])];
    const data = buildBuppyo5Data(calc("2013-06-01", heirs, items), heirs)!;
    expect(data.notes.join()).toContain("납부의무가 없어");
    expect(data.notes.join()).not.toContain("입력하지 않아");
  });

  it("계산식 적용 전 기간(2014.1.1.~2.20.) — 확인 필요 주석", () => {
    const heirs = [GAP, corp("d", SH)];
    const data = buildBuppyo5Data(calc("2014-02-01", heirs, items), heirs)!;
    expect(data.notes.join()).toContain("확인 필요");
  });

  it("부담부 유증 — ④ 총액 주석", () => {
    const heirs = [GAP, corp("d", SH)];
    const result = calcInheritanceTax({
      decedentType: "resident", deathDate: "2026-06-01", estateItems: items, funeralExpense: 0,
      funeralIncludesBongan: false, debts: 100_000_000, preGiftsWithin10Years: [], heirs,
      debtItems: [{ id: "x", category: "personal", name: "빌린 돈", amount: 100_000_000, heirAllocations: [{ heirId: "d", amount: 100_000_000 }] }],
      deductionInput: { heirs, deathDate: "2026-06-01" }, creditInput: { isFiledOnTime: true },
    } as unknown as InheritanceTaxInput);
    expect(result.heirAllocationResult!.perHeir["d"].debtShare).toBeGreaterThan(0);
    const data = buildBuppyo5Data(result, heirs)!;
    expect(data.sheets[0].value).toBe(500_000_000);
    expect(data.notes.join()).toContain("총액");
  });

  it("유증 영리법인이 없으면 null (사전증여만 · 영리법인 없음)", () => {
    const heirs = [GAP];
    expect(buildBuppyo5Data(calc("2026-06-01", heirs, [land("e1", 500_000_000, "gap")]), heirs)).toBeNull();
  });
});
