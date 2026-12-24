/**
 * anchor(폼 → ⑧ → ④ → ⑫ → Route → 엔진) — 2005.4.30. 전 상속·증여 겸용주택의 §164⑧ 준용 가액 직접 입력.
 * 계획서: docs/00-pm/mixed-163-9-direct-housing-price.plan.md (사용자 결정 Q-1 (a) — 직접 입력 칸만, 계산 버튼 없음)
 * 전용 칸·범위 검사: docs/00-pm/sec164-8-remaining-limits-fix.plan.md §2·§3 (사용자 결정 Q-1 (a) · Q-2 (a))
 *
 * 시료: 취득 2005-04-09 · 최초공시 2005-04-30 2억 · 두 시점 합계 1.8억으로 같음 · 양도 2024-03-01 15억 · 세율은 mock.
 * 준용 가액 197,983,501 = 2억 × 1.8억 ÷ 181,833,333 (전기 합계 1.58억 · 보유 1월 ÷ 조정 12월).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { allIssues } from "./_helpers/redev-one-house-route";
import { captureBody } from "./_helpers/redev-one-house-route";
import { postTransfer } from "./_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { mixedAcqHousingPriceField } from "@/lib/calc/mixed-use-phd-same-sum";
import { mixedPhdDirectPriceOpen } from "@/lib/calc/mixed-use-phd-same-sum";
import { mixedAcqStdTotal } from "@/lib/calc/burdened-gift-mixed-use-scope";
import { isSec164_8DirectPriceTooLow } from "@/lib/tax-engine/sec164-7-proviso";
import { calcPreHousingDisclosureGain } from "@/lib/tax-engine/transfer-tax-pre-housing-disclosure";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const PRICE = 197_983_501;
const DIRECT = { mixedPhdProvisoHousingPrice: String(PRICE) };
const INHERIT = { acquisitionCause: "inheritance", inheritanceStartDate: "2005-04-09", decedentAcquisitionDate: "1990-01-01" };
const asset = (over: Loose = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1), assetKind: "housing", acquisitionDate: "2005-04-09", isMixedUseHouse: true, ...INHERIT,
    addressJibun: "서울특별시 용산구 보광동 1", actualSalePrice: "1500000000",
    residentialFloorArea: "100", nonResidentialFloorArea: "100", mixedUseTotalLandArea: "200", buildingFootprintArea: "100",
    mixedTransferHousingPrice: "600000000", mixedTransferLandPricePerSqm: "5000000", mixedTransferCommercialBuildingPrice: "100000000",
    mixedTransferHousingBuildingStdPrice: "100000000", mixedAcqLandPricePerSqm: "1400000", mixedAcqCommercialBuildingPrice: "50000000",
    mixedIsMetropolitanArea: true, mixedBuildingUnit: "dong", mixedCommercialBaseArea: "99999",
    useEstimatedAcquisition: false, usePreHousingDisclosure: true, phdHousingType: "individual",
    phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "200000000",
    phdLandPricePerSqmAtAcq: "1400000", phdLandPricePerSqmAtFirst: "1400000",
    phdBuildingStdPriceAtAcq: "40000000", phdBuildingStdPriceAtFirst: "40000000", phdBuildingStdPriceAtTransfer: "100000000",
    ...over,
  }) as unknown as AssetForm;
const form = (assets: AssetForm[], over: Loose = {}): TransferFormData =>
  ({
    ...createDefaultTransferFormData(), assets, transferDate: "2024-03-01", filingDate: "2024-05-31", contractTotalPrice: "1500000000",
    isOneHousehold: false, householdHousingCount: "2", householdNoPresaleRightsConfirmed: true, ...over,
  }) as unknown as TransferFormData;

const SAME = /취득당시 기준시가 합계와 최초공시 당시 기준시가 합계가 같습니다/;
const sameSum = (f: TransferFormData) => (allIssues(f) as Loose[]).filter((i) => SAME.test(i.message));
const find = (o: unknown, k: string): any => { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!o || typeof o !== "object") return undefined;
  if (k in o) return (o as Loose)[k];
  for (const v of Object.values(o)) {
    const x = find(v, k);
    if (x !== undefined) return x;
  }
  return undefined;
};
async function run(over: Loose = {}, patchBody?: (b: Loose) => void) {
  const f = form([asset(over)]);
  const body = (await captureBody(f)) as Loose;
  patchBody?.(body);
  const r = await postTransfer(body as never);
  const housing = find(r.json, "housingPart") as Loose | undefined;
  return {
    issues: sameSum(f), status: r.status as number, text: JSON.stringify(r.json), body, housing,
    acq: housing?.estimatedAcquisitionPrice as number | undefined,
    tax: find(r.json, "determinedTax") as number | undefined,
    cmp: find(r.json, "sec163_9Comparison") as Loose | undefined,
    route: find(r.json, "calculationRoute") as Loose | undefined,
  };
}
const RV = (h: string, c: string) => ({ mixedHousingInheritedValueOverride: h, mixedCommercialInheritedValueOverride: c });
const GIFT = { acquisitionCause: "gift", inheritanceStartDate: "", decedentAcquisitionDate: "", donorAcquisitionDate: "1990-01-01" };
const BG = {
  transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1500000000", bgMortgageDebtAmount: "600000000",
  bgLendingDepositTotal: "0", bgDonorRelation: "lineal_descendant", bgHousingAppraisalDeclared: "none", bgMortgageAttribution: "unallocated", bgAcquisitionMethod: "",
};

describe("시료의 준용 가액", () => {
  it("§164⑧ 준용 산식으로 197,983,501원이다", () => {
    const r = calcPreHousingDisclosureGain(1, {
      acquisitionDate: new Date("2005-04-09"), firstDisclosureDate: new Date("2005-04-30"), firstDisclosureHousingPrice: 200_000_000, landArea: 100,
      landPricePerSqmAtAcquisition: 1_400_000, buildingStdPriceAtAcquisition: 40_000_000,
      landPricePerSqmAtFirstDisclosure: 1_400_000, buildingStdPriceAtFirstDisclosure: 40_000_000,
      transferHousingPrice: 600_000_000, landPricePerSqmAtTransfer: 5_000_000, buildingStdPriceAtTransfer: 100_000_000,
      priorLandPricePerSqm: 1_200_000, priorBuildingStdPrice: 38_000_000, stdPriceAdjustMonths: 12,
    });
    expect(r.estimatedHousingPriceAtAcquisition).toBe(PRICE);
  });
});

describe("직접 입력", () => {
  it.each([["빈칸", ""], ["0원", "0"]])("[1] %s → ⑧은 새 칸으로 보내고 엔진도 막는다", async (_n, v) => {
    const r = await run({ mixedPhdProvisoHousingPrice: v });
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0].field).toBe("mixedPhdProvisoHousingPrice");
    expect(r.issues[0].message).toContain("「취득당시 주택가액(§164⑧ 준용)」 칸에");
    expect(r.issues[0].message).not.toContain("계산할 수 없습니다");
    expect(r.status).toBe(400);
    expect(r.text).toMatch(SAME);
  });

  it("[2] 상속 · 신고가액 없음 → 넣은 가액이 주택분 취득가액 · 토지·건물 몫은 취득시 기준시가 비율 · 결정세액 289,942,851", async () => {
    const r = await run(DIRECT);
    expect(r.issues).toEqual([]);
    expect(r.status).toBe(200);
    expect(r.body.mixedUse.acquisitionStandardPrice.housingPrice).toBe(PRICE);
    expect(r.acq).toBe(PRICE);
    expect(r.housing?.phdEstimatedAcqHousingPrice).toBe(PRICE);
    // 1.4억 ÷ 1.8억
    expect(r.housing?.phdResult.landHousingAtAcquisition).toBe(153_987_167);
    expect(r.housing?.phdResult.buildingHousingAtAcquisition).toBe(43_996_334);
    expect(r.cmp?.standard).toEqual({ housing: PRICE, commercial: 190_000_000, total: 387_983_501 });
    expect(r.tax).toBe(289_942_851);
    expect(r.housing?.phdResult.acquisitionHousingPriceDirect).toBe(true);
    expect(r.route?.housingAcqPriceSource).toBe("direct_input");
  });

  it("[3] 신고가액과 자산 합계로 비교한다 — 크면 ①, 작으면 ②", async () => {
    const big = await run({ ...DIRECT, ...RV("250000000", "190000000") });
    expect([big.cmp?.selected, big.acq, big.tax]).toEqual(["reported", 250_000_000, 274_650_000]);
    const small = await run({ ...DIRECT, ...RV("150000000", "190000000") });
    expect([small.cmp?.selected, small.acq, small.tax]).toEqual(["standard", PRICE, 289_942_851]);
  });

  it("[4] 증여도 같다", async () => {
    const r = await run({ ...DIRECT, ...GIFT });
    expect(r.issues).toEqual([]);
    expect([r.acq, r.tax]).toEqual([PRICE, 289_942_851]);
  });

  it("[5] 부담부증여(시가) — 채무비율 0.4를 곱한 79,193,399 · 결정세액 97,605,848", async () => {
    const blank = await run(BG);
    expect(blank.issues.map((i) => i.field)).toEqual(["mixedPhdProvisoHousingPrice"]);
    expect(blank.status).toBe(400);
    const r = await run({ ...BG, ...DIRECT });
    expect(r.issues).toEqual([]);
    expect([r.acq, r.tax]).toEqual([79_193_399, 97_605_848]);
  });

  it("[자본적지출] 주택분·상가분 몫의 합이 전액이다", async () => {
    const base = await run(DIRECT);
    const r = await run({ ...DIRECT, capitalExpenditure: "30000000" });
    const gain = (x: Awaited<ReturnType<typeof run>>) => x.housing!.transferGain + find(JSON.parse(x.text), "commercialPart").transferGain;
    expect(gain(base) - gain(r)).toBe(30_000_000);
  });
});

describe("남은 값은 쓰지 않는다", () => {
  it("칸을 여는 조건 — 준용 대상이면서 환산을 끌 수 없을 때만", () => {
    const open = (over: Loose) => mixedPhdDirectPriceOpen(asset(over), "2024-03-01");
    expect(open({})).toBe(true);
    expect(open({ phdBuildingStdPriceAtFirst: "50000000" })).toBe(false);
    expect(open({ acquisitionCause: "purchase" })).toBe(false);
  });

  it("[7] 합계가 다르면 값이 있어도 결과가 같다 — 189,473,684 · 292,444,737", async () => {
    const other = { phdBuildingStdPriceAtFirst: "50000000" };
    const blank = await run(other);
    const left = await run({ ...other, ...DIRECT });
    expect([blank.acq, blank.tax]).toEqual([189_473_684, 292_444_737]);
    expect([left.acq, left.tax]).toEqual([blank.acq, blank.tax]);
    expect(left.housing?.phdResult.acquisitionHousingPriceDirect).toBeUndefined();
    expect(left.route?.housingAcqPriceSource).toBe("phd_auto");
  });

  it("[8] 매매는 값이 남아 있어도 막고 토글 끄기를 안내한다(⑧ = 엔진)", async () => {
    const r = await run({ acquisitionCause: "purchase", useEstimatedAcquisition: true, ...DIRECT });
    expect(r.issues.map((i) => i.field)).toEqual(["usePreHousingDisclosure"]);
    expect(r.status).toBe(400);
    expect(r.text).toMatch(SAME);
  });

  it("[9] 2005.4.30. 이후 상속은 토글을 끌 수 있으므로 막고 토글로 보낸다(⑧ = 엔진)", async () => {
    const r = await run({ acquisitionDate: "2005-06-01", inheritanceStartDate: "2005-06-01", phdFirstDisclosureDate: "2006-04-28", ...DIRECT });
    expect(r.issues.map((i) => i.field)).toEqual(["usePreHousingDisclosure"]);
    expect(r.status).toBe(400);
    expect(r.text).toMatch(SAME);
  });

  it("[10] 규칙 §80①2호(취득 다음 연도 말일 뒤 최초공시)는 준용 대상이 아니다 — 값을 무시하고 비율 1", async () => {
    const r = await run({ acquisitionDate: "2003-12-31", inheritanceStartDate: "2003-12-31", ...DIRECT });
    expect(r.issues).toEqual([]);
    expect(r.housing?.phdEstimatedAcqHousingPrice).toBe(200_000_000);
  });

  it("[자산 비교 표시가 없는 요청] 엔진은 값을 쓰지 않고 막는다", async () => {
    const r = await run(DIRECT, (b) => { delete b.mixedUse.sec163_9Compare; });
    expect(r.status).toBe(400);
  });
});

describe("공시가격 칸과 준용 가액 칸은 서로 대신하지 않는다", () => {
  const LATER = { acquisitionDate: "2005-06-01", inheritanceStartDate: "2005-06-01", phdFirstDisclosureDate: "2006-04-28" };

  it("공시가격 칸에 남은 1.8억은 준용 가액으로 쓰지 않는다 — ⑧·엔진 모두 막는다(종전 295,230,000으로 계산됨)", async () => {
    const r = await run({ mixedAcqHousingPrice: "180000000" });
    expect(r.issues.map((i) => i.field)).toEqual(["mixedPhdProvisoHousingPrice"]);
    expect(r.body.mixedUse.acquisitionStandardPrice.housingPrice).toBeUndefined();
    expect(r.status).toBe(400);
    const both = await run({ mixedAcqHousingPrice: "180000000", ...DIRECT });
    expect([both.acq, both.tax]).toEqual([PRICE, 289_942_851]);
  });

  it.each([
    ["2005.4.30. 이후 상속", LATER],
    ["매매", { acquisitionCause: "purchase", useEstimatedAcquisition: true }],
  ])("%s로 바꾸고 환산을 끄면 남은 준용 가액은 개별주택가격으로 쓰지 않는다", async (_n, over) => {
    const r = await run({ ...DIRECT, ...over, usePreHousingDisclosure: false });
    expect(r.body.mixedUse.acquisitionStandardPrice.housingPrice).toBeUndefined();
    expect((allIssues(form([asset({ ...DIRECT, ...over, usePreHousingDisclosure: false })])) as Loose[]).length).toBeGreaterThan(0);
    expect(r.status).toBe(400);
  });

  it("환산을 끈 상태에서는 공시가격 칸이 그대로 쓰인다", async () => {
    const r = await run({ ...LATER, usePreHousingDisclosure: false, mixedAcqHousingPrice: "180000000", ...DIRECT });
    expect(r.body.mixedUse.acquisitionStandardPrice.housingPrice).toBe(180_000_000);
  });

  it("부담부증여 취득시 기준시가 합계도 준용 가액 칸을 읽는다", () => {
    const a = asset({ ...BG, ...DIRECT });
    expect(mixedAcqHousingPriceField(a, "2024-03-01")).toBe("mixedPhdProvisoHousingPrice");
    expect(mixedAcqHousingPriceField({ ...a, usePreHousingDisclosure: false }, "2024-03-01")).toBe("mixedAcqHousingPrice");
    const total = mixedAcqStdTotal(a, "2024-03-01", mixedAcqHousingPriceField(a, "2024-03-01"));
    expect([total.housing, total.missing]).toEqual([PRICE, []]);
  });
});

describe("준용 가액의 범위 — 최초공시 가격의 절반보다 작으면 산식으로 나올 수 없다", () => {
  const TOO_LOW = /최초공시 개별주택가격의 절반보다 작습니다/;
  it.each(["1", "50000000", "99999999"])("%s원 → ⑧·엔진 모두 막는다", async (v) => {
    const f = form([asset({ mixedPhdProvisoHousingPrice: v })]);
    const low = (allIssues(f) as Loose[]).filter((i) => TOO_LOW.test(i.message));
    expect(low.map((i) => i.field)).toEqual(["mixedPhdProvisoHousingPrice"]);
    const r = await run({ mixedPhdProvisoHousingPrice: v });
    expect(r.status).toBe(400);
    expect(r.text).toMatch(TOO_LOW);
  });

  it("경계 1억은 통과한다 — 318,750,000 · 최초공시보다 큰 2.5억도 막지 않는다 — 274,650,000", async () => {
    const half = await run({ mixedPhdProvisoHousingPrice: "100000000" });
    expect([(allIssues(form([asset({ mixedPhdProvisoHousingPrice: "100000000" })])) as Loose[]).filter((i) => TOO_LOW.test(i.message)), half.tax]).toEqual([[], 318_750_000]);
    expect((await run({ mixedPhdProvisoHousingPrice: "250000000" })).tax).toBe(274_650_000);
  });

  it("산식이 내는 값은 하한에 걸리지 않고, 전기 합계가 취득당시 합계 이하면 최초공시 가격을 넘지 않는다", () => {
    const F = 200_000_001;
    let n = 0;
    for (const S of [100_000_001, 180_000_000, 333_333_333]) for (const p of [0.001, 0.3, 0.7, 1, 1.05, 1.5, 1.95]) for (const months of [1, 6, 12, 24]) {
      const v = calcPreHousingDisclosureGain(1, {
        acquisitionDate: new Date("2005-04-09"), firstDisclosureDate: new Date("2006-04-28"), firstDisclosureHousingPrice: F, landArea: 1,
        landPricePerSqmAtAcquisition: S - 1000, buildingStdPriceAtAcquisition: 1000, landPricePerSqmAtFirstDisclosure: S - 1000, buildingStdPriceAtFirstDisclosure: 1000,
        transferHousingPrice: 600_000_000, landPricePerSqmAtTransfer: 5_000_000, buildingStdPriceAtTransfer: 100_000_000,
        priorLandPricePerSqm: Math.floor(S * p), priorBuildingStdPrice: 0, stdPriceAdjustMonths: months,
      }).estimatedHousingPriceAtAcquisition;
      n++;
      expect(isSec164_8DirectPriceTooLow(v, F)).toBe(false);
      if (p <= 1) expect(v).toBeLessThanOrEqual(F);
      else expect(v).toBeGreaterThan(F);
    }
    expect(n).toBe(84);
  });
});

describe("지분 분할 · 함께 양도 (V-1)", () => {
  const HALF = { ownershipNumerator: "50", ownershipDenominator: "100" };
  const second = (over: Loose = {}): AssetForm =>
    ({
      ...makeDefaultAsset(2), assetKind: "housing", addressJibun: "서울특별시 용산구 보광동 1", acquisitionCause: "purchase", acquisitionDate: "2010-03-02",
      useEstimatedAcquisition: false, fixedAcquisitionPrice: "600000000", mixedAcqHousingPrice: "300000000", mixedAcqCommercialBuildingPrice: "60000000",
      mixedAcqLandPricePerSqm: "2000000", mixedAcqHousingBuildingStdPrice: "50000000", ...HALF, ...over,
    }) as unknown as AssetForm;
  const post = async (f: TransferFormData) => {
    const body = (await captureBody(f)) as Loose;
    const r = await postTransfer(body as never);
    // 묶음 응답은 겸용 자산을 파트 카드로 나눠 싣는다 — 주택 부수토지 + 주택 건물 = 주택분 취득가액
    const parts = ((r.json?.data?.aggregated?.properties ?? []) as Loose[]).filter((p) => /^mu-house-(land|bld)#/.test(p.propertyId));
    return { status: r.status as number, text: JSON.stringify(r.json), parts };
  };

  const houseAcq = (parts: Loose[]) => parts.reduce((sum, p) => sum + p.acquisitionPrice, 0);

  it("지분 분할 자산 1 — 물건 전체 가액을 넣으면 엔진이 지분을 곱한다 · 빈칸은 ⑧·엔진 모두 막는다", async () => {
    const f = (over: Loose) => form([asset({ ...HALF, ...over }), second()], { assetSplitMode: "fractional" });
    expect(sameSum(f({})).map((i) => i.field)).toEqual(["mixedPhdProvisoHousingPrice"]);
    expect((await post(f({}))).text).toMatch(SAME);
    expect(sameSum(f(DIRECT))).toEqual([]);
    const r = await post(f(DIRECT));
    expect(r.status, r.text.slice(0, 300)).toBe(200);
    // 하한 검사도 물건 전체 가액으로 한다 — 지분 몫(98,991,750)을 넣으면 ⑧·엔진 모두 막는다
    const shareOnly = f({ mixedPhdProvisoHousingPrice: "98991750" });
    expect((allIssues(shareOnly) as Loose[]).filter((i) => /절반보다 작습니다/.test(i.message))).toHaveLength(1);
    expect((await post(shareOnly)).text).toMatch(/절반보다 작습니다/);
    // 자산 1(상속) 몫만 — 자산 2는 2010년 매매다
    expect(houseAcq(r.parts.filter((p) => p.propertyId.endsWith("#primary")))).toBe(98_991_750);
  });

  it("지분 분할 부담부증여 — 담보 승을 물건 전체로 판정한다(채무 10억 · 시가 15억 · 지분 50%): 토글이 아니라 새 칸으로 보낸다", async () => {
    const f = (over: Loose) => form([asset({ ...HALF, ...BG, bgMortgageDebtAmount: "1000000000", ...over }), second(BG)], { assetSplitMode: "fractional" });
    expect(sameSum(f({})).map((i) => i.field)).toEqual(["mixedPhdProvisoHousingPrice"]);
    expect(sameSum(f(DIRECT))).toEqual([]);
    // ④도 같은 기준으로 칸을 고른다 — 단건 기준이면 공시가격 칸(빈칸)을 보낸다
    const body = (await captureBody(f(DIRECT))) as Loose;
    expect(body.mixedUse.acquisitionStandardPrice.housingPrice).toBe(PRICE);
  });

  it("함께 양도 — 겸용 자산이 첫째든 둘째든 단건과 같은 가액을 쓴다", async () => {
    const land = (n: number): AssetForm =>
      ({
        ...makeDefaultAsset(n), assetKind: "land", addressJibun: "서울특별시 용산구 보광동 2", acquisitionCause: "purchase", acquisitionDate: "2010-03-02",
        useEstimatedAcquisition: false, fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100", actualSalePrice: "300000000",
      }) as unknown as AssetForm;
    const mixedCard = (n: number, over: Loose) => ({ ...asset(over), assetId: makeDefaultAsset(n).assetId });
    const opts = { bundledSaleMode: "actual", contractTotalPrice: "1800000000" };
    for (const make of [(o: Loose) => [mixedCard(1, o), land(2)], (o: Loose) => [land(1), mixedCard(2, o)]]) {
      expect(sameSum(form(make({}) as AssetForm[], opts)).map((i) => i.field)).toEqual(["mixedPhdProvisoHousingPrice"]);
      expect(sameSum(form(make(DIRECT) as AssetForm[], opts))).toEqual([]);
      const r = await post(form(make(DIRECT) as AssetForm[], opts));
      expect(r.status, r.text.slice(0, 300)).toBe(200);
      expect(houseAcq(r.parts)).toBe(PRICE);
    }
  });
});
