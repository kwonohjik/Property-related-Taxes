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
  it("계산기: 카드·토글이 있고 켜진 행은 사업 유형 택일(기본=부동산매매업자)과 중과 포함 안내를 보인다", () => {
    render(<HousesListSection form={calcForm()} onChange={() => {}} />);
    openEditor();
    expect(screen.queryByTestId("house-row-inventory")).not.toBeNull();
    expect((screen.getByTestId("house-row-inventory-kind-dealer") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId("house-row-inventory-kind-builder") as HTMLInputElement).checked).toBe(false);
    const note = screen.getByTestId(SURCHARGE_NOTE).textContent ?? "";
    expect(note).toContain("중과 주택 수에 그대로 셉니다");
    const kind = text(screen.getByTestId("house-row-inventory-kind"));
    expect(kind).toContain("소득세법 시행령 §167의3②3호"); // 매매업자 옵션 근거
    expect(kind).toContain("고르지 않으면 부동산매매업자로 보아 주택 수에 포함");
    expect(kind).not.toContain("확인 필요"); // 신축판매업자 처리가 정해져 더는 열린 질문이 아니다
  });
  it("신축판매업자를 고르면 중과 주택 수에 넣지 않는다는 안내로 바뀌고, 선택은 onUpdate로만 나간다", () => {
    const patches: Record<string, unknown>[] = [];
    const { rerender } = render(<HouseEntryInventorySection house={ROW() as never} onUpdate={(p) => patches.push(p)} />);
    fireEvent.click(screen.getByTestId("house-row-inventory-kind-builder"));
    expect(patches.at(-1)).toEqual({ inventoryBusinessKind: "new_house_builder" });
    rerender(<HouseEntryInventorySection house={ROW({ inventoryBusinessKind: "new_house_builder" }) as never} onUpdate={(p) => patches.push(p)} />);
    expect((screen.getByTestId("house-row-inventory-kind-builder") as HTMLInputElement).checked).toBe(true);
    expect(screen.getByTestId(SURCHARGE_NOTE).textContent).toContain("중과 주택 수에 넣지 않고 계산합니다");
    fireEvent.click(screen.getByTestId("house-row-inventory-kind-dealer"));
    expect(patches.at(-1)).toEqual({ inventoryBusinessKind: "real_estate_dealer" });
  });
  it("다주택 중과 판정(menu=surcharge): 계산기와 같은 중과 포함 안내", () => {
    render(<Step2 form={judgmentForm()} onChange={() => {}} menu="surcharge" />);
    openEditor();
    expect(screen.queryByTestId(SURCHARGE_NOTE)).not.toBeNull();
  });
  it("1세대1주택 판정(menu=one_house): 카드는 있으나 중과 안내·사업 유형 택일은 없다(이 메뉴는 중과를 판정하지 않는다)", () => {
    render(<Step2 form={judgmentForm()} onChange={() => {}} />);
    openEditor();
    expect(screen.queryByTestId("house-row-inventory")).not.toBeNull();
    expect(screen.queryByTestId(SURCHARGE_NOTE)).toBeNull();
    expect(screen.queryByTestId("house-row-inventory-kind")).toBeNull();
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
    // 끄면 사업 유형도 지운다 — 남으면 다시 켰을 때 칸이 숨은 채 신축판매업자로 읽힌다.
    expect(patches.at(-1)).toEqual({ isInventoryHouse: undefined, inventoryBusinessKind: undefined });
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
  it("신축판매업자 재고: 계산기 배지는 비과세·중과 모두 제외 · 1세대1주택 판정은 비과세 제외만", () => {
    const rows = [ROW({ inventoryBusinessKind: "new_house_builder" })];
    render(<HousesListSection form={calcForm("housing", rows)} onChange={() => {}} />);
    expect(screen.getByTestId("house-inventory-badge-b").textContent).toContain("주택신축판매업자");
    expect(screen.getByTestId("house-inventory-badge-b").textContent).toContain("비과세·중과 주택 수 모두 제외");
    cleanup();
    render(<Step2 form={judgmentForm("housing", rows)} onChange={() => {}} />);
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
