/**
 * @vitest-environment jsdom
 *
 * 다주택 중과 리뷰 후속 — 권리만 있는 세대(다른 주택 0채 · 조합원입주권)의 ⑤ 화면에 양도 주택 취득 경위 질문이 뜬다.
 * 계산 · 본문 · ⑧ 짝은 `__tests__/api/transfer.route.followup-rights-only-selling-origin.anchor.test.ts`.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { Step2 } from "@/app/calc/one-house-exemption/steps/Step2";
import { validateStepByIndex } from "@/lib/calc/one-house-exemption-validate";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { mkForm, row } from "../api/_helpers/sr1225-card-only-forms";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

const RIGHT = { id: "r1", type: "redevelopment_right", acquisitionDate: "2022-03-15", region: "capital", memberOrigin: "successor" };
const form = (rights: Record<string, unknown>[]) =>
  mkForm({
    transferDate: "2026-06-01",
    form: { presaleRights: rights, householdNoPresaleRightsConfirmed: rights.length === 0 },
    asset: { acquisitionDate: "2011-06-01" },
  });

describe("권리만 있는 세대 — Step4 취득 경위 질문", () => {
  it("조합원입주권이 있으면 뜬다", () => {
    render(<Step4 form={form([RIGHT])} onChange={() => {}} />);
    expect(screen.getByTestId("selling-house-origin-original_member_non_house")).not.toBeNull();
  });
  it("대조 — 주택 · 권리가 모두 없으면 뜨지 않는다", () => {
    render(<Step4 form={form([])} onChange={() => {}} />);
    expect(screen.queryByTestId("selling-house-origin-original_member_non_house")).toBeNull();
  });
});

/** 명부 주택 행이 없으면 이 날짜는 §155① 선후에 닿지 않고, 입주권 · 분양권 일시적 특례의 종전주택 취득일이 된다(route anchor가 고정). */
describe("취득 경위 카드의 안내 — 명부 주택 행이 없는 세대", () => {
  const originForm = (kind: string, houses: Record<string, unknown>[], rights: Record<string, unknown>[] = [RIGHT]) =>
    mkForm({
      transferDate: "2026-06-01",
      houses,
      form: { presaleRights: rights, householdNoPresaleRightsConfirmed: rights.length === 0 },
      asset: { acquisitionDate: "2022-09-01", sellingHouseRebuildKind: kind, sellingHouseExistingAcquisitionDate: "2005-01-01" },
    });
  const card = () => ({
    intro: screen.getByTestId("selling-house-origin-intro"),
    hint: screen.getByTestId("selling-house-origin-hint").textContent ?? "",
  });

  it.each(["self_rebuild", "original_member_house"])("%s — 일시적 2주택 선후를 말하지 않고 두 특례의 종전주택 취득일에 쓴다고 밝힌다", (kind) => {
    render(<Step4 form={originForm(kind, [])} onChange={() => {}} />);
    const { intro, hint } = card();
    expect(intro.parentElement?.textContent).not.toContain("일시적 2주택"); // 카드 제목 · 도입 문구 · 안내 전체
    expect(hint).toContain(TRANSFER.RIGHT_ONE_HOUSE_SPECIAL);
    expect(hint).toContain(TRANSFER.PRESALE_ONE_HOUSE_SPECIAL);
    expect(hint).toContain("종전주택 취득일에도 이 날짜를 씁니다");
    expect(intro.textContent).toContain("조합원입주권·분양권 일시적 특례의 종전주택 취득일");
  });
  it("상가 출자 원조합원 — 안내에도 일시적 2주택이 없고, 명부 주택 행이 있으면 선후를 말한다", () => {
    render(<Step4 form={originForm("original_member_non_house", [])} onChange={() => {}} />);
    expect(card().intro.parentElement?.textContent).not.toContain("일시적 2주택");
    expect(card().hint).toContain("다주택 중과 한시 유예 보유기간 기산은 위 「취득일」");
    cleanup();
    render(<Step4 form={originForm("original_member_non_house", [row("h1")])} onChange={() => {}} />);
    expect(card().hint).toContain("일시적 2주택 선후와");
  });
  it.each(["self_rebuild", "original_member_house"])("대조 — %s · 명부 주택 행만 있고 권리가 없으면 두 특례를 말하지 않는다", (kind) => {
    render(<Step4 form={originForm(kind, [row("h1")], [])} onChange={() => {}} />);
    const { hint } = card();
    expect(hint).toContain("일시적 2주택 선후");
    expect(hint).not.toContain(TRANSFER.RIGHT_ONE_HOUSE_SPECIAL);
  });
});

/** 1주택 판정 메뉴도 같은 카드를 연다 — 닫히면 ⑧만 날짜를 요구하는 막다른 길이 된다. */
describe("권리만 있는 세대 — 1주택 판정 메뉴 Step2", () => {
  const menuForm = (rights: Record<string, unknown>[]): OneHouseJudgmentFormData => {
    const f = form(rights);
    const assets = [{ ...f.assets[0], sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: "" }];
    return { ...createInitialOneHouseJudgmentForm(), transferDate: f.transferDate, assets, houses: [], presaleRights: f.presaleRights } as OneHouseJudgmentFormData;
  };
  it("조합원입주권 1건이면 ⑧이 요구하는 칸이 화면에 있다", () => {
    const f = menuForm([RIGHT]);
    expect(validateStepByIndex(f, 2).map((e) => e.field)).toContain("sellingHouseExistingAcquisitionDate");
    render(<Step2 form={f} onChange={() => {}} />);
    expect(screen.getByTestId("selling-house-existing-acquisition-date")).not.toBeNull();
  });
  // 갈래 라디오는 없고 「헐고 다시 지은 주택」 토글이 있다 — 켠 토글의 빈 날짜는 ⑧이 막는다(사용자 확정 결정 · `self-rebuild-empty-date-block.ui.test.tsx`).
  it("대조 — 주택 · 권리가 모두 없으면 갈래 라디오 대신 토글의 날짜 칸을 ⑧이 요구한다", () => {
    const f = menuForm([]);
    expect(validateStepByIndex(f, 2).map((e) => e.field)).toContain("sellingHouseExistingAcquisitionDate");
    render(<Step2 form={f} onChange={() => {}} />);
    expect(screen.queryByTestId("selling-house-origin-self_rebuild")).toBeNull();
    expect(screen.getByTestId("self-rebuild-toggle")).not.toBeNull();
    expect(screen.getByTestId("selling-house-existing-acquisition-date")).not.toBeNull();
  });
});
