/**
 * anchor — 양도세 부담부증여 수증자 증여세 표 「신고세액공제 (N%)」 율 표시 (RO2612 별건 3, 2026-12-10).
 *
 * 결함: `BurdenedGiftGiftTaxRows`가 라벨을 「신고세액공제 (3%)」로 고정했다. 금액(`filingCredit`)은 calcGiftTax가
 *   증여일(= 양도일) 기준 §69 연도율로 계산하므로, 2019.1.1. 전 증여일이면 표의 율이 실제 공제율(10%·7%·5%)과 달랐다.
 * 수정(사용자 결정 3): 결과 `giftTax.filingCreditRate`(calcGiftTax `creditDetail.filingCreditRate` echo — 산식 불변)를
 *   ratePercent로 표시. 필드가 없는 옛 이력은 율 없이 「신고세액공제」만.
 *
 * 시료 A(엔진): 증여재산 10억 · 채무 3억 · 직계존속(성년) → 과세표준 6.5억 · 산출세액 135,000,000(연도 무관).
 * 시료 B(화면 경로): 주택 단건 부담부증여 · 양도일 2017-06-01 — ⑧(collectStepIssues 0~4) 통과 → ④⑬ → route → 결과 → 행.
 *   2019 전 증여일 부담부증여가 양도세 화면에서 입력·계산되는 경로임을 함께 고정한다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { buildBurdenedGiftGiftTax } from "@/lib/tax-engine/burdened-gift-gift-tax";
import { parseISO } from "@/lib/tax-engine/utc-date";
import { BurdenedGiftGiftTaxRows } from "@/components/calc/results/transfer/BurdenedGiftGiftTaxRows";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferBurdenedGiftBreakdown } from "@/lib/tax-engine/types/transfer-burdened-gift.types";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
afterEach(cleanup);

type GiftTax = NonNullable<TransferBurdenedGiftBreakdown["giftTax"]>;

const engine = (date: string) =>
  buildBurdenedGiftGiftTax({
    info: { donorRelation: "lineal_ascendant_adult" } as Parameters<typeof buildBurdenedGiftGiftTax>[0]["info"],
    giftDate: parseISO(date),
    giftValuationMax: 1_000_000_000,
    assumedDebtAmount: 300_000_000,
    gratuitousPortion: 700_000_000,
  })!;

const filingRowLabel = (gt: GiftTax) => {
  const { container } = render(
    <table><tbody><BurdenedGiftGiftTaxRows giftTax={gt} /></tbody></table>,
  );
  const tds = Array.from(container.querySelectorAll("tr"))
    .map((tr) => tr.querySelector("td")?.textContent ?? "")
    .filter((t) => t.includes("신고세액공제"));
  cleanup();
  return tds.map((t) => t.trim());
};

describe("엔진 echo — giftTax.filingCreditRate (산출세액 135,000,000 · 공제액 불변)", () => {
  // [증여일, 율, 공제액, 라벨]
  const cases: [string, number, number, string][] = [
    ["2016-06-01", 0.1, 13_500_000, "└ 신고세액공제 (10%)"],
    ["2017-06-01", 0.07, 9_450_000, "└ 신고세액공제 (7%)"],
    ["2018-06-01", 0.05, 6_750_000, "└ 신고세액공제 (5%)"],
    ["2025-06-01", 0.03, 4_050_000, "└ 신고세액공제 (3%)"],
  ];
  for (const [date, rate, credit, label] of cases) {
    it(`${date} → 율 ${rate} · 공제 ${credit.toLocaleString()} · 표 「${label}」`, () => {
      const gt = engine(date);
      expect(gt.computedTax).toBe(135_000_000);
      expect(gt.filingCredit).toBe(credit);
      expect(gt.filingCreditRate).toBe(rate);
      expect(filingRowLabel(gt)).toEqual([label]);
    });
  }
});

describe("옛 이력(필드 없음) — 율 없이 「신고세액공제」만", () => {
  it("filingCreditRate 없는 저장 결과 → 「└ 신고세액공제」 (3% 가정 표시 안 함)", () => {
    const { filingCreditRate: _omit, ...legacy } = engine("2017-06-01");
    void _omit;
    expect(filingRowLabel(legacy as GiftTax)).toEqual(["└ 신고세액공제"]);
  });
});

// ── 시료 B: 화면 경로 (2017 증여일)
const BG = {
  transferType: "burdened_gift",
  bgValuationMode: "sangjeungbeop_standard",
  bgDonorRelation: "lineal_descendant",
  bgLendingDepositTotal: "300000000",
  bgMortgageDebtAmount: "300000000",
  standardPriceAtTransfer: "1000000001",
  standardPriceAtAcq: "500000001",
};
const form = (transferDate: string, filingDate: string): TransferFormData =>
  ({
    transferDate,
    filingDate,
    assets: [
      {
        ...makeDefaultAsset(1),
        addressJibun: "서울 강남구 테스트동 1-1",
        assetKind: "housing",
        acquisitionCause: "purchase",
        acquisitionDate: "2009-03-01",
        ownershipNumerator: "100",
        ownershipDenominator: "100",
        ...BG,
      } as AssetForm,
    ],
    houses: [],
    presaleRights: [],
    contractTotalPrice: "1000000000",
    totalTransferExpense: "0",
    householdHousingCount: "1",
    isOneHousehold: false,
    householdNoPresaleRightsConfirmed: true,
    householdNoOtherHousesConfirmed: true,
  }) as unknown as TransferFormData;

async function run(f: TransferFormData) {
  const cap: { body?: Record<string, unknown> } = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init?: RequestInit) => {
      cap.body = JSON.parse(String(init?.body));
      return { ok: true, json: async () => ({ mode: "single", result: {} }) } as unknown as Response;
    }),
  );
  await callTransferTaxAPI(f);
  vi.unstubAllGlobals();
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        isRegulatedArea: false,
        wasRegulatedAtAcquisition: false,
        isUnregistered: false,
        isNonBusinessLand: false,
        annualBasicDeductionUsed: 0,
        ...cap.body,
        isOneHousehold: false,
        householdHousingCount: 1,
        residencePeriodMonths: 0,
      }),
    }),
  );
  const json = (await res.json()) as { data?: { result?: { transferBurdenedGiftBreakdown?: TransferBurdenedGiftBreakdown } } };
  return { status: res.status, giftTax: json.data?.result?.transferBurdenedGiftBreakdown?.giftTax };
}

describe("화면 경로 — 2017-06-01 양도(증여)일 부담부증여", () => {
  it("⑧ 0~4단계 통과 → route 200 → giftTax.filingCreditRate 0.07 · 표 「신고세액공제 (7%)」", async () => {
    const f = form("2017-06-01", "2017-08-31");
    expect([0, 1, 2, 3, 4].flatMap((st) => collectStepIssues(st, f))).toEqual([]);
    const { status, giftTax } = await run(f);
    expect(status).toBe(200);
    expect(giftTax?.filingCreditRate).toBe(0.07);
    expect(filingRowLabel(giftTax!)).toEqual(["└ 신고세액공제 (7%)"]);
  });

  it("짝: 2025-06-01 → 0.03 · 「신고세액공제 (3%)」", async () => {
    const f = form("2025-06-01", "2025-08-31");
    expect([0, 1, 2, 3, 4].flatMap((st) => collectStepIssues(st, f))).toEqual([]);
    const { status, giftTax } = await run(f);
    expect(status).toBe(200);
    expect(giftTax?.filingCreditRate).toBe(0.03);
    expect(filingRowLabel(giftTax!)).toEqual(["└ 신고세액공제 (3%)"]);
  });
});
