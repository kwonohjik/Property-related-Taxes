/**
 * anchor — 다주택 중과 주택의 보유 2년 미만 비교(소득세법 §104⑦ 후단 · 2027.1.1. 이후 양도는 §104⑨) 문구(폼 → ④ → route).
 *
 * SR1225-131: 중과세율이 이겼는데 산출세액 산식·신고서 주석이 「보유기간 2년 미만 특례세율 적용」이라고 적었다.
 * SR1225-134: 단기세율이 이긴 다주택 주택에 중과세율과 비교했다는 설명이 없었다.
 * 문구의 세율·가산율은 그 비교에 쓴 값이다(숫자를 고정하지 않는다 — SR131-3). 세액은 바뀌지 않는다. 금액은 지방소득세 포함.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import type { AggregateTransferInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import { otherHouse, regionForm, type Obj } from "./_helpers/sr1225-region-form";

const GANGNAM = "1168010100";
const two = () => [otherHouse("h2"), otherHouse("h3")];
const asset = (acquisitionDate: string, price: string): Obj => ({ regionCode: GANGNAM, addressJibun: "서울특별시 강남구 신사동 1", actualSalePrice: "1000000000", acquisitionDate, fixedAcquisitionPrice: price });

async function run(f: TransferFormData) {
  const issues = [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i) => `${i.field}: ${i.message}`));
  if (issues.length > 0) throw new Error(`⑧ ${issues.join(" / ")}`);
  const body = JSON.parse(JSON.stringify(buildTransferTaxRequestBody(f)));
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  const r = json.data.result ?? json.data;
  const step = (r.steps as { label: string; formula: string; legalBasis?: string }[]).find((s) => s.label === "산출세액")!;
  return { totalTax: r.totalTax as number, rateClause: r.rateClause as string, note: r.shortTermNote as string | undefined, step };
}

describe("SR1225-131 중과세율이 이긴 보유 2년 미만 다주택", () => {
  it("SR131-1 강남 3주택 2025-03-10 3억 → 2026-09-18 10억 — 세액 그대로 · 「단기세율 60%로 계산한 세액보다 커서 중과세율 적용(§104 ⑦ 후단)」", async () => {
    const r = await run(regionForm({ asset: asset("2025-03-10", "300000000"), houses: two(), transferDate: "2026-09-18" }));
    expect([r.totalTax, r.rateClause]).toEqual([512_886_000, "104-7-3"]);
    expect(r.note).toBe("단기세율 60%로 계산한 세액보다 커서 중과세율 적용(소득세법 §104 ⑦ 후단)");
    expect(r.step.formula).toContain("(단기세율 60%로 계산한 세액보다 커서 중과세율 적용(소득세법 §104 ⑦ 후단))");
    expect(r.step.formula).not.toContain("특례세율 적용");
  });
  it("SR131-2 2026-03-10 취득 → 2027-06-01 양도 — 근거 §104 ⑨", async () => {
    const r = await run(regionForm({ asset: asset("2026-03-10", "300000000"), houses: two(), transferDate: "2027-06-01" }));
    expect(r.rateClause).toBe("104-7-3");
    expect(r.note).toBe("단기세율 60%로 계산한 세액보다 커서 중과세율 적용(소득세법 §104 ⑨)");
  });
});

describe("SR1225-134 단기세율이 이긴 다주택 — 중과세율과 비교했다는 설명", () => {
  it("SR134-1 강남 3주택 2025-03-10 9억 → 2026-09-18 10억 — 세액 그대로 · 비교 설명", async () => {
    const r = await run(regionForm({ asset: asset("2025-03-10", "900000000"), houses: two(), transferDate: "2026-09-18" }));
    expect([r.totalTax, r.rateClause]).toEqual([64_350_000, "104-1-2"]);
    expect(r.note).toBe(
      "보유기간 2년 미만 특례세율 적용 — 중과세율(기본세율+30%p)로 계산한 세액보다 커서 단기세율 적용(소득세법 §104 ⑦ 후단)",
    );
  });
  it("SR134-2 (대조) 같은 입력 1주택 — 기존 문구 그대로", async () => {
    const r = await run(regionForm({ asset: asset("2025-03-10", "900000000"), houses: [], transferDate: "2026-09-18" }));
    expect(r.totalTax).toBe(64_350_000);
    expect(r.note).toBe("보유기간 2년 미만 특례세율 적용");
  });
  it("SR131-3 강남 2주택 · 1년 미만(2026-03-10 → 2026-09-18) — 70% · 가산율 20%p로 적는다", async () => {
    const r = await run(regionForm({ asset: asset("2026-03-10", "300000000"), houses: [otherHouse("h2")], transferDate: "2026-09-18" }));
    expect(r.rateClause).toBe("104-1-3");
    expect(r.note).toBe(
      "보유기간 1년 미만 특례세율 적용 — 중과세율(기본세율+20%p)로 계산한 세액보다 커서 단기세율 적용(소득세법 §104 ⑦ 후단)",
    );
  });
});

/**
 * 검증 지적 B3-V2 — 연간 합산에서 차손 통산으로 과세표준이 줄면 재계산(`assetTaxOf`)에서 단기세율이 이길 수 있다.
 * 자산 문구는 1패스 단건 값(중과세율이 이김)이 아니라 재계산 승자의 문구여야 한다. 세액은 그대로다.
 * 고치기 전 관측: 자산 1 shortTermNote 「단기세율 60%로 계산한 세액보다 커서 중과세율 적용(소득세법 §104 ⑦ 후단)」 · 세율군 short_term 60%.
 */
