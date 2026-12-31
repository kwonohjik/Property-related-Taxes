/**
 * anchor — SR1225-10 (후속): 장기임대주택(「소득세법 시행령」 §155⑳) 카드만 적은 세대의 **양도 주택 취득 경위**.
 *
 * 카드의 임대 호가 중과 주택 수에 들어 2주택인데, 취득 경위 질문은 명부 행만 세어 닫혀 있었다. 두 사실이 계산에 닿지 않았다.
 *  - 원조합원 기존주택 취득일 — 한시 유예(영 §167의10①12호의2) 보유기간의 기산일이자 위기 취득 특례의 취득일
 *  - 상가를 출자한 원조합원 — 위기 취득 특례의 취득 경위 배제(집행기준 104-0-9)
 * 기대값은 같은 임대주택을 명부 1행으로 적은 세대의 값이다. §155① 종전주택 취득일 대체는 짝이 될 명부 주택이 없어 넓히지 않는다.
 *
 * 공통 시료: 강남 주택 7억 → 23억 · 거주 0개월 · 양도일을 따로 적지 않으면 2026-08-20. 금액은 지방소득세 포함.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

import { card, row, mkForm, blockedFields, run } from "./_helpers/sr1225-card-only-forms";
import type { FormArgs, Obj } from "./_helpers/sr1225-card-only-forms";
import { sellingOriginHouseRows } from "@/lib/calc/card-rental-house-count";
import { sellingHousePreviousDateOverride } from "@/lib/calc/selling-house-origin-scope";
import { gracePeriodInScope } from "@/lib/calc/grace-period-scope";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-property-payload";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { validateStepByIndex } from "@/lib/calc/one-house-exemption-validate";
import { validateSurchargeStepByIndex } from "@/lib/calc/multi-house-surcharge-validate";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";

const SHOP: Obj = { acquisitionDate: "2010-06-01", sellingHouseRebuildKind: "original_member_non_house", sellingHouseApprovalDate: "2008-01-01" };
const MEMBER: Obj = { acquisitionDate: "2025-03-01", sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2005-01-01" };
const GRACE: Obj = { gracePeriod: { contractDate: "2026-04-01", isLandPermitTarget: false, permitGranted: false, depositReceiptConfirmed: true } };

const base = (asset: Obj, o: FormArgs = {}): FormArgs => ({ transferDate: "2026-08-20", price: "2300000000", ...o, asset: { fixedAcquisitionPrice: "700000000", ...asset } });
const byCard = (asset: Obj, o: FormArgs = {}) => mkForm(base({ ...asset, ...card() }, o));
const byRow = (asset: Obj, o: FormArgs = {}) => mkForm(base(asset, { ...o, houses: [row("h1")] }));

/** 토지만 출자한 원조합원 완공 아파트(2011-06-01 준공) — 상가 출자 토글과 재개발 카드의 인가일을 읽는다 */
const REDEV_SHOP: Obj = {
  assetKind: "redevelopment_apt", redevSubject: "apt", acquisitionDate: "2005-01-01", fixedAcquisitionPrice: "", redevApprovalLawBasis: "urban_renovation_art_74",
  redevApprovalDate: "2008-05-01", redevOriginalAssetType: "land", redevSettlementDirection: "pay", redevSettlementAmount: "100000000",
  redevRightsValue: "900000000", redevIsSuccessorMember: "no", redevActualAcquisitionPrice: "700000000", redevCompletionDate: "2011-06-01",
  sellingHouseRebuildKind: "original_member_non_house",
};
const menuForm = (f: ReturnType<typeof mkForm>): OneHouseJudgmentFormData =>
  ({ ...createInitialOneHouseJudgmentForm(), transferDate: f.transferDate, assets: f.assets, houses: f.houses }) as OneHouseJudgmentFormData;
const sellingOf = (houses: unknown) => (houses as Obj[] | undefined)?.find((h) => h.id === "selling");
const EXISTING_DATE = "sellingHouseExistingAcquisitionDate";

