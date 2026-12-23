/**
 * ⑳(영 §155⑳ 장기임대주택 거주주택 특례) 시나리오 A2(12억 초과) × 함께 양도 배율 초과 부수토지 — 기획재정부 재산세제과-915 회신 방식의 단위 몫.
 *
 * 함께 양도 1세대1주택 단위는 주택 카드 결과의 부분과세 여부로 초과분 몫(`resolveUnitExcessShares`)을 나눈다. ⑳ 특례 경로는 조기반환이라 결과에
 * `isPartialExempt`가 없어 몫이 없었고(한도 내 카드가 자기 양도차익만 안분 — 초과분이 한 번 덜 빠짐), 주택 카드 쪽 회신 산식은 단위 몫(`highValueExcessShare`)을
 * 읽지 않았다. 영 §155⑳은 거주주택을 1주택으로 보아 §154①을 적용할 뿐이라 고가주택 안분은 일반 1세대1주택과 같다 — 그래서 기준은
 * ① 같은 묶음의 ⑳ 없는 1주택 입력과 ② 같은 사실의 단건 입력(⑳ 있음)이다.
 *
 * | 시료 | 수정 전 ⑳ 묶음 | 수정 후 = ⑳ 없는 묶음 = 단건 |
 * |---|---|---|
 * | 주택 10억 + 부수토지 4억(400㎡) | 13,119,070 | 11,704,785 |
 * | 주택 10억 + 부수토지 6억(500㎡) | 43,566,600 | 36,415,500 |
 * | 주택 카드 자기 토지 200㎡ + 부수토지 카드 300㎡ | 85,143,666 | 68,423,666 |
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";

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

const TD = "2026-02-16";
const D = (s: string) => new Date(s);
const rates = loadFallbackTransferRates(new Date(TD));
beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(rates as never);
});

/** 주택 카드 — 정착면적 100㎡ · 수도권 주거지역(배율 3배 → 한도 300㎡) · 1세대1주택 · 거주 5년 · 2014 취득. */
const primary = (house: number, land: number, over: object = {}) => ({
  propertyType: "housing", transferPrice: house, transferDate: TD, acquisitionPrice: house / 2, acquisitionDate: "2014-01-01", acquisitionCause: "purchase",
  expenses: 0, useEstimatedAcquisition: false, householdHousingCount: 1, residencePeriodMonths: 60, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
  isUnregistered: false, isNonBusinessLand: false, isOneHousehold: true, reductions: [], annualBasicDeductionUsed: 0, buildingFootprintArea: 100, isUrbanArea: true,
  appurtenantLandZone: "metropolitan_residential", totalSalePrice: house + land, standardPriceAtTransferForApportion: house / 1000, ...over,
});
const landCard = (price: number, acq: number, over: object = {}) => ({
  assetId: "c1", assetLabel: "부수토지", assetKind: "land", landNature: "appurtenant_to_housing", acquisitionCause: "purchase", acquisitionDate: "2014-01-01",
  fixedAcquisitionPrice: acq, standardPriceAtTransfer: price / 1000, directExpenses: 0, isOneHousehold: true, areaM2: 200, reductions: [], ...over,
});
/** 주택 카드가 자기 토지(분리 파트 200㎡)를 든다. */
const sepHouse = (bld: number, bldAcq: number, ownLand: number, ownLandAcq: number, compLand: number) =>
  primary(bld + ownLand, compLand, {
    acquisitionPrice: bldAcq + ownLandAcq, isSeparateAcquisition: true, selfOwns: "both", landAcquisitionDate: "2014-01-01",
    landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual", landTransferPrice: ownLand, buildingTransferPrice: bld,
    landAcquisitionPrice: ownLandAcq, buildingAcquisitionPrice: bldAcq, acquisitionArea: 200, transferArea: 200,
    landStandardPriceAtTransfer: ownLand, buildingStandardPriceAtTransfer: bld,
  });

type Prop = { propertyId: string; income: number; longTermHoldingDeduction: number };
type Agg = { totalTax: number; warnings?: string[]; properties: Prop[] };
async function post(body: object): Promise<Agg> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  const json = (await res.json()) as { data?: { aggregated: Agg }; error?: unknown };
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return json.data!.aggregated;
}
const byId = (a: Agg, id: string) => a.properties.find((p) => p.propertyId === id)!;

