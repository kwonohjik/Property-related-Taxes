/**
 * anchor(엔진·④·⑧·⑫·⑭) — 일반 주택 3-시점 환산의 §164⑦ 산식 괄호 단서(§164⑧ 준용) 가액 계산 (2단계).
 * 계획서: docs/00-pm/sec164-7-proviso-164-8-calc.plan.md
 *
 * 기준값: 합계 122,190,400(1,400,000 × 83.2 + 5,710,400) 두 시점 같음 · 전기 1,200,000 / 5,710,400 / 12월
 *   → 전기합계 105,550,400 · 분모 123,577,066 · 환산 개별주택가격 85,034,988 (비율 1이면 86,000,000)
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
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { computeConvertedHousingPrice } from "@/lib/calc/phd-converted-housing-price";
import { phdPriorBasisOf } from "@/lib/calc/phd-same-sum";
import { resolvePhdProviso } from "@/lib/calc/phd-same-sum";
import { isBuildingStdSnapshotApplicable } from "@/lib/calc/building-std-snapshot-applicability";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { migrateAsset } from "@/lib/stores/calc-wizard-asset-migrate";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { calcPreHousingDisclosureGain } from "@/lib/tax-engine/transfer-tax-pre-housing-disclosure";
import type { PreHousingDisclosureInput } from "@/lib/tax-engine/types/transfer.types";
import type { PreHousingDisclosureResult } from "@/lib/tax-engine/types/transfer.types";
import { buildMultiBody, postMulti, runSingle } from "./_helpers/single-multi-route-parity";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

type O = Record<string, unknown>;
const D = (s: string) => new Date(`${s}T00:00:00.000Z`);

const ENGINE: PreHousingDisclosureInput = {
  firstDisclosureDate: D("2005-04-30"), firstDisclosureHousingPrice: 86_000_000, landArea: 83.2,
  landPricePerSqmAtAcquisition: 1_400_000, buildingStdPriceAtAcquisition: 5_710_400,
  landPricePerSqmAtFirstDisclosure: 1_400_000, buildingStdPriceAtFirstDisclosure: 5_710_400,
  transferHousingPrice: 400_000_000, landPricePerSqmAtTransfer: 4_000_000, buildingStdPriceAtTransfer: 5_000_000,
};
const PRIOR = { priorLandPricePerSqm: 1_200_000, priorBuildingStdPrice: 5_710_400, stdPriceAdjustMonths: 12 };
const gain = (over: Partial<PreHousingDisclosureInput>) => calcPreHousingDisclosureGain(1_000_000_000, { ...ENGINE, ...over });

describe("엔진 — 최초공시 합계 대신 준용 분모", () => {
  it("E-1 전기 자료가 있으면 85,034,988 + 내역 echo · 토지·건물 안분 합은 총액 그대로", () => {
    const r = gain({ acquisitionDate: D("2005-04-09"), ...PRIOR });
    expect(r.estimatedHousingPriceAtAcquisition).toBe(85_034_988);
    expect(r.sec164_8).toMatchObject({ denominator: 123_577_066, holdingMonths: 1, adjustMonths: 12, capApplied: false });
    expect(r.sec164_8!.priorSum).toBeCloseTo(105_550_400, 4);
    expect(r.landHousingAtAcquisition + r.buildingHousingAtAcquisition).toBe(85_034_988);
    expect(r.landAcquisitionPrice + r.buildingAcquisitionPrice).toBe(r.totalEstimatedAcquisitionPrice);
  });
  it("E-2 필요한데 전기 자료가 없으면 비율 1로 계산하지 않고 막는다", () => {
    expect(() => gain({ acquisitionDate: D("2005-04-09") })).toThrow(/전기/);
  });
  it("E-3 취득일을 넘기지 않는 호출(겸용주택·감면·상속)은 종전 그대로", () => {
    const r = gain(PRIOR);
    expect(r.estimatedHousingPriceAtAcquisition).toBe(86_000_000);
    expect(r.sec164_8).toBeUndefined();
  });
  it("E-4 규칙 §80①2호(취득 다음 연도 말일 뒤 최초공시)·합계 다름·최초공시일 이후 취득 → 준용하지 않는다", () => {
    expect(gain({ acquisitionDate: D("2003-12-31") }).estimatedHousingPriceAtAcquisition).toBe(86_000_000);
    expect(gain({ acquisitionDate: D("2005-04-09"), buildingStdPriceAtFirstDisclosure: 5_710_401 }).sec164_8).toBeUndefined();
    expect(gain({ acquisitionDate: D("2005-04-30") }).sec164_8).toBeUndefined();
  });
  it("E-5 보유월수 ÷ 조정월수는 100%까지 — 2004-01-10 취득(16월) → 분모 138,830,400", () => {
    const r = gain({ acquisitionDate: D("2004-01-10"), ...PRIOR });
    expect(r.sec164_8).toMatchObject({ holdingMonths: 16, capApplied: true, denominator: 138_830_400 });
  });
  it("E-6 의제취득일(1985.1.1.) 전 취득은 1985년 취득으로 판정한다", () => {
    const first = { firstDisclosureDate: D("1986-06-01") };
    const deemed = gain({ ...first, acquisitionDate: D("1980-03-01"), ...PRIOR });
    const at1985 = gain({ ...first, acquisitionDate: D("1985-01-01"), ...PRIOR });
    expect(deemed.sec164_8).toBeDefined();
    expect(deemed.sec164_8).toEqual(at1985.sec164_8);
  });
});

// ── 폼 → ⑧ → ④ → ⑫ → ⑭ → 엔진 ──
const PHD_FORM: Partial<AssetForm> = {
  usePreHousingDisclosure: true, phdHousingType: "individual", phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "86000000",
  phdLandPricePerSqmAtAcq: "1400000", phdBuildingStdPriceAtAcq: "5710400", phdLandPricePerSqmAtFirst: "1400000", phdBuildingStdPriceAtFirst: "5710400",
  phdTransferHousingPrice: "400000000", phdLandPricePerSqmAtTransfer: "4000000", phdBuildingStdPriceAtTransfer: "5000000",
};
const PRIOR_FORM: Partial<AssetForm> = { phdPriorLandPricePerSqm: "1200000", phdPriorBuildingStdPrice: "5710400", phdAdjustMonths: "12" };
const OTHER_APT = {
  id: "h1", region: "capital", acquisitionOrigin: "general", acquisitionDate: "2021-02-16", officialPrice: "300000000",
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, acquisitionPrice: "",
  exclusiveArea: "", isUnsoldNewHouse: false, completionDate: "", isSpouseOwned: false, isCoInherited: false,
  decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true, isRankingDisqualifiedInheritedHouse: false,
};
const CARRYOVER = {
  giftRegistryDate: "2021-06-01", donorAcquisitionDate: "2005-04-09", donorAcquisitionCause: "purchase",
  useEstimatedAcquisition: true, estimationMode: "phd",
  donorStandardPriceAtAcquisition: "", donorStandardPriceAtTransfer: "", donorAcquisitionPrice: "", partEstimated: false,
  giftTaxAmount: "0", giftTaxCalculated: "", giftTaxBase: "", donorCapitalExpenditure: "", giftDateValuation: "900,000,000",
  donorRelation: "spouse", donorDeceased: false, spouseGiftOneHouseAtGiftDate: false, donorSameHousehold: "no",
  donorHouseholdHoldingStartDate: "", donorPriorHouseholdResidenceMonths: "",
  donorBuilt: false, donorBuiltType: "", donorBuiltDate: "", donorBuiltExtensionArea: "", donorBuiltExtensionStdPrice: "",
  donorBuiltLandPricePerSqm: "", donorBuiltLandArea: "", donorBuiltBuildingStdAtAcq: "",
  exclusionDeclared: { expropriationWithin2Years: false, legacyOneHouseExemptionDeclared: false, isFamilyBusinessInheritedAsset: false },
};
const asset = (over: O = {}, prior = false): AssetForm => {
  const a = {
    ...makeDefaultAsset(1), assetKind: "housing", addressJibun: "서울특별시 용산구 보광동 1", acquisitionCause: "purchase",
    acquisitionDate: "2005-04-09", useEstimatedAcquisition: true, isAppraisalAcquisition: false, actualSalePrice: "1000000000",
    acquisitionArea: "83.2", transferArea: "83.2", residenceInputMode: "interval", residencePeriods: [{ moveInDate: "2005-04-09", moveOutDate: "2026-02-16" }],
    ...PHD_FORM, ...over,
  } as unknown as AssetForm;
  return prior ? { ...a, ...PRIOR_FORM, phdPriorBasis: phdPriorBasisOf(a) } : a;
};
const TD = "2026-02-16";
const form = (a: AssetForm): TransferFormData =>
  ({
    ...createDefaultTransferFormData(), assets: [a], transferDate: TD, filingDate: "2026-04-30", contractTotalPrice: "1000000000",
    isOneHousehold: true, householdHousingCount: "2", householdNoPresaleRightsConfirmed: true, houses: [OTHER_APT],
  }) as unknown as TransferFormData;
const carryoverAsset = (prior: boolean, over: O = {}) =>
  asset(
    { acquisitionCause: "carryover_gift", acquisitionDate: "2021-06-01", useEstimatedAcquisition: false, usePreHousingDisclosure: false, residencePeriods: [{ moveInDate: "2021-06-01", moveOutDate: "2026-02-16" }], carryover: CARRYOVER, ...over },
    prior,
  );
const provisoIssues = (a: AssetForm) => collectStepIssues(0, form(a)).filter((i) => i.field === "phdPriorLandPricePerSqm");

describe.each([
  ["일반 주택", asset],
  ["이월과세(증여자 취득일)", (over: O = {}, prior = false) => carryoverAsset(prior, over)],
] as const)("%s — 폼에서 결과까지", (_l, make) => {
  it("F-1 전기 자료가 없으면 ⑧이 막고 버튼을 안내한다 / 있으면 통과", () => {
    const issues = provisoIssues(make());
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toMatch(/§164⑦ 산식 괄호 단서에 따라 §164⑧을 준용.*「§164⑧ 준용 가액 계산」 버튼/);
    expect(collectStepIssues(0, form(make({}, true)))).toEqual([]);
  });
  it("F-2 단건 = 다건 · 결과에 준용 내역이 남는다", async () => {
    const f = form(make({}, true));
    const s = await runSingle(f);
    expect(s.status, JSON.stringify(s.json).slice(0, 400)).toBe(200);
    const detail = s.r.preHousingDisclosureDetail as PreHousingDisclosureResult;
    expect(detail.estimatedHousingPriceAtAcquisition).toBe(85_034_988);
    expect(detail.sec164_8?.denominator).toBe(123_577_066);
    // 이월과세 적용 시나리오 카드의 취득가액도 같은 준용 가액에서 나온다(증여자 취득일 — 별도 호출)
    const scenarioA = (s.r.carryoverTaxationDetail as { scenarioA: { acquisitionPrice: number } } | undefined)?.scenarioA;
    if (_l !== "일반 주택") expect(scenarioA?.acquisitionPrice).toBe(detail.totalEstimatedAcquisitionPrice);
    const body = await buildMultiBody([f]);
    const sent = (body.properties as O[])[0].preHousingDisclosure as O;
    expect(sent).toMatchObject(PRIOR);
    expect(sent).not.toHaveProperty("phdPriorBasis");
    const m = await postMulti(body);
    expect(m.status, JSON.stringify(m.json).slice(0, 400)).toBe(200);
    expect(m.totalTax).toBe(s.totalTax);
    expect(((m.props[0] as O).preHousingDisclosureDetail as O).sec164_8).toEqual(JSON.parse(JSON.stringify(detail.sec164_8)));
  });
  it("F-3 화면을 거치지 않은 요청도 전기 자료가 없으면 ⑫가 막는다", async () => {
    const body = await buildMultiBody([form(make({}, true))]);
    const phd = (body.properties as O[])[0].preHousingDisclosure as O;
    delete phd.priorLandPricePerSqm;
    const m = await postMulti(body);
    expect(m.status).toBe(400);
    // 엔진 오류가 아니라 서버 입력 검사가 막는다 — 고칠 칸을 가리킨다
    expect(JSON.stringify(m.json)).toMatch(/preHousingDisclosure\.priorLandPricePerSqm.*전기/);
  });
  it("F-4 적용 뒤 최초공시일·지번이 바뀌면 전기 자료를 쓰지 않는다", () => {
    const a = make({}, true);
    expect(provisoIssues({ ...a, phdFirstDisclosureDate: "2005-04-29" })).toHaveLength(1);
    expect(provisoIssues({ ...a, addressJibun: "다른 지번" })).toHaveLength(1);
  });
});

describe("경계", () => {
  it("B-1 토지·건물 취득일이 다르면 전기 자료가 있어도 막는다 — 직접 입력 안내", () => {
    const a = asset({ hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2004-03-02" }, true);
    expect(resolvePhdProviso(a, TD).kind).toBe("separate_dates");
    expect(provisoIssues(a)[0].message).toMatch(/취득일이 달라 준용 가액을 계산하지 않습니다.*3-시점 환산\(§164⑦\)을 끄고.*직접 입력/);
  });
  it("B-2 이월과세의 토지 취득일은 증여 등기일과 비교한다 — 화면 사본(취득일=증여자 취득일)과 원본의 판정이 같다", () => {
    const same = carryoverAsset(true, { hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2021-06-01" });
    const view = { ...same, acquisitionDate: "2005-04-09" };
    expect(resolvePhdProviso(same, TD).kind).toBe("applied");
    expect(resolvePhdProviso(view, TD).kind).toBe("applied");
    expect(phdPriorBasisOf(view)).toBe(phdPriorBasisOf(same));
  });
  it("B-2b 매매에서 이월과세로 바꾼 뒤 남은 옛 취득일·토글이 토지 취득일로 나가지 않는다", async () => {
    const a = carryoverAsset(true, { acquisitionDate: "2003-03-01", usePreHousingDisclosure: true, useEstimatedAcquisition: true });
    expect(collectStepIssues(0, form(a))).toEqual([]);
    const s = await runSingle(form(a));
    expect(s.status, JSON.stringify(s.json).slice(0, 400)).toBe(200);
    expect((s.r.preHousingDisclosureDetail as PreHousingDisclosureResult).estimatedHousingPriceAtAcquisition).toBe(85_034_988);
  });
  it("B-3 합계가 달라지면 남은 전기 자료를 보내지 않는다", async () => {
    const f = form(asset({ phdBuildingStdPriceAtFirst: "5800000" }, true));
    const body = await buildMultiBody([f]);
    expect((body.properties as O[])[0].preHousingDisclosure).not.toHaveProperty("priorLandPricePerSqm");
  });
  it("B-4 전기 건물 기준시가 0은 자료, 빈칸은 미입력 · 조정월수를 비우면 12로 대신하지 않는다", () => {
    const a = asset({}, true);
    expect(resolvePhdProviso({ ...a, phdPriorBuildingStdPrice: "0" }, TD).kind).toBe("applied");
    expect(resolvePhdProviso({ ...a, phdPriorBuildingStdPrice: "" }, TD).kind).toBe("needs_input");
    expect(resolvePhdProviso({ ...a, phdAdjustMonths: "" }, TD).kind).toBe("needs_input");
  });
  it("B-5 날짜를 고쳐 치는 도중 값에도 던지지 않는다", () => {
    for (const d of ["2005-04-00", "2005-00-09", "0002-04-09", ""]) {
      expect(() => resolvePhdProviso(asset({ acquisitionDate: d }), TD)).not.toThrow();
      expect(() => resolvePhdProviso(asset({ phdFirstDisclosureDate: d }), TD)).not.toThrow();
    }
  });
  it("B-6 겸용주택은 이 판정을 타지 않는다", () => {
    expect(resolvePhdProviso(asset({ isMixedUseHouse: true }), TD).kind).toBe("not_applicable");
  });
  it("B-7 계산 보조 — 전기 자료가 있으면 준용 가액을 채운다 / 없으면 값을 만들지 않는다", () => {
    const est = { useEstimatedAcquisition: false, isAppraisalAcquisition: true, usePreHousingDisclosure: false };
    expect(computeConvertedHousingPrice(asset(est, true), TD)).toMatchObject({ ok: true, value: 85_034_988, provisoDenominator: 123_577_066 });
    expect(computeConvertedHousingPrice(asset(est), TD)).toMatchObject({ ok: false, blocked: "same_sum" });
  });
  it("B-8 새 칸이 없던 저장값도 빈칸으로 열린다", () => {
    const old = { ...asset() } as unknown as O;
    for (const k of ["phdPriorLandPricePerSqm", "phdPriorBuildingStdPrice", "phdAdjustMonths", "phdPriorBasis"]) delete old[k];
    expect(migrateAsset(old as never)).toMatchObject({ phdPriorLandPricePerSqm: "", phdPriorBuildingStdPrice: "", phdAdjustMonths: "", phdPriorBasis: "" });
  });
  it("B-9 전기 건물 기준시가 계산서는 준용이 적용되는 동안만 인쇄한다", () => {
    const a = asset({}, true);
    const key = `bsp-${a.assetId}-phd-prior-acq`;
    const on = (x: AssetForm) => isBuildingStdSnapshotApplicable(key, { assets: [x] });
    expect(on(a)).toBe(true);
    expect(on({ ...a, phdBuildingStdPriceAtFirst: "5800000" })).toBe(false);
    expect(on({ ...a, usePreHousingDisclosure: false })).toBe(false);
    expect(on({ ...a, usePreHousingDisclosure: false, phdLandPricePerSqmAtAcq: "" })).toBe(false);
    expect(on(carryoverAsset(true))).toBe(true);
  });
});
