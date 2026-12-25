/**
 * SR1225-33 — 완공 APT 양도와 청산금 수령을 한 번에 신고할 때, 청산금 몫을 신축주택 양도일의 중과로 판정하던 결함.
 *
 * 청산금은 종전 부동산 일부의 양도이고 양도시기는 소유권이전 고시일의 다음날이다. 두 양도일 사이에 다주택 중과 한시 유예(2022-05-10~2026-05-09)의
 * 경계가 있으면 한 세율로 계산할 수 없다. 막고(사용자 결정 Q-17) 「청산금분을 빼고 신축주택분만 계산」 답으로 나눠 계산하게 한다.
 *
 * 수정 전 관측(route 경유 · 시드 세율 · 2주택 · 청산금 2억): 청산금 2026-03-02 / 신축 2026-07-01 산출세액 777,435,000 · ⑧ 0건 · 고지 0건.
 * 손계산: 나눠 계산 12,306,666(청산금 단독) + 705,212,776(신축분) = 717,519,442, 기본공제를 한 번만 쓰면 719,144,442.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { clearOutOfScopeRedevPatch } from "@/lib/calc/redev-field-scope";
import { APT, LAND, receiveOnly, redevForm, runRedevForm, simultaneous, withBundledLand, type J } from "./_helpers/sr1225-redev-route";

const BLOCK = "한 번에 계산할 수 없습니다";
const SEPARATED = "「청산금분을 빼고 신축주택분만 계산」을 골라";
const DEDUCTION_ONCE = "기본공제는 한 번만 적용하세요";
const POOLED = "두 과세표준을 합산해 세율을 적용하므로(소득세법 §104⑤)";
const CHECK_DATE = "청산금 몫은 청산금 양도일의 주택 수";
const GRACE = { contractDate: "2026-04-20", isLandPermitTarget: false, depositReceiptConfirmed: true };

const LAND_SIDE = { redevOriginalAssetType: "land" };
const form = (settle: string, sale: string, n = 1, over: J = {}, top: J = {}) => redevForm(sale, { ...APT, ...simultaneous(settle), ...over }, n, top);
const expectBlocked = async (f: J, mut?: (b: J) => void) => {
  const o = await runRedevForm(f, mut);
  expect(o.issues.filter((m) => m.includes(BLOCK))).toHaveLength(1);
  expect(o.status).toBe(400);
  expect(JSON.stringify(o.json)).toContain(BLOCK);
  return o;
};
const expectTax = async (f: J, tax: number) => {
  const o = await runRedevForm(f);
  expect(o.issues, o.issues.join(" / ")).toEqual([]);
  expect(o.status, JSON.stringify(o.json).slice(0, 400)).toBe(200);
  expect(o.result.calculatedTax).toBe(tax);
  return { ...o, has: (s: string) => o.warnings.filter((w) => w.includes(s)).length };
};

describe("SR1225-33 동시신고 — 유예 창 경계 차단", () => {
  it("F1-33-1 · F1-33-2: 두 양도일 중 하나만 유예 기간이면 ⑧ 1건 · route 400", async () => {
    await expectBlocked(form("2026-03-02", "2026-07-01"));
    await expectBlocked(form("2022-04-01", "2022-06-01"));
    // 청산금 양도일이 뒤에 오는 순서도 같다
    await expectBlocked(form("2026-05-20", "2026-05-05"));
  });

  it("F1-33-1b: 주택 1채 + 분양권 1개도 막는다(합 2)", async () => {
    const right = { id: "r1", type: "presale_right", acquisitionDate: "2022-06-01", region: "capital", regionCode: "1168010600" };
    await expectBlocked(form("2026-03-02", "2026-07-01", 0, {}, { presaleRights: [right], householdNoPresaleRightsConfirmed: false }));
  });

  it("F1-33-3: 「청산금분을 빼고 신축주택분만 계산」 — 705,212,776 + 합산 신고 고지", async () => {
    const o = await expectTax(form("2026-03-02", "2026-07-01", 1, { redevSettlementSeparate: "yes" }), 705_212_776);
    expect(o.body.redevelopment.settlementSeparate).toBe(true);
    expect(o.has(SEPARATED)).toBe(1);
    expect(o.has(DEDUCTION_ONCE)).toBe(1);
    expect(o.has(POOLED)).toBe(1);
    expect(o.has("다른 해")).toBe(0);
    expect(o.has(CHECK_DATE)).toBe(0);
    expect(o.result.redevelopmentDetail.settlementOtherYearExcluded).toBe(true);
    expect(o.result.redevelopmentDetail.settlementSeparateExcluded).toBe(true);
    expect(o.result.redevelopmentDetail.settlementSeparateConsideration).toBeUndefined(); // 신고서 · 사이드바 양도가액 합계에 더하지 않는다
    expect(o.result.redevelopmentDetail.settlement.gain).toBe(0);
  });

  /** 두 몫이 모두 기본세율이면 나눠 계산한 합계(324,849,999)는 한 번에 계산한 세액(345,210,000)보다 20,360,001 작다. 기본공제 한 번분으로는 설명되지 않는다. */
  it("F1-V2: 비조정대상지역 — 나눠 계산한 두 세액의 합이 한 번에 계산한 세액과 다르고, 과세표준 합산을 알린다", async () => {
    const outside = { redevOriginalAssetType: "land", regionCode: "4215010100", addressJibun: "강원특별자치도 강릉시 홍제동 1" };
    const top = { isRegulatedArea: false };
    await expectTax(form("2026-03-02", "2026-07-01", 1, outside, top), 345_210_000);
    const separate = await expectTax(form("2026-03-02", "2026-07-01", 1, { ...outside, redevSettlementSeparate: "yes" }, top), 312_543_333);
    expect(separate.result.rateClause).toBe("104-1-1");
    expect(separate.has(POOLED)).toBe(1);
    await expectTax(redevForm("2026-03-02", { ...APT, ...receiveOnly("2026-03-02"), ...outside }, 1, top), 12_306_666);
  });

  it("F1-33-4 · F1-33-7: 청산금 단독신고와 다른 해의 동시신고는 그대로다", async () => {
    await expectTax(redevForm("2026-03-02", { ...APT, ...receiveOnly("2026-03-02") }, 1), 12_306_666);
    const otherYear = await expectTax(form("2025-03-02", "2026-07-01"), 705_212_776);
    expect(otherYear.has("다른 해")).toBe(1);
    expect(otherYear.has(DEDUCTION_ONCE)).toBe(0);
    expect(otherYear.has(POOLED)).toBe(0);
    expect(otherYear.result.redevelopmentDetail.settlementSeparateExcluded).toBeUndefined();
  });

  it("F1-33-6: 1주택 세대는 막지 않는다(71,914,444)", async () => {
    await expectTax(form("2026-06-02", "2026-08-04", 0), 71_914_444);
    const straddling = await runRedevForm(form("2026-03-02", "2026-07-01", 0));
    expect(straddling.issues).toEqual([]);
    expect(straddling.status).toBe(200);
  });

  it("F1-33-10: 조정대상지역이 아니거나, 경과조치(나목 · 다목) 요건을 채운 신축주택은 막지 않는다", async () => {
    const o = await runRedevForm(form("2026-03-02", "2026-07-01", 1, {}, { gracePeriod: GRACE }));
    expect(o.issues).toEqual([]);
    expect(o.status, JSON.stringify(o.json).slice(0, 300)).toBe(200);
    expect(o.result.isSurchargeSuspended).toBe(true);
    expect(o.warnings.filter((w) => w.includes(CHECK_DATE))).toHaveLength(1);
    const outside = await runRedevForm(form("2026-03-02", "2026-07-01", 1, { regionCode: "4215010100", addressJibun: "강원특별자치도 강릉시 홍제동 1" }, { isRegulatedArea: false }));
    expect(outside.issues.filter((m) => m.includes(BLOCK))).toEqual([]);
    expect(outside.status).toBe(200);
  });
});

