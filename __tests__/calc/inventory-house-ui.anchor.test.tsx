/**
 * 재고주택 UI anchor — 행 편집 ⑦ 카드·배지·문구가 세 화면(계산기 Step4 · 1세대1주택 판정 · 다주택 중과 판정)에서 올바르게 갈리는가.
 *
 * - 세 화면 모두 같은 `HouseEntryEditor`를 쓴다. 중과 안내 문구는 `hideSurchargeInputs`(1세대1주택 메뉴 = true)로 갈린다.
 * - 조합원입주권 양도에는 칸·배지를 닫는다(④ 전송·거울 leaf·엔진과 같은 술어 `inventoryHouseApplies`).
 * - 토글은 onChange로만 쓴다(useEffect 미러링 없음) — 켜면 true, 끄면 undefined.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));

import { Step2 } from "@/app/calc/one-house-exemption/steps/Step2";
import { HousesListSection } from "@/app/calc/transfer-tax/steps/step4-sections/HousesListSection";
import { HouseEntryInventorySection } from "@/components/calc/transfer/HouseEntryInventorySection";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeHouse } from "./one-house-rulings/harness";

afterEach(cleanup);

const text = (c: HTMLElement) => (c.textContent ?? "").replace(/\s+/g, " ");
const openEditor = () => fireEvent.click(screen.getByRole("button", { name: "주택 1 편집" }));
const TD = "2025-06-01";
const ROW = (over: Record<string, unknown> = {}) =>
  makeHouse("b", { region: "non_capital", acquisitionDate: "2018-01-01", isInventoryHouse: true, ...over });

function judgmentForm(kind = "housing", houses = [ROW()]): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f, isOneHousehold: true, transferDate: TD, contractTotalPrice: "800000000",
    assets: [{ ...f.assets[0], assetKind: kind, acquisitionDate: "2015-01-01" }], presaleRights: [], houses,
  } as unknown as OneHouseJudgmentFormData;
}
function calcForm(kind = "housing", houses = [ROW()]) {
  const f = createDefaultTransferFormData();
  f.isOneHousehold = true;
  f.transferDate = TD;
  f.assets[0] = { ...f.assets[0], assetKind: kind as never, acquisitionDate: "2015-01-01" };
  return Object.assign(f, { presaleRights: [], houses, householdHousingCount: "1" });
}

const SURCHARGE_NOTE = "house-row-inventory-surcharge-note";

describe("IV-W 세 화면 — ⑦ 카드와 문구", () => {
  it("계산기: 카드·토글이 있고 켜진 행은 중과 포함 안내(§167의3②3호 · 신축판매업자 확인 필요)를 보인다", () => {
    render(<HousesListSection form={calcForm()} onChange={() => {}} />);
    openEditor();
    expect(screen.queryByTestId("house-row-inventory")).not.toBeNull();
    const note = screen.getByTestId(SURCHARGE_NOTE).textContent ?? "";
    expect(note).toContain("중과 주택 수에서는 빼지 않고");
    expect(note).toContain("소득세법 시행령 §167의3②3호");
    expect(note).toContain("확인 필요");
  });
  it("다주택 중과 판정(menu=surcharge): 계산기와 같은 중과 포함 안내", () => {
    render(<Step2 form={judgmentForm()} onChange={() => {}} menu="surcharge" />);
    openEditor();
    expect(screen.queryByTestId(SURCHARGE_NOTE)).not.toBeNull();
  });
  it("1세대1주택 판정(menu=one_house): 카드는 있으나 중과 안내 문구는 없다(이 메뉴는 중과를 판정하지 않는다)", () => {
    render(<Step2 form={judgmentForm()} onChange={() => {}} />);
    openEditor();
    expect(screen.queryByTestId("house-row-inventory")).not.toBeNull();
    expect(screen.queryByTestId(SURCHARGE_NOTE)).toBeNull();
    expect(text(screen.getByTestId("house-row-inventory"))).not.toContain("§167의3②3호");
  });
  it("조합원입주권 양도: 세 화면 모두 칸이 없다", () => {
    const a = render(<HousesListSection form={calcForm("right_to_move_in")} onChange={() => {}} />);
    openEditor();
    expect(screen.queryByTestId("house-row-inventory")).toBeNull();
    a.unmount();
    const b = render(<Step2 form={judgmentForm("right_to_move_in")} onChange={() => {}} />);
    openEditor();
    expect(screen.queryByTestId("house-row-inventory")).toBeNull();
    b.unmount();
    render(<Step2 form={judgmentForm("right_to_move_in")} onChange={() => {}} menu="surcharge" />);
    openEditor();
    expect(screen.queryByTestId("house-row-inventory")).toBeNull();
  });
  it("문구 정책 — 제목·법문 용어·집행기준 번호 없음·양도 주택 자신 안내·절감 표현 없음", () => {
    render(<HouseEntryInventorySection house={ROW() as never} onUpdate={() => {}} />);
    const t = text(screen.getByTestId("house-row-inventory"));
    expect(t).toContain("재고주택 (소득세법 §19)");
    expect(t).toContain("사업소득(소득세법 §19)의 재고자산으로 보유하는 주택");
    expect(t).toContain("양도하는 주택 자신이 재고자산이면 양도소득이 아니라 사업소득");
    expect(t).not.toContain("집행기준");
    expect(t).not.toMatch(/절감|유리|불리/);
  });
});

describe("IV-W 토글 — onChange 직접 set", () => {
  it("켜면 true · 끄면 undefined(false를 남기지 않는다)", () => {
    const patches: Record<string, unknown>[] = [];
    const { rerender } = render(<HouseEntryInventorySection house={ROW({ isInventoryHouse: undefined }) as never} onUpdate={(p) => patches.push(p)} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(patches.at(-1)).toEqual({ isInventoryHouse: true });
    rerender(<HouseEntryInventorySection house={ROW() as never} onUpdate={(p) => patches.push(p)} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(patches.at(-1)).toEqual({ isInventoryHouse: undefined });
  });
});

describe("IV-W 행 배지", () => {
  it("계산기: 「(중과 주택 수 포함)」이 붙는다", () => {
    render(<HousesListSection form={calcForm()} onChange={() => {}} />);
    const b = screen.getByTestId("house-inventory-badge-b").textContent ?? "";
    expect(b).toContain("재고주택 — 비과세 판정 주택 수 제외");
    expect(b).toContain("(중과 주택 수 포함)");
  });
  it("1세대1주택 판정: 중과 문구 없이 비과세 제외만", () => {
    render(<Step2 form={judgmentForm()} onChange={() => {}} />);
    const b = screen.getByTestId("house-inventory-badge-b").textContent ?? "";
    expect(b).toContain("비과세 판정 주택 수 제외");
    expect(b).not.toContain("중과");
  });
  it("입주권 양도로 바꿔 남은 표지는 배지를 달지 않는다 · 표지 없는 행도 없다", () => {
    render(<HousesListSection form={calcForm("right_to_move_in")} onChange={() => {}} />);
    expect(screen.queryByTestId("house-inventory-badge-b")).toBeNull();
    cleanup();
    render(<HousesListSection form={calcForm("housing", [ROW({ isInventoryHouse: undefined })])} onChange={() => {}} />);
    expect(screen.queryByTestId("house-inventory-badge-b")).toBeNull();
  });
});
