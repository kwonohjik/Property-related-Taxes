/**
 * anchor — T27-36 감면 이력(§133) 연도 상한은 «오늘»이 아니라 «양도 연도»에서 정한다.
 *
 * 화면 선택지는 양도 연도 T 기준 {T−1 … T−4}인데 ⑫는 올해까지만 받아, 2026년에 계산하는 2028년 양도의
 * 2027년 이력이 400이었다. 「오늘」을 2026-12-25로 고정해 실행 날짜와 무관하게 만든다.
 *
 * 상한 = max(T, 올해): 같은 해(T) 행은 종전에도 받았고(엔진은 한도에 넣지 않는다), 지난 양도의
 * 올해까지 행도 종전에 받았다 — 새로 거부하지 않는다.
 */
import { describe, it, expect, vi, afterAll } from "vitest";
import { NextRequest } from "next/server";

vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-25T03:00:00Z"));
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { formatFieldErrors } from "@/lib/calc/transfer-tax-error-format";
import { validateStep } from "@/lib/calc/transfer-tax-validate";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterAll(() => {
  vi.useRealTimers();
});

const post = async (handler: (r: NextRequest) => Promise<Response>, body: unknown) => {
  const res = await handler(new NextRequest("http://l/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() };
};

const LAND = {
  ...makeDefaultAsset(1), assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2012-01-15",
  actualSalePrice: "1100000000", fixedAcquisitionPrice: "300000000", acquisitionArea: "100", transferArea: "100",
  reductions: [{ type: "self_farming", farmingYears: "9", decedentFarmingYears: "0" }],
} as unknown as AssetForm;

function form(transferDate: string, years: number[]): TransferFormData {
  return {
    ...createDefaultTransferFormData(), transferDate, filingDate: transferDate, householdHousingCount: "0", isOneHousehold: false,
    contractTotalPrice: "1100000000", assets: [LAND],
    priorReductionUsage: years.map((year) => ({ year, type: "self_farming" as const, amount: 150_000_000 })),
  } as TransferFormData;
}
const single = (transferDate: string, years: number[]) => post(SINGLE, buildTransferTaxRequestBody(form(transferDate, years)));
const multi = (transferDate: string, taxYear: number, years: number[]) =>
  post(MULTI, {
    taxYear, annualBasicDeductionUsed: 0,
    priorReductionUsage: form(transferDate, years).priorReductionUsage,
    properties: [{ ...buildPropertyPayload(form(transferDate, [])), propertyId: "p1", propertyLabel: "토지" }],
  });

describe("T27-36 감면 이력 연도 상한", () => {
  it("단건 — 2028년 양도의 2027년 이력이 §133 5년 한도에 반영된다", async () => {
    const none = await single("2028-02-15", []);
    const used = await single("2028-02-15", [2027]);
    expect(none.status, JSON.stringify(none.json).slice(0, 600)).toBe(200);
    expect(used.status, JSON.stringify(used.json).slice(0, 600)).toBe(200);
    // 5년 2억 − 2027년 1.5억 = 잔여 5천만원
    expect(used.json.data.result.reductionAmount).toBe(50_000_000);
    expect(used.json.data.result.totalTax).toBe(163_031_000);
    expect(none.json.data.result.totalTax).toBe(108_031_000);
  });

  it("다건 — 과세연도 2028의 2027년 이력이 반영된다", async () => {
    const used = await multi("2028-02-15", 2028, [2027]);
    expect(used.status, JSON.stringify(used.json).slice(0, 600)).toBe(200);
    expect(used.json.data.totalTax).toBe(163_031_000);
  });

  it("같은 해 행과 지난 양도의 올해까지 행은 계속 받는다", async () => {
    for (const [td, year] of [["2028-02-15", 2028], ["2025-02-15", 2025], ["2025-02-15", 2026]] as const) {
      const r = await single(td, [year]);
      expect(r.status, `${td} + ${year}`).toBe(200);
      expect((await multi(td, Number(td.slice(0, 4)), [year])).status, `다건 ${td} + ${year}`).toBe(200);
    }
  });

  it("상한을 넘는 행은 ⑫와 ⑧이 같이 막고, 문구에 영문 필드명이 없다", async () => {
    for (const r of [await single("2028-02-15", [2027, 2029]), await multi("2028-02-15", 2028, [2027, 2029])]) {
      expect(r.status).toBe(400);
      const message = formatFieldErrors(r.json.error.fieldErrors, r.json.error.message);
      expect(message).toContain("• 감면 이력 연도: ");
      expect(message).toContain("2029년");
      expect(message).not.toContain("priorReductionUsage");
    }
    expect(validateStep(2, form("2028-02-15", [2027, 2029]))).toContain("감면 이력 2번째 항목의 연도(2029년)");
    expect(validateStep(2, form("2028-02-15", [2027]))).toBeNull();
  });
});