/** 경과조치 칸에 값이 있어도 요건을 못 채우면 엔진은 신축주택에 중과를 적용한다. 칸의 존재만으로 차단을 풀면 777,435,000이 나왔다. */
describe("SR1225-33 · SR1225-34 경과조치 입력은 있지만 요건을 못 채운 동시신고", () => {
  const PERMIT = { contractDate: "2026-05-20", isLandPermitTarget: true, permitApplicationDate: "2026-05-01", permitGranted: true, depositReceiptConfirmed: true };
  const unmet: [string, string, J][] = [
    ["계약일이 2026-05-09 뒤(다목1)", "2026-07-01", { ...GRACE, contractDate: "2026-06-01" }],
    ["계약금 미확인", "2026-07-01", { ...GRACE, depositReceiptConfirmed: false }],
    ["계약일부터 4개월 경과", "2026-07-01", { ...GRACE, contractDate: "2026-01-20" }],
    ["양도일이 절대기한 뒤", "2026-12-01", GRACE],
    ["허가 대상 여부 미선택", "2026-07-01", { ...GRACE, isLandPermitTarget: undefined }],
    ["허가 미수령(나목2)", "2026-07-01", { ...PERMIT, permitGranted: false }],
  ];

  it.each(unmet)("F1-V1: %s — 주택 출자 · 토지 출자 모두 ⑧ 1건 · route 400", async (_l, sale, gracePeriod) => {
    await expectBlocked(form("2026-03-02", sale, 1, {}, { gracePeriod }));
    await expectBlocked(form(sale, sale, 1, LAND_SIDE, { gracePeriod }));
  });

  it("F1-V1b: 나목 요건을 채우면 막지 않고 엔진도 유예한다", async () => {
    for (const f of [form("2026-03-02", "2026-07-01", 1, {}, { gracePeriod: PERMIT }), form("2026-07-01", "2026-07-01", 1, LAND_SIDE, { gracePeriod: PERMIT })]) {
      const o = await expectTax(f, 345_210_000);
      expect(o.result.isSurchargeSuspended).toBe(true);
    }
  });

  it("F1-V1c: 함께 양도에서 토지가 첫 자산이어도 ⑧ · ⑫가 양도 주택의 소재지로 판정한다", async () => {
    const bundled = (gracePeriod: J) => {
      const f = withBundledLand(form("2026-03-02", "2026-07-01", 1, {}, { gracePeriod }), 1_500_000_000);
      return { ...f, filingDate: "2026-09-30", assets: [{ ...f.assets[1], regionCode: "4215010100" }, f.assets[0]] };
    };
    await expectBlocked(bundled({ ...GRACE, depositReceiptConfirmed: false }));
    const o = await runRedevForm(bundled(GRACE));
    expect(o.issues).toEqual([]);
    expect(o.status, JSON.stringify(o.json).slice(0, 400)).toBe(200);
  });
});

