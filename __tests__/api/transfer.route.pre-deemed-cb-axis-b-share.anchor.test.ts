/**
 * 축 B(같은 상가를 지분으로 나눈 묶음)의 둘째 이후 지분 카드 — 의제취득일(1985.1.1.) 전 상속·증여 상가의 ③ 환산 분모 (V-9 PR-B 코드 리뷰 반영).
 * 계획서 docs/00-pm/building-std-pre-deemed-key.plan.md §14.8.
 *
 * PR-B는 ③ 분모 칸을 「양도시 ㎡당 호별고시가(`cbUnitPriceAtTransfer`) + 읽기 전용 합계」로 바꿨다. 그런데 지분 카드에서 그 칸은 물건 단위 칸이라
 * ④·⑧ 병합(`mergePrimaryBasic`)이 자산 1 값으로 덮고, 자산 1(매매 · 실지거래가액)에는 그 칸이 화면에 없다 — ⑧이 `cbUnitPriceAtTransfer`를
 * 지목한 채 풀 수 없는 막다른 길이었다. 수정 뒤: 지분 카드는 PR-B 전처럼 자기 ③ 분모 칸(`standardPriceAtTransfer` 총액)을 받는다(계획서 R-5 범위 밖 유지).
 *
 * 화면 경로 그대로 — ⑧(`allIssues`) → ④(`captureBody`) → ⑫~⑭(route POST). 세율 mock.
 * 시료: 자산 1 = 상가 매매 60%(2015 · 실지 1억 · 전용 50 + 공유 20) · 자산 2 = 같은 상가 40% 상속(증여) 1980 · 평가액 5천만 · ③ 분자 3천만 · 양도 10억 · 2023-02-16.
 * 오라클: PR-B 전(ff32375db 소스)에서 같은 입력 — 280,000,000이면 ⑧ 0 · 200 · 양도차익 [540,000,000, 356,782,858] · 300,000,000이면 [540,000,000, 359,640,000].
 */
import { describe, expect, it, vi } from "vitest";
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

/** 자산 1 — 매매 · 실지거래가액. 축 B 첫 카드에는 양도시 ㎡당 호별고시가 칸이 없다(DOM 짝 파일). */
const PRIMARY: Loose = {
  assetId: "p", addressJibun: "서울 강남구 테스트동 1-1", assetKind: "commercial_building", acquisitionCause: "purchase", acquisitionDate: "2015-01-01",
  actualSalePrice: "1000000000", fixedAcquisitionPrice: "100000000", ownershipNumerator: "60", ownershipDenominator: "100",
  cbLandArea: "100", cbExclusiveArea: "50", cbSharedArea: "20",
};
/** 자산 2 — 지분 카드(저장된 자산 종류는 기본값 «주택» · ①②는 자산 1에서 병합) */
const SHARE_INH: Loose = {
  assetId: "s", ownershipNumerator: "40", ownershipDenominator: "100", acquisitionCause: "inheritance", acquisitionDate: "1980-01-01",
  inheritanceStartDate: "1980-01-01", decedentAcquisitionDate: "1975-01-01", publishedValueAtInheritance: "50000000", standardPriceAtAcq: "30000000",
};
const SHARE_GIFT: Loose = {
  ...SHARE_INH, acquisitionCause: "gift", inheritanceStartDate: "", publishedValueAtInheritance: "", donorAcquisitionDate: "1975-01-01", fixedAcquisitionPrice: "50000000",
};
/** 상속 1980 상가를 자산 1로 둔 축 B — 첫 카드는 PR-B 대상 그대로(③ 호별고시가 칸 · 합계) */
const PRIMARY_INH: Loose = {
  ...SHARE_INH, assetId: "p", addressJibun: "서울 강남구 테스트동 1-1", assetKind: "commercial_building", actualSalePrice: "1000000000",
  ownershipNumerator: "60", ownershipDenominator: "100", cbLandArea: "100", cbExclusiveArea: "50", cbSharedArea: "20",
};
const SHARE_PURCHASE: Loose = { assetId: "s", ownershipNumerator: "40", ownershipDenominator: "100", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "100000000" };

/** 화면의 자산 패치 그대로 — 패치마다 `withBuildingStdTotals`(CompanionAssetsSection.updateAsset · 지분 카드는 저장값 기준) */
function typed(base: Loose, steps: Partial<AssetForm>[], n: number): Loose {
  let a = { ...makeDefaultAsset(n), ...base } as AssetForm;
  for (const p of steps) a = { ...a, ...withBuildingStdTotals(a, p, { isNonPrimary: n > 1 }) } as AssetForm;
  return a;
}

function form(assets: Loose[]): TransferFormData {
  return rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2023-02-16", filingDate: "2023-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, contractTotalPrice: "1000000000", assetSplitMode: "fractional",
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a } as AssetForm)),
  })) as TransferFormData;
}

