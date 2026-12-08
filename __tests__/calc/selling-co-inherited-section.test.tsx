/**
 * @vitest-environment jsdom
 *
 * ⑤ 양도 주택 공동상속 소수지분 칸 (MHS2612-COINH · 계획서 §7.3 U1·U3·U4)
 *
 * - U1 노출 술어 격자: 열림 = 주택 + 상속(상속인) + 주택·권리 합 2 이상 / 닫힘 = 매매·수유자·건물만 상속(D2)·합 1·입주권 양도
 * - U3 위젯: 토글 OFF면 하위 칸 없음 · ON이면 3지선다 · OFF로 바꿀 때 한 번의 onChange에 하위 값을 비운다 · 제목이 명부 행 문구와 겹치지 않는다
 * - U4 마운트: 계산기 HousesListSection에서 열리고 1주택 판정 메뉴 플래그(hideSellingHouseExclusion)에서는 닫힌다. 행 편집 창이 떠도 칸은 하나뿐이다
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { SellingHouseCoInheritedSection } from "@/components/calc/transfer/SellingHouseCoInheritedSection";
import { HousesListSection } from "@/app/calc/transfer-tax/steps/step4-sections/HousesListSection";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { sellingCoInheritedVisible } from "@/lib/calc/selling-co-inherited";
import { Step2 } from "@/app/calc/one-house-exemption/steps/Step2";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { HouseEntry, TransferFormData } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

const ROW: HouseEntry = {
  id: "h1",
  region: "capital",
  acquisitionDate: "2018-01-01",
  officialPrice: "300000000",
  isInherited: false,
  isLongTermRental: false,
  isApartment: false,
  isOfficetel: false,
  isUnsoldHousing: false,
};

function form(over: Partial<AssetForm> = {}, patch: Partial<TransferFormData> = {}): TransferFormData {
  const f = createDefaultTransferFormData();
  f.assets[0] = { ...f.assets[0], assetKind: "housing", acquisitionCause: "inheritance", acquisitionDate: "2015-01-01", inheritanceDate: "2015-01-01", ...over };
  f.transferDate = "2026-09-18";
  f.houses = [ROW];
  f.householdHousingCount = "2";
  return { ...f, ...patch };
}

describe("U1 sellingCoInheritedVisible — 노출 격자", () => {
  it("열림: 주택 + 상속 + 주택 수 2", () => {
    expect(sellingCoInheritedVisible(form())).toBe(true);
  });
  it("닫힘: 매매 취득 · 수유자 · 건물만 상속(D2) · 주택 수 1", () => {
    expect(sellingCoInheritedVisible(form({ acquisitionCause: "purchase" }))).toBe(false);
    expect(sellingCoInheritedVisible(form({ nonHeirBequest: true }))).toBe(false);
    expect(
      sellingCoInheritedVisible(form({ hasSeperateLandAcquisitionDate: true, landCauseHost: "inheritance", landAcquisitionCause: "purchase" })),
    ).toBe(false);
    expect(sellingCoInheritedVisible(form({}, { householdHousingCount: "1", houses: [] }))).toBe(false);
  });
  it("D2 대조군 — 토지 분리 취득일만 켜고 토지도 상속이면(D2 불성립) 열림", () => {
    expect(
      sellingCoInheritedVisible(form({ hasSeperateLandAcquisitionDate: true, landCauseHost: "inheritance", landAcquisitionCause: "inheritance" })),
    ).toBe(true);
  });
  it("닫힘: 주택 아님(토지 양도)", () => {
    expect(sellingCoInheritedVisible(form({ assetKind: "land" }))).toBe(false);
  });
});

describe("U3 위젯", () => {
  const SW = '[data-slot="switch"][aria-label="양도 주택이 공동상속주택입니다"]';

  it("토글 OFF면 3지선다가 없다", () => {
    render(<SellingHouseCoInheritedSection value={undefined} onChange={() => {}} />);
    expect(document.querySelector(SW)).toHaveAttribute("data-unchecked");
    expect(screen.queryByTestId("selling-co-inherited-minor")).toBeNull();
  });

  it("ON이면 3지선다 3개가 보이고 값 선택이 onChange로 간다", () => {
    const onChange = vi.fn();
    render(<SellingHouseCoInheritedSection value={{ isCoInherited: true }} onChange={onChange} />);
    for (const id of ["minor", "owner", "unknown"]) expect(screen.getByTestId(`selling-co-inherited-${id}`)).toBeTruthy();
    fireEvent.click(screen.getByTestId("selling-co-inherited-unknown"));
    expect(onChange).toHaveBeenLastCalledWith({ isCoInherited: true, coInheritedShareAnswer: "unknown" });
  });

  it("OFF로 바꾸면 한 번의 onChange에 하위 값이 비워진다", () => {
    const onChange = vi.fn();
    render(<SellingHouseCoInheritedSection value={{ isCoInherited: true, coInheritedShareAnswer: "owner" }} onChange={onChange} />);
    const sw = document.querySelector(SW) as HTMLElement;
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toMatchObject({ isCoInherited: undefined, coInheritedShareAnswer: undefined });
  });

  it("매입 지분 안내와 §155⑲ 안내가 정적으로 있다 · 칸 자리에 data-field 앵커가 있다", () => {
    render(<SellingHouseCoInheritedSection value={{ isCoInherited: true }} onChange={() => {}} />);
    expect(screen.getByTestId("selling-co-inherited-purchased-share-notice").textContent).toContain("0566");
    // 지위 판정 기준 시점 — 상속 뒤 매입으로 지금 최대지분이 된 사용자가 「소유자로 보는 상속인」을 고르지 않게(사전-2020-법규재산-0566)
    expect(screen.getByTestId("selling-co-inherited-purchased-share-notice").textContent).toContain("상속개시일 현재 상속지분으로 판정");
    expect(screen.getByTestId("selling-co-inherited-minor").closest("label")?.textContent).toContain("상속개시일 현재");
    expect(screen.getByTestId("selling-co-inherited-owner").closest("label")?.textContent).toContain("상속개시일 현재");
    expect(screen.getByTestId("selling-co-inherited-155-19-notice").textContent).toContain("§155⑲");
    expect(document.querySelector('[data-field="sellingHouseExclusion.coInheritedShareAnswer"]')).not.toBeNull();
  });

  it("제목은 명부 행의 「공동상속주택」(정확히 일치)·「본인이 최대지분 상속인」과 겹치지 않는다", () => {
    render(<SellingHouseCoInheritedSection value={{ isCoInherited: true }} onChange={() => {}} />);
    expect(screen.queryByText("공동상속주택")).toBeNull();
    expect(screen.queryByText("본인이 최대지분 상속인")).toBeNull();
  });
});

describe("U4 HousesListSection 마운트", () => {
  it("계산기: 상속 양도 주택 + 보유 주택 1 → 칸이 하나 열린다", () => {
    render(<HousesListSection form={form()} onChange={() => {}} />);
    expect(screen.getAllByTestId("selling-co-inherited")).toHaveLength(1);
  });

  it("1주택 판정 메뉴 플래그(hideSellingHouseExclusion)면 닫힌다", () => {
    render(<HousesListSection form={form()} onChange={() => {}} hideSellingHouseExclusion />);
    expect(screen.queryByTestId("selling-co-inherited")).toBeNull();
  });

  it("매매 취득이면 닫힌다", () => {
    render(<HousesListSection form={form({ acquisitionCause: "purchase" })} onChange={() => {}} />);
    expect(screen.queryByTestId("selling-co-inherited")).toBeNull();
  });

  it("행 편집 창을 열어도 칸은 하나뿐이다(명부 행 공동상속 토글과 별개)", () => {
    render(<HousesListSection form={form()} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "주택 1 편집" }));
    expect(screen.getAllByTestId("selling-co-inherited")).toHaveLength(1);
  });
});

describe("U4b 판정 메뉴 Step2 — 중과 메뉴는 열고 1주택 메뉴는 닫는다 (O-2)", () => {
  function menuForm(over: Record<string, unknown> = {}) {
    const f = createInitialOneHouseJudgmentForm();
    return {
      ...f,
      isOneHousehold: true,
      transferDate: "2026-09-18",
      assets: [{ ...f.assets[0], assetKind: "housing" as const, acquisitionDate: "2015-01-01", acquisitionCause: "inheritance" as const, inheritanceDate: "2015-01-01" }],
      houses: [ROW],
      ...over,
    };
  }
  it("surcharge 메뉴: 상속 양도 주택 + 보유 주택 1 → 칸이 열린다", () => {
    render(<Step2 form={menuForm()} onChange={() => {}} menu="surcharge" />);
    expect(screen.getAllByTestId("selling-co-inherited")).toHaveLength(1);
  }, 20_000);
  it("one_house 메뉴: 같은 폼이어도 닫힌다", () => {
    render(<Step2 form={menuForm()} onChange={() => {}} menu="one_house" />);
    expect(screen.queryByTestId("selling-co-inherited")).toBeNull();
  }, 20_000);
  it("surcharge 메뉴: 입주권 양도면 닫힌다", () => {
    const f = menuForm();
    f.assets[0] = { ...f.assets[0], assetKind: "right_to_move_in" as never };
    render(<Step2 form={f} onChange={() => {}} menu="surcharge" />);
    expect(screen.queryByTestId("selling-co-inherited")).toBeNull();
  }, 20_000);
});
