/**
 * anchor — SR1225-10: 장기임대주택(「소득세법 시행령」 §155⑳) 카드만 적은 세대의 양도 주택 자신의 배제 사실.
 *
 * 카드의 임대 호는 다주택 중과 주택 수에 들어간다(영 §167의3① 본문 — 주택 수에서 빼는 것은 1호 · 12호뿐이다). 그래서 명부와 권리가 비어도
 * 카드 1호면 2주택이고, 양도 주택이 어린이집 · 5년 안 상속주택 · 경과조치 대상이면 중과가 배제된다(영 §167의10①2호 · 12호의2).
 * 종전에는 화면 · 본문 · 검증이 명부와 권리만 세어 1주택으로 보았다 — 양도 주택 행이 실리지 않아 그 사실이 계산에 닿지 않았다.
 *
 * 공통 시료: 강남 주택(2015-01-01 취득 · 5억 → 15억 · 거주 0개월) + 서초 카드 1호 · 2026-07-01 양도. 금액은 지방소득세 포함.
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

import { sellingHouseExclusionVisible } from "@/lib/calc/house-count-inputs-scope";
import { sellingHouseTwoHouseExclusionVisible } from "@/lib/calc/house-count-inputs-scope";
import { sellingHouseLongTermRentalVisible } from "@/lib/calc/house-count-inputs-scope";
import { sellingHouseTaxIncentiveRentalVisible } from "@/lib/calc/tax-incentive-rental-scope";
import { gracePeriodInScope } from "@/lib/calc/grace-period-scope";
import { preDesignationContractInScopeOf } from "@/lib/calc/pre-designation-contract-scope";
import { surchargeReliefAssetIndexes } from "@/lib/calc/surcharge-relief-scope";
import { longResidenceScope } from "@/lib/calc/long-residence-scope";
import { cardRentalSurchargeHouseCount } from "@/lib/calc/card-rental-house-count";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-property-payload";
import { card, row, mkForm, pathForm, blockedFields, run, PATHS } from "./_helpers/sr1225-card-only-forms";
import type { FormArgs, Obj } from "./_helpers/sr1225-card-only-forms";

const DAYCARE: Obj = { sellingHouseExclusion: { isDayCareCenter: true, dayCareOperationYears: "6", dayCareInUse: true } };
const INHERITED: Obj = {
  acquisitionCause: "inheritance", acquisitionDate: "2023-06-01", inheritanceDate: "2023-06-01", inheritanceStartDate: "2023-06-01",
  decedentAcquisitionDate: "2010-01-01", decedentSameHouseholdBeforeInheritance: false, sellingInheritedSameHousehold: "no",
  inheritanceValuationMode: "auto", inheritanceAssetKind: "house_individual", publishedValueAtInheritance: "500000000",
};
const GIFT_IN_CRISIS: Obj = {
  acquisitionCause: "gift", acquisitionDate: "2010-06-01", giftSameHousehold: "yes", giftDonorHouseholdAtGift: "same",
  donorAcquisitionDate: "2005-01-01", giftDonorRelation: "lineal", giftHouseholdHoldingStartDate: "2005-01-01",
};
const GRACE: Obj = { gracePeriod: { contractDate: "2026-04-01", isLandPermitTarget: false, permitGranted: false, depositReceiptConfirmed: true } };
/** 직전거주주택보유주택(§155⑳ 시나리오 B) 카드 — 등록 이후 거주 개월로 성립 · 불성립을 가른다 */
const prhpCard = (postRegistrationResidenceMonths: string, unitOver: Obj = {}): Obj => ({
  residencePeriodMonthsAsset: "24",
  ...card(1, { isExcluded918Rule: false, ...unitOver }, {
    scenario: "B", priorResidenceTransferDate: "2023-05-01", postRegistrationResidenceMonths,
    standardPriceAtAcquisitionForPhrp: "400000000", standardPriceAtPriorTransfer: "600000000", standardPriceAtTransferForPhrp: "900000000",
  }),
});
const withCard = (o: FormArgs = {}, units = 1, unitOver: Obj = {}): FormArgs => ({ ...o, asset: { ...(o.asset ?? {}), ...card(units, unitOver) } });
const zone = (answer?: string): FormArgs =>
  withCard({ asset: { standardPriceAtTransfer: "90000000" }, ...(answer ? { form: { sellingHouseExclusion: { redevelopmentZoneAnswer: answer } } } : {}) });

