// @vitest-environment jsdom
/**
 * anchor(배선): 장기거주 1세대1주택 기본공제(「소득세법」 §103① 단서 · 2027.1.1. 이후 양도) — 실제 1주택인 세대의 «그 주택»에만 닿는다. 폼 → ④ → route → 엔진.
 *
 * ① 실제 1주택 — 장기임대주택을 가진 세대(영 §155⑳), 건물이 다른 세대 소유인 토지, 2021.1.1. 전 취득 분양권.
 * ② 재개발 · 재건축 청산금 수령분은 종전 주택의 일부 양도다 — 공제액을 나누는 방법이 정해지지 않아(§103④) 더 빼지 않는다.
 * ③ 묻지 않은 요건을 «확인하지 못했다»고 적지 않는다. ④ 이월과세 주택의 증여 전 같은 세대 거주.
 *
 * 기대값은 법 산식의 손계산이다(각 줄 주석). 세율은 §55① 누진.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { amendment2027FormNotices } from "@/lib/calc/amendment-2027-form-notices";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { withIdentityHousingBuildingStdOnForm } from "../tax-engine/_helpers/mixed-use-identity-std-form";

afterEach(cleanup);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const OK = { relatedBuyer: "no", nonResident: "no" };
const G = 2_500_000;

async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
const HOUSE = {
  assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2013-03-01", fixedAcquisitionPrice: "700000000", actualSalePrice: "1850000000",
  addressJibun: "제주시 2-2", regionCode: "5011010100", residenceInputMode: "interval", residencePeriods: [{ moveInDate: "2013-03-10", moveOutDate: "2025-03-20" }], longResidenceFacts: OK,
};
function form(asset: J = {}, over: J = {}, more: J[] = []): TransferFormData {
  const price = asset.actualSalePrice ?? HOUSE.actualSalePrice;
  return {
    ...createDefaultTransferFormData(), transferDate: "2027-09-15", contractTotalPrice: price, isOneHousehold: true, householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual", ...over,
    assets: [{ ...HOUSE, ...asset }, ...more].map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  } as unknown as TransferFormData;
}
/** ⑧을 통과한 폼만 보낸다 — 화면에서 닿지 않는 조합으로 확인하지 않는다. */
const body = (f: TransferFormData): J => {
  expect([0, 1, 2, 3, 4].flatMap((s) => collectStepIssues(s, f).map((i) => `${s}:${i.message}`))).toEqual([]);
  return buildTransferTaxRequestBody(f);
};
const single = async (f: TransferFormData) => {
  const d = await post(SINGLE, body(f));
  return d.result ?? d.aggregated;
};
/** 화면 조건(질문)이 닫혀 있어도 답을 붙여 보낸 직접 API 호출 */
const direct = async (f: TransferFormData) => (await post(SINGLE, { ...body(f), longResidenceFacts: OK })).result;
const multi = async (f: TransferFormData) =>
  post(MULTI, { taxYear: 2027, annualBasicDeductionUsed: 0, properties: [{ ...buildPropertyPayload(f), propertyId: "p1", propertyLabel: "p1" }] });
const asked = (f: TransferFormData): boolean => {
  const { container } = render(<Step4 form={f} onChange={() => {}} />);
  const seen = container.querySelector('[data-testid^="long-residence-"]') !== null;
  cleanup();
  return seen;
};
const notice = (r: J): string | undefined => r.lawChangeNotices?.find((n: J) => n.id.startsWith("basic_deduction"))?.text;
const taxOf = (r: J) => [r.basicDeduction, r.calculatedTax];

const RENTAL = (price: string) => ({
  rentalHousingException: {
    ...(makeDefaultAsset(1) as J).rentalHousingException, applyException: true, scenario: "A",
    rentalUnits: [{ ...makeDefaultRentalUnit(), businessRegistrationDate: "2017-05-01", rentalRegistrationDate: "2017-05-01", rentalRegisteredDate: "2017-05-01", standardPriceAtRentalStart: price, rentalInputMode: "direct", rentalMonths: "124", requirementsConfirmed: true }],
  },
});
const [MET, UNMET] = [RENTAL("310000000"), RENTAL("710000000")];
const LAND = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2020-01-01", fixedAcquisitionPrice: "100000000", actualSalePrice: "150000000", addressJibun: "제주시 9-9", regionCode: "5011010100" };

