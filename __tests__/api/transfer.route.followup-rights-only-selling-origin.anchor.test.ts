/**
 * anchor — 다주택 중과 리뷰 후속: **권리만 있는 세대**(다른 주택 0채 · 조합원입주권)의 양도 주택 취득 경위.
 *
 * 입주권 · 분양권은 중과 주택 수에 들어 2주택인데, 취득 경위 질문이 「다른 주택」 수를 명부 행(+ §155⑳ 카드 임대 호)으로만 세어 닫혀 있었다.
 * 저장해 둔 원조합원 · 자가 재건축 답이 전송되지 않아 위기 취득 특례(영 §167의10①15호 등)의 취득 경위 배제가 묻지도 않고 적용됐다.
 * 1세대1주택 판정 메뉴도 권리를 센다 — 이 날짜가 §156의2 · §156의3의 종전주택 취득일이다(`followup-predecessor-house-date` anchor).
 * 그 메뉴는 중과를 판정하지 않으므로 상가 출자 표지는 싣지 않는다.
 *
 * 공통 시료: 강남 주택 3억 → 9억 · 2011-06-01 취득 · 2026-06-01 양도 · 조합원입주권 1개(2022-03-15). 금액은 지방소득세 포함.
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

import { mkForm, blockedFields, run } from "./_helpers/sr1225-card-only-forms";
import type { Obj } from "./_helpers/sr1225-card-only-forms";
import { sellingOriginHouseRows } from "@/lib/calc/card-rental-house-count";
import { sellingHouseOriginQuestionVisible } from "@/lib/calc/selling-house-origin-scope";
import { sellingHousePreviousDateOverride } from "@/lib/calc/selling-house-origin-scope";
import { gracePeriodInScope } from "@/lib/calc/grace-period-scope";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-property-payload";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { validateStepByIndex } from "@/lib/calc/one-house-exemption-validate";
import { validateSurchargeStepByIndex } from "@/lib/calc/multi-house-surcharge-validate";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";

const RIGHT: Obj = { id: "r1", type: "redevelopment_right", acquisitionDate: "2022-03-15", region: "capital", regionCode: "1165010100", memberOrigin: "successor" };
const SHOP: Obj = { sellingHouseRebuildKind: "original_member_non_house", sellingHouseApprovalDate: "2008-01-01" };
const SELF: Obj = { sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: "2005-01-01" };
const EXISTING_DATE = "sellingHouseExistingAcquisitionDate";

const rightsOnly = (asset: Obj = {}, o: { rights?: Obj[]; transferDate?: string } = {}) =>
  mkForm({
    transferDate: o.transferDate ?? "2026-06-01",
    price: "900000000",
    form: { presaleRights: o.rights ?? [RIGHT], householdNoPresaleRightsConfirmed: (o.rights ?? [RIGHT]).length === 0 },
    asset: { fixedAcquisitionPrice: "300000000", acquisitionDate: "2011-06-01", ...asset },
  });
const menuForm = (f: ReturnType<typeof mkForm>): OneHouseJudgmentFormData =>
  ({ ...createInitialOneHouseJudgmentForm(), transferDate: f.transferDate, assets: f.assets, houses: f.houses, presaleRights: f.presaleRights }) as OneHouseJudgmentFormData;
const sellingOf = (houses: unknown) => (houses as Obj[] | undefined)?.find((h) => h.id === "selling");

describe("권리만 있는 세대 — 양도 주택 취득 경위 질문과 값 전송", () => {
  it.each([
    ["상가 출자 원조합원", SHOP, 367_961_000],
    ["자가 재건축(종전 2005-01-01)", SELF, 367_961_000],
    ["대조 — 일반 취득", {}, 236_511_000],
  ] as [string, Obj, number][])("[%s]", async (_l, asset, total) => {
    const f = rightsOnly(asset);
    expect(sellingHouseOriginQuestionVisible(f.assets[0], sellingOriginHouseRows(f))).toBe(true);
    expect(blockedFields(f), "⑧").toEqual([]);
    const r = await run(f);
    expect({ total: r.totalTax, count: r.effectiveHouseCount }).toEqual({ total, count: 2 });
  });

  it("대조 — 단기세율이 이기는 시료(2025-01-10 취득)는 총액이 같다", async () => {
    const short = { acquisitionDate: "2025-01-10" };
    const totals = [(await run(rightsOnly(short))).totalTax, (await run(rightsOnly({ ...short, ...SHOP }))).totalTax];
    expect(totals).toEqual([394_350_000, 394_350_000]);
  });

  it("대조 — 주택 · 권리가 모두 없으면 묻지 않고 싣지 않는다", async () => {
    const f = rightsOnly(SHOP, { rights: [] });
    expect(sellingOriginHouseRows(f)).toBe(0);
    expect((await run(f)).body.houses).toBeUndefined();
  });

  it("⑧ 갈래만 고르고 날짜를 비우면 계산기 · 다주택 중과 · 1주택 판정 메뉴가 모두 막는다", () => {
    const noDate = rightsOnly({ ...SELF, sellingHouseExistingAcquisitionDate: "" });
    expect(blockedFields(noDate)).toEqual([EXISTING_DATE]);
    const fields = (errs: { field: string }[]) => errs.map((e) => e.field).filter((x) => x === EXISTING_DATE);
    expect(fields(validateSurchargeStepByIndex(menuForm(noDate), 2))).toEqual([EXISTING_DATE]);
    expect(fields(validateStepByIndex(menuForm(noDate), 2))).toEqual([EXISTING_DATE]);
  });

  it("④ 연간 합산 · 다주택 중과 판정 메뉴도 싣고, 1주택 판정 메뉴는 싣지 않는다", () => {
    const f = rightsOnly(SHOP);
    const want = { originalMemberNonHouse: true, originalMemberApprovalDate: "2008-01-01" };
    expect(sellingOf((buildPropertyPayload(f) as { houses?: unknown }).houses)).toMatchObject(want);
    expect(sellingOf(buildMultiHouseSurchargeApiBody(menuForm(f)).property.houses)).toMatchObject(want);
    expect(sellingOf((buildOneHouseExemptionApiBody(menuForm(f)) as { houses?: unknown }).houses)?.originalMemberNonHouse).toBeUndefined();
  });

  it("한시배제 창 게이트 — 원조합원 기존주택 취득일로 세어 창 안이면 경과조치 칸을 닫는다(④와 같은 기산일)", () => {
    const member = { acquisitionDate: "2025-03-01", sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2005-01-01" };
    const td = { transferDate: "2026-04-01" };
    expect(gracePeriodInScope(rightsOnly(member, td))).toBe(false);
    expect(gracePeriodInScope(rightsOnly({ acquisitionDate: "2025-03-01" }, td))).toBe(true); // 대조 — 일반 취득은 보유 2년 미만이라 창 밖
  });

  // 카드 안내(「두 특례의 종전주택 취득일에도 이 날짜를 씁니다」)의 근거 — 거주요건(취득 당시 조정대상지역 · 「취득일」로 본다)을 채운 시료.
  it.each(["redevelopment_right", "presale_right"])("%s — 헐기 전 주택 취득일이 일시적 특례의 종전주택 취득일이다", async (type) => {
    const rights = [{ ...RIGHT, type, acquisitionDate: "2023-03-15" }];
    const total = async (asset: Obj) =>
      (await run(rightsOnly({ residencePeriodMonthsAsset: "30", ...asset }, { rights, transferDate: "2025-06-01" }))).totalTax;
    const completed = { acquisitionDate: "2022-09-01" };
    expect([await total(completed), await total({ ...completed, ...SELF }), await total({ acquisitionDate: "2005-01-01" })]).toEqual([236_511_000, 0, 0]);
  });

  it("§155① 종전주택 취득일 대체는 넓히지 않는다 — 명부가 비면 짝이 될 신규 주택이 없다", () => {
    const f = rightsOnly(SELF);
    expect(sellingHousePreviousDateOverride(f.assets[0], f.houses.length)).toBeUndefined();
  });
});
