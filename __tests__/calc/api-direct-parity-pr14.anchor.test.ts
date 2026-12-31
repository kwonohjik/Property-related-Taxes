/**
 * PR-14 anchor (2026-11 리뷰 D-39 · D-25 · I-02 최소안) — API 직접 호출에서만 닿는 판정 route ↔ 계산기 route 정합.
 *
 * D-39(결정 Q-7 (a)): 토지만 본인 × 건물 소유자 다른 세대 — 계산기는 과세인데 판정 route는 그 답을 버려 비과세였다 → 판정 파이프라인 단계 6.9가
 *   계산기 STEP 1과 같은 leaf(`applyLandOnlyHouseholdRule`)를 부른다. 같은 세대는 둘 다 비과세 + 합가일 확인.
 * D-25(결정 Q-4 A): 계산기 route는 판정 메뉴 전용 키(비거주자 · 잔금 전 멸실 특약)를 400으로 거절한다.
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST as judgePOST } from "@/app/api/calc/one-house-exemption/route";
import { POST as calcPOST } from "@/app/api/calc/transfer/route";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildCaseForm } from "./one-house-rulings/harness";
import { mkCase } from "./_one-house-pr3a-judge-route";
import { handoff } from "./_one-house-pr6a-routes";
import { captureBody } from "./_one-house-pr3a-calc-route";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { runOneHouseJudgmentPipeline } from "@/app/api/calc/one-house-exemption/judgment-pipeline";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { LAND_ONLY_OTHER_HOUSEHOLD_UNMET_ID } from "@/lib/tax-engine/one-house/land-only-verdict";
import { LAND_ONLY_BUILDING_NOT_SOLD_UNMET_ID } from "@/lib/tax-engine/one-house/land-only-verdict";
import { applyLandOnlyHouseholdVerdict } from "@/lib/tax-engine/one-house/land-only-verdict";
import { applyLandOnlyHouseholdRule } from "@/lib/tax-engine/land-only-owner-household";

async function post(route: typeof judgePOST, url: string, body: Record<string, unknown>) {
  const res = await route(
    new NextRequest(`http://localhost${url}`, {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
}

// 지방(비조정) 주택 · 보유 7년 · 8억 — 일반 1주택이면 비과세
const f = buildCaseForm(mkCase("2025-05-01", {
  isOneHousehold: true, transferDate: "2025-06-01", contractTotalPrice: "800000000",
  asset: { assetKind: "housing", acquisitionDate: "2018-01-01", regionCode: "4182025021", addressJibun: "경기도 가평군 가평읍 읍내리 1", residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0" },
  houses: [],
}));

async function judge(over: Record<string, unknown>) {
  return post(judgePOST, "/api/calc/one-house-exemption", { ...(buildOneHouseExemptionApiBody(f) as Record<string, unknown>), ...over });
}
async function calc(over: Record<string, unknown>) {
  const t = handoff(f);
  const body = await captureBody({ ...t, assets: [{ ...t.assets[0], fixedAcquisitionPrice: "300000000" }, ...t.assets.slice(1)] } as never);
  return post(calcPOST, "/api/calc/transfer", { ...body, ...over });
}

describe("D-39 · I-02 격자 — 같은 TransferTaxInput을 계산기 엔진과 판정 파이프라인에(토지만 본인 × 건물 소유자 세대)", () => {
  const rates = makeMockRates();
  const D = (x: string) => new Date(x);
  /** 지방 8억 · 주택·토지 2014-09-01 별개 취득 · 거주 10년(`land-only-lthd-rate-basis.anchor`와 같은 모양) */
  const input = (over: Partial<TransferTaxInput>) =>
    baseTransferInput({
      propertyType: "housing", transferPrice: 800_000_000, acquisitionPrice: 400_000_000,
      landTransferPrice: 320_000_000, buildingTransferPrice: 480_000_000, landStandardPriceAtTransfer: 320_000_000, buildingStandardPriceAtTransfer: 480_000_000,
      landAcquisitionPrice: 100_000_000, buildingAcquisitionPrice: 300_000_000,
      acquisitionDate: D("2014-09-01"), landAcquisitionDate: D("2014-09-01"), transferDate: D("2024-06-01"),
      isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual",
      residencePeriodMonths: 120, isOneHousehold: true, householdHousingCount: 1, expenses: 0, annualBasicDeductionUsed: 0,
      ...over,
    } as Partial<TransferTaxInput>);
  const pipeline = (i: TransferTaxInput) => runOneHouseJudgmentPipeline(i, parseRatesFromMap(rates), D("2024-06-01"), false).judgment;
  it.each([
    ["본인이 모두 소유(대조)", {}, true],
    ["토지만 본인 · 건물 소유자 같은 세대", { selfOwns: "land_only", buildingOwnerSameHousehold: true, buildingOwnerHouseholdMerged: false }, true],
    ["토지만 본인 · 건물 소유자 다른 세대", { selfOwns: "land_only", buildingOwnerSameHousehold: false }, false],
  ] as const)("%s — 계산기 = 판정 = 비과세 %s", (_n, over, exempt) => {
    const i = input(over as Partial<TransferTaxInput>);
    expect(calculateTransferTax(i, rates).isExempt).toBe(exempt);
    expect(pipeline(i).isExempt).toBe(exempt);
  });
  it("다른 세대는 사유 카드 · 같은 세대는 판정 그대로(합가일 확인 고지는 route로 닿지 않아 2026-11-23 지웠다)", () => {
    const other = pipeline(input({ selfOwns: "land_only", buildingOwnerSameHousehold: false } as Partial<TransferTaxInput>));
    expect(other.unmetExceptions.map((u) => u.id)).toContain(LAND_ONLY_OTHER_HOUSEHOLD_UNMET_ID);
    const same = pipeline(input({ selfOwns: "land_only", buildingOwnerSameHousehold: true } as Partial<TransferTaxInput>));
    expect(same.isExempt).toBe(true);
    expect(same.undetermined.filter((u) => u.id.startsWith("154-1-land-only"))).toEqual([]);
    expect(same.unmetExceptions.filter((u) => u.id.startsWith("154-1-land-only"))).toEqual([]);
  });
  it("D3-W1 — 같은 세대 · 건물 미양도(「아니오」)는 「다른 세대」 카드를 싣지 않는다: 과세(2채)면 사유 카드 0건 · 비과세를 거두면(1채) 시행규칙 §72② 카드", () => {
    const sameNotSold = (n: number) =>
      pipeline(input({ selfOwns: "land_only", buildingOwnerSameHousehold: true, buildingOwnerHouseholdMerged: false, landOnlyBuildingSoldTogether: false, householdHousingCount: n } as Partial<TransferTaxInput>));
    const two = sameNotSold(2);
    expect(two.isExempt).toBe(false);
    expect(two.unmetExceptions.filter((u) => u.label.includes("다른 세대"))).toEqual([]);
    expect(two.unmetExceptions.filter((u) => u.id === LAND_ONLY_BUILDING_NOT_SOLD_UNMET_ID)).toEqual([]);
    const one = sameNotSold(1);
    expect(one.isExempt).toBe(false);
    expect(one.unmetExceptions.filter((u) => u.label.includes("다른 세대"))).toEqual([]);
    expect(one.unmetExceptions.filter((u) => u.id === LAND_ONLY_BUILDING_NOT_SOLD_UNMET_ID).map((u) => u.legalBasis)).toEqual(["소득세법 시행규칙 §72 ②"]);
    expect(one.unmetExceptions.flatMap((u) => u.reasons).filter((r) => r.includes("계약 총액"))).toEqual([]);
  });
  it("D3-X1 — 같은 세대 · 「아니오」 · 1채 · 과세 판정이어도 「예」였다면 표2가 서면 표2 닫음 사유는 계산기 경고 종류(not_sold_table2)라 판정 메뉴 사유 카드는 0건(거둔 비과세가 없다)", () => {
    // 과세 판정(§89② 배제 등)은 이 격자 입력으로 만들지 않고 판정 결과의 비과세만 끈다 — 계산기 경로의 같은 사실은 `sr1225-140` D3-X1이 route로 잰다.
    const i = input({ selfOwns: "land_only", buildingOwnerSameHousehold: true, buildingOwnerHouseholdMerged: false, landOnlyBuildingSoldTogether: false } as Partial<TransferTaxInput>);
    const taxable = { ...pipeline({ ...i, landOnlyBuildingSoldTogether: true }), isExempt: false, isPartialExempt: false };
    expect(applyLandOnlyHouseholdRule(taxable, i)).toMatchObject({ noticeKind: "not_sold_table2", judgment: taxable });
    const out = applyLandOnlyHouseholdVerdict(taxable, i);
    expect(out.unmetExceptions.filter((u) => u.id === LAND_ONLY_BUILDING_NOT_SOLD_UNMET_ID || u.label.includes("다른 세대"))).toEqual([]);
  });
  it("D3-Z1 — 같은 세대 · 「아니오」 · 1채 · 보유 2년 미만(과세)이면 「예」여도 표2가 서지 않아(보유 3년 미만) 계산기 표2 닫음 사유도 판정 메뉴 사유 카드도 0건", () => {
    const i = input({
      selfOwns: "land_only", buildingOwnerSameHousehold: true, buildingOwnerHouseholdMerged: false, landOnlyBuildingSoldTogether: false,
      acquisitionDate: D("2023-03-01"), landAcquisitionDate: D("2023-03-01"),
    } as Partial<TransferTaxInput>);
    expect(pipeline({ ...i, landOnlyBuildingSoldTogether: true }).isExempt).toBe(false);
    const j = pipeline(i);
    expect(j.isExempt).toBe(false);
    expect(j.unmetExceptions.filter((u) => u.id === LAND_ONLY_BUILDING_NOT_SOLD_UNMET_ID || u.label.includes("다른 세대"))).toEqual([]);
    expect((calculateTransferTax(i, rates).warnings ?? []).filter((w) => w.includes("서면-2016-부동산-5151"))).toEqual([]);
  });
});

describe("D-25 계산기 route — 판정 메뉴 전용 키 400", () => {
  it.each([
    ["transferorNonResidentAtTransfer", true],
    ["demolishedBeforeBalance", { contractDate: "2023-01-01" }],
    ["usageChangedBeforeBalance", { contractDate: "2023-01-01" }],
  ] as const)("%s", async (key, value) => {
    const r = await calc({ [key]: value });
    expect(r.status).toBe(400);
    expect(Object.keys(r.json.error.fieldErrors)).toEqual([key]);
  });
  it("대조 — 판정 route는 같은 키를 받는다", async () => {
    expect((await judge({ transferorNonResidentAtTransfer: false })).status).toBe(200);
  });
});
