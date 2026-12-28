/**
 * @vitest-environment jsdom
 *
 * anchor — 「헐고 다시 지은 주택」 토글을 켜고 「헐기 전 주택 취득일」을 비운 입력(사용자 확정 결정).
 * 다른 주택 · 권리 행이 없는 세대도 ⑧이 막는다(원조합원 토글과 같다). 채울 칸(토글)이 화면에 없으면 막지 않는다.
 * 화면마다 「토글이 보이는가」(⑤ 렌더)와 「⑧이 그 칸을 요구하는가」가 같은지 본다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { Step2 } from "@/app/calc/one-house-exemption/steps/Step2";
import { validateStepByIndex } from "@/lib/calc/one-house-exemption-validate";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { isPropertyReady } from "@/lib/calc/multi-transfer-tax-validate";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { HOUSE, LAND, MIX, mkForm, type J } from "../api/_helpers/sr1225-mixed-forms";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

const FIELD = "sellingHouseExistingAcquisitionDate";
const EMPTY = (kind: string) => ({ sellingHouseRebuildKind: kind, sellingHouseExistingAcquisitionDate: "" });
const SELF = EMPTY("self_rebuild");
const price = { actualSalePrice: "800000000" };
const BURDENED = {
  transferType: "burdened_gift", bgDonorRelation: "lineal_descendant", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "800000000",
  bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "500000000", bgLendingDepositTotal: "0", bgMortgageDebtAmount: "300000000",
};

/** 계산기 1단계(Step4) ⑧ */
const calcBlocked = (f: TransferFormData) => collectStepIssues(1, f).some((i) => i.field === FIELD);
const toggleShown = () => screen.queryByTestId("self-rebuild-toggle") !== null;

const CALC: [string, J][] = [
  ["단건", { n: 0, assets: [HOUSE({ ...SELF, ...price })] }],
  ["토지가 첫 자산인 함께 양도", { n: 0, assets: [LAND(), HOUSE({ ...SELF, ...price })] }],
  ["주택이 첫 자산인 함께 양도", { n: 0, assets: [HOUSE({ ...SELF, ...price }), LAND()] }],
  ["부담부증여", { n: 0, assets: [HOUSE({ ...SELF, ...price, ...BURDENED })] }],
  ["1세대가 아님", { n: 0, assets: [HOUSE({ ...SELF, ...price })], form: { isOneHousehold: false } }],
  ["다주택 중과 한시 배제 창 안", { n: 0, transferDate: "2024-05-01", assets: [HOUSE({ ...SELF, ...price })] }],
];

describe("계산기 — 토글이 보이는 구성은 빈 날짜를 막는다", () => {
  it.each(CALC)("%s", (_label, args) => {
    const f = mkForm(args);
    render(<Step4 form={f} onChange={() => {}} />);
    expect(toggleShown()).toBe(true);
    expect(calcBlocked(f)).toBe(true);
  });

  it("다건 — 그 건이 준비되지 않은 것으로 본다", () => {
    const item = (date: string) => ({ propertyId: "p1", propertyLabel: "건1", form: mkForm({ n: 0, assets: [HOUSE({ ...SELF, ...price, sellingHouseExistingAcquisitionDate: date })] }) });
    expect(isPropertyReady(item("") as never)).toBe(false);
    expect(isPropertyReady(item("2012-05-01") as never)).toBe(true);
  });

  it("안내 — 날짜를 넣거나 토글을 끄라고 한다", () => {
    const issue = collectStepIssues(1, mkForm(CALC[0][1])).find((i) => i.field === FIELD);
    expect(issue?.message).toContain("헐기 전(기존) 주택 취득일을 입력하세요");
    expect(issue?.message).toContain("토글을 끄세요");
  });

  it("대조 — 겸용주택은 토글도 없고 막지 않는다", () => {
    const f = mkForm({ n: 0, assets: [MIX(SELF)] });
    render(<Step4 form={f} onChange={() => {}} />);
    expect(toggleShown()).toBe(false);
    expect(calcBlocked(f)).toBe(false);
  });
});

const menuForm = (over: J = {}): OneHouseJudgmentFormData => {
  const f = mkForm({ n: 0, assets: [HOUSE({ ...SELF, ...price, ...over })] });
  return { ...createInitialOneHouseJudgmentForm(), transferDate: f.transferDate, assets: f.assets, houses: [], presaleRights: [] } as OneHouseJudgmentFormData;
};
const menuBlocked = (f: OneHouseJudgmentFormData, menu: "one_house" | "surcharge") =>
  validateStepByIndex(f, 2, menu).some((e) => e.field === FIELD);

describe("판정 메뉴 — 토글이 보이는 메뉴만 막는다", () => {
  it("1세대1주택 판정 — 토글이 있고 막는다", () => {
    const f = menuForm();
    render(<Step2 form={f} onChange={() => {}} />);
    expect(toggleShown()).toBe(true);
    expect(menuBlocked(f, "one_house")).toBe(true);
  });
  it("다주택 중과 판정 — 다른 주택 · 권리가 없으면 토글이 없고 막지 않는다", () => {
    const f = menuForm();
    render(<Step2 form={f} onChange={() => {}} menu="surcharge" />);
    expect(toggleShown()).toBe(false);
    expect(screen.queryByTestId("selling-house-origin-self_rebuild")).toBeNull();
    expect(menuBlocked(f, "surcharge")).toBe(false);
  });
});
