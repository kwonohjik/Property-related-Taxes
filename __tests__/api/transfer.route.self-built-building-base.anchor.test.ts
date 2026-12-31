/**
 * anchor — 본인 신축 「건물(토지 제외)」 × 소득세법 §114조의2 가산세 base = 건물분 (PR-1)
 *
 * 계획서: docs/00-pm/donor-built-114-2-penalty-land-base.plan.md §7.1 (B1~B11) · 사용자 결정 2026-12-24 모두 권장안
 *   (Q-1 a 건물분만 · Q-2 a 일체 주택 산식 재사용 · Q-6 a 증축 유지 · Q-7 a 건물은 입력 없으면 던지지 않음).
 * 경로: 폼 → ⑧ `collectStepIssues` → ④ `callTransferTaxAPI`(fetch 본문 가로챔) → route `POST /api/calc/transfer`(⑫⑭ + 엔진). 세율은 mock.
 *
 * 시료 S: 매매 · 본인 신축 2022-01-10 · 양도 2026-03-01 · 양도가 10억 · 100㎡ · 환산.
 *   취득 당시 토지분 1억(㎡당 100만) + 건물 6천만 = 160,000,000 · 양도 당시 토지분 2.4억(㎡당 240만) + 건물 1.6억 = 400,000,000.
 *   종전(수정 전) 기준 = 자산 전체 환산취득가액 400,000,000 / 가산세 20,000,000 · totalTax 234,294,808.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { POST } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { selfBuiltPenaltyView } from "@/lib/tax-engine/transfer-tax-self-built-display";
import type { SelfBuiltHousingPenaltyEcho } from "@/lib/tax-engine/types/transfer-self-built-housing.types";
import { calc, sbForm, captureBody, allIssues, bundledForm, bundledProps, SB_APPRAISAL } from "@/__tests__/calc/_self-built-housing-fixture";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

/** 건물(토지 제외) — F-2 총액 = 토지분 + 건물분 */
const BUILDING: Partial<AssetForm> = { assetKind: "building", standardPriceAtAcq: "160000000", standardPriceAtTransfer: "400000000" };

const pick = (r: Awaited<ReturnType<typeof calc>>) => [r.result?.penaltyBase, r.result?.penaltyTax, r.result?.determinedTax, r.result?.totalTax];

