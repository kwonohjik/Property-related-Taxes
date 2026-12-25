/**
 * SR1225-60 — 조특법 §77(공익사업용 토지 등) 감면이 성립하는 양도 주택을 다주택 중과에서 뺀다(폼 → ④ → ⑫ → route → 엔진).
 *
 * 소득세법 시행령 §167의3①5호(3주택 이상)·§167의10①2호(2주택 준용)는 「조세특례제한법 제77조, 제98조의2, …에 따라 양도소득세가 감면되는 주택」이다.
 * §77은 2021.2.17. 시행본에서 5호에 들어왔다. 결정 Q-36 (나) — 보상 전액이 §77인 때만 자동으로 잇고, 혼합 보상은 확인 필요 고지로 남긴다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { validateStep } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { expropriation5hoStatus } from "@/lib/tax-engine/surcharge-expropriation-5ho";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { case44RedevelopmentInfo } from "@/__tests__/tax-engine/transfer-tax/redevelopment/_helpers";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { postTransfer } from "./_helpers/redev-one-house-route";
import { buildMultiBody, postMulti, runMulti, runSingle } from "./_helpers/single-multi-route-parity";
import { withIdentityHousingBuildingStdOnForm } from "../tax-engine/_helpers/mixed-use-identity-std-form";

/* eslint-disable @typescript-eslint/no-explicit-any */
beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(() => vi.unstubAllGlobals());

const GANGNAM = "1168010100";
const row = (id: string, acq: string, over: any = {}) => ({
  id, region: "capital", regionCode: GANGNAM, acquisitionDate: acq, officialPrice: "900000000", isInherited: false, isLongTermRental: false,
  isApartment: true, isOfficetel: false, isUnsoldHousing: false, acquisitionOrigin: "general", addressJibun: `주소 ${id}`, ...over,
});
const TWO_MORE = [row("b", "2016-05-10"), row("c", "2012-01-10")];
const ONE_MORE = [row("b", "2012-05-10")];

/** 강남 아파트 9억 양도(취득 4억) */
function mk(acq: string, td: string, houses: any[], over: any = {}, asset: any = {}): any {
  const f: any = createDefaultTransferFormData();
  Object.assign(f, {
    transferDate: td, isOneHousehold: true, contractTotalPrice: "900000000", householdNoPresaleRightsConfirmed: true,
    householdNoOtherHousesConfirmed: houses.length === 0, residencePeriodMonths: "0", houses, householdHousingCount: String(houses.length + 1),
    isRegulatedArea: true, wasRegulatedAtAcquisition: false, ...over,
  });
  Object.assign(f.assets[0], {
    assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: acq, actualSalePrice: "900000000", fixedAcquisitionPrice: "400000000",
    addressJibun: "주소 a", regionCode: GANGNAM, residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0", ...asset,
  });
  return f;
}
const red77 = (cash: string, notice: string) => ({
  type: "public_expropriation", expropriationCash: cash, expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: notice,
});
/** §77 전액 현금보상 9억 */
const expropriated = (td: string, notice: string, houses: any[] = TWO_MORE, asset: any = {}, over: any = {}) =>
  mk("2014-05-10", td, houses, over, {
    transferCause: "public_expropriation", expropriationNoticeDate: notice, reductions: [red77("900000000", notice)],
    ...(td >= "2026" ? { surchargeReliefHouse: "no" } : {}), ...asset,
  });
function addAsset(f: any, a: any, mode: "actual" | "apportioned" = "actual"): any {
  const d = makeDefaultAsset(f.assets.length + 1);
  f.assets.push({ ...d, acquisitionCause: "purchase", residenceInputMode: "direct", residencePeriods: [], ...a });
  if (mode === "actual") f.contractTotalPrice = String(f.assets.reduce((s: number, x: any) => s + Number(x.actualSalePrice), 0));
  f.bundledSaleMode = mode;
  return f;
}
const gate = (f: any) => [0, 1, 2].map((i) => validateStep(i, f)).find(Boolean) ?? null;
const RL = { type: "replacement_land_comp", rlCashComp: "500000000", rlLandComp: "400000000" };
const RL_MIXED = { type: "replacement_land_comp", rlCashComp: "1000000000", rlLandComp: "1000000000" };
const allWarnings = (r: any): string[] => [...(r.warnings ?? []), ...(r.multiHouseSurchargeDetail?.warnings ?? [])];
const single = async (f: any) => {
  expect(gate(f)).toBeNull();
  const s = await runSingle(f);
  expect(s.status).toBe(200);
  return s.r as any;
};
const reasons = (r: any): string[] => (r.multiHouseSurchargeDetail?.exclusionReasons ?? []).map((x: any) => x.type);

