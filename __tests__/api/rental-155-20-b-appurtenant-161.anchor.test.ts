/**
 * ⑳(영 §155⑳) 시나리오 B(직전거주주택보유주택) × 함께 양도 배율 이내 부수토지 카드 — 카드도 짝 주택과 같은 §161 안분(사용자 결정 2026-12-23 A).
 *
 * 단일 입력(주택 한 자산 · 토지·건물 분리)은 토지분까지 주택 양도차익 전체에 §161①·②(④ 장특표)를 적용한다. 카드로 나눠 받으면 B는 짝 주택 판정에
 * `isExempt`·`isPartialExempt`가 없어 카드가 전액 과세됐고, 카드 장특표는 원시 주택 수로 갈렸다(1 → 표2 · 2 → 표1).
 * 기준은 같은 사실의 단일 입력(⑳ B 선언)이다 — 아래 시료는 모두 1원 차이 없이 같다(카드별 floor가 갈릴 수 있는 입력이 아니다).
 *
 * 공통 사실: 양도 2026-02-16 · 주택 2014-01-01 취득 · 거주 60개월 · 임대 1호(2018 등록) · 직전거주주택 양도 2020-06-01 ·
 * §161 기준시가 3억 / 4.5억 / 6억(비율 0.5) · 부수토지 카드 200㎡(배율 이내).
 *
 * | 시료 | 수정 전 묶음 | 수정 후 묶음 = 단일 입력 |
 * |---|---|---|
 * | B1 6억 + 4억 · 주택 수 1 / 2 | 58,113,000 / 88,209,000 | 56,441,000 |
 * | B2 10억 + 6억 · 주택 수 1 / 2 | 117,766,000 / 165,286,000 | 121,726,000 |
 * | B1 토지 2010 취득(통칙 95-0…1) | 58,113,000 | 53,933,000 |
 * | B2 토지 2016 취득(주택보다 나중 · 보유 2년 이상) | 117,766,000 | 124,366,000 |
 * | B1 / B2 주택 2019 · 토지 2010 | 74,415,000 / 147,906,000 | 60,203,000 / 134,046,000 |
 * | B1 / B2 거주 120개월 · 토지 2020 | 68,145,000 / 128,106,000 | 61,457,000 / 126,126,000 |
 * | B2 §161 비율 0(직전 양도 당시 = 취득 당시) | 48,081,000 | 14,124,000 |
 * | §154⑩ 경로 B1 / B2(⑳ 호별 불충족 + 일시적 2주택) | 88,209,000 / 165,286,000 | 56,441,000 / 121,726,000 |
 *
 * 수정 전에도 같았던 짝(B1 토지 2016 · B2 토지 2010 58,113,000 · 117,766,000)은 우연 일치라 이 표에서 뺐다(아래 it.each에는 든다).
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

/** 주택 카드 — 정착면적 100㎡ · 수도권 주거지역(배율 3배 → 한도 300㎡) · 1세대 · 거주 5년 · 2014 취득. */
const primary = (house: number, land: number, over: object = {}) => ({
  propertyType: "housing", transferPrice: house, transferDate: TD, acquisitionPrice: house / 2, acquisitionDate: "2014-01-01", acquisitionCause: "purchase",
  expenses: 0, useEstimatedAcquisition: false, householdHousingCount: 1, residencePeriodMonths: 60, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
  isUnregistered: false, isNonBusinessLand: false, isOneHousehold: true, reductions: [], annualBasicDeductionUsed: 0, buildingFootprintArea: 100, isUrbanArea: true,
  appurtenantLandZone: "metropolitan_residential", totalSalePrice: house + land, standardPriceAtTransferForApportion: house / 1000, ...over,
});
const landCard = (price: number, over: object = {}) => ({
  assetId: "c1", assetLabel: "부수토지", assetKind: "land", landNature: "appurtenant_to_housing", acquisitionCause: "purchase", acquisitionDate: "2014-01-01",
  fixedAcquisitionPrice: price / 2, standardPriceAtTransfer: price / 1000, directExpenses: 0, isOneHousehold: true, areaM2: 200, reductions: [], ...over,
});

type Prop = { propertyId: string; income: number; longTermHoldingDeduction: number; isExempt?: boolean };
type Agg = { totalTax: number; warnings?: string[]; properties: Prop[] };
async function post(body: object): Promise<Agg> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  const json = (await res.json()) as { data?: { aggregated: Agg }; error?: unknown };
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return json.data!.aggregated;
}
const card = (a: Agg) => a.properties.find((p) => p.propertyId === "c1")!;

