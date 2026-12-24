/**
 * 의제취득일(1985.1.1.) 전 상속·증여 상가 · 의제취득일 전 상속 일반건물 — 일괄양도 안분 키와 ③ 환산 분모는 한 칸(합계)이다 (V-9 PR-B).
 * 계획서 docs/00-pm/building-std-pre-deemed-key.plan.md §4.4 · §7.1 PR-B · 사용자 결정 2026-12-24 Q-1·Q-3·Q-4 a.
 *
 * 수정 전: 이 자산들은 `derivedSaleStdKind`가 빼서 판매 블록이 토지용 「단가 × 면적」 위젯이었다 — 조회하면 안분 키와 ③ 분모가 함께 토지분(300M)으로 덮였다.
 * 수정 뒤: 상가 = 양도시 ㎡당 호별고시가 × round2(전용 + 공유)(다목) · 일반건물 = gb 칸 합(가목 + 나목). 합계는 자산 패치 시점에 `withBuildingStdTotals`가 쓴다.
 *
 * 화면 경로 그대로 — 자산 패치(`withBuildingStdTotals`) → ⑧(`collectStepIssues`) → ④(`captureBody`) → ⑫~⑭(route POST). 세율 mock.
 * 시료 S(계획서 §1): 상속(증여)일 1980-01-01 · ① 평가액(증여 신고가액) 5천만 · ③ 분자 3천만 · 상가 전용 100 + 공유 50 · 양도시 ㎡당 3,000,000
 *        + 토지 매수 2020-06-01 · 취득가액 1억 · 안분 키 3억 · 계약 총액 10억 · 양도일 2026-02-16.
 */
import { describe, expect, it, vi } from "vitest";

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
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { allIssues } from "../calc/_helpers/redev-one-house-route";
import { captureBody } from "../calc/_helpers/redev-one-house-route";
import { postTransfer } from "../calc/_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import { withBuildingStdTotals } from "@/lib/calc/building-std-two-parts";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const CB_INH: Loose = {
  addressJibun: "서울 강남구 테스트동 1-1", assetKind: "commercial_building", acquisitionCause: "inheritance", acquisitionDate: "1980-01-01",
  inheritanceStartDate: "1980-01-01", decedentAcquisitionDate: "1975-01-01", transferType: "regular", publishedValueAtInheritance: "50000000",
  standardPriceAtAcq: "30000000", standardPriceAtTransfer: "",
};
const CB_GIFT: Loose = {
  ...CB_INH, acquisitionCause: "gift", inheritanceStartDate: "", publishedValueAtInheritance: "", donorAcquisitionDate: "1975-01-01", fixedAcquisitionPrice: "50000000",
};
/** ① 기본정보 면적 → ③ 양도시 ㎡당 호별고시가 (사용자 입력 순서) */
const CB_PARTS: Partial<AssetForm>[] = [{ cbExclusiveArea: "100" }, { cbSharedArea: "50" }, { cbUnitPriceAtTransfer: "3000000" }];
/** §164⑥ 8칸(취득당시 기준시가 자동) — 면적은 위 CB_PARTS와 같다 */
const CB8: Loose = {
  cbExclusiveArea: "100", cbSharedArea: "50", cbLandArea: "100", cbUnitPriceAtFirstOrAcq: "2000000", cbLandPricePerSqmAtAcq: "500000",
  cbLandPricePerSqmAtFirst: "700000", cbBuildingStdPriceAtAcq: "30000000", cbBuildingStdPriceAtFirst: "40000000", cbAcqBuildingStdBy164_5: true,
};
const BG_MARKET: Loose = {
  transferType: "burdened_gift", bgDonorRelation: "lineal_descendant", bgLendingDepositTotal: "0", bgMortgageDebtAmount: "300000000",
  bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1000000000", actualSalePrice: "",
};
/** 일반건물 상속 1980(계획서 §1.4 시료) — 토지 ㎡당 취득시 100,000 × 100㎡ · 건물 취득시 2천만 · 건물 상속 평가 2천만 · 평가액 5천만 */
const GB_INH: Loose = {
  addressJibun: "서울 강남구 역삼동 1", assetKind: "general_building", acquisitionCause: "inheritance", gbBuildingAcquisitionCause: "inheritance",
  hasSeperateLandAcquisitionDate: false, landAcquisitionDate: "1980-01-01", acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01",
  decedentAcquisitionDate: "1975-01-01", landAcqMode: "actual", buildingAcqMode: "actual", publishedValueAtInheritance: "50000000",
  gbBuildingInheritedValue: "20000000", gbAcqLandPricePerSqm: "100000", gbAcqBuildingValue: "20000000", gbBuildingArea: "100", gbBuildingFootprintArea: "100",
  gbZoneType: "general_residential", standardPriceAtTransfer: "", standardPriceAtAcq: "",
};
/** ③ 일반건물 카드·① 면적 칸 입력 순서 — 토지분 3,000,000 × 100 + 건물 2억 = 5억 */
const GB_PARTS: Partial<AssetForm>[] = [{ gbLandArea: "100" }, { gbTransferLandPricePerSqm: "3000000" }, { gbTransferBuildingValue: "200000000" }];
const LAND: Loose = {
  addressJibun: "서울 강남구 테스트동 2-1", assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2020-06-01", transferType: "regular",
  fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100", landNature: "standalone", standardPriceAtTransfer: "300000000",
};

