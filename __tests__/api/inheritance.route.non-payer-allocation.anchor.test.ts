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
 * 선순위 상속인의 상속포기로 상속인이 된 후순위 — 화면에 상속포기 칸이 없어 「상속포기 후순위 상속」 금액(§24 2호)이 배분한 재산
 * 이상이면 받아들인다(배우자·영리법인 유증이 있으면 받아들이지 않는다).
 * 결정세액이 `isHeir: false` 자녀(API 전용 상속포기 표지)로 계산한 값과 같은지 고정한다. 상속인별 금액은 다르다(고지).
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/inheritance/route";
import { changeHeirRelation } from "@/components/calc/HeirEditor";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { pruneOrphanHeirReferences } from "@/components/calc/inheritance/shared";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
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
  const SIBLING = heir("형", "sibling", { birthDate: "1950-03-03" });
  const RENOUNCED = [A, B].map((h): Heir => ({ ...h, isHeir: false }));
  const cash = (split: Record<string, number>): EstateItem[] => [
    {
      ...ESTATE[0],
      marketValue: Object.values(split).reduce((s, v) => s + v, 0),
      heirAllocations: Object.entries(split).map(([heirId, amount]) => ({ heirId, amount })),
    },
  ];

  it("「상속포기 후순위 상속」 금액이 배분한 재산보다 적으면 400, 이상이면 200 — 결정세액은 상속포기 표지로 계산한 값과 같다", async () => {
    const estate = cash({ 모: 2_400_000_000 });
    for (const amount of [undefined, 1, 2_399_999_999]) {
      const short = inputOf([A, B, MOTHER], estate, amount);
      const blocked = await post(short);
      expect(blocked.status).toBe(400);
      expect(blocked.json.issues.map((i: { message: string }) => i.message)).toEqual([validateInheritanceTaxInput(short)]);
    }
    const input = inputOf([A, B, MOTHER], estate, 2_400_000_000);
    expect(validateInheritanceTaxInput(input)).toBeNull();
    const { status, json } = await post(input);
    expect(status).toBe(200);
    // 한도 = 과세가액 2,395,000,000 − 2호 24억 < 0 → 공제 0. 2,395,000,000 × 40% − 160,000,000 = 798,000,000 → × 97%
    expect(json.result.finalTax).toBe(774_060_000);
    const flagged = await post(inputOf([...RENOUNCED, MOTHER], estate, 2_400_000_000));
    expect(flagged.json.result.finalTax).toBe(774_060_000);
    // 상속인별 금액은 다르다 — 배부표가 확인 필요로 알린다
    expect(finalTaxes(flagged.json)).toEqual({ a: 0, b: 0, 모: 774_060_000 });
    expect(finalTaxes(json)).toEqual({ a: 774_060_000, b: 0, 모: 0 });
    expect(json.result.heirAllocationResult.nonPayerAllocatedHeirIds).toEqual(["모"]);
    const noticesOf = (result: ReturnType<typeof calcInheritanceTax>, heirs: Heir[]) =>
      buildAllocationNotices(buildSummaryTable(result, heirs), result.finalTax).filter((n) => n.key === "non-payer-allocated-note");
    expect(noticesOf(json.result, [A, B, MOTHER]).map((n) => n.text)).toEqual([
      "모에게 배분한 재산·채무는 상속인별 배부에 넣지 못했습니다 — 선순위 상속인의 상속포기를 적는 칸이 없어 다른 상속인의 ⑥~⑮가 실제와 다릅니다. 상속인별 금액은 확인 필요입니다.",
    ]);
    expect(noticesOf(flagged.json.result, [...RENOUNCED, MOTHER])).toEqual([]);
    expect(flagged.json.result.heirAllocationResult.nonPayerAllocatedHeirIds).toBeUndefined();
  });

  it("배우자가 있으면 금액을 넣어도 400 — 자녀가 모두 포기해도 배우자가 단독상속인이다(대법원 2020그42)", async () => {
    const input = inputOf([SPOUSE, A, B, MOTHER], cash({ 처: 2_000_000_000, 모: 400_000_000 }), 400_000_000);
    const { status, json } = await post(input);
    expect(status).toBe(400);
    expect(json.issues[0].message).toContain("자녀의 상속포기로 후순위가 상속인이 되지는 않습니다(대법원 2020그42)");
    expect(json.issues[0].message).toBe(validateInheritanceTaxInput(input));
  });

  it("영리법인 유증이 있으면 면제세액이 배부 비율을 따라 달라지므로 금액을 넣어도 400", async () => {
    const CORP: Heir = { id: "법인", name: "법인", relation: "corporate" };
    const input = inputOf([A, B, MOTHER, CORP], cash({ 모: 1_800_000_000, 법인: 600_000_000 }), 1_800_000_000);
    const { status, json } = await post(input);
    expect(status).toBe(400);
    expect(json.issues[0].message).toContain("영리법인이 유증받은 재산이 있으면 아직 계산할 수 없습니다");
    expect(json.issues[0].message).toBe(validateInheritanceTaxInput(input));
    // 유증이 없는 영리법인 카드는 상관없다
    expect((await post(inputOf([A, B, MOTHER, CORP], cash({ 모: 2_400_000_000 }), 2_400_000_000))).json.result.finalTax).toBe(774_060_000);
  });

  it("후순위가 사전증여도 받았으면 §28 공제 방식이 달라 결정세액도 확인 필요라고 적는다", async () => {
    const gift = {
      giftDate: "2022-06-01",
      isHeir: false,
      beneficiaryType: "legatee",
      doneeRelation: "lineal_descendant",
      doneeId: "모",
      giftAmount: 135_000_000,
      giftTaxPaid: 12_500_000,
      giftTaxBase: 125_000_000,
    };
    const base = inputOf([A, B, MOTHER], cash({ 모: 2_400_000_000 }), 2_400_000_000);
    const input = { ...base, preGiftsWithin10Years: [gift], creditInput: { ...base.creditInput, priorGifts: [gift] } } as unknown as InheritanceTaxInput;
    const textOf = async (x: InheritanceTaxInput) => {
      const { status, json } = await post(x);
      expect(status).toBe(200);
      return buildAllocationNotices(buildSummaryTable(json.result, [A, B, MOTHER]), json.result.finalTax).find(
        (n) => n.key === "non-payer-allocated-note",
      )!.text;
    };
    const GIFT_NOTE = "증여세액공제(상증법 §28)가 상속인 외의 자 기준으로 계산됐으므로 결정세액도 확인 필요입니다.";
    expect(await textOf(input)).toContain(GIFT_NOTE);
    expect(await textOf(base)).not.toContain(GIFT_NOTE);
  });

  it("손자녀일 수 있는 「기타」 카드면 세대생략 할증이 빠졌다고 적는다", async () => {
    const GRANDSON = heir("손", "other", { birthDate: "2000-03-03", isHeir: true });
    const { status, json } = await post(inputOf([A, B, GRANDSON], cash({ 손: 2_000_000_000 }), 2_000_000_000));
    expect(status).toBe(200);
    const [note] = buildAllocationNotices(buildSummaryTable(json.result, [A, B, GRANDSON]), json.result.finalTax).filter(
      (n) => n.key === "non-payer-allocated-note",
    );
    expect(note.text).toContain("손자녀가 상속인이 됐으면 세대생략 할증(상증법 §27)이 빠져 있어 결정세액도 확인 필요입니다.");
  });

  it("형제자매 · 자산 규모를 바꿔도 결정세액이 상속포기 표지와 같다(격자)", async () => {
    for (const total of [600_000_000, 1_000_000_000, 3_700_000_001]) {
      for (const junior of [SIBLING, MOTHER]) {
        const plain = await post(inputOf([A, B, junior], cash({ [junior.id]: total }), total));
        const flagged = await post(inputOf([...RENOUNCED, junior], cash({ [junior.id]: total }), total));
        expect(plain.status).toBe(200);
        expect([total, junior.id, plain.json.result.finalTax]).toEqual([total, junior.id, flagged.json.result.finalTax]);
      }
    }
  });
});
