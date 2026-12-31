/**
 * 증여세 §54 재해손실공제 — ④ 변환 · ⑫ Zod(침묵 strip 방지·차단) · ⑭ Route 도달 (2026-12-19).
 *
 * 입력은 재산별 `giftItems[i].giftDisasterLoss`다(override 없음). ⑫ 입력 객체 정의에서 빠지면 z.object가 조용히 strip해
 * 엔진에 닿지 않는다(결과 = 손실 없는 38,800,000) — GL-1이 그 strip을 직접 잡는다.
 * 차단 술어(`giftDisasterLossIssue`)는 ⑧ `gift-tax-form-validate.ts`와 공유한다(UI 쪽 호출은 UI 담당).
 *
 * 공통: 증여 2025-03-10 · 부 → 성년 자녀 · 건물 3억 · 신고기한 2025-06-30. 기준선 38,800,000.
 *
 * | # | 주장 |
 * |---|---|
 * | GL-1 | 손실 4천만 · 보전 1천만 · 재난 2025-04-20 → 200 · ㉛ 30,000,000 · 32,980,000 (strip 아님) |
 * | GL-2 | 신고기한 2025-06-30 통과 · 07-01 · 증여 전일 → 400 (path = 재난일 칸) |
 * | GL-3 | 재난일 없음 → 400 (엔진의 「기한 내 가정」으로 넘기지 않음) |
 * | GL-4 | 손실가액 0 · 보전 > 손실 → 400 · 전액 보전(=)은 통과 |
 * | GL-5 | 손실 > 그 재산 평가액 → 400 · 평가액과 같으면 통과 · 인수 채무를 뺀 상한은 엔진이 자르고 경고 |
 * | GL-6 | 재난 종류 enum(6값) · 날짜 형식 · 빈 문자열("")은 Zod가 거부 → ④가 빈 값을 떼 보냄 |
 * | GL-7 | 합산배제·이관 법정산식 자산은 ⑫가 막지 않고 엔진이 무시 + 경고 (결과 = 손실 없는 입력) |
 * | GL-8 | 동시증여 추가 건(simultaneousGiftForms)도 같은 ⑫ 검사 · 같은 엔진 도달 |
 * | GL-9 | ④ `normalizeGiftDisasterLoss`: 제외 자산·손실 0 strip · 빈 필드 제거 · 일반+주식 합친 배열에서도 적용 |
 * | GL-10 | 공용 술어: 2009.1.1. 전 증여의 신고기한(증여받은 날부터 3월) 경계 문구 |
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

import { POST as GIFT } from "@/app/api/calc/gift/route";
import { INITIAL_FORM, type FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput, normalizeGiftDisasterLoss } from "@/lib/calc/gift-api";
import { giftDisasterLossIssue } from "@/lib/calc/gift-required-inputs";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

async function post(body: unknown) {
  const res = await GIFT(
    new NextRequest("http://localhost/api/calc/gift", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}
const paths = (json: { issues?: { path: string[] }[] }) => (json.issues ?? []).map((i) => i.path.join("."));
async function expectRejected(body: unknown, path: string) {
  const r = await post(body);
  expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(400);
  expect(paths(r.json)).toContain(path);
  return r;
}

const GIFT_DATE = "2025-03-10";
const base = (items: unknown[], extra: Record<string, unknown> = {}) => ({
  giftDate: GIFT_DATE,
  donorRelation: "lineal_descendant",
  donor: "father",
  giftItems: items,
  priorGiftsWithin10Years: [] as unknown[],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_descendant" },
  creditInput: { isFiledOnTime: true },
  ...extra,
});
const bld = (value: number, giftDisasterLoss?: unknown, extra: Record<string, unknown> = {}) => ({
  id: "b", category: "real_estate_building", name: "건물", marketValue: value,
  ...(giftDisasterLoss !== undefined ? { giftDisasterLoss } : {}), ...extra,
});
const L = (extra: Record<string, unknown> = {}) => ({ lossValue: 40_000_000, compensatedValue: 10_000_000, disasterDate: "2025-04-20", ...extra });
const PATH = (field: string) => `giftItems.0.giftDisasterLoss.${field}`;
const without = <T extends object>(o: T, key: string) => {
  const c = { ...o } as Record<string, unknown>;
  delete c[key];
  return c;
};

describe("GL ⑫·⑭ 도달 — 침묵 strip 아님", () => {
  it("GL-1 🟢 손실 4천만 · 보전 1천만 → 200 · ㉛ 30,000,000 · 32,980,000 (손실 없는 기준선 38,800,000)", async () => {
    const without_ = await post(base([bld(300_000_000)]));
    expect(without_.json.result.finalTax).toBe(38_800_000);
    const r = await post(base([bld(300_000_000, L({ disasterType: "fire" }))]));
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    expect(r.json.result.disasterLossDeduction).toBe(30_000_000);
    expect(r.json.result.taxBase).toBe(220_000_000);
    expect(r.json.result.finalTax).toBe(32_980_000);
    expect(r.json.result.disasterLossDetail[0]).toMatchObject({ id: "b", netDeduction: 30_000_000, disasterType: "fire", stream: "ordinary" });
  });
});

describe("GL ⑫ 차단 — ⑧과 같은 술어", () => {
  it("GL-2 신고기한 2025-06-30 통과 · 07-01 · 증여 전일 → 400", async () => {
    expect((await post(base([bld(300_000_000, L({ disasterDate: "2025-06-30" }))]))).status).toBe(200);
    expect((await post(base([bld(300_000_000, L({ disasterDate: GIFT_DATE }))]))).status).toBe(200);
    const late = await expectRejected(base([bld(300_000_000, L({ disasterDate: "2025-07-01" }))]), PATH("disasterDate"));
    expect(JSON.stringify(late.json)).toContain("신고기한(2025-06-30)");
    const early = await expectRejected(base([bld(300_000_000, L({ disasterDate: "2025-03-09" }))]), PATH("disasterDate"));
    expect(JSON.stringify(early.json)).toContain("증여일(2025-03-10) 이후");
  });

  it("GL-3 재난일 없음 → 400 (종전 엔진 기본이라면 「기한 내 가정」)", async () => {
    await expectRejected(base([bld(300_000_000, without(L(), "disasterDate"))]), PATH("disasterDate"));
  });

  it("GL-4 손실가액 0 · 보전 > 손실 → 400 · 전액 보전은 통과(공제 0)", async () => {
    await expectRejected(base([bld(300_000_000, L({ lossValue: 0, compensatedValue: 0 }))]), PATH("lossValue"));
    await expectRejected(base([bld(300_000_000, L({ compensatedValue: 40_000_001 }))]), PATH("compensatedValue"));
    const full = await post(base([bld(300_000_000, L({ compensatedValue: 40_000_000 }))]));
    expect(full.status).toBe(200);
    expect(full.json.result.disasterLossDeduction).toBe(0);
    expect(full.json.result.finalTax).toBe(38_800_000);
  });

  it("GL-5 손실 > 그 재산 평가액 → 400 · 같으면 통과 · 인수 채무 상한은 엔진 cap", async () => {
    const over = await expectRejected(base([bld(100_000_000, L({ lossValue: 100_000_001, compensatedValue: 0 }))]), PATH("lossValue"));
    expect(JSON.stringify(over.json)).toContain("100,000,000원");
    expect((await post(base([bld(100_000_000, L({ lossValue: 100_000_000, compensatedValue: 0 }))]))).status).toBe(200);
    // 인수 채무 4천만 — ⑫는 평가액(1억)까지 받는다(실제 손실가액 입력을 막지 않음). 엔진이 평가액 − 인수 채무(6천만)로 자르고 경고
    const debt = { assumedDebtForGift: 40_000_000 };
    await expectRejected(base([bld(100_000_000, L({ lossValue: 100_000_001, compensatedValue: 0 }), debt)]), PATH("lossValue"));
    const capped = await post(base([bld(100_000_000, L({ lossValue: 80_000_000, compensatedValue: 0 }), debt)]));
    expect(capped.status).toBe(200);
    expect(capped.json.result.disasterLossDetail[0].cappedLossValue).toBe(60_000_000);
    expect(JSON.stringify(capped.json.result.warnings)).toContain("60,000,000원으로 제한");
  });

  it("GL-6 재난 종류 enum·날짜 형식·빈 문자열은 Zod가 거부", async () => {
    await expectRejected(base([bld(300_000_000, L({ disasterType: "" }))]), PATH("disasterType"));
    await expectRejected(base([bld(300_000_000, L({ disasterType: "flood" }))]), PATH("disasterType"));
    for (const t of ["fire", "collapse", "explosion", "environmental", "natural", "other"]) {
      expect((await post(base([bld(300_000_000, L({ disasterType: t }))]))).status, t).toBe(200);
    }
    await expectRejected(base([bld(300_000_000, L({ disasterDate: "2025/04/20" }))]), PATH("disasterDate"));
  });

  it("GL-7 합산배제·이관 법정산식 자산은 ⑫가 막지 않고 엔진이 무시 + 경고 (결과 = 손실 없는 입력)", async () => {
    const nom = { id: "t", category: "other", name: "명의신탁", marketValue: 300_000_000, isAggregationExcludedGift: true, aggregationExcludedClass: "nominee_trust" };
    const bad = { lossValue: 5e7, disasterDate: "2030-01-01" }; // 기한 밖 날짜여도 대상이 아니라 검사하지 않는다
    const plain = await post(base([bld(300_000_000), nom]));
    const r = await post(base([bld(300_000_000), { ...nom, giftDisasterLoss: bad }]));
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    expect(r.json.result.finalTax).toBe(plain.json.result.finalTax);
    expect(r.json.result.disasterLossDeduction).toBe(0);
    expect(r.json.result.warnings.some((w: string) => w.includes("재해손실공제(상증법 §54)를 적용하지 않아"))).toBe(true);
    const stat = { id: "s", category: "other", name: "이관 이익", marketValue: 300_000_000, isStatutoryFormulaValue: true };
    const s2 = await post(base([{ ...stat, giftDisasterLoss: bad }]));
    expect(s2.status).toBe(200);
    expect(s2.json.result.finalTax).toBe((await post(base([stat]))).json.result.finalTax);
  });

  it("GL-8 동시증여 추가 건도 같은 ⑫ 검사 · 같은 엔진 도달", async () => {
    const sub = base([bld(300_000_000, L({ disasterDate: "2025-07-01" }))], { donor: "grandparent", isGenerationSkip: true });
    await expectRejected({ ...base([bld(100_000_000)]), simultaneousGiftForms: [sub] }, `simultaneousGiftForms.0.${PATH("disasterDate")}`);
    const okSub = base([bld(300_000_000, L())], { donor: "grandparent", isGenerationSkip: true });
    const noLossSub = base([bld(300_000_000)], { donor: "grandparent", isGenerationSkip: true });
    const r = await post({ ...base([bld(100_000_000)]), simultaneousGiftForms: [okSub] });
    const r0 = await post({ ...base([bld(100_000_000)]), simultaneousGiftForms: [noLossSub] });
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    expect(r.json.simultaneousResults[0].disasterLossDeduction).toBe(30_000_000);
    expect(r.json.simultaneousResults[0].finalTax).toBeLessThan(r0.json.simultaneousResults[0].finalTax);
    expect(r.json.result.finalTax).toBe(r0.json.result.finalTax); // 건 0은 불변
  });
});

describe("GL ④ 변환", () => {
  const form = (items: EstateItem[], stocks: EstateItem[] = []): FormState =>
    ({ ...INITIAL_FORM, giftDate: GIFT_DATE, donor: "father", giftItems: items, stockItems: stocks }) as FormState;
  const item = (extra: Record<string, unknown>) => ({ id: "x", category: "real_estate_building", name: "건물", marketValue: 3e8, ...extra }) as unknown as EstateItem;

  it("GL-9 제외 자산·손실 0은 키째 strip, 빈 필드는 떼고 값은 보존", () => {
    const keep = normalizeGiftDisasterLoss(item({ giftDisasterLoss: { lossValue: 4e7, compensatedValue: 0, disasterType: "", disasterDate: "" } }));
    expect(keep.giftDisasterLoss).toEqual({ lossValue: 4e7 });
    const full = normalizeGiftDisasterLoss(item({ giftDisasterLoss: { lossValue: 4e7, compensatedValue: 1e7, disasterType: "fire", disasterDate: "2025-04-20" } }));
    expect(full.giftDisasterLoss).toEqual({ lossValue: 4e7, compensatedValue: 1e7, disasterType: "fire", disasterDate: "2025-04-20" });
    expect("giftDisasterLoss" in normalizeGiftDisasterLoss(item({ giftDisasterLoss: { lossValue: 0, disasterDate: "2025-04-20" } }))).toBe(false);
    for (const flag of ["isAggregationExcludedGift", "isStatutoryFormulaValue"]) {
      const out = normalizeGiftDisasterLoss(item({ [flag]: true, giftDisasterLoss: { lossValue: 4e7, disasterDate: "2025-04-20" } }));
      expect("giftDisasterLoss" in out, flag).toBe(false);
    }
    const none = item({});
    expect(normalizeGiftDisasterLoss(none)).toBe(none);

    // buildGiftTaxInput: 일반 재산 + 주식 배열을 합친 giftItems 전체에 적용
    const built = buildGiftTaxInput(
      form(
        [item({ id: "a", giftDisasterLoss: { lossValue: 4e7, disasterDate: "2025-04-20" } }), item({ id: "n", isAggregationExcludedGift: true, giftDisasterLoss: { lossValue: 4e7, disasterDate: "2025-04-20" } })],
        [item({ id: "s", category: "listed_stock", giftDisasterLoss: { lossValue: 0 } })],
      ),
    );
    const byId = Object.fromEntries(built.giftItems.map((i) => [i.id, i]));
    expect(byId.a.giftDisasterLoss).toEqual({ lossValue: 4e7, disasterDate: "2025-04-20" });
    expect(byId.n.giftDisasterLoss).toBeUndefined();
    expect(byId.s.giftDisasterLoss).toBeUndefined();
  });
});

describe("GL 공용 술어 giftDisasterLossIssue", () => {
  const it0 = (loss: unknown, extra: Record<string, unknown> = {}) => ({ id: "b", name: "건물", giftDisasterLoss: loss as never, ...extra });
  it("GL-10 2009.1.1. 전 증여는 「증여받은 날부터 3월」 — 2008-12-15 → 신고기한 2009-03-15(일)→03-16", () => {
    expect(giftDisasterLossIssue(it0({ lossValue: 1e7, disasterDate: "2009-03-16" }), "2008-12-15")).toBeNull();
    const late = giftDisasterLossIssue(it0({ lossValue: 1e7, disasterDate: "2009-03-17" }), "2008-12-15");
    expect(late?.field).toBe("disasterDate");
    expect(late?.message).toContain("신고기한(2009-03-16)");
    // 2009.1.1. 이후는 달의 말일부터 3개월
    expect(giftDisasterLossIssue(it0({ lossValue: 1e7, disasterDate: "2009-04-30" }), "2009-01-01")).toBeNull();
    expect(giftDisasterLossIssue(it0({ lossValue: 1e7, disasterDate: "2009-05-01" }), "2009-01-01")?.field).toBe("disasterDate");
  });
  it("대상이 아닌 재산·입력 없음은 null · 우선순위 손실가액 → 재난일 → 보전 → 기한 → 상한", () => {
    expect(giftDisasterLossIssue(it0(undefined), GIFT_DATE)).toBeNull();
    expect(giftDisasterLossIssue(it0({ lossValue: 0 }, { isAggregationExcludedGift: true }), GIFT_DATE)).toBeNull();
    expect(giftDisasterLossIssue(it0({ lossValue: 0 }), GIFT_DATE)?.field).toBe("lossValue");
    expect(giftDisasterLossIssue(it0({ lossValue: 1e7 }), GIFT_DATE)?.field).toBe("disasterDate");
    expect(giftDisasterLossIssue(it0({ lossValue: 1e7, compensatedValue: 2e7, disasterDate: "2030-01-01" }), GIFT_DATE)?.field).toBe("compensatedValue");
    expect(giftDisasterLossIssue(it0({ lossValue: 1e7, disasterDate: "2025-04-20" }), GIFT_DATE, 5e6)?.field).toBe("lossValue");
    expect(giftDisasterLossIssue(it0({ lossValue: 1e7, disasterDate: "2025-04-20" }), GIFT_DATE, 1e7)).toBeNull();
    // 평가액을 모르면(생략) 상한은 검사하지 않는다 — 엔진이 cap
    expect(giftDisasterLossIssue(it0({ lossValue: 1e12, disasterDate: "2025-04-20" }), GIFT_DATE)).toBeNull();
  });
});