describe("SR1225-131 연간 합산 — 재계산 승자의 문구", () => {
  const TD = new Date("2026-09-18");
  const house = baseTransferInput({
    transferPrice: 1_000_000_000, acquisitionPrice: 300_000_000, transferDate: TD, acquisitionDate: new Date("2025-03-10"),
    residencePeriodMonths: 0, isOneHousehold: true, householdHousingCount: 3, isRegulatedArea: true, wasRegulatedAtAcquisition: true,
  });
  const lossLand = baseTransferInput({
    propertyType: "land", transferPrice: 100_000_000, acquisitionPrice: 700_000_000, transferDate: TD, acquisitionDate: new Date("2014-01-01"),
    residencePeriodMonths: 0, householdHousingCount: 3,
  });
  const run = (props: ReturnType<typeof baseTransferInput>[]) =>
    calculateTransferTaxAggregate(
      { taxYear: 2026, annualBasicDeductionUsed: 0, properties: props.map((p, i) => ({ ...p, propertyId: `p${i + 1}`, propertyLabel: `자산 ${i + 1}` })) } as unknown as AggregateTransferInput,
      loadFallbackTransferRates(TD),
    );

  it("SR131-4 강남 3주택 2025-03-10 3억 → 10억 + 토지 차손 −6억 — 단기세율이 이긴 문구", () => {
    const agg = run([house, lossLand]);
    const p = agg.properties[0];
    expect(p.incomeAfterOffset).toBe(100_000_000);
    expect(agg.groupTaxes.map((g) => [g.group, g.groupTaxBase, g.appliedRate, g.groupCalculatedTax])).toEqual([
      ["short_term", 97_500_000, 0.6, 58_500_000],
      ["progressive", 0, 0.06, 0],
    ]);
    // 97,500,000 × 60% = 58,500,000 > 97,500,000 × 65% − 15,440,000 = 47,935,000
    expect(p.shortTermNote).toBe(
      "보유기간 2년 미만 특례세율 적용 — 중과세율(기본세율+30%p)로 계산한 세액보다 커서 단기세율 적용(소득세법 §104 ⑦ 후단)",
    );
  });
  it("SR131-4 (대조) 차손 자산 없이 — 단건 문구(중과세율이 이김) 그대로", () => {
    const agg = run([house]);
    expect(agg.properties[0].shortTermNote).toBe("단기세율 60%로 계산한 세액보다 커서 중과세율 적용(소득세법 §104 ⑦ 후단)");
  });
});
