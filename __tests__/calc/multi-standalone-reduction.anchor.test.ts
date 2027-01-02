/**
 * anchor: 다건 「건별 배분」 표의 「건별 단독감면」 = 그 물건만 단건 계산기에 넣었을 때의 감면세액.
 * 계획서: docs/02-design/features/transfer-multi-order-invariance.plan.md 「건별 단독감면」 절
 *
 * 종전 열은 `reductionAmount`(기본공제 차감 전 · 5년 이력 미반영 · 신고 전체의 §127⑦/이월과세 선택 · 일반건물 카드별)였다.
 * 기대값은 단건 route 결과로 정한다 — 같은 폼을 단건 ④→route와 다건 ④→route로 각각 돌린다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildMultiBody, postMulti, runSingle } from "./_helpers/single-multi-route-parity";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { MIX, mkForm } from "../api/_helpers/sr1225-mixed-forms";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 999, remaining: 999, resetAt: 0 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

beforeEach(async () => {
  const actual = await vi.importActual<typeof import("@/lib/db/tax-rates")>("@/lib/db/tax-rates");
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => actual.loadFallbackTransferRates(d as Date));
});

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

const OWN = { type: "self_farming", farmingYears: "10" };
const LAND = {
  assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionArea: "300", transferArea: "300",
  areaScenario: "same", addressJibun: "강원 원주시 3-7", regionCode: "5113010100", acquisitionDate: "2015-01-01",
};
const land = (sale: number, acq: number, extra: J = {}) => ({
  ...LAND, actualSalePrice: String(sale), fixedAcquisitionPrice: String(acq), reductions: [OWN], ...extra,
});

function formOf(asset: J, over: J = {}): TransferFormData {
  return {
    ...createDefaultTransferFormData(), transferDate: "2026-12-30", filingDate: "2027-02-28", isOneHousehold: false,
    householdHousingCount: "0", totalTransferExpense: "0", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    contractTotalPrice: asset.actualSalePrice, ...over, assets: [{ ...makeDefaultAsset(1), ...asset }],
  } as unknown as TransferFormData;
}

/** 단건 계산기 감면세액 — 일반건물 · 채무분처럼 집계로 답하는 경로는 `aggregated`다. */
async function singleReduction(form: TransferFormData): Promise<number> {
  const s = await runSingle(form);
  expect(s.status, JSON.stringify(s.json).slice(0, 500)).toBe(200);
  const data = (s.json as J).data;
  const r = data.aggregated ?? data.result;
  return (data.mode === "mixed-use" ? r.total : r).reductionAmount ?? 0; // 겸용 단건은 `total` 아래에 있다
}

async function multi(forms: TransferFormData[], patch: J = {}) {
  const m = await postMulti({ ...(await buildMultiBody(forms)), ...patch });
  expect(m.status, JSON.stringify(m.json).slice(0, 500)).toBe(200);
  return (m.json as J).data;
}

/** 폼 항목(p1, p2 …)별 새 필드 — 카드 여러 장이면 모든 카드가 같은 값이어야 한다. */
function standaloneByForm(data: J, count: number): (number | undefined)[] {
  return Array.from({ length: count }, (_, i) => {
    const id = `p${i + 1}`;
    const rows = data.properties.filter((p: J) => p.propertyId === id || p.propertyId.split("#")[1] === id);
    const values = [...new Set(rows.map((p: J) => p.standaloneReduction?.amount))];
    expect(values.length, `${id} 카드마다 값이 다르다`).toBe(1);
    return values[0] as number | undefined;
  });
}

/** 단건 = 다건의 새 필드 */
async function expectStandalone(forms: TransferFormData[], expected: number[], patch: J = {}) {
  const singles: number[] = [];
  for (const f of forms) singles.push(await singleReduction(f));
  expect(singles, "단건 계산기 값").toEqual(expected);
  const data = await multi(forms, patch);
  expect(standaloneByForm(data, forms.length)).toEqual(expected);
  return data;
}

