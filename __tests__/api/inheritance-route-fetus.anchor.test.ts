/**
 * 상속세 태아 인적공제 (상증법 §20①1호·2호) — 사용자 결정 14번=a+가. ⑧ → ⑫ → ⑭ → 엔진.
 *
 * 태아는 「태아」 체크(isFetus)로 입력한다. 태아가 아닌데 생년월일이 상속개시일보다 뒤면 막는다.
 * 금액 anchor는 배우자 실제 상속액을 넣는다 — 미입력 시 동작(한도금액 사용)에 기대지 않는다.
 * 태아가 있으면 법정상속분 분모에 들어간다(민법 §1000③) — 배우자 한도 30억 × 1.5/4.5 = 10억 (없으면 × 1.5/3.5).
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import type { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import type { CohabitantDependent, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

type Result = ReturnType<typeof calcInheritanceTax>;

const SPOUSE: Heir = { id: "s", relation: "spouse", name: "배우자", birthDate: "1960-01-01" };
const K1: Heir = { id: "k1", relation: "child", name: "장남", birthDate: "1990-01-01" };
const K2: Heir = { id: "k2", relation: "child", name: "차남", birthDate: "1990-01-01" };
const FETUS: Heir = { id: "f", relation: "child", name: "셋째", isFetus: true };
const BASE = [SPOUSE, K1, K2];
/** 태아가 있을 때 배우자 법정상속분 = 30억 × 1.5/4.5 */
const SHARE_WITH_FETUS = 1_000_000_000;
/** 태아가 없을 때 = 30억 × 1.5/3.5 */
const SHARE_WITHOUT = 1_285_714_285;

