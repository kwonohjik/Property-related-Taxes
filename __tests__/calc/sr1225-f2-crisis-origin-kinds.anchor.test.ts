/**
 * SR1225-52 · SR1225-54 · SR1225-55 — 위기 취득 특례(부칙(2008.12.26.) 제14조①)의 취득 경위 배제(집행기준 104-0-10)를 판정일 종류마다 다시 정한다.
 *
 *  · SR-52(결정 Q-30): 주택 출자 원조합원 행은 판정일(종전주택 취득일)이 증여일 · 상속개시일과 같은 날이면 경위를 본다. 두 날이 다르면 지금처럼 보지 않는다(K-2).
 *  · SR-54(결정 Q-31): 토지 출자 원조합원의 준공일 판정은 증여 · 상속 경위를 보지 않는다 — 집행기준의 대상은 「주택」을 받은 경우다.
 *  · SR-55(결정 Q-32): 승계조합원이 같은 세대원에게서 입주권을 받은 경우는 배제하지 않고(특례 적용) 확인 필요를 알린다(조심 2024서2629).
 *
 * 수정 전 관측(폼 → ⑧ → ④ → ⑫ → route → 엔진 · mock 세율 · 계획서 F §3.4): F2-52-1 · 52-2 총 236,511,000 · F2-54 총 277,541,000 ·
 * F2-55-1 총 354,541,000 · F2-55-2 명부 있음 190,366,000 / 없음 354,541,000.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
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
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import { houseRow, redevAptForm, allIssues } from "./_helpers/redev-one-house-route";
import { runSingle } from "./_helpers/single-multi-route-parity";
import { crisisOriginSources } from "@/lib/tax-engine/multi-house-surcharge-crisis-origin";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

type Obj = Record<string, unknown>;
const SUCCESSOR_NOTICE = "같은 세대원에게서 조합원입주권을 받아 완공된 주택입니다";

/** 일반 주택 + 원조합원 블록 — 2주택 · 양도 2026-06-01(계획서 probe x1과 같은 시료) */
const row = (id: string) => houseRow(id, "2008-01-01", { region: "capital", regionCode: "1165010100", officialPrice: "800000000" } as never);
const inhSame = (d: string) => ({
  acquisitionCause: "inheritance", fixedAcquisitionPrice: "", inheritanceValuationMode: "auto", inheritanceAssetKind: "house_individual",
  publishedValueAtInheritance: "300000000", inheritanceStartDate: d, acquisitionDate: d, decedentAcquisitionDate: "1995-01-01",
  decedentSameHouseholdBeforeInheritance: true, decedentCohabitationHoldingStartDate: "1996-01-01",
});
const giftSame = (d: string) => ({
  acquisitionCause: "gift", fixedAcquisitionPrice: "300000000", acquisitionDate: d, landAcquisitionDate: d, donorAcquisitionDate: "1995-01-01",
  giftDonorRelation: "spouse", giftSameHousehold: "yes", giftHouseholdHoldingStartDate: "1996-01-01",
});
const OM = (existing: string) => ({ sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: existing });
function housingForm(assetOver: Obj): TransferFormData {
  const asset = {
    ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2010-06-01", landAcquisitionDate: "2010-06-01",
    fixedAcquisitionPrice: "300000000", actualSalePrice: "900000000", addressJibun: "서울특별시 강남구 역삼동 1-1", regionCode: "1168010100",
    standardPriceAtTransfer: "600000000", residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0", directExpenses: "0", ...assetOver,
  };
  const houses = [row("a")];
  return {
    ...createDefaultTransferFormData(), assets: [asset], transferDate: "2026-06-01", filingDate: "2026-08-31", contractTotalPrice: "900000000",
    isOneHousehold: true, isRegulatedArea: true, isRegulatedAreaTouched: true, wasRegulatedAtAcquisition: false, wasRegulatedAtAcquisitionTouched: true,
    houses, presaleRights: [], householdNoPresaleRightsConfirmed: true, householdHousingCount: String(houses.length + 1),
  } as unknown as TransferFormData;
}