describe("장기임대주택을 가진 세대 — 임대주택을 명부에 넣지 않으면 주택 수는 1로 넘어온다", () => {
  it("특례 불성립이면 1세대1주택이 아니다 — 250만원, 고지 · 질문 없음", async () => {
    // 11.5억 × (1 − 28%) = 828,000,000 − 2,500,000 = 825,500,000 × 42% − 35,940,000
    const f = form(UNMET);
    const r = await single(f);
    expect(taxOf(r)).toEqual([G, 310_770_000]);
    expect([r.longResidenceDeduction, notice(r)]).toEqual([undefined, undefined]);
    expect(asked(f)).toBe(false);
    const m = await multi(f);
    expect([...taxOf(m), notice(m)]).toEqual([G, 310_770_000, undefined]);
  });
  it("특례 성립이면 특례로 보는 1주택이다 — 250만원 + 그 사유", async () => {
    // 전체 차익 중 12억 초과분의 표2 80% 공제 뒤 80,810,810 − 2,500,000 = 78,310,810 × 24% − 5,760,000
    const f = form(MET);
    const r = await single(f);
    expect(taxOf(r)).toEqual([G, 13_034_594]);
    expect(r.longResidenceDeduction).toEqual({ applied: false, reasons: ["deemed_one_house"] });
    expect(notice(r)).toContain("특례로 1주택으로 보는 경우");
    expect(asked(f)).toBe(false);
  });
  it("함께 양도 — 불성립이면 초과분이 없다", async () => {
    // 828,000,000 + 토지 43,000,000 = 871,000,000 − 2,500,000 = 868,500,000 × 42% − 35,940,000
    const r = await single(form(UNMET, { contractTotalPrice: "2000000000", assetSplitMode: "companion" }, [LAND]));
    expect([...taxOf(r), r.longResidenceBasicDeduction, notice(r)]).toEqual([G, 328_830_000, undefined, undefined]);
  });
  it("겸용 — 성립 137,964,844 + 사유, 불성립 483,735,000 + 고지 없음", async () => {
    const MIXED = {
      isMixedUseHouse: true, residentialFloorArea: "70", nonResidentialFloorArea: "30", buildingFootprintArea: "50", mixedUseTotalLandArea: "100", mixedZoneType: "general_residential", mixedIsMetropolitanArea: true,
      mixedTransferHousingPrice: "400000000", mixedTransferCommercialBuildingPrice: "80000000", mixedTransferLandPricePerSqm: "2000000", mixedAcqHousingPrice: "200000000", mixedAcqCommercialBuildingPrice: "40000000",
      mixedAcqLandPricePerSqm: "1000000", actualSalePrice: "2600000000", fixedAcquisitionPrice: "900000000",
    };
    const mixed = (o: object) => withIdentityHousingBuildingStdOnForm(form({ ...MIXED, ...o }));
    // 412,262,110 − 2,500,000 = 409,762,110 × 40% − 25,940,000
    const met = await single(mixed(MET));
    expect([met.total.basicDeduction, met.total.transferTax, met.longResidenceDeduction]).toEqual([G, 137_964_844, { applied: false, reasons: ["deemed_one_house"] }]);
    // 1,224,000,002 − 2,500,000 = 1,221,500,002 × 45% − 65,940,000
    const unmet = await single(mixed(UNMET));
    expect([unmet.total.basicDeduction, unmet.total.transferTax, unmet.longResidenceDeduction, notice(unmet)]).toEqual([G, 483_735_000, undefined, undefined]);
    // 대조 — 실제 1주택 겸용은 종전대로 뺀다: 412,262,110 − 25,000,000 = 387,262,110 × 40% − 25,940,000
    expect((await single(mixed({}))).total.transferTax).toBe(128_964_844);
    expect([asked(mixed(MET)), asked(mixed(UNMET)), asked(mixed({}))]).toEqual([false, false, true]);
  });
  it("재개발 완공주택 — 성립 41,823,287 + 사유, 불성립 118,290,769 + 고지 없음", async () => {
    const APT = {
      assetKind: "redevelopment_apt", redevSubject: "apt", acquisitionDate: "2008-03-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "", redevActualAcquisitionPrice: "500000000", redevApprovalDate: "2019-05-01",
      redevCompletionDate: "2023-02-01", redevRightsValue: "1000000000", redevSettlementDirection: "pay", redevSettlementAmount: "300000000", redevPreApprovalExpenses: "0", redevOriginalAssetType: "housing",
      capitalExpenditure: "0", transferExpense: "0", actualSalePrice: "2200000000", redevPriorHouseResidenceMonths: "100", redevNewHouseResidenceMonths: "30", redevApprovalLawBasis: "urban_renovation_art_74",
      residenceInputMode: "direct", residencePeriodMonthsAsset: "0",
    };
    // 165,034,966 − 2,500,000 = 162,534,966 × 38% − 19,940,000
    const met = await single(form({ ...APT, ...MET }));
    expect([...taxOf(met), met.longResidenceDeduction]).toEqual([G, 41_823_287, { applied: false, reasons: ["deemed_one_house"] }]);
    // 363,076,924 − 2,500,000 = 360,576,924 × 40% − 25,940,000
    const unmet = await single(form({ ...APT, ...UNMET }));
    expect([...taxOf(unmet), unmet.longResidenceDeduction, notice(unmet)]).toEqual([G, 118_290_769, undefined, undefined]);
    // 대조 — 실제 1주택: 140,034,966 × 35% − 15,440,000
    expect(taxOf(await single(form(APT)))).toEqual([25_000_000, 33_572_238]);
  });
});

