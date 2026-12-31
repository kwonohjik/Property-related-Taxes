/**
 * 매수자 부담 양도소득세 합산 — 폼 ①~⑧ · 요청 본문 · 결과 표시 ⑥⑦ (계획서 docs/00-pm/transfer-buyer-paid-tax.plan.md)
 * 결과 시료는 폼 → ④ 본문 → 실제 route 응답이다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextRequest } from "next/server";

let path = "/calc/transfer-tax";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => path,
}));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: string[], d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { BuyerPaidTaxSection } from "@/components/calc/transfer/BuyerPaidTaxSection";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { buildSingleFilingHeadPdfRows } from "@/components/calc/results/transfer/filing-head-pdf-rows";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { BUYER_PAID_TAX_MESSAGES, MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE } from "@/lib/calc/buyer-paid-tax-scope";
import { validateBuyerPaidTax } from "@/lib/calc/buyer-paid-tax-form";
import { validateMultiSupportedMode } from "@/lib/calc/multi-transfer-tax-validate";
import { aggregateBlockedReason, canAggregateFromHistory, selectAggregateCandidates } from "@/lib/calc/transfer-aggregate-entry";
import { BUYER_PAID_TAX_RELIEF_REFERENCE_NOTE, buyerPaidTaxPdfLines } from "@/lib/tax-engine/transfer-buyer-paid-tax-display";
import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";
import { makeDefaultAsset, migrateAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { CalculationRecord } from "@/lib/storage/types";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";

beforeEach(() => {
  path = "/calc/transfer-tax";
});
afterEach(cleanup);

const ON: Partial<AssetForm> = { buyerPaysTransferTax: true, buyerPaidTaxScope: "with_surtaxes" };
/** 교재 — 분양권 5억 · 2025.8.7. 당첨 · 2.3억 납입 */
function form(asset: Partial<AssetForm> = ON, over: Partial<TransferFormData> = {}): TransferFormData {
  const a: AssetForm = {
    ...makeDefaultAsset(1), assetKind: "presale_right", acquisitionCause: "purchase", acquisitionDate: "2025-08-07",
    fixedAcquisitionPrice: "230000000", actualSalePrice: "500000000", ...asset,
  };
  return { ...createDefaultTransferFormData(), transferDate: "2026-02-16", contractTotalPrice: "500000000", assets: [a], ...over } as TransferFormData;
}
const post = async (body: unknown) => {
  const res = await POST(new NextRequest("http://l/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() };
};
async function calc(f: TransferFormData): Promise<TransferTaxResult> {
  const { status, json } = await post(buildTransferTaxRequestBody(f));
  expect(status, JSON.stringify(json.error)).toBe(200);
  return json.data.result;
}
const validate = (f: TransferFormData) => validateBuyerPaidTax(f, "자산 1", buildTransferTaxRequestBody);

describe("①②③④ 폼 상태·본문", () => {
  it("신규 자산은 꺼짐·미선택, 옛 자산은 정규화로 채워지고 유효한 값은 남는다", () => {
    expect(makeDefaultAsset(1)).toMatchObject({ buyerPaysTransferTax: false, buyerPaidTaxScope: "" });
    const legacy: Record<string, unknown> = { ...makeDefaultAsset(1) };
    delete legacy.buyerPaysTransferTax;
    delete legacy.buyerPaidTaxScope;
    expect(migrateAsset(legacy as never)).toMatchObject({ buyerPaysTransferTax: false, buyerPaidTaxScope: "" });
    expect(migrateAsset({ ...makeDefaultAsset(1), ...ON } as never)).toMatchObject(ON);
  });
  it("꺼지면 키가 없고, 켜면 매매대금 + 두 키를 싣는다", () => {
    const off = buildTransferTaxRequestBody(form({}));
    expect("buyerPaysTransferTax" in off || "buyerPaidTaxScope" in off).toBe(false);
    expect(buildTransferTaxRequestBody(form())).toMatchObject({ ...ON, transferPrice: 500_000_000 });
  });
  it("정규화를 거치지 않은 옛 자산(수정신고 진입)도 꺼짐으로 읽는다", () => {
    const f = form({ buyerPaysTransferTax: undefined as never, buyerPaidTaxScope: undefined as never });
    expect("buyerPaysTransferTax" in buildTransferTaxRequestBody(f)).toBe(false);
    expect(validate(f)).toBeNull();
  });
});

describe("⑧ ↔ ⑫ 같은 판정", () => {
  const M = BUYER_PAID_TAX_MESSAGES;
  it.each<[string, TransferFormData, string | null]>([
    ["교재", form(), null],
    ["미응답", form({ buyerPaysTransferTax: true }), M.scope_required],
    ["상업용건물", form({ ...ON, assetKind: "commercial_building" }), M.asset_type],
    ["일반건물", form({ ...ON, assetKind: "general_building" }), M.asset_type],
    ["재개발 신축주택", form({ ...ON, assetKind: "redevelopment_apt" }), M.asset_type],
    ["겸용", form({ ...ON, assetKind: "housing", isMixedUseHouse: true }), M.asset_type],
    ["부담부증여", form({ ...ON, assetKind: "land", transferType: "burdened_gift" }), M.burdened_gift],
    ["특수관계인 양도측", form({ ...ON, assetKind: "land", rpSaleCounterparty: "related_person", rpSaleMarketValue: "100000000" }), M.related_sale],
    ["함께 양도", form(ON, { assets: [form().assets[0], { ...form({}).assets[0], assetId: "b" }] }), M.companion],
    ["둘째 자산에만 켬", form(ON, { assets: [form({}).assets[0], { ...form().assets[0], assetId: "b" }] }), M.companion],
  ])("%s", async (_n, f, message) => {
    const fe = validate(f);
    if (message === null) expect(fe).toBeNull();
    else expect(fe).toContain(message);
    const { status, json } = await post(buildTransferTaxRequestBody(f));
    if (message === null) expect(status).toBe(200);
    else {
      expect(status).toBe(400);
      expect(JSON.stringify(json.error.fieldErrors)).toContain(message);
    }
  });
  it("다건 — 화면도 같은 문구로 막는다", () => {
    expect(validateMultiSupportedMode(form())).toBe(MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE);
    expect(validateMultiSupportedMode(form({}))).toBeNull();
  });
});

describe("⑤ 입력 섹션", () => {
  function Host({ isPrimary = true }: { isPrimary?: boolean }) {
    const asset = useCalcWizardStore((s) => s.formData.assets[0]);
    return (
      <BuyerPaidTaxSection asset={asset} isPrimary={isPrimary}
        onChange={(p) => useCalcWizardStore.setState((s) => ({ formData: { ...s.formData, assets: [{ ...s.formData.assets[0], ...p }] } }))} />
    );
  }
  const show = (f: TransferFormData, isPrimary = true) => {
    useCalcWizardStore.setState({ formData: f });
    render(<Host isPrimary={isPrimary} />);
  };
  it("켜면 부담 범위를 묻고 양도가액 칸 값은 바꾸지 않는다", () => {
    show(form({}));
    expect(screen.queryByTestId("buyer-paid-tax-scope")).toBeNull();
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(screen.getByRole("radio", { name: /양도소득세만/ }));
    const f = useCalcWizardStore.getState().formData;
    expect(f.assets[0]).toMatchObject({ buyerPaysTransferTax: true, buyerPaidTaxScope: "income_only", actualSalePrice: "500000000" });
    expect(f.contractTotalPrice).toBe("500000000");
    expect(screen.getByTestId("buyer-paid-tax-section").textContent).toContain("매매대금만 넣으세요");
  });
  it("토글 설명의 해석 번호는 양도일로 갈린다", () => {
    show(form({}));
    expect(screen.getByTestId("buyer-paid-tax-section").textContent).toContain("조세정책과-2048");
    cleanup();
    show(form({ acquisitionDate: "2024-05-01" }, { transferDate: "2024-11-06" }));
    expect(screen.getByTestId("buyer-paid-tax-section").textContent).toContain("재일46014-3077");
  });
  it("범위 밖 — 꺼져 있으면 이유만, 켜져 있으면 끌 수 있다", () => {
    show(form({ assetKind: "general_building" }));
    expect(screen.getByTestId("buyer-paid-tax-unsupported").textContent).toContain(BUYER_PAID_TAX_MESSAGES.asset_type);
    expect(screen.queryByRole("switch")).toBeNull();
    cleanup();
    show(form({ ...ON, assetKind: "general_building" }));
    expect(screen.getByTestId("buyer-paid-tax-issue")).toBeTruthy();
    fireEvent.click(screen.getByRole("switch"));
    expect(useCalcWizardStore.getState().formData.assets[0].buyerPaysTransferTax).toBe(false);
  });
  it("다건 화면은 이유를 보이고, 첫 자산이 아닌 카드는 켠 값이 있을 때만 그린다", () => {
    path = "/calc/transfer-tax/multi";
    show(form({}));
    expect(screen.getByTestId("buyer-paid-tax-unsupported").textContent).toContain("다건 합산");
    cleanup();
    path = "/calc/transfer-tax";
    show(form({}), false);
    expect(screen.queryByRole("switch")).toBeNull();
    cleanup();
    show(form(), false);
    expect(screen.getByRole("switch")).toBeTruthy();
  });
});

describe("⑥⑦ 표시", () => {
  const view = (r: TransferTaxResult, f: TransferFormData) =>
    render(<TransferTaxResultView result={r} formData={f} onReset={() => {}} onBack={() => {}} onContinueToMulti={() => {}} />);

  it("교재 — 카드·신고서·PDF 머리 행의 양도가액이 모두 합산액이고 취득가액은 2.3억", async () => {
    const f = form();
    const r = await calc(f);
    view(r, f);
    const formula = "양도가액 1,395,543,478 = 매매대금 500,000,000 + 매수자 부담세액 895,543,478";
    expect(screen.getByTestId("buyer-paid-tax-formula").textContent).toContain("895,543,478");
    expect(screen.getByTestId("buyer-paid-tax-card").textContent).toContain("조세정책과-2048");
    expect(document.body.textContent).toContain(formula);
    expect(screen.getByTestId("buyer-paid-tax-multi-note")).toBeTruthy();
    const head = JSON.stringify(buildSingleFilingHeadPdfRows({ result: r, formData: f }));
    expect(head).toContain("1,395,543,478");
    expect(head).toContain("230,000,000");
    expect(head).not.toContain("500,000,000");
    expect(buyerPaidTaxPdfLines(r.buyerPaidTaxAddition, []).join()).toContain(formula);
    expect(buyerPaidTaxPdfLines(r.buyerPaidTaxAddition, [formula]).join()).not.toContain(formula);
  });
  it("비과세 — 더할 세액이 없다고 알린다", async () => {
    const f = form({ ...ON, assetKind: "housing", acquisitionDate: "2018-01-01", actualSalePrice: "900000000" }, {
      contractTotalPrice: "900000000", isOneHousehold: true, householdHousingCount: "1", residencePeriodMonths: "60",
      householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    } as Partial<TransferFormData>);
    const r = await calc(f);
    expect(r.isExempt).toBe(true);
    view(r, f);
    expect(screen.getByTestId("buyer-paid-tax-card").textContent).toContain("더할 금액이 없습니다");
  });
  it("완화 여부 미응답 중과 주택 — 병기 세액의 양도가액이 다르다는 안내가 화면에 뜬다", async () => {
    const f = form({ ...ON, assetKind: "housing", acquisitionDate: "2015-01-01", actualSalePrice: "2000000000", fixedAcquisitionPrice: "500000000" }, {
      transferDate: "2027-06-15", contractTotalPrice: "2000000000", isOneHousehold: true, householdHousingCount: "3", isRegulatedArea: true,
    } as Partial<TransferFormData>);
    const r = await calc(f);
    expect(r.surchargeReliefReference).toBeDefined();
    view(r, f);
    expect(document.body.textContent).toContain(BUYER_PAID_TAX_RELIEF_REFERENCE_NOTE);
  });
  it("입주권(토지 출자·청산금 납부) — 신고서·사이드바가 합산 양도가액", async () => {
    const f = form({
      ...ON, assetKind: "right_to_move_in", acquisitionDate: "2002-04-09", actualSalePrice: "520000000", fixedAcquisitionPrice: "",
      redevSubject: "right", redevApprovalLawBasis: "urban_renovation_art_74", redevOriginalAssetType: "land", redevSettlementDirection: "pay",
      redevApprovalDate: "2018-10-23", redevRightsValue: "300000000", redevSettlementAmount: "90000000", redevPreApprovalExpenses: "0",
      redevActualAcquisitionPrice: "100000000", redevExemptionEligibleAtApproval: "no", redevLandHouseholdOwnedBuilding: "no",
    } as Partial<AssetForm>, { transferDate: "2026-03-02", contractTotalPrice: "520000000" });
    const r = await calc(f);
    const e = r.buyerPaidTaxAddition!;
    expect(e.buyerPaidTax).toBeGreaterThan(0);
    expect(Math.abs(r.determinedTax + r.localIncomeTax - e.buyerPaidTax)).toBeLessThanOrEqual(3);
    expect(JSON.stringify(buildSingleFilingHeadPdfRows({ result: r, formData: f }))).toContain(e.adjustedTransferPrice.toLocaleString("ko-KR"));
    expect(computeTransferPerAssetSummary(f, { mode: "single", result: r } as never).rows[0].salePrice).toBe(e.adjustedTransferPrice);
  });
  it("끈 계산은 카드도 문구도 없다", async () => {
    const f = form({});
    view(await calc(f), f);
    expect(screen.queryByTestId("buyer-paid-tax-card")).toBeNull();
    expect(screen.queryByTestId("buyer-paid-tax-multi-note")).toBeNull();
  });
  it("사이드바 — 계산 전 매매대금 + 안내, 계산 후 합산 양도가액 · 환산은 계산 전 «계산 후 표시»", async () => {
    const f = form();
    expect(computeTransferPerAssetSummary(f, null).rows[0]).toMatchObject({ salePrice: 500_000_000, saleTransferNote: "매매대금 · 부담세액은 계산 후 합산" });
    const r = await calc(f);
    expect(computeTransferPerAssetSummary(f, { mode: "single", result: r } as never).rows[0]).toMatchObject({
      salePrice: 1_395_543_478, acqPrice: 230_000_000, saleTransferNote: "매수자 부담세액 합산",
    });
    const est: Partial<AssetForm> = { assetKind: "land", useEstimatedAcquisition: true, fixedAcquisitionPrice: "", standardPriceAtAcq: "200000000", standardPriceAtTransfer: "500000000" };
    expect(computeTransferPerAssetSummary(form(est), null).rows[0]).toMatchObject({ acqPrice: 200_000_000, acqPending: false });
    expect(computeTransferPerAssetSummary(form({ ...est, ...ON }), null).rows[0]).toMatchObject({ acqPrice: 0, acqPending: true });
  });
});

describe("이력 → 다건 합산", () => {
  const rec = (id: string, f: TransferFormData) =>
    ({ id, taxType: "transfer", inputData: f, resultData: { mode: "single", result: { determinedTax: 1, localIncomeTax: 0 } }, clientId: null }) as unknown as CalculationRecord;
  it("켠 이력은 합산 진입이 없고, 후보 목록에는 이유와 함께 남는다", () => {
    const off = rec("a", form({}));
    const on = rec("b", form());
    expect([canAggregateFromHistory(off), canAggregateFromHistory(on)]).toEqual([true, false]);
    expect(selectAggregateCandidates([off, on], off).map((c) => c.disabledReason)).toEqual([null, "매수자 부담 양도소득세 합산 — 다건 합산 미지원"]);
    expect([aggregateBlockedReason(off), aggregateBlockedReason(on)]).toEqual([null, "매수자 부담 양도소득세 합산 — 다건 합산 미지원"]);
  });
});