describe("SR1225-10 카드만 적은 세대 — 양도 주택 취득 경위(명부 1행 세대와 같은 값)", () => {
  it.each([
    ["ORG-1 상가 출자 원조합원 · 위기 취득", SHOP, {}, 1_069_678_500],
    ["ORG-2 원조합원 기존주택 · 경과조치(2026-04-01 계약 · 2026-07-01 양도)", MEMBER, { transferDate: "2026-07-01", form: GRACE }, 1_054_350_000],
    ["ORG-3 원조합원 기존주택 · 한시 유예 기간 안(2026-04-01 양도)", MEMBER, { transferDate: "2026-04-01" }, 1_054_350_000],
    ["ORG-3b 원조합원 기존주택이 위기 취득 기간(2010-01-01) — 경과조치 없이", { ...MEMBER, sellingHouseExistingAcquisitionDate: "2010-01-01" }, {}, 1_054_350_000],
    ["ORG-4 토지 출자 재개발 완공 아파트 · 상가 출자", REDEV_SHOP, {}, 998_178_500],
    ["ORG-5 자가 재건축 — 중과 기산일을 바꾸지 않는다(대조)", { ...MEMBER, sellingHouseRebuildKind: "self_rebuild" }, { transferDate: "2026-07-01", form: GRACE }, 1_069_678_500],
  ] as [string, Obj, FormArgs, number][])("[%s]", async (_id, asset, o, total) => {
    for (const f of [byCard(asset, o), byRow(asset, o)]) {
      expect(blockedFields(f), "⑧").toEqual([]);
      const r = await run(f);
      expect({ total: r.totalTax, count: r.effectiveHouseCount }).toEqual({ total, count: 2 });
    }
  });
});

describe("SR1225-10 취득 경위 — 화면 · 본문 · 검증이 같은 수를 센다", () => {
  const member = byCard(MEMBER, { form: GRACE });
  const noDate = byCard({ ...MEMBER, sellingHouseExistingAcquisitionDate: "" });

  it("④ 단건 · 연간 합산 · 다주택 중과 판정 메뉴가 기존주택 취득일을 싣고, 1주택 판정 메뉴는 싣지 않는다", async () => {
    const want = { originalMemberHouseAcquisitionDate: "2005-01-01" };
    expect(sellingOf((await run(member)).body.houses)).toMatchObject(want);
    expect(sellingOf((buildPropertyPayload(member) as { houses?: unknown }).houses)).toMatchObject(want);
    expect(sellingOf(buildMultiHouseSurchargeApiBody(menuForm(member)).property.houses)).toMatchObject(want);
    expect(sellingOf((buildOneHouseExemptionApiBody(menuForm(member)) as { houses?: unknown }).houses)?.originalMemberHouseAcquisitionDate).toBeUndefined();
  });
  it("⑧ 갈래만 고르고 날짜를 비우면 세 화면이 모두 막는다 — 1주택 판정 메뉴는 카드 임대 호를 세지 않지만 원조합원 토글이 있다(§154⑧1호)", () => {
    expect(blockedFields(noDate)).toEqual([EXISTING_DATE]);
    const fields = (errs: { field: string }[]) => errs.map((e) => e.field).filter((x) => x === EXISTING_DATE);
    expect(fields(validateSurchargeStepByIndex(menuForm(noDate), 2))).toEqual([EXISTING_DATE]);
    expect(fields(validateStepByIndex(menuForm(noDate), 2))).toEqual([EXISTING_DATE]);
  });
  it("한시배제 창 게이트 — 기존주택 취득일로 세어 창 안이면 경과조치 칸을 닫는다(명부 1행 세대와 같다)", () => {
    const td = { transferDate: "2026-04-01" };
    expect([gracePeriodInScope(byCard(MEMBER, td)), gracePeriodInScope(byRow(MEMBER, td))]).toEqual([false, false]);
    expect(gracePeriodInScope(byCard({ acquisitionDate: "2025-03-01" }, td))).toBe(true); // 대조 — 일반 취득은 보유 2년 미만이라 창 밖
  });
  it("한시배제 창 게이트 — 창 안이면 정비구역 답도 요구하지 않는다(기준시가 9천만원 · 명부 1행 세대와 같다)", () => {
    const o = { transferDate: "2026-04-01" };
    const low = { ...MEMBER, standardPriceAtTransfer: "90000000" };
    expect([blockedFields(byCard(low, o)), blockedFields(byRow(low, o))]).toEqual([[], []]);
    expect(blockedFields(byCard({ acquisitionDate: "2025-03-01", standardPriceAtTransfer: "90000000" }, o))).toEqual(["sellingHouseExclusion.redevelopmentZoneAnswer"]);
  });
  it("§155① 종전주택 취득일 대체는 넓히지 않는다 — 명부가 비면 짝이 없다", () => {
    expect(sellingOriginHouseRows(member)).toBe(1);
    expect(sellingHousePreviousDateOverride(member.assets[0], member.houses.length)).toBeUndefined();
  });
  it("카드가 꺼져 있으면 남은 답을 명부 행에 싣지 않는다 — 원조합원 토글은 남으므로 빈 날짜는 막는다(§154⑧1호)", async () => {
    const off = mkForm(base({ ...MEMBER, sellingHouseExistingAcquisitionDate: "", ...card(1, {}, { applyException: false }) }));
    expect(sellingOriginHouseRows(off)).toBe(0);
    expect(blockedFields(off)).toEqual([EXISTING_DATE]);
    expect((await run(off)).body.houses).toBeUndefined();
  });
});
