/**
 * anchor — 1990.8.30. 전 매매 토지의 토지등급 환산 래치(`pre1990Enabled`) 잔재.
 *
 * 「환산」을 누르면 래치가 켜지고(자동 켜짐), 「실가·감정·매매사례」로 바꿔도 남는다(그 칸은 실가 모드에서 숨는다).
 * 종전 술어 `hasPre1990LandEstimation`은 방식을 보지 않아 단건 ④는 실가를 버리고 등급 환산(취득가액 0)을 했고,
 * 다건 ④는 등급만 싣고 분모를 빠뜨려 또 다른 값을 냈다. 법 §97①1호 단서 — 실지거래가액을 확인할 수 없는 경우에 한정하여 환산.
 * 계획서 `docs/00-pm/pre1990-latch-residue.plan.md` Q-1~Q-8 모두 (a) — 사용자 결정 2026-12-23.
 *   Q-1 (a) 술어에 방식 축(④와 같은 유효 leaf `acqEstimatedLeaf`) · Q-2 (a) 매매만 · Q-3 (a) 다건 3키 정렬.
 * 기대 세액은 mock 세율(`makeMockRates`) 기준 실측값이다(계획서 §1.2~§1.6 · 「래치 지운」 열).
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
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { hasPre1990LandEstimation } from "@/lib/calc/transfer-pre1990-land-gate";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { runSingle, runMulti, buildMultiBody } from "./_helpers/single-multi-route-parity";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

type P = Partial<AssetForm> & Record<string, unknown>;
function mk(asset: P, over: Record<string, unknown> = {}): TransferFormData {
  const f = createDefaultTransferFormData();
  Object.assign(f, {
    transferDate: "2026-03-01", isOneHousehold: false, residencePeriodMonths: "0", contractTotalPrice: "500000000",
    householdHousingCount: "1", householdNoPresaleRightsConfirmed: true, householdNoOtherHousesConfirmed: true, ...over,
  });
  f.assets = [{ ...makeDefaultAsset(1), ...asset } as AssetForm];
  return f;
}
const asset = (a: P) => ({ ...makeDefaultAsset(1), ...a }) as AssetForm;
const issues = (f: TransferFormData) => [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i) => i.message));

/** 조사 B 시료 — 매매 토지 · 취득 1985-06-01 · 양도 5억 · 등급 100/95/80 · 1990 ㎡당 5만 · 100㎡ · 양도시 기준시가 8천만. */
const LANDB: P = {
  assetKind: "land", actualSalePrice: "500000000", addressJibun: "테스트 1", regionCode: "1168010100", standardPriceAtTransfer: "80000000",
  pre1990GradeMode: "value", pre1990Grade_current: "100", pre1990Grade_prev: "95", pre1990Grade_atAcq: "80",
  pre1990PricePerSqm_1990: "50000", acquisitionArea: "100", transferArea: "100",
};
const BUY: P = { ...LANDB, acquisitionCause: "purchase", acquisitionDate: "1985-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "100000000", directExpenses: "5000000" };
const INH1980: P = { ...LANDB, acquisitionCause: "inheritance", acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01", decedentAcquisitionDate: "1970-01-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "100000000" };

describe("[P1] 술어 — 매매는 ④ 유효 leaf가 환산일 때만", () => {
  it("매매 · 래치 · 실가 → false (수정 전 true)", () => {
    expect(hasPre1990LandEstimation(asset({ ...BUY, pre1990Enabled: true }))).toBe(false);
  });
  it("매매 · 래치 · 감정 / 매매사례 → false", () => {
    expect(hasPre1990LandEstimation(asset({ ...BUY, pre1990Enabled: true, isAppraisalAcquisition: true }))).toBe(false);
    expect(hasPre1990LandEstimation(asset({ ...BUY, pre1990Enabled: true, isSalesCaseAcquisition: true }))).toBe(false);
  });
  it("매매 · 래치 · useEst 잔재 + 감정 → false (④ leaf: 감정이 환산보다 앞선다)", () => {
    expect(hasPre1990LandEstimation(asset({ ...BUY, pre1990Enabled: true, useEstimatedAcquisition: true, isAppraisalAcquisition: true }))).toBe(false);
  });
  it("긍정 짝 — 매매 · 래치 · 환산 → true · 의제취득일 전 매수(1985-01-01) 환산 → true", () => {
    expect(hasPre1990LandEstimation(asset({ ...BUY, pre1990Enabled: true, useEstimatedAcquisition: true }))).toBe(true);
    expect(hasPre1990LandEstimation(asset({ ...BUY, acquisitionDate: "1985-01-01", pre1990Enabled: true, useEstimatedAcquisition: true }))).toBe(true);
  });
  it("경계 — 의제취득일 전 상속 1980 · 래치 · useEst false → true (매매 한정 · 토글이 화면 모드 신호)", () => {
    expect(hasPre1990LandEstimation(asset({ ...INH1980, pre1990Enabled: true }))).toBe(true);
  });
  it("부담부증여 매매 토지 · 래치 · useEst 잔재 ± 감정/매매사례 잔재 → true (④ 유효 leaf — 부담부증여는 감정·매매사례 플래그를 읽지 않는다)", () => {
    const BG: P = { ...BUY, transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgAcquisitionMethod: "actual", pre1990Enabled: true, useEstimatedAcquisition: true };
    expect(hasPre1990LandEstimation(asset(BG))).toBe(true);
    expect(hasPre1990LandEstimation(asset({ ...BG, isAppraisalAcquisition: true }))).toBe(true);
    expect(hasPre1990LandEstimation(asset({ ...BG, isSalesCaseAcquisition: true }))).toBe(true);
  });
  it("도달 불가 상태의 방어 동작 — 1985 전 증여 1980 · 래치 → true(화면은 alwaysOpen 맥락이라 래치가 꺼진다)", () => {
    expect(hasPre1990LandEstimation(asset({ ...LANDB, acquisitionCause: "gift", acquisitionDate: "1980-01-01", pre1990Enabled: true }))).toBe(true);
  });
});

describe("[P2] route 세액 — 래치 잔재 매매 토지 = 래치 지운 계산 (단건 = 다건)", () => {
  const cases: [string, P, number][] = [
    ["(i) 실가 1억 · 필요경비 5백만", BUY, 92_598_000],
    ["(ii) 지분 1/2 · 실가 1억 · 경비 없음", { ...BUY, directExpenses: "", ownershipNumerator: "1", ownershipDenominator: "2", ownershipRemainderThirdParty: "yes" }, 35_953_500],
    ["(ii-d) 지분 1/2 · 실가 1억 · 필요경비 5백만", { ...BUY, ownershipNumerator: "1", ownershipDenominator: "2", ownershipRemainderThirdParty: "yes" }, 35_279_750],
    ["L5a 감정가액 1억 · 취득시 기준시가 4천만", { ...BUY, isAppraisalAcquisition: true, appraisalValue: "100000000", standardPriceAtAcq: "40000000" }, 93_709_880],
    ["L5b 매매사례가액 1억 · 취득시 기준시가 4천만", { ...BUY, isSalesCaseAcquisition: true, similarSalesValue: "100000000", standardPriceAtAcq: "40000000" }, 93_709_880],
  ];
  for (const [name, a, want] of cases) {
    it(`${name} → ${want.toLocaleString()} (수정 전 단건 등급 환산 · 다건 분모 누락)`, async () => {
      const f = mk({ ...a, pre1990Enabled: true });
      expect(issues(f)).toEqual([]);
      const s = await runSingle(f);
      const m = await runMulti([f]);
      expect([s.status, s.totalTax, m.status, m.totalTax]).toEqual([200, want, 200, want]);
      expect((s.body as Record<string, unknown>).pre1990Land).toBeUndefined();
      // 래치 지운 계산과 같다
      const off = await runSingle(mk({ ...a, pre1990Enabled: false }));
      expect(off.totalTax).toBe(want);
    });
  }
});

/** 조사 C 시료 — 매매 토지 · 1985-06-01 · 100㎡ · 양도 9억 · 실가 1억 · 경비 5백만 · 등급 218 · 1990 ㎡당 50만 · 양도시 기준시가 1.5억. */
const C: P = {
  assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "1985-06-01", acquisitionArea: "100", transferArea: "100",
  actualSalePrice: "900000000", fixedAcquisitionPrice: "100000000", directExpenses: "5000000", addressJibun: "테스트 1", regionCode: "1168010100",
  pre1990GradeMode: "number", pre1990Grade_current: "218", pre1990Grade_prev: "218", pre1990Grade_atAcq: "218",
  pre1990PricePerSqm_1990: "500000", standardPriceAtTransfer: "150000000", useEstimatedAcquisition: false,
};
const oc = { transferDate: "2024-05-01", contractTotalPrice: "900000000" };

describe("[P3] 감정 · ⑧ — 숨은 칸 요구가 사라지고 보이는 칸을 요구한다", () => {
  it("감정 1억 · 취득시 기준시가 5천만 · 래치 → 217,545,900 · ⑧ 0건 (수정 전 154,704,000 / 다건 249,885,900)", async () => {
    const f = mk({ ...C, isAppraisalAcquisition: true, standardPriceAtAcq: "50000000", pre1990Enabled: true }, oc);
    expect(issues(f)).toEqual([]);
    const s = await runSingle(f);
    const m = await runMulti([f]);
    expect([s.totalTax, m.totalTax]).toEqual([217_545_900, 217_545_900]);
    expect((s.body as Record<string, unknown>).acquisitionMethod).toBe("appraisal");
  });
  it("감정 1억 · 취득시 기준시가 빈칸 · 래치 → ⑧ 「취득 당시 기준시가」(개산공제 base · 감정 모드 화면 칸)", () => {
    const f = mk({ ...C, isAppraisalAcquisition: true, standardPriceAtAcq: "", pre1990Enabled: true }, oc);
    expect(issues(f)).toContain("자산: 취득 당시 기준시가를 입력하세요.");
  });
  it("(iii) 실가 · 취득가 비움 · 래치 → ⑧ 「취득가액을 입력하세요」 (수정 전 통과)", () => {
    const f = mk({ ...BUY, fixedAcquisitionPrice: "", pre1990Enabled: true });
    expect(issues(f).some((m) => /취득가액을 입력하세요/.test(m))).toBe(true);
  });
  it("(i') 실가 · 래치 · 숨은 양도시 기준시가 빈칸 → ⑧이 그 칸을 요구하지 않는다 (수정 전 「양도 당시 기준시가」)", () => {
    const f = mk({ ...BUY, standardPriceAtTransfer: "", pre1990Enabled: true });
    expect(issues(f)).toEqual([]);
  });
});

describe("[P4] 컴패니언 감정 토지 — 래치가 감정을 덮지 않는다", () => {
  const formOf = (std: string, latch: boolean, landExtra: P = {}) => {
    const house = { ...makeDefaultAsset(1), assetId: "a1", addressJibun: "서울 강남구 테스트동 1-1", assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "300000000", actualSalePrice: "600000000", standardPriceAtTransfer: "400000000", useEstimatedAcquisition: false } as AssetForm;
    const land = {
      ...makeDefaultAsset(2), assetId: "a2", addressJibun: "서울 강남구 테스트동 2-2", assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "1985-06-01",
      acquisitionArea: "100", transferArea: "100", isAppraisalAcquisition: true, fixedAcquisitionPrice: "100000000", directExpenses: "5000000", actualSalePrice: "900000000",
      pre1990GradeMode: "number", pre1990Grade_current: "218", pre1990Grade_prev: "218", pre1990Grade_atAcq: "218", pre1990PricePerSqm_1990: "500000",
      standardPriceAtTransfer: "150000000", standardPriceAtAcq: std, useEstimatedAcquisition: false, pre1990Enabled: latch, ...landExtra,
    } as AssetForm;
    const f = createDefaultTransferFormData();
    Object.assign(f, {
      transferDate: "2024-05-01", isOneHousehold: false, residencePeriodMonths: "0", householdHousingCount: "2", householdNoPresaleRightsConfirmed: true,
      householdNoOtherHousesConfirmed: false, assets: [house, land], contractTotalPrice: "1500000000", assetSplitMode: "companion", bundledSaleMode: "actual",
    });
    return f;
  };
  it("취득시 기준시가 2천만 · 래치 → 결정세액 301,353,600 · 본문 acquisitionMethod appraisal (수정 전 300,060,000)", async () => {
    const s = await runSingle(formOf("20,000,000", true));
    const comp = ((s.body as Record<string, unknown>).companionAssets as Record<string, unknown>[])[0];
    expect([s.status, (s.json as { data: { aggregated: { determinedTax: number } } }).data.aggregated.determinedTax, comp.acquisitionMethod]).toEqual([200, 301_353_600, "appraisal"]);
  });
  it("취득시 기준시가 빈칸 · 래치 → ⑧ 「자산 2: 취득 당시 기준시가」 (토지 성격을 고른 화면 상태 · 수정 전 통과)", () => {
    expect(issues(formOf("", true, { landNature: "standalone" }))).toContain("자산 2: 취득 당시 기준시가를 입력하세요.");
  });
});

describe("[P5] 회귀 — 정당 사용처는 그대로", () => {
  it("매매 · 환산 · 래치 → 등급 환산 유지 (단건 = 다건 116,430,780)", async () => {
    const f = mk({ ...BUY, useEstimatedAcquisition: true, fixedAcquisitionPrice: "", pre1990Enabled: true });
    const s = await runSingle(f);
    const m = await runMulti([f]);
    expect([s.totalTax, m.totalTax]).toEqual([116_430_780, 116_430_780]);
    expect((s.body as Record<string, unknown>).pre1990Land).toBeDefined();
  });
  it("의제취득일 전 상속 1980 · 래치 · 필요경비 5백만 → 단건 = 다건 116,430,780", async () => {
    const f = mk({ ...INH1980, directExpenses: "5000000", pre1990Enabled: true });
    const s = await runSingle(f);
    const m = await runMulti([f]);
    expect([s.totalTax, m.totalTax]).toEqual([116_430_780, 116_430_780]);
  });
  it("부담부증여 매매 토지 · 래치 · useEst 잔재 · 감정 잔재 → 200 · 25,173,500 (원시 플래그로 판정하면 ⑫ 400)", async () => {
    const BG: P = {
      ...LANDB, transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgDonorRelation: "lineal_descendant",
      acquisitionCause: "purchase", acquisitionDate: "1985-06-01", bgMarketValueAtTransfer: "500,000,000", bgMortgageDebtAmount: "200,000,000",
      bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "100,000,000",
    };
    for (const extra of [{}, { isAppraisalAcquisition: true }]) {
      const s = await runSingle(mk({ ...BG, ...extra, useEstimatedAcquisition: true, pre1990Enabled: true }, { contractTotalPrice: "" }));
      expect([s.status, s.totalTax]).toEqual([200, 25_173_500]);
    }
  });
});

describe("[P6] 다건 ④ 3키 — 단건 `hasPre1990` 갈래와 같다 (Q-3 a)", () => {
  it("의제취득일 전 상속 1980 · 래치 · useEst false → 다건 본문 acquisitionPrice 0 · acquisitionMethod actual · standardPriceAtTransfer 80,000,000", async () => {
    const f = mk({ ...INH1980, pre1990Enabled: true });
    const p = ((await buildMultiBody([f])).properties as Record<string, unknown>[])[0];
    const s = await runSingle(f);
    const sb = s.body as Record<string, unknown>;
    expect([p.acquisitionPrice, p.acquisitionMethod, p.standardPriceAtTransfer]).toEqual([0, "actual", 80_000_000]);
    expect([p.acquisitionPrice, p.acquisitionMethod, p.standardPriceAtTransfer]).toEqual([sb.acquisitionPrice, sb.acquisitionMethod, sb.standardPriceAtTransfer]);
  });
  it("매매 · 환산 · 래치 → 다건 본문 acquisitionMethod actual (단건과 같다 · 엔진 STEP 0.4가 환산)", async () => {
    const p = ((await buildMultiBody([mk({ ...BUY, useEstimatedAcquisition: true, fixedAcquisitionPrice: "", pre1990Enabled: true })])).properties as Record<string, unknown>[])[0];
    expect(p.acquisitionMethod).toBe("actual");
  });
});

/**
 * F3·F4 — 이월과세(증여)·신축(자가건축) 토지에는 토지등급 카드가 없다. 매매에서 켠 설정이 남아도 읽지 않는다.
 * 계획서 `docs/00-pm/pre1990-latch-carryover-newbuild.plan.md` Q-1~Q-5 모두 (a) — 사용자 결정 2026-12-26.
 * 법 §97①1호 단서(실가를 확인할 수 없는 경우에 한정하여 환산) · §97의2①1호(취득가액은 증여자의 취득 당시 금액).
 */
const CO_BASE = {
  ...CARRYOVER_DEFAULTS, giftRegistryDate: "2021-06-01", donorAcquisitionDate: "1985-06-01", donorAcquisitionPrice: "100000000",
  useEstimatedAcquisition: false, giftTaxAmount: "60000000", donorCapitalExpenditure: "5000000", giftDateValuation: "600000000",
  donorRelation: "spouse" as const, donorSameHousehold: "no" as const,
};
const F3: P = { ...C, landNature: "standalone", directExpenses: "", fixedAcquisitionPrice: "", acquisitionCause: "carryover_gift", carryover: CO_BASE };
const F4: P = { ...C, landNature: "standalone", acquisitionCause: "newConstruction", occupancyApprovalDate: "1985-06-01" };
const HALF: P = { ownershipNumerator: "1", ownershipDenominator: "2", ownershipRemainderThirdParty: "yes" };

describe("[P7] 술어 — 이월과세·신축은 남은 설정을 읽지 않는다", () => {
  for (const [name, a] of [["이월과세", F3], ["신축", F4]] as const) {
    it(`${name} · 래치 → false (실가 · useEst 잔재 · 부담부증여)`, () => {
      for (const extra of [{}, { useEstimatedAcquisition: true }, { transferType: "burdened_gift" as const, useEstimatedAcquisition: true }])
        expect(hasPre1990LandEstimation(asset({ ...a, ...extra, pre1990Enabled: true }))).toBe(false);
    });
  }
  it("의제취득일 전 상속 → 이월과세·신축 전환 뒤 남은 래치 → false", () => {
    for (const cause of ["carryover_gift", "newConstruction"] as const)
      expect(hasPre1990LandEstimation(asset({ ...INH1980, acquisitionCause: cause, pre1990Enabled: true }))).toBe(false);
  });
});

/** 인수채무 사례의 단건 결과는 증여분·매입분 합산 모양이다(`data.aggregated`). */
const singleTax = (s: Awaited<ReturnType<typeof runSingle>>) =>
  s.totalTax ?? (s.json as { data?: { aggregated?: { totalTax?: number } } }).data?.aggregated?.totalTax;

describe("[P8] route 세액 — 래치 잔재 이월과세·신축 토지 = 래치 지운 계산 (단건 = 다건)", () => {
  const cases: [string, P, number][] = [
    ["F3 실가", F3, 197_010_000],
    ["F3 지분 1/2", { ...F3, ...HALF }, 75_773_500],
    ["F3 숨은 양도시 기준시가 빈칸", { ...F3, standardPriceAtTransfer: "" }, 197_010_000],
    ["F3 인수채무 1억 (수정 전 ⑧ 차단)", { ...F3, carryover: { ...CO_BASE, giftDebtAssumed: true, giftAssumedDebt: "100000000" } }, 177_679_332],
    [
      "F3 일반 환산 (수정 전 ⑧ 0건 · ⑫ 400)",
      { ...F3, carryover: { ...CO_BASE, donorAcquisitionPrice: "", useEstimatedAcquisition: true, estimationMode: "general", donorStandardPriceAtAcquisition: "30000000", donorStandardPriceAtTransfer: "150000000" } },
      173_368_800,
    ],
    ["F4 실가", F4, 216_414_000],
    ["F4 지분 1/2", { ...F4, ...HALF }, 93_329_500],
    ["F4 숨은 양도시 기준시가 빈칸", { ...F4, standardPriceAtTransfer: "" }, 216_414_000],
  ];
  for (const [name, a, want] of cases) {
    it(`${name} → ${want.toLocaleString()}`, async () => {
      const f = mk({ ...a, pre1990Enabled: true }, oc);
      expect(issues(f)).toEqual([]);
      const s = await runSingle(f);
      const m = await runMulti([f]);
      expect([s.status, singleTax(s), m.status, m.totalTax]).toEqual([200, want, 200, want]);
      expect((s.body as Record<string, unknown>).pre1990Land).toBeUndefined();
      expect(singleTax(await runSingle(mk({ ...a, pre1990Enabled: false }, oc)))).toBe(want);
    });
  }
  const bundle = (a: P, latch: boolean) => {
    const house = { ...makeDefaultAsset(2), assetId: "h", addressJibun: "테스트 9", regionCode: "1168010100", assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "300000000", actualSalePrice: "600000000", standardPriceAtTransfer: "400000000", useEstimatedAcquisition: false } as AssetForm;
    const f = mk(a, { ...oc, contractTotalPrice: "1500000000", assetSplitMode: "companion", bundledSaleMode: "actual" });
    f.assets = [{ ...makeDefaultAsset(1), ...a, assetId: "l", pre1990Enabled: latch } as AssetForm, house];
    return f;
  };
  for (const [name, a, want] of [["F3", F3, 310_662_000], ["F4", F4, 330_066_000]] as const) {
    it(`${name} 함께 양도 첫째 자산 → ${want.toLocaleString()} (설정 켬 = 끔)`, async () => {
      for (const latch of [true, false]) {
        const s = await runSingle(bundle(a, latch));
        expect([s.status, singleTax(s)]).toEqual([200, want]);
      }
    });
  }
});
