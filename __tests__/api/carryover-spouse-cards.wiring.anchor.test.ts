/**
 * anchor(배선): 배우자에게 증여받아 이월과세(「소득세법」 §97의2①)가 적용되는 주택을 카드 여러 장(주택 + 부수토지 · 지분)으로 넣어도
 * 표2 거주기간 · 장기거주 기본공제 · 고지가 한 장으로 넣은 값, 카드 순서를 바꾼 값과 같다. 폼 → ⑧ → ④ → ⑫ → 엔진.
 *
 * 양도 18.5억 · 2027-09-15. 과세 양도차익은 양도차익 × 6.5/18.5다. 세액은 §55① 누진 손계산이다(각 줄 주석).
 */
import { describe, expect, it, vi } from "vitest";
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

import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { longResidenceScope } from "@/lib/calc/long-residence-scope";
import { makeDefaultAsset, makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { houseRow, redevAptForm } from "../calc/_helpers/redev-one-house-route";
import { cAsset, cForm } from "../calc/_helpers/split-carryover-c-form";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const DONOR = "2012-02-01";
const GIFT = "2024-03-02";
const SALE = "2027-09-15";
const RULING = "사전-2022-법규재산-0523";
const NO = { relatedBuyer: "no", nonResident: "no" };

const lived = (...p: [string, string][]) => ({ residenceInputMode: "interval", residencePeriods: p.map(([moveInDate, moveOutDate]) => ({ moveInDate, moveOutDate })) });
const SPOUSE = { donorRelation: "spouse", donorSameHousehold: "yes", donorHouseholdHoldingStartDate: DONOR };
const carried = (c: J, over: J = {}): J => ({
  acquisitionCause: "carryover_gift", acquisitionDate: "",
  carryover: { ...(makeDefaultAsset(1) as J).carryover, giftRegistryDate: GIFT, donorAcquisitionDate: DONOR, donorAcquisitionPrice: "650000000", giftTaxAmount: "0", giftDateValuation: "1600000000", ...c },
  ...over,
});
const HOUSE = { assetKind: "housing", actualSalePrice: "1850000000", addressJibun: "제주시 2-2", regionCode: "5011010100", longResidenceFacts: NO };
const form = (assets: J[], over: J = {}): TransferFormData =>
  ({
    ...createDefaultTransferFormData(), transferDate: SALE, contractTotalPrice: "1850000000", isOneHousehold: true, householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual", assetSplitMode: "companion", ...over,
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...HOUSE, ...a })),
  }) as unknown as TransferFormData;
const messages = (f: TransferFormData) => [0, 1, 2, 3, 4].flatMap((s) => collectStepIssues(s, f)).map((i) => i.message);
const run = async (f: TransferFormData): Promise<J> => {
  expect(messages(f)).toEqual([]);
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildTransferTaxRequestBody(f)) }));
  const json = (await res.json()) as J;
  expect(res.status).toBe(200);
  return json.data.aggregated ?? json.data.result;
};
const warned = (r: J, text: string): string[] => (r.warnings ?? []).filter((w: string) => w.includes(text));
const basicNotices = (r: J): J[] => (r.lawChangeNotices ?? []).filter((n: J) => n.id.startsWith("basic_deduction"));

