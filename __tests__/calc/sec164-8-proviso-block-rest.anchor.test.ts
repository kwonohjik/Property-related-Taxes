/**
 * anchor(⑧·엔진) — §164⑦ 산식 괄호 단서(§164⑧ 준용) 차단: 겸용주택 · 감면 8개 조문 · 상속·증여 주택 (3단계).
 * 계획서: docs/00-pm/sec164-7-proviso-164-8-calc.plan.md — 이 세 경로는 전기 자료를 받지 않으므로 계산하지 않고 막는다(Q-3 (a)).
 *
 * 겸용·상속은 ⑧ 판정과 엔진 판정을 같은 폼으로 대조한다(⑧을 건너뛰고 보낸 요청도 막혀야 한다).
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
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { buildInheritedAcquisitionPayload } from "@/lib/calc/transfer-tax-api-inheritance";
import { buildInheritedHouseValuationPayload } from "@/lib/calc/transfer-tax-api-inheritance";
import { inheritedHouseProvisoMessage } from "@/lib/calc/inherited-house-same-sum";
import { mixedPhdProvisoMessage } from "@/lib/calc/mixed-use-phd-same-sum";
import { reductionPhdInputOf } from "@/lib/calc/reduction-phd-same-sum";
import { reductionPhdProvisoIssue } from "@/lib/calc/reduction-phd-same-sum";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { getReductionDefault } from "@/components/calc/transfer/UnifiedReductionPanel-defaults";
import type { TransferReductionId } from "@/lib/tax-engine/transfer-reductions";
import { runSingle } from "./_helpers/single-multi-route-parity";
import { REDUCTION_FIELD_JUMP_CASES } from "../../e2e/_helpers/validation-field-jump-cases-reduction";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

type O = Record<string, unknown>;
const SAME = /취득당시 기준시가 합계와 최초공시 당시 기준시가 합계가 같습니다/;
const TD = "2024-03-01";
const form = (a: AssetForm, over: O = {}): TransferFormData =>
  ({
    ...createDefaultTransferFormData(), assets: [a], transferDate: TD, filingDate: "2024-05-31", contractTotalPrice: "1500000000",
    isOneHousehold: true, householdHousingCount: "1", householdNoPresaleRightsConfirmed: true, ...over,
  }) as unknown as TransferFormData;
const sameSumIssues = (a: AssetForm, step = 0) => collectStepIssues(step, form(a)).filter((i) => SAME.test(i.message));
/** ⑧을 거치지 않고 보낸 요청의 응답 — 엔진이 막았는가 */
const engineBlocks = async (a: AssetForm) => {
  const r = await runSingle(form(a));
  const text = JSON.stringify(r.json);
  if (r.status !== 200) expect(text).toMatch(SAME);
  return r.status !== 200;
};

// ── A. 겸용주택 ─────────────────────────────────────────────────────────────
const mixed = (over: O = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2005-04-09", isMixedUseHouse: true,
    addressJibun: "서울특별시 용산구 보광동 1", actualSalePrice: "1500000000",
    residentialFloorArea: "100", nonResidentialFloorArea: "100", mixedUseTotalLandArea: "200", buildingFootprintArea: "100",
    mixedTransferHousingPrice: "600000000", mixedTransferLandPricePerSqm: "5000000", mixedTransferCommercialBuildingPrice: "100000000",
    mixedTransferHousingBuildingStdPrice: "100000000", mixedAcqLandPricePerSqm: "1400000", mixedAcqCommercialBuildingPrice: "50000000",
    mixedIsMetropolitanArea: true, mixedBuildingUnit: "dong", mixedCommercialBaseArea: "99999",
    useEstimatedAcquisition: true, usePreHousingDisclosure: true, phdHousingType: "individual",
    phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "200000000",
    phdLandPricePerSqmAtAcq: "1400000", phdLandPricePerSqmAtFirst: "1400000",
    phdBuildingStdPriceAtAcq: "40000000", phdBuildingStdPriceAtFirst: "40000000", phdBuildingStdPriceAtTransfer: "100000000",
    ...over,
  }) as unknown as AssetForm;
const H2C = { hasPartialUsageChange: true, partialChangeDirection: "house_to_commercial" };
/** 최초공시 뒤 용도변경 — 두 시점 모두 건물 전체(4부분) */
const CASE_A = { ...H2C, partialChangeDate: "2012-01-01", phdCommercialBuildingStdPriceAtFirst: "50000000" };