describe("SR1225-60 — §77 전액 보상 주택은 5호로 배제한다", () => {
  it.each([
    ["C3-60a 3주택 2021-02-16 — 5호에 §77이 들어오기 전 양도", "2021-02-16", "2019-01-02", TWO_MORE, 275_831_000, false],
    ["C3-60b 3주택 2021-02-17 — 시행일 양도", "2021-02-17", "2019-01-02", TWO_MORE, 151_096_000, true],
    ["C3-60c 3주택 2021-07-10", "2021-07-10", "2020-01-02", TWO_MORE, 147_056_000, true],
    ["C3-60d 3주택 2026-06-10", "2026-06-10", "2025-01-02", TWO_MORE, 120_682_900, true],
    ["C3-60e 2주택 2026-06-10", "2026-06-10", "2025-01-02", ONE_MORE, 120_682_900, true],
  ])("%s", async (_l, td, notice, houses, total, excluded) => {
    const r = await single(expropriated(td, notice, houses));
    expect(reasons(r)).toEqual(excluded ? ["tax_special_exemption"] : []);
    expect(r.totalTax).toBe(total);
  });

  it("C3-60d 근거 — 계산 단계가 「조특법 §77」과 3주택 근거(§167의3①5호)를 적고 감면세액은 그대로 15%다", async () => {
    const r = await single(expropriated("2026-06-10", "2025-01-02"));
    const step = r.steps.find((x: any) => x.label === "감면주택 다주택 중과 배제");
    expect(step.formula).toBe("조특법 §77 감면주택 양도 — 중과세율 적용 제외");
    expect(step.legalBasis).toBe("소득세법 시행령 §167의3①5호");
    expect(r.multiHouseSurchargeDetail.exclusionReasons[0].detail).toContain("입력한 감면의 요건 판정으로 적용");
    // 양도소득금액 380,000,000(장특 24%) − 250만 = 377,500,000 × 40% − 25,940,000 = 125,060,000 · 감면 15%
    expect([r.calculatedTax, r.reductionAmount, r.determinedTax]).toEqual([125_060_000, 18_759_000, 106_301_000]);
  });

  it("C3-60e 근거 — 2주택은 §167의10①2호 준용", async () => {
    const r = await single(expropriated("2026-06-10", "2025-01-02", ONE_MORE));
    expect(r.steps.find((x: any) => x.label === "감면주택 다주택 중과 배제").legalBasis).toBe("소득세법 시행령 §167의3①5호·§167의10①2호");
  });

  it("C3-60f 다건 — 첫 건만 5호로 빠진다", async () => {
    const second = mk("2016-05-10", "2026-09-10", [row("c", "2012-01-10")], {}, { surchargeReliefHouse: "no", fixedAcquisitionPrice: "500000000" });
    const m = await runMulti([expropriated("2026-06-10", "2025-01-02"), second]);
    expect(m.status).toBe(200);
    expect(m.totalTax).toBe(355_463_900);
  });

  const LAND = {
    assetKind: "land", landNature: "standalone", acquisitionDate: "2010-01-10", actualSalePrice: "500000000", fixedAcquisitionPrice: "200000000",
    addressJibun: "토지", regionCode: "4711010100",
  };
  it("C3-60g 함께 양도(실제 가액 방식)", async () => {
    const f = addAsset(expropriated("2026-06-10", "2025-01-02"), LAND);
    expect(gate(f)).toBeNull();
    const s: any = await runSingle(f);
    expect(s.json.data.aggregated.totalTax).toBe(213_483_250);
  });

  it("C3-60m 함께 양도(기준시가 안분) — 안분 양도가액이 보상액보다 커도 전액 §77이면 배제한다", async () => {
    const make = (declared: boolean) => {
      const f = addAsset(
        expropriated("2026-06-10", "2025-01-02", TWO_MORE, { standardPriceAtTransfer: "600000000" }, declared ? { sellingHouseExclusion: { isTaxSpecialExemption: true } } : {}),
        { ...LAND, standardPriceAtTransfer: "300000000" }, "apportioned",
      );
      f.contractTotalPrice = "1400000000";
      return f;
    };
    expect(gate(make(false))).toBeNull();
    const auto: any = (await runSingle(make(false))).json.data;
    const declared: any = (await runSingle(make(true))).json.data;
    // 주택 몫 = 14억 × 6억/9억 — 입력 보상액 9억보다 크다(고치기 전 총 납부세액 390,925,564)
    expect((auto as any).apportionment.apportioned[0].allocatedSalePrice).toBe(933_333_333);
    expect((auto as any).aggregated.totalTax).toBe(213_168_709);
    expect((auto as any).aggregated.totalTax).toBe((declared as any).aggregated.totalTax);
  });

  it("C3-60l 명부 없이 주택 수만 온 본문(화면 ⑧은 막는다) — fallback 중과도 빠지고 배제 단계가 남는다", async () => {
    const s = await runSingle(expropriated("2026-06-10", "2025-01-02", [], {}, { householdHousingCount: "3", householdNoOtherHousesConfirmed: false }));
    const r = s.r as any;
    expect(r.totalTax).toBe(120_682_900); // 고치기 전 311,029,150
    expect(r.steps[0]).toMatchObject({ label: "감면주택 다주택 중과 배제", legalBasis: "소득세법 시행령 §167의3①5호" });
  });
});

