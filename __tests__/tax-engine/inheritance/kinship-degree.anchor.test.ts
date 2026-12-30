/**
 * 민법 §1000② 「동순위의 상속인이 수인인 때에는 최근친을 선순위로」 — 직계존속·4촌 이내 방계의 촌수(`Heir.kinshipDegree`).
 * 종전에는 촌수를 몰라 부모와 조부모를 균분했다(30억 배우자+모+조모 결정세액 314,002,857 대 144,045,000).
 * 배우자가 상속하고 가까운 촌수의 직계존속이 모두 포기하면 다음 촌수로 넘어가지 않는다(§1043 · 2020그42 취지, 사용자 결정).
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ allowed: true }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { nonPayerAllocationIssues } from "@/lib/calc/inheritance-required-inputs";
import { deriveBeneficiaryTypeFromHeir } from "@/lib/calc/prior-gift-donee-derive";
import { deriveIsHeirFromHeir } from "@/lib/calc/prior-gift-donee-derive";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcPersonalDeductions } from "@/lib/tax-engine/deductions/personal-deduction-calc";
import { computeLegalShares } from "@/lib/tax-engine/inheritance-legal-share";
import { heirsAsIfNotRenounced } from "@/lib/tax-engine/inheritance-legal-share";
import { kinshipDegreeMissingIssue } from "@/lib/tax-engine/inheritance-legal-share";
import { nextRankHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { ASCENDANT_RENOUNCE_SPOUSE_SOLE_NOTICE } from "@/lib/tax-engine/deductions/renunciation-notices";
import type { Heir, HeirAllocation, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2025-06-01";
type Degree = NonNullable<Heir["kinshipDegree"]>;
const S: Heir = { id: "s", relation: "spouse", name: "배우자", birthDate: "1960-05-05", gender: "female" };
const asc = (id: string, kinshipDegree: Degree | undefined, over: Partial<Heir> = {}): Heir => ({
  id,
  name: id,
  relation: "lineal_ascendant",
  birthDate: "1940-02-02",
  gender: "female",
  kinshipDegree,
  ...over,
});
const M = asc("m", 1, { name: "모", birthDate: "1942-03-03" });
const F = asc("f", 1, { name: "부", birthDate: "1938-04-04", gender: "male" });
const G = asc("g", 2, { name: "조모", birthDate: "1940-02-02" });
const other = (id: string, kinshipDegree: Degree | undefined, over: Partial<Heir> = {}): Heir => ({
  id,
  name: id,
  relation: "other",
  birthDate: "1970-07-07",
  gender: "male",
  kinshipDegree,
  ...over,
});
const C3 = other("c3", 3);
const C4 = other("c4", 4, { birthDate: "1972-08-08" });
const CHILD: Heir = { id: "a", relation: "child", name: "자녀", birthDate: "1990-03-03", gender: "male" };

const inputOf = (heirs: Heir[], marketValue = 3_000_000_000, heirAllocations?: HeirAllocation[]): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: DEATH,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    preGiftsWithin10Years: [],
    estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue, heirAllocations }],
    heirs,
    deductionInput: { heirs },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
  }) as unknown as InheritanceTaxInput;

/** 지분을 「id:분자/분모」로 */
const sharesOf = (heirs: Heir[]) => {
  const { shares, denominator } = computeLegalShares(heirs);
  return shares.map((s) => `${s.heirId}:${s.numerator}/${denominator}`).sort();
};
const taxOf = (heirs: Heir[], marketValue?: number) => calcInheritanceTax(inputOf(heirs, marketValue)).finalTax;
const stepOf = (heirs: Heir[]) => collectStepErrors(0, { ...INITIAL_FORM, deathDate: DEATH, heirs });
const zodOf = (heirs: Heir[]) => {
  const parsed = inheritanceTaxInputSchema.safeParse(inputOf(heirs));
  return parsed.success ? [] : parsed.error.issues;
};
/** ⑧·1단계 진행·⑫ 세 곳이 같은 문구로 막는다 */
const expectBlocked = (heirs: Heir[]) => {
  const message = kinshipDegreeMissingIssue(heirs);
  expect(message).toContain("「촌수」");
  expect(validateInheritanceTaxInput(inputOf(heirs))).toBe(message);
  expect(stepOf(heirs)).toContain(message);
  expect(zodOf(heirs).map((i) => i.message)).toContain(message);
};
const expectNoDegreeIssue = (heirs: Heir[]) => {
  expect(kinshipDegreeMissingIssue(heirs)).toBeNull();
  expect([validateInheritanceTaxInput(inputOf(heirs)) ?? "", ...stepOf(heirs)].join()).not.toContain("「촌수」");
  expect(zodOf(heirs).map((i) => i.message).join()).not.toContain("「촌수」");
};