describe("SR1225-33 동시신고 — 막지 않는 경우의 확인 필요 고지", () => {
  it("F1-33-5: 두 날이 다르고 같은 쪽이면 777,435,000 그대로, 고지 1건", async () => {
    const o = await expectTax(form("2026-06-01", "2026-07-01"), 777_435_000);
    expect(o.has(CHECK_DATE)).toBe(1);
  });

  it("F1-33-5b: 두 날이 같거나, 1주택 세대가 청산금 양도일에도 1주택이라고 답했으면 없다", async () => {
    expect((await runRedevForm(form("2026-07-01", "2026-07-01"))).warnings.filter((w) => w.includes(CHECK_DATE))).toEqual([]);
    const oneHouse = await runRedevForm(form("2026-06-02", "2026-08-04", 0, { redevOneHouseAtSettlementSale: "yes" }));
    expect(oneHouse.warnings.filter((w) => w.includes(CHECK_DATE))).toEqual([]);
    // 신축주택 양도일에 2주택이면 청산금 양도일에 1주택이었다는 답은 결론이 갈린다는 뜻이다
    const twoHouses = await runRedevForm(form("2026-06-01", "2026-07-01", 1, { redevOneHouseAtSettlementSale: "yes" }));
    expect(twoHouses.warnings.filter((w) => w.includes(CHECK_DATE))).toHaveLength(1);
  });
});

/** 추가 질문 9 기본안 (가) — 중과 시행일(2018.4.1.)과 가산율이 오른 날(2021.6.1.)이 두 양도일 사이에 있으면 막지 않고 알린다. */
describe("SR1225-33 두 양도일 사이에 중과 규정이 바뀐 동시신고", () => {
  const older = { redevApprovalDate: "2012-06-01", redevCompletionDate: "2015-06-01" };

  it.each([
    ["2018-03-20", "2018-04-10", 639_300_000],
    ["2021-05-20", "2021-06-10", 777_975_000],
  ])("F1-33-9: 청산금 %s / 신축 %s — 세액 그대로, 「그 날 시행 중인 중과 규정」 고지 1건", async (settle, sale, tax) => {
    const o = await expectTax(form(settle, sale, 1, older), tax);
    expect(o.has("그 날 시행 중인 중과 규정")).toBe(1);
  });
});