describe("B 단건 — 폼 → ⑧ → ④ → route", () => {
  it("B1 환산: 기준 150,000,000 · 가산세 7,500,000 · 결정세액 192,995,280 · totalTax 220,544,808 (종전 400,000,000 / 20,000,000 / 234,294,808)", async () => {
    const r = await calc(sbForm(BUILDING));
    expect(r.issues).toEqual([]);
    expect(r.body.selfBuiltHousing).toEqual({
      landPricePerSqmAtAcquisition: 1_000_000,
      landArea: 100,
      buildingStdPriceAtAcquisition: 60_000_000,
      landStdPriceAtTransfer: 240_000_000,
      buildingStdPriceAtTransfer: 160_000_000,
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(pick(r)).toEqual([150_000_000, 7_500_000, 192_995_280, 220_544_808]);
    expect(r.result?.selfBuiltHousingPenalty).toMatchObject({ base: 150_000_000, penalty: 7_500_000, propertyKind: "building" });
    // ⑦ 표시 — 「주택공시가격」이 아니라 기준시가(토지분 + 건물분) · 건물용 고지(확인 필요 1회)
    const view = selfBuiltPenaltyView(r.result?.selfBuiltHousingPenalty as unknown as SelfBuiltHousingPenaltyEcho)!;
    const text = [view.title, ...view.formulaLines, view.notice].join("\n");
    expect(view.formulaLines).toContain("취득 당시 기준시가 160,000,000 = 토지분 100,000,000 + 건물분 60,000,000");
    expect(view.formulaLines).toContain("양도 당시 기준시가 400,000,000 = 토지분 240,000,000 + 건물분 160,000,000");
    expect(view.formulaLines.at(-1)).toBe("가산세 7,500,000 = 150,000,000 × 5%");
    expect(text).not.toContain("주택공시가격");
    expect(text).not.toContain("일체 주택");
    expect(view.notice).toContain("토지와 함께 양도하는 건물");
    expect(text.split("확인 필요").length - 1).toBe(1);
  });

  it("B13 감정 · 구분 표시 없음 · 취득 당시 토지 공시지가 빈칸 → ⑧이 그 칸을 지목한다(⑤ (가)가 그린다)", () => {
    const f = sbForm({ ...BUILDING, ...SB_APPRAISAL, selfBuiltAppraisalNoSplit: true, standardPricePerSqmAtAcq: "" });
    const hit = allIssues(f).find((i) => i.field === "standardPricePerSqmAtAcq");
    expect(hit?.message).toContain("본인 신축 건물(토지와 함께 양도)은 건물분만 가산세 대상입니다");
    expect(hit?.message).not.toContain("주택공시가격");
  });

  it("B2 구분 기재(토지 7억 · 건물 3억): 112,500,000 / 5,625,000 · totalTax 218,482,308 (종전 400,000,000 / 20,000,000)", async () => {
    const r = await calc(sbForm({ ...BUILDING, saleSplitMode: "actual", landTransferPrice: "700000000", buildingTransferPrice: "300000000" }));
    expect(r.issues).toEqual([]);
    expect((r.body.selfBuiltHousing as { sale?: unknown })?.sale).toMatchObject({ landTransferPrice: 700_000_000, buildingTransferPrice: 300_000_000 });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(pick(r)).toEqual([112_500_000, 5_625_000, 192_995_280, 218_482_308]);
  });

  it("B3 감정 3억 · 건물 감정 구분 없음: 112,500,000 / 5,625,000 · totalTax 260,986,308 (종전 300,000,000 / 15,000,000 / 271,298,808)", async () => {
    const r = await calc(sbForm({ ...BUILDING, ...SB_APPRAISAL, selfBuiltAppraisalNoSplit: true }));
    expect(r.issues).toEqual([]);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(pick(r)).toEqual([112_500_000, 5_625_000, 231_635_280, 260_986_308]);
  });

  it("B4 감정 3억 + 건물 감정가액 직접 1억: 100,000,000 / 5,000,000 (종전 300,000,000 / 15,000,000)", async () => {
    const r = await calc(sbForm({ ...BUILDING, ...SB_APPRAISAL, selfBuiltBuildingAppraisal: "100000000" }));
    expect(r.issues).toEqual([]);
    expect(r.body.selfBuiltHousing).toEqual({ buildingAppraisalValue: 100_000_000 });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(pick(r).slice(0, 2)).toEqual([100_000_000, 5_000_000]);
  });

  it("B6 증축(증축 부분 취득 당시 기준시가 1,500만 · 100㎡): 37,500,000 / 1,875,000 그대로 · 본문 selfBuiltHousing 없음 (Q-6 a)", async () => {
    const r = await calc(sbForm({ ...BUILDING, buildingType: "extension", extensionFloorArea: "100", extensionStdPriceAtAcquisition: "15000000" }));
    expect(r.issues).toEqual([]);
    expect(r.body).not.toHaveProperty("selfBuiltHousing");
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(pick(r)).toEqual([37_500_000, 1_875_000, 192_995_280, 214_357_308]);
  });

  it("B7 건물만 소유(소유자 분리): selfBuiltHousing 없음 · 분리 계산 건물 파트 150,000,000 / 7,500,000 · totalTax 80,718,792 (대조 — 수정 전후 같음)", async () => {
    const r = await calc(sbForm({ ...BUILDING, selfOwns: "building_only" }));
    expect(r.issues).toEqual([]);
    expect(r.body).not.toHaveProperty("selfBuiltHousing");
    expect(r.body.landAcquisitionDate).toBe("2022-01-10");
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(pick(r)).toEqual([150_000_000, 7_500_000, 65_880_720, 80_718_792]);
  });

  it("B8 실지거래가 3억: 가산세 0 · selfBuiltHousing 없음 (대조)", async () => {
    const r = await calc(sbForm({ ...BUILDING, useEstimatedAcquisition: false, fixedAcquisitionPrice: "300000000" }));
    expect(r.issues).toEqual([]);
    expect(r.body).not.toHaveProperty("selfBuiltHousing");
    expect(pick(r)).toEqual([0, 0, 233_490_000, 256_839_000]);
  });

  it("B12 옛 저장값(건물분 칸 빈칸 · 총액만): ⑧이 건물 기준시가 칸을 지목한다 (V-12)", async () => {
    const f = sbForm({ ...BUILDING, buildingStandardPriceAtAcq: "" });
    expect(allIssues(f).map((i) => i.field)).toContain("buildingStandardPriceAtAcq");
    const g = sbForm({ ...BUILDING, buildingStandardPriceAtTransfer: "" });
    expect(allIssues(g).map((i) => i.field)).toContain("buildingStandardPriceAtTransfer");
  });

  // 리뷰 후속(§14.7): 환산 × 영 §164⑨2호 공매·경락 — 분모가 기준시가 합계의 차감값 H_T′ = min(H_T, 경락가)라 일체 주택과 같은 비례 규칙으로 나눈다(Q-1 a를 이 조합에도 적용).
  //   B_acq = 160,000,000 × 6천만/1.6억 = 60,000,000 · B_tr = 350,000,000 × 1.6억/4억 = 140,000,000 · S_b = 10억 × 1.6억/4억 = 400,000,000
  //   → 400,000,000 × 60,000,000 ÷ 140,000,000 = 171,428,571 · 가산세 8,571,428 (종전 457,142,857 / 22,857,142 / totalTax 213,314,386)
  it("B15 환산 × 영 §164⑨2호 공매·경락(경락가 3.5억): 171,428,571 / 8,571,428 · 결정세액 171,065,028 그대로 · totalTax 197,600,100", async () => {
    const r = await calc(sbForm({ ...BUILDING, isAuctionTransfer: true, auctionPrice: "350000000" } as Partial<AssetForm>));
    expect(r.issues).toEqual([]);
    expect(r.body.selfBuiltHousing).toMatchObject({ landStdPriceAtTransfer: 240_000_000, buildingStdPriceAtTransfer: 160_000_000 });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(pick(r)).toEqual([171_428_571, 8_571_428, 171_065_028, 197_600_100]);
    const echo = r.result?.selfBuiltHousingPenalty as unknown as SelfBuiltHousingPenaltyEcho;
    expect(echo).toMatchObject({ propertyKind: "building", base: 171_428_571, housingSplit: { transferHousing: 350_000_000, transferLand: 210_000_000, transferBuilding: 140_000_000, sec164_9: { kind: "auction", standardHousing: 400_000_000 } } });
    // ⑦ — 건물 문구로 특례 금액을 밝히고 「확인 필요」는 한 번
    const view = selfBuiltPenaltyView(echo)!;
    const text = [view.title, ...view.formulaLines, view.notice].join("\n");
    expect(view.formulaLines).toContain("양도 당시 기준시가 350,000,000은 소득세법 시행령 §164⑨ 2호 공매·경락 특례에 따라 기준시가 400,000,000·공매·경락가액 350,000,000 중 작은 금액입니다.");
    expect(view.formulaLines).toContain("양도 당시 기준시가 350,000,000 = 토지분 210,000,000 + 건물분 140,000,000");
    expect(view.formulaLines.at(-1)).toBe("가산세 8,571,428 = 171,428,571 × 5%");
    expect(text).not.toContain("주택공시가격");
    expect(text).not.toContain("개별주택가격");
    expect(view.notice).toContain("공매·경락 특례");
    expect(text.split("확인 필요").length - 1).toBe(1);
  });

  // V-16 Q-2 a(계획서 building-164-9-no1-denominator §4.2): 1호는 토지분만 낮춘다 → 양도 당시 건물분 1.6억 그대로, 기준액은 일반 양도(B1)와 같다.
  //   종전: 범위 밖 — 자산 전체 800,000,000 / 40,000,000(차액 있음) · 비례 안분이면 166,666,666.
  it("B16 환산 × 영 §164⑨1호 공익수용(차액 있음 · 없음): 건물분 150,000,000 / 7,500,000 · totalTax 201,654,141 · 220,544,808(= B1)", async () => {
    const run = (comp: string, basis: string) =>
      calc(sbForm({ ...BUILDING, transferCause: "public_expropriation", compensationPerSqm: comp, compensationBasisStdPrice: basis } as Partial<AssetForm>));
    const [a, b] = [await run("2000000", "2200000"), await run("9000000", "2400000")];
    for (const r of [a, b]) {
      expect(r.issues).toEqual([]);
      expect(r.body.selfBuiltHousing).toMatchObject({ landStdPriceAtTransfer: 240_000_000, buildingStdPriceAtTransfer: 160_000_000 });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
    }
    expect(pick(a)).toEqual([150_000_000, 7_500_000, 175_821_947, 201_654_141]);
    expect(pick(b)).toEqual([150_000_000, 7_500_000, 192_995_280, 220_544_808]);
    const echo = a.result?.selfBuiltHousingPenalty as unknown as SelfBuiltHousingPenaltyEcho;
    expect(echo.housingSplit).toMatchObject({
      transferHousing: 360_000_000, transferLand: 200_000_000, transferBuilding: 160_000_000,
      sec164_9: { kind: "expropriation", standardHousing: 400_000_000, landPerSqm: { standard: 2_400_000, compensation: 2_000_000, basis: 2_200_000, chosen: 2_000_000 } },
    });
    const view = selfBuiltPenaltyView(echo)!;
    const text = [view.title, ...view.formulaLines, view.notice].join("\n");
    expect(view.formulaLines).toContain(
      "양도 당시 기준시가의 토지분은 소득세법 시행령 §164⑨ 1호 공익수용 특례에 따라 ㎡당 개별공시지가 2,400,000·보상가액 2,000,000·보상산정 기초 기준시가 2,200,000 중 가장 작은 2,000,000을 적용한 금액입니다 — 건물분은 줄이지 않습니다.",
    );
    expect(view.formulaLines).toContain("양도 당시 기준시가 360,000,000 = 토지분 200,000,000 + 건물분 160,000,000");
    expect(view.notice).toContain("토지분만 정하고 건물분은 줄이지 않았습니다");
    expect(text).not.toContain("주택");
    expect(text.split("확인 필요").length - 1).toBe(1);
  });
});

describe("B7b 부담부증여 · 건물(토지 제외) · 본인 신축 K-5 — 범위 밖(§10 · V-5)", () => {
  it("본문에 selfBuiltHousing 없음", async () => {
    const f = sbForm({
      ...BUILDING,
      transferType: "burdened_gift",
      bgValuationMode: "sangjeungbeop_market",
      bgMarketValueAtTransfer: "1000000000",
      bgMortgageDebtAmount: "400000000",
      bgDonorRelation: "lineal_descendant",
      bgAcquisitionMethod: "converted",
    } as Partial<AssetForm>);
    const body = await captureBody(f);
    expect(body).not.toHaveProperty("selfBuiltHousing");
  });
});

describe("B5 함께 양도 두 번째 자산 — 컴패니언 ⑫ facts", () => {
  it("⑧ 0건 · 컴패니언 본문 selfBuiltHousing 있음 · route 200 · 그 자산 30,000,000 / 1,500,000 · totalTax 334,811,400 (종전 80,000,000 / 4,000,000 / 337,561,400)", async () => {
    const f = bundledForm({ assetKind: "building", standardPriceAtAcq: "160000000", standardPriceAtTransfer: "1000000000" });
    const r = await calc(f);
    expect(r.issues).toEqual([]);
    const comp = (r.body.companionAssets as Array<Record<string, unknown>>)[0];
    expect(comp.selfBuiltHousing).toMatchObject({ landPricePerSqmAtAcquisition: 1_000_000, landArea: 100, buildingStdPriceAtAcquisition: 60_000_000 });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const p = bundledProps(r.json);
    expect(p[1]).toMatchObject({ penaltyBase: 30_000_000, penaltyTax: 1_500_000 });
    expect((r.json as { data?: { aggregated?: { totalTax?: number } } }).data?.aggregated?.totalTax).toBe(334_811_400);
  });
});

describe("B5b 함께 양도 두 번째 자산 × 영 §164⑨ (리뷰 후속 §14.7)", () => {
  const over = { assetKind: "building", standardPriceAtAcq: "160000000", standardPriceAtTransfer: "1000000000" } as Partial<AssetForm>;
  it("2호 공매·경락(경락가 7억): 컴패니언 본문 selfBuiltHousing 있음 · 그 자산 42,857,142 / 2,142,857 · echo 있음", async () => {
    const r = await calc(bundledForm({ ...over, isAuctionTransfer: true, auctionPrice: "700000000" } as Partial<AssetForm>));
    expect(r.issues).toEqual([]);
    expect((r.body.companionAssets as Array<Record<string, unknown>>)[0]).toHaveProperty("selfBuiltHousing");
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const p = bundledProps(r.json);
    expect(p[1]).toMatchObject({ penaltyBase: 42_857_142, penaltyTax: 2_142_857 });
    expect(p[1]).toHaveProperty("selfBuiltHousingPenalty");
  });
  it("1호 공익수용: 컴패니언 본문 selfBuiltHousing 있음 · 그 자산 30,000,000 / 1,500,000 = 일반 양도(B5)와 같음 (V-16 Q-2 a · 종전 자산 전체 기준)", async () => {
    const r = await calc(bundledForm({ ...over, transferCause: "public_expropriation", compensationPerSqm: "5000000", compensationBasisStdPrice: "5500000" } as Partial<AssetForm>));
    expect(r.issues).toEqual([]);
    expect((r.body.companionAssets as Array<Record<string, unknown>>)[0]).toHaveProperty("selfBuiltHousing");
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(bundledProps(r.json)[1]).toMatchObject({ penaltyBase: 30_000_000, penaltyTax: 1_500_000 });
  });
});

// ─── 직접 API ────────────────────────────────────────────────────────────────
const SB = { landPricePerSqmAtAcquisition: 1_000_000, landArea: 100, buildingStdPriceAtAcquisition: 60_000_000, landStdPriceAtTransfer: 240_000_000, buildingStdPriceAtTransfer: 160_000_000 };
const SINGLE = {
  isRegulatedArea: false,
  wasRegulatedAtAcquisition: false,
  isUnregistered: false,
  isNonBusinessLand: false,
  isOneHousehold: false,
  householdHousingCount: 2,
  residencePeriodMonths: 0,
  reductions: [] as unknown[],
  annualBasicDeductionUsed: 0,
  propertyType: "building",
  transferPrice: 1_000_000_000,
  transferDate: "2026-03-01",
  acquisitionPrice: 0,
  acquisitionDate: "2022-01-10",
  expenses: 0,
  acquisitionCause: "purchase",
  useEstimatedAcquisition: true,
  acquisitionMethod: "estimated",
  standardPriceAtAcquisition: 160_000_000,
  standardPriceAtTransfer: 400_000_000,
  isSelfBuilt: true,
  buildingType: "new",
  constructionDate: "2022-01-10",
};
type Res = { status: number; error?: unknown; data?: { result?: { penaltyBase: number; penaltyTax: number }; properties?: Array<{ penaltyBase: number; penaltyTax: number }> } };
async function post(b: object, route: typeof POST = POST, url = "http://localhost/api/calc/transfer"): Promise<Res> {
  const res = await route(new NextRequest(url, { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(b) }));
  const json = (await res.json()) as { data?: Res["data"]; error?: unknown };
  return { status: res.status, error: json.error, data: json.data };
}

describe("B9·B10 직접 API — 건물", () => {
  it("B9 selfBuiltHousing 없음 → 200 · 종전 기준 400,000,000 / 20,000,000 (Q-7 a — 엔진은 토지분이 합쳐졌는지 모른다)", async () => {
    const r = await post(SINGLE);
    expect(r.status, JSON.stringify(r.error)).toBe(200);
    expect(r.data?.result).toMatchObject({ penaltyBase: 400_000_000, penaltyTax: 20_000_000 });
  });
  it("B10 selfBuiltHousing 있음 → 200 · 건물분 150,000,000 / 7,500,000 (종전 400 — ⑫ 「주택에만」)", async () => {
    const r = await post({ ...SINGLE, selfBuiltHousing: SB });
    expect(r.status, JSON.stringify(r.error)).toBe(200);
    expect(r.data?.result).toMatchObject({ penaltyBase: 150_000_000, penaltyTax: 7_500_000 });
  });
  it("B10b 부담부증여 건물 + selfBuiltHousing → 400 (⑫ Zod 가 이 입력을 사유로 막는다 — 부담부증여 건물은 범위 밖)", async () => {
    const r = await post({
      ...SINGLE,
      transferType: "burdened_gift",
      selfBuiltHousing: SB,
    });
    expect(r.status).toBe(400);
    expect(JSON.stringify((r.error as { fieldErrors?: unknown } | undefined)?.fieldErrors)).toContain("selfBuiltHousing");
  });
  it("B14 환산 × 영 §164⑨2호 공매·경락 건물 + selfBuiltHousing → 200 · 171,428,571 / 8,571,428 (종전 400) / 없으면 200 · 종전 base(Q-7 a)", async () => {
    const auction = { isAuctionTransfer: true, auctionPrice: 350_000_000 };
    const on = await post({ ...SINGLE, ...auction, selfBuiltHousing: SB });
    expect(on.status, JSON.stringify(on.error)).toBe(200);
    expect(on.data?.result).toMatchObject({ penaltyBase: 171_428_571, penaltyTax: 8_571_428 });
    const off = await post({ ...SINGLE, ...auction });
    expect(off.status, JSON.stringify(off.error)).toBe(200);
    expect(off.data?.result).not.toHaveProperty("selfBuiltHousingPenalty");
  });
  it("B14b 환산 × 영 §164⑨1호 공익수용 건물 + selfBuiltHousing → 200 · 150,000,000 / 7,500,000 (V-16 Q-2 a · 종전 400)", async () => {
    const on = await post({ ...SINGLE, transferCause: "public_expropriation", standardPricePerSqmAtTransfer: 2_400_000, transferArea: 100, compensationPerSqm: 2_000_000, compensationBasisStdPrice: 2_200_000, selfBuiltHousing: SB });
    expect(on.status, JSON.stringify(on.error)).toBe(200);
    expect(on.data?.result).toMatchObject({ penaltyBase: 150_000_000, penaltyTax: 7_500_000 });
  });
  it("B11 다건(연간 합산) 같은 자산 → 150,000,000 / 7,500,000 (종전 400)", async () => {
    const r = await post({ taxYear: 2026, annualBasicDeductionUsed: 0, properties: [{ propertyId: "a1", propertyLabel: "a1", ...SINGLE, selfBuiltHousing: SB }] }, MULTI, "http://localhost/api/calc/transfer/multi");
    expect(r.status, JSON.stringify(r.error)).toBe(200);
    expect(r.data?.properties?.[0]).toMatchObject({ penaltyBase: 150_000_000, penaltyTax: 7_500_000 });
  });
});
