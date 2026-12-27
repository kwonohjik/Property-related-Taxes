/**
 * anchor: SR1225-58 — 위기 취득 주택의 개인지방소득세 병기(사용자 결정 Q-35 (가) · 계획서 E §3.4 E2-58a~i).
 *
 * 소득세는 소득세법 부칙(2008.12.26.) 제14조①로 다주택 중과 가산율을 적용하지 않고, 지방소득세도 같은 판정으로 계산한다(계산은 그대로).
 * 지방세법 부칙(2014.3.24.) 제6조는 2009.3.16.~2012.12.31. 취득 특례를 §103의3①8호 · 9호 자산에만 두므로, ⑩의 가산율을 적용한 금액을 고지에 병기한다.
 *
 * 손계산(과세표준 497,500,000 · 2023년 이후 누진표): 가산 없음 173,060,000 → 지방 17,306,000 · ⑩ 2주택(+20%p) 272,560,000 → 27,256,000 ·
 * ⑩ 3주택 이상(+30%p) 322,310,000 → 32,231,000. 합산(A 497,500,000 + B 400,000,000 = 897,500,000): 가산 없음 341,010,000 · +30%p 610,260,000 → 61,026,000.
 * 재개발 완공 아파트(과세표준 997,500,000 · 3주택): 가산 없음 383,010,000 → 38,301,000 · +30%p 682,260,000 → 68,226,000.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { runMulti, runSingle } from "./_helpers/single-multi-route-parity";
import { C, D, houseForm, row, stepIssues, type J } from "./_helpers/sr1225-e2-forms";
import { run as redev } from "./_helpers/redev-surcharge-engine";
import { calcMixedUseTransferTaxIdN } from "../tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRatesWithHouseEngine } from "../tax-engine/_helpers/mock-rates";
import { mixedUseCase14 } from "../tax-engine/_helpers/mixed-use-fixture";
import { localCrisisSurchargeNotice } from "@/lib/tax-engine/transfer-tax-local-crisis-notice";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(() => vi.unstubAllGlobals());

const NO = { surchargeReliefHouse: "no" };
const crisisNotices = (w: string[] | undefined) => (w ?? []).filter((x) => x.includes("지방세법 §103의3 ⑩의 가산율을 적용하면"));
const single = async (f: J) => {
  expect(stepIssues(f)).toEqual([]);
  const s = await runSingle(f);
  expect(s.status).toBe(200);
  const r = s.r as J;
  return { det: r.determinedTax, local: r.localIncomeTax, notices: crisisNotices(r.warnings) };
};
const three = () => [row("X", "2013-02-01"), row("Y", "2015-01-01"), row("Z", "2016-01-01")];

describe("SR1225-58 위기 취득 주택 — 지방소득세는 그대로 두고 ⑩ 금액을 병기한다", () => {
  it("E2-58a 2010-06-01 취득 · 2주택/3주택 — 지방 17,306,000 그대로 + 27,256,000 / 32,231,000 병기", async () => {
    const two = await single(houseForm("2010-06-01", "2026-06-01", [C()], {}, NO));
    expect([two.det, two.local, two.notices]).toEqual([173_060_000, 17_306_000, [localCrisisSurchargeNotice(27_256_000)]]);
    const t = await single(houseForm("2010-06-01", "2026-06-01", [C(), D()], {}, NO));
    expect([t.det, t.local, t.notices]).toEqual([173_060_000, 17_306_000, [localCrisisSurchargeNotice(32_231_000)]]);
    expect(t.notices[0]).toContain("확인 필요");
    expect(t.notices[0]).toContain("지방세법 부칙(2014.3.24.) 제6조");
  });

  it("E2-58b 창 밖(2009-03-15 · 2013-01-01) — 이미 가산(27,256,000), 고지 없음", async () => {
    for (const acq of ["2009-03-15", "2013-01-01"]) {
      const r = await single(houseForm(acq, "2026-06-01", [C()], {}, NO));
      expect([acq, r.local, r.notices]).toEqual([acq, 27_256_000, []]);
    }
  });

  it("E2-58c 창 양 끝(2009-03-16 · 2012-12-31) — 17,306,000 + 27,256,000 병기", async () => {
    for (const acq of ["2009-03-16", "2012-12-31"]) {
      const r = await single(houseForm(acq, "2026-06-01", [C()], {}, NO));
      expect([acq, r.local, r.notices]).toEqual([acq, 17_306_000, [localCrisisSurchargeNotice(27_256_000)]]);
    }
  });

  it("E2-58d · e 함께 양도 — 신고 전체로 한 번 병기(위기 1건 42,712,000 · 위기 2건 34,101,000 → 61,026,000)", async () => {
    const A = houseForm("2010-06-01", "2026-06-01", three(), {}, NO);
    for (const [bAcq, local] of [["2014-01-01", 42_712_000], ["2011-06-01", 34_101_000]] as const) {
      const B = houseForm(bAcq, "2026-07-01", three(), {}, NO, "900000000", "500000000");
      const m = await runMulti([A, B]);
      expect(m.status).toBe(200);
      const d = m.json.data as J;
      expect([bAcq, d.localIncomeTax, crisisNotices(d.warnings)]).toEqual([bAcq, local, [localCrisisSurchargeNotice(61_026_000)]]);
    }
  });

  it("E2-58f 토지 2010-03-01 · 건물 2010-06-01 분리 취득(4주택) — 17,306,000 + 32,231,000", async () => {
    const SPLIT = {
      hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2010-03-01", landAcqMode: "actual", buildingAcqMode: "actual", landAcquisitionPrice: "300000000",
      buildingAcquisitionPrice: "200000000", landSplitMode: "actual", landTransferPrice: "600000000", buildingTransferPrice: "400000000",
      standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "200000000", acquisitionArea: "100", transferArea: "100",
    };
    const r = await single(houseForm("2010-06-01", "2026-06-01", three(), {}, { ...NO, ...SPLIT }));
    expect([r.det, r.local, r.notices]).toEqual([173_060_000, 17_306_000, [localCrisisSurchargeNotice(32_231_000)]]);
  });

  it("E2-58g 재개발 완공 아파트(종전 주택 2010-06-01 · 3주택) — 명부 있음 · 없음 모두 38,301,000 + 68,226,000", () => {
    for (const roster of [true, false]) {
      const { r, w } = redev("house", { acq: "2010-06-01", transfer: "2026-06-01", completion: "2020-01-01", approval: "2017-06-01", hh: false, roster });
      expect([roster, r.localIncomeTax, crisisNotices(w)]).toEqual([roster, 38_301_000, [localCrisisSurchargeNotice(68_226_000)]]);
    }
  });

  it("E2-58h 명부 없는 겸용(건물 2010-06-01 · 2주택) — 지방 82,211,482 그대로 + 병기 103,965,066(실측 · 같은 사실에 ⑩ 가산율)", () => {
    const calc = (b: string, over: J = {}) =>
      calcMixedUseTransferTaxIdN(3_000_000_000, new Date("2026-06-01"), {
        ...mixedUseCase14(), isOneHouseExempt: false, buildingAcquisitionDate: new Date(b), surchargeFallback: { isRegulatedArea: true, householdHousingCount: 2 }, ...over,
      } as J, makeMockRatesWithHouseEngine()) as J;
    const r = calc("2010-06-01");
    expect([r.total.determinedTax, r.total.localTax]).toEqual([822_114_825, 82_211_482]);
    expect(crisisNotices(r.warnings)).toEqual([localCrisisSurchargeNotice(103_965_066)]);
    // 병기 금액은 같은 사실을 ⑩ 가산율로 다시 계산한 지방소득세다(창 밖 2013-06-01은 보유기간이 달라 104,021,926 — 대조값이 아니다)
    expect(calc("2010-06-01", { assumeLocalCrisisSurcharge: true }).total.localTax).toBe(103_965_066);
    const outside = calc("2013-06-01");
    expect([outside.total.localTax, crisisNotices(outside.warnings)]).toEqual([104_021_926, []]);
  });

  it("E2-58i 비사업용 토지(2010-06-01 취득) — 지방세법 부칙 제6조가 있으므로 병기하지 않는다", async () => {
    const f = houseForm("2010-06-01", "2026-06-01", [], { isRegulatedArea: false }, { assetKind: "land", isNonBusinessLand: true, acquisitionArea: "100", transferArea: "100" });
    const s = await runSingle(f);
    expect(s.status).toBe(200);
    expect(crisisNotices((s.r as J).warnings)).toEqual([]);
  });
});