describe("직계존속 — 최근친 선순위", () => {
  it("T1 배우자+모(1)+조모(2) — 조모는 상속인이 아니다", () => {
    const heirs = [S, M, G];
    expect(sharesOf(heirs)).toEqual(["m:2/5", "s:3/5"]);
    expect(statutoryHeirIds(heirs).has("g")).toBe(false);
    expect(validateInheritanceTaxInput(inputOf(heirs))).toBeNull();
    expect(taxOf(heirs)).toBe(144_045_000);
  });

  it("T2 모·부(1) + 조모(2) → 1촌만 균분", () => expect(sharesOf([M, F, G])).toEqual(["f:1/2", "m:1/2"]));

  it("T3 조부모 2명 → 균분", () => expect(sharesOf([G, { ...G, id: "g2" }])).toEqual(["g2:1/2", "g:1/2"]));

  it("T4 1촌 전원 포기(배우자 없음) → 2촌 · §24 2호", () => {
    const heirs = [{ ...M, isHeir: false }, G];
    expect(sharesOf(heirs)).toEqual(["g:1/1"]);
    expect([...nextRankHeirIds(heirs)]).toEqual(["g"]);
    expect(taxOf(heirs)).toBe(1_006_860_000);
  });

  it("T5 배우자 + 1촌 전원 포기 → 배우자 단독 · 「확인 필요」 고지 1건", () => {
    const heirs = [S, { ...M, isHeir: false }, G];
    expect(sharesOf(heirs)).toEqual(["s:1/1"]);
    expect([...statutoryHeirIds(heirs)].sort()).toEqual(["m", "s"]);
    const result = calcInheritanceTax(inputOf(heirs));
    expect(result.finalTax).toBe(144_045_000);
    expect(result.warnings.filter((w) => w === ASCENDANT_RENOUNCE_SPOUSE_SOLE_NOTICE)).toHaveLength(1);
  });

  it("T5-b 직계존속 포기가 없으면 그 고지는 없다", () => {
    for (const heirs of [[S, M, G], [S], [{ ...M, isHeir: false }, G]])
      expect(calcInheritanceTax(inputOf(heirs)).warnings).not.toContain(ASCENDANT_RENOUNCE_SPOUSE_SOLE_NOTICE);
  });

  it("T6 배우자·모 모두 포기 → 조모", () =>
    expect(sharesOf([{ ...S, isHeir: false }, { ...M, isHeir: false }, G])).toEqual(["g:1/1"]));

  it("T7 모만 포기 → 배우자+부. 포기가 없었다면의 지분에도 조모는 없다", () => {
    const heirs = [S, { ...M, isHeir: false }, F, G];
    expect(sharesOf(heirs)).toEqual(["f:2/5", "s:3/5"]);
    expect(sharesOf(heirsAsIfNotRenounced(heirs))).toEqual(["f:2/7", "m:2/7", "s:3/7"]);
  });

  it("T18 대습 경로(자녀 대습 전원 포기)에서도 1촌만", () => {
    const sub = other("sub", undefined, {
      substituteGroupId: "subst-1",
      substituteForRelation: "child",
      substituteRole: "descendant",
      renounced: true,
    });
    expect(sharesOf([sub, M, G])).toEqual(["m:1/1"]);
  });

  it("T19 상속인이 아닌 조모는 연로자공제가 없고, 동거가족이면 5,000만원", () => {
    expect(calcPersonalDeductions([M, G], DEATH).detail.elderDeduction).toBe(50_000_000);
    expect(calcPersonalDeductions([{ ...M, birthDate: "1970-01-01" }, G], DEATH).detail.elderDeduction).toBe(0);
    const dependents = [{ id: "g", relation: "lineal_ascendant" as const, birthDate: "1940-02-02" }];
    expect(
      calcPersonalDeductions([{ ...M, birthDate: "1970-01-01" }], DEATH, dependents).detail.elderDeduction,
    ).toBe(50_000_000);
  });

  it("T20 조모 사전증여는 5년(비상속인) — 1촌으로 고치면 상속인", () => {
    expect(deriveIsHeirFromHeir(G, [M, G])).toBe(false);
    expect(deriveBeneficiaryTypeFromHeir(G, [M, G])).toBe("legatee");
    const fixed = { ...G, kinshipDegree: 1 as const };
    expect(deriveIsHeirFromHeir(fixed, [M, fixed])).toBe(true);
  });

  it("T21 조모에게 협의분할하면 배분 차단", () => {
    const issues = nonPayerAllocationIssues(inputOf([M, G], 3_000_000_000, [{ heirId: "g", amount: 1_000_000_000 }]));
    expect(issues).toHaveLength(1);
  });
});

