/**
 * PR-3 route anchor — 새 입력 `isApartmentPresaleContract`(법률 제16855호 부칙 제14조 분양계약 3년)가
 * 화면 폼 → ④ `buildAcquisitionTaxBody` → ⑫ Zod → ⑭ route → 엔진까지 도달하는지.
 * (계획: docs/00-pm/acquisition-pre-17473-era.plan.md PR-3)
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/acquisition/route";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";

beforeEach(() => vi.clearAllMocks());

async function calc(form: FormState) {
  const body = buildAcquisitionTaxBody(form);
  const res = await POST(
    new NextRequest("http://localhost/api/calc/acquisition", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  const json = (await res.json()) as { data?: { appliedRate: number; acquisitionTax: number; housingRateEra?: string } };
  expect(res.status).toBe(200);
  return { body, data: json.data! };
}

const form = (over: Partial<FormState>): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing",
  acquisitionCause: "purchase",
  acquiredBy: "individual",
  reportedPrice: "800000000",
  standardValue: "800000000",
  isRegulatedArea: false,
  houseCountAfter: "1",
  saleContractDate: "2019-12-01",
  balancePaymentDate: "2022-06-01",
  ...over,
});

describe("부칙 제14조 분양계약 — 폼에서 엔진까지", () => {
  it("분양계약 ON · 계약 2019-12-01 · 취득 2022-06-01 → body에 실리고 2% 16,000,000", async () => {
    const { body, data } = await calc(form({ isApartmentPresaleContract: true }));
    expect(body.isApartmentPresaleContract).toBe(true);
    expect(data.housingRateEra).toBe("addenda_14");
    expect(data.appliedRate).toBe(0.02);
    expect(data.acquisitionTax).toBe(16_000_000);
  });

  it("분양계약 OFF → 매매 3개월 지나 산식 18,640,000", async () => {
    const { body, data } = await calc(form({ isApartmentPresaleContract: false }));
    expect(body.isApartmentPresaleContract).toBeUndefined();
    expect(data.acquisitionTax).toBe(18_640_000);
  });

  it("계약일이 2020-01-01 이후면 칸이 숨으므로 남은 ON 값을 보내지 않는다", async () => {
    const { body, data } = await calc(form({ saleContractDate: "2020-02-01", isApartmentPresaleContract: true }));
    expect(body.isApartmentPresaleContract).toBeUndefined();
    expect(data.housingRateEra).toBeUndefined();
  });
});
