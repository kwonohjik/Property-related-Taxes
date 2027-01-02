/**
 * anchor — 주택 split **파트** 이월과세(§97의2) × 다건 세율 재계산 (R3T-1)
 *
 * 「소득세법」 §104②2호: 이월과세를 적용한 자산의 세율 보유기간은 증여자 취득일부터다. 단건은 채택한 시나리오 입력으로 세율을 정하지만,
 * 다건은 원 입력으로 세율을 다시 구하면서 자산 단위 이월과세(`carryoverTaxationDetail`)의 채택 취득일만 덮었다 —
 * 파트 이월과세는 증여일이 남아, 증여받은 지 2년이 안 되면 단기세율이 붙었다.
 *
 * 화면 경로(폼 → ④ body → route)로 «단건 = 다건 1건»을 고정한다. 종전 다건 값은 각 시료 주석에 적었다.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { NextRequest } from "next/server";
import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { runSingle, runMulti, buildMultiBody, postMulti } from "./_helpers/single-multi-route-parity";
import { aAsset, aForm, A_LAND_CARRYOVER } from "./_helpers/split-carryover-a-form";
import { bAsset, bForm, B_CARRYOVER } from "./_helpers/split-carryover-b-form";
import { cAsset, cForm } from "./_helpers/split-carryover-c-form";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

const ADDRESS = "제주특별자치도 서귀포시 테스트동 1-1";
const Y2028 = { transferDate: "2028-10-11", filingDate: "2028-12-31" };
const RECENT_GIFT = { giftRegistryDate: "2026-10-13", donorAcquisitionDate: "2007-01-28" };

/** 토지만 이월과세(증여 2년 이내) + 건물 매수 — 보고서 R3T-1의 감면 없는 예. */
const landCarry = aForm("purchase", { ...Y2028, contractTotalPrice: "873300000" } as Partial<TransferFormData>, aAsset("purchase", {
  addressJibun: ADDRESS, acquisitionDate: "2026-08-14", buildingAcquisitionPrice: "319,095,000",
  landAcquisitionDate: "2026-10-13", landAcquisitionPrice: "200,000,000",
  landCarryover: { ...A_LAND_CARRYOVER, ...RECENT_GIFT, donorAcquisitionPrice: "70,533,000", giftTaxCalculated: "71,410,000", giftTaxBase: "200,000,000" },
  actualSalePrice: "873,300,000", landTransferPrice: "235,110,000", buildingTransferPrice: "638,190,000",
  landStandardPriceAtTransfer: "235,110,000", buildingStandardPriceAtTransfer: "638,190,000",
}));

/** 토지만 이월과세 + 수용(현금 40%·채권 60%) — 감면 종류만 바꿔 쓴다. */
const expropriated = (reduction: Record<string, unknown>) =>
  aForm("purchase", { transferDate: "2027-04-26", filingDate: "2027-06-30", contractTotalPrice: "2303130000" } as Partial<TransferFormData>, aAsset("purchase", {
    addressJibun: ADDRESS, acquisitionDate: "2021-03-01", buildingAcquisitionPrice: "500,000,000",
    landAcquisitionDate: "2025-10-09", landAcquisitionPrice: "1,300,000,000",
    landCarryover: { ...A_LAND_CARRYOVER, giftRegistryDate: "2025-10-09", donorAcquisitionDate: "2007-01-28", donorAcquisitionPrice: "300,000,000", giftTaxCalculated: "200,000,000", giftTaxBase: "1,300,000,000" },
    actualSalePrice: "2,303,130,000", landTransferPrice: "1,444,770,000", buildingTransferPrice: "858,360,000",
    landStandardPriceAtTransfer: "1,444,770,000", buildingStandardPriceAtTransfer: "858,360,000",
    reductions: [reduction],
  }));

const s77 = expropriated({ type: "public_expropriation", expropriationCash: "921,252,000", expropriationBond: "1,381,878,000", expropriationBondHoldingYears: "none", expropriationApprovalDate: "2026-03-01" });
/** §77의2는 증여자 취득일 의제가 없다 — 세율 보정이 이 판정(증여일 기준)을 바꾸면 안 된다. 건물은 차손이라 파트 통산도 거친다. */
const s77of2 = expropriated({ type: "replacement_land_comp", rlCashComp: "921,252,000", rlLandComp: "1,381,878,000" });

/** 토지·건물 모두 이월과세(C) — 건물 파트만 채택된다. */
const bothParts = cForm(Y2028 as Partial<TransferFormData>, cAsset({
  addressJibun: ADDRESS,
  carryover: { ...(cAsset().carryover as object), ...RECENT_GIFT },
  landCarryover: { ...(cAsset().landCarryover as object), donorAcquisitionDate: "2007-01-28" },
}));

/** 건물만 이월과세(B) + 토지 매수. */
const buildingCarry = bForm(Y2028 as Partial<TransferFormData>, bAsset({
  addressJibun: ADDRESS, landAcquisitionDate: "2026-08-14", landAcquisitionPrice: "690,000,000", buildingAcquisitionPrice: "480,000,000",
  carryover: { ...B_CARRYOVER, ...RECENT_GIFT, donorAcquisitionPrice: "50,000,000", giftTaxCalculated: "1,000,000", giftTaxBase: "480,000,000" },
}));