describe("주택은 미적용(B) · 부수토지만 적용(A) — 주택과 토지를 카드 두 장으로 넣어도 한 장과 같다", () => {
  // 주택 12.5억(증여자 취득 11억) · 토지 6억(증여자 취득 2억). 평가액은 케이스마다 준다.
  type Case = { months: string; period: [string, string]; houseValue: string; landValue: string };
  const one = (c: Case, over: J = {}, formOver: J = {}) =>
    cForm({ householdHousingCount: "1", isOneHousehold: true, transferDate: SALE, filingDate: "2027-11-30", contractTotalPrice: "1850000000", ...formOver } as J, cAsset({
      actualSalePrice: "1,850,000,000", landTransferPrice: "600,000,000", buildingTransferPrice: "1,250,000,000", landStandardPriceAtTransfer: "600,000,000", buildingStandardPriceAtTransfer: "1,250,000,000",
      regionCode: "5011010100", addressJibun: "제주시 2-2", landAcquisitionPrice: c.landValue, buildingAcquisitionPrice: c.houseValue, ...lived(c.period), ...over,
      carryover: {
        ...(cAsset() as J).carryover, giftRegistryDate: GIFT, donorAcquisitionDate: DONOR, giftTaxCalculated: "0", ...SPOUSE, donorPriorHouseholdResidenceMonths: c.months,
        donorAcquisitionPrice: "1,100,000,000", giftTaxBase: String(Number(c.houseValue) + Number(c.landValue)),
      },
      landCarryover: { ...(cAsset() as J).landCarryover, donorAcquisitionDate: DONOR, donorAcquisitionPrice: "200,000,000" },
    }));
  const LAND = { assetKind: "land", actualSalePrice: "600000000", landNature: "appurtenant", acquisitionArea: "200", transferArea: "200" };
  const two = (c: Case, over: J = {}, formOver: J = {}, land: J = {}) =>
    form([
      carried({ ...SPOUSE, donorAcquisitionPrice: "1100000000", giftDateValuation: c.houseValue, donorPriorHouseholdResidenceMonths: c.months }, { actualSalePrice: "1250000000", buildingFootprintArea: "100", appurtenantLandZone: "non_urban", ...lived(c.period), ...over }),
      carried({ donorRelation: "spouse", donorAcquisitionPrice: "200000000", giftDateValuation: c.landValue }, { ...LAND, ...land }),
    ], formOver);
  const HIGH = { period: [GIFT, SALE] as [string, string], houseValue: "1100000000", landValue: "590000000" };
  const sides = (r: J) => r.properties.map((p: J) => p.carryoverTaxationDetail?.adoptedScenario);

  it.each([
    // 과세 양도차익 — 주택 1.5억 × 6.5/18.5 = 52,702,703(증여일부터 12% + 12% = 24% → 40,054,055) · 토지 4억 × 6.5/18.5 = 140,540,540
    // 144개월 — 토지 보유 12% + 거주 144 + 42 = 186개월 40% = 52% → 67,459,460. 107,513,515 − 2,500,000 = 105,013,515 × 35% − 15,440,000
    //   두 장이면 주택 52,702,702(카드마다 원 미만을 버린다) → 40,054,054. 105,013,514 × 35% = 36,754,729
    ["144", 21_314_730, 21_314_729, 0],
    // 비움 · 0 — 토지 표1 30% → 98,378,378. 138,432,433 − 2,500,000 = 135,932,433 × 35% − 15,440,000
    ["", 32_136_351, 32_136_351, 1],
    ["0", 32_136_351, 32_136_351, 0],
  ] as [string, number, number, number][])("증여 전 거주 「%s」개월", async (months, tax, twoCards, blank) => {
    const [a, b] = [await run(one({ months, ...HIGH })), await run(two({ months, ...HIGH }))];
    expect(sides(b)).toEqual(["B", "A"]);
    expect([a.calculatedTax, b.calculatedTax]).toEqual([tax, twoCards]);
    expect([warned(a, RULING).length, warned(b, RULING).length]).toEqual([blank, blank]);
    if (blank) expect(warned(b, RULING)[0]).toContain("이월과세가 적용된 토지는");
  });

  it("증여 뒤 거주 10개월 — 표2 대상 판정에도 같은 개월을 더한다", async () => {
    // 토지 12% + 거주 154개월(12년) 40% = 52% → 67,459,460 · 주택 표2 12% + 0% → 46,378,379. 113,837,839 − 2,500,000 = 111,337,839 × 35% − 15,440,000
    const c = { ...HIGH, months: "144", period: ["2026-11-10", SALE] as [string, string] };
    const [a, b] = [await run(one(c)), await run(two(c))];
    expect(sides(b)).toEqual(["B", "A"]);
    expect([a.calculatedTax, b.calculatedTax]).toEqual([23_528_243, 23_528_243]);
  });

  it("두 카드 모두 미적용 · 증여 뒤 거주 10개월 — 토지도 표2 대상이고 공제율에는 더하지 않는다", async () => {
    // 과세 양도차익 (18.5억 − 6억) × 6.5/18.5 = 439,189,189 × 88%(보유 3년 12% · 거주 0%) = 386,486,486 − 2,500,000 = 383,986,486 × 40% − 25,940,000
    const c = { months: "144", period: ["2026-11-10", SALE] as [string, string], houseValue: "500000000", landValue: "100000000" };
    const [a, b] = [await run(one(c)), await run(two(c))];
    expect(sides(b)).toEqual(["B", "B"]);
    expect([a.calculatedTax, b.calculatedTax]).toEqual([127_654_594, 127_654_594]);
    // 비우면 이월과세가 적용됐다는 고지는 없다
    expect(warned(await run(two({ ...c, months: "" })), RULING)).toEqual([]);
  });

  it("배우자가 토지를 나중에 취득했으면 그 토지 보유기간까지만 더한다", async () => {
    // 2020-01-01 취득 — 토지 거주 50 + 42 = 92개월(7년) 28% + 보유 12% = 40% → 84,324,324. 124,378,379 − 2,500,000 = 121,878,379 × 35% − 15,440,000
    const r = await run(two({ months: "144", ...HIGH }, {}, {}, carried({ donorRelation: "spouse", donorAcquisitionPrice: "200000000", giftDateValuation: "590000000", donorAcquisitionDate: "2020-01-01" }, LAND)));
    expect([sides(r), r.calculatedTax]).toEqual([["B", "A"], 27_217_432]);
  });

  it("장기임대주택 보유자의 거주주택(§155⑳)도 같다", async () => {
    const unit = {
      ...makeDefaultRentalUnit(), businessRegistrationDate: "2019-09-26", rentalRegistrationDate: "2019-09-26", rentalRegisteredDate: "2019-09-26",
      standardPriceAtRentalStart: "100,000,000", rentalInputMode: "direct" as const, rentalMonths: "96", requirementsConfirmed: true,
    };
    const rentalOf = (over: J = {}) => ({ rentalHousingException: { applyException: true, scenario: "A", rentalUnits: [unit], priorRentalExemptionHistory: "none", counterpartHouseResidedTwoYears: "", ...over } });
    const row = houseRow("r", "2018-09-27", { region: "non_capital", regionCode: "4682025021", officialPrice: "100000000", isApartment: false, acquisitionOrigin: "general", isLongTermRental: true, rentalType: "A", rentalStartOfficialPrice: "100000000" } as never);
    const twoHouses = { houses: [row], householdHousingCount: "2", householdNoOtherHousesConfirmed: false };
    const phrp = { scenario: "B", priorResidenceTransferDate: "2022-06-01", standardPriceAtAcquisitionForPhrp: "300000000", standardPriceAtPriorTransfer: "600000000", standardPriceAtTransferForPhrp: "900000000", postRegistrationResidenceMonths: "42", priorRentalExemptionHistory: "used", counterpartHouseResidedTwoYears: "yes" };
    for (const over of [{}, phrp])
      for (const [months, blank] of [["144", 0], ["", 1]] as const) {
        const c = { months, ...HIGH };
        const [a, b] = [await run(one(c, rentalOf(over), twoHouses)), await run(two(c, rentalOf(over), twoHouses))];
        expect(Math.abs(a.calculatedTax - b.calculatedTax), `${JSON.stringify(over).slice(0, 20)} ${months}`).toBeLessThanOrEqual(1); // 카드마다 원 미만을 버린다
        expect([warned(a, RULING).length, warned(b, RULING).length], `${JSON.stringify(over).slice(0, 20)} ${months}`).toEqual([blank, blank]);
      }
  });
});

