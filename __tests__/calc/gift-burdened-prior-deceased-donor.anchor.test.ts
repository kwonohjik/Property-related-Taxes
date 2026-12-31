/**
 * anchor — 증여 마법사 → 양도 API(④·⑫·⑭) 부담부증여 사전증여 행의 「증여자 사망일」 운반.
 *
 * 증여세 엔진(`aggregatePriorGiftsForGift`)은 이번 증여일 전에 사망한 증여자의 회차를 §47② 합산에서 빼고
 * (재산-58·재삼46014-1228), 직전 회차에 함께 합산됐던 몫만큼 §58 공제를 가액 비율로 줄인다(서일46014-11750).
 * 부담부증여 경로가 `donorDeceasedDate`를 싣지 않으면 사망자 회차가 합산돼 증여세 과세표준이 부풀었다(주 건과 불일치).
 * 시료: 이번 증여일 2025-06-01 · 이번 증여자 모 · 아파트 5억(채무 2억 인수).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { buildGiftBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { INITIAL_FORM, type FormState } from "@/components/calc/gift-tax-form-shared";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { burdenedGiftInfoSchema } from "@/lib/api/transfer-tax-burdened-gift-schema";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const apt = {
  id: "apt-1",
  category: "real_estate_apartment",
  name: "아파트",
  standardPrice: 400_000_000,
  marketValue: 500_000_000,
  leaseDeposit: 0,
  mortgageAmount: 200_000_000,
  assumedDebtForGift: 200_000_000,
  monthlyRent: 0,
  burdenedGiftTransferTax: {
    acquisitionDate: new Date("2021-01-01"),
    standardPriceAtAcquisition: 100_000_000,
    acquisitionMethod: "converted",
    isOneHousehold: false,
    householdHousingCount: 2,
    isRegulatedArea: false,
    wasRegulatedAtAcquisition: false,
    residencePeriodMonths: 0,
  },
} as unknown as EstateItem;

/** 부(父)의 앞 회차 — 2021-03-01 1억(공제 5천만 → 과세표준 5천만 · 산출세액 5백만) */
const fatherRow = (extra: Record<string, unknown> = {}) => ({
  giftDate: "2021-03-01",
  isHeir: false,
  giftAmount: 100_000_000,
  giftTaxPaid: 4_850_000,
  donor: "father",
  giftTaxBase: 50_000_000,
  computedTax: 5_000_000,
  ...extra,
});

const makeForm = (priors: unknown[]) =>
  ({ ...INITIAL_FORM, giftDate: "2025-06-01", donor: "mother", giftItems: [apt], priorGifts: priors }) as unknown as FormState;

type GiftTaxEcho = { deduction: number; taxBase: number; computedTax: number; priorGiftCredit?: number; finalTax: number };

function findGiftTax(o: unknown, depth = 0): GiftTaxEcho | undefined {
  if (!o || typeof o !== "object" || depth > 8) return undefined;
  const rec = o as Record<string, unknown>;
  const gt = rec.giftTax as (GiftTaxEcho & { besshi10Rows?: unknown }) | undefined;
  if (gt && gt.besshi10Rows) return gt;
  for (const k of Object.keys(rec)) {
    const r = findGiftTax(rec[k], depth + 1);
    if (r) return r;
  }
  return undefined;
}

async function giftTaxOf(form: FormState): Promise<GiftTaxEcho> {
  const body = buildGiftBurdenedTransferBody(apt, form);
  const res = await POST(
    new NextRequest("http://x/api/calc/transfer", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    }),
  );
  expect(res.status).toBe(200);
  const gt = findGiftTax(await res.json());
  expect(gt).toBeDefined();
  return gt as GiftTaxEcho;
}

const rows = (body: Record<string, unknown>) =>
  (body.burdenedGiftInfo as { priorGiftsWithin10Years: Array<Record<string, unknown>> }).priorGiftsWithin10Years;