/** ⑳ 임대주택 1호 — 비수도권 · 임대개시일 기준시가 2.5억 · 8년 임대(호별 요건 충족). route 입력은 ISO 문자열, 엔진 직접 입력은 Date. */
const rentalUnit = (iso: boolean) => ({
  businessRegistrationDate: iso ? "2018-06-01T00:00:00.000Z" : D("2018-06-01"), rentalRegistrationDate: iso ? "2018-06-01T00:00:00.000Z" : D("2018-06-01"),
  rentalCategory: "long_general", rentalAcquisitionType: "purchase", isApartment: false, region: "non-metro",
  isExcluded918Rule: false, hasContractDepositProof: false, isExcludedShortToLongChange: false,
  standardPriceAtRentalStart: 250_000_000, acquisitionOfficialPrice: 250_000_000, isNationalSizeHousing: true,
  hasMinimum2Units: false, hasMinimum5UnitsInCity: false, rentalMonths: 96, rentalAutoTermination: false, requirementsConfirmed: true,
});
const rhe = (iso: boolean) => ({ applyException: true, scenario: "A", rentalUnits: [rentalUnit(iso)], priorRentalExemptionHistory: "none" });

/** 같은 사실의 단건 입력 — 주택 1건 · 토지 전체(면적 area) · 토지·건물 분리 실가 · ⑳ 선언. */
const single = (house: number, landP: number, landAcq: number, area: number, houseAcq: number, over: object = {}) =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "housing", transferPrice: house + landP, acquisitionPrice: houseAcq + landAcq, transferDate: D(TD), acquisitionDate: D("2014-01-01"),
      landAcquisitionDate: D("2014-01-01"), isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", landTransferPrice: landP,
      buildingTransferPrice: house, landAcquisitionPrice: landAcq, buildingAcquisitionPrice: houseAcq, landStandardPriceAtTransfer: landP,
      buildingStandardPriceAtTransfer: house, buildingFootprintArea: 100, acquisitionArea: area, appurtenantLandZone: "metropolitan_residential",
      residencePeriodMonths: 60, isOneHousehold: true, householdHousingCount: 1, annualBasicDeductionUsed: 0, expenses: 0,
      rentalHousingException: rhe(false),
      ...over,
    } as never),
    rates,
  );

describe("⑳ A2 × 함께 양도 배율 초과 — 단위 몫(재산세제과-915)이 ⑳ 없는 1주택·단건과 같다", () => {
  it.each([
    // 이름, 묶음(⑳ 선언 여부 → body), 세액, 단건 인자
    ["주택 10억 + 부수토지 4억(400㎡) (수정 전 13,119,070)", (o: object) => ({ ...primary(1_000_000_000, 400_000_000, o), companionAssets: [landCard(400_000_000, 200_000_000, { areaM2: 400 })] }), 11_704_785, [1_000_000_000, 400_000_000, 200_000_000, 400, 500_000_000]],
    ["주택 10억 + 부수토지 6억(500㎡) (수정 전 43,566,600)", (o: object) => ({ ...primary(1_000_000_000, 600_000_000, o), companionAssets: [landCard(600_000_000, 300_000_000, { areaM2: 500 })] }), 36_415_500, [1_000_000_000, 600_000_000, 300_000_000, 500, 500_000_000]],
    ["주택 카드 자기 토지 200㎡ + 부수토지 카드 300㎡ — ⑳ 주택 카드도 몫을 받는다 (수정 전 85,143,666)", (o: object) => ({ ...sepHouse(800_000_000, 300_000_000, 400_000_000, 200_000_000, 600_000_000), ...o, companionAssets: [landCard(600_000_000, 300_000_000, { areaM2: 300 })] }), 68_423_666, [800_000_000, 1_000_000_000, 500_000_000, 500, 300_000_000]],
    ["부수토지 카드 두 장(각 200㎡) · 14억 + 6억", (o: object) => ({ ...primary(1_400_000_000, 600_000_000, o), companionAssets: [landCard(300_000_000, 150_000_000, { assetId: "c1" }), landCard(300_000_000, 150_000_000, { assetId: "c2" })] }), 55_187_000, [1_400_000_000, 600_000_000, 300_000_000, 400, 700_000_000]],
  ] as const)("%s", async (_n, body, tax, s) => {
    const on = await post(body({ rentalHousingException: rhe(true) }));
    const off = await post(body({}));
    expect(on.totalTax).toBe(tax);
    expect(off.totalTax).toBe(tax);
    const sr = single(...(s as unknown as [number, number, number, number, number]));
    expect(sr.rentalHousingExceptionDetail?.scenarioId).toBe("RH-A2");
    expect(sr.totalTax).toBe(tax);
  }, 60_000);

  it("주택 카드 건물 양도차익 0 · 몫 반영 뒤 과세분 0이어도 부분과세(비과세 아님) — 카드 판정·915 고지 줄 수가 ⑳ 없는 묶음과 같다", async () => {
    const body = (o: object) => ({
      ...sepHouse(800_000_000, 800_000_000, 400_000_000, 200_000_000, 600_000_000), ...o,
      companionAssets: [landCard(600_000_000, 300_000_000, { areaM2: 300 })],
    });
    const on = await post(body({ rentalHousingException: rhe(true) }));
    const off = await post(body({}));
    expect(on.totalTax).toBe(off.totalTax);
    type Flags = { isExempt?: boolean; isPartialExempt?: boolean };
    for (const id of ["primary", "c1__appurtenant"]) {
      expect((byId(on, id) as unknown as Flags).isExempt, id).not.toBe(true);
      expect((byId(off, id) as unknown as Flags).isExempt, id).not.toBe(true);
    }
    // 수정 전 ⑳ 묶음은 주택 카드가 「§155⑳ 비과세」 · 카드가 「주택부수토지 — 1세대1주택 비과세」였다.
    const n915 = (a: Agg) => (a.warnings ?? []).filter((w) => w.includes("고가주택에 배율 초과 부수토지가 함께 있어")).length;
    expect(n915(on)).toBe(n915(off));
  }, 60_000);

  it("한도 내 카드는 초과분이 안분값보다 커서 0 — 10억 + 6억(500㎡): 수정 전 ⑳만 18,000,000 과세", async () => {
    const on = await post({ ...primary(1_000_000_000, 600_000_000, { rentalHousingException: rhe(true) }), companionAssets: [landCard(600_000_000, 300_000_000, { areaM2: 500 })] });
    expect(byId(on, "c1__appurtenant").income).toBe(0);
    expect(byId(on, "c1__excess").income).toBe(91_200_000);
  }, 60_000);
});