function body(
  heirs: Heir[],
  opts: {
    deathDate?: string;
    spouseActualAmount?: number;
    dependents?: CohabitantDependent[];
    estateItems?: unknown[];
    gifts?: unknown[];
  } = {},
) {
  const gifts = opts.gifts ?? [];
  return {
    decedentType: "resident",
    deathDate: opts.deathDate ?? "2025-06-01",
    heirs,
    estateItems: opts.estateItems ?? [{ id: "c", category: "cash", name: "현금", marketValue: 3_000_000_000 }],
    preGiftsWithin10Years: gifts,
    deductionInput: {
      heirs,
      spouseActualAmount: opts.spouseActualAmount,
      cohabitantDependents: opts.dependents,
    },
    creditInput: { isFiledOnTime: true, priorGifts: gifts },
  };
}
async function post(b: unknown) {
  const res = await POST(new NextRequest("http://localhost/api/calc/inheritance", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b),
  }));
  return { status: res.status, json: (await res.json()) as { result: Result; issues?: { path: string[]; message: string }[] } };
}
async function calc(b: unknown): Promise<Result> {
  const { status, json } = await post(b);
  expect(status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.result;
}
const fe8 = (b: object) => validateInheritanceTaxInput({ funeralExpense: 0, debts: 0, ...b } as never);
/** ⑧ 문구와 route 400을 함께 본다 */
async function blocked(b: ReturnType<typeof body>, message: RegExp) {
  expect(fe8(b) ?? "").toMatch(message);
  const { status, json } = await post(b);
  expect(status).toBe(400);
  expect(JSON.stringify(json)).toMatch(message);
}

const summary = (r: Result) => ({
  child: r.deductionDetail.personalDeductionDetail?.childDeduction,
  minor: r.deductionDetail.personalDeductionDetail?.minorDeduction,
  method: r.deductionDetail.chosenMethod,
  taxBase: r.taxBase,
  computed: r.computedTax,
  final: r.finalTax,
});

describe("A1 — 태아 상속인: 자녀 5천만 + 미성년 19년", () => {
  it("⑧ 통과 + 결정세액 409,340,000", async () => {
    const b = body([...BASE, FETUS], { spouseActualAmount: SHARE_WITH_FETUS });
    expect(fe8(b)).toBeNull();
    expect(summary(await calc(b))).toEqual({
      child: 150_000_000, minor: 190_000_000, method: "itemized",
      taxBase: 1_455_000_000, computed: 422_000_000, final: 409_340_000,
    });
  });

  it("태아 카드를 빼면 일괄공제 — 결정세액 314,002,857", async () => {
    const r = await calc(body(BASE, { spouseActualAmount: SHARE_WITHOUT }));
    expect([r.taxBase, r.finalTax]).toEqual([1_209_285_715, 314_002_857]);
  });

  it("태아는 법정상속분 분모에 들어가 배우자 한도가 바뀐다 (민법 §1000③)", async () => {
    const over = { spouseActualAmount: 2_000_000_000 };
    const withFetus = await calc(body([...BASE, FETUS], over));
    const without = await calc(body(BASE, over));
    expect([withFetus.deductionDetail.spouseDeduction, without.deductionDetail.spouseDeduction]).toEqual([
      SHARE_WITH_FETUS, SHARE_WITHOUT,
    ]);
  });
});

describe("A2 — 2023.1.1. 전 상속의 태아도 공제", () => {
  it("2022-06-01 결정세액 409,340,000", async () => {
    const r = await calc(body([...BASE, FETUS], { deathDate: "2022-06-01", spouseActualAmount: SHARE_WITH_FETUS }));
    expect([r.finalTax, r.deductionDetail.personalDeductionDetail?.minorPerHeir[0]?.isFetus]).toEqual([409_340_000, true]);
  });
});

describe("A3 — 태아가 아니면 상속개시일 뒤 생년월일 차단", () => {
  const after = /생년월일\(\d{4}-\d{2}-\d{2}\)이 상속개시일보다 뒤입니다/;
  it("직접 입력 2052-01-01", async () => {
    await blocked(body([...BASE, { ...FETUS, isFetus: undefined, birthDate: "2052-01-01" }]), after);
  });
  it("주민등록번호만 — 520101-4 (2052년생)", async () => {
    await blocked(body([...BASE, { ...FETUS, isFetus: undefined, residentNumber: "520101-4123456" }]), after);
  });
  it("상속개시일 당일 출생은 통과", async () => {
    const b = body([...BASE, { ...FETUS, isFetus: undefined, birthDate: "2025-06-01" }], { spouseActualAmount: SHARE_WITH_FETUS });
    expect(fe8(b)).toBeNull();
    expect((await calc(b)).finalTax).toBe(409_340_000);
  });
  it("하루 뒤는 차단", async () => {
    await blocked(body([...BASE, { ...FETUS, isFetus: undefined, birthDate: "2025-06-02" }]), after);
  });
});

describe("A4 — 태아 표시와 모순되는 입력 차단", () => {
  it("태아 + 상속개시일 뒤 생년월일(출생신고 후 신고)은 통과", async () => {
    const b = body([...BASE, { ...FETUS, birthDate: "2025-10-01" }], { spouseActualAmount: SHARE_WITH_FETUS });
    expect(fe8(b)).toBeNull();
    expect((await calc(b)).finalTax).toBe(409_340_000);
  });
  it("태아 + 상속개시일 앞 생년월일", async () => {
    await blocked(body([...BASE, { ...FETUS, birthDate: "2015-01-01" }]), /태아로 표시했는데 생년월일이 상속개시일보다 앞섭니다/);
  });
  it.each(["spouse", "lineal_ascendant", "corporate"] as const)("태아 + 관계 %s", async (relation) => {
    await blocked(body([K1, { ...FETUS, relation }]), /태아로 표시할 수 없습니다/);
  });
  it("태아 + 대습상속 배우자(며느리·사위)", async () => {
    const spouseOfDeceased: Heir = {
      ...FETUS, relation: "other", substituteGroupId: "g1", substituteForRelation: "child", substituteRole: "spouse",
    };
    await blocked(body([K1, spouseOfDeceased]), /태아로 표시할 수 없습니다/);
  });
  it("태아를 사전증여 수증자로 지정", async () => {
    const gift = {
      giftDate: "2023-01-10", giftAmount: 100_000_000, giftTaxPaid: 0, doneeId: "f", isHeir: true,
      beneficiaryType: "heir", doneeRelation: "lineal_descendant",
    };
    await blocked(body([...BASE, FETUS], { gifts: [gift] }), /태아는 사전증여 수증자가 될 수 없습니다/);
  });
});

describe("A5 — 동거가족 태아 (§20①2호) · route를 거쳐 ⑫ strip을 잡는다", () => {
  it.each(["sibling", "lineal_descendant"] as const)("%s 태아: 미성년 1.9억, 자녀공제 대상 아님", async (relation) => {
    const b = body(BASE, { spouseActualAmount: SHARE_WITHOUT, dependents: [{ id: "d", relation, isFetus: true }] });
    expect(fe8(b)).toBeNull();
    const r = await calc(b);
    expect(summary(r)).toMatchObject({ child: 100_000_000, minor: 190_000_000, method: "lump_sum", final: 314_002_857 });
    expect(r.deductionDetail.personalDeductionDetail?.total).toBe(290_000_000);
  });
  it("동거가족 미래 생년월일(태아 아님)은 차단", async () => {
    await blocked(body(BASE, { dependents: [{ id: "d", relation: "sibling", birthDate: "2025-10-01" }] }), /상속개시일보다 뒤입니다/);
  });
  it("동거가족 직계존속 태아는 차단", async () => {
    await blocked(body(BASE, { dependents: [{ id: "d", relation: "lineal_ascendant", isFetus: true }] }), /태아로 표시할 수 없습니다/);
  });
});

describe("A7 — §27 미성년 할증: 태아는 수동 「성년」 지정보다 앞선다", () => {
  const estate = [
    { id: "a", category: "cash", name: "현금", marketValue: 2_000_000_000 },
    { id: "b", category: "cash", name: "유증", marketValue: 2_500_000_000, heirAllocations: [{ heirId: "g", amount: 2_500_000_000 }] },
  ];
  const grand: Heir = { id: "g", relation: "legatee", name: "손주", isFetus: true, isGenerationSkipBeneficiary: true };
  it.each([undefined, false])("isMinorOverride=%s → 40%%", async (isMinorOverride) => {
    const r = await calc(body([K1, { ...grand, isMinorOverride }], { estateItems: estate }));
    expect([r.generationSkipSurcharge, r.finalTax]).toEqual([342_046_718, 1_823_160_316]);
  });
});
