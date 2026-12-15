/**
 * anchor — (A) 증여 마법사 → 양도 API(④·⑬·⑫·⑭) 부담부증여 사전증여 행의 「그 회차 혼인·출산 공제액」(부표 3 ⑨) 운반.
 *
 * 증여 화면 행의 `roundMarriageBirthDeduction`이 양도 API body의 `burdenedGiftInfo.priorGiftsWithin10Years`에 실리고,
 * `burdenedGiftInfoSchema`(⑫)가 침묵 strip하지 않으며, 양도 route(⑭)가 엔진까지 넘겨 §53의2 재차감이 닿는지 본다.
 * 값 규칙 — 1억·0은 그대로, undefined는 키를 싣지 않는다(0 보존 · 자동 채움 금지).
 * 시료: 증여일 2025-06-01 · 증여자 부 · 사전증여 2024-03-01 1.5억.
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

const prior = (extra: Record<string, unknown> = {}) => ({
  giftDate: "2024-03-01",
  isHeir: false,
  giftAmount: 150_000_000,
  giftTaxPaid: 0,
  donor: "father",
  giftTaxBase: 10_000_000,
  computedTax: 1_000_000,
  ...extra,
});

const makeForm = (priors: unknown[]) =>
  ({ ...INITIAL_FORM, giftDate: "2025-06-01", donor: "father", giftItems: [apt], priorGifts: priors }) as unknown as FormState;

type GiftTaxEcho = { deduction: number; taxBase: number };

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

async function giftTaxOf(form: FormState) {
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
  return { body, gt: gt as GiftTaxEcho };
}

const rows = (body: Record<string, unknown>) =>
  (body.burdenedGiftInfo as { priorGiftsWithin10Years: Array<Record<string, unknown>> }).priorGiftsWithin10Years;

describe("(A) 부담부증여 사전증여 행 — 그 회차 혼인·출산 공제액 운반", () => {
  it("RA-1 칸 1억·0·undefined가 body에 1억·0·생략으로 실리고 ⑫ safeParse 뒤에도 그대로다", () => {
    const body = buildGiftBurdenedTransferBody(
      apt,
      makeForm([
        prior({ giftDate: "2024-02-01", roundMarriageBirthDeduction: 100_000_000 }),
        prior({ giftDate: "2024-03-01", roundMarriageBirthDeduction: 0 }),
        prior({ giftDate: "2024-04-01" }),
      ]),
    );
    const r = rows(body);
    expect(r[0].roundMarriageBirthDeduction).toBe(100_000_000);
    expect(r[1].roundMarriageBirthDeduction).toBe(0);
    expect("roundMarriageBirthDeduction" in r[2]).toBe(false);

    const parsed = burdenedGiftInfoSchema.safeParse(body.burdenedGiftInfo);
    expect(parsed.success).toBe(true);
    const p = (parsed.success ? parsed.data.priorGiftsWithin10Years : []) ?? [];
    expect(p[0].roundMarriageBirthDeduction).toBe(100_000_000);
    expect(p[1].roundMarriageBirthDeduction).toBe(0);
    expect("roundMarriageBirthDeduction" in p[2]).toBe(false);
  });

  it("RA-2 음수·소수는 ⑫가 거부한다", () => {
    const body = buildGiftBurdenedTransferBody(apt, makeForm([prior({ roundMarriageBirthDeduction: 1 })]));
    const info = body.burdenedGiftInfo as { priorGiftsWithin10Years: Array<Record<string, unknown>> };
    for (const bad of [-1, 1.5]) {
      const x = { ...info, priorGiftsWithin10Years: [{ ...info.priorGiftsWithin10Years[0], roundMarriageBirthDeduction: bad }] };
      expect(burdenedGiftInfoSchema.safeParse(x).success).toBe(false);
    }
  });

  it("RA-3 route(⑭)까지 닿아 칸 1억이면 과세표준이 칸 0보다 작다 · 칸 0은 미입력과 같다", async () => {
    const zero = await giftTaxOf(makeForm([prior({ roundMarriageBirthDeduction: 0 })]));
    const none = await giftTaxOf(makeForm([prior()]));
    const hundred = await giftTaxOf(makeForm([prior({ roundMarriageBirthDeduction: 100_000_000 })]));
    expect(none.gt.taxBase).toBe(zero.gt.taxBase);
    expect(hundred.gt.taxBase).toBeLessThan(zero.gt.taxBase);
    expect(hundred.gt.deduction - zero.gt.deduction).toBe(100_000_000);
  });
});