describe("부담부증여 사전증여 행 — 증여자 사망일 운반 (재산-58·서일46014-11750)", () => {
  it("DD-1 사망일이 있는 행만 body에 실리고 ⑫ safeParse 뒤에도 남는다(침묵 strip 없음)", () => {
    const body = buildGiftBurdenedTransferBody(
      apt,
      makeForm([fatherRow({ donorDeceasedDate: "2023-01-01" }), fatherRow({ giftDate: "2022-03-01" })]),
    );
    const r = rows(body);
    expect(r[0].donorDeceasedDate).toBe("2023-01-01");
    expect("donorDeceasedDate" in r[1]).toBe(false);

    const parsed = burdenedGiftInfoSchema.safeParse(body.burdenedGiftInfo);
    expect(parsed.success).toBe(true);
    const p = (parsed.success ? parsed.data.priorGiftsWithin10Years : []) ?? [];
    expect(p[0].donorDeceasedDate).toBe("2023-01-01");
    expect("donorDeceasedDate" in p[1]).toBe(false);
  });

  it("DD-2 ⑫는 증여 API와 같은 규칙으로 거부한다 — 형식 오류 · 그 회차 증여일 이전·당일 사망", () => {
    const body = buildGiftBurdenedTransferBody(apt, makeForm([fatherRow({ donorDeceasedDate: "2023-01-01" })]));
    const info = body.burdenedGiftInfo as { priorGiftsWithin10Years: Array<Record<string, unknown>> };
    for (const bad of ["2023/01/01", "2021-03-01", "2020-12-31"]) {
      const x = { ...info, priorGiftsWithin10Years: [{ ...info.priorGiftsWithin10Years[0], donorDeceasedDate: bad }] };
      expect(burdenedGiftInfoSchema.safeParse(x).success).toBe(false);
    }
  });

  it("DD-3 이번 증여일 전 사망한 부(父)의 회차는 합산되지 않는다 — 앞 회차가 없을 때와 같다", async () => {
    const none = await giftTaxOf(makeForm([]));
    const deceased = await giftTaxOf(makeForm([fatherRow({ donorDeceasedDate: "2023-01-01" })]));
    const alive = await giftTaxOf(makeForm([fatherRow()]));
    expect(deceased.taxBase).toBe(none.taxBase);
    expect(deceased.computedTax).toBe(none.computedTax);
    expect(deceased.finalTax).toBe(none.finalTax);
    // 대조: 사망일이 없으면 합산돼 과세표준이 1억 커진다(공제 한도는 앞 회차에서 5천만을 이미 썼다)
    expect(alive.taxBase).toBeGreaterThan(none.taxBase);
  });

  it("DD-4 이번 증여일 당일·이후 사망은 합산 유지 — 사망일이 없을 때와 같다", async () => {
    const alive = await giftTaxOf(makeForm([fatherRow()]));
    for (const d of ["2025-06-01", "2026-01-01"]) {
      const after = await giftTaxOf(makeForm([fatherRow({ donorDeceasedDate: d })]));
      expect(after.taxBase).toBe(alive.taxBase);
      expect(after.finalTax).toBe(alive.finalTax);
    }
  });

  it("DD-5 직전 회차(모)에 함께 합산됐던 사망자(부) 몫만큼 §58 공제 대상 산출세액을 가액 비율로 줄인다", async () => {
    // 부 2018-03-01 1억(2022-01-01 사망) → 모 2021-03-01 1억(부 회차와 합산: 과세표준 1.5억 · 산출세액 2천만)
    const father = fatherRow({ giftDate: "2018-03-01", giftTaxBase: 50_000_000, computedTax: 5_000_000 });
    const mother = {
      ...fatherRow({ giftDate: "2021-03-01", donor: "mother" }),
      giftTaxBase: 150_000_000,
      computedTax: 20_000_000,
    };
    const withDeath = await giftTaxOf(makeForm([{ ...father, donorDeceasedDate: "2022-01-01" }, mother]));
    const onlyMother = await giftTaxOf(makeForm([mother]));
    // 합산 대상은 모 회차뿐이라 과세표준은 같다(4억 − 공제 5천만 = 3.5억)
    expect(withDeath.taxBase).toBe(350_000_000);
    expect(onlyMother.taxBase).toBe(350_000_000);
    // §58 공제 대상: 모 회차 산출세액 2천만 × 생존(모)분 1억 / (모 1억 + 부 1억) = 1천만 — 사망 사실이 없으면 2천만 전액
    expect(withDeath.priorGiftCredit).toBe(10_000_000);
    expect(onlyMother.priorGiftCredit).toBe(20_000_000);
  });
});

describe("인수채무 = 증여재산가액(전액 양도) — 앞 증여를 싣지 않는다 (사용자 결정 2026-12-25)", () => {
  const full = { ...apt, mortgageAmount: 500_000_000, assumedDebtForGift: 500_000_000 } as unknown as EstateItem;
  // 같은 날 행끼리 만료 표시가 달라 §58① 단서 게이트에 걸리는 조합
  const mixed = [fatherRow({ donor: "mother", giftTaxTimeBarred: true }), fatherRow({ donor: "mother" })];
  const bodyOf = (item: EstateItem) => buildGiftBurdenedTransferBody(item, { ...makeForm(mixed), giftItems: [item] } as FormState);
  const status = async (item: EstateItem) =>
    (await POST(new NextRequest("http://x/api/calc/transfer", { method: "POST", body: JSON.stringify(bodyOf(item)), headers: { "content-type": "application/json" } }))).status;

  it("FD-1 양도 route가 앞 증여 때문에 막히지 않는다", async () => {
    expect(rows(bodyOf(full))).toBeUndefined();
    expect(await status(full)).toBe(200);
  });

  it("FD-2 대조 — 증여분이 있으면(채무 2억) 싣고, 같은 앞 증여로 막힌다", async () => {
    expect(rows(bodyOf(apt))).toHaveLength(2);
    expect(await status(apt)).toBe(400);
  });

  it("FD-3 채무(2억)를 뺀 3억이 모두 비과세면 싣지 않아 막히지 않는다 (사용자 결정 2026-12-26)", async () => {
    const exempt = (v: number) =>
      buildGiftBurdenedTransferBody(apt, {
        ...makeForm(mixed), giftItems: [apt], exemptionItems: [{ ruleId: "gift_disabled_trust", claimedAmount: v }],
      } as FormState);
    expect(rows(exempt(300_000_000))).toBeUndefined();
    expect(rows(exempt(299_999_999))).toHaveLength(2);
    const res = await POST(new NextRequest("http://x/api/calc/transfer", { method: "POST", body: JSON.stringify(exempt(300_000_000)), headers: { "content-type": "application/json" } }));
    expect(res.status).toBe(200);
  });
});
