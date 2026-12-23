/**
 * 축 B(지분 분할) × 부담부증여 · 건물(토지 제외) — 둘째 지분부터 「이 지분의 취득시 기준시가」 = 토지분 + 건물분(V-1).
 * 계획서 `docs/00-pm/building-std-bg-share-card-two-parts.plan.md` (Q-1 a · Q-2 a). 짝: __tests__/components/bg-share-card-building-std-parts.anchor.test.tsx
 *
 * 종전: 지분 카드 칸이 단가×면적 위젯이라 조회 시 총액에 토지분만 들어갔고(④ `buildingStdPriceAtAcquisition` = 그 총액) ⑧이 통과했다 —
 *   기준시가 평가 48,244,160 · K-5 48,553,328(정상 38,380,880 · 38,747,504).
 * 시료: 자산 1 60%(2015 · PR-3 두 칸) + 지분 2 40%(2018 매매) · 지분 2 취득시 = 2,500,000 × 100㎡ + 1.5억 = 4억.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { allIssues, captureBody } from "../calc/_one-house-pr3a-calc-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type AssetForm, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import { mergePrimaryBasic } from "@/lib/calc/transfer-tax-api-helpers";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Kind = "housing" | "land" | "commercial_building" | "building";
const KINDS: Kind[] = ["housing", "land", "commercial_building", "building"];
const x = (o: Record<string, unknown>) => o as unknown as Partial<AssetForm>;
const FIELD: Record<Kind, string> = { housing: "bgActualAcquisitionTotal", land: "bgActualAcquisitionLand", commercial_building: "bgActualAcquisitionTotal", building: "bgActualAcquisitionTotal" };
const LAND = { landAreaM2: "100", acquisitionArea: "100", transferArea: "100", landNature: "independent", companionLandNature: "independent" };
/** 시가 10억 · 양도시 기준시가 8억 · 취득시 기준시가 4억 — vp2c §17.1과 같은 재료. */
const COMMON = { addressJibun: "서울 강남구 테스트동 1-1", acquisitionCause: "purchase", transferType: "burdened_gift", bgDonorRelation: "lineal_descendant", bgLendingDepositTotal: "0",
  standardPriceAtTransfer: "800000000", standardPriceAtAcq: "400000000", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1000000000", bgAcquisitionMethod: "actual" };
const STD = { bgValuationMode: "sangjeungbeop_standard", bgMarketValueAtTransfer: "", bgAcquisitionMethod: "" };
const K5 = { bgAcquisitionMethod: "converted" };
const debt = (d: number) => ({ bgMortgageDebtAmount: String(d), bgMortgageSetAmount: String(d) });
const pct = (n: number) => ({ ownershipNumerator: String(n), ownershipDenominator: "100" });
/** 건물 기준시가 평가는 증여일 기준시가(상증법 §61①2호) 필수 — 양도시 기준시가와 같은 값(종전 엔진 대체값)이라 세액 불변. 토지·주택·상가에는 싣지 않는다. */
const GIFT_STD = {
  bgGiftBuildingStdPriceAtTransfer: "800000000",
  // 건물(토지 제외)은 기준시가 = 토지분 + 건물분 두 칸이다(계획서 building-std-land-only-other-paths PR-3 · 총액만 있으면 ⑧이 막는다 — Q-4 a).
  //   총액(8억/4억)이 같도록 부분 값을 넣는다 — 세액 불변.
  acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtTransfer: "4000000", buildingStandardPriceAtTransfer: "400000000",
  standardPricePerSqmAtAcq: "2000000", buildingStandardPriceAtAcq: "200000000",
};
const primary = (k: Kind, ...o: Record<string, unknown>[]) =>
  Object.assign({ ...makeDefaultAsset(1) }, x({ assetId: "p", ...COMMON, assetKind: k, acquisitionDate: "2015-01-01", ...(k === "land" ? LAND : {}), ...(k === "building" ? GIFT_STD : {}), [FIELD[k]]: "250000000" }), ...o.map(x)) as AssetForm;
/** 「+ 지분 추가」 기본값 지분 카드 — 양도시 기준시가 칸 없음(빈 값). */
const share = (...o: Record<string, unknown>[]) =>
  Object.assign({ ...makeDefaultAsset(2) }, x({ assetId: "s", acquisitionCause: "purchase", acquisitionDate: "2018-01-01", standardPriceAtAcq: "400000000" }), ...o.map(x)) as AssetForm;
const form = (assets: AssetForm[], over: Record<string, unknown> = {}) =>
  rosterForDeclaredCount(rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
    transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", householdHousingCount: "2", isOneHousehold: false,
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assets, assetSplitMode: "fractional", contractTotalPrice: "1000000000",
  }, over))) as TransferFormData;

