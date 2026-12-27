/**
 * N-100 — 한 대습 그룹에 원래순위(자녀·형제자매)가 섞인 입력을 ⑧·⑫·단계 진행이 같은 술어로 막는다.
 *
 * 민법 §1001은 사망 등으로 상속인이 되지 못한 사람의 「순위에 갈음하여」 상속인이 된다 — 한 그룹은 한 사람을 갈음하므로
 * 순위가 하나다. 섞이면 활성 순위 한쪽만 몫을 받아 다른 멤버의 법정상속분이 0이 됐다(200·경고 없음).
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as INH } from "@/app/api/calc/inheritance/route";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import { substituteGroupRankMixedIssue } from "@/lib/calc/inheritance-validate-substitute";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

type Rank = Heir["substituteForRelation"];

const DEATH = "2026-06-10";
const SPOUSE: Heir = { id: "s", name: "배우자", relation: "spouse", birthDate: "1960-01-01", gender: "female" };
const CHILD: Heir = { id: "c1", name: "자녀1", relation: "child", birthDate: "1985-01-01", gender: "male" };
const member = (id: string, name: string, role: "spouse" | "descendant", rank: Rank, over: Partial<Heir> = {}): Heir => ({
  id,
  name,
  relation: "other",
  birthDate: role === "spouse" ? "1987-01-01" : "2000-01-01",
  substituteGroupId: "g1",
  substituteForRelation: rank,
  substituteRole: role,
  substituteAncestorName: "장남",
  ...over,
});
/** 배우자 + 자녀1 + 대습 그룹(며느리·손자) */
const family = (inLaw: Rank, grandson: Rank, over: Partial<Heir> = {}): Heir[] => [
  SPOUSE,
  CHILD,
  member("w", "며느리", "spouse", inLaw, over),
  member("g", "손자", "descendant", grandson, over),
];

const LAND: EstateItem = { id: "e1", category: "real_estate_land", name: "토지", marketValue: 7_000_000_000 };

const inputOf = (heirs: Heir[], estateItems: EstateItem[] = [LAND]): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: DEATH,
    estateItems,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
  }) as InheritanceTaxInput;
const formOf = (heirs: Heir[]): FormState => ({ ...INITIAL_FORM, deathDate: DEATH, heirs, estateItems: [LAND] });
const zodIssues = (input: InheritanceTaxInput) => {
  const parsed = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input)));
  return parsed.success ? [] : parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
};
async function post(body: unknown) {
  const res = await INH(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  const json = await res.json();
  return { status: res.status, json } as { status: number; json: { result: ReturnType<typeof calcInheritanceTax> } };
}

const MIXED_INLAW_SIBLING =
  "대습 그룹(故 장남)의 원래 상속순위가 섞여 있습니다 — 며느리: 사망한 형제자매, 손자: 사망한 자녀. " +
  "한 그룹은 한 사람을 갈음하므로 같아야 합니다(민법 §1001). 상속인 카드에서 순위를 맞추고, 다른 분을 갈음하면 「+ 새 대습 그룹」을 고르세요.";

describe("[N-100] substituteGroupRankMixedIssue", () => {
  it("한 그룹에 자녀·형제자매가 섞이면 문구", () => {
    expect(substituteGroupRankMixedIssue(family("sibling", "child"))).toBe(MIXED_INLAW_SIBLING);
  });

  it("성명이 없으면 그룹 번호로 부른다 · 그룹 id가 빈 문자열이어도 막는다", () => {
    const noName = family("child", "sibling", { substituteAncestorName: undefined });
    expect(substituteGroupRankMixedIssue(noName)).toContain("대습 그룹 #1의 원래 상속순위가 섞여");
    const emptyId = family("child", "sibling", { substituteGroupId: "" });
    expect(substituteGroupRankMixedIssue(emptyId)).toContain("원래 상속순위가 섞여");
  });

  it.each([
    ["전원 자녀", family("child", "child")],
    ["전원 형제자매", family("sibling", "sibling")],
    ["한 명은 순위 미선택(기존 「원래순위 선택」 문구 담당)", family("child", undefined)],
    ["서로 다른 그룹의 순위가 다른 경우", [...family("child", "child"), member("n", "조카", "descendant", "sibling", { substituteGroupId: "g2" })]],
    ["같은 그룹에서 성명만 다른 경우", [member("w", "며느리", "spouse", "child", { substituteAncestorName: "갑" }), member("g", "손자", "descendant", "child", { substituteAncestorName: "을" })]],
    ["대습이 아닌 카드", [SPOUSE, CHILD]],
  ])("통과: %s", (_title, heirs) => {
    expect(substituteGroupRankMixedIssue(heirs)).toBeNull();
  });
});

describe.each([
  ["며느리만 형제자매", "sibling", "child"],
  ["손자만 형제자매", "child", "sibling"],
] as const)("[N-100] %s — ⑧·⑫·단계 진행이 같은 문구로 막는다", (_title, inLaw, grandson) => {
  const heirs = family(inLaw, grandson);
  const message = substituteGroupRankMixedIssue(heirs);

  it("⑧ validateInheritanceTaxInput", () => {
    expect(message).not.toBeNull();
    expect(validateInheritanceTaxInput(inputOf(heirs))).toBe(message);
  });

  it("⑫ 스키마 — path heirs · route 400", async () => {
    expect(zodIssues(inputOf(heirs))).toEqual([{ path: "heirs", message }]);
    expect((await post(inputOf(heirs))).status).toBe(400);
  });

  it("1단계 진행", () => {
    expect(collectStepErrors(0, formOf(heirs))).toEqual([message]);
  });
});

describe("[N-100] 순위가 같으면 그대로 계산한다", () => {
  it("며느리·손자 모두 자녀 — ⑧·⑫·단계 진행 통과, 법정상속분 배분", async () => {
    const heirs = family("child", "child");
    expect(validateInheritanceTaxInput(inputOf(heirs))).toBeNull();
    expect(zodIssues(inputOf(heirs))).toEqual([]);
    expect(collectStepErrors(0, formOf(heirs))).toEqual([]);
    const { status, json } = await post(inputOf(heirs));
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    expect(json.result.finalTax).toBe(1_248_875_000);
    const perHeir = json.result.heirAllocationResult!.perHeir;
    expect([perHeir.s, perHeir.c1, perHeir.w, perHeir.g].map((h) => h.finalTax)).toEqual([
      535_232_143, 356_821_429, 214_092_857, 142_728_571,
    ]);
  });
});

describe("[N-100] 섞인 상태에서 0이 된 사람에게 배분 — 원인을 먼저 말한다", () => {
  const heirs = family("sibling", "child");
  const input = inputOf(heirs, [{ ...LAND, heirAllocations: [{ heirId: "w", amount: 7_000_000_000 }] }]);

  it("⑧·⑫의 첫 문구가 「수유자로 바꾸세요」가 아니라 순위 혼합 문구", () => {
    const message = substituteGroupRankMixedIssue(heirs);
    expect(validateInheritanceTaxInput(input)).toBe(message);
    expect(zodIssues(input)[0]).toEqual({ path: "heirs", message });
  });
});