describe("토지만 본인 소유 — 건물이 다른 세대 소유이면 이 세대의 1주택이 아니다", () => {
  const LAND_ONLY = {
    hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual", landAcquisitionDate: "2011-04-01", acquisitionDate: "2011-04-01",
    landTransferPrice: "1000000000", buildingTransferPrice: "600000000", landAcquisitionPrice: "350000000", buildingAcquisitionPrice: "150000000", fixedAcquisitionPrice: "500000000",
    landStandardPriceAtTransfer: "1000000000", buildingStandardPriceAtTransfer: "600000000", actualSalePrice: "1600000000", selfOwns: "land_only", residenceInputMode: "direct", residencePeriodMonthsAsset: "140",
    longResidenceFacts: { ...OK, coOwnerSpouse: "yes" },
  };
  it("250만원 · 고지와 질문 없음(단건 · 다건)", async () => {
    // 6.5억 × 70% = 455,000,000 − 2,500,000 = 452,500,000 × 40% − 25,940,000
    const f = form({ ...LAND_ONLY, buildingOwnerSameHousehold: false, landOnlyBuildingSoldTogether: true });
    const [r, m] = [await single(f), await multi(f)];
    expect([...taxOf(r), r.longResidenceDeduction, notice(r)]).toEqual([G, 155_060_000, undefined, undefined]);
    expect([...taxOf(m), notice(m)]).toEqual([G, 155_060_000, undefined]);
    expect(asked(f)).toBe(false);
  });
  it("대조 — 같은 세대(건물 소유자가 배우자)면 종전대로 뺀다", async () => {
    // 과세분 162,500,000 − 표2 80% = 32,500,000 − 25,000,000 = 7,500,000 × 6%
    const f = form({ ...LAND_ONLY, buildingOwnerSameHousehold: true, landOnlyBuildingSoldTogether: true, buildingOwnerHouseholdMerged: false });
    expect(taxOf(await single(f))).toEqual([25_000_000, 450_000]);
    expect(asked(f)).toBe(true);
  });
});