async function run(f: TransferFormData) {
  const issues = allIssues(f);
  const body = await captureBody(f);
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
    method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body),
  }));
  const j = (await res.json()) as Loose;
  return { issues, status: res.status, tax: j.data?.aggregated?.determinedTax as number };
}
const fieldsOf = (issues: string[]) => issues.map((i) => i.split(":")[1]);
const MODES = { STD: { ...STD, ...debt(400000000) }, K5: { ...K5, ...debt(400000000) } } as const;
const PARTS = { standardPricePerSqmAtAcq: "2500000", buildingStandardPriceAtAcq: "150000000", standardPriceAtAcq: "400000000" };
const bShare = (...o: Record<string, unknown>[]) => share({ ...pct(40) }, ...o);

describe("V-1 지분 카드 건물 — 취득시 기준시가 두 칸", () => {
  it("B1 부분 값이 있으면 ⑧ 0건 · 결정세액 고정(기준시가 평가 38,380,880 · K-5 38,747,504)", async () => {
    const want = { STD: 38_380_880, K5: 38_747_504 };
    for (const [m, o] of Object.entries(MODES)) {
      const r = await run(form([primary("building", o, pct(60)), bShare(PARTS)]));
      expect(r.issues, m).toEqual([]);
      expect([r.status, r.tax], m).toEqual([200, want[m as keyof typeof want]]);
    }
  });

  it("B2 옛 저장값(총액만 · 건물분 빈칸) → ⑧ 건물분 칸(Q-1 a) — 종전에는 통과해 결정세액 48,244,160", async () => {
    const r = await run(form([primary("building", MODES.STD, pct(60)), bShare({ standardPricePerSqmAtAcq: "2500000", standardPriceAtAcq: "250000000" })]));
    expect(fieldsOf(r.issues)).toEqual(["buildingStandardPriceAtAcq"]);
  });

  it("B3 ㎡당 공시지가 빈칸 → ⑧ ㎡당 칸 · 합계 ≠ 토지분 + 건물분(자산 1 면적을 나중에 고친 경우 — Q-2 a) → ⑧ 건물분 칸", async () => {
    const noLand = await run(form([primary("building", MODES.K5, pct(60)), bShare({ buildingStandardPriceAtAcq: "150000000", standardPriceAtAcq: "400000000" })]));
    expect(fieldsOf(noLand.issues)).toEqual(["standardPricePerSqmAtAcq"]);
    // K-5 총액 검사는 읽기 전용 합계 대신 빠진 부분 칸을 지목한다(총액 칸이 화면에 없다)
    const empty = await run(form([primary("building", MODES.K5, pct(60)), bShare({ standardPriceAtAcq: "" })]));
    expect(fieldsOf(empty.issues)).toEqual(["standardPricePerSqmAtAcq"]);
    // 자산 1 면적 120㎡ — 화면에서는 자산 1 합계를 `updateAsset`이 다시 쓴다(4,000,000×120 + 4억 · 2,000,000×120 + 2억). 지분 카드 합계는 따라가지 않는다(Q-2 a).
    const stale = await run(form([primary("building", MODES.K5, pct(60), { acquisitionArea: "120", transferArea: "120", standardPriceAtTransfer: "880000000", standardPriceAtAcq: "440000000" }), bShare(PARTS)]));
    expect(fieldsOf(stale.issues)).toEqual(["buildingStandardPriceAtAcq"]);
  });

  it("B4 범위 밖 — 시가 + 실지(취득시 기준시가 안 씀)는 지분 카드 칸을 요구하지 않는다 · 주택 지분은 종전 총액 칸", async () => {
    const actual = await run(form([primary("building", debt(400000000), pct(60)), bShare({ standardPriceAtAcq: "" })]));
    expect(actual.issues).toEqual([]);
    const housing = await run(form([primary("housing", MODES.STD, pct(60)), bShare({ standardPriceAtAcq: "250000000" })]));
    expect(fieldsOf(housing.issues)).not.toContain("buildingStandardPriceAtAcq");
    expect(housing.status).toBe(200);
  });
});
