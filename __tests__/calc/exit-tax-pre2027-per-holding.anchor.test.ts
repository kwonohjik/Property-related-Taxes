/**
 * 2026.12.31. 이전 출국분의 종목별 실제 양도 (ST-66 · 사용자 결정 Q-16) — 폼 → ④ body → ⑧ → route(⑫⑭) → 엔진
 *
 * 설계: docs/02-design/features/stock-review-high-D.engine.design.md §1.3 — 수치는 설계의 손계산이다(엔진 실행값 복사 아님).
 *
 *   시료 D: 코스닥 · 취득 10,000/주 · 출국일 2026-03-01 · A = 10,000주 시가 50,000 · B = 10,000주 시가 20,000
 *   A만: 과세표준 397,500,000 → 산출 84,375,000   ·   A+B: 497,500,000 → 109,375,000
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/stock-transfer/route";
import { buildExitTaxApiBody } from "@/lib/calc/stock-transfer-tax-api-foreign-exit";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { exitActual, exitForm, F1, H1 } from "../_helpers/exit-tax-2027-form";

async function post(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/stock-transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}

const errs = (f: StockTransferFormData) =>
  validateAllSteps(f)
    .filter((e) => e.severity === "error")
    .map((e) => e.message);

const sold = (shareCount: string, price = "30,000") => exitActual({ shareCount, pricePerShare: price });
const A = (over: Parameters<typeof H1>[0] = {}) => H1({ id: "a", stockName: "A", ...over });
const B = (over: Parameters<typeof H1>[0] = {}) =>
  H1({ id: "b", stockName: "B", departureDayMarketPrice: "20,000", ...over });

const form = (over: Partial<StockTransferFormData> = {}) =>
  exitForm({ etDepartureDate: "2026-03-01", etHoldings: [A()], ...over });
const perHolding = (over: Partial<StockTransferFormData> = {}) => form({ etActualTransferMode: "per_holding", ...over });
const global = (price: string, over: Partial<StockTransferFormData> = {}) =>
  form({ etActualTransferPricePerShare: price, ...over });

type Money = {
  incomeTax: number;
  adjustment?: number;
  foreignCredit?: number;
  finalTax: number;
  local: number;
};

/** ⑧ 통과 → route 200 → 세액 */
async function run(f: StockTransferFormData, e: Money) {
  expect(errs(f)).toEqual([]);
  const { status, json } = await post(buildExitTaxApiBody(f));
  expect(status, JSON.stringify(json.issues ?? json.error)).toBe(200);
  const r = json.result;
  expect(r.incomeTax).toBe(e.incomeTax);
  expect(r.adjustmentDeduction).toBe(e.adjustment);
  expect(r.foreignTaxCreditApplied).toBe(e.foreignCredit);
  expect(r.finalTax).toBe(e.finalTax);
  expect(r.localIncomeTax).toBe(e.local);
  expect(r.totalTax).toBe(e.finalTax + e.local);
  // 1호 단일 — 지방 공제 echo(2호·혼합 전용)는 싣지 않는다
  expect(r.localIncomeTaxCredit).toBeUndefined();
}