const half = { ownershipNumerator: "1", ownershipDenominator: "2" };
const shares = (a: J, b: J) => form([a, b], { assetSplitMode: "fractional" });

describe("지분 카드 — 순서와 고지", () => {
  it("배우자에게 두 번 나눠 받은 지분 — 이 지분의 증여 전 거주까지 더한 공제율이 달라지면 확인 필요를 싣는다", async () => {
    // 2019-08-01부터 계속 거주. 1/2은 2024-12-01(증여 전 64개월) · 1/2은 2025-06-01(증여 전 70개월). 두 지분 모두 적용 — 과세 양도차익 6억 × 6.5/18.5 = 210,810,810씩
    const share = (gift: string, months: string, over: J = {}) => carried({ ...SPOUSE, giftRegistryDate: gift, donorPriorHouseholdResidenceMonths: months }, { ...half, ...over });
    // 먼저 받은 지분이 첫 카드 — 두 지분 모두 97개월(8년) 72% → 118,054,054 − 2,500,000 = 115,554,054 × 35% − 15,440,000
    const early = await run(shares(share("2024-12-01", "64", lived(["2024-12-01", SALE])), share("2025-06-01", "70", lived())));
    // 나중 지분이 첫 카드 — 먼저 받은 지분은 27 + 64 = 91개월(7년) 68% → 126,486,486 − 2,500,000 = 123,986,486 × 35% − 15,440,000
    const late = await run(shares(share("2025-06-01", "70", lived(["2025-06-01", SALE])), share("2024-12-01", "64", lived())));
    expect([early.calculatedTax, late.calculatedTax]).toEqual([25_003_918, 27_955_270]);
    const text = "먼저 취득한 지분을 첫 번째 카드로";
    expect([warned(early, text).length, warned(late, text).length]).toEqual([0, 1]);
  });

  describe("재개발 완공주택 지분 — 어느 지분이든 거주 10년이면 장기거주 기본공제 요건을 묻는다", () => {
    const f0 = redevAptForm({ kind: "redevelopment_apt", price: "2000000000", formOver: { transferDate: "2027-06-15", filingDate: "2027-08-31", residencePeriodMonths: "0" } as never });
    const base = {
      ...f0.assets[0], ...half, longResidenceFacts: NO, regionCode: "5011010100", addressJibun: "제주시 1-1", redevApprovalDate: "2024-06-01", redevCompletionDate: "2026-06-01", residencePeriods: [], residenceInputMode: "direct",
      residencePeriodMonthsAsset: "0", redevNewHouseResidenceMonths: "0", redevPriorResidenceStartDate: "2008-01-10", redevPriorResidenceEndDate: "2024-06-01", redevPriorHouseResidenceMonths: "196",
    };
    const bundle = (assets: J[]) => ({ ...f0, assetSplitMode: "fractional", assets: assets.map((a, i) => ({ ...a, assetId: `s${i}` })) }) as unknown as TransferFormData;

    it("본인 지분과 배우자 증여 지분", async () => {
      const gift = carried({ ...SPOUSE, giftRegistryDate: "2023-03-02", donorAcquisitionDate: "2016-01-01", donorHouseholdHoldingStartDate: "2016-01-01", donorAcquisitionPrice: "400000000", donorPriorHouseholdResidenceMonths: "86" });
      const spouse = { ...base, ...gift, redevActualAcquisitionPrice: "" };
      const spouseFirst = { ...spouse, redevPriorResidenceStartDate: "2023-03-02", redevPriorHouseResidenceMonths: "15" };
      const [a, b] = [await run(bundle([base, spouse])), await run(bundle([spouseFirst, base]))];
      expect([a.calculatedTax, a.basicDeduction, b.calculatedTax, b.basicDeduction]).toEqual([39_042_909, 25_000_000, 39_042_909, 25_000_000]);
      // 두 지분 모두 10년이 안 되면 묻지 않는다
      const short = { redevPriorResidenceStartDate: "2015-01-10", redevPriorHouseResidenceMonths: "112" };
      expect(longResidenceScope(bundle([spouseFirst, { ...base, ...short }]))).toBeUndefined();
    });

    it("본인이 나눠 산 지분 — 늦게 산 지분이 첫 카드여도 같다", async () => {
      const later = { ...base, acquisitionDate: "2016-01-01", redevPriorResidenceStartDate: "2016-01-01", redevPriorHouseResidenceMonths: "101" };
      const [a, b] = [await run(bundle([base, later])), await run(bundle([later, base]))];
      expect([a.basicDeduction, b.basicDeduction, b.calculatedTax - a.calculatedTax]).toEqual([25_000_000, 25_000_000, 0]);
    });
  });

  it("본인 지분에서 초과분을 뺐으면 배우자 증여 지분의 250만원 사유를 따로 싣지 않는다", async () => {
    const own = (over: J) => ({ ...half, acquisitionCause: "purchase", acquisitionDate: DONOR, fixedAcquisitionPrice: "650000000", ...over });
    const spouse = (c: J, over: J) => carried({ ...SPOUSE, ...c }, { ...half, ...over });
    const LEFT_OUT = "본인이 거주한 기간만으로는 10년이 되지 않아 그 양도소득금액에서는 빼지 않았습니다";
    // 두 지분 80% → 84,324,324 − 25,000,000 = 59,324,324 × 24% − 5,760,000
    for (const f of [
      shares(own(lived(["2012-02-10", SALE])), spouse({}, lived())),
      shares(spouse({ donorPriorHouseholdResidenceMonths: "144" }, lived([GIFT, SALE])), own({})),
    ]) {
      const r = await run(f);
      expect([r.calculatedTax, basicNotices(r).map((n) => n.id)]).toEqual([8_477_837, ["basic_deduction_applied"]]);
      expect(basicNotices(r)[0].text).toContain(LEFT_OUT);
    }
    // 대조 — 그런 지분이 없으면 문장도 없다
    const both = await run(shares(own(lived(["2012-02-10", SALE])), own({})));
    expect(basicNotices(both).map((n) => [n.id, n.text.includes(LEFT_OUT)])).toEqual([["basic_deduction_applied", false]]);
    // 대조 — 빼지 않은 신고에는 사유를 그대로 싣는다
    const none = await run(shares(spouse({ donorPriorHouseholdResidenceMonths: "144" }, lived([GIFT, SALE])), spouse({ donorPriorHouseholdResidenceMonths: "144" }, lived())));
    expect([none.basicDeduction, basicNotices(none).map((n) => n.id)]).toEqual([2_500_000, ["basic_deduction"]]);
  });
});
