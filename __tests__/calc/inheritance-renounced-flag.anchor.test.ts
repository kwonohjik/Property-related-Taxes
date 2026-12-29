/**
 * A4 — 「상속포기」를 `isHeir`로 적을 수 없는 상속인(손자녀 수유자·4촌·대습상속인)의 포기(`Heir.renounced`).
 * 대습 그룹 일부가 포기하면 같은 그룹이 나눠 받는다(사용자 결정 2026-12-29, 직접 판례 없음 — 확인 필요).
 */
import { describe, expect, it } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { computeLegalShares, nextRankHeirIds, statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const person = (id: string, relation: Heir["relation"], extra: Partial<Heir> = {}): Heir => ({
  id,
  relation,
  name: id,
  birthDate: "1980-01-01",
  gender: "male",
  ...extra,
});
const grandchild = (id: string, extra: Partial<Heir> = {}) =>
  person(id, "legatee", { isGenerationSkipBeneficiary: true, birthDate: "2000-01-01", ...extra });
const sub = (id: string, extra: Partial<Heir> = {}) =>
  person(id, "other", {
    isHeir: false,
    substituteGroupId: "g1",
    substituteForRelation: "child",
    substituteRole: "descendant",
    ...extra,
  });
const SPOUSE = person("s", "spouse", { gender: "female" });
const OUT = { isHeir: false } as const; // 배우자·자녀·직계존속·형제자매의 포기
const GONE = { renounced: true } as const;

const shares = (heirs: Heir[]) => {
  const { shares: s, denominator } = computeLegalShares(heirs);
  return Object.fromEntries(s.map((x) => [x.heirId, `${x.numerator}/${denominator}`]));
};
const inputOf = (heirs: Heir[]): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: "2025-06-01",
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    preGiftsWithin10Years: [],
    estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue: 3_000_000_000 }],
    heirs,
    deductionInput: { heirs },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
  }) as unknown as InheritanceTaxInput;

describe("손자녀 전원 포기 → 직계존속", () => {
  const heirs = [person("c1", "child", OUT), person("c2", "child", OUT), grandchild("g1", GONE), grandchild("g2", GONE), person("p", "lineal_ascendant", { birthDate: "1950-01-01" })];

  it("직계존속이 상속하고, 그 재산은 §24 2호로 한도에서 빠진다", () => {
    expect(shares(heirs)).toEqual({ p: "1/1" });
    expect([...nextRankHeirIds(heirs)]).toEqual(["p"]);
    const r = calcInheritanceTax(inputOf(heirs));
    expect(r.deductionDetail.deductionLimitDetail?.heirWaiverAmount).toBeGreaterThan(2_900_000_000);
    expect(r.finalTax).toBe(1_006_860_000); // 카드를 모두 지우고 계산하면 812,860,000(2호 누락)
  });

  it("포기한 손자녀·자녀도 상속세법의 상속인이다(§2 4호)", () => {
    expect([...statutoryHeirIds(heirs)].sort()).toEqual(["c1", "c2", "g1", "g2", "p"]);
  });

  it("손자녀 한 명만 포기하면 남은 손자녀가 받는다", () => {
    expect(shares([heirs[0], heirs[1], grandchild("g1", GONE), grandchild("g2"), heirs[4]])).toEqual({ g2: "1/1" });
  });

  it("배우자가 있으면 손자녀의 포기와 관계없이 배우자 단독", () => {
    expect(shares([SPOUSE, ...heirs])).toEqual({ s: "1/1" });
  });
});

describe("대습상속인의 포기", () => {
  const child = person("a", "child");

  it("일부 포기 — 같은 대습 그룹이 나눠 받는다(배우자 3/7 · 자녀 2/7 · 대습 2/7)", () => {
    expect(shares([SPOUSE, child, sub("b1", GONE), sub("b2")])).toEqual({ s: "3/7", a: "2/7", b2: "2/7" });
  });

  it("그룹 전원 포기 — 그 몫은 다른 상속인에게, 배우자공제의 법정상속분은 포기 전 지분(§19①1호)", () => {
    const heirs = [SPOUSE, child, sub("b1", GONE), sub("b2", GONE)];
    expect(shares(heirs)).toEqual({ s: "3/5", a: "2/5" });
    expect([...statutoryHeirIds(heirs)].sort()).toEqual(["a", "b1", "b2", "s"]);
    // 카드를 지우면 배우자공제 1,800,000,000(3/5) — 포기는 3/7 기준
    expect(calcInheritanceTax(inputOf(heirs)).finalTax).toBe(314_002_857);
  });

  it("자녀·대습 모두 포기 + 배우자 → 배우자 단독, 배우자 없으면 직계존속", () => {
    const all = [person("a", "child", OUT), sub("b1", GONE)];
    expect(shares([SPOUSE, ...all])).toEqual({ s: "1/1" });
    expect(shares([...all, person("p", "lineal_ascendant")])).toEqual({ p: "1/1" });
  });
});

describe("4촌(「기타」 상속인)의 포기", () => {
  const cousin = (id: string, extra: Partial<Heir> = {}) => person(id, "other", { isHeir: true, ...extra });

  it("남은 4촌이 받는다", () => {
    expect(shares([cousin("x", GONE), cousin("y")])).toEqual({ y: "1/1" });
    expect([...statutoryHeirIds([cousin("x", GONE), cousin("y")])].sort()).toEqual(["x", "y"]);
  });

  it("비상속인(며느리·사위, isHeir=false)에 남은 값은 포기로 읽지 않는다", () => {
    expect([...statutoryHeirIds([person("a", "child"), person("d", "other", { isHeir: false, ...GONE })])]).toEqual(["a"]);
  });
});

it("⑫는 포기 표시를 지우지 않는다", () => {
  const parsed = inheritanceTaxInputSchema.parse(inputOf([person("a", "child"), sub("b1", GONE), sub("b2")]));
  expect(parsed.heirs.find((h) => h.id === "b1")).toMatchObject({ renounced: true });
});