describe("수도권 이주 감면 고지 — 1세대가 «수도권주택 1채 외의 다른 주택»을 보유하지 않아야 한다(「조세특례제한법」 §71의3①2호)", () => {
  const SEOUL = { addressJibun: "서울 노원구 상계동 1", regionCode: "1135010500" };
  const LAND_ONLY = {
    hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual", landAcquisitionDate: "2011-04-01", acquisitionDate: "2011-04-01", landTransferPrice: "1000000000",
    buildingTransferPrice: "600000000", landAcquisitionPrice: "350000000", buildingAcquisitionPrice: "150000000", fixedAcquisitionPrice: "500000000", landStandardPriceAtTransfer: "1000000000",
    buildingStandardPriceAtTransfer: "600000000", actualSalePrice: "1600000000", selfOwns: "land_only", buildingOwnerSameHousehold: false, landOnlyBuildingSoldTogether: true, residenceInputMode: "direct", residencePeriodMonthsAsset: "140",
  };
  const PRE_2021 = { householdNoPresaleRightsConfirmed: false, presaleRights: [{ id: "r1", type: "presale_right", region: "non_capital", regionCode: "5011010100", acquisitionDate: "2020-12-31" }] };
  it.each([
    ["실제 1주택", {}, {}, true],
    ["2021.1.1. 전 취득 분양권 보유", {}, PRE_2021, true],
    ["장기임대주택 보유(특례 성립)", MET, {}, false],
    ["장기임대주택 보유(특례 불성립)", UNMET, {}, false],
    ["토지만 소유 · 건물은 다른 세대", LAND_ONLY, {}, false],
  ] as [string, J, J, boolean][])("%s — 계산 전 화면과 결과가 같다", async (_n, asset, over, shown) => {
    const f = form({ ...SEOUL, ...asset }, over);
    const has = (list: { id: string }[] | undefined) => (list ?? []).some((n) => n.id === "capital_area_relocation");
    expect([has(amendment2027FormNotices(f)), has((await single(f)).lawChangeNotices)]).toEqual([shown, shown]);
  });
});

describe("분양권 · 입주권 — 주택 수에 들어가는 권리만 센다", () => {
  const right = (o: object) => ({ householdNoPresaleRightsConfirmed: false, presaleRights: [{ id: "r1", type: "presale_right", region: "non_capital", regionCode: "5011010100", rightValue: "500000000", /* SR1225-43 — 가액기준 지역 권리는 가액이 필수(3억 초과라 결론 불변) */ ...o }] });
  it("2020-12-31 취득 분양권만 있으면 실제 1주택이다 — 질문이 뜨고, 확인하면 7,634,594", async () => {
    // 11.5억 × 6.5/18.5 × 20% = 80,810,811 − 25,000,000 = 55,810,811 × 24% − 5,760,000
    const f = form({}, right({ acquisitionDate: "2020-12-31" }));
    expect(asked(f)).toBe(true);
    expect(taxOf(await single(f))).toEqual([25_000_000, 7_634_594]);
    expect(taxOf(await multi(f))).toEqual([25_000_000, 7_634_594]);
    const none = await single(form({ longResidenceFacts: undefined }, right({ acquisitionDate: "2020-12-31" })));
    expect(none.longResidenceDeduction.reasons).toEqual(["related_buyer_unknown", "non_resident_unknown"]);
  });
  it("동일세대에서 상속받은 분양권은 피상속인 취득일로 본다", async () => {
    const inherited = (decedentSameHouseholdAtInheritance: boolean) =>
      form({}, right({ acquisitionDate: "2022-05-01", isInherited: true, decedentSameHouseholdAtInheritance, decedentAcquisitionDate: "2019-05-01" }));
    expect([asked(inherited(true)), asked(inherited(false))]).toEqual([true, false]);
  });
  it("대조 — 2021-01-01 취득 분양권 · 조합원입주권은 종전과 같다(질문 없음)", async () => {
    // 권리 취득 3년 뒤 양도라 비과세가 배제된다(§89②): 11.5억 × 20% = 230,000,000 − 2,500,000 = 227,500,000 × 38% − 19,940,000
    const f = form({}, right({ acquisitionDate: "2021-01-01" }));
    const r = await single(f);
    expect([...taxOf(r), r.longResidenceDeduction]).toEqual([G, 66_510_000, undefined]);
    expect(asked(f)).toBe(false);
    expect(asked(form({}, right({ type: "redevelopment_right", acquisitionDate: "2020-06-01", managementDisposalApprovalDate: "2020-03-01", memberOrigin: "successor" })))).toBe(false);
  });
});

