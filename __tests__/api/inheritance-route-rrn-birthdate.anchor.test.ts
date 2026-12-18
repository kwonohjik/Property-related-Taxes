/**
 * 상속세 API 직접 호출 — 생년월일·성별을 해석되는 주민번호 값으로 맞춘다 (사용자 결정 2026-12-16).
 *
 * 결함(종전): ⑫(heirLacksBirthDateSource)는 해석되는 주민번호만 있으면 생년월일 원천이 있다고 통과시키는데, ⑭ route는 heirs를
 * 그대로 넘기고 엔진은 birthDate·gender만 읽었다. 주민번호만 보내면 §23의2 미성년 기간 제외가 빠져 10년 요건이 거꾸로 충족되고
 * (실측 결정세액 148,202,143 대 314,002,857), 주민번호와 다른 birthDate·gender를 보내면 그 값으로 계산됐다.
 * 화면은 주민번호를 고칠 때 생년월일·성별을 함께 쓰므로(residentNumberEditPatch) 화면 경로 입력은 불변.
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
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

async function post(body: unknown) {
  const res = await INH(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
  return json.result as ReturnType<typeof calcInheritanceTax>;
}

const SPOUSE: Heir = { id: "s", name: "배우자", relation: "spouse", residentNumber: "7001012123456", birthDate: "1970-01-01", gender: "female" };
// 2008-01-01생 남성 — 2008년부터 동거, 2025-06-01 상속개시: 미성년 기간을 빼면 동거 0년(10년 미충족)
const CHILD_RRN = "0801013123456";
const child = (o: Partial<Heir>): Heir => ({ id: "c", name: "자녀", relation: "child", residentNumber: CHILD_RRN, isCohabitant: true, cohabitStartDate: "2008-01-01", ...o });

function body(heirs: Heir[]) {
  return {
    decedentType: "resident",
    deathDate: "2025-06-01",
    // 동거주택 지정 + 자녀 100% 분배 — 공제는 「공제요건을 충족하는 상속인의 지분 상당액」에만 적용(지분 없으면 ⑫ 차단)
    estateItems: [{ id: "e1", category: "real_estate_apartment", name: "동거주택", marketValue: 2_000_000_000, isCohabitantHouse: true, heirAllocations: [{ heirId: "c", amount: 2_000_000_000 }] }],
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, spouseActualAmount: 0, cohabitHouseStdPrice: 800_000_000 },
    creditInput: { isFiledOnTime: true },
  };
}
/** 종전 route = heirs를 그대로 엔진에 (Zod 기본값 채움) */
const legacyEngine = (heirs: Heir[]) =>
  calcInheritanceTax({ ...body(heirs), funeralExpense: 0, funeralIncludesBongan: false, debts: 0 } as unknown as InheritanceTaxInput);
const cohabit = (r: ReturnType<typeof calcInheritanceTax>) => r.deductionDetail?.cohabitDeductionDetail;

describe("route — 주민번호가 해석되면 생년월일·성별을 그 값으로", () => {
  it("주민번호만(생년월일 없음): 미성년 기간 제외 → 동거주택공제 0, 생년월일을 보낸 것과 같은 세액(종전 6억 공제)", async () => {
    const explicit = await post(body([SPOUSE, child({ birthDate: "2008-01-01", gender: "male" })]));
    const rrnOnly = await post(body([SPOUSE, child({})]));
    expect(cohabit(rrnOnly)?.heirJudgments?.[0]?.cohabitYears?.meetsRequirement).toBe(false);
    expect(cohabit(rrnOnly)?.cappedDeduction).toBe(0);
    expect(rrnOnly.finalTax).toBe(explicit.finalTax);
    // 같은 입력을 엔진에 그대로 넣으면(종전 route) 6억이 공제된다 — 이 사례가 결함을 가른다
    const legacy = legacyEngine([SPOUSE, child({})]);
    expect(cohabit(legacy)?.cappedDeduction).toBe(600_000_000);
    expect(legacy.finalTax).not.toBe(explicit.finalTax);
  });

  it("주민번호와 다른 생년월일(1970)을 보내도 주민번호 생년월일(2008)로 계산", async () => {
    const explicit = await post(body([SPOUSE, child({ birthDate: "2008-01-01", gender: "male" })]));
    const mismatched = await post(body([SPOUSE, child({ birthDate: "1970-01-01", gender: "male" })]));
    expect(cohabit(mismatched)?.cappedDeduction).toBe(0);
    expect(mismatched.finalTax).toBe(explicit.finalTax);
  });

  it("장애인 배우자 성별이 주민번호와 다르면 주민번호 성별로 — 장애인공제 기대여명", async () => {
    const disabled = { ...SPOUSE, isDisabled: true };
    const kid = child({ birthDate: "2008-01-01", gender: "male", isCohabitant: undefined, cohabitStartDate: undefined });
    const explicit = await post(body([disabled, kid]));
    const mismatched = await post(body([{ ...disabled, gender: "male" }, kid]));
    expect(mismatched.finalTax).toBe(explicit.finalTax);
    const legacy = legacyEngine([{ ...disabled, gender: "male" }, kid]);
    expect(legacy.finalTax).not.toBe(explicit.finalTax);
  });

  it("사전증여 §53 미성년 한도(상위 heirs 사본) — 주민번호만 보내도 생년월일을 보낸 것과 같은 세액", async () => {
    // 2015-03-10생 자녀에게 2020년 3천만 증여·납부 1,000,000, 과세표준 비움(엔진 도출): 미성년 한도 2천만 → 과세표준 1천만
    // (성년이면 0) → §28② 증여세액공제 한도 분자가 갈린다
    const gift = { giftDate: "2020-06-01", giftAmount: 30_000_000, giftTaxPaid: 1_000_000, isHeir: true, doneeId: "c", beneficiaryType: "heir", doneeRelation: "lineal_descendant" };
    const minor = (o: Partial<Heir>) => child({ residentNumber: "1503103123456", isCohabitant: undefined, cohabitStartDate: undefined, ...o });
    const withGift = (heirs: Heir[]) => ({ ...body(heirs), preGiftsWithin10Years: [gift], creditInput: { isFiledOnTime: true, priorGifts: [gift] } });
    const explicit = await post(withGift([SPOUSE, minor({ birthDate: "2015-03-10", gender: "male" })]));
    const rrnOnly = await post(withGift([SPOUSE, minor({})]));
    expect(rrnOnly.finalTax).toBe(explicit.finalTax);
    const legacy = calcInheritanceTax({ ...withGift([SPOUSE, minor({})]), deductionInput: body([SPOUSE, minor({ birthDate: "2015-03-10", gender: "male" })]).deductionInput, funeralExpense: 0, funeralIncludesBongan: false, debts: 0 } as unknown as InheritanceTaxInput);
    expect(legacy.finalTax).not.toBe(explicit.finalTax);
  });

  it("주민번호가 해석되지 않으면 보낸 생년월일 그대로", async () => {
    const foreign = child({ residentNumber: "0813013123456", birthDate: "1970-01-01", gender: "male" }); // 13월
    const r = await post(body([SPOUSE, foreign]));
    expect(cohabit(r)?.cappedDeduction).toBe(600_000_000);
  });
});