describe("SR1225-60 — 짝: 잇지 않는 경우", () => {
  it("C3-60i 사업인정고시일 소급 2년 안에 취득한 주택은 §77 감면이 없어 중과 그대로", async () => {
    const r = await single(expropriated("2026-06-10", "2015-06-01"));
    expect(reasons(r)).toEqual([]);
    expect(r.totalTax).toBe(354_541_000);
    expect(allWarnings(r).some((w) => w.includes("보상이 섞인 주택"))).toBe(false);
  });

  it("C3-60j §77 5억 + 대토보상 4억 — 중과 그대로 + 혼합 보상 확인 필요", async () => {
    const r = await single(expropriated("2026-06-10", "2025-01-02", TWO_MORE, { reductions: [red77("500000000", "2025-01-02"), RL] }));
    expect(reasons(r)).toEqual([]);
    expect(r.totalTax).toBe(302_712_255);
    expect(allWarnings(r).filter((w) => w.includes("보상이 섞인 주택"))).toHaveLength(1);
  });

  it("C3-60k 대토보상만 — 중과 그대로, 고지 없음(§77의2는 5호에 열거돼 있지 않다)", async () => {
    const r = await single(expropriated("2026-06-10", "2025-01-02", TWO_MORE, { reductions: [RL] }));
    expect(r.totalTax).toBe(302_712_255);
    expect(allWarnings(r).some((w) => w.includes("보상이 섞인 주택"))).toBe(false);
  });

  it("보상액 합계가 양도가액보다 적으면 나머지를 알 수 없다 — 중과 그대로 + 확인 필요", async () => {
    const r = await single(expropriated("2026-06-10", "2025-01-02", TWO_MORE, { reductions: [red77("500000000", "2025-01-02")] }));
    expect(reasons(r)).toEqual([]);
    expect(r.totalTax).toBe(311_029_150);
    expect(allWarnings(r).filter((w) => w.includes("보상이 섞인 주택"))).toHaveLength(1);
  });

  it("조정대상지역이 아니어서 중과가 없으면 혼합 보상 고지도 없다", async () => {
    const r = await single(expropriated("2026-06-10", "2025-01-02", TWO_MORE, { regionCode: "4711010100", reductions: [red77("500000000", "2025-01-02")] }, { isRegulatedArea: false }));
    expect(allWarnings(r).some((w) => w.includes("보상이 섞인 주택"))).toBe(false);
  });
});

