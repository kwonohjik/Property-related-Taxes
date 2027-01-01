/**
 * anchor: 외국에 주소를 둔 피상속인 — 상속 신고기한·차량 말소등록 기한 9개월 (B-7, 화면 payload → route 관통)
 *
 * 법령(KoreanLaw MCP, MST 294261 — 2027-01-01 시행본, 2026-12-31 제22177호):
 *  - §9⑦2호 · §20① 「외국에 주소를 둔 피상속인이나 상속인이 있는 경우에는 9개월」(종전은 상속인만)
 *  - 부칙 §5: 시행 전에 납세의무가 성립했어도 6개월 기한이 아직 도래하지 않았으면 적용
 *    → 피상속인만 외국 주소인 경우 2026.7.1. 이후 상속(2026.6월 상속의 6개월 기한은 2026.12.31.)
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/acquisition/route";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";

async function run(form: FormState) {
  const res = await POST(new NextRequest("http://localhost/api/calc/acquisition", {
    method: "POST",
    body: JSON.stringify(buildAcquisitionTaxBody(form)),
    headers: { "Content-Type": "application/json" },
  }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json)).toBe(200);
  return json.data as { isExempt: boolean; filingDeadline: string; totalTax: number };
}

const car = (balancePaymentDate: string, p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM, propertyType: "vehicle", nonRealtyKind: "car_passenger", acquisitionCause: "inheritance", acquiredBy: "individual",
  standardValue: "10,000,000", balancePaymentDate, inheritedVehicleExempt: "scrapped_after", vehicleDeregistrationDate: "2027-03-15", ...p,
});
const house = (balancePaymentDate: string, p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM, propertyType: "housing", acquisitionCause: "inheritance", acquiredBy: "individual",
  standardValue: "500,000,000", areaSqm: "84", balancePaymentDate, ...p,
});

describe("차량 말소등록 기한 (§9⑦2호)", () => {
  it.each([
    ["A7-1 2026-07-15 피상속인만", "2026-07-15", { hasOverseasDecedent: true }, true],
    ["시행 경계 당일 2026-07-01 피상속인만", "2026-07-01", { hasOverseasDecedent: true }, true],
    ["A7-2 전날 2026-06-30 피상속인만", "2026-06-30", { hasOverseasDecedent: true }, false],
    ["A7-3 2026-06-30 상속인", "2026-06-30", { hasOverseasHeir: true }, true],
    ["2026-07-15 외국 주소 없음", "2026-07-15", {}, false],
  ] as const)("%s", async (_n, date, p, exempt) => {
    const r = await run(car(date, p as Partial<FormState>));
    expect(r.isExempt).toBe(exempt);
    expect(r.totalTax === 0).toBe(exempt);
  });
});

describe("상속 신고기한 (§20①)", () => {
  it.each([
    ["A7-4 2027-01-15 피상속인", "2027-01-15", { hasOverseasDecedent: true }, "2027-10-31"],
    ["2027-01-15 상속인", "2027-01-15", { hasOverseasHeir: true }, "2027-10-31"],
    ["2027-01-15 없음", "2027-01-15", {}, "2027-07-31"],
    ["전날 2026-06-30 피상속인만", "2026-06-30", { hasOverseasDecedent: true }, "2026-12-31"],
    ["당일 2026-07-01 피상속인만", "2026-07-01", { hasOverseasDecedent: true }, "2027-04-30"],
    ["2026-06-30 상속인(종전에도 9개월)", "2026-06-30", { hasOverseasHeir: true }, "2027-03-31"],
  ] as const)("%s → %s", async (_n, date, p, deadline) => {
    expect((await run(house(date, p as Partial<FormState>))).filingDeadline).toBe(deadline);
  });

  it("농지 상속에도 적용", async () => {
    const r = await run(house("2027-01-15", { propertyType: "land_farmland", acquisitionCause: "inheritance_farmland", hasOverseasDecedent: true }));
    expect(r.filingDeadline).toBe("2027-10-31");
  });
});

it("상속이 아니면 외국 주소 값을 보내지 않는다", () => {
  const body = buildAcquisitionTaxBody(house("2027-01-15", { acquisitionCause: "purchase", hasOverseasDecedent: true, hasOverseasHeir: true }));
  expect([body.hasOverseasDecedent, body.hasOverseasHeir]).toEqual([undefined, undefined]);
});