describe("A. 겸용주택 3-시점 환산", () => {
  it.each<[string, O, boolean]>([
    ["취득과 최초공시가 같은 해 · 합계 같음", {}, true],
    ["취득이 최초공시 전년 · 합계 같음", { acquisitionDate: "2004-06-01" }, true],
    ["규칙 §80①2호(취득 다음 연도 말일 뒤 최초공시) — 비율 1이 정답", { acquisitionDate: "2003-12-31" }, false],
    ["주택건물 기준시가가 1원 다름", { phdBuildingStdPriceAtFirst: "40000001" }, false],
    ["공시지가가 다름", { phdLandPricePerSqmAtFirst: "1500000" }, false],
    ["Case A — 4부분 합계가 같음", CASE_A, true],
    ["Case A — 상가건물만 다름", { ...CASE_A, phdCommercialBuildingStdPriceAtFirst: "50000001" }, false],
    ["Case A — 주택건물 차이와 상가건물 차이가 상쇄되어 합계가 같음", { ...CASE_A, phdBuildingStdPriceAtFirst: "45000000", phdCommercialBuildingStdPriceAtFirst: "45000000" }, true],
  ])("%s → 차단 %s (⑧ = 엔진)", async (_n, over, blocked) => {
    const a = mixed(over);
    expect(sameSumIssues(a)).toHaveLength(blocked ? 1 : 0);
    expect(await engineBlocks(a)).toBe(blocked);
  });

  it("Case B(최초공시 전 용도변경) — 단가·건물이 같아도 취득시 면적이 달라 합계가 다르다 / 면적까지 맞춘 합계가 같으면 막는다", async () => {
    const caseB = { ...H2C, partialChangeDate: "2005-04-20" };
    const differentArea = mixed(caseB);
    expect(sameSumIssues(differentArea)).toHaveLength(0);
    expect(await engineBlocks(differentArea)).toBe(false);
    // 취득 200㎡ × 1,400,000 + 40,000,000 = 최초공시 100㎡ × 1,400,000 + 180,000,000
    const sameSum = mixed({ ...caseB, phdBuildingStdPriceAtFirst: "180000000" });
    expect(sameSumIssues(sameSum)).toHaveLength(1);
    expect(await engineBlocks(sameSum)).toBe(true);
  });

  it("환산을 끌 수 있으면 토글로 보내고 직접 입력을 안내한다 — 끄면 이 차단은 사라진다", () => {
    const [issue] = sameSumIssues(mixed());
    expect(issue.field).toBe("usePreHousingDisclosure");
    expect(issue.message).toContain("취득시 개별주택공시가격 칸에 준용해 산정한 가액을 직접 입력하세요");
    expect(sameSumIssues(mixed({ usePreHousingDisclosure: false, mixedAcqHousingPrice: "190000000" }))).toHaveLength(0);
  });

  it("2005.4.30. 전 상속은 환산을 끌 수 없으므로 토글 끄기 대신 준용 가액 칸으로 보낸다(계산은 mixed-163-9-direct-housing-price anchor)", () => {
    const [issue] = sameSumIssues(
      mixed({
        acquisitionCause: "inheritance", inheritanceStartDate: "2005-04-09", decedentAcquisitionDate: "1990-01-01", useEstimatedAcquisition: false,
        mixedHousingInheritedValueOverride: "100000000", mixedCommercialInheritedValueOverride: "100000000",
      }),
    );
    expect(issue.message).toContain("「취득당시 주택가액(§164⑧ 준용)」 칸에");
    expect(issue.message).not.toContain("끄고");
    expect(issue.field).toBe("mixedPhdProvisoHousingPrice");
  });

  it("날짜를 고쳐 치는 도중·빈칸이어도 던지지 않는다", () => {
    for (const d of ["", "2005-05-00"]) {
      expect(mixedPhdProvisoMessage(mixed({ acquisitionDate: d }), TD)).toBeNull();
      expect(mixedPhdProvisoMessage(mixed({ phdFirstDisclosureDate: d }), TD)).toBeNull();
    }
  });
});