/** 재개발 완공 APT — 3주택 · 인가 2008-05-01 · 준공 2011-06-01 · 양도 2026-06-01(계획서 probe 02와 같은 시료) */
const land = { redevOriginalAssetType: "land" };
const succ = { redevIsSuccessorMember: "yes", redevOriginalAssetType: "housing", redevSettlementDirection: "", redevSettlementAmount: "0", fixedAcquisitionPrice: "400000000" };
const redevInh = (d: string) => ({
  acquisitionCause: "inheritance", fixedAcquisitionPrice: "400000000", inheritanceValuationMode: "auto", inheritanceAssetKind: "house_individual",
  publishedValueAtInheritance: "400000000", inheritanceStartDate: d, acquisitionDate: d, decedentAcquisitionDate: "1995-01-01", decedentSameHouseholdBeforeInheritance: true,
});
const redevGift = (d: string, o: Obj = {}) => ({
  acquisitionCause: "gift", fixedAcquisitionPrice: "400000000", acquisitionDate: d, donorAcquisitionDate: "1995-01-01", giftDonorRelation: "spouse",
  giftSameHousehold: "yes", giftHouseholdHoldingStartDate: "1996-01-01", ...o,
});
const succGift = { redevSuccessorGiftSameHousehold: "yes", redevSuccessorGiftDonorHouseMember: "yes", redevSuccessorGiftHouseholdStartDate: "1996-01-01" };
function redevForm(assetOver: Obj, roster = true): TransferFormData {
  return redevAptForm({
    houses: roster ? [houseRow("a", "2003-01-01"), houseRow("b", "2004-01-01")] : [],
    count: "3",
    price: "900000000",
    assetOver: {
      addressJibun: "서울특별시 강남구 역삼동 1-1", acquisitionDate: "2005-01-01", redevApprovalDate: "2008-05-01", redevCompletionDate: "2011-06-01",
      redevSettlementDirection: "pay", ...assetOver,
    },
    formOver: { transferDate: "2026-06-01", filingDate: "2026-08-31", isRegulatedArea: true, householdNoOtherHousesConfirmed: false },
  });
}

async function run(f: TransferFormData) {
  const o = await runSingle(f);
  const r = o.r as Obj & { warnings?: string[]; multiHouseSurchargeEvaluation?: { warnings?: string[] } };
  // 재개발 결과는 판정 경고를 결과 `warnings`로 옮긴다(`redevCalcSurchargeNotices`) — 같은 문장을 한 번만 센다
  const warnings = [...new Set([...(r.warnings ?? []), ...(r.multiHouseSurchargeEvaluation?.warnings ?? [])])];
  return { ...o, warnings, has: (s: string) => warnings.filter((w) => w.includes(s)).length };
}