interface Case {
  id: string;
  args: FormArgs;
  total: number;
  exclusions: string[];
  count: number;
  suspended?: boolean;
}
const CASES: Case[] = [
  { id: "CARD-1 사실 없음", args: withCard(), total: 640_761_000, exclusions: [], count: 2 },
  { id: "CARD-2 상속 5년 안(다른 세대)", args: withCard({ asset: INHERITED }), total: 393_591_000, exclusions: ["inherited_house_5years"], count: 2 },
  { id: "CARD-3 어린이집", args: withCard({ form: DAYCARE }), total: 319_671_000, exclusions: ["daycare_center_5years"], count: 2 },
  {
    id: "CARD-4 사원용 주택",
    args: withCard({ form: { sellingHouseExclusion: { isEmployeeHousing: true, freeProvisionYears: "12", employeeHousingInUse: true } } }),
    total: 319_671_000, exclusions: ["employee_housing_10years"], count: 2,
  },
  {
    id: "CARD-5 저당권 실행 취득",
    args: withCard({ asset: { acquisitionDate: "2024-01-05" }, form: { sellingHouseExclusion: { isMortgageExecution: true } } }),
    total: 421_311_000, exclusions: ["mortgage_execution_3years"], count: 2,
  },
  { id: "CARD-6 한시 유예 경과조치(2026-04-01 매매계약)", args: withCard({ form: GRACE }), total: 319_671_000, exclusions: [], count: 2, suspended: true },
  { id: "CARD-7 기준시가 9천만원 · 정비구역 「예」", args: zone("yes"), total: 640_761_000, exclusions: [], count: 2 },
  { id: "CARD-7b 기준시가 9천만원 · 정비구역 「아니오」", args: zone("no"), total: 319_671_000, exclusions: ["low_price_two_house"], count: 2 },
  {
    id: "CARD-9 거주 24개월 · ⑳ 성립",
    args: withCard({ asset: { residencePeriodMonthsAsset: "24" } }, 1, { isExcluded918Rule: false }),
    total: 22_093_500, exclusions: ["long_term_rental_residence"], count: 2,
  },
  {
    id: "CARD-10 CARD-9 · 10억",
    args: withCard({ asset: { residencePeriodMonthsAsset: "24" }, price: "1000000000" }, 1, { isExcluded918Rule: false }),
    total: 0, exclusions: ["long_term_rental_residence"], count: 2,
  },
  { id: "CARD-11 카드 2호", args: withCard({}, 2), total: 750_486_000, exclusions: [], count: 3 },
  { id: "CARD-12 같은 세대에게 증여받은 위기 취득 주택", args: withCard({ asset: GIFT_IN_CRISIS }), total: 640_761_000, exclusions: [], count: 2 },
  {
    id: "CARD-15 ⑳ 성립 + 어린이집",
    args: withCard({ asset: { residencePeriodMonthsAsset: "24" }, form: DAYCARE }, 1, { isExcluded918Rule: false }),
    total: 22_093_500, exclusions: ["long_term_rental_residence"], count: 2,
  },
  // 시나리오 B — 성립이면 카드 호를 중과 주택 수에 넣지 않는다(엔진 `cardRentalSurchargeHouses` 주석 — 2026-10-14 결정). 양도 주택 행이 실려도 세액은 그대로다.
  { id: "CARD-14a 시나리오 B 성립", args: { asset: prhpCard("24") }, total: 135_102_000, exclusions: [], count: 1 },
  { id: "CARD-14b 시나리오 B 성립 · 10억", args: { asset: prhpCard("24"), price: "1000000000" }, total: 42_229_000, exclusions: [], count: 1 },
  { id: "CARD-14c 시나리오 B 불성립", args: { asset: prhpCard("12") }, total: 319_671_000, exclusions: ["only_general_two_house"], count: 2 },
  {
    id: "CARD-14d 시나리오 B 불성립 · 어린이집",
    args: { asset: prhpCard("12", { isExcluded918Rule: true }), form: DAYCARE },
    total: 319_671_000, exclusions: ["daycare_center_5years"], count: 2,
  },
];

