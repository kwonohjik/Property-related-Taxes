/**
 * 상속세 사전증여 §53 — 증여 당시 미성년 여부를 행마다 그 증여일로 정한다 (사용자 결정 2026-12-16, 한계 3).
 *
 * 근거: 상증법 §53 2호 단서 「미성년자가 직계존속으로부터 증여를 받은 경우에는 2천만원」 · 서일46014-10069(2001.9.3.) 「증여일 현재」 ·
 * 재산상속46014-1664(1999.9.10.) 미성년 때 1,500만원 공제받은 뒤 성년이 되어 받은 증여의 「추가된 증여재산공제 1천5백만원」
 * (= 성년 한도 − 이미 공제받은 금액, 직계존속 성년·미성년은 같은 호).
 *
 * 결함: 화면 자동 기납부(`autoComputePriorGiftTaxInList`)는 자동 행을 항상 성년으로, 엔진(`derivePriorGiftTaxBase`)은 입력 순서상 첫
 * 자동 행의 미성년 여부 하나를 같은 수증자 행 전체에 썼다 — 미성년 수증자에서 화면이 과소(엔진과 불일치), 미성년 → 성년 혼합에서
 * 엔진 과세표준이 입력 순서에 따라 갈렸다(P3 날짜순 [0, 4,500만] · 역순 [1,500만, 0]).
 */
import { describe, it, expect } from "vitest";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { INITIAL_FORM, pruneOrphanHeirReferences, type FormState } from "@/components/calc/inheritance/shared";
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const child = (birthDate?: string): Heir => ({ id: "c1", name: "자녀", relation: "child", ...(birthDate ? { birthDate } : {}) });

const row = (giftDate: string, giftAmount: number, giftTaxPaid = 0, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  giftAmount,
  giftTaxPaid,
  isHeir: true,
  doneeId: "c1",
  beneficiaryType: "heir",
  doneeRelation: "lineal_descendant",
  ...over,
});
const bases = (gifts: PriorGift[], heirs: Heir[]) => derivePriorGiftTaxBase(gifts, heirs).map((g) => g.giftTaxBase);
const screenTaxes = (gifts: PriorGift[], heirs?: Heir[]) => gifts.map((_, i) => autoComputePriorGiftTaxInList(gifts, i, heirs));

describe("모두 미성년 — 화면도 미성년 한도(종전 성년 추정 0)", () => {
  // 2010생: 2015(5세) 2천만 → 미성년 한도 2천만 전부 · 2018(8세) 3천만 → 남은 한도 0 → 과세표준 3천만 → 3,000,000
  const g = [row("2015-03-01", 20_000_000), row("2018-03-01", 30_000_000)];

  it("생년월일: 엔진 [0, 3천만] · 화면 [0, 3,000,000]", () => {
    expect(bases(g, [child("2010-01-01")])).toEqual([0, 30_000_000]);
    expect(screenTaxes(g, [child("2010-01-01")])).toEqual([0, 3_000_000]);
  });

  it("생년월일 없이 행 미성년 표지: 같은 값", () => {
    const toggled = g.map((x) => ({ ...x, doneeWasMinorAtGift: true }));
    expect(bases(toggled, [child()])).toEqual([0, 30_000_000]);
    expect(screenTaxes(toggled, [child()])).toEqual([0, 3_000_000]);
  });

  it("단건(앞 회차 없음) 2018 3천만: 과세표준 1천만 · 화면 1,000,000", () => {
    const one = [row("2018-03-01", 30_000_000)];
    expect(bases(one, [child("2010-01-01")])).toEqual([10_000_000]);
    expect(screenTaxes(one, [child("2010-01-01")])).toEqual([1_000_000]);
  });

  it("수증자 미지정 행 + 미성년 표지: 엔진 1천만 · 화면 1,000,000", () => {
    const orphan = [row("2018-03-01", 30_000_000, 0, { doneeId: undefined, doneeWasMinorAtGift: true })];
    expect(bases(orphan, [child()])).toEqual([10_000_000]);
    expect(screenTaxes(orphan, [child()])).toEqual([1_000_000]);
  });

  it("§53의2와 겹침 — 2006생 2024(18세) 1.5억 + 혼인 1억: 1.5억 − 미성년 2천만 − 1억 = 3천만 → 3,000,000", () => {
    const mb = [row("2024-06-01", 150_000_000, 0, { marriageBirthDeduction: 100_000_000 })];
    expect(bases(mb, [child("2006-01-01")])).toEqual([30_000_000]);
    expect(screenTaxes(mb, [child("2006-01-01")])).toEqual([3_000_000]);
  });
});