// ── B. 감면 8개 조문 ────────────────────────────────────────────────────────
const phdValue = (over: O = {}) => ({
  firstDisclosurePrice: "200000000", landAreaSqm: "33.33", landPricePerSqmAtAcq: "1400000", landPricePerSqmAtFirst: "1400000",
  buildingStdAtAcq: "40000000", buildingStdAtFirst: "40000000", ...over,
});
describe("B. 감면 조문 환산 — 판정", () => {
  const issue = (over: O = {}, acq: string | undefined = "2005-04-09", first: string | undefined = "2005-04-30") =>
    reductionPhdProvisoIssue(reductionPhdInputOf(phdValue(over)), acq, first);
  it("합계가 같고 1호 구간이면 토글로 보낸다", () => {
    expect(issue()).toMatchObject({ prop: "phdMode", message: expect.stringMatching(SAME) });
  });
  it("2호 구간·합계 다름·최초공시일 이후 취득·칸이 덜 참 → 없음", () => {
    expect(issue({}, "2003-12-31")).toBeNull();
    expect(issue({ buildingStdAtFirst: "40000001" })).toBeNull();
    expect(issue({}, "2005-04-30")).toBeNull();
    expect(issue({ firstDisclosurePrice: "" })).toBeNull();
  });
  it("최초공시일이 비면 판정할 수 없어 날짜를 요구한다 — 합계가 다르면 요구하지 않는다", () => {
    expect(issue({}, "2005-04-09", "")).toMatchObject({ prop: "phdFirstDisclosureDate" });
    expect(issue({}, "2005-04-09", "2005-05-00")).toMatchObject({ prop: "phdFirstDisclosureDate" });
    expect(issue({ buildingStdAtFirst: "40000001" }, "2005-04-09", "")).toBeNull();
  });
  it("취득일이 없으면 판정하지 않는다", () => {
    expect(issue({}, "")).toBeNull();
  });
});

/** 조문별 최소 통과 입력은 이 파일에서 만들지 않는다 — ⑧ 연결은 E2E 점프 케이스(`validation-field-jump-cases-reduction.ts`)와 같은 표로 본다 */
describe("B. 감면 8개 조문 — ⑧ 연결", () => {
  const rows = REDUCTION_FIELD_JUMP_CASES.filter((c) => c.name?.includes("§164⑧ 준용"));
  it("8개 조문이 모두 표에 있다", () => {
    expect(rows.map((r) => r.field).sort()).toEqual(
      ["new_99", "new_99_3", "unsold_98_3", "unsold_98_5", "unsold_98_6", "unsold_98_7", "unsold_98_8", "unsold_99_2"].map((t) => `reduction.${t}.phdMode`).sort(),
    );
  });
  it.each(rows.map((r) => [r.name, r] as const))("%s", (_n, r) => {
    const f = r.form() as unknown as TransferFormData;
    const issues = collectStepIssues(2, f);
    expect(issues.map((i) => i.field)).toEqual([r.field]);
    expect(issues[0].message).toMatch(SAME);
    // 같은 폼에서 최초공시 당시 건물 기준시가만 1원 바꾸면 이 문구가 사라진다(뒤 검사로 넘어간다)
    const type = r.field.split(".")[1];
    const red = f.assets[0].reductions!.find((x) => x.type === type) as unknown as O;
    const key = Object.keys(red).find((k) => k.startsWith("phdBuildingStdAtFirst"))!;
    red[key] = "40000001";
    expect(collectStepIssues(2, f).filter((i) => SAME.test(i.message))).toEqual([]);
  });
  it("기본값에 환산 토글은 꺼져 있다 — 켜지 않은 자산은 이 검사를 지나지 않는다", () => {
    expect(JSON.stringify(getReductionDefault("new_99_3" as TransferReductionId))).not.toMatch(/"phdMode993":true/);
  });
});

// ── C. 상속·증여 주택(자산 단위) ────────────────────────────────────────────
const house = (over: O = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1), assetKind: "housing", addressJibun: "서울 강남구 테스트동 1-1", acquisitionCause: "inheritance",
    acquisitionDate: "2005-04-09", inheritanceStartDate: "2005-04-09", decedentAcquisitionDate: "1990-01-01",
    inheritanceAssetKind: "house_individual", publishedValueAtInheritance: "100000000", actualSalePrice: "1500000000",
    acquisitionArea: "200", transferArea: "200",
    inhHouseValLandArea: "200", inhHouseValLandPricePerSqmAtTransfer: "3000000", inhHouseValLandPricePerSqmAtFirst: "1000000",
    inhHouseValHousePriceAtFirst: "300000000", inhHouseValLandPricePerSqmAtInheritance: "1000000",
    inhHouseValBuildingStdPriceAtFirst: "50000000", inhHouseValBuildingStdPriceAtInheritance: "50000000",
    ...over,
  }) as unknown as AssetForm;
const GIFT = { acquisitionCause: "gift", fixedAcquisitionPrice: "100000000", inheritanceStartDate: "", decedentAcquisitionDate: "" };
const APART = { inheritanceAssetKind: "house_apart", inhApartNtsPriceExisted: "no", inhApartFirstPriceAgency: "nts" };