describe("4촌 이내 방계(「기타」 상속인)", () => {
  it("T8 3촌+4촌 → 3촌 단독", () => {
    expect(sharesOf([C3, C4])).toEqual(["c3:1/1"]);
    expect([...statutoryHeirIds([C3, C4])]).toEqual(["c3"]);
    expect(taxOf([C3, C4], 1_000_000_000)).toBe(86_330_000);
  });

  it("T9 3촌 전원 포기 → 4촌 · §24 2호", () => {
    const heirs = [{ ...C3, renounced: true, isHeir: true }, C4];
    expect(sharesOf(heirs)).toEqual(["c4:1/1"]);
    expect([...nextRankHeirIds(heirs)]).toEqual(["c4"]);
    expect(taxOf(heirs, 1_000_000_000)).toBe(231_345_000);
  });

  it("T10 배우자가 있으면 방계는 상속인이 아니고 촌수를 묻지 않는다", () => {
    expect(sharesOf([S, C3, C4])).toEqual(["s:1/1"]);
    expectNoDegreeIssue([S, { ...C3, kinshipDegree: undefined }, { ...C4, kinshipDegree: undefined }]);
  });
});

describe("촌수 미입력 — 결과가 달라질 수 있을 때만 차단", () => {
  const noDegree = (h: Heir): Heir => ({ ...h, kinshipDegree: undefined });

  it("T11 배우자+모+조모 미입력 → 세 곳이 차단. 엔진은 종전 균분", () => {
    const heirs = [S, noDegree(M), noDegree(G)];
    expectBlocked(heirs);
    expect(sharesOf(heirs)).toEqual(["g:2/7", "m:2/7", "s:3/7"]);
  });

  it("T12 직계존속 1장 — 묻지 않는다", () => expectNoDegreeIssue([S, noDegree(M)]));
  it("T13 일부만 미입력 → 차단", () => expectBlocked([M, noDegree(G)]));
  it("T14 자녀가 상속하면 묻지 않는다", () => expectNoDegreeIssue([CHILD, noDegree(M), noDegree(G)]));

  it("T15 형제자매가 상속하면 묻지 않고, 형제자매가 포기하면 묻는다", () => {
    const sibling: Heir = { id: "b", relation: "sibling", name: "형", birthDate: "1965-01-01", gender: "male" };
    expectNoDegreeIssue([sibling, noDegree(C3), noDegree(C4)]);
    expectBlocked([{ ...sibling, isHeir: false }, noDegree(C3), noDegree(C4)]);
  });

  it("T16 배우자+모(포기)+조모 미입력 → 차단", () => expectBlocked([S, noDegree({ ...M, isHeir: false }), noDegree(G)]));

  it("T17 며느리·사위(비상속인 기타) 2장 — 묻지 않는다", () =>
    expectNoDegreeIssue([CHILD, noDegree({ ...C3, isHeir: false }), noDegree({ ...C4, isHeir: false })]));
});

describe("⑫ → ⑭ → 엔진", () => {
  it("T22 route가 kinshipDegree를 엔진까지 넘긴다(strip 방지)", async () => {
    const res = await POST(
      new NextRequest("http://localhost/api/calc/inheritance", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(inputOf([S, M, G])),
      }),
    );
    const json = await res.json();
    expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
    expect(json.result.finalTax).toBe(144_045_000);
  });
});