/**
 * 추가 질문 8 기본안 (가) — 토지만 출자한 조합원의 청산금은 중과 대상이 아니고(SR1225-34) 신축주택은 중과 대상이라 한 세율로 계산할 수 없다.
 * 두 양도일이 같아도 갈리므로 「따로 계산」 답도 같은 날에 열린다.
 */
describe("SR1225-34 토지 출자 동시신고", () => {
  it("F1-34-3: 신축주택 양도일에 중과가 걸리면 두 날이 달라도 같아도 ⑧ 1건 · route 400", async () => {
    await expectBlocked(form("2026-06-01", "2026-07-01", 1, LAND_SIDE));
    await expectBlocked(form("2026-07-01", "2026-07-01", 1, LAND_SIDE));
    await expectBlocked(form("2018-05-02", "2018-06-01", 1, { ...LAND_SIDE, redevApprovalDate: "2012-06-01", redevCompletionDate: "2015-06-01" }));
  });

  it("F1-34-3b: 「따로 계산」을 고르면 청산금이 다른 해일 때의 신축주택분과 같다", async () => {
    const otherYear = await runRedevForm(form("2025-07-01", "2026-07-01", 1, LAND_SIDE));
    expect(otherYear.status).toBe(200);
    for (const settle of ["2026-06-01", "2026-07-01"]) {
      const o = await expectTax(form(settle, "2026-07-01", 1, { ...LAND_SIDE, redevSettlementSeparate: "yes" }), otherYear.result.calculatedTax);
      expect(o.has(SEPARATED)).toBe(1);
      expect(o.result.redevelopmentDetail.settlement.gain).toBe(0);
    }
  });

  it("F1-34-5: 둘 다 유예 기간이거나 1주택이거나 경과조치를 입력했으면 막지 않는다", async () => {
    const o = await expectTax(form("2026-03-02", "2026-04-01", 1, LAND_SIDE), 345_210_000);
    expect(o.result.isSurchargeSuspended).toBe(true);
    expect((await runRedevForm(form("2026-07-01", "2026-07-01", 0, LAND_SIDE))).issues).toEqual([]);
    expect((await runRedevForm(form("2026-07-01", "2026-07-01", 1, LAND_SIDE, { gracePeriod: GRACE }))).issues).toEqual([]);
  });

  it("F1-V3: 청산금 양도일이 유예 기간 밖이어도 신축주택이 유예되면 두 몫 모두 중과가 없어 막지 않는다", async () => {
    for (const [settle, sale, tax] of [["2022-04-01", "2022-06-01", 345_750_000], ["2026-05-20", "2026-05-05", 345_210_000]] as const) {
      const o = await expectTax(form(settle, sale, 1, LAND_SIDE), tax);
      expect(o.result.isSurchargeSuspended).toBe(true);
      expect(o.result.rateClause).toBe("104-1-1");
      expect(o.has(CHECK_DATE)).toBe(1);
    }
    // 신축주택 양도일만 유예 기간 밖이면 신축주택에만 중과가 걸린다
    await expectBlocked(form("2026-03-02", "2026-07-01", 1, LAND_SIDE));
  });

  /** 신축주택 보유기간은 준공일부터 센다. 2년 미만이면 유예 기간 안이거나 경과조치 요건을 채워도 중과다(수정 전 3주택 907,185,000 · 104-7-3). */
  it("F1-V3b: 준공일부터 2년이 안 된 신축주택은 유예되지 않아 막고, 세대원 건물 통산으로 2년을 채우면 막지 않는다", async () => {
    await expectBlocked(form("2026-03-02", "2026-04-01", 2, { ...LAND_SIDE, redevCompletionDate: "2024-06-01" }));
    await expectBlocked(form("2026-07-01", "2026-07-01", 2, { ...LAND_SIDE, redevCompletionDate: "2024-09-01" }, { gracePeriod: GRACE }));
    const building = { redevHouseholdBuildingCarryover: "yes", redevHouseholdBuildingAcquisitionDate: "2010-03-01", redevHouseholdBuildingResidenceMonths: "0" };
    const o = await runRedevForm(form("2026-03-02", "2026-04-01", 2, { ...LAND_SIDE, redevCompletionDate: "2024-06-01", ...building }));
    expect(o.issues).toEqual([]);
    expect(o.status, JSON.stringify(o.json).slice(0, 300)).toBe(200);
    expect(o.result.multiHouseSurchargeEvaluation.isSurchargeSuspended).toBe(true); // 세율은 준공일 기산 단기세율이 정한다(MS-20 현행)
  });

  it("주택 출자는 두 날이 같으면 막지 않고 「따로 계산」 답도 싣지 않는다", async () => {
    const o = await runRedevForm(form("2026-07-01", "2026-07-01", 1, { redevSettlementSeparate: "yes" }));
    expect(o.status).toBe(200);
    expect(o.body.redevelopment.settlementSeparate).toBeUndefined();
  });
});