describe("SR1225-60 — 지분 양도 · 보상액은 물건 전체 양도가액과 견준다(화면은 지분 모드의 모든 금액을 100% 기준으로 받는다)", () => {
  const share = (cash: string, num: string, asset: any = {}) =>
    expropriated("2026-06-10", "2025-01-02", TWO_MORE, { reductions: [red77(cash, "2025-01-02")], ownershipNumerator: num, ownershipDenominator: "100", ...asset });
  /** 같은 주택을 60% · 40%로 나눠 취득해 전부 양도(축 B) */
  const split = (cash: string) => {
    const f = share(cash, "60");
    f.assets.push({ ...share(cash, "40").assets[0], assetId: `${f.assets[0].assetId}-2` });
    f.assetSplitMode = "fractional";
    return f;
  };
  const runSplit = async (cash: string) => {
    const f = split(cash);
    expect(gate(f)).toBeNull();
    const s: any = await runSingle(f);
    expect(s.status).toBe(200);
    return s.json.data.aggregated;
  };
  const mixedOf = (w: string[]) => w.filter((x) => x.includes("보상이 섞인 주택"));

  it("60% · 40% 카드에 §77 5억(양도가액 9억) — 두 카드 모두 중과, 총 납부세액은 단건 100%와 같다", async () => {
    const a = await runSplit("500000000");
    expect(a.properties.map(reasons)).toEqual([[], []]);
    expect(a.totalTax).toBe(311_029_150); // 고치기 전 212,473,700 — 40% 카드(양도가액 3.6억 < 5억)만 배제됐다
    expect(mixedOf(a.warnings)).toHaveLength(2); // 카드마다 1건
  });

  it("60% 카드 양도가액 5.4억을 넘는 5.6억도 물건 전체 9억보다 적으므로 두 카드 모두 중과 — 첫 카드의 단위 역할(house)이 비교 기준을 바꾸지 않는다", async () => {
    const a = await runSplit("560000000");
    expect(a.properties.map(reasons)).toEqual([[], []]);
    expect(a.totalTax).toBe(311_029_150);
  });

  it("짝: 전액 9억이면 두 카드 모두 5호 배제 — 단건 100%와 같다", async () => {
    const a = await runSplit("900000000");
    expect(a.properties.map(reasons)).toEqual([["tax_special_exemption"], ["tax_special_exemption"]]);
    expect(a.totalTax).toBe(120_682_900);
    expect(mixedOf(a.warnings)).toEqual([]);
  });

  it("타인 공유 지분 50% — §77 5억이면 중과 그대로 + 확인 필요, 전액 9억이면 배제(단건 · 다건)", async () => {
    const co = (cash: string) => share(cash, "50", { ownershipRemainderThirdParty: "yes" });
    const short = await single(co("500000000"));
    const full = await single(co("900000000"));
    expect([reasons(short), mixedOf(allWarnings(short)).length]).toEqual([[], 1]);
    expect([reasons(full), mixedOf(allWarnings(full)).length]).toEqual([["tax_special_exemption"], 0]);
    // 차익 2.5억 − 250만 = 2.475억 × 68% − 1,994만 = 148,360,000 · 감면 15% 22,254,000 · 지방소득세 12,610,600 · 농특세 4,450,800
    expect([short.totalTax, full.totalTax]).toEqual([143_167_400, 49_514_150]); // 고치기 전 둘 다 49,514,150
    expect((await runMulti([co("500000000")])).totalTax).toBe(short.totalTax);
    expect((await runMulti([co("900000000")])).totalTax).toBe(full.totalTax);
  });

  it("C3-V8 본문 직접 호출 — 물건 전체 양도가액만 있고 `ownershipRatio`가 없는 지분 본문도 물건 전체와 견준다(⑫는 막지 않는다 · 단건 · 다건)", async () => {
    const run = async (cash: string) => {
      const f = share(cash, "50", { ownershipRemainderThirdParty: "yes" });
      const { ownershipRatio, ...body } = (await runSingle(f)).body as any;
      expect([ownershipRatio, body.transferPrice, body.totalPropertyTransferPrice]).toEqual([0.5, 450_000_000, 900_000_000]);
      const s = await postTransfer(body);
      expect(s.status).toBe(200);
      const mb: any = await buildMultiBody([f]);
      mb.properties = mb.properties.map(({ ownershipRatio: _r, ...p }: any) => p);
      const m = await postMulti(mb);
      expect([m.status, m.totalTax]).toEqual([200, s.result.totalTax]);
      return [reasons(s.result), mixedOf(allWarnings(s.result)).length, s.result.totalTax];
    };
    expect(await run("500000000")).toEqual([[], 1, 143_167_400]); // 고치기 전 [tax_special_exemption] · 0건 · 49,514,150 — 지분 가액 4.5억과 견줬다
    expect(await run("900000000")).toEqual([["tax_special_exemption"], 0, 49_514_150]);
  });

  it("C3-V8 함께 양도의 첫 자산 주택(단위 역할 house)도 `ownershipRatio`가 빠진 본문에서 물건 전체와 견준다 — 지분 분할 · 토지와 함께 양도", async () => {
    const strip = ({ ownershipRatio: _r, ...b }: any) => b;
    const run = async (body: any) => {
      const s = await postTransfer(body);
      expect(s.status).toBe(200);
      const a = s.json.data.aggregated;
      return [a.properties.map(reasons), mixedOf(a.warnings).length, a.totalTax];
    };
    const b: any = (await runSingle(split("560000000"))).body;
    // 고치기 전 두 카드 모두 배제 · 고지 0건 · 120,682,900 — 카드 양도가액 5.4억 · 3.6억과 견줬다
    expect(await run({ ...strip(b), companionAssets: b.companionAssets.map(strip) })).toEqual([[[], []], 2, 311_029_150]);
    const land = {
      assetKind: "land", landNature: "standalone", acquisitionDate: "2010-01-10", actualSalePrice: "500000000", fixedAcquisitionPrice: "200000000", addressJibun: "토지",
      regionCode: "4711010100",
    };
    const c = addAsset(share("500000000", "50", { ownershipRemainderThirdParty: "yes" }), land);
    const cb: any = (await runSingle(Object.assign(c, { contractTotalPrice: "950000000", assetSplitMode: "companion" }))).body;
    expect(await run(cb)).toEqual([[[], []], 1, 209_608_900]);
    expect(await run(strip(cb))).toEqual([[[], []], 1, 209_608_900]); // 고치기 전 첫 카드 배제 · 137,779,865
  });
});