/** 임대주택 1호 — 비수도권 · 8년 임대. 임대개시일 기준시가 2.5억(호별 요건 충족) / 9억(불충족). route 입력은 ISO 문자열, 엔진 직접 입력은 Date. */
const rentalUnit = (iso: boolean, price = 250_000_000) => ({
  businessRegistrationDate: iso ? "2018-06-01T00:00:00.000Z" : D("2018-06-01"), rentalRegistrationDate: iso ? "2018-06-01T00:00:00.000Z" : D("2018-06-01"),
  rentalCategory: "long_general", rentalAcquisitionType: "purchase", isApartment: false, region: "non-metro",
  isExcluded918Rule: false, hasContractDepositProof: false, isExcludedShortToLongChange: false,
  standardPriceAtRentalStart: price, acquisitionOfficialPrice: price, isNationalSizeHousing: true,
  hasMinimum2Units: false, hasMinimum5UnitsInCity: false, rentalMonths: 96, rentalAutoTermination: false, requirementsConfirmed: true,
});
/** ⑳ B 선언 — §161 기준시가 취득 3억 · 직전 양도 당시 `prior` · 양도 6억. */
const rheB = (iso: boolean, prior = 450_000_000, unitPrice = 250_000_000) => ({
  applyException: true, scenario: "B", rentalUnits: [rentalUnit(iso, unitPrice)], priorRentalExemptionHistory: "none", postRegistrationResidenceMonths: 60,
  standardPriceAtPriorTransfer: prior,
  ...(iso
    ? { priorResidenceTransferDate: "2020-06-01T00:00:00.000Z", standardPriceAtAcquisitionForPhrp: 300_000_000, standardPriceAtTransferForPhrp: 600_000_000 }
    : { priorResidenceTransferDate: D("2020-06-01"), standardPriceAtAcquisition: 300_000_000, standardPriceAtTransfer: 600_000_000 }),
});

/** 같은 사실의 단일 입력 — 주택 1건 · 토지·건물 분리 실가(토지 200㎡) · ⑳ B 선언. */
const single = (house: number, landP: number, over: object = {}) =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "housing", transferPrice: house + landP, acquisitionPrice: (house + landP) / 2, transferDate: D(TD), acquisitionDate: D("2014-01-01"),
      landAcquisitionDate: D("2014-01-01"), isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", landTransferPrice: landP,
      buildingTransferPrice: house, landAcquisitionPrice: landP / 2, buildingAcquisitionPrice: house / 2, landStandardPriceAtTransfer: landP,
      buildingStandardPriceAtTransfer: house, buildingFootprintArea: 100, acquisitionArea: 200, appurtenantLandZone: "metropolitan_residential",
      residencePeriodMonths: 60, isOneHousehold: true, householdHousingCount: 1, annualBasicDeductionUsed: 0, expenses: 0,
      rentalHousingException: rheB(false),
      ...over,
    } as never),
    rates,
  );

const NOTICE = "함께 양도한 주택부수토지 카드 — 짝 주택이 직전거주주택보유주택";
const notices = (a: Agg) => (a.warnings ?? []).filter((w) => w.includes(NOTICE));