const REDEV = {
  assetKind: "redevelopment_apt", redevSubject: "apt", useEstimatedAcquisition: false, fixedAcquisitionPrice: "", redevSettlementDirection: "receive", redevPreApprovalExpenses: "0", redevOriginalAssetType: "housing",
  capitalExpenditure: "0", transferExpense: "0", redevApprovalLawBasis: "urban_renovation_art_74", residenceInputMode: "direct", residencePeriodMonthsAsset: "0",
};

describe("재개발 청산금 수령분 — 종전 주택의 일부 양도다", () => {
  const ONLY = {
    ...REDEV, acquisitionDate: "2009-07-01", redevActualAcquisitionPrice: "300000000", redevApprovalDate: "2022-05-01", redevSettlementSaleDate: "2027-04-10", redevReceiveOnlyMode: "yes", standardPriceAtTransfer: "100000000",
    redevPriorHouseResidenceMonths: "140", redevNewHouseResidenceMonths: "0", redevExemptionEligibleAtApproval: "yes",
  };
  const only = (amount: string, rights: string, o: object = {}) => form({ ...ONLY, redevSettlementAmount: amount, actualSalePrice: amount, redevRightsValue: rights, ...o }, { transferDate: "2027-04-10" });
  it("단독 신고 — 답과 무관하게 250만원 + 일부 양도 사유, 질문 없음", async () => {
    // 권리가격 22억: 357,231,405 − 2,500,000 = 354,731,405 × 40% − 25,940,000 / 36억: 556,111,111 − 2,500,000 = 553,611,111 × 42% − 35,940,000
    for (const [rights, tax] of [["2200000000", 115_952_562], ["3600000000", 196_576_666]] as const) {
      const f = only("1300000000", rights);
      for (const r of [await single(f), await direct(f)]) {
        expect(taxOf(r), rights).toEqual([G, tax]);
        expect(r.longResidenceDeduction).toEqual({ applied: false, reasons: ["settlement_part"] });
        expect(notice(r)).toContain("청산금");
        expect(notice(r)).toContain("§103④");
        expect(notice(r)).not.toContain("확인하지 못했습니다");
      }
      expect(asked(f)).toBe(false);
    }
  });

  /** 완공주택 + 청산금 10억(권리가격 22억) — 같은 해 */
  const BOTH = {
    ...REDEV, acquisitionDate: "2005-03-01", redevActualAcquisitionPrice: "400000000", redevApprovalDate: "2019-05-01", redevSettlementSaleDate: "2027-02-01", redevReceiveOnlyMode: "no", redevCompletionDate: "2026-12-01",
    standardPriceAtTransfer: "1000000000", redevPriorHouseResidenceMonths: "150", redevNewHouseResidenceMonths: "0", redevExemptionEligibleAtApproval: "yes", redevOneHouseAtSettlementSale: "yes",
    redevSettlementAmount: "1000000000", redevRightsValue: "2200000000",
  };
  const both = (price: string, o: object = {}) => form({ ...BOTH, actualSalePrice: price, ...o }, { transferDate: "2027-10-01" });
  it("완공주택과 함께 신고 — 초과분은 완공주택분 소득에서만 빠지고, 12억에서 세액이 끊기지 않는다", async () => {
    // 12.1억: 완공주택분 1,639,369 + 청산금분 260,330,579 = 261,969,948 − 2,500,000 − 1,639,369 = 257,830,579 × 38% − 19,940,000
    const r = await single(both("1210000000"));
    expect([r.longResidenceDeduction, ...taxOf(r)]).toEqual([{ applied: true, reasons: [], amount: 1_639_369 }, 4_139_369, 78_035_620]);
    // 12억: 완공주택은 비과세이고 청산금분만 과세 — 260,330,579 − 2,500,000
    const exempt = await single(both("1200000000"));
    expect([...taxOf(exempt), exempt.longResidenceDeduction.reasons]).toEqual([G, 78_035_620, ["house_exempt"]]);
    let prev = 0;
    for (const price of ["1200000000", "1200000001", "1210000000", "1250000000", "1300000000", "1500000000", "2000000000"]) {
      const { calculatedTax } = await single(both(price));
      expect(calculatedTax, price).toBeGreaterThanOrEqual(prev);
      prev = calculatedTax;
    }
  }, 60_000);
  it("청산금 5억 · 완공주택 12.1억 — 완공주택분 1,649,976만 더 빠진다", async () => {
    // 86,425,063 − 2,500,000 − 1,649,976 = 82,275,087 × 24% − 5,760,000
    const f = form(
      { ...BOTH, acquisitionDate: "2009-07-01", redevActualAcquisitionPrice: "300000000", redevApprovalDate: "2020-05-01", redevCompletionDate: "2026-12-10", redevSettlementSaleDate: "2027-02-10", standardPriceAtTransfer: "100000000",
        redevPriorHouseResidenceMonths: "125", redevNewHouseResidenceMonths: "5", redevSettlementAmount: "500000000", redevRightsValue: "1700000000", actualSalePrice: "1210000000" },
      { transferDate: "2027-06-15" },
    );
    const r = await single(f);
    expect([r.longResidenceDeduction.amount, r.calculatedTax]).toEqual([1_649_976, 13_986_020]);
  });
  it("토지와 함께 양도해도 완공주택분에서만 빠진다", async () => {
    const f = (price: string, land: object = {}) => {
      const base = both(price);
      return { ...base, contractTotalPrice: String(Number(price) + 150_000_000), assetSplitMode: "companion", assets: [...base.assets, { ...makeDefaultAsset(2), ...LAND, ...land }] } as unknown as TransferFormData;
    };
    const r = await single(f("1210000000"));
    expect(r.properties.map((p: J) => p.longResidenceBasicDeduction ?? 0)).toEqual([1_639_369, 0]);
    // 양도가액이 오르는데 세액이 줄지 않는다
    expect(r.calculatedTax).toBeGreaterThanOrEqual((await single(f("1200000000"))).calculatedTax);
    // 차익 없는 토지를 붙이면 재개발 주택만 신고한 것과 같다 — 일반분은 청산금분 소득에서 먼저 빠진다
    const flat = await single(f("1210000000", { fixedAcquisitionPrice: "150000000" }));
    expect([flat.longResidenceBasicDeduction, flat.calculatedTax]).toEqual([1_639_369, 78_035_620]);
  });
  it("차손 토지와 통산하면 완공주택분도 통산 뒤 비율만큼만 뺀다", async () => {
    // 완공주택 13억: (종전 9.6억 + 신축 1억) × 1/13 − 80% = 16,307,693 · 청산금 8억(권리가액 20억): 6.4억 × 8/20 − 표1 30% = 179,200,000
    // 토지 차손 8천만을 통산하면 115,507,693, 그중 완공주택분 16,307,693 × 115,507,693 / 195,507,693 = 9,634,731
    // 115,507,693 − 2,500,000 − 9,634,731 = 103,372,962 × 35% − 15,440,000
    const base = form(
      { ...BOTH, acquisitionDate: "2008-03-01", redevCompletionDate: "2025-12-01", redevPriorHouseResidenceMonths: "130", redevSettlementAmount: "800000000", redevRightsValue: "2000000000", actualSalePrice: "1300000000" },
      { contractTotalPrice: "1450000000", assetSplitMode: "companion" },
      [{ ...LAND, fixedAcquisitionPrice: "230000000" }],
    );
    const r = await single(base);
    expect([r.totalIncomeAfterOffset, r.longResidenceBasicDeduction, ...taxOf(r)]).toEqual([115_507_693, 9_634_731, G + 9_634_731, 20_740_536]);
  });
  it("지분으로 나눠 취득한 완공주택 — 한 지분의 청산금분 차손은 완공주택의 차손이 아니다", async () => {
    // 권리가액 22억 · 완공주택 16억 · 청산금 10억(지분마다 5억). 취득가액은 물건 전체 기준 4억 / 26억
    // 첫 지분 164,710,745 = 완공주택 34,545,455 + 청산금 130,165,290 · 둘째 지분 △18,595,041 = 완공주택 22,727,272 + 청산금 △41,322,313
    // 완공주택 소득 57,272,727 → 초과분 22,500,000. 146,115,704 − 25,000,000 = 121,115,704 × 35% − 15,440,000
    const shares = (price: string, rights: string) => {
      const share = (acq: string) => ({ ...HOUSE, ...BOTH, ownershipNumerator: "1", ownershipDenominator: "2", actualSalePrice: price, redevRightsValue: rights, redevSettlementAmount: "500000000", redevActualAcquisitionPrice: acq });
      return form(share("400000000"), { transferDate: "2027-10-01", assetSplitMode: "fractional", bundledSaleMode: "apportioned" }, [share("2600000000")]);
    };
    const r = await single(shares("1600000000", "2200000000"));
    expect(r.properties.map((p: J) => p.income)).toEqual([164_710_745, -18_595_041]);
    expect([r.longResidenceBasicDeduction, ...taxOf(r)]).toEqual([22_500_000, G + 22_500_000, 26_950_496]);
    // 반대로 완공주택분의 차손은 청산금분 이익에 가려도 완공주택의 차손이다 — 권리가액 30억 · 완공주택 14억
    // 첫 지분 198,190,476 = 16,190,476 + 182,000,000 · 둘째 지분 4,190,477 = △23,809,523 + 28,000,000 → 완공주택 소득이 남지 않는다. 202,380,953 − 2,500,000 = 199,880,953 × 38% − 19,940,000
    const loss = await single(shares("1400000000", "3000000000"));
    expect(loss.properties.map((p: J) => p.income)).toEqual([198_190_476, 4_190_477]);
    expect([loss.longResidenceBasicDeduction, ...taxOf(loss)]).toEqual([undefined, G, 56_014_762]);
  });
  it("대조 — 납부한 청산금은 신축주택의 취득대가다: 전부 완공주택분이다", async () => {
    // 완공주택 14억(취득 4억 · 권리가액 8억 · 납부 3억) — 과세분 2/14: 종전 57,142,857 + 신축 기존분 31,168,831은 80%, 납부분 11,688,312는 40%(보유 8년 32% + 거주 2년 8%)
    // 양도소득금액 24,675,327 − 2,500,000 = 22,175,327이 모두 초과분으로 빠진다
    const f = form({
      ...REDEV, redevSettlementDirection: "pay", redevSettlementAmount: "300000000", acquisitionDate: "2008-03-01", redevActualAcquisitionPrice: "400000000", redevRightsValue: "800000000", redevApprovalDate: "2019-05-01",
      redevCompletionDate: "2023-02-01", redevPriorHouseResidenceMonths: "100", redevNewHouseResidenceMonths: "30", redevExemptionEligibleAtApproval: "yes", actualSalePrice: "1400000000",
    });
    // 차익 없는 토지를 붙인 함께 양도도 같다
    const bundle = { ...f, contractTotalPrice: "1550000000", assetSplitMode: "companion", assets: [...f.assets, { ...makeDefaultAsset(2), ...LAND, fixedAcquisitionPrice: "150000000" }] } as unknown as TransferFormData;
    for (const r of [await single(f), await single(bundle)]) expect(taxOf(r)).toEqual([G + 22_175_327, 0]);
  });
  it("대조 — 다른 해에 신고할 청산금은 이 계산에 없다: 완공주택분에서 종전대로 뺀다", async () => {
    // 청산금분 양도일 2026-08-01. 완공주택분만 1,639,369 → 일반분 2,500,000 안이다. 20억이면 초과분 22,500,000이 다 빠진다.
    const small = await single(both("1210000000", { redevSettlementSaleDate: "2026-08-01" }));
    expect([small.basicDeduction, small.calculatedTax]).toEqual([1_639_369, 0]);
    expect((await single(both("2000000000", { redevSettlementSaleDate: "2026-08-01" }))).longResidenceDeduction.amount).toBe(22_500_000);
  });
});