describe("C. 상속·증여 주택 환산", () => {
  it.each<[string, O, boolean]>([
    ["상속 · 합계 같음", {}, true],
    ["증여 · 합계 같음", GIFT, true],
    ["규칙 §80①2호 구간", { acquisitionDate: "2003-06-01", inheritanceStartDate: "2003-06-01" }, false],
    ["건물 기준시가가 1원 다름", { inhHouseValBuildingStdPriceAtFirst: "50000001" }, false],
    ["직접 입력값이 있으면 환산하지 않는다", { inhHouseValUseHousePriceOverride: true, inhHouseValHousePriceAtInheritanceOverride: "290000000" }, false],
    ["직접 입력을 켰지만 비어 있으면 여전히 환산한다", { inhHouseValUseHousePriceOverride: true, inhHouseValHousePriceAtInheritanceOverride: "" }, true],
    ["늦게 최초공시된 단독주택 — 그 날짜로 판정", { ...GIFT, acquisitionDate: "2005-05-12", inhHouseValFirstDisclosureDate: "2006-04-28" }, true],
    ["공동주택 — 첫 고시일로 판정(1992년 · 1호)", { ...APART, acquisitionDate: "1991-05-01", inheritanceStartDate: "1991-05-01", decedentAcquisitionDate: "1985-01-01", inhApartFirstPriceDate: "1992-01-01" }, true],
    ["공동주택 — 첫 고시일로 판정(2004년 취득이어도 2호 구간이면 아님)", { ...APART, acquisitionDate: "1991-05-01", inheritanceStartDate: "1991-05-01", decedentAcquisitionDate: "1985-01-01", inhApartFirstPriceDate: "1993-01-02" }, false],
  ])("%s → 차단 %s (⑧ = 엔진)", async (_n, over, blocked) => {
    const a = house(over);
    expect(sameSumIssues(a)).toHaveLength(blocked ? 1 : 0);
    expect(await engineBlocks(a)).toBe(blocked);
  });

  it.each([["상속", {}], ["증여", GIFT]] as const)(
    "기준시가로 계산하는 부담부증여(%s 취득) — 엔진이 이 환산을 쓰지 않으므로 남은 값으로 막지 않는다 / 시가로 평가하면 막는다",
    (_n, cause) => {
      const bg = { ...cause, transferType: "burdened_gift", bgMarketValueAtTransfer: "1500000000", bgMortgageDebtAmount: "600000000", standardPriceAtAcq: "100000000" };
      const std = house({ ...bg, bgValuationMode: "standard_price" });
      expect(buildInheritedAcquisitionPayload(std, 1, false).inheritedAcquisition).toBeUndefined();
      // 환산 칸 값은 그대로 전송된다 — 판정이 이 값만 보면 막는다
      expect(buildInheritedHouseValuationPayload(std, TD).inheritedHouseValuation).toBeDefined();
      expect(inheritedHouseProvisoMessage(std, TD)).toBeNull();
      expect(sameSumIssues(std)).toHaveLength(0);
      expect(inheritedHouseProvisoMessage(house({ ...bg, bgValuationMode: "sangjeungbeop_market", bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "100000000" }), TD)).toMatch(SAME);
    },
  );

  it("토글이 꺼져 있으면 토글로, 켜져 있으면 가액 칸으로 보낸다", () => {
    expect(sameSumIssues(house())[0].field).toBe("inhHouseValUseHousePriceOverride");
    expect(sameSumIssues(house({ inhHouseValUseHousePriceOverride: true }))[0].field).toBe("inhHouseValHousePriceAtInheritanceOverride");
  });

  it("국세청이 처음 고시한 공동주택은 §164⑥으로 적는다", () => {
    const a = house({ ...APART, acquisitionDate: "1991-05-01", inheritanceStartDate: "1991-05-01", inhApartFirstPriceDate: "1992-01-01" });
    expect(inheritedHouseProvisoMessage(a, TD)).toContain("§164⑥ 산식 괄호 단서");
    expect(inheritedHouseProvisoMessage(house(), TD)).toContain("§164⑦ 산식 괄호 단서");
  });

  it("날짜를 고쳐 치는 도중이어도 던지지 않는다", () => {
    for (const d of ["", "2005-05-00", "2005-"]) {
      expect(() => inheritedHouseProvisoMessage(house({ inheritanceStartDate: d, acquisitionDate: d }), TD)).not.toThrow();
      expect(() => inheritedHouseProvisoMessage(house({ inhHouseValFirstDisclosureDate: d }), TD)).not.toThrow();
      expect(() => inheritedHouseProvisoMessage(house(), d)).not.toThrow();
    }
  });
});