describe("SR1225-52 주택 출자 원조합원 행 — 판정일이 증여일 · 상속개시일과 같으면 경위를 본다(Q-30)", () => {
  it("F2-52-1: 같은 세대 증여 2010-02-01 = 종전주택 취득일 → 배제(총 367,961,000)", async () => {
    const f = housingForm({ ...giftSame("2010-02-01"), ...OM("2010-02-01") });
    expect(allIssues(f).map((i) => i.message)).toEqual([]);
    const o = await run(f);
    expect(o.status).toBe(200);
    expect(o.totalTax).toBe(367_961_000);
  });
  it("F2-52-2: 같은 세대 상속 2010-02-01 = 종전주택 취득일 → 배제(총 367,961,000)", async () => {
    const o = await run(housingForm({ ...inhSame("2010-02-01"), ...OM("2010-02-01") }));
    expect(o.status).toBe(200);
    expect(o.totalTax).toBe(367_961_000);
  });
  it("F2-52-3: 두 날이 다르면(증여 2019 · 종전 2010) 지금처럼 특례(K-2) · 매매도 그대로(총 236,511,000)", async () => {
    expect((await run(housingForm({ ...giftSame("2019-06-01"), ...OM("2010-02-01") }))).totalTax).toBe(236_511_000);
    expect((await run(housingForm({ acquisitionDate: "2019-06-01", landAcquisitionDate: "2019-06-01", ...OM("2010-02-01") }))).totalTax).toBe(236_511_000);
  });
  it("F2-52-4 (추가 결정 10): 두 날이 달라 경위를 보지 않은 원조합원 행은 자가 재건축 행과 결론이 갈린다고 알린다 · 매매 · 같은 날은 알리지 않는다", async () => {
    const SPLIT = "헐고 다시 지은 주택(자가 재건축)은 날짜가 달라도 취득 경위를 보아";
    expect((await run(housingForm({ ...giftSame("2019-06-01"), ...OM("2010-02-01") }))).has(SPLIT)).toBe(1);
    expect((await run(housingForm({ ...inhSame("2019-06-01"), ...OM("2010-02-01") }))).has(SPLIT)).toBe(1);
    expect((await run(housingForm({ acquisitionDate: "2019-06-01", landAcquisitionDate: "2019-06-01", ...OM("2010-02-01") }))).has(SPLIT)).toBe(0);
    expect((await run(housingForm({ ...giftSame("2010-02-01"), ...OM("2010-02-01") }))).has(SPLIT)).toBe(0);
  });
});

describe("SR1225-54 토지 출자 원조합원 — 준공일 판정은 증여 · 상속 경위를 보지 않는다(Q-31)", () => {
  it("F2-54: 같은 세대 상속 2005 · 명부 있음 · 없음 → 둘 다 총 146,366,000", async () => {
    const withRoster = await run(redevForm({ ...land, ...redevInh("2005-01-01") }, true));
    const noRoster = await run(redevForm({ ...land, ...redevInh("2005-01-01") }, false));
    expect(withRoster.totalTax).toBe(146_366_000);
    expect(noRoster.totalTax).toBe(146_366_000);
    expect(withRoster.has("상속받은 주택이라")).toBe(0);
  });
});

describe("SR1225-55 승계조합원 — 같은 세대원에게서 입주권을 받아도 배제하지 않고 확인 필요(Q-32)", () => {
  it("F2-55-1: 같은 세대 상속 2008-08 · 2010-02, 명부 있음 · 없음 → 총 190,366,000 + 고지", async () => {
    for (const d of ["2008-08-01", "2010-02-27"]) {
      for (const roster of [true, false]) {
        const o = await run(redevForm({ ...succ, ...redevInh(d) }, roster));
        expect(o.totalTax, `${d} ${roster}`).toBe(190_366_000);
        expect(o.has(SUCCESSOR_NOTICE), `${d} ${roster}`).toBe(1);
        expect(o.has("2024서2629"), `${d} ${roster}`).toBeGreaterThanOrEqual(1);
      }
    }
  });
  it("F2-55-2: 같은 세대 증여 2010-02, 명부 있음 / 없음 → 둘 다 총 190,366,000 + 고지", async () => {
    for (const roster of [true, false]) {
      const o = await run(redevForm({ ...succ, ...redevGift("2010-02-27", succGift) }, roster));
      expect(o.totalTax, String(roster)).toBe(190_366_000);
      expect(o.has(SUCCESSOR_NOTICE), String(roster)).toBe(1);
    }
  });
  it("F2-55-3: 매매로 산 승계조합원은 고지하지 않는다(총 190,366,000)", async () => {
    const o = await run(redevForm({ ...succ, acquisitionDate: "2008-08-01" }, true));
    expect(o.totalTax).toBe(190_366_000);
    expect(o.has(SUCCESSOR_NOTICE)).toBe(0);
  });
});