/** 화면의 자산 패치 그대로 — 패치마다 `withBuildingStdTotals`(CompanionAssetsSection.updateAsset) */
function typed(base: Loose, steps: Partial<AssetForm>[], isNonPrimary = false): Loose {
  let a = { ...makeDefaultAsset(1), ...base } as AssetForm;
  for (const p of steps) a = { ...a, ...withBuildingStdTotals(a, p, { isNonPrimary }) } as AssetForm;
  return a;
}

function form(assets: Loose[], over: Loose = {}): TransferFormData {
  return rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, contractTotalPrice: "1000000000",
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a, assetId: `a${i + 1}` } as AssetForm)),
  }, over)) as TransferFormData;
}

async function run(assets: Loose[], over: Loose = {}) {
  const f = form(assets, over);
  const issues = allIssues(f);
  const body = (await captureBody(f)) as Loose;
  const r = await postTransfer(body);
  const d = (r.json?.data ?? {}) as Loose;
  return {
    fe8: issues.map((i) => i.field), status: r.status, body,
    tax: (d.aggregated?.determinedTax ?? d.result?.determinedTax) as number | undefined,
  };
}
const fe8 = (assets: Loose[], over: Loose = {}) => allIssues(form(assets, over)).map((i) => i.field);
const companionOf = (body: Loose) => (body.companionAssets as Loose[])[0];

describe("B1 상가 의제취득일 전 상속·증여 · 함께 양도 안분 — ③ 호별고시가 → 합계 450,000,000 = 안분 키 = ③ 분모 · 238,110,000", () => {
  for (const [name, base] of [["상속", CB_INH], ["증여", CB_GIFT]] as const) {
    it(`${name} 두 번째 자산(수정 전: 합계를 쓰지 않아 키 빈칸 → ⑧ standardPriceAtTransfer)`, async () => {
      const c = typed(base, CB_PARTS, true);
      expect(c.standardPriceAtTransfer).toBe("450000000");
      const r = await run([LAND, c]);
      expect([r.fe8, r.status]).toEqual([[], 200]);
      const comp = companionOf(r.body);
      expect(comp.standardPriceAtTransfer).toBe(450_000_000);
      expect((comp.inheritedAcquisition as Loose).standardPriceAtTransfer).toBe(450_000_000);
      expect(r.tax).toBe(238_110_000);
    });
    it(`${name} 첫 자산 — 안분 키·③ 분모 450,000,000 · 같은 결정세액(PR-A 뒤)`, async () => {
      const c = typed(base, CB_PARTS);
      const r = await run([c, LAND]);
      expect([r.fe8, r.status]).toEqual([[], 200]);
      expect(r.body.standardPriceAtTransferForApportion).toBe(450_000_000);
      expect((r.body.inheritedAcquisition as Loose).standardPriceAtTransfer).toBe(450_000_000);
      expect(r.tax).toBe(238_110_000);
    });
  }
});

describe("B2·B3 일반건물 의제취득일 전 상속 · 함께 양도 안분 — gb 칸 합 500,000,000이 안분 키 · ③ 칸은 계산에 쓰이지 않는다", () => {
  it("B2 두 번째 자산 — 키 500,000,000 · 228,483,600(수정 전: 키를 쓰지 않아 빈칸 → ⑧ standardPriceAtTransfer · 조회하면 300M → 240,630,000)", async () => {
    const g = typed(GB_INH, GB_PARTS, true);
    expect(g.standardPriceAtTransfer).toBe("500000000");
    const r = await run([LAND, g]);
    expect([r.fe8, r.status]).toEqual([[], 200]);
    expect(companionOf(r.body).standardPriceAtTransfer).toBe(500_000_000);
    expect(r.tax).toBe(228_483_600);
  });
  it("B3 ③ 분자 칸(숨김) 값과 무관 · 빈칸이어도 ⑧이 요구하지 않는다(V-4) — 안분·구분 기재·단건", async () => {
    const taxes = new Set<number | undefined>();
    for (const acq of ["", "30000000", "90000000"]) {
      const g = typed({ ...GB_INH, standardPriceAtAcq: acq }, GB_PARTS, true);
      const r = await run([LAND, g]);
      expect([r.fe8, r.status]).toEqual([[], 200]);
      taxes.add(r.tax);
    }
    expect([...taxes]).toEqual([228_483_600]);
    const g = typed(GB_INH, GB_PARTS, true);
    const actual = await run([{ ...LAND, actualSalePrice: "400000000" }, { ...g, actualSalePrice: "600000000" }], { bundledSaleMode: "actual" });
    expect([actual.fe8, actual.status]).toEqual([[], 200]);
    const single = await run([{ ...typed(GB_INH, GB_PARTS), actualSalePrice: "1000000000" }]);
    expect([single.fe8, single.status]).toEqual([[], 200]);
  });
});

