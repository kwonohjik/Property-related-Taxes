// @vitest-environment jsdom
/**
 * anchor(배선): 장기거주 1세대1주택 기본공제 초과분(「소득세법」 §103① 단서)은 비과세 보유요건(영 §154①)을 채우지 못해 비과세에서 떼어 낸
 * 부수토지의 소득에서 빼지 않는다. 폼 → ④ → route → 엔진.
 *
 * 양도가액 12억원에서는 «주택은 비과세, 그 토지만 과세»라 250만원이다 — 1원 넘었다고 같은 토지에서 2,250만원을 더 빼면 세액이 끊긴다.
 * 소유 · 보유요건을 채운 부수토지는 종전대로 주택의 소득이다. 매수자 부담 양도소득세(양도가액 = 매매대금 + 부담세액)도 같은 구간을 지난다.
 *
 * 기대값은 법 산식의 손계산이다(각 줄 주석). 토지 1~2년 보유 60% · 건물 표2 80% · 세율 §55① 누진.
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
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { buyerPaidTaxPdfLines } from "@/lib/tax-engine/transfer-buyer-paid-tax-display";
import { withIdentityHousingBuildingStdOnForm } from "../tax-engine/_helpers/mixed-use-identity-std-form";

afterEach(cleanup);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const OK = { relatedBuyer: "no", nonResident: "no" };
const G = 2_500_000;
const X = 22_500_000;

async function send(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<{ status: number; json: J }> {
  const res = await handler(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() };
}
async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const { status, json } = await send(handler, body);
  expect(status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
const HOUSE = {
  assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2012-02-01", fixedAcquisitionPrice: "650000000", addressJibun: "제주시 2-2", regionCode: "5011010100",
  residenceInputMode: "direct", residencePeriodMonthsAsset: "160", longResidenceFacts: OK,
};
function form(asset: J, over: J = {}, more: J[] = []): TransferFormData {
  return {
    ...createDefaultTransferFormData(), transferDate: "2027-09-15", contractTotalPrice: asset.actualSalePrice, isOneHousehold: true, householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual", ...over,
    assets: [{ ...HOUSE, ...asset }, ...more].map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  } as unknown as TransferFormData;
}
/** ⑧을 통과한 폼만 보낸다 */
const body = (f: TransferFormData): J => {
  expect([0, 1, 2, 3, 4].flatMap((s) => collectStepIssues(s, f).map((i) => `${s}:${i.message}`))).toEqual([]);
  return buildTransferTaxRequestBody(f);
};
const single = async (f: TransferFormData) => {
  const d = await post(SINGLE, body(f));
  return d.result ?? d.aggregated;
};
const multi = async (f: TransferFormData, used = 0) =>
  post(MULTI, { taxYear: 2027, annualBasicDeductionUsed: used, properties: [{ ...buildPropertyPayload(f), propertyId: "p1", propertyLabel: "p1" }] });
/** 자산마다 폼 한 장인 다건 */
const several = async (forms: TransferFormData[], o: J = {}) =>
  post(MULTI, { taxYear: 2027, annualBasicDeductionUsed: 0, ...o, properties: forms.map((f, i) => ({ ...buildPropertyPayload(f), propertyId: `p${i}`, propertyLabel: `p${i}` })) });
/** 차익 없는 토지를 함께 양도 */
const bundled = (f: TransferFormData): TransferFormData => ({
  ...f, contractTotalPrice: String(Number(f.contractTotalPrice) + 50_000_000), assetSplitMode: "companion",
  assets: [...f.assets, {
    ...makeDefaultAsset(f.assets.length + 1), assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2020-01-01", fixedAcquisitionPrice: "50000000",
    actualSalePrice: "50000000", addressJibun: "제주시 9-9", regionCode: "5011010100",
  }],
}) as unknown as TransferFormData;
const asked = (f: TransferFormData): boolean => {
  const { container } = render(<Step4 form={f} onChange={() => {}} />);
  const seen = container.querySelector('[data-testid^="long-residence-"]') !== null;
  cleanup();
  return seen;
};
const notices = (r: J): { id: string; text: string }[] => (r.lawChangeNotices ?? []).filter((n: J) => n.id.startsWith("basic_deduction"));
const UNTOUCHED = "부수토지의 양도소득금액에서는 빼지 않았습니다";
const taxOf = (r: J) => [r.basicDeduction, r.calculatedTax];