describe("SR1225-53 주택 출자 원조합원 완공 APT 증여 — 증여 당시 세대를 묻는다", () => {
  const house = (o: Obj = {}) => redevForm({ ...redevGift("2010-02-01", { giftSameHousehold: "no", ...o }), redevApprovalDate: "2016-06-01", redevCompletionDate: "2019-06-01" });
  const CRISIS_QUESTION = "증여받을 당시 증여자와 같은 세대였는지 선택하세요";
  it("F2-53: 세대 미답이면 ⑧ 1건(수정 전 0건 · 총 146,366,000)", () => {
    expect(allIssues(house()).filter((i) => i.message.includes(CRISIS_QUESTION))).toHaveLength(1);
  });
  it("F2-53: 「같은 세대」로 답하면 배제(총 277,541,000) · 「다른 세대」는 특례(총 146,366,000)", async () => {
    const same = house({ giftDonorHouseholdAtGift: "same" });
    expect(allIssues(same).map((i) => i.message)).toEqual([]);
    expect((await run(same)).totalTax).toBe(277_541_000);
    expect((await run(house({ giftDonorHouseholdAtGift: "separate" }))).totalTax).toBe(146_366_000);
  });
  it("F2-53: 토지 출자 · 승계조합원은 묻지 않는다(경위가 결론을 바꾸지 않는다)", () => {
    expect(allIssues(redevForm({ ...land, ...redevGift("2010-02-01", { giftSameHousehold: "no" }) })).filter((i) => i.message.includes(CRISIS_QUESTION))).toHaveLength(0);
    expect(allIssues(redevForm({ ...succ, ...redevGift("2010-02-27", { giftSameHousehold: "no" }) })).filter((i) => i.message.includes(CRISIS_QUESTION))).toHaveLength(0);
  });
});

describe("SR1225-144 자가 재건축 행 — 판정일이 종전주택 취득일이어도 증여 · 상속 경위는 날짜와 무관하게 본다", () => {
  const SR = (existing: string) => ({ sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: existing });
  const ORIGIN_NOTICE = "같은 세대원(증여자)으로부터 증여받은 주택이라";
  it("F2-144-4: 행 취득일 = 종전주택 취득일 2010-02-01 → 배제(총 367,961,000)", async () => {
    expect((await run(housingForm({ ...giftSame("2010-02-01"), ...SR("2010-02-01") }))).totalTax).toBe(367_961_000);
  });
  it("F2-144-5: 행 취득일 2011-09-01 · 2014-03-10 / 종전 2010-02-01 · 2010-05-01 → 둘 다 배제(총 367,961,000) + 경위 고지", async () => {
    for (const [row, existing] of [["2011-09-01", "2010-02-01"], ["2014-03-10", "2010-05-01"]]) {
      const o = await run(housingForm({ ...giftSame(row), ...SR(existing) }));
      expect(o.totalTax, row).toBe(367_961_000);
      expect(o.has(ORIGIN_NOTICE), row).toBe(1);
    }
  });
  it("F2-144-6: 행 취득일 2014-03-10 / 종전 2010-05-01 · 증여 당시 세대 미답 → ⑧ 1건(수정 전 0건 — 질문이 열리지 않았다)", () => {
    const f = housingForm({ ...giftSame("2014-03-10"), giftSameHousehold: "no", ...SR("2010-05-01") });
    expect(allIssues(f).filter((i) => i.message.includes("증여받을 당시 증여자와 같은 세대였는지 선택하세요"))).toHaveLength(1);
  });
});

describe("SR1225-119 위기 취득 취득 경위 근거", () => {
  it("F2-119: 같은 세대 증여 · 상속 근거 목록에 부동산거래관리과-236(2010.2.11.)을 싣고, 상가 원조합원 목록에는 싣지 않는다", () => {
    for (const kind of ["same_household_gift", "same_household_inheritance"] as const) {
      expect(crisisOriginSources(kind)).toContain("부동산거래관리과-236 (2010.2.11.)");
    }
    expect(crisisOriginSources("original_member_shop").join(" ")).not.toContain("부동산거래관리과-236");
  });
});