describe("SR1225-10 카드만 적은 세대 — 화면에서 닿는 폼의 세액", () => {
  it.each(CASES)("[$id] $total", async ({ args, total, exclusions, count, suspended }) => {
    const f = mkForm(args);
    expect(blockedFields(f), "⑧").toEqual([]);
    const r = await run(f);
    expect({ total: r.totalTax, exclusions: r.exclusions, count: r.effectiveHouseCount, suspended: r.suspended }).toEqual({
      total, exclusions, count, suspended: suspended ?? false,
    });
    expect(r.body.houses?.map((h) => h.id), "④ 양도 주택 행").toEqual(["selling"]);
    expect(r.body.sellingHouseId).toBe("selling");
  });

  it("[CARD-8] 기준시가 9천만원 · 정비구역 미답 — ⑧이 막는다(명부에 적은 세대와 같다)", () => {
    expect(blockedFields(mkForm(zone()))).toEqual(["sellingHouseExclusion.redevelopmentZoneAnswer"]);
  });
});

describe("SR1225-10 연간 합산 ⑬ — 단건 ④와 같은 양도 주택 행 · 경과조치를 싣는다", () => {
  const property = (args: FormArgs) => JSON.parse(JSON.stringify(buildPropertyPayload(mkForm(args)))) as { houses?: Obj[]; sellingHouseId?: string; gracePeriod?: Obj };
  it("카드 1호 · 어린이집", () => {
    const p = property(withCard({ form: DAYCARE }));
    expect(p.houses?.map((h) => [h.id, h.isDayCareCenter])).toEqual([["selling", true]]);
    expect(p.sellingHouseId).toBe("selling");
  });
  it("카드 1호 · 경과조치", () => {
    expect(property(withCard({ form: GRACE })).gracePeriod).toMatchObject({ contractDate: expect.stringContaining("2026-04-01") });
  });
  it("카드 없음 — 싣지 않는다", () => {
    expect(property({ form: { ...DAYCARE, ...GRACE } })).not.toHaveProperty("houses");
    expect(property({ form: { ...DAYCARE, ...GRACE } })).not.toHaveProperty("gracePeriod");
  });
});

describe("SR1225-10 이중 계상 방지 — 임대주택을 이미 센 폼에는 카드 호를 더하지 않는다(엔진 `rentalUnitsToRestore`와 같은 규칙)", () => {
  it("명부에 「장기임대」로 표시한 행이 있으면 0 · 표시한 행이 없으면 카드 호수", () => {
    expect(cardRentalSurchargeHouseCount(mkForm({ ...withCard(), houses: [row("h1", { isLongTermRental: true, rentalType: "purchase_long_general" })] }))).toBe(0);
    expect(cardRentalSurchargeHouseCount(mkForm({ ...withCard(), houses: [row("h1")] }))).toBe(1);
  });
  it("명부 없이 세대 주택 수가 2로 저장된 옛 폼 — 0이고 양도 주택 행을 싣지 않는다", async () => {
    const legacy = mkForm(withCard({ form: { householdHousingCount: "2", legacyHouseCountPrecedence: true } }));
    expect(cardRentalSurchargeHouseCount(legacy)).toBe(0);
    expect((await run(legacy)).body.houses).toBeUndefined();
  });
  it("함께 양도하는 주택에 남은 카드 — ④가 싣지 않으므로 세지 않는다", () => {
    const land = { ...makeDefaultAsset(1), assetKind: "land" };
    const [house] = PATHS.house(card());
    expect(cardRentalSurchargeHouseCount(mkForm({ assets: [land, house] }))).toBe(0);
  });
});