async function run(assets: Loose[]) {
  const f = form(assets);
  const body = (await captureBody(f)) as Loose;
  const r = await postTransfer(body);
  const d = (r.json?.data ?? {}) as Loose;
  return {
    fe8: allIssues(f).map((i) => i.field), status: r.status, body,
    gains: (d.aggregated?.properties as Loose[] | undefined)?.map((p) => p.transferGain),
  };
}
const fe8 = (assets: Loose[]) => allIssues(form(assets)).map((i) => `${i.field}:${String(i.message).slice(0, 4)}`);

describe("S1 지분 카드 ③ 분모 칸 280,000,000 — ⑧ 0 · 200 · PR-B 전과 같은 양도차익 (수정 전: 자산 1에 없는 cbUnitPriceAtTransfer를 지목한 막다른 길)", () => {
  for (const [name, share] of [["상속", SHARE_INH], ["증여", SHARE_GIFT]] as const) {
    it(name, async () => {
      const s = typed(share, [{ standardPriceAtTransfer: "280000000" }], 2);
      expect(s.standardPriceAtTransfer).toBe("280000000");
      const r = await run([PRIMARY, s]);
      expect([r.fe8, r.status]).toEqual([[], 200]);
      expect(((r.body.companionAssets as Loose[])[0].inheritedAcquisition as Loose).standardPriceAtTransfer).toBe(280_000_000);
      expect(r.gains).toEqual([540_000_000, 356_782_858]);
    });
  }
});

describe("S2 지분 카드 칸 값 그대로 쓴다 — 자산 1에 호별고시가가 있어도 덮지 않는다(PR-B 전과 같다)", () => {
  it("자산 1 호별고시가 4,000,000(× 70㎡ = 280,000,000) · 지분 카드 300,000,000 → ⑧ 0 · [540,000,000, 359,640,000] (수정 전: 합계와 다르다며 cbUnitPriceAtTransfer)", async () => {
    const p = typed(PRIMARY, [{ cbUnitPriceAtTransfer: "4000000" }], 1);
    expect(p.standardPriceAtTransfer).toBe("280000000");
    const r = await run([p, { ...SHARE_INH, standardPriceAtTransfer: "300000000" }]);
    expect([r.fe8, r.status]).toEqual([[], 200]);
    expect(r.gains).toEqual([540_000_000, 359_640_000]);
  });
  it("지분 카드에서 호별고시가를 넣어도(저장값만 바뀜 · 병합이 자산 1 값으로 덮는다) ③ 분모 요구는 지분 카드의 standardPriceAtTransfer 칸이다 (리뷰 재현 · 수정 전: cbUnitPriceAtTransfer)", () => {
    const p = typed(PRIMARY, [{ cbUnitPriceAtTransfer: "4000000" }], 1);
    const s = typed(SHARE_INH, [{ cbUnitPriceAtTransfer: "4000000" }], 2);
    expect(s.standardPriceAtTransfer).toBe("");
    expect(fe8([p, s])).toEqual(["standardPriceAtTransfer:자산 2"]);
  });
});

describe("S3 지분 카드 ③ 분모 빈칸 — ⑧이 그 카드의 standardPriceAtTransfer 칸을 지목한다(화면에 있는 칸)", () => {
  for (const [name, share] of [["상속", SHARE_INH], ["증여", SHARE_GIFT]] as const) {
    it(`${name} (수정 전: cbUnitPriceAtTransfer — 자산 1·지분 카드 어디에도 입력할 수 없는 칸)`, () => {
      expect(fe8([PRIMARY, share])).toEqual(["standardPriceAtTransfer:자산 2"]);
    });
  }
});

describe("S4 대조 — 축 B 첫 카드가 의제취득일 전 상속 상가면 PR-B 그대로(③ 호별고시가 칸 · 옛 총액은 막는다)", () => {
  it("첫 카드 호별고시가 4,000,000 → 합계 280,000,000 · ⑧ 0 · 200", async () => {
    const p = typed(PRIMARY_INH, [{ cbUnitPriceAtTransfer: "4000000" }], 1);
    expect(p.standardPriceAtTransfer).toBe("280000000");
    const r = await run([p, SHARE_PURCHASE]);
    expect([r.fe8, r.status]).toEqual([[], 200]);
    expect((r.body.inheritedAcquisition as Loose).standardPriceAtTransfer).toBe(280_000_000);
  });
  it("첫 카드에 총액만 있는 옛 이력 → cbUnitPriceAtTransfer:자산 1", () => {
    expect(fe8([{ ...PRIMARY_INH, standardPriceAtTransfer: "300000000" }, SHARE_PURCHASE])).toEqual(["cbUnitPriceAtTransfer:자산 1"]);
  });
});