/** 토지를 양도 1~2년 전에 따로 취득한 주택 — 토지 4.5억 · 건물 2억에 취득 */
const LATER = { hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual", landAcquisitionDate: "2026-06-01", landAcquisitionPrice: "450000000", buildingAcquisitionPrice: "200000000" };
const later = (land: number, building: number, o: J = {}) =>
  form({ ...LATER, landTransferPrice: String(land), buildingTransferPrice: String(building), landStandardPriceAtTransfer: String(land), buildingStandardPriceAtTransfer: String(building), actualSalePrice: String(land + building), ...o });

describe("나중에 취득해 보유요건을 채우지 못한 부수토지", () => {
  it("양도가액 12억과 12억 + 1원의 산출세액이 이어진다(단건 · 다건 · 함께 양도)", async () => {
    // 토지 2억 − 250만 = 197,500,000 × 60%. 1원 넘어도 건물 과세소득은 0원이라 더 뺄 주택 소득이 없다.
    for (const land of [650_000_000, 650_000_001]) {
      const f = later(land, 550_000_000);
      for (const r of [await single(f), await multi(f), await single(bundled(f))]) {
        expect(taxOf(r), String(land)).toEqual([G, 118_500_000]);
        expect(notices(r).map((n) => n.id)).toEqual(["basic_deduction"]);
        expect(notices(r)[0].text).toContain(land === 650_000_000 ? "주택은 비과세이고" : "보유요건(소득세법 시행령 §154①)을 채우지 못한 부수토지의 소득");
        expect(notices(r)[0].text).not.toContain("확인하지 못했습니다");
      }
    }
    expect((await single(later(650_000_000, 550_000_000))).longResidenceDeduction).toEqual({ applied: false, reasons: ["house_exempt"] });
    expect((await single(later(650_000_001, 550_000_000))).longResidenceDeduction).toEqual({ applied: false, reasons: ["later_land"] });
  });
  it.each([
    // 14억: 건물 4.5억 × 2/14 = 64,285,714 − 80% = 12,857,143까지만 더 뺀다. 토지 297,500,000 × 60%
    ["14억", 750_000_000, 650_000_000, 12_857_143, 178_500_000],
    // 18억: 건물 7억 × 6/18 − 80% = 46,666,667 − 22,500,000 = 24,166,667 × 15% − 1,260,000 = 2,365,000 + 토지 447,500,000 × 60%
    ["18억", 900_000_000, 900_000_000, X, 270_865_000],
  ] as const)("%s — 초과분은 건물 소득에서만 빠지고, 그 사실을 고지한다", async (_n, land, building, excess, tax) => {
    const f = later(land, building);
    const [r, m, b] = [await single(f), await multi(f), await single(bundled(f))];
    expect(r.longResidenceDeduction).toEqual({ applied: true, reasons: [], amount: excess, excludedLand: true });
    for (const x of [r, m, b]) {
      expect(taxOf(x)).toEqual([G + excess, tax]);
      expect(notices(x).map((n) => n.id)).toEqual(["basic_deduction_applied"]);
      expect(notices(x)[0].text).toContain(UNTOUCHED);
      expect(notices(x)[0].text).toContain("확인이 필요합니다");
    }
    expect([m.longResidenceBasicDeduction, b.longResidenceBasicDeduction]).toEqual([excess, excess]);
  });
  it("같은 해 공제 한도 2,500만원을 이미 다 썼으면 그 토지를 이유로 들지 않는다", async () => {
    const r = await multi(later(750_000_000, 650_000_000), 25_000_000);
    expect([r.basicDeduction, notices(r)]).toEqual([0, []]);
  });
  it("양도가액이 오를 때 세액이 줄지 않는다", async () => {
    let prev = 0;
    for (const [land, building] of [[650, 550], [650.000001, 550], [650.1, 550], [660, 560], [700, 600], [800, 700], [1000, 900]]) {
      const { calculatedTax } = await single(later(land * 1e6, building * 1e6));
      expect(calculatedTax, `${land}/${building}`).toBeGreaterThanOrEqual(prev);
      prev = calculatedTax;
    }
  }, 30_000);
  it("부수토지를 따로 입력한 카드 — 주택 카드에서만 빠지고 한 물건으로 입력한 값과 같다", async () => {
    const unit = (land: number, building: number, landDate: string) =>
      form(
        { actualSalePrice: String(building), fixedAcquisitionPrice: "200000000", buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true },
        { contractTotalPrice: String(land + building), assetSplitMode: "companion" },
        [{ assetKind: "land", landNature: "appurtenant", acquisitionCause: "purchase", acquisitionDate: landDate, fixedAcquisitionPrice: "450000000", actualSalePrice: String(land), addressJibun: "제주시 2-3", regionCode: "5011010100", acquisitionArea: "200", transferArea: "200", areaScenario: "same", landType: "building_site", isNonBusinessLand: false }],
      );
    const edge = await single(unit(650_000_001, 550_000_000, "2026-06-01"));
    expect([...taxOf(edge), notices(edge).map((n) => n.id)]).toEqual([G, 118_500_000, ["basic_deduction"]]);
    expect(taxOf(await single(unit(750_000_000, 650_000_000, "2026-06-01")))).toEqual([G + 12_857_143, 178_500_000]);
    expect(taxOf(await single(unit(900_000_000, 900_000_000, "2026-06-01")))).toEqual([G + X, 270_865_000]);
    // 대조 — 보유요건을 채운 토지 카드: 토지 4.5억 × 6/18 − 56% = 66,000,000 + 건물 46,666,667 − 25,000,000 = 87,666,667 × 24% − 5,760,000
    const held = await single(unit(900_000_000, 900_000_000, "2020-06-01"));
    expect([...taxOf(held), notices(held)[0].text.includes(UNTOUCHED)]).toEqual([G + X, 15_280_000, false]);
  });
  it("부수토지를 따로 입력한 카드 — 주택 카드의 차익이 없거나 차손이어도 한 장으로 입력한 것과 같은 사유를 싣는다", async () => {
    const LAND_PRICE = 800_000_000;
    const unit = (acq: number, facts: J = OK, o: J = {}) =>
      form(
        { actualSalePrice: "500000000", fixedAcquisitionPrice: String(acq), buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, longResidenceFacts: facts, ...o },
        { contractTotalPrice: String(LAND_PRICE + 500_000_000), assetSplitMode: "companion" },
        [{ assetKind: "land", landNature: "appurtenant", acquisitionCause: "purchase", acquisitionDate: "2026-06-01", fixedAcquisitionPrice: "450000000", actualSalePrice: String(LAND_PRICE), addressJibun: "제주시 2-3", regionCode: "5011010100", acquisitionArea: "200", transferArea: "200", areaScenario: "same", landType: "building_site", isNonBusinessLand: false }],
      );
    const one = (acq: number, facts: J = OK) => later(LAND_PRICE, 500_000_000, { buildingAcquisitionPrice: String(acq), fixedAcquisitionPrice: String(acq + 450_000_000), longResidenceFacts: facts });
    // 건물 5억 취득: 토지 3.5억 − 250만 = 347,500,000 × 60% / 5.5억 취득: 건물 차손 5천만 × 1/13 = 3,846,154를 통산해 343,653,846 × 60%
    for (const [acq, tax] of [[500_000_000, 208_500_000], [550_000_000, 206_192_307]] as const) {
      for (const facts of [OK, {}]) {
        const [u, o] = [await single(unit(acq, facts)), await single(one(acq, facts))];
        expect([taxOf(u), taxOf(o)], String(acq)).toEqual([[G, tax], [G, tax]]);
        expect(notices(u), String(acq)).toHaveLength(1);
        expect(notices(u)).toEqual(notices(o));
        expect(notices(u)[0].text).toContain(facts === OK ? "더 뺄 주택 소득이 없고" : "양수인이 특수관계인인지 확인하지 못했습니다");
      }
    }
    // 대조 — 거주 10년이 안 되면 대상이 아니라 사유도 없다
    expect(notices(await single(unit(550_000_000, OK, { residencePeriodMonthsAsset: "119" })))).toEqual([]);
    // 주택이 비과세면(전체 11억 — 질문이 뜨지 않는다) 묻지 않은 요건도, «더 뺄 주택 소득이 없다»도 적지 않는다
    const exempt = unit(550_000_000, OK, { actualSalePrice: "300000000" });
    const r = await single({ ...exempt, contractTotalPrice: "1100000000" });
    expect([...taxOf(r), notices(r).filter((n) => /더 뺄 주택 소득이 없고|확인하지 못했습니다/.test(n.text))]).toEqual([G, 208_500_000, []]);
  });
  it("부수토지를 따로 입력한 카드 — 전체가 30억원을 넘거나 통산 뒤 소득이 남지 않으면 한 장으로 입력한 것처럼 사유가 없다", async () => {
    const unit = (land: [number, number, string], house: [number, number], facts: J) =>
      form(
        { actualSalePrice: String(house[0]), fixedAcquisitionPrice: String(house[1]), buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, longResidenceFacts: facts },
        { contractTotalPrice: String(land[0] + house[0]), assetSplitMode: "companion" },
        [{ assetKind: "land", landNature: "appurtenant", acquisitionCause: "purchase", acquisitionDate: land[2], fixedAcquisitionPrice: String(land[1]), actualSalePrice: String(land[0]), addressJibun: "제주시 2-3", regionCode: "5011010100", acquisitionArea: "200", transferArea: "200", areaScenario: "same", landType: "building_site", isNonBusinessLand: false }],
      );
    // 32억: 토지 12억 − 주택 차손 1억 × 20/32 = 1,137,500,000 − 2,500,000 = 1,135,000,000 × 60%
    expect([...taxOf(await single(unit([2_200_000_000, 1_000_000_000, "2026-06-01"], [1_000_000_000, 1_100_000_000], OK))), notices(await single(unit([2_200_000_000, 1_000_000_000, "2026-06-01"], [1_000_000_000, 1_100_000_000], OK)))]).toEqual([G, 681_000_000, []]);
    // 13억: 주택 차손 4억이 토지 차익 3.5억보다 크다
    const loss = await single(unit([800_000_000, 450_000_000, "2020-06-01"], [500_000_000, 900_000_000], {}));
    expect([loss.calculatedTax, notices(loss)]).toEqual([0, []]);
  });
  it("보유요건을 채운 토지 카드는 주택 카드가 차손이어도 그 주택의 소득이다 — 통산한 소득까지 뺀다", async () => {
    // 전체 13억. 토지 8억 − 4.5억 = 3.5억 × 1/13 − 56% = 11,846,154, 주택 5.5억 취득(차손 5천만 × 1/13 = 3,846,154)을 통산하면 8,000,000 — 전부 공제된다
    const unit = (acq: string, facts: J = OK) =>
      form(
        { actualSalePrice: "500000000", fixedAcquisitionPrice: acq, buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, longResidenceFacts: facts },
        { contractTotalPrice: "1300000000", assetSplitMode: "companion" },
        [{ assetKind: "land", landNature: "appurtenant", acquisitionCause: "purchase", acquisitionDate: "2020-06-01", fixedAcquisitionPrice: "450000000", actualSalePrice: "800000000", addressJibun: "제주시 2-3", regionCode: "5011010100", acquisitionArea: "200", transferArea: "200", areaScenario: "same", landType: "building_site", isNonBusinessLand: false }],
      );
    for (const [acq, basic] of [["500000000", 11_846_154], ["550000000", 8_000_000]] as const) {
      const r = await single(unit(acq));
      expect([...taxOf(r), notices(r).map((n) => n.id)], acq).toEqual([basic, 0, ["basic_deduction_applied"]]);
      // 답하지 않으면 250만원 + 사유: (11,846,154 − 2,500,000) × 6% = 560,769 / (8,000,000 − 2,500,000) × 6% = 330,000
      const none = await single(unit(acq, {}));
      expect([...taxOf(none), notices(none).map((n) => n.id)], acq).toEqual([G, acq === "500000000" ? 560_769 : 330_000, ["basic_deduction"]]);
    }
  });
  /** 주택 카드(100㎡) + 딸린 토지 카드(200㎡) */
  const cards = (house: J, land: J, over: J, more: J[] = []) =>
    form(
      { buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, ...house },
      { assetSplitMode: "companion", ...over },
      [{ assetKind: "land", landNature: "appurtenant", acquisitionCause: "purchase", addressJibun: "제주시 2-3", regionCode: "5011010100", acquisitionArea: "200", transferArea: "200", areaScenario: "same", landType: "building_site", isNonBusinessLand: false, ...land }, ...more],
    );
  it("지분으로 가진 주택 + 부수토지 카드 — 한 물건으로 묶어 판정하지 않아도 나중에 취득한 토지에서는 빼지 않는다", async () => {
    // 배우자와 1/2씩. 주택 16억 · 부수토지 9억(4.5억 취득) — 금액은 물건 전체. 주택분은 (16 − 12) / 16 − 80%, 토지 카드는 2.25억 − 40%(현행 공제율) = 135,000,000
    const HALF = { ownershipNumerator: "1", ownershipDenominator: "2" };
    const unit = (acq: string, landDate: string, landShare: J = HALF) =>
      cards(
        { ...HALF, actualSalePrice: "1600000000", fixedAcquisitionPrice: acq, longResidenceFacts: { ...OK, coOwnerSpouse: "yes" } },
        { ...landShare, acquisitionDate: landDate, fixedAcquisitionPrice: "450000000", actualSalePrice: "900000000" },
        { contractTotalPrice: landShare === HALF ? "1250000000" : "1700000000" },
      );
    // 16.5억 취득: 135,000,000 − 주택 차손 6,250,000 − 2,500,000 = 126,250,000 × 35% − 15,440,000
    const loss = await single(unit("1650000000", "2026-06-01"));
    expect([...taxOf(loss), notices(loss).map((n) => n.id)]).toEqual([G, 28_747_500, ["basic_deduction"]]);
    expect(notices(loss)[0].text).toContain("더 뺄 주택 소득이 없고");
    // 토지를 혼자 소유: 270,000,000 − 6,250,000 − 2,500,000 = 261,250,000 × 38% − 19,940,000
    expect(taxOf(await single(unit("1650000000", "2026-06-01", {})))).toEqual([G, 79_335_000]);
    // 14억 취득: 주택 소득 5,000,000까지만 — 140,000,000 − 7,500,000 = 132,500,000 × 35% − 15,440,000
    const gain = await single(unit("1400000000", "2026-06-01"));
    expect([...taxOf(gain), notices(gain)[0].text.includes(UNTOUCHED)]).toEqual([G + 5_000_000, 30_935_000, true]);
    // 대조 — 보유요건을 채운 토지 카드는 종전대로: 72,000,000 − 6,250,000 − 25,000,000 = 40,750,000 × 15% − 1,260,000 / 주택 14억 취득 77,000,000 − 25,000,000 = 52,000,000 × 24% − 5,760,000
    expect(taxOf(await single(unit("1650000000", "2020-06-01")))).toEqual([G + X, 4_852_500]);
    expect(taxOf(await single(unit("1400000000", "2020-06-01")))).toEqual([G + X, 6_720_000]);
  });
  it.each([
    // 건물 과세소득 46,666,667이 같은 세율군(누진)의 차손을 먼저 받는다(영 §167의2①1호). 남은 차손은 토지로 간다
    // 3천만: 건물 16,666,667만 더 뺀다 → 토지 447,500,000 × 60%
    ["3천만", 30_000_000, 16_666_667, 268_500_000],
    // 1억: 건물이 다 지워진다 → 토지 450,000,000 − 53,333,333 − 2,500,000 = 394,166,667 × 60%
    ["1억", 100_000_000, 0, 236_500_000],
    // 2억: 토지 450,000,000 − 153,333,333 − 2,500,000 = 294,166,667 × 60%
    ["2억", 200_000_000, 0, 176_500_000],
  ] as const)("다른 자산의 차손 %s을 통산해도 남은 건물 소득까지만 뺀다 — 한 장 = 부수토지 카드 = 다건", async (_n, loss, excess, tax) => {
    const LOSS = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2020-01-01", fixedAcquisitionPrice: String(200_000_000 + loss), actualSalePrice: "200000000", addressJibun: "제주시 9-9", regionCode: "5011010100" };
    const house = later(900_000_000, 900_000_000);
    const one = { ...house, contractTotalPrice: "2000000000", assetSplitMode: "companion", assets: [...house.assets, { ...makeDefaultAsset(2), ...LOSS }] } as unknown as TransferFormData;
    const card = cards(
      { actualSalePrice: "900000000", fixedAcquisitionPrice: "200000000" }, { acquisitionDate: "2026-06-01", fixedAcquisitionPrice: "450000000", actualSalePrice: "900000000" }, { contractTotalPrice: "2000000000" }, [LOSS],
    );
    const land = form({ ...LOSS, longResidenceFacts: undefined });
    const FIRST = { basicDeductionAllocation: "FIRST" };
    for (const r of [await single(one), await single(card), await several([house, land]), await several([house, land], FIRST), await several([land, house], FIRST)]) {
      expect([...taxOf(r), r.longResidenceBasicDeduction ?? 0]).toEqual([G + excess, tax, excess]);
    }
  });
  it("소득금액 차감 감면(조특법 §99의3)이 있는 주택도 통산 뒤 건물 소득까지만 뺀다", async () => {
    // 감면소득 = 통산 뒤 소득 × (2.5억 − 2억) / (9억 − 2억) = 1/14. 다른 자산의 차손은 건물 46,666,667이 먼저 받는다
    const f = later(900_000_000, 900_000_000, {
      acquisitionDate: "2002-10-01", residencePeriodMonthsAsset: "280",
      reductions: [{
        type: "new_99_3", houseType993: "apartment", firstContract993: "yes", contractDate993: "2002-03-01", usageApprovalDate993: "", standardPriceAt5Years: "250000000", standardPriceAtAcquisition993: "200000000", standardPriceAtTransfer993: "900000000",
        isRecontractExcluded993: false, recontractUnavoidableCause993: false, isRedevelopedNewHouse993: false, previousHouseStdPrice993: "", exclusiveAreaSqm993: "84", region993: "outside_speculation", acquisitionType993: "from_builder",
        hasOccupancyAtContract: false, isResident993: true, isHousingConstructionBusiness993: false,
      }],
    });
    for (const [loss, excess, tax] of [
      // 466,666,667 × 13/14 = 433,333,334 중 건물 몫 15,476,191. 토지 417,857,143 − 2,500,000 = 415,357,143 × 60%
      [30_000_000, 15_476_191, 249_214_285],
      // 건물이 다 지워진다: 396,666,667 × 13/14 = 368,333,334 − 2,500,000 = 365,833,334 × 60%
      [100_000_000, 0, 219_500_000],
    ]) {
      const LOSS = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2020-01-01", fixedAcquisitionPrice: String(50_000_000 + loss), actualSalePrice: "50000000", addressJibun: "제주시 9-9", regionCode: "5011010100" };
      const one = { ...f, contractTotalPrice: "1850000000", assetSplitMode: "companion", assets: [...f.assets, { ...makeDefaultAsset(2), ...LOSS }] } as unknown as TransferFormData;
      for (const r of [await single(one), await several([f, form({ ...LOSS, longResidenceFacts: undefined })])]) expect(taxOf(r), String(loss)).toEqual([G + excess, tax]);
    }
  });
  describe("건물분만 수용 감면(조특법 §77) 대상일 때", () => {
    const paid = (land: number, landAcq: number, building: number, buildingAcq: number) =>
      later(land, building, {
        landAcquisitionPrice: String(landAcq), buildingAcquisitionPrice: String(buildingAcq), transferCause: "public_expropriation",
        reductions: [{ type: "public_expropriation", expropriationCash: String(land + building), expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "2026-08-01" }],
      });
    it("초과분이 건물 소득을 다 지우면 감면소득도 없다 — 토지 세액으로 감면하지 않는다(단건 · 다건 · 함께 양도)", async () => {
      // 건물 2.31억 × 6.05/18.05 − 80% = 15,485,319이 전부 공제된다 → 건물 호의 산출세액 0. 토지 314,000,000 − 2,500,000 = 311,500,000 × 60%
      const f = paid(1_042_000_000, 728_000_000, 763_000_000, 532_000_000);
      const [r, m, b] = [await single(f), await multi(f), await single(bundled(f))];
      for (const x of [r, m, b]) expect([...taxOf(x), x.reductionAmount, x.determinedTax]).toEqual([G + 15_485_319, 186_900_000, 0, 186_900_000]);
      // 감면 카드의 산식도 0원이다 — 일반분 250만원은 감면 제외 토지에서 먼저 빠졌다
      const d = r.publicExpropriationDetail;
      expect([d.partWise.eligibleIncome, d.partWise.basicDeductionOnExcluded, d.breakdown.basicDeductionOnCash, d.breakdown.reducibleIncome, d.rawReductionAmount]).toEqual([15_485_319, G, 15_485_319, 0, 0]);
    });
    it("건물 소득이 남으면 그 호의 세액에서 감면한다 — 다른 자산의 차손을 통산해도 단건 묶음과 다건이 같다", async () => {
      // 건물 46,666,667 − 22,500,000 = 24,166,667 × 15% − 1,260,000 = 2,365,000. 감면 2,365,000 × 3,625,000(24,166,667 × 15%) / 24,166,667. 토지 447,500,000 × 60%
      const f = paid(900_000_000, 450_000_000, 900_000_000, 200_000_000);
      for (const x of [await single(f), await multi(f), await single(bundled(f))]) expect([...taxOf(x), x.reductionAmount]).toEqual([G + X, 270_865_000, 354_749]);
      // 토지 차손 3천만: 건물 16,666,667이 전부 공제된다
      const LOSS = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2020-01-01", fixedAcquisitionPrice: "230000000", actualSalePrice: "200000000", addressJibun: "제주시 9-9", regionCode: "5011010100" };
      const one = { ...f, contractTotalPrice: "2000000000", assetSplitMode: "companion", assets: [...f.assets, { ...makeDefaultAsset(2), ...LOSS }] } as unknown as TransferFormData;
      for (const x of [await single(one), await several([f, form({ ...LOSS, longResidenceFacts: undefined })])]) expect([...taxOf(x), x.reductionAmount]).toEqual([G + 16_666_667, 268_500_000, 0]);
    });
  });
  describe("개발제한구역 감면(조특법 §77의3)이 토지 · 건물마다 갈릴 때 — 단건 · 다건 · 함께 양도가 같다", () => {
    const gb = (land: number, landAcq: number, building: number, buildingAcq: number, designated: string, o: J = {}) =>
      later(land, building, {
        landAcquisitionPrice: String(landAcq), buildingAcquisitionPrice: String(buildingAcq), ...o,
        reductions: [{ type: "gb_designated_land", gbBranch: "in_zone", gbPurchaseRoute: "negotiated", gbDesignationDate: designated, gbTriggerDate: "2027-08-15", gbResided: true, gbFreeEconZone: false }],
      });
    const all = async (f: TransferFormData) => (await Promise.all([single(f), multi(f), single(bundled(f))])).map((x) => [...taxOf(x), x.reductionAmount]);
    it("건물분만 40%다 — 초과분이 건물 소득을 다 지우면 감면세액은 0이고, 남으면 그 호의 산출세액 × 40%다", async () => {
      // 건물 15,485,319이 전부 공제된다 → 건물 호의 산출세액 0. 토지 311,500,000 × 60%
      expect(await all(gb(1_042_000_000, 728_000_000, 763_000_000, 532_000_000, "2015-01-01"))).toEqual(Array(3).fill([G + 15_485_319, 186_900_000, 0]));
      // 건물 46,666,667 − 22,500,000 = 24,166,667 × 15% − 1,260,000 = 2,365,000. 감면 2,365,000 × 9,666,666 ÷ 24,166,667
      expect(await all(gb(900_000_000, 450_000_000, 900_000_000, 200_000_000, "2015-01-01"))).toEqual(Array(3).fill([G + X, 270_865_000, 945_999]));
    });
    it("토지분만 40%이고 배율 초과 토지까지 두 호에 걸친다 — 호마다 과세표준에 남은 만큼 감면한다", async () => {
      // 토지(2005년 취득 · 450㎡ 중 150㎡ 초과): 주택 부수토지 16,969,697 + 초과분 163,333,334 · 건물 9,090,909. 초과분 22,500,000은 부수토지 15,909,091 + 건물 6,590,909, 일반분은 건물에서 빠진다
      // 누진 호 1,060,606 × 6% = 63,636 × 40% = 25,454 · 비사업용 호 163,333,334 × 38% − 19,940,000 + 10%p = 58,459,999 × 40% = 23,383,999
      const f = gb(1_400_000_000, 700_000_000, 800_000_000, 700_000_000, "2007-01-01", { landAcquisitionDate: "2005-06-01", buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, areaScenario: "same", acquisitionArea: "450", transferArea: "450" });
      expect(await all(f)).toEqual(Array(3).fill([G + X, 58_523_635, 23_409_453]));
    });
  });
  it("대조 — 취득일만 다르고 둘 다 2년 이상이면 토지도 주택의 소득이다", async () => {
    // 토지 4.5억 × 6/18 − 56% = 66,000,000 + 건물 7억 × 6/18 − 80% = 46,666,667 − 25,000,000 = 87,666,667 × 24% − 5,760,000
    const f = later(900_000_000, 900_000_000, { landAcquisitionDate: "2020-06-01" });
    for (const r of [await single(f), await multi(f)]) {
      expect(taxOf(r)).toEqual([G + X, 15_280_000]);
      expect(notices(r)[0].text).not.toContain(UNTOUCHED);
    }
    // 13억(토지 7억 · 건물 6억): 토지 2.5억 × 1/13 − 56% = 8,461,539 + 건물 4억 × 1/13 − 80% = 6,153,847 → 14,615,386이 전부 공제된다
    const small = await single(later(700_000_000, 600_000_000, { landAcquisitionDate: "2020-06-01" }));
    expect([small.basicDeduction, small.taxBase]).toEqual([14_615_386, 0]);
  });
  it("토지만 본인 소유(건물은 배우자)인 나중 취득 토지 — 더 뺄 주택 소득이 없다", async () => {
    // 토지 4.5억 − 250만 = 447,500,000 × 60%
    const f = later(900_000_000, 900_000_000, { selfOwns: "land_only", buildingOwnerSameHousehold: true, landOnlyBuildingSoldTogether: true, buildingOwnerHouseholdMerged: false, longResidenceFacts: { ...OK, coOwnerSpouse: "yes" } });
    for (const r of [await single(f), await multi(f)]) expect([...taxOf(r), notices(r).map((n) => n.id)]).toEqual([G, 268_500_000, ["basic_deduction"]]);
  });
});

describe("증축으로 늘어난 부수토지", () => {
  /** 토지 300㎡ 중 120㎡가 2026-06-01 증축으로 한도에 들어왔다 — 토지분 양도차익의 40%가 비과세에서 빠진다 */
  const ext = (price: string, extendedOn = "2026-06-01") =>
    form({
      acquisitionDate: "2012-01-02", fixedAcquisitionPrice: "500000000", buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, areaScenario: "same", acquisitionArea: "300", transferArea: "300",
      standardPriceAtAcq: "300000000", standardPricePerSqmAtAcq: "400000", buildingStandardPriceAtAcq: "150000000", standardPricePerSqmAtTransfer: "800000", buildingStandardPriceAtTransfer: "400000000",
      hasFootprintExtension: true, preExtensionFootprintArea: "60", footprintExtensionDate: extendedOn, actualSalePrice: price,
    });
  it("12억과 12억 + 1원이 이어지고, 넘으면 나머지 주택분에서만 빠진다", async () => {
    // 토지 양도차익 227,777,779 × 40% = 91,111,111 − 80% = 18,222,223 − 2,500,000 = 15,722,223 × 15% − 1,260,000
    for (const price of ["1200000000", "1200000001"]) {
      const f = ext(price);
      for (const r of [await single(f), await multi(f), await single(bundled(f))]) expect(taxOf(r), price).toEqual([G, 1_098_333]);
    }
    // 13억: 늘어난 몫 106,111,111 − 80% = 21,222,223 · 나머지 (159,166,667 + 534,722,222) × 1/13 − 80% = 10,675,213만 더 뺀다 → 18,722,223 × 15% − 1,260,000
    const f = ext("1300000000");
    for (const r of [await single(f), await multi(f), await single(bundled(f))]) {
      expect(taxOf(r)).toEqual([G + 10_675_213, 1_548_333]);
      expect(notices(r)[0].text).toContain(UNTOUCHED);
    }
  });
  it("대조 — 증축 뒤 2년을 채웠으면 종전대로 뺀다", async () => {
    // 13억 × 1/13 구간: 양도차익 8억 × 1/13 − 80% = 12,307,693이 전부 공제된다
    const r = await single(ext("1300000000", "2024-06-01"));
    expect([r.basicDeduction, r.taxBase]).toEqual([12_307_693, 0]);
  });
});

describe("겸용주택 — 주택 부수토지를 나중에 취득했거나 증축으로 늘었다", () => {
  const MIXED = {
    isMixedUseHouse: true, residentialFloorArea: "70", nonResidentialFloorArea: "30", buildingFootprintArea: "50", mixedUseTotalLandArea: "100", mixedZoneType: "general_residential", mixedIsMetropolitanArea: true,
    mixedTransferHousingPrice: "400000000", mixedTransferCommercialBuildingPrice: "80000000", mixedTransferLandPricePerSqm: "2000000", mixedAcqHousingPrice: "200000000", mixedAcqCommercialBuildingPrice: "40000000",
    mixedAcqLandPricePerSqm: "1000000",
  };
  const LAND_LATER = { hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2026-06-01", mixedAcqLandPricePerSqmAtBuildingAcq: "900000", landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000", fixedAcquisitionPrice: "500000000" };
  const mixed = (price: string, o: J) => withIdentityHousingBuildingStdOnForm(form({ ...MIXED, actualSalePrice: price, ...o }));
  const housingBuildingIncome = (r: J) => r.housingPart.partLthd.building.taxableGain - r.housingPart.partLthd.building.longTermDeduction;
  it("나중에 취득한 토지 — 초과분은 주택 건물 소득까지만, 함께 양도와 같다", async () => {
    // 주택분 양도가액이 12억을 막 넘으면 건물 과세소득이 작다
    const f = mixed("1800000000", LAND_LATER);
    const [one, two, off] = [await single(f), await single(bundled(f)), await single(mixed("1800000000", { ...LAND_LATER, longResidenceFacts: undefined }))];
    expect(one.housingPart.laterLandExemptExcluded).toBe(true);
    expect(housingBuildingIncome(one)).toBeLessThan(X);
    expect(housingBuildingIncome(one)).toBeGreaterThan(0);
    expect(one.longResidenceDeduction).toEqual({ applied: true, reasons: [], amount: housingBuildingIncome(one), excludedLand: true });
    expect(off.total.taxBase - one.total.taxBase).toBe(housingBuildingIncome(one));
    expect([two.longResidenceBasicDeduction, two.taxBase, two.calculatedTax]).toEqual([one.longResidenceDeduction.amount, one.total.taxBase, one.total.transferTax]);
    for (const r of [one, two]) expect(notices(r).map((n) => [n.id, n.text.includes(UNTOUCHED)])).toEqual([["basic_deduction_applied", true]]);
  });
  it("상가 건물 차손이 주택 건물 소득을 모두 없애면 더 뺄 주택 소득이 없다", async () => {
    // SR1225-23 — 주택 토지(보유 2년 미만 60%)와 건물(누진)은 세율이 다르다. 상가 건물 △133,333,324는 같은 누진인 주택 건물 17,333,333부터 없애고(영 §167의2①1호)
    // 나머지 △115,999,991을 주택 토지 116,666,666 · 상가 토지 50,000,000에 안분한다 → 35,466,672 · 15,200,003.
    // (35,466,672 − 2,500,000) × 60% + 15,200,003 × 40% = 25,860,004. 남은 주택 소득은 비과세 보유요건을 채우지 못한 토지뿐이다
    const f = mixed("1800000000", { ...LAND_LATER, fixedAcquisitionPrice: "900000000", landAcquisitionPrice: "500000000", buildingAcquisitionPrice: "400000000" });
    const [one, two] = [await single(f), await single(bundled(f))];
    expect([one.longResidenceDeduction, one.total.taxBase, one.total.transferTax]).toEqual([{ applied: false, reasons: ["later_land"] }, 48_166_675, 25_860_004]);
    expect([two.longResidenceBasicDeduction, two.taxBase, two.calculatedTax]).toEqual([undefined, 48_166_675, 25_860_004]);
    expect(notices(two)).toEqual(notices(one));
  });
  it.each([
    ["33억 — 전체 가액 30억 초과", "3300000000", "1500000000", "1500000000", "1000000", OK, "물건 전체 양도가액이 30억원을 넘습니다"],
    ["24억 — 답하지 않음", "2400000000", "700000000", "900000000", "1000000", undefined, "양수인이 특수관계인인지 확인하지 못했습니다"],
    ["17억 — 요건을 모두 갖춤", "1700000000", "600000000", "900000000", "10000000", OK, "더 뺄 주택 소득이 없고"],
  ] as const)("주택 건물이 차손이거나 과세소득이 0이어도 함께 양도에 단건과 같은 사유를 싣는다 — %s", async (_n, price, land, building, used, facts, reason) => {
    const f = { ...mixed(price, { ...LAND_LATER, mixedUseTotalLandArea: "400", landAcquisitionPrice: land, buildingAcquisitionPrice: building, fixedAcquisitionPrice: String(Number(land) + Number(building)), longResidenceFacts: facts }), annualBasicDeductionUsed: used };
    const [one, two] = [await single(f), await single(bundled(f))];
    expect(housingBuildingIncome(one)).toBeLessThanOrEqual(0);
    expect(notices(one)).toHaveLength(1);
    expect(notices(one)[0].text).toContain(reason);
    expect(notices(two)).toEqual(notices(one));
    expect([two.basicDeduction, two.calculatedTax]).toEqual([one.total.basicDeduction, one.total.transferTax]);
  });
  it("주택분만으로 30억원을 넘으면 대상이 아니다 — 주택 건물이 차손이어도 단건 · 함께 양도 모두 사유가 없다", async () => {
    const f = mixed("6000000000", { ...LAND_LATER, mixedUseTotalLandArea: "400", landAcquisitionPrice: "2700000000", buildingAcquisitionPrice: "2700000000", fixedAcquisitionPrice: "5400000000" });
    const [one, two] = [await single(f), await single(bundled(f))];
    expect(one.apportionment.housingTransferPrice).toBeGreaterThan(3_000_000_000);
    expect([housingBuildingIncome(one) < 0, one.housingPart.incomeAmount > 0]).toEqual([true, true]);
    expect([notices(one), notices(two)]).toEqual([[], []]);
    expect(two.calculatedTax).toBe(one.total.transferTax);
  });
  it("특례로 1주택으로 보는 세대도 건물 과세소득이 0이면 함께 양도에 단건과 같은 사유를 싣는다", async () => {
    // 2025-10-01 취득 분양권 보유 — 취득 3년 안에 종전주택을 양도해 1주택으로 본다(영 §156의3②)
    const f = {
      ...mixed("1700000000", { ...LAND_LATER, mixedUseTotalLandArea: "400", landAcquisitionPrice: "600000000", buildingAcquisitionPrice: "300000000", fixedAcquisitionPrice: "900000000" }), householdNoPresaleRightsConfirmed: false,
      presaleRights: [{ id: "r1", type: "presale_right", region: "capital", regionCode: "1135010500", acquisitionDate: "2025-10-01" }],
    } as unknown as TransferFormData;
    const [one, two] = [await single(f), await single(bundled(f))];
    expect(one.longResidenceDeduction).toEqual({ applied: false, reasons: ["deemed_one_house"] });
    expect(notices(two)).toEqual(notices(one));
  });
  /** 2020-12-01에 1억으로 취득한 분양권을 3억에 함께 양도 — 2021.1.1. 전 취득이라 1주택이고, 세율은 60%다 */
  const withRight = (f: TransferFormData): TransferFormData => ({
    ...f, contractTotalPrice: String(Number(f.contractTotalPrice) + 300_000_000), assetSplitMode: "companion",
    assets: [...f.assets, { ...makeDefaultAsset(2), assetKind: "presale_right", acquisitionCause: "purchase", acquisitionDate: "2020-12-01", fixedAcquisitionPrice: "100000000", actualSalePrice: "300000000", addressJibun: "제주시 9-9", regionCode: "5011010100" }],
  }) as unknown as TransferFormData;
  it("나중에 취득한 토지의 차손이 주택 건물 소득보다 크면 주택분 소득이 없다 — 초과분도 없다(다른 자산의 이익을 함께 양도)", async () => {
    // 주택 건물 19,348,837
    // 토지 7.0억 취득: 주택 토지 △17,906,977 → 주택분 1,441,860까지만 / 7.1억: △24,906,977 → 주택분 △5,558,140이라 없다
    // SR1225-23 — 건물은 누진이라 토지 차손(60%)은 분양권 200,000,000(60%)에서 먼저 빠지고, 상가 토지 차손(40%)은 남은 이익에 안분된다.
    //   7.0억: (180,336,601 − 2,500,000) × 60% + (19,162,203 + 588,454,693 − 1,441,860) × 42% − 35,940,000
    //   7.1억: (172,723,063 − 2,500,000) × 60% + (19,086,942 + 586,143,492) × 42% − 35,940,000
    for (const [land, excess, tax] of [["700000000", 1_441_860, 325_355_475], ["710000000", 0, 320_390_619]] as const) {
      const f = mixed("2900000000", { ...LAND_LATER, mixedTransferCommercialBuildingPrice: "400000000", landAcquisitionPrice: land, buildingAcquisitionPrice: "500000000", fixedAcquisitionPrice: String(Number(land) + 500_000_000) });
      const one = await single(f);
      expect([housingBuildingIncome(one), one.housingPart.incomeAmount], land).toEqual([19_348_837, land === "700000000" ? 1_441_860 : -5_558_140]);
      expect(one.total.longResidenceBasicDeduction ?? 0, land).toBe(excess); // 단건도 토지 차손을 합친 주택분 소득까지만
      const two = await single(withRight(f));
      expect([two.longResidenceBasicDeduction ?? 0, ...taxOf(two)], land).toEqual([excess, G + excess, tax]);
      if (excess === 0) expect([notices(one), notices(two)]).toEqual([[], []]);
    }
  });
  it("주택 건물 차손이 나중에 취득한 토지의 이익보다 커서 단건이 판정하지 않는 물건은 함께 양도에도 사유를 싣지 않는다", async () => {
    // 주택 토지 62,222,221 − 주택 건물 차손 77,569,444 < 0. 주택 건물(누진)의 차손은 같은 누진인 상가 건물에서 모두 빠져 토지 소득이 그대로 남는다(SR1225-23)
    const f = mixed("2400000000", { ...LAND_LATER, mixedAcqHousingBuildingStdPrice: "1000000000", landAcquisitionPrice: "800000000", buildingAcquisitionPrice: "1450000000", fixedAcquisitionPrice: "2250000000" });
    const [one, two] = [await single(f), await single(withRight(f))];
    expect([one.housingPart.incomeAmount, two.properties.find((p: J) => p.propertyLabel.includes("주택 부수토지")).incomeAfterOffset]).toEqual([-15_347_223, 62_222_221]);
    expect([notices(one), notices(two), two.basicDeduction]).toEqual([[], [], G]);
  });
  it("전체 12억 이하 — 함께 양도해도 과세되는 토지에서 빼지 않고, 묻지 않은 요건을 적지 않는다", async () => {
    const f = mixed("1150000000", LAND_LATER);
    expect(asked(f)).toBe(false);
    // 질문이 뜨지 않아 답이 전송되지 않는다 — 직접 보낸 답에도 같다
    for (const facts of [undefined, OK]) {
      const send1 = async (x: TransferFormData) => { const d = await post(SINGLE, { ...body(x), longResidenceFacts: facts }); return d.result ?? d.aggregated; };
      const [one, two] = [await send1(f), await send1(bundled(f))];
      expect([one.housingPart.isExempt, one.total.basicDeduction, one.total.transferTax > 0]).toEqual([true, G, true]);
      expect([two.basicDeduction, two.taxBase, two.calculatedTax]).toEqual([G, one.total.taxBase, one.total.transferTax]);
      expect([...notices(one), ...notices(two)].filter((n) => n.text.includes("확인하지 못했습니다"))).toEqual([]);
    }
  });
  it("증축으로 늘어난 토지 — 그 몫을 뺀 주택분에서만 빠지고 함께 양도와 같다", async () => {
    const EXT = { fixedAcquisitionPrice: "900000000", hasFootprintExtension: true, preExtensionResidentialFloorArea: "20", preExtensionFootprintArea: "20", footprintExtensionDate: "2026-06-01", mixedCommercialBaseArea: "99999" };
    // 13억: 주택분은 12억을 넘지 않아 과세소득이 늘어난 토지 14,814,815뿐이다 → 더 빼지 않는다. 상가 72,592,593 + 14,814,815 − 2,500,000
    const edge = mixed("1300000000", EXT);
    const [one, two] = [await single(edge), await single(bundled(edge))];
    expect([one.total.basicDeduction, one.total.taxBase, one.longResidenceDeduction.reasons]).toEqual([G, 84_907_408, ["later_land"]]);
    expect([two.basicDeduction, two.taxBase]).toEqual([G, 84_907_408]);
    // 18억: 늘어난 토지 밖의 주택분 소득이 2,250만원에 못 미친다 — 그 소득까지만 빼고, 함께 양도의 토지 카드도 같다
    const mid = mixed("1800000000", EXT);
    const [c, d, off] = [await single(mid), await single(bundled(mid)), await single(mixed("1800000000", { ...EXT, longResidenceFacts: undefined }))];
    const { land } = c.housingPart.partLthd;
    const grown = c.housingPart.extensionLandPart.gain;
    // 늘어난 토지 소득 = 양도차익 − 80%(토지분 공제율), 원 미만 올림(공제액 절사)
    const rest = c.housingPart.incomeAmount - (grown - Math.floor((land.longTermDeduction * grown) / land.taxableGain));
    expect(rest).toBeGreaterThan(0);
    expect(rest).toBeLessThan(X);
    expect([c.longResidenceDeduction.amount, off.total.taxBase - c.total.taxBase]).toEqual([rest, rest]);
    expect([d.longResidenceBasicDeduction, d.taxBase]).toEqual([rest, c.total.taxBase]);
    const over = mixed("2600000000", EXT);
    const [a, b] = [await single(over), await single(bundled(over))];
    expect([a.total.basicDeduction, b.basicDeduction, a.total.transferTax]).toEqual([G + X, G + X, b.calculatedTax]);
  });
  it("증축으로 늘어난 토지의 소득을 빼면 주택분 소득이 없는 물건 — 함께 양도도 단건처럼 더 빼지 않는다", async () => {
    // 주택 토지 과세차익 429,402,844 − 늘어난 몫 388,440,073 = 40,962,771 × 20% = 8,192,555, 건물 차손 △13,768,808 → 남는 주택 소득이 없다. 425,499,051 × 40% − 25,940,000
    const f = mixed("2200000000", {
      fixedAcquisitionPrice: "1200000000", mixedAcqHousingPrice: "900000000", mixedAcqLandPricePerSqm: "300000", hasFootprintExtension: true, preExtensionResidentialFloorArea: "20", preExtensionFootprintArea: "20",
      footprintExtensionDate: "2026-06-01", mixedCommercialBaseArea: "99999",
    });
    const [one, two] = [await single(f), await single(bundled(f))];
    expect([one.housingPart.extensionLandPart.gain, one.housingPart.incomeAmount > 0, housingBuildingIncome(one)]).toEqual([388_440_073, true, -13_768_808]);
    expect([one.total.basicDeduction, one.total.taxBase, one.total.transferTax]).toEqual([G, 425_499_051, 144_259_620]);
    expect([two.basicDeduction, two.longResidenceBasicDeduction, two.taxBase, two.calculatedTax]).toEqual([G, undefined, 425_499_051, 144_259_620]);
    expect(notices(two)).toEqual(notices(one));
  });
  it("지분으로 나눠 취득한 겸용주택 — 한 지분의 주택분에 소득이 없으면 그 차손을 다른 지분의 주택 소득과 합쳐 본다", async () => {
    const shares = (price: string, first: J, second: J) => {
      const half = (o: J) => mixed(price, { ...o, ownershipNumerator: "1", ownershipDenominator: "2", longResidenceFacts: { ...OK, coOwnerSpouse: "yes" } });
      const f = half(first);
      return { ...f, assetSplitMode: "fractional", bundledSaleMode: "apportioned", assets: [f.assets[0], { ...half(second).assets[0], assetId: "asset-2" }] } as unknown as TransferFormData;
    };
    const housingOf = (r: J) => r.properties.filter((p: J) => p.propertyLabel.includes("주택")).map((p: J) => p.income);
    // 28억, 취득가액은 물건 전체 기준 34억 / 8억 — 주택분 합계 △31,216,929. 이익 243,915,345 − 차손 171,428,570 − 2,500,000 = 69,986,775 × 24% − 5,760,000
    const r = await single(shares("2800000000", { fixedAcquisitionPrice: "3400000000" }, { fixedAcquisitionPrice: "800000000" }));
    expect(housingOf(r)).toEqual([-32_777_777, -60_873_015, 21_851_852, 40_582_011]);
    expect([r.longResidenceBasicDeduction, r.taxBase, ...taxOf(r)]).toEqual([undefined, 69_986_775, G, 11_036_826]);
    const landLater = (std: string, land: number, building: number) => ({
      ...LAND_LATER, mixedAcqHousingBuildingStdPrice: std, landAcquisitionPrice: String(land), buildingAcquisitionPrice: String(building), fixedAcquisitionPrice: String(land + building),
    });
    // 24억, 토지만 나중에 취득 — 첫 지분의 주택분 소득이 1원에서 0원이 되어도 그 건물 차손 △114,007,936은 남는다(둘째 지분 건물 16,662,699)
    // SR1225-23 — 건물 차손 △114,007,936 · △193,650,793(누진)은 누진 이익 16,662,699 · 34,444,445를 없애고 나머지 △256,551,585를 60% · 40% 자산에 안분한다
    // 통산 뒤 60% 자산 140,532,937 − 2,500,000 = 138,032,937 × 60% + 40% 자산 60,228,402 × 40%
    for (const [land, tax] of [[563_151_925, 106_911_122], [563_151_926, 106_911_121]]) {
      const x = await single(shares("2400000000", landLater("100000000", land, 2_600_000_000), landLater("100000000", 300_000_000, 900_000_000)));
      expect(housingOf(x), String(land)).toEqual([677_159_862 - land, -114_007_936, 206_111_110, 16_662_699]);
      expect([x.longResidenceBasicDeduction, ...taxOf(x)], String(land)).toEqual([undefined, G, tax]);
    }
    // 20.4억, 둘째 지분은 토지 차손이 건물 소득과 맞먹는다 — 1원에서 0원이 되어도 두 지분의 건물에서 합친 소득(12,673,203 + 12,901,961 − 토지 차손)까지 뺀다
    // SR1225-23 — 건물은 모두 누진이다. 통산 뒤 누진 자산 29,254,904 − 2,500,000 − 12,673,204 = 14,081,700 × 15% − 1,260,000
    for (const [land, loss] of [[792_418_299, 12_901_960], [792_418_300, 12_901_961]]) {
      const x = await single(shares("2040000000", landLater("50000000", 730_000_000, 660_000_000), landLater("50000000", land, 640_000_000)));
      expect(housingOf(x), String(land)).toEqual([8_944_444, 12_673_203, -loss, 12_901_961]);
      expect([x.longResidenceBasicDeduction, ...taxOf(x)], String(land)).toEqual([25_575_164 - loss, G + 25_575_164 - loss, 852_255]);
    }
  });
  it("대조 — 같은 날 취득한 겸용은 종전대로 뺀다", async () => {
    // 주택분 소득 94,928,775 − 22,500,000 · 상가분 308,518,520 − 2,500,000 = 378,447,295 × 40% − 25,940,000 = 125,438,918
    const r = await single(mixed("2600000000", { fixedAcquisitionPrice: "900000000" }));
    expect([r.total.basicDeduction, r.total.transferTax, r.longResidenceDeduction]).toEqual([G + X, 125_438_918, { applied: true, reasons: [], amount: X }]);
  });
});

describe("매수자 부담 양도소득세 — 매매대금이 12억원 이하여도 양도가액은 넘을 수 있다", () => {
  /** 건물 2010년 · 토지 2026년 취득(3.5억 · 1.5억), 기준시가 2 : 1로 안분 */
  const BUYER = {
    acquisitionDate: "2010-03-02", hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "apportioned", landAcquisitionDate: "2026-03-10", landAcquisitionPrice: "350000000",
    buildingAcquisitionPrice: "150000000", fixedAcquisitionPrice: "500000000", landStandardPriceAtTransfer: "600000000", buildingStandardPriceAtTransfer: "300000000", residencePeriodMonthsAsset: "168",
  };
  const ON = { buyerPaysTransferTax: true, buyerPaidTaxScope: "with_surtaxes" };
  const buyer = (price: number, o: J = {}) => form({ ...BUYER, ...ON, actualSalePrice: String(price), ...o });
  const paid = async (price: number, o: J = {}) => single(buyer(price, o));
  it("12억에서도 질문이 뜨고 답이 전송된다 — 부담세액 527,826,023, 매매대금 1원 차이에 끊기지 않는다", async () => {
    // P = 12억 + X, X = 1.1 × {(P × 2/3 − 352,500,000) × 60% + ((P/3 − 1.5억) × (P − 12억)/P × 20% − 22,500,000) × 6%} → X = 527,826,023.1
    for (const price of [1_200_000_000, 1_200_000_001]) {
      const f = buyer(price);
      expect(asked(f), String(price)).toBe(true);
      const r = await single(f);
      expect(r.longResidenceDeduction).toEqual({ applied: true, reasons: [], amount: X, excludedLand: true });
      expect(Math.abs(r.buyerPaidTaxAddition.buyerPaidTax - 527_826_023), String(price)).toBeLessThanOrEqual(5);
      expect(Math.abs(r.totalTax - r.buyerPaidTaxAddition.buyerPaidTax)).toBeLessThanOrEqual(20);
    }
    // 미응답이면 250만원: 532,681,622
    expect((await paid(1_200_000_000, { longResidenceFacts: undefined })).buyerPaidTaxAddition.buyerPaidTax).toBe(532_681_622);
  });
  it("토글이 꺼진 폼은 종전대로 12억원 이하에서 묻지 않는다", () => {
    expect([asked(buyer(1_200_000_000, { buyerPaysTransferTax: false })), asked(buyer(1_200_000_001, { buyerPaysTransferTax: false }))]).toEqual([false, true]);
  });
  it("매매대금 8.8억~12.2억 어디서나 풀리고, 부담세액이 매매대금을 따라 오른다", async () => {
    let prev = 0;
    for (let price = 880_000_000; price <= 1_220_000_000; price += 4_000_000) {
      const { status, json } = await send(SINGLE, buildTransferTaxRequestBody(buyer(price)));
      expect(status, `${price} ${JSON.stringify(json.error)}`).toBe(200);
      const { buyerPaidTax } = json.data.result.buyerPaidTaxAddition;
      expect(buyerPaidTax, String(price)).toBeGreaterThanOrEqual(prev);
      prev = buyerPaidTax;
    }
  }, 60_000);
  it("합산액만 30억원을 넘어 공제하지 않았으면 그 이유를 싣는다", async () => {
    // 오래 보유한 주택: 매매대금 29.4억은 30억 이하지만 부담세액을 더하면 넘는다
    const plain = { acquisitionDate: "2012-02-01", fixedAcquisitionPrice: "1000000000", ...ON };
    const over = await single(form({ ...plain, actualSalePrice: "2940000000" }));
    expect(over.buyerPaidTaxAddition.adjustedTransferPrice).toBeGreaterThan(3_000_000_000);
    expect([over.basicDeduction, over.longResidenceDeduction]).toEqual([G, undefined]);
    expect(over.warnings.filter((w: string) => w.includes("매수자 부담세액을 더한 양도가액이 30억원을 넘어"))).toHaveLength(1);
    // PDF는 `warnings`를 싣지 않아 합산 주석 줄이 같은 문장을 싣는다
    expect(buyerPaidTaxPdfLines(over.buyerPaidTaxAddition, []).filter((l) => l.includes("더한 양도가액이 30억원을 넘어"))).toHaveLength(1);
    // 대조 — 합산액도 30억 이하 / 매매대금부터 30억 초과 / 실제 1주택이 아닌 세대
    const none = async (f: TransferFormData) => (await single(f)).warnings?.some((w: string) => w.includes("더한 양도가액이 30억원을 넘어")) ?? false;
    expect(await none(form({ ...plain, actualSalePrice: "2500000000" }))).toBe(false);
    expect(await none(form({ ...plain, actualSalePrice: "3000000001" }))).toBe(false);
    expect(await none(form({ ...plain, actualSalePrice: "2940000000", residencePeriodMonthsAsset: "100" }))).toBe(false);
  });
});