describe("주택은 비과세이고 다른 부분만 과세 — 묻지 않은 요건을 «확인하지 못했다»고 적지 않는다", () => {
  const LATER = {
    acquisitionDate: "2010-03-02", landAcquisitionDate: "2026-03-10", hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "apportioned", landAcquisitionPrice: "350000000",
    buildingAcquisitionPrice: "150000000", fixedAcquisitionPrice: "500000000", landStandardPriceAtTransfer: "600000000", buildingStandardPriceAtTransfer: "300000000", residenceInputMode: "direct", residencePeriodMonthsAsset: "168",
    actualSalePrice: "1100000000",
  };
  const APT = {
    ...REDEV, acquisitionDate: "2008-04-01", redevActualAcquisitionPrice: "300000000", redevApprovalDate: "2022-06-01", redevRightsValue: "1500000000", redevSettlementAmount: "400000000", redevSettlementSaleDate: "2027-09-15",
    redevReceiveOnlyMode: "", standardPriceAtTransfer: "100000000", redevPriorHouseResidenceMonths: "150", redevNewHouseResidenceMonths: "0",
  };
  it("나중에 취득한 토지만 과세 — 사유 하나, 총세액 251,349,998 그대로(단건 · 다건)", async () => {
    const f = form(LATER);
    const [r, m] = [await single(f), await multi(f)];
    expect([r.totalTax, m.totalTax]).toEqual([251_349_998, 251_349_998]);
    expect(r.longResidenceDeduction).toEqual({ applied: false, reasons: ["house_exempt"] });
    for (const x of [r, m]) {
      expect(notice(x)).toContain("주택은 비과세이고");
      expect(notice(x)).not.toContain("확인하지 못했습니다");
    }
  });
  it("완공주택 12억 이하 + 청산금 — 답이 와도 70,653,000", async () => {
    // 224,000,000 − 2,500,000 = 221,500,000 × 38% − 19,940,000 = 64,230,000 + 지방 6,423,000
    const f = form({ ...APT, actualSalePrice: "1050000000" });
    for (const r of [await single(f), await direct(f)]) {
      expect([r.totalTax, r.longResidenceDeduction]).toEqual([70_653_000, { applied: false, reasons: ["house_exempt"] }]);
      expect(notice(r)).toContain("주택은 비과세이고");
    }
  });
  it("청산금 단독 신고는 일부 양도 사유가 먼저다", async () => {
    const f = form({ ...APT, redevReceiveOnlyMode: "yes", actualSalePrice: "400000000" });
    for (const r of [await single(f), await direct(f)]) expect([r.totalTax, r.longResidenceDeduction]).toEqual([70_653_000, { applied: false, reasons: ["settlement_part"] }]);
  });
});