describe("건별 단독감면 = 단건 계산기 감면세액", () => {
  it("1건 — 기본공제 차감 뒤 값(종전 7,344,000)", async () => {
    const data = await expectStandalone([formOf(land(150_000_000, 80_000_000))], [6_744_000]);
    // 세액 경로가 읽는 종전 필드는 그대로다
    expect(data.properties[0].reductionAmount).toBe(7_344_000);
  });

  it("올해 기본공제를 이미 썼으면 단독값에도 반영", async () => {
    const f = formOf(land(150_000_000, 80_000_000), { annualBasicDeductionUsed: "2500000" });
    await expectStandalone([f], [7_344_000], { annualBasicDeductionUsed: 2_500_000 });
  });

  it("5년 감면 이력 — 2건 각각 남은 한도", async () => {
    const usage = [{ year: 2025, type: "self_farming", amount: 190_000_000 }];
    const forms = [600_000_000, 300_000_000].map((sale) => formOf(land(sale, 80_000_000), { priorReductionUsage: usage }));
    await expectStandalone(forms, [10_000_000, 10_000_000]);
  });

  it("§127⑦ 겹침 — 그 자산만의 선택(신고 전체는 공익수용을 고른다)", async () => {
    const both = [
      OWN,
      { type: "public_expropriation", expropriationCash: "900000000", expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "2025-01-02" },
    ];
    const forms = [formOf(land(600_000_000, 80_000_000)), formOf(land(900_000_000, 80_000_000, { reductions: both }))];
    const data = await expectStandalone(forms, [100_000_000, 100_000_000]);
    const b = data.properties.find((p: J) => p.propertyId === "p2");
    expect(b.reductionType).toBe("public_expropriation");
    expect(b.standaloneReduction.types).toEqual(["self_farming"]);
  });

  it("이월과세 — 그 자산만의 A/B 채택(신고 전체는 B)", async () => {
    const co = formOf(
      land(300_000_000, 0, {
        acquisitionCause: "carryover_gift", acquisitionDate: "2024-03-04", fixedAcquisitionPrice: "",
        carryover: {
          ...CARRYOVER_DEFAULTS, giftRegistryDate: "2024-03-04", donorAcquisitionDate: "2005-01-10", donorAcquisitionPrice: "250000000",
          useEstimatedAcquisition: false, giftTaxAmount: "0", donorCapitalExpenditure: "0", giftDateValuation: "260000000",
          donorRelation: "lineal", donorSameHousehold: "no",
        },
      }),
    );
    await expectStandalone([co, formOf(land(900_000_000, 80_000_000))], [3_615_000, 100_000_000]);
  });

  it.each([
    { label: "한도 안", sale: "1924832690", landPrice: "2,000,000", building: "900000000", expected: 69_629_333 },
    { label: "물건 단위 §133 한도", sale: "6000000000", landPrice: "20,000,000", building: "3000000000", expected: 200_000_000 },
  ])("일반건물 — 카드 합이 아니라 물건 1건 값 ($label)", async ({ sale, landPrice, building, expected }) => {
    const gb = formOf({
      assetKind: "general_building", acquisitionCause: "purchase", gbBuildingAcquisitionCause: "purchase", addressJibun: "서울특별시 종로구 청운동 1-1",
      acquisitionDate: "2009-03-01", useEstimatedAcquisition: false, landAcqMode: "actual", buildingAcqMode: "actual",
      fixedAcquisitionPrice: "238291220", actualSalePrice: sale, gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50",
      gbTransferLandPricePerSqm: landPrice, gbTransferBuildingValue: building, gbAcqLandPricePerSqm: "1,000,000", gbAcqBuildingValue: "100,000,000",
      gbZoneType: "general_residential",
      reductions: [{ type: "public_expropriation", expropriationCash: sale, expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "2025-01-02" }],
    });
    const data = await expectStandalone([gb], [expected]);
    expect(data.properties.map((p: J) => p.propertyId)).toEqual(["land#p1", "building#p1"]);
  });

  it("공유 지분 50%", async () => {
    const half = { ownershipNumerator: "1", ownershipDenominator: "2", ownershipRemainderThirdParty: "yes" };
    const forms = [formOf(land(600_000_000, 160_000_000, half)), formOf(land(300_000_000, 80_000_000))];
    const singles = [await singleReduction(forms[0]), await singleReduction(forms[1])];
    expect(singles[0]).toBeGreaterThan(0);
    const data = await multi(forms);
    expect(standaloneByForm(data, 2)).toEqual(singles);
  });
});

describe("겸용주택 — 카드로 펼쳐 합산해도 단독감면은 단건 겸용 엔진 값", () => {
  const EXPROPRIATION = { type: "public_expropriation", expropriationCash: "2000000000", expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "2025-01-02" };
  // 겸용 수용 — 소득세법 시행령 §164⑨1호 보상 총액 칸
  const NOTICE = {
    transferCause: "public_expropriation", expropriationNoticeDate: "2025-01-02",
    housingCompensationTotal: "1400000000", housingCompensationBasisTotal: "700000000",
    mixedCommercialLandCompensationTotal: "500000000", mixedCommercialLandCompensationBasisTotal: "300000000",
  };
  const mixed = (over: J = {}) =>
    mkForm({ assets: [MIX({ useEstimatedAcquisition: true, fixedAcquisitionPrice: "", ...NOTICE, reductions: [EXPROPRIATION] })], ...over });

  it.each([
    ["환산 · 타주택 1채", mixed()],
    ["환산 · 1주택", mixed({ houses: [] })],
  ])("수용 감면 %s — 카드별 절사 합이 아니라 단건 값", async (_n, f) => {
    const expected = await singleReduction(f);
    expect(expected).toBeGreaterThan(0);
    await expectStandalone([f], [expected]);
  });
  it("올해 기본공제를 이미 쓴 신고 — 기사용액이 단독감면에도 반영된다", async () => {
    const used = { ...mixed(), annualBasicDeductionUsed: "2500000" } as TransferFormData;
    const expected = await singleReduction(used);
    expect(expected).not.toBe(await singleReduction(mixed()));
    await expectStandalone([used], [expected], { annualBasicDeductionUsed: 2_500_000 });
  });
});
