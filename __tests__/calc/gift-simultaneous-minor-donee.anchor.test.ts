/**
 * 동시증여 추가 건 — 수증자의 미성년 여부를 첫 번째 건에서 이어받는다
 *
 * 법령: 상증법 §53 2호 단서(직계존속 → 미성년 2천만원, 성년 5천만원) · 상증령 §46①2호(같은 날 증여 안분) ·
 *       상증법 §57①(세대생략 30%, 미성년 + 20억 초과 40%) · §69②(신고세액공제 3%)
 *
 * 종전: 추가 건은 INITIAL_FORM으로 만들어져 미성년 여부가 늘 「성년」이었다 —
 *   같은 날 부 1억 + 조부모 1억(미성년)이면 추가 건 공제 25,000,000 · 결정세액 9,457,500 (정답 10,000,000 · 11,349,000).
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/gift/route";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const DATE = "2025-03-10";
const EOK = 100_000_000;
const cash = (marketValue: number): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue });

const sub = (donor: GiftDonorRelation, value: number, over: Partial<GiftSubFormState> = {}): GiftSubFormState => ({
  ...INITIAL_FORM,
  donor,
  giftItems: [cash(value)],
  ...over,
});
const form = (donor: GiftDonorRelation, subs: GiftSubFormState[], over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  giftDate: DATE,
  donor,
  giftItems: [cash(EOK)],
  simultaneousGiftForms: subs,
  ...over,
});

const post = async (body: unknown) => {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/gift", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
};
const bodyOf = (f: FormState) => {
  const [main, ...rest] = buildSimultaneousGiftInputs(f);
  return { ...main, simultaneousGiftForms: rest };
};
/** ⑧ 통과 → ④ → ⑫ → 엔진. 건별 [공제, 할증, 결정세액] */
const taxes = async (f: FormState) => {
  expect(validateStep(3, f)).toBeNull();
  const { status, json } = await post(bodyOf(f));
  expect(status).toBe(200);
  return [json.result as GiftTaxResult, ...(json.simultaneousResults as GiftTaxResult[])].map((r) => [
    r.totalDeduction,
    r.generationSkipSurcharge,
    r.finalTax,
  ]);
};

describe("[SM-1] 부 1억 + 같은 날 조부모 1억", () => {
  const MINOR = [
    [10_000_000, 0, 8_730_000],
    [10_000_000, 2_700_000, 11_349_000],
  ];
  const ADULT = [
    [25_000_000, 0, 7_275_000],
    [25_000_000, 2_250_000, 9_457_500],
  ];

  it.each([
    ["성년", {}, ADULT],
    ["미성년 표시", { isMinorDonee: true }, MINOR],
    ["주민등록번호 — 10세", { doneeResidentNumber: "150101-3" }, MINOR],
    ["주민등록번호(성년)가 표시보다 우선", { doneeResidentNumber: "900101-1", isMinorDonee: true }, ADULT],
  ])("%s", async (_name, over, expected) => {
    expect(await taxes(form("father", [sub("grandparent", EOK)], over))).toEqual(expected);
  });

  it("추가 건에 남은 값은 읽지 않는다 — 옛 이력의 false·다른 주민등록번호", async () => {
    const stale = sub("grandparent", EOK, { isMinorDonee: false, doneeResidentNumber: "900101-1" });
    expect(await taxes(form("father", [stale], { isMinorDonee: true }))).toEqual(MINOR);
    const staleMinor = sub("grandparent", EOK, { isMinorDonee: true });
    expect(await taxes(form("father", [staleMinor]))).toEqual(ADULT);
  });
});

