/**
 * anchor — 증여 마법사 부담부증여 → 양도세 route(④) 증여세 요약의 사전증여 전달.
 *
 * 종전 ④는 사전증여 행에서 날짜·금액·납부세액 3개만 실었다. 엔진(`burdened-gift-gift-tax.ts`)은 그 목록을 전부
 * 이번 증여자 것으로 보므로 (a) 다른 증여자의 증여까지 §47② 합산됐고 (b) ⑤ 과세표준·⑦ 산출세액이 빠져 §58 공제가 0이었다.
 * 시료: 아파트 시가 5억 · 채무 2억(무상이전분 3억) · 증여일 2024-03-01 · 증여자 부(직계존속) · 사전증여 2021-06-01 1억.
 * ⚠️ 수치는 mock 세율표 실측값이다(법정 세액 단정 아님) — 합산 여부·공제 유무를 가르는 상대 비교가 핵심.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { buildGiftBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { INITIAL_FORM, type FormState } from "@/components/calc/gift-tax-form-shared";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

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

const prior = (donor: string, extra: Record<string, unknown> = {}) => ({
  giftDate: "2021-06-01",
  isHeir: false,
  giftAmount: 100_000_000,
  giftTaxPaid: 0,
  donor,
  giftTaxBase: 50_000_000,
  computedTax: 5_000_000,
  ...extra,
});

const makeForm = (priors: unknown[], extra: Record<string, unknown> = {}) =>
  ({ ...INITIAL_FORM, giftDate: "2024-03-01", donor: "father", giftItems: [apt], priorGifts: priors, ...extra }) as unknown as FormState;

type GiftTaxEcho = { deduction: number; priorUsedDeduction?: number; taxBase: number; computedTax: number; priorGiftCredit?: number; finalTax: number };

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

const info = (body: Record<string, unknown>) => body.burdenedGiftInfo as Record<string, unknown>;

describe("④ 부담부증여 증여세 요약 — 사전증여는 §47② 합산 대상(같은 증여자)만", () => {
  it("PG-1 다른 증여자(6촌 이내 혈족) 사전증여는 body에 싣지 않고 증여세에 합산되지 않는다 — 사전증여 없음과 같은 값", async () => {
    const none = await giftTaxOf(makeForm([]));
    const other = await giftTaxOf(makeForm([prior("other_relative")]));
    expect(info(other.body).priorGiftsWithin10Years).toEqual([]);
    expect(other.gt.taxBase).toBe(none.gt.taxBase);
    expect(other.gt.computedTax).toBe(none.gt.computedTax);
    expect(other.gt.finalTax).toBe(none.gt.finalTax);
    expect(none.gt.taxBase).toBe(250_000_000);
  });

  it("PG-2 같은 증여자 회차는 ⑤ 과세표준·⑦ 산출세액까지 실려 §58 기납부세액공제가 적용된다", async () => {
    const same = await giftTaxOf(makeForm([prior("father")]));
    expect(info(same.body).priorGiftsWithin10Years).toEqual([
      { giftDate: "2021-06-01", giftAmount: 100_000_000, giftTaxPaid: 0, computedTax: 5_000_000, giftTaxBase: 50_000_000 },
    ]);
    expect(same.gt.taxBase).toBe(350_000_000);
    expect(same.gt.priorGiftCredit).toBe(5_000_000); // Min(직전 산출세액 5백만, 금번 6천만 × 5천만/3.5억 = 8,571,428)
  });

  it("PG-3 「다른 사람」을 묻는 그룹(6촌 이내 혈족)에서 다르다고 답한 회차는 합산 제외 — 같다고 답하면 합산", async () => {
    const donor = { donor: "other_relative" };
    const none = await giftTaxOf(makeForm([], donor));
    const diff = await giftTaxOf(makeForm([prior("other_relative", { sameDonorAsCurrent: false })], donor));
    const same = await giftTaxOf(makeForm([prior("other_relative", { sameDonorAsCurrent: true })], donor));
    expect(info(diff.body).priorGiftsWithin10Years).toEqual([]);
    expect(diff.gt.taxBase).toBe(none.gt.taxBase);
    expect(info(same.body).priorGiftsWithin10Years).toHaveLength(1);
    expect(same.gt.taxBase).toBeGreaterThan(none.gt.taxBase);
  });

  it("PG-4 합산되지 않는 증여의 기사용 공제(§53 후단, 주 건과 같은 칸)가 ④로 전달돼 한도에서 빠진다", async () => {
    const r = await giftTaxOf(makeForm([prior("other_relative")], { priorUsedDeduction: "30000000" }));
    expect(info(r.body).priorUsedDeduction).toBe(30_000_000);
    expect(r.gt.priorUsedDeduction).toBe(30_000_000);
    expect(r.gt.deduction).toBe(20_000_000);
    expect(r.gt.taxBase).toBe(280_000_000);
  });

  it("PG-5 기사용 공제 공란·0은 싣지 않는다", () => {
    const body = buildGiftBurdenedTransferBody(apt, makeForm([], { priorUsedDeduction: "" }));
    expect(info(body).priorUsedDeduction).toBeUndefined();
  });
});
