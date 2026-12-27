/**
 * N-07 — 상속인·수유자가 아닌 사람에게 배분한 입력: Route 400, 수유자로 바꾸면 200 (사용자 결정 2026-12-25)
 *
 * 2025-03-04 개시 · 자녀 a·b · 사위 · 예금 24억(a 12억 · b 6억 · 사위 6억) · 채무 0 · 기한 내 신고.
 * 손계산(사위 = 수유자)
 *  - 과세가액 2,395,000,000 = 24억 − 장례비 최소 500만원(a·b가 법정상속분으로 250만원씩). 일괄공제 5억 → 과세표준 1,895,000,000
 *  - 산출세액 1,895,000,000 × 40% − 160,000,000 = 598,000,000 · 신고세액공제 3% → 결정세액 580,060,000
 *  - a 598,000,000 × 1,197,500,000 ÷ 2,395,000,000 = 299,000,000 → × 97% = 290,030,000
 *  - b 598,000,000 × 597,500,000 ÷ 2,395,000,000 = 149,187,891 → 신고세액공제 4,475,637 → 144,712,254
 *  - 사위 598,000,000 × 600,000,000 ÷ 2,395,000,000 = 149,812,109 → 신고세액공제 4,494,363 → 145,317,746
 *
 * 선순위 상속인의 「상속포기」(isHeir: false)를 켜면 후순위가 상속인이 되어 받은 재산만큼 세액을 진다. 5단계 「상속포기 후순위 상속」
 * 금액(§24 2호)만 넣어서는 풀리지 않는다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/inheritance/route";
import { changeHeirRelation } from "@/components/calc/HeirEditor";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { pruneOrphanHeirReferences } from "@/components/calc/inheritance/shared";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

const heir = (id: string, relation: Heir["relation"], over: Partial<Heir> = {}): Heir => ({
  id,
  name: id,
  relation,
  birthDate: "1975-03-03",
  gender: "male",
  ...over,
});
const A = heir("a", "child");
const B = heir("b", "child");
const SON_IN_LAW = heir("사위", "other", { isHeir: false });
const ESTATE: EstateItem[] = [
  {
    id: "e1",
    category: "cash",
    name: "예금",
    marketValue: 2_400_000_000,
    heirAllocations: [
      { heirId: "a", amount: 1_200_000_000 },
      { heirId: "b", amount: 600_000_000 },
      { heirId: "사위", amount: 600_000_000 },
    ],
  },
];
const inputOf = (heirs: Heir[], estateItems = ESTATE, heirWaiverAmount?: number): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: "2025-03-04",
    estateItems,
    funeralExpense: 0,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, heirWaiverAmount },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
  }) as unknown as InheritanceTaxInput;
const post = async (input: InheritanceTaxInput) => {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
  return { status: res.status, json: await res.json() };
};
const finalTaxes = (json: { result: ReturnType<typeof calcInheritanceTax> }) =>
  Object.fromEntries(Object.values(json.result.heirAllocationResult!.perHeir).map((h) => [h.heirId, h.finalTax]));

describe("[N-07] Route — 비상속인 배분", () => {
  it("사위(기타)에게 배분하면 400 — 경로와 문구가 ⑧과 같다", async () => {
    const input = inputOf([A, B, SON_IN_LAW]);
    const { status, json } = await post(input);
    expect(status).toBe(400);
    expect(json.issues).toHaveLength(1);
    expect(json.issues[0].path.join(".")).toBe("estateItems.0.heirAllocations");
    expect(json.issues[0].message).toBe(validateInheritanceTaxInput(input));
  });

  it("「관계 변경」으로 수유자가 되면 배분이 그대로 남고 200 — 각자 받은 재산으로 세액을 나눈다", async () => {
    const heirs = [A, B, changeHeirRelation(SON_IN_LAW, "legatee")];
    // 상속인 편집이 거치는 경로(setHeirs) — 배분·id 보존
    const form = pruneOrphanHeirReferences({ ...INITIAL_FORM, heirs, estateItems: ESTATE }, [A, B, SON_IN_LAW]);
    expect(form.estateItems).toEqual(ESTATE);
    const input = inputOf(form.heirs, form.estateItems);
    expect(validateInheritanceTaxInput(input)).toBeNull();
    const { status, json } = await post(input);
    expect(status).toBe(200);
    expect(json.result.finalTax).toBe(580_060_000);
    expect(finalTaxes(json)).toEqual({ a: 290_030_000, b: 144_712_254, 사위: 145_317_746 });
  });

  it("배분을 상속인에게 옮기면 사위(기타) 카드가 남아 있어도 200", async () => {
    const moved: EstateItem[] = [
      { ...ESTATE[0], heirAllocations: [{ heirId: "a", amount: 1_200_000_000 }, { heirId: "b", amount: 1_200_000_000 }] },
    ];
    const { status, json } = await post(inputOf([A, B, SON_IN_LAW], moved));
    expect(status).toBe(200);
    expect(finalTaxes(json)).toEqual({ a: 290_030_000, b: 290_030_000, 사위: 0 });
  });
});

describe("[N-07] Route — 선순위의 상속포기로 상속인이 된 후순위", () => {
  const MOTHER = heir("모", "lineal_ascendant", { birthDate: "1945-03-03" });
  const SPOUSE = heir("처", "spouse", { birthDate: "1950-03-03", gender: "female" });
  const RENOUNCED = [A, B].map((h): Heir => ({ ...h, isHeir: false }));
  const cash = (split: Record<string, number>): EstateItem[] => [
    {
      ...ESTATE[0],
      marketValue: Object.values(split).reduce((s, v) => s + v, 0),
      heirAllocations: Object.entries(split).map(([heirId, amount]) => ({ heirId, amount })),
    },
  ];

  it("자녀 전원의 상속포기를 켜면 모가 받은 재산의 세액을 진다 — 금액(§24 2호)만 넣으면 400", async () => {
    const estate = cash({ 모: 2_400_000_000 });
    for (const amount of [undefined, 2_400_000_000]) {
      const plain = inputOf([A, B, MOTHER], estate, amount);
      const blocked = await post(plain);
      expect(blocked.status).toBe(400);
      expect(blocked.json.issues.map((i: { message: string }) => i.message)).toEqual([validateInheritanceTaxInput(plain)]);
    }
    const input = inputOf([...RENOUNCED, MOTHER], estate);
    expect(validateInheritanceTaxInput(input)).toBeNull();
    const { status, json } = await post(input);
    expect(status).toBe(200);
    // 한도 = 과세가액 2,395,000,000 − 2호(자동) 2,395,000,000 = 0 → 공제 0. 2,395,000,000 × 40% − 160,000,000 = 798,000,000 → × 97%
    expect(json.result.finalTax).toBe(774_060_000);
    expect(finalTaxes(json)).toEqual({ a: 0, b: 0, 모: 774_060_000 });
  });

  it("배우자가 상속하면 자녀가 모두 포기해도 400, 배우자도 포기하면 200(대법원 2020그42)", async () => {
    const estate = cash({ 모: 2_400_000_000 });
    const input = inputOf([SPOUSE, ...RENOUNCED, MOTHER], estate);
    const { status, json } = await post(input);
    expect(status).toBe(400);
    expect(json.issues[0].message).toContain("자녀가 모두 포기해도 배우자가 상속하면 배우자가 단독상속인입니다(대법원 2020그42)");
    expect(json.issues[0].message).toBe(validateInheritanceTaxInput(input));
    const all = await post(inputOf([{ ...SPOUSE, isHeir: false }, ...RENOUNCED, MOTHER], estate));
    expect(all.status).toBe(200);
    expect(finalTaxes(all.json)).toEqual({ 처: 0, a: 0, b: 0, 모: 774_060_000 });
  });

  it("영리법인 유증이 함께 있어도 계산한다 — 법인 몫의 면제세액을 빼고 모가 자기 몫을 진다", async () => {
    const CORP: Heir = { id: "법인", name: "법인", relation: "corporate" };
    const { status, json } = await post(inputOf([...RENOUNCED, MOTHER, CORP], cash({ 모: 1_800_000_000, 법인: 600_000_000 })));
    expect(status).toBe(200);
    // 산출 798,000,000(공제 0). 모의 순재산 1,795,000,000 / 2,395,000,000 → 598,083,507 → × 97% = 580,141,002(신고세액공제 원 미만 반올림)
    expect(finalTaxes(json)).toEqual({ a: 0, b: 0, 모: 580_141_002, 법인: 0 });
  });

  it("「상속포기」 칸이 없는 선순위(형제자매)는 카드를 지우고 §24 2호 금액을 넣는다 — 비우면 일괄공제 5억이 남는다", async () => {
    const BROTHER = heir("형", "sibling");
    const COUSIN = heir("사촌", "other", { isHeir: true });
    const estate = cash({ 사촌: 2_400_000_000 });
    expect((await post(inputOf([BROTHER, COUSIN], estate, 2_395_000_000))).status).toBe(400);
    // (2,395,000,000 − 5억) × 40% − 160,000,000 = 598,000,000 → × 97%. 5단계 안내가 금액을 넣으라고 알린다(막지는 않는다)
    expect((await post(inputOf([COUSIN], estate))).json.result.finalTax).toBe(580_060_000);
    expect((await post(inputOf([COUSIN], estate, 2_395_000_000))).json.result.finalTax).toBe(774_060_000);
  });

  it("손자녀는 세대생략 수유자 카드로 넣으면 할증까지 계산된다", async () => {
    const GRANDSON = heir("손", "legatee", { birthDate: "2000-03-03", isGenerationSkipBeneficiary: true });
    const { status, json } = await post(inputOf([...RENOUNCED, GRANDSON], cash({ 손: 2_000_000_000 })));
    expect(status).toBe(200);
    // 1,995,000,000 × 40% − 160,000,000 = 638,000,000 · 손자녀가 전부 받으므로 비율 1 — 할증 30% = 191,400,000 → 829,400,000 × 97%
    // (종전 191,879,699 — 분자 20억이 장례비를 뺀 분모 1,995,000,000보다 커서 비율이 1을 넘었다)
    expect(json.result.generationSkipSurcharge).toBe(191_400_000);
    expect(json.result.finalTax).toBe(804_518_000);
  });
});