/**
 * 영 §167의2①1호 — 차손은 「같은 세율을 적용받는 자산」에서 먼저 공제한다. ⑳ 특례 결과에 적용 호(`rateClause`) echo가 없어 다건 차손 통산의
 * 세율 축(`lossOffsetRateKey`)이 ⑳ 주택을 `solo:`(호 불명)로 떼었다 — 한도 내 차손 카드(§55① 누진표)의 차손이 같은 표의 주택 대신 다른 세율
 * 그룹(배율 초과 비사업용 토지)으로 갔다.
 */
describe("⑳ 결과의 적용 호 echo — 차손 통산 같은 세율 축이 ⑳ 없는 묶음과 같다", () => {
  type Row = Prop & { lossOffsetRateKey?: string; rateClause?: string; incomeAfterOffset?: number };
  it("이익·차손 혼합 M1(주택 8억 · 필지1 +2억 · 필지2 −1억, 각 200㎡) → 2,649,428 (수정 전 ⑳ 2,422,840)", async () => {
    const body = (o: object) => ({
      ...primary(800_000_000, 600_000_000, o),
      companionAssets: [landCard(300_000_000, 100_000_000, { assetId: "c1" }), landCard(300_000_000, 400_000_000, { assetId: "c2" })],
    });
    const on = await post(body({ rentalHousingException: rhe(true) }));
    const off = await post(body({}));
    expect(off.totalTax).toBe(2_649_428);
    expect(on.totalTax).toBe(2_649_428);
    const house = byId(on, "primary") as Row;
    expect(house.lossOffsetRateKey).toBe("prog:104-1-1");
    expect(house.rateClause).toBe("104-1-1");
    // 주택 카드 소득금액 끝수 1원(22,857,142 vs 22,857,143 — 카드별 절사 · 기존 수용) 안에서 같은 통산
    expect(Math.abs(house.incomeAfterOffset! - (byId(off, "primary") as Row).incomeAfterOffset!)).toBeLessThanOrEqual(1);
  }, 60_000);

  it("단건 ⑳ A2(배율 이내 300㎡) 결과도 적용 호를 싣는다(신고서 ③ 세율구분 코드 — 종전 「-」) · 배율 초과 파트가 있으면 일반 경로처럼 자산 단위 호는 없다", () => {
    const r = single(1_000_000_000, 400_000_000, 200_000_000, 300, 500_000_000);
    expect(r.rentalHousingExceptionDetail?.scenarioId).toBe("RH-A2");
    expect(r.rateClause).toBe("104-1-1");
  });

  it("전액 비과세 ⑳ A1(8억 + 3억, 300㎡ · 세대 주택 수 2 = 거주주택 + 임대주택)은 호를 싣지 않는다 — 일반 경로 비과세처럼 신고서 ③ 빈칸(종전 「1-10」)", () => {
    const r = single(800_000_000, 300_000_000, 150_000_000, 300, 400_000_000, { householdHousingCount: 2 });
    expect(r.rentalHousingExceptionDetail?.scenarioId).toBe("RH-A1");
    expect(r.isExempt).toBe(true);
    expect(r.rateClause).toBeUndefined();
  });
});
