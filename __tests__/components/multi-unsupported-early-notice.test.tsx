/**
 * 연간 합산이 계산하지 않는 건을 **자산 목록·편집 화면에서** 바로 알린다.
 * 종전: 국외 건만 목록에 안내가 있었고, 겸용주택·입주권 등은 공통 설정에서 「세액 계산」을 눌러야 사유가 나왔다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/transfer-tax/multi",
  useSearchParams: () => new URLSearchParams(),
}));

import { StepList } from "@/app/calc/transfer-tax/multi/MultiTransferSteps";
import { MultiUnsupportedEditNotice } from "@/components/calc/transfer/MultiUnsupportedEditNotice";
import { createDefaultTransferFormData, useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import type { MultiTransferFormData, PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import { validateMultiSettings } from "@/lib/calc/multi-transfer-tax-validate";
import * as M from "@/lib/calc/multi-transfer-support-messages";
import { MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE } from "@/lib/calc/buyer-paid-tax-scope";
import { MULTI_RELATED_PARTY_PRICE_UNSUPPORTED_MESSAGE } from "@/lib/calc/related-party-price-scope";
import { MULTI_FLAT20_WITH_TAX_REDUCTION_MESSAGE } from "@/lib/calc/multi-flat20-reduction-scope";

type Patch = Record<string, unknown>;
const formOf = (asset: Patch): PropertyItem["form"] => {
  const f = createDefaultTransferFormData();
  f.transferDate = "2026-06-01";
  f.assets[0] = { ...f.assets[0], assetKind: "land", ...asset } as never;
  return f;
};
const item = (id: number, form: PropertyItem["form"]): PropertyItem => ({ propertyId: `p${id}`, propertyLabel: `양도 ${id}번`, form, completionPercent: 100 });
const BLOCKED: [string, Patch, string][] = [
  ["겸용주택", { assetKind: "housing", isMixedUseHouse: true }, M.MULTI_MIXED_USE_UNSUPPORTED_MESSAGE],
  ["재개발", { assetKind: "redevelopment_apt" }, M.MULTI_REDEVELOPMENT_UNSUPPORTED_MESSAGE],
  ["입주권", { assetKind: "right_to_move_in" }, M.MULTI_RIGHT_TO_MOVE_IN_UNSUPPORTED_MESSAGE],
  ["다필지", { parcelMode: true }, M.MULTI_PARCELS_UNSUPPORTED_MESSAGE],
  ["가업상속", { familyBusinessInheritance: {} }, M.MULTI_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE],
  ["특수관계인", { rpSaleCounterparty: "related_person" }, MULTI_RELATED_PARTY_PRICE_UNSUPPORTED_MESSAGE],
  ["매수자 부담", { buyerPaysTransferTax: true }, MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE],
];
const noop = vi.fn();
const list = (properties: PropertyItem[]) =>
  render(<StepList properties={properties} onAdd={noop} onLoad={noop} onEdit={noop} onRemove={noop} onNext={noop} onReset={noop} />);

afterEach(() => {
  cleanup();
  useCalcWizardStore.getState().reset();
});

describe("자산 목록", () => {
  it.each(BLOCKED)("%s: 그 건에만 사유가 뜨고, 「세액 계산」이 내는 사유와 같다", (_n, patch, message) => {
    const properties = [item(1, formOf({})), item(2, formOf(patch))];
    list(properties);
    expect(screen.getAllByTestId("multi-unsupported-list-notice").map((n) => n.textContent)).toEqual([message]);
    expect(screen.getByTestId("multi-unsupported-list-summary").textContent).toContain("「세액 계산」을 할 수 없습니다");
    expect(validateMultiSettings({ properties, taxYear: 2026 } as unknown as MultiTransferFormData)).toBe(`"양도 2번": ${message}`);
  });
  it("한 건에 자산이 여럿이면 알린다", () => {
    const f = formOf({});
    f.assets = [f.assets[0], { ...f.assets[0], assetId: "b" }];
    list([item(1, f)]);
    expect(screen.getByTestId("multi-unsupported-list-notice").textContent).toBe(M.MULTI_COMPANION_UNSUPPORTED_MESSAGE);
  });
  it("§98 20% 주택과 수용 토지가 함께 있으면 §98 건에 알린다", () => {
    list([item(1, formOf({ reductions: [{ type: "public_expropriation" }] })), item(2, formOf({ assetKind: "housing", reductions: [{ type: "unsold_98" }] }))]);
    expect(screen.getAllByTestId("multi-unsupported-list-notice").map((n) => n.textContent)).toEqual([MULTI_FLAT20_WITH_TAX_REDUCTION_MESSAGE]);
  });
  it("짝 — 계산하는 건만 있으면(미분양주택 감면 포함) 안내가 없다", () => {
    list([item(1, formOf({})), item(2, formOf({ assetKind: "housing", reductions: [{ type: "unsold_98" }] })), item(3, formOf({ assetKind: "housing", acquisitionDate: "2013-01-15", reductions: [{ type: "unsold_98_7" }] }))]);
    expect(screen.queryByTestId("multi-unsupported-list-notice")).toBeNull();
    expect(screen.queryByTestId("multi-unsupported-list-summary")).toBeNull();
  });
});

describe("편집 화면", () => {
  const show = (live: PropertyItem["form"], saved = [item(1, formOf({}))]) => {
    useCalcWizardStore.setState({ formData: live });
    render(<MultiUnsupportedEditNotice properties={saved} activeIndex={0} />);
  };
  it("저장 전이라도 지금 고른 값으로 알리고, 되돌리면 사라진다", () => {
    show(formOf({ assetKind: "housing" }));
    expect(screen.queryByTestId("multi-unsupported-edit-notice")).toBeNull();
    act(() => useCalcWizardStore.setState({ formData: formOf({ assetKind: "housing", isMixedUseHouse: true }) }));
    expect(screen.getByTestId("multi-unsupported-edit-notice").textContent).toContain(M.MULTI_MIXED_USE_UNSUPPORTED_MESSAGE);
    act(() => useCalcWizardStore.setState({ formData: formOf({ assetKind: "housing" }) }));
    expect(screen.queryByTestId("multi-unsupported-edit-notice")).toBeNull();
  });
  it("입력 칸 옆에 이미 안내가 있는 매수자 부담은 겹쳐 띄우지 않는다", () => {
    show(formOf({ buyerPaysTransferTax: true }));
    expect(screen.queryByTestId("multi-unsupported-edit-notice")).toBeNull();
  });
});