describe("[SM-2] 첫 번째 건의 증여자가 직계존속이 아닐 때 — 형제 1억 + 조부모", () => {
  it("조부모 1억: 공제 2천만(성년 5천만)", async () => {
    expect((await taxes(form("sibling", [sub("grandparent", EOK)], { isMinorDonee: true })))[1]).toEqual([20_000_000, 2_400_000, 10_088_000]);
    expect((await taxes(form("sibling", [sub("grandparent", EOK)])))[1]).toEqual([50_000_000, 1_500_000, 6_305_000]);
  });

  it("조부모 30억: 세대생략 할증 40%(성년 30%)", async () => {
    // 과세표준 29.8억 → 산출 1,032,000,000 × 40%
    expect((await taxes(form("sibling", [sub("grandparent", 30 * EOK)], { isMinorDonee: true })))[1][1]).toBe(412_800_000);
    // 과세표준 29.5억 → 산출 1,020,000,000 × 30%
    expect((await taxes(form("sibling", [sub("grandparent", 30 * EOK)])))[1][1]).toBe(306_000_000);
  });
});

describe("[SM-3] 추가 건의 사전증여 — 같은 수증자로 판정한다", () => {
  const prior: PriorGift = {
    giftDate: "2022-05-02",
    isHeir: false,
    giftAmount: EOK,
    giftTaxPaid: 0,
    donor: "grandparent",
    sameDonorAsCurrent: true,
    wasGenerationSkip: true,
    additionalGenerationSkipSurcharge: 1_500_000,
    giftTaxBase: 50_000_000,
    computedTax: 5_000_000,
    baseTaxPrefilled: true,
  };
  const f = (over: Partial<FormState>) => form("father", [sub("grandparent", EOK, { priorGifts: [prior] })], over);

  it("지금 미성년이면 앞 행도 미성년으로 보낸다", () => {
    expect(buildSimultaneousGiftInputs(f({ isMinorDonee: true }))[1].priorGiftsWithin10Years[0].doneeWasMinorAtGift).toBe(true);
    expect(buildSimultaneousGiftInputs(f({}))[1].priorGiftsWithin10Years[0].doneeWasMinorAtGift).toBeUndefined();
  });

  it("성년 한도로 자동 채운 ⑤·⑦이 남았으면 ⑧이 막는다", () => {
    expect(validateStep(3, f({ isMinorDonee: true }))).toMatch(/^동시증여 건 1: .*수증자가 미성년/);
    expect(validateStep(3, f({}))).toBeNull();
  });
});

describe("[SM-4] ⑫ — 건마다 미성년 여부가 다른 요청은 거절한다", () => {
  it("400 · simultaneousGiftForms.0.isMinorDonee", async () => {
    const body = bodyOf(form("father", [sub("grandparent", EOK)], { isMinorDonee: true }));
    body.simultaneousGiftForms[0].isMinorDonee = false;
    const { status, json } = await post(body);
    expect(status).toBe(400);
    expect(json.issues.map((i: { path: string[] }) => i.path.join("."))).toEqual(["simultaneousGiftForms.0.isMinorDonee"]);
  });
});

describe("[SM-5] 증여의제 이관의 간이 목록(simultaneousGifts) — 상대 건도 같은 수증자로 판정한다", () => {
  // 현물출자 저가 이관: 부 3억 + 같은 날 다른 직계존속 3억 · 혼인공제 1억 → §53·§53의2 모두 1/2씩
  const run = async (isMinorDonee: boolean) => {
    const f: FormState = {
      ...INITIAL_FORM,
      giftDate: DATE,
      donor: "father",
      isMinorDonee,
      giftItems: [cash(3 * EOK)],
      marriageExemption: "100,000,000",
      simultaneousGifts: [{ donorRelation: "lineal_ascendant_adult", taxableValue: "300000000" }],
    };
    expect(validateStep(3, f)).toBeNull();
    const { status, json } = await post(buildSimultaneousGiftInputs(f)[0]);
    expect(status).toBe(200);
    return [json.result.totalDeduction, json.result.finalTax];
  };

  it("성년 2,500만 + 5천만 · 미성년 1천만 + 5천만", async () => {
    expect(await run(false)).toEqual([75_000_000, 33_950_000]);
    // 과세표준 2.4억 → 산출 38,000,000 × 97%. 종전에는 혼인공제를 나누지 않아 110,000,000 · 27,160,000
    expect(await run(true)).toEqual([60_000_000, 36_860_000]);
  });
});