const AMOUNTS = ["calculatedTax", "determinedTax", "reductionAmount", "localIncomeTax", "totalTax"] as const;
type Amounts = Record<(typeof AMOUNTS)[number], number>;
const amounts = (r: unknown) => Object.fromEntries(AMOUNTS.map((k) => [k, (r as Amounts)[k]])) as Amounts;

/** 토지분은 감면이 없다(증여일 판정) — 감면 28,995,773은 증여자 취득일로 읽었다면 달라지는 값이다. */
const SINGLE_77_OF_2 = { calculatedTax: 373_222_236, determinedTax: 344_226_463, reductionAmount: 28_995_773, localIncomeTax: 34_422_646, totalTax: 384_448_263 };

async function both(form: TransferFormData) {
  expect([...collectStepIssues(0, form), ...collectStepIssues(1, form)]).toEqual([]);
  const single = await runSingle(form);
  const multi = await runMulti([form]);
  expect(single.status, JSON.stringify(single.json).slice(0, 300)).toBe(200);
  expect(multi.status, JSON.stringify(multi.json).slice(0, 300)).toBe(200);
  return { s: amounts(single.r), m: amounts(multi.json.data), detail: single.r.splitDetail as { land: { carryover?: { judgment: string } }; building: { carryover?: { judgment: string } } } };
}

describe("R3T-1 파트 이월과세 × 다건 — 세율 보유기간은 증여자 취득일 (§104②2호)", () => {
  // 2028년 양도 토지 파트 표1은 15%(PR-11) — 93,167,000 × 15% = 13,975,050. 종전 30% 대비 산출세액 +5,590,020
  it("감면 없음 · 토지 파트", async () => {
    const { s, m, detail } = await both(landCarry);
    expect(detail.land.carryover?.judgment).toBe("applied");
    expect(s).toEqual({ calculatedTax: 132_374_780, determinedTax: 132_374_780, reductionAmount: 0, localIncomeTax: 13_237_478, totalTax: 145_612_258 });
    expect(m).toEqual(s);
  });

  // 종전 다건: 산출 495,506,120 · 감면 89,229,248 · 총 464,750,408
  it("§77 수용 감면 · 토지 파트", async () => {
    const { s, m, detail } = await both(s77);
    expect(detail.land.carryover?.judgment).toBe("applied");
    expect(s).toEqual({ calculatedTax: 373_222_236, determinedTax: 306_013_501, reductionAmount: 67_208_735, localIncomeTax: 30_601_350, totalTax: 350_056_598 });
    expect(m).toEqual(s);
  });

  // 종전 다건: 산출 495,506,120 · 감면 24,048,652 · 총 523,412,944
  // 화면은 §77의2의 고시일을 자산 고시일 칸에서 받는데, 그 칸을 채우면 §97의2②1호가 이월과세를 배제한다 — 두 route에 감면 행 고시일만 직접 싣는다.
  it("§77의2 대토보상 · 토지 파트 — 감면 취득일(증여일)은 그대로", async () => {
    const withNotice = (p: Record<string, unknown>) => ({
      ...p,
      reductions: (p.reductions as object[]).map((r) => ({ ...r, businessApprovalDate: "2026-03-01", transferCause: "public_expropriation" })),
    });
    const { body } = await runSingle(s77of2);
    const res = await SINGLE(new NextRequest("http://l/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(withNotice(body)) }));
    const single = (await res.json()).data.result;
    const multiBody = await buildMultiBody([s77of2]);
    const multi = await postMulti({ ...multiBody, properties: (multiBody.properties as Record<string, unknown>[]).map(withNotice) });
    expect(single.splitDetail.land.carryover.judgment).toBe("applied");
    // 토지는 증여일(2025-10-09)이 고시일 2년 안이라 §77의2 대상이 아니다 — 건물분만 감면된다.
    expect(amounts(single)).toEqual(SINGLE_77_OF_2);
    expect(amounts(multi.json.data)).toEqual(amounts(single));
  });

  // 종전 다건: 산출 454,260,000 (단건 368,408,000 · 2028 표 반영 394,080,000)
  it("토지·건물 모두 이월과세 — 건물 파트 채택", async () => {
    const { s, m, detail } = await both(bothParts);
    expect([detail.land.carryover?.judgment, detail.building.carryover?.judgment]).toEqual(["excluded", "applied"]);
    expect(s.calculatedTax).toBe(394_080_000);
    expect(m).toEqual(s);
  });

  // 종전 다건: 산출 193,080,000 (단건 102,780,000 · 2028 표 반영 129,720,000)
  it("건물만 이월과세", async () => {
    const { s, m, detail } = await both(buildingCarry);
    expect(detail.building.carryover?.judgment).toBe("applied");
    expect(s.calculatedTax).toBe(129_720_000);
    expect(m).toEqual(s);
  });
});