describe("ST-66 2026 출국 — 종목별 실제 양도", () => {
  const full = { incomeTax: 84_375_000, adjustment: 44_875_000, finalTax: 39_500_000, local: 3_950_000 };

  it("A1 A 전량 30,000 — 종목 공통(전역)", () => run(global("30,000"), full));

  it("A1' A 전량 30,000 — 종목별: 전역과 같은 값", () =>
    run(perHolding({ etHoldings: [A({ actualTransfer: sold("10,000") })] }), full));

  it("A2 A 100주만 30,000 — 종목별: 조정공제 500,000", async () => {
    const f = perHolding({ etHoldings: [A({ actualTransfer: sold("100") })] });
    const body = buildExitTaxApiBody(f) as Record<string, unknown> & { holdings: { actualTransfer?: unknown }[] };
    expect(body.holdings[0].actualTransfer).toBeDefined();
    expect(body.actualTransferPricePerShare).toBeUndefined();
    await run(f, { incomeTax: 84_375_000, adjustment: 500_000, finalTax: 83_875_000, local: 8_387_500 });
    // 대조: 같은 단가를 전역으로 넣으면 전량 양도로 계산된다
    await run(global("30,000"), full);
  });

  it("A3 A·B 중 A만 전량 30,000", async () => {
    const holdings = [A({ actualTransfer: sold("10,000") }), B()];
    await run(perHolding({ etHoldings: holdings }), {
      incomeTax: 109_375_000,
      adjustment: 49_875_000,
      finalTax: 59_500_000,
      local: 5_950_000,
    });
    await run(global("30,000", { etHoldings: [A(), B()] }), {
      incomeTax: 109_375_000,
      adjustment: 25_000_000,
      finalTax: 84_375_000,
      local: 8_437_500,
    });
  });

  it("A4 A만 80,000(상승) + 외국납부세액 30,000,000 — 종목 안분 20,000,000", async () => {
    const a4 = (actualTransfer?: ReturnType<typeof exitActual>) => [
      A({ perShareAcquisitionPrice: "20,000", departureDayMarketPrice: "60,000", actualTransfer }),
      B({ perShareAcquisitionPrice: "20,000", departureDayMarketPrice: "30,000" }),
    ];
    const tax = { incomeTax: 109_375_000, adjustment: 0 };
    await run(
      perHolding({
        etHoldings: a4(
          exitActual({
            shareCount: "10,000",
            pricePerShare: "80,000",
            foreignTaxInput: "krw",
            foreignTaxPaid: "30,000,000",
          }),
        ),
      }),
      { ...tax, foreignCredit: 20_000_000, finalTax: 89_375_000, local: 8_937_500 },
    );
    await run(global("80,000", { etHoldings: a4(), etHasForeignTax: true, etForeignTaxPaid: "30,000,000" }), {
      ...tax,
      foreignCredit: 12_500_000,
      finalTax: 96_875_000,
      local: 9_687_500,
    });
  });

  it("A5 2018-06-01 출국(20% 단일) A 100주 30,000", () =>
    run(perHolding({ etDepartureDate: "2018-06-01", etHoldings: [A({ actualTransfer: sold("100") })] }), {
      incomeTax: 79_500_000,
      adjustment: 400_000,
      finalTax: 79_100_000,
      local: 7_910_000,
    }));

  it.each(["2026-12-31", "2027-01-01"])("A6 A 100주 · 출국 %s — 경계 앞뒤가 같다", (date) =>
    run(perHolding({ etDepartureDate: date, etHoldings: [A({ actualTransfer: sold("100") })] }), {
      incomeTax: 84_375_000,
      adjustment: 500_000,
      finalTax: 83_875_000,
      local: 8_387_500,
    }),
  );

  it("A10 종목별 선택, 켠 종목 없음 — 경정 없음", () =>
    run(perHolding(), { incomeTax: 84_375_000, finalTax: 84_375_000, local: 8_437_500 }));

  it("A12 요건 미충족(거주 3년) — 분류 결과를 따르고 세액 0", async () => {
    const f = perHolding({ etYearsResidentLast10: "3", etHoldings: [A({ actualTransfer: sold("100") })] });
    expect(errs(f)).toEqual([]);
    const { status, json } = await post(buildExitTaxApiBody(f));
    expect(status).toBe(200);
    expect(json.result).toMatchObject({ isLiable: false, incomeTax: 0, finalTax: 0, localIncomeTax: 0, totalTax: 0 });
  });
});

describe("ST-66 2026 출국 — 방식 충돌·제외 종목", () => {
  it("A7 종목별 + 전역 값이 남음 → ⑧ 「전역 입력을 지우세요」", () => {
    const f = perHolding({
      etActualTransferPricePerShare: "30,000",
      etHoldings: [A({ actualTransfer: sold("100") })],
    });
    const e = errs(f);
    expect(e).toHaveLength(1);
    expect(e[0]).toContain("전역 입력을 지우세요");
  });

  it("A8 종목 공통 + 종목별 값이 남음 → ⑧ 「방식을 바꾸거나 지우세요」", () => {
    const e = errs(form({ etHoldings: [A({ actualTransfer: sold("100") })] }));
    expect(e).toHaveLength(1);
    expect(e[0]).toContain("입력 방식을 종목별로 바꾸거나 종목별 입력을 지우세요");
  });

  it("A9 제외 국외종목에 실제 양도 → ⑧ 오류 · route 400", async () => {
    const f = perHolding({
      etHoldings: [
        A(),
        F1({ actualTransfer: exitActual({ shareCount: "10", priceForeign: "900", exchangeRate: "1200" }) }),
      ],
    });
    const e = errs(f);
    expect(e).toHaveLength(1);
    expect(e[0]).toContain("제외된 종목");
    const { status } = await post(buildExitTaxApiBody(f));
    expect(status).toBe(400);
  });
});