describe("SR1225-33 「따로 계산」 답의 범위", () => {
  const sent = (f: J) => (buildTransferTaxRequestBody(f) as J).redevelopment?.settlementSeparate;
  const yes = { redevSettlementSeparate: "yes" };

  it("④는 두 날이 다르고 같은 해인 동시신고에만 싣는다", () => {
    expect(sent(form("2026-03-02", "2026-07-01", 1, yes))).toBe(true);
    expect(sent(form("2026-03-02", "2026-07-01"))).toBeUndefined();
    expect(sent(form("2025-03-02", "2026-07-01", 1, yes))).toBeUndefined();
    expect(sent(form("2026-07-01", "2026-07-01", 1, yes))).toBeUndefined();
    expect(sent(form("2026-03-02", "2026-07-01", 1, { ...yes, redevReceiveOnlyMode: "yes" }))).toBeUndefined();
    expect(sent(form("2026-03-02", "2026-07-01", 1, { ...yes, redevSettlementDirection: "pay" }))).toBeUndefined();
  });

  it("축(단독신고 · 청산금 방향 · 승계)을 벗어나면 답을 비운다", () => {
    const base = form("2026-03-02", "2026-07-01", 1, yes).assets[0];
    expect(clearOutOfScopeRedevPatch(base).redevSettlementSeparate).toBeUndefined();
    for (const over of [{ redevReceiveOnlyMode: "yes" }, { redevSettlementDirection: "pay" }, { redevIsSuccessorMember: "yes" }])
      expect(clearOutOfScopeRedevPatch({ ...base, ...over }).redevSettlementSeparate).toBe("");
  });

  it("함께 양도 카드에도 실리고 차단도 카드마다 건다", async () => {
    const swap = (f: J) => ({ ...f, assets: [f.assets[1], f.assets[0]] });
    const bundled = (over: J) => {
      const f = withBundledLand(form("2026-03-02", "2026-07-01", 1, over), 1_500_000_000);
      return { ...f, filingDate: "2026-09-30" };
    };
    await expectBlocked(swap(bundled({})));
    const o = await runRedevForm(swap(bundled(yes)));
    expect(o.issues).toEqual([]);
    expect(o.status, JSON.stringify(o.json).slice(0, 400)).toBe(200);
    expect(o.body.companionAssets[0].redevelopment.settlementSeparate).toBe(true);
    expect(o.warnings.filter((w) => w.includes(SEPARATED))).toHaveLength(1);
  });
});

describe("SR1225-33 함께 양도 × 청산금 단독신고 — 유예 창 경계 차단", () => {
  const bundle = (settle: string, sale: string, n: number, asset: J = APT) =>
    withBundledLand(redevForm(sale, { ...asset, ...receiveOnly(settle) }, n), 200_000_000);
  const BUNDLE_BLOCK = "유예의 시작이나 끝이 있어 함께 계산할 수 없습니다";

  it.each([1, 2])("F1-33-8: 다른 주택 %i채 — 05-05/05-20 · 05-20/05-08은 ⑧ 1건 · route 400", async (n) => {
    for (const [settle, sale] of [["2026-05-05", "2026-05-20"], ["2026-05-20", "2026-05-08"]]) {
      const o = await runRedevForm(bundle(settle, sale, n));
      expect(o.issues.filter((m) => m.includes(BUNDLE_BLOCK))).toHaveLength(1);
      expect(o.status).toBe(400);
      expect(JSON.stringify(o.json)).toContain(BUNDLE_BLOCK);
    }
  });

  it("F1-33-8b: 같은 쪽 · 1주택 · 토지 출자는 막지 않는다", async () => {
    await expectTax(bundle("2026-05-05", "2026-05-08", 1), 24_207_222);
    await expectTax(bundle("2026-05-20", "2026-05-20", 1), 48_736_111);
    await expectTax(bundle("2026-05-05", "2026-05-20", 0), 24_207_222);
    await expectTax(bundle("2026-05-05", "2026-05-20", 1, LAND), 24_207_222);
  });
});