describe("미성년 → 성년 혼합 — 성년 회차 한도 = 성년 한도 − 이미 공제받은 금액(재산상속46014-1664), 입력 순서 무관", () => {
  it("2000생: 2015(15세) 1,500만 · 2020(20세) 5천만 → 공제 [1,500만, 3,500만] → 과세표준 [0, 1,500만] · 화면 1,500,000", () => {
    const g = [row("2015-03-01", 15_000_000), row("2020-03-01", 50_000_000)];
    const heirs = [child("2000-01-01")];
    expect(bases(g, heirs)).toEqual([0, 15_000_000]); // 종전 [0, 45,000,000](첫 행 미성년 관계를 2020분에도)
    expect(bases([g[1], g[0]], heirs)).toEqual([15_000_000, 0]);
    expect(screenTaxes(g, heirs)).toEqual([0, 1_500_000]);
    expect(screenTaxes([g[1], g[0]], heirs)).toEqual([1_500_000, 0]);
  });

  it("2003생: 2018(15세) 3천만 · 2023(20세) 5천만 → 공제 [2천만, 3천만] → 과세표준 [1천만, 2천만] · 화면 2023분 3,000,000 − 1,000,000", () => {
    const g = [row("2018-03-01", 30_000_000, 1_000_000), row("2023-03-01", 50_000_000)];
    const heirs = [child("2003-01-01")];
    expect(bases(g, heirs)).toEqual([10_000_000, 20_000_000]); // 종전 날짜순 [1천만, 5천만] · 역순 [3천만, 0]
    expect(bases([g[1], g[0]], heirs)).toEqual([20_000_000, 10_000_000]);
    // 2023분: 합산 과세표준 3천만 → 3,000,000 − Min(기납부 1,000,000, 3,000,000 × 1천만/3천만) = 2,000,000
    expect(screenTaxes(g, heirs)).toEqual([1_000_000, 2_000_000]);
  });

  it("대조군 — 모두 성년(1990생): 종전과 같다 [0, 2천만] · 화면 2,000,000", () => {
    const g = [row("2015-03-01", 30_000_000), row("2020-03-01", 40_000_000)];
    expect(bases(g, [child("1990-01-01")])).toEqual([0, 20_000_000]);
    expect(screenTaxes(g, [child("1990-01-01")])).toEqual([0, 2_000_000]);
  });
});

describe("상속인 생년월일만 바꿔도 자동 기납부를 다시 계산한다(상속인 편집 경로)", () => {
  const ADULT = child("1980-01-01");
  const MINOR = child("2010-01-01");
  const g = [
    row("2015-03-01", 20_000_000, 0, { priorGiftTaxSource: "auto" }),
    row("2018-03-01", 30_000_000, 0, { priorGiftTaxSource: "auto" }), // 성년이면 공제 [2천만, 3천만] → 0
  ];
  const form = (gifts: PriorGift[]): FormState => ({ ...INITIAL_FORM, heirs: [ADULT], priorGifts: gifts });

  it("성년 → 미성년 생년월일: 2018분 0 → 3,000,000", () => {
    const next = pruneOrphanHeirReferences({ ...form(g), heirs: [MINOR] }, [ADULT]);
    expect(next.priorGifts.map((x) => x.giftTaxPaid)).toEqual([0, 3_000_000]);
  });

  it("직접 친 값(manual)은 그대로", () => {
    const manual = [g[0], { ...g[1], giftTaxPaid: 777, priorGiftTaxSource: "manual" as const }];
    const next = pruneOrphanHeirReferences({ ...form(manual), heirs: [MINOR] }, [ADULT]);
    expect(next.priorGifts.map((x) => x.giftTaxPaid)).toEqual([0, 777]);
  });

  it("바뀌기 전 상속인을 주지 않는 복원 경로는 값을 그대로 둔다", () => {
    const next = pruneOrphanHeirReferences({ ...form(g), heirs: [MINOR] });
    expect(next.priorGifts.map((x) => x.giftTaxPaid)).toEqual([0, 0]);
  });
});