describe("SR1225-60 — 1세대1주택 단위(주택 카드 9억 + 배율 이내 부수토지 카드 1억, 실제 가액 방식) · 보상액은 주택 카드 자신의 양도가액과 견준다", () => {
  // 합산 엔진은 단위 카드의 `totalPropertyTransferPrice`를 12억 판정용 합계액(10억)으로 덮는다(`applyOneHouseUnitPrice`) — 보상 비교는 그 값을 읽지 않는다.
  const comp = (cash?: string): any =>
    cash ? { transferCause: "public_expropriation", expropriationNoticeDate: "2025-01-02", reductions: [red77(cash, "2025-01-02")] } : {};
  const HOUSE_LAND = {
    buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential", isUrbanArea: true, areaScenario: "same", acquisitionArea: "200", transferArea: "200",
  };
  const landCard = (cash?: string, over: any = {}) => ({
    assetKind: "land", landNature: "appurtenant", acquisitionDate: "2014-05-10", actualSalePrice: "100000000", fixedAcquisitionPrice: "50000000", addressJibun: "토지",
    regionCode: GANGNAM, areaScenario: "same", acquisitionArea: "50", transferArea: "50", ...comp(cash), ...over,
  });
  const unitForm = (house: string, land?: string, houseOver: any = {}, landOver: any = {}) =>
    addAsset(expropriated("2026-06-10", "2025-01-02", TWO_MORE, { ...HOUSE_LAND, ...comp(house), ...houseOver }), landCard(land, landOver));
  const mixedOf = (a: any): string[] => a.warnings.filter((x: string) => x.includes("보상이 섞인 주택"));
  const run = async (f: any) => {
    expect(gate(f)).toBeNull();
    const s: any = await runSingle(f);
    expect(s.status).toBe(200);
    return s.json.data.aggregated;
  };

  it.each<[string, string | undefined, any, number]>([
    ["부수토지 카드에도 §77 1억", "100000000", {}, 135_350_900], // 고치기 전 345,720,900
    ["부수토지 카드에 §77 없음", undefined, {}, 136_968_699], // 고치기 전 349,916,958
    ["부수토지 200㎡ — 배율 초과분이 갈라져도 같다", "100000000", { acquisitionArea: "200", transferArea: "200" }, 135_350_900], // 고치기 전 331,718,750
  ])("주택 카드 보상액 9억(= 주택 양도가액 전액) → 5호 배제 · 혼합 고지 없음 — %s", async (_l, land, landOver, total) => {
    const a = await run(unitForm("900000000", land, {}, landOver));
    expect(reasons(a.properties[0])).toEqual(["tax_special_exemption"]);
    expect(mixedOf(a)).toEqual([]);
    expect(a.totalTax).toBe(total);
  });

  it("짝: 주택 카드 보상액 5억(< 9억)이면 중과 그대로 + 확인 필요 1건", async () => {
    const a = await run(unitForm("500000000", "100000000"));
    expect(reasons(a.properties[0])).toEqual([]);
    expect(mixedOf(a)).toHaveLength(1);
    expect(a.totalTax).toBe(345_720_900);
  });

  /** 토지를 첫 자산으로 넣은 역방향 단위 — 화면은 ⑧이 막아 본문으로만 닿는다. 주택 카드 정착면적은 본문에 싣는다. */
  const runReverse = async (house: string, land?: string) => {
    const f = unitForm(house, land);
    f.assets.reverse();
    const body: any = (await runSingle(f)).body;
    body.companionAssets = body.companionAssets.map((c: any) => ({ ...c, buildingFootprintArea: 100, isUrbanArea: true, appurtenantLandZone: "metropolitan_residential" }));
    const res = await postTransfer(body);
    expect(res.status).toBe(200);
    return res.json.data.aggregated;
  };
  it.each<[string, string, string | undefined, string[], number, number]>([
    ["보상액 9억 · 토지 §77 1억 → 배제", "900000000", "100000000", ["tax_special_exemption"], 0, 135_350_900], // 고치기 전 345,720,900
    ["보상액 9억 · 토지 §77 없음 → 배제", "900000000", undefined, ["tax_special_exemption"], 0, 136_968_699], // 고치기 전 349,916,958
    ["짝: 보상액 5억 → 중과 그대로 + 확인 필요", "500000000", "100000000", [], 1, 345_720_900],
  ])("역방향(첫 자산 = 부수토지) — 주택 먼저 순서와 같은 세액 · %s", async (_l, house, land, expected, notices, total) => {
    const a = await runReverse(house, land);
    expect(reasons(a.properties[1])).toEqual(expected);
    expect(mixedOf(a)).toHaveLength(notices);
    expect(a.totalTax).toBe(total);
  });

  it("지분 50% 주택 카드 + 부수토지 카드 — 단위를 만들지 않으므로 보상액은 물건 전체 9억과 견준다(5억 중과 · 9억 배제)", async () => {
    const make = (cash: string) => {
      const f = unitForm(cash, "100000000", { ownershipNumerator: "50", ownershipDenominator: "100", ownershipRemainderThirdParty: "yes" });
      return Object.assign(f, { contractTotalPrice: "550000000", assetSplitMode: "companion" });
    };
    const short = await run(make("500000000")); // 지분 양도가액 4.5억보다 크지만 물건 전체 9억보다 적다
    const full = await run(make("900000000"));
    expect([reasons(short.properties[0]), mixedOf(short).length, short.totalTax]).toEqual([[], 1, 147_452_000]);
    expect([reasons(full.properties[0]), mixedOf(full).length, full.totalTax]).toEqual([["tax_special_exemption"], 0, 63_448_750]);
  });
});