describe("SR1225-10 경로별 — 어린이집 · 20억 · 산출세액", () => {
  it.each([
    ["CARD-P1 주택", "house", 445_935_000],
    ["CARD-P2 겸용주택", "mixed", 445_935_000],
    ["CARD-P3 주택 부담부증여", "houseBg", 155_460_000],
    ["CARD-P4 겸용 부담부증여", "mixedBg", 155_460_001],
    ["CARD-P5 주택 + 토지", "houseLand", 445_935_000],
    ["CARD-P6 재개발 완공 아파트", "redevApt", 410_835_000],
  ] as [string, keyof typeof PATHS, number][])("[%s]", async (_id, path, tax) => {
    const f = pathForm(path, card(), { form: DAYCARE });
    expect(blockedFields(f), "⑧").toEqual([]);
    expect((await run(f)).calculatedTax).toBe(tax);
  });
});

describe("SR1225-10 화면 질문 — 카드 호를 주택 수에 넣는다", () => {
  const opened = (f: ReturnType<typeof mkForm>) => ({
    exclusion: sellingHouseExclusionVisible(f),
    twoHouse: sellingHouseTwoHouseExclusionVisible(f),
    longTermRental: sellingHouseLongTermRentalVisible(f),
    taxIncentive: sellingHouseTaxIncentiveRentalVisible(f),
    grace: gracePeriodInScope(f),
    preDesignation: preDesignationContractInScopeOf(f),
  });
  const all = (v: boolean) => ({ exclusion: v, twoHouse: v, longTermRental: v, taxIncentive: v, grace: v, preDesignation: v });

  it("카드 1호면 여섯 칸이 모두 열린다", () => {
    expect(opened(mkForm(withCard()))).toEqual(all(true));
  });
  it("카드가 꺼졌거나 없으면 닫힌다", () => {
    expect(opened(mkForm())).toEqual(all(false));
    expect(opened(mkForm({ asset: card(1, {}, { applyException: false }) }))).toEqual(all(false));
  });
  it("[CARD-13] 가산율 완화 질문(2027-06-01 양도) — 명부에 적은 세대와 같이 열린다", () => {
    const td = { transferDate: "2027-06-01" };
    expect(surchargeReliefAssetIndexes(mkForm(withCard(td)))).toEqual([0]);
    expect(surchargeReliefAssetIndexes(mkForm({ ...td, houses: [row("h1")] }))).toEqual([0]);
    expect(surchargeReliefAssetIndexes(mkForm(td))).toEqual([]);
  });

  it("[CARD-16] 장기거주 기본공제 질문(「소득세법」 §103① 단서) — 실제 1주택이 아니므로 묻지 않고, 남은 답도 싣지 않는다", async () => {
    const long = (cardOver: Obj): FormArgs => ({
      transferDate: "2027-06-01", price: "2500000000",
      asset: { residencePeriodMonthsAsset: "130", surchargeReliefHouse: "no", longResidenceFacts: { relatedBuyer: "no", nonResident: "no" }, ...cardOver },
    });
    const met = mkForm(long(card(1, { isExcluded918Rule: false })));
    const unmet = mkForm(long(card(1, { isExcluded918Rule: false, standardPriceAtRentalStart: "900000000" })));
    expect(longResidenceScope(mkForm(long({})))?.assetIndex).toBe(0);
    expect([longResidenceScope(met), longResidenceScope(unmet)]).toEqual([undefined, undefined]);
    // ⑳ 성립 — 질문이 열려 있던 때와 같다(1주택으로 보는 특례는 연 250만원)
    expect((await run(met)).totalTax).toBe(63_965_000);
    // ⑳ 불성립 = 2주택 — 종전에는 연 2,500만원을 빼 1,339,591,000이었다
    expect((await run(unmet)).totalTax).toBe(1_355_678_500);
  });
});