describe("B4·B6 옛 이력(총액 300M만 · 호별고시가 빈칸) — ⑧이 모든 모드에서 cbUnitPriceAtTransfer를 지목한다 (Q-3 a)", () => {
  const OLD = { ...CB_INH, cbExclusiveArea: "100", cbSharedArea: "50", standardPriceAtTransfer: "300000000" };
  it("B4 안분 두 번째 자산(수정 전 통과 → 246,510,000)", () => {
    expect(fe8([LAND, OLD])).toEqual(["cbUnitPriceAtTransfer"]);
  });
  it("B6 단건 · 구분 기재(수정 전 통과)", () => {
    expect(fe8([{ ...OLD, actualSalePrice: "1000000000" }])).toEqual(["cbUnitPriceAtTransfer"]);
    expect(fe8([{ ...LAND, actualSalePrice: "400000000" }, { ...OLD, actualSalePrice: "600000000" }], { bundledSaleMode: "actual" })).toEqual(["cbUnitPriceAtTransfer"]);
  });
  it("호별고시가는 있는데 저장 합계가 다르다 → 같은 칸(옛 총액)", () => {
    expect(fe8([{ ...OLD, cbUnitPriceAtTransfer: "3000000", actualSalePrice: "1000000000" }])).toEqual(["cbUnitPriceAtTransfer"]);
  });
});

describe("B5 단건 상가 의제취득일 전 상속 — ③ 분모 = 합계 450,000,000 · 237,145,400 (수정 전: 합계를 쓰지 않아 분모 빈칸 → ⑧ standardPriceAtTransfer)", () => {
  it("B5", async () => {
    const c = typed({ ...CB_INH, actualSalePrice: "1000000000" }, CB_PARTS);
    expect(c.standardPriceAtTransfer).toBe("450000000");
    const r = await run([c]);
    expect([r.fe8, r.status]).toEqual([[], 200]);
    expect((r.body.inheritedAcquisition as Loose).standardPriceAtTransfer).toBe(450_000_000);
    expect(r.tax).toBe(237_145_400);
  });
  it("B9 대조 — ③ 칸을 모두 비우면(분자·분모 빈칸 · ① 있음 · 8칸 없음) ③을 비교하지 않아 ⑧이 막지 않는다(종전과 같다)", () => {
    expect(fe8([{ ...CB_INH, standardPriceAtAcq: "", cbExclusiveArea: "100", cbSharedArea: "50", actualSalePrice: "1000000000" }])).toEqual([]);
  });
  it("B9′ 분자만 있고 호별고시가 빈칸 → 분모 대신 cbUnitPriceAtTransfer(수정 전 standardPriceAtTransfer — 입력 칸 없는 지목)", () => {
    expect(fe8([{ ...CB_INH, cbExclusiveArea: "100", cbSharedArea: "50", actualSalePrice: "1000000000" }])).toEqual(["cbUnitPriceAtTransfer"]);
  });
});

describe("B7·B8 §164⑥ 8칸 · 호별고시가 빈칸 — ⑧이 clause-a(standardPriceAtTransfer)보다 먼저 부분 칸을 지목한다", () => {
  const PD8 = { ...CB_INH, ...CB8, actualSalePrice: "1000000000" };
  it("B7 단건(수정 전 standardPriceAtTransfer — clause-a 상가 전용 검사)", () => {
    expect(fe8([PD8])).toEqual(["cbUnitPriceAtTransfer"]);
  });
  it("B7 구분 기재 2건 묶음 — 두 번째 자산 · 첫 자산", () => {
    const actual = { bundledSaleMode: "actual" };
    expect(fe8([{ ...LAND, actualSalePrice: "400000000" }, { ...PD8, actualSalePrice: "600000000" }], actual)).toEqual(["cbUnitPriceAtTransfer"]);
    expect(fe8([{ ...PD8, actualSalePrice: "600000000" }, { ...LAND, actualSalePrice: "400000000" }], actual)).toEqual(["cbUnitPriceAtTransfer"]);
  });
  it("B7 호별고시가를 넣으면 통과(합계 450,000,000)", () => {
    expect(fe8([typed(PD8, [{ cbUnitPriceAtTransfer: "3000000" }])])).toEqual([]);
  });
  it("B8 시가 평가 부담부증여 — 부담부증여는 범위 밖 · ⑧ 지목 불변(standardPriceAtTransfer)", () => {
    expect(fe8([{ ...PD8, ...BG_MARKET }])).toEqual(["standardPriceAtTransfer"]);
  });
});