describe("⑳ B × 함께 양도 부수토지 카드 — 카드도 짝 주택과 같은 §161 안분(묶음 = 단일 입력)", () => {
  it.each([
    // 이름, 주택, 토지, 세액, 카드 과세대상 양도소득금액, 시나리오
    ["B1 6억 + 4억 (수정 전 주택 수 1 58,113,000 · 2 88,209,000)", 600_000_000, 400_000_000, 56_441_000, 76_000_000, "RH-B1"],
    ["B2 10억 + 6억 — 12억 판정은 합계 16억 (수정 전 117,766,000 · 165,286,000)", 1_000_000_000, 600_000_000, 121_726_000, 129_000_000, "RH-B2"],
  ] as const)("%s — 주택 수 1·2 같은 값", async (_n, h, l, tax, cardIncome, sid) => {
    const s = single(h, l);
    expect(s.rentalHousingExceptionDetail?.scenarioId).toBe(sid);
    expect(s.totalTax).toBe(tax);
    for (const count of [1, 2]) {
      const b = await post({ ...primary(h, l, { householdHousingCount: count, rentalHousingException: rheB(true) }), companionAssets: [landCard(l)] });
      expect(b.totalTax, `count ${count}`).toBe(tax);
      expect(card(b).income, `count ${count}`).toBe(cardIncome);
    }
  }, 60_000);

  it.each([
    // 토지 취득일 — 카드 장특은 카드 일반 경로와 같은 기산(표1 = 카드 보유 · 표2 = 부수토지로서 보유 · 토지가 오래되면 기본통칙 95-0…1)
    ["B1 토지 2010 취득(주택보다 먼저 — 통칙 95-0…1)", 600_000_000, 400_000_000, "2010-01-01", 53_933_000],
    ["B1 토지 2016 취득(주택보다 나중 · 보유 2년 이상)", 600_000_000, 400_000_000, "2016-01-01", 58_113_000],
    ["B2 토지 2010 취득", 1_000_000_000, 600_000_000, "2010-01-01", 117_766_000],
    ["B2 토지 2016 취득", 1_000_000_000, 600_000_000, "2016-01-01", 124_366_000],
    // 2호(표2)에서만 갈리는 짝 — 주택 2019 취득(7년)·토지 2010(16년): 표2는 「부수토지로서」 7년 vs 토지 자기 16년(통칙 max) · 거주 120개월·토지 2020 취득: 표2 거주는 토지 보유기간 중
    ["B1 주택 2019 · 토지 2010", 600_000_000, 400_000_000, "2010-01-01", 60_203_000, { acquisitionDate: "2019-01-01" }],
    ["B2 주택 2019 · 토지 2010 — 표2 보유는 부수토지로서 7년", 1_000_000_000, 600_000_000, "2010-01-01", 134_046_000, { acquisitionDate: "2019-01-01" }],
    ["B1 거주 120개월 · 토지 2020", 600_000_000, 400_000_000, "2020-01-01", 61_457_000, { residencePeriodMonths: 120 }],
    ["B2 거주 120개월 · 토지 2020 — 표2 거주는 토지 보유기간 중(6년)", 1_000_000_000, 600_000_000, "2020-01-01", 126_126_000, { residencePeriodMonths: 120 }],
  ] as const)("%s → 단일 입력과 같다", async (_n, h, l, d, tax, house: { acquisitionDate?: string; residencePeriodMonths?: number } = {}) => {
    const s = single(h, l, {
      landAcquisitionDate: D(d),
      ...(house.acquisitionDate ? { acquisitionDate: D(house.acquisitionDate) } : {}),
      ...(house.residencePeriodMonths ? { residencePeriodMonths: house.residencePeriodMonths } : {}),
    });
    expect(s.totalTax).toBe(tax);
    const b = await post({ ...primary(h, l, { ...house, rentalHousingException: rheB(true) }), companionAssets: [landCard(l, { acquisitionDate: d })] });
    expect(b.totalTax).toBe(tax);
  }, 60_000);

  it("보유요건 미달 나중 취득 카드(2025-06-01)는 종전대로 전액 과세(별건 ⑦) · 고지 없음 — 단일 입력도 토지분 전액 과세", async () => {
    for (const [h, l, tax] of [[600_000_000, 400_000_000, 178_981_000], [1_000_000_000, 600_000_000, 297_011_000]] as const) {
      const b = await post({ ...primary(h, l, { rentalHousingException: rheB(true) }), companionAssets: [landCard(l, { acquisitionDate: "2025-06-01" })] });
      expect(card(b).income).toBe(l / 2);
      expect(card(b).longTermHoldingDeduction).toBe(0);
      expect(notices(b)).toHaveLength(0);
      expect(b.totalTax).toBe(tax);
      expect(single(h, l, { landAcquisitionDate: D("2025-06-01") }).totalTax).toBe(tax);
    }
  }, 60_000);

  it("§161 비율 0(직전 양도 당시 = 취득 당시 3억) — B1은 주택·카드 모두 0(비과세) · B2는 2호분만(수정 전 48,081,000)", async () => {
    const b1 = await post({ ...primary(600_000_000, 400_000_000, { rentalHousingException: rheB(true, 300_000_000) }), companionAssets: [landCard(400_000_000)] });
    expect(b1.totalTax).toBe(0);
    expect(card(b1).isExempt).toBe(true);
    expect(single(600_000_000, 400_000_000, { rentalHousingException: rheB(false, 300_000_000) }).totalTax).toBe(0);
    const b2 = await post({ ...primary(1_000_000_000, 600_000_000, { rentalHousingException: rheB(true, 300_000_000) }), companionAssets: [landCard(600_000_000)] });
    expect(b2.totalTax).toBe(14_124_000);
    expect(card(b2).income).toBe(30_000_000);
    expect(single(1_000_000_000, 600_000_000, { rentalHousingException: rheB(false, 300_000_000) }).totalTax).toBe(14_124_000);
  }, 60_000);

  it("§154⑩ 경로(⑳ 호별 불충족 + 일시적 2주택) — 카드도 같은 안분 · 고지 근거 §154⑩", async () => {
    const tmpRoute = { householdHousingCount: 2, temporaryTwoHouse: { previousAcquisitionDate: "2014-01-01", newAcquisitionDate: "2025-06-01" } };
    const tmpEngine = { householdHousingCount: 2, temporaryTwoHouse: { previousAcquisitionDate: D("2014-01-01"), newAcquisitionDate: D("2025-06-01") } };
    for (const [h, l, tax] of [[600_000_000, 400_000_000, 56_441_000], [1_000_000_000, 600_000_000, 121_726_000]] as const) {
      const s = single(h, l, { ...tmpEngine, rentalHousingException: rheB(false, 450_000_000, 900_000_000) });
      expect(s.rentalHousingExceptionDetail?.eligibility.laws).toEqual(["소득세법 시행령 §154⑩"]);
      expect(s.totalTax).toBe(tax);
      const b = await post({ ...primary(h, l, { ...tmpRoute, rentalHousingException: rheB(true, 450_000_000, 900_000_000) }), companionAssets: [landCard(l)] });
      expect(b.totalTax).toBe(tax);
      expect(notices(b)).toHaveLength(1);
      expect(notices(b)[0]).toContain("직전거주주택보유주택(§154⑩)");
    }
  }, 60_000);

  it("카드 확인 필요 고지 — 1줄 · 3시점 기준시가·합계액 · 「확인 필요」", async () => {
    const b = await post({ ...primary(600_000_000, 400_000_000, { rentalHousingException: rheB(true) }), companionAssets: [landCard(400_000_000)] });
    const n = notices(b);
    expect(n).toHaveLength(1);
    expect(n[0]).toContain("직전거주주택보유주택(§155⑳)");
    expect(n[0]).toContain("취득 당시 300,000,000원 · 직전거주주택 양도 당시 450,000,000원 · 양도 당시 600,000,000원");
    expect(n[0]).toContain("양도가액 합계 1,000,000,000원이 고가주택 기준금액을 넘으면 같은 조 ②");
    expect(n[0]).toContain("확인 필요");
    // 결과 카드 표시 echo — 카드만 「짝 주택 판정을 따름」(주택 문구 대신 토지 문구)
    type WithRhe = Prop & { rentalHousingExceptionDetail?: { followsHouseVerdict?: true } };
    expect((card(b) as WithRhe).rentalHousingExceptionDetail?.followsHouseVerdict).toBe(true);
    expect((b.properties.find((p) => p.propertyId === "primary") as WithRhe).rentalHousingExceptionDetail?.followsHouseVerdict).toBeUndefined();
  }, 60_000);

  /**
   * 카드가 ⑳ step에서 조기반환해도 카드 일반 경로의 카드 고지는 그대로 낸다(나중 취득 토지 보유 기산 · 짝 주택 중과) — 주택 문구(「…주택이라 장특을
   * 적용하지 않았습니다」 · B 중과 문장)는 카드 이름으로 다시 싣지 않는다(Fable 검증 회귀 — 사라졌다 · 중복됐다).
   */
  it("카드 고지 — 나중 취득(2016) 카드 보유 기산 고지 유지", async () => {
    const b = await post({ ...primary(1_000_000_000, 600_000_000, { rentalHousingException: rheB(true) }), companionAssets: [landCard(600_000_000, { acquisitionDate: "2016-01-01" })] });
    expect((b.warnings ?? []).some((w) => w.includes("[부수토지]") && w.includes("늦게 취득"))).toBe(true);
  }, 60_000);

  it("카드 고지 — 짝 주택 다주택 중과(조정지역 · 주택 수 2 · 2026-06-15)면 카드 중과 고지 · 주택용 문장은 카드에 없다", async () => {
    vi.mocked(preloadTaxRates).mockResolvedValue(loadFallbackTransferRates(new Date("2026-06-15")) as never);
    const b = await post({
      ...primary(1_000_000_000, 600_000_000, { transferDate: "2026-06-15", isRegulatedArea: true, householdHousingCount: 2, rentalHousingException: rheB(true) }),
      companionAssets: [landCard(600_000_000)],
    });
    const cardWarnings = (b.warnings ?? []).filter((w) => w.startsWith("[부수토지]"));
    expect(cardWarnings.some((w) => w.includes("「주택(이에 딸린 토지를 포함한다)」"))).toBe(true);
    expect(cardWarnings.some((w) => w.includes("다주택 중과세율을 적용하는 주택이라"))).toBe(false);
    expect(cardWarnings.some((w) => w.includes("직전거주주택보유주택 특례") && w.includes("성립했지만"))).toBe(false);
  }, 60_000);

  it("회귀 짝 — ⑳ A 묶음(10억 + 4억 · 4,801,500)·⑳ 없는 묶음은 그대로 · 고지 없음", async () => {
    const rheA = { applyException: true, scenario: "A", rentalUnits: [rentalUnit(true)], priorRentalExemptionHistory: "none" };
    const a = await post({ ...primary(1_000_000_000, 400_000_000, { rentalHousingException: rheA }), companionAssets: [landCard(400_000_000)] });
    const none = await post({ ...primary(1_000_000_000, 400_000_000), companionAssets: [landCard(400_000_000)] });
    expect(a.totalTax).toBe(4_801_500);
    expect(none.totalTax).toBe(4_801_500);
    expect(notices(a)).toHaveLength(0);
    expect(notices(none)).toHaveLength(0);
  }, 60_000);
});
