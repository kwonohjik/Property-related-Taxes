/**
 * 증여세 과소신고 — 신고한 과세표준·신고서에 합산하지 않은 앞 증여·신고서에서 뺀 기납부세액이 ④ → ⑫ Zod → route를 지나 엔진에 닿고,
 * ⑧(폼)과 ⑩(Zod)이 같은 문구로 막는다. 기대값은 엔진 anchor(gift/filing-credit-reported-base.anchor.test.ts)와 같다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/gift/route";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { EstateItem, GiftTaxResult, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

beforeEach(() => vi.clearAllMocks());

const cash = (v: number, over: Partial<EstateItem> = {}) => ({ id: `g${v}`, category: "cash", name: "현금", marketValue: v, ...over }) as EstateItem;
const prior = (over: Partial<PriorGift> = {}): PriorGift =>
  ({ giftDate: "2020-05-01", donor: "father", isHeir: true, giftAmount: 400_000_000, giftTaxBase: 350_000_000, computedTax: 60_000_000, giftTaxPaid: 58_200_000, ...over }) as PriorGift;
const form = (over: Partial<FormState>): FormState => ({
  ...INITIAL_FORM, giftDate: "2024-03-15", donor: "father", giftItems: [cash(1_000_000_000)] as FormState["giftItems"],
  isUnderReported: true, originalFiledTax: "101850000", ...over,
});
const fe8 = (f: FormState) => validateStep(3, f);
async function post(body: object) {
  const res = await POST(new NextRequest("http://localhost/api/calc/gift", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: (await res.json()) as { result?: GiftTaxResult; simultaneousResults?: GiftTaxResult[]; error?: unknown; issues?: { path: string[]; message: string }[] } };
}
const NEED_BASE = "신고한 과세표준을 입력하세요";
const NEED_CREDIT = "신고서에서 뺀 기납부세액을 입력하세요";

describe("폼 → ④ → ⑫ → route → 엔진", () => {
  it("GR-1 신고한 과세표준 5.5억 → 공제 3,907,894 · 결정세액 221,092,106 (키가 빠지면 6,750,000)", async () => {
    const f = form({ reportedTaxBase: "550,000,000" });
    expect(fe8(f)).toBeNull();
    const { status, json } = await post(buildGiftTaxInput(f));
    expect(status, JSON.stringify(json)).toBe(200);
    expect(json.result!.creditDetail.filingCredit).toBe(3_907_894);
    expect(json.result!.finalTax).toBe(221_092_106);
    expect(json.result!.underreportPenalty).toBe(11_924_210);
  });

  it("GR-2 신고서에 합산하지 않은 앞 증여 표시가 닿는다 → 4,263,157", async () => {
    const f = form({ giftItems: [cash(600_000_000)] as FormState["giftItems"], priorGifts: [prior({ filedGiftTaxBase: 0 })], reportedTaxBase: "600000000" });
    expect(fe8(f)).toBeNull();
    const { status, json } = await post(buildGiftTaxInput(f));
    expect(status, JSON.stringify(json)).toBe(200);
    expect(json.result!.creditDetail.filingCredit).toBe(4_263_157);
  });

  it("GR-3 일부만 합산하면 기납부세액을 요구하고, 넣으면 그 금액을 뺀다", async () => {
    const f = form({
      giftItems: [cash(600_000_000)] as FormState["giftItems"], reportedTaxBase: "900000000",
      priorGifts: [prior({ giftDate: "2018-05-01", giftAmount: 200_000_000, giftTaxBase: 150_000_000, computedTax: 20_000_000, filedGiftTaxBase: 0 }), prior({ giftTaxBase: 550_000_000, computedTax: 105_000_000 })],
    });
    expect(fe8(f)).toContain(NEED_CREDIT);
    const blocked = await post(buildGiftTaxInput(f));
    expect(blocked.status).toBe(400);
    expect(blocked.json.issues!.find((i) => i.path.join(".") === "creditInput.reportedPriorTaxCredit")!.message).toBe(fe8(f));
    const filled = { ...f, reportedPriorTaxCredit: "85000000" };
    expect(fe8(filled)).toBeNull();
    const ok = await post(buildGiftTaxInput(filled));
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect(ok.json.result!.creditDetail.filingCredit).toBe(4_493_478);
  });

  it("GR-4 결정 과세표준보다 크면 422 — 과다신고분을 빼라는 문구", async () => {
    const { status, json } = await post(buildGiftTaxInput(form({ reportedTaxBase: "950000001" })));
    expect(status).toBe(422);
    expect(String(json.error)).toContain("많이 신고한 금액을 뺀 과세표준을 넣으세요");
  });

  it("GR-5 동시증여 추가 건도 같은 검사·같은 계산", async () => {
    const sub = { ...INITIAL_FORM, simultaneousGiftForms: undefined, donor: "sibling", isUnderReported: true, originalFiledTax: "0", giftItems: [cash(300_000_000)] };
    const f = form({ isUnderReported: false, originalFiledTax: "", simultaneousGiftForms: [sub] as unknown as FormState["simultaneousGiftForms"] });
    expect(fe8(f)).toContain(NEED_BASE);
    const body = (g: FormState) => {
      const [first, ...rest] = buildSimultaneousGiftInputs(g);
      return { ...first, simultaneousGiftForms: rest };
    };
    expect((await post(body(f))).status).toBe(400);
    const filled = form({ ...f, simultaneousGiftForms: [{ ...sub, reportedTaxBase: "145000000" }] as unknown as FormState["simultaneousGiftForms"] });
    expect(fe8(filled)).toBeNull();
    const { status, json } = await post(body(filled));
    expect(status, JSON.stringify(json)).toBe(200);
    expect(json.result!.creditDetail.filingCredit).toBe(6_750_000);
    // 과세표준 2.9억 · 산출 48,000,000 → 절반 24,000,000 × 3%
    expect(json.simultaneousResults![0].creditDetail.filingCredit).toBe(720_000);
  });
});

describe("언제 요구하나 — ⑧ = ⑩", () => {
  const STARTUP = { specialTreatment: "startup", specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65" } as const;
  const EXCLUDED = { giftItems: [cash(1_000_000_000, { isAggregationExcludedGift: true })] as FormState["giftItems"] };
  it.each<[string, Partial<FormState>, boolean]>([
    ["일반분", {}, true],
    ["특례 요건 미충족(투자 미완료) — 일반분이 된다", { ...STARTUP, startupInvestmentCompleted: false }, true],
    ["특례분만", { ...STARTUP, startupInvestmentCompleted: true }, false],
    ["합산배제분만", EXCLUDED, true],
    ["과소신고 아님", { isUnderReported: false }, false],
    ["무신고로 바꿈", { filingStatus: "none" }, false],
  ])("GR-6 %s", async (_n, over, needed) => {
    const f = form(over);
    if (needed) expect(fe8(f)).toContain(NEED_BASE);
    else expect(fe8(f)).toBeNull();
    const { status, json } = await post(buildGiftTaxInput(f));
    expect(status, JSON.stringify(json)).toBe(needed ? 400 : 200);
    if (needed) expect(json.issues!.map((i) => i.message)).toContain(fe8(f));
  });

  it("GR-6b 합산배제분만 — 신고한 과세표준이 닿아 공제 3,357,835 (키가 빠지면 6,930,000) · 앞 증여 표시가 남아도 기납부세액을 묻지 않는다", async () => {
    const f = form({ ...EXCLUDED, reportedTaxBase: "470000000", priorGifts: [prior({ filedGiftTaxBase: 0 }), prior({ giftDate: "2022-05-01" })] });
    expect(fe8(f)).toBeNull();
    const { status, json } = await post(buildGiftTaxInput(f));
    expect(status, JSON.stringify(json)).toBe(200);
    expect(json.result!.aggregationExcludedDetail!.totalCredit).toBe(3_357_835);
    expect((await post(buildGiftTaxInput({ ...f, reportedTaxBase: "970000001" }))).status).toBe(422);
  });

  it("GR-6c 합산배제 호가 둘 이상이면 과소신고만 ⑧·⑩이 같은 문구로 막는다", async () => {
    const two = { giftItems: [...EXCLUDED.giftItems, cash(500_000_000, { isAggregationExcludedGift: true, aggregationExcludedClass: "deemed_profit" })] as FormState["giftItems"] };
    const f = form({ ...two, reportedTaxBase: "1" });
    expect(fe8(f)).toContain("서식(신고)별로 나눠 계산하세요");
    const { status, json } = await post(buildGiftTaxInput(f));
    expect(status).toBe(400);
    expect(json.issues!.map((i) => i.message)).toContain(fe8(f));
    expect(fe8(form({ ...two, isUnderReported: false }))).toBeNull();
  });

  it("GR-7 0원 신고는 유효하다 — 빈칸과 다르다", async () => {
    const f = form({ reportedTaxBase: "0" });
    expect(fe8(f)).toBeNull();
    expect((await post(buildGiftTaxInput(f))).json.result!.creditDetail.filingCredit).toBe(0);
  });

  it("GR-8 ④ 과소신고가 아니면 셋 다 보내지 않고, 전부 합산·전부 제외면 기납부세액을 보내지 않는다", () => {
    const stale = { reportedTaxBase: "5", reportedPriorTaxCredit: "7", priorGifts: [prior({ filedGiftTaxBase: 0 })] };
    for (const over of [{ isUnderReported: false }, { filingStatus: "late" as const }]) {
      const b = buildGiftTaxInput(form({ ...stale, ...over }));
      expect([b.creditInput.reportedTaxBase, b.creditInput.reportedPriorTaxCredit, b.priorGiftsWithin10Years[0].filedGiftTaxBase]).toEqual([undefined, undefined, undefined]);
    }
    const all = buildGiftTaxInput(form(stale));
    expect([all.creditInput.reportedTaxBase, all.creditInput.reportedPriorTaxCredit, all.priorGiftsWithin10Years[0].filedGiftTaxBase]).toEqual([5, undefined, 0]);
  });

  it("GR-9 새 칸이 없는 옛 이력·추가 건도 오류 없이 변환한다", () => {
    const old = form({});
    delete old.reportedTaxBase;
    delete old.reportedPriorTaxCredit;
    expect(buildGiftTaxInput(old).creditInput.reportedTaxBase).toBeUndefined();
    expect(fe8(old)).toContain(NEED_BASE);
  });
});