describe("이월과세 주택 — 증여 전 같은 세대 거주를 더해야 10년이면 250만원 + 사유", () => {
  const gifted = (prior: string, facts: object | undefined) =>
    form({
      acquisitionCause: "carryover_gift", acquisitionDate: "", fixedAcquisitionPrice: "", residencePeriods: [{ moveInDate: "2024-03-02", moveOutDate: "2026-09-01" }], longResidenceFacts: facts,
      carryover: {
        ...(makeDefaultAsset(1) as J).carryover, giftRegistryDate: "2024-03-02", donorAcquisitionDate: "2011-05-01", donorAcquisitionPrice: "600000000", giftTaxAmount: "30000000", giftDateValuation: "1600000000",
        donorRelation: "spouse", donorSameHousehold: "yes", donorHouseholdHoldingStartDate: "2011-05-01", donorPriorHouseholdResidenceMonths: prior,
      },
    });
  it("증여 뒤 30개월 + 증여 전 150개월 — 표2 공제율(180개월 · 80%)에는 더하지만 이 공제의 10년에는 더하지 않고 사유를 싣는다(단건 · 다건)", async () => {
    const f = gifted("150", OK);
    const [r, m] = [await single(f), await multi(f)];
    // 배우자 증여 — 428,648,648 × 20% = 85,729,730 − 2,500,000 = 83,229,730 × 24% − 5,760,000
    expect([taxOf(r), r.basicDeduction]).toEqual([[G, 14_215_135], 2_500_000]);
    expect(r.longResidenceDeduction).toEqual({ applied: false, reasons: ["residence_period"] });
    for (const x of [r, m]) expect(notice(x)).toContain("같은 세대로 거주한 기간을 더하는지");
    expect(m.calculatedTax).toBe(14_215_135);
  });
  it("대조 — 더해도 10년이 안 되면 대상이 아니라 고지도 없다", async () => {
    const r = await single(gifted("60", OK));
    expect([r.longResidenceDeduction, notice(r)]).toEqual([undefined, undefined]);
  });
});