describe("SR1225-60 — 겸용주택(주택 200㎡ · 상가 100㎡, 20억 환산, 3주택 2026-06-10)", () => {
  const other = (id: string): any => ({ ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2016-03-01", officialPrice: "900000000", region: "capital", regionCode: "1165010100" });
  const mixed = (reductions: any[]): any =>
    withIdentityHousingBuildingStdOnForm({
      ...createDefaultTransferFormData(), transferDate: "2026-06-10", filingDate: "", contractTotalPrice: "2000000000", isOneHousehold: true, isRegulatedArea: true, isRegulatedAreaTouched: true,
      wasRegulatedAtAcquisition: false, wasRegulatedAtAcquisitionTouched: true, householdHousingCount: "3", houses: [other("h1"), other("h2")], presaleRights: [],
      householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual",
      assets: [{
        ...makeDefaultAsset(1), acquisitionCause: "purchase", acquisitionDate: "2014-03-15", regionCode: "1168010600", residenceInputMode: "direct", residencePeriods: [],
        residencePeriodMonthsAsset: "0", surchargeReliefHouse: "no", assetKind: "housing", isMixedUseHouse: true, addressJibun: "서울특별시 강남구 역삼동 1-1",
        useEstimatedAcquisition: true, fixedAcquisitionPrice: "", housingCompensationTotal: "900000000", housingCompensationBasisTotal: "800000000",
        mixedCommercialLandCompensationTotal: "400000000", mixedCommercialLandCompensationBasisTotal: "320000000", residentialFloorArea: "200", nonResidentialFloorArea: "100",
        buildingFootprintArea: "150", mixedUseTotalLandArea: "380", mixedResidentialLandAreaOverride: "220", mixedCommercialLandAreaOverride: "160",
        mixedZoneType: "general_residential", mixedIsMetropolitanArea: true, mixedTransferHousingPrice: "800000000", mixedTransferCommercialBuildingPrice: "100000000",
        mixedTransferLandPricePerSqm: "2000000", mixedAcqHousingPrice: "400000000", mixedAcqCommercialBuildingPrice: "60000000", mixedAcqLandPricePerSqm: "1000000",
        actualSalePrice: "2000000000", transferCause: "public_expropriation", expropriationNoticeDate: "2025-01-02", reductions,
      }],
    } as any);

  it("C3-60h 5호로 빠지고, 세액감면이라 「차감은 반영하지 않으므로」 문장은 붙이지 않는다", async () => {
    const r = await single(mixed([red77("2000000000", "2025-01-02")]));
    expect(r.total.totalPayable).toBe(261_553_691); // 고치기 전 481,142,816
    expect(r.total.reductionAmount).toBe(40_656_013);
    const notice = r.warnings.filter((w: string) => w.startsWith("다주택 중과 배제를 반영했습니다"));
    expect(notice).toHaveLength(1);
    expect(notice[0]).toContain("조특법 §77");
    expect(notice[0]).not.toContain("차감은 반영하지 않으므로");
  });

  it("중과 배제 사유 문구가 단건과 같다 — 자동 판정이면 「요건 판정으로 적용」, 선언했으면 「선언으로 적용」", async () => {
    const f = mixed([red77("2000000000", "2025-01-02")]);
    const auto = await single(f);
    expect(auto.multiHouseSurcharge.exclusionReasons.map((x: any) => x.detail)).toEqual([
      (await single(expropriated("2026-06-10", "2025-01-02"))).multiHouseSurchargeDetail.exclusionReasons[0].detail,
    ]);
    expect(auto.multiHouseSurcharge.exclusionReasons[0].detail).toContain("입력한 감면의 요건 판정으로 적용");
    const declared = await single({ ...f, sellingHouseExclusion: { isTaxSpecialExemption: true } });
    expect(declared.multiHouseSurcharge.exclusionReasons[0].detail).toContain("「조특법 감면주택」 선언으로 적용");
    expect(declared.total.totalPayable).toBe(auto.total.totalPayable);
  });

  it("C3-60m 주택분 보상액만 적어도(9억 < 양도가액 20억) 전액 §77이면 배제한다", async () => {
    const r = await single(mixed([red77("900000000", "2025-01-02")]));
    expect(r.multiHouseSurcharge.surchargeType).toBe("none");
    expect(r.total.totalPayable).toBe(261_553_691);
  });

  it("SR1225-142 겸용 — §77이 부적격인데 5호를 선언하면 단건과 같은 고지", async () => {
    const f = mixed([red77("2000000000", "2015-06-01")]);
    f.assets[0].expropriationNoticeDate = "2015-06-01";
    f.sellingHouseExclusion = { isTaxSpecialExemption: true };
    const r = await single(f);
    expect(r.multiHouseSurcharge.surchargeType).toBe("none");
    expect(r.warnings.filter((w: string) => w.includes("입력한 조특법 §77 감면은 요건을 충족하지 않아"))).toHaveLength(1);
  });

  it("C3-60m 함께 양도(실제 가액 방식) · 지분 분할 취득 안의 겸용도 카드 가액이 안분값이라 견주지 않는다 — 주택분 보상액 9억만 적어도 배제", async () => {
    const land = { assetKind: "land", landNature: "standalone", acquisitionDate: "2010-01-10", actualSalePrice: "500000000", fixedAcquisitionPrice: "200000000", addressJibun: "토지", regionCode: "4711010100" };
    const bundle = addAsset(mixed([red77("900000000", "2025-01-02")]), land);
    const split = mixed([red77("900000000", "2025-01-02")]);
    Object.assign(split.assets[0], { ownershipNumerator: "60", ownershipDenominator: "100" });
    split.assets.push({ ...split.assets[0], assetId: `${split.assets[0].assetId}-2`, ownershipNumerator: "40" });
    split.assetSplitMode = "fractional";
    const totals: number[] = [];
    for (const f of [bundle, split]) {
      expect(gate(f)).toBeNull();
      const a = ((await runSingle(f)) as any).json.data.aggregated;
      expect(a.warnings.some((w: string) => w.includes("보상이 섞인 주택"))).toBe(false);
      totals.push(a.totalTax);
    }
    expect(totals).toEqual([357_361_940, 261_553_693]); // 5호를 선언한 같은 입력과 같다(지분 분할은 단건 261,553,691 + 카드별 절사 2원)
  });

  it("대토보상이 섞이면 겸용도 중과 그대로 + 확인 필요", async () => {
    const r = await single(mixed([red77("1000000000", "2025-01-02"), RL_MIXED]));
    expect(r.multiHouseSurcharge.surchargeType).toBe("multi_house_3plus");
    expect(r.warnings.filter((w: string) => w.includes("보상이 섞인 주택"))).toHaveLength(1);
  });
});

describe("SR1225-142 · SR1225-128 — 「조특법 감면주택(5호)」 자기 선언 고지(세액은 그대로)", () => {
  const DECLARED = { sellingHouseExclusion: { isTaxSpecialExemption: true } };
  const declaredNotices = (r: any) => allWarnings(r).filter((w) => w.startsWith("양도 주택을 「조특법 감면주택」으로 선언해"));

  it("C3-142 §77이 부적격(취득 2023-01-09 > 고시 2024-05-20 − 2년)인데 5호를 선언 — 177,166,000 그대로 + §77 부적격 고지", async () => {
    const f = mk("2023-01-09", "2026-08-12", [row("b", "2011-02-14")], { ...DECLARED }, {
      transferCause: "public_expropriation", expropriationNoticeDate: "2024-05-20", reductions: [red77("900000000", "2024-05-20")],
    });
    const r = await single(f);
    expect(r.totalTax).toBe(177_166_000);
    expect(reasons(r)).toEqual(["tax_special_exemption"]);
    expect(declaredNotices(r)).toHaveLength(1);
    expect(declaredNotices(r)[0]).toContain("입력한 조특법 §77 감면은 요건을 충족하지 않아 적용되지 않습니다");
    expect(declaredNotices(r)[0]).toContain("다른 조문(조세특례제한법 §98의2·§99 등)"); // 이미 부적격인 §77은 예시에서 뺀다
  });

  it("C3-128 2021-02-10 양도 · 감면 입력 없이 5호 선언 — 164,560,000 그대로 + §77 시행 시점 고지", async () => {
    const r = await single(mk("2014-05-10", "2021-02-10", TWO_MORE, { ...DECLARED }));
    expect(r.totalTax).toBe(164_560_000);
    expect(declaredNotices(r)).toHaveLength(1);
    expect(declaredNotices(r)[0]).toContain("2021.2.17. 이후 양도분부터");
  });

  it("C3-128 짝 — 2021-02-17 양도면 같은 선언에 고지가 없다", async () => {
    const r = await single(mk("2014-05-10", "2021-02-17", TWO_MORE, { ...DECLARED }));
    expect(reasons(r)).toEqual(["tax_special_exemption"]);
    expect(declaredNotices(r)).toEqual([]);
  });

  it("혼합 보상 + 선언 — 배제는 선언대로 두고 혼합 보상 고지(부적격 문장 아님)", async () => {
    const r = await single(expropriated("2026-06-10", "2025-01-02", TWO_MORE, { reductions: [red77("500000000", "2025-01-02"), RL] }, DECLARED));
    expect(reasons(r)).toEqual(["tax_special_exemption"]);
    expect(declaredNotices(r)).toHaveLength(1);
    expect(declaredNotices(r)[0]).toContain("보상이 섞인 주택");
    expect(declaredNotices(r)[0]).not.toContain("요건을 충족하지 않아");
  });

  it("전액 §77 + 선언 — 엔진 판정과 선언이 같아 고지가 없다", async () => {
    const r = await single(expropriated("2026-06-10", "2025-01-02", TWO_MORE, {}, DECLARED));
    expect(r.totalTax).toBe(120_682_900);
    expect(declaredNotices(r)).toEqual([]);
  });
});

describe("SR1225-60 — 완공 아파트(재개발) 엔진 경로 · 명부 없는 2주택", () => {
  const red = (cash: number) => ({ type: "public_expropriation", cashCompensation: cash, bondCompensation: 0, businessApprovalDate: new Date("2025-01-02") });
  const apt = (reductions: unknown[], over: any = {}) =>
    calculateTransferTax(
      baseTransferInput({
        propertyType: "redevelopment_apt", transferDate: new Date("2026-06-10"), acquisitionDate: new Date("2005-05-10"), transferPrice: 1_000_000_000, acquisitionPrice: 100_000_000,
        householdHousingCount: 2, isRegulatedArea: true, isOneHousehold: true, residencePeriodMonths: 0, redevelopment: case44RedevelopmentInfo(), reductions, ...over,
      } as never),
      makeMockRates(),
    );
  const mixedNotices = (r: any) => (r.warnings ?? []).filter((w: string) => w.includes("보상이 섞인 주택"));

  it("전액 §77이면 중과가 없고, 보상액이 모자라면 중과 그대로 + 확인 필요", () => {
    const full = apt([red(1_000_000_000)]);
    expect([full.surchargeType, mixedNotices(full)]).toEqual([undefined, []]);
    const short = apt([red(500_000_000)]);
    expect(short.surchargeType).toBe("multi_house_2");
    expect(mixedNotices(short)).toHaveLength(1);
    expect(mixedNotices(apt([red(500_000_000)], { isRegulatedArea: false }))).toEqual([]);
  });
});

describe("SR1225-60 — 5호 해당 상태 술어(`expropriation5hoStatus`)", () => {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const row77 = (over: any = {}): any => ({ type: "public_expropriation", cashCompensation: 900_000_000, bondCompensation: 0, businessApprovalDate: d("2025-01-02"), ...over });
  const ctx = (over: any = {}) => ({ transferDate: d("2026-06-10"), acquisitionDates: [d("2014-05-10")], enteredTransferPrice: 900_000_000, ...over });
  it.each<[string, any[] | undefined, any, string]>([
    ["§77 입력 없음", [], ctx(), "none"],
    ["전액 §77", [row77()], ctx(), "full"],
    ["현금 + 채권 = 양도가액", [row77({ cashCompensation: 400_000_000, bondCompensation: 500_000_000 })], ctx(), "full"],
    ["2021-02-16 양도", [row77({ businessApprovalDate: d("2019-01-02") })], ctx({ transferDate: d("2021-02-16") }), "before_effective"],
    ["2021-02-17 양도", [row77({ businessApprovalDate: d("2019-01-02") })], ctx({ transferDate: d("2021-02-17") }), "full"],
    ["기준일(고시일 − 2년) 당일 취득", [row77()], ctx({ acquisitionDates: [d("2023-01-02")] }), "full"],
    ["기준일 다음 날 취득", [row77()], ctx({ acquisitionDates: [d("2023-01-03")] }), "ineligible"],
    ["미등기", [row77()], ctx({ isUnregistered: true }), "ineligible"],
    ["보상액 0", [row77({ cashCompensation: 0 })], ctx(), "ineligible"],
    ["일몰 당일(2028-12-31) 양도", [row77()], ctx({ transferDate: d("2028-12-31") }), "full"],
    ["일몰 뒤 양도", [row77()], ctx({ transferDate: d("2029-01-01") }), "ineligible"],
    ["따로 취득한 토지만 늦게 취득", [row77()], ctx({ acquisitionDates: [d("2014-05-10"), d("2024-01-02")] }), "mixed"],
    ["토지·건물 둘 다 늦게 취득", [row77()], ctx({ acquisitionDates: [d("2024-05-10"), d("2024-01-02")] }), "ineligible"],
    ["대토보상과 함께", [row77(), { type: "replacement_land_comp" }], ctx(), "mixed"],
    ["대토보상을 고른 계산", [row77(), { type: "replacement_land_comp", choice: "only" }], ctx(), "mixed"],
    ["다른 감면을 고른 계산(§127⑦)", [row77(), { type: "self_farming", choice: "only" }], ctx(), "none"],
    ["보상 합계 < 입력 양도가액", [row77({ cashCompensation: 899_999_999 })], ctx(), "mixed"],
    ["안분 양도가액이면 견주지 않는다", [row77({ cashCompensation: 1_000 })], ctx({ enteredTransferPrice: undefined }), "full"],
  ])("%s", (_l, reductions, c, expected) => {
    expect(expropriation5hoStatus(reductions as never, c)).toBe(expected);
  });
});
