/**
 * @vitest-environment jsdom
 *
 * SR1225-105 (결정 Q-45 (가)) — 명부 행 ④ 「지역 유형」 라디오. 주소 자동 판정(고시 · 취득일 현재 목록)이 있으면 엔진이 그 유형을 쓰므로
 * 라디오는 읽기 전용으로 고시 판정을 보인다. 자동 판정이 없으면 고른 값만 보이고, 고르지 않았으면 어느 것도 고른 것처럼 보이지 않는다
 * (종전 표시 fallback 「인구감소관심지역」 제거). 주소가 있는데 목록에 없으면 켠 답을 중과 주택 수 제외와 §71의2 판정에 쓰지 않는다고 알린다(추가 결정 2 · 결정 16).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { HouseEntrySpecialExclusionSection } from "@/components/calc/transfer/HouseEntrySpecialExclusionSection";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

afterEach(cleanup);

const row = (over: Partial<HouseEntry> = {}): HouseEntry =>
  ({
    id: "g", region: "non_capital", regionCode: "5123010100", acquisitionDate: "2026-03-01", officialPrice: "400000000",
    isPopulationDeclineArea: true, isInherited: false, isLongTermRental: false, isApartment: false, isOfficetel: false, isUnsoldHousing: false,
    ...over,
  }) as HouseEntry;
const radio = (label: string) => screen.getByLabelText(label, { exact: false }) as HTMLInputElement;
const DECLINE = "인구감소지역(다목·9억)";
const INTEREST = "인구감소관심지역(라목·4억)";

describe("SR1225-105 ④ 지역 유형 라디오", () => {
  it("삼척(고시 다목) · 라목을 골라 둔 행 — 고시 판정(다목)을 읽기 전용으로 보인다", () => {
    render(<HouseEntrySpecialExclusionSection house={row({ populationAreaType: "interest" })} onUpdate={vi.fn()} />);
    expect([radio(DECLINE).checked, radio(INTEREST).checked]).toEqual([true, false]);
    expect([radio(DECLINE).disabled, radio(INTEREST).disabled]).toEqual([true, true]);
    expect(screen.getByTestId("house-pop-area-by-address-g").textContent).toContain("주소로 정한 고시상 유형");
  });

  it("주소 없음 · 고르지 않은 행 — 어느 것도 고른 것처럼 보이지 않고 고를 수 있다", () => {
    render(<HouseEntrySpecialExclusionSection house={row({ regionCode: undefined })} onUpdate={vi.fn()} />);
    expect([radio(DECLINE).checked, radio(INTEREST).checked]).toEqual([false, false]);
    expect([radio(DECLINE).disabled, radio(INTEREST).disabled]).toEqual([false, false]);
    expect(screen.queryByTestId("house-pop-area-by-address-g")).toBeNull();
  });

  it("구미(목록 밖) · 토글 켬 — 켠 답을 중과 주택 수 제외와 §71의2 판정에 쓰지 않는다고 알린다(SR1225-105 · 결정 16)", () => {
    render(<HouseEntrySpecialExclusionSection house={row({ regionCode: "4719010100" })} onUpdate={vi.fn()} />);
    const caption = screen.getByTestId("house-pop-area-by-address-g").textContent ?? "";
    expect(caption).toContain("목록에 없어 켠 답을 다주택 중과 주택 수 제외와 인구감소지역주택 특례");
    expect(caption).toContain("판정에 쓰지 않습니다");
    expect([radio(DECLINE).disabled, radio(INTEREST).disabled]).toEqual([false, false]);
  });

  it("토글 안내 — 목록 밖 주소이면 켠 답은 두 판정 어디에도 쓰이지 않고, 주소가 없을 때는 이 답과 지역 유형대로 판정한다(SR1225-105)", () => {
    render(<HouseEntrySpecialExclusionSection house={row()} onUpdate={vi.fn()} />);
    const body = document.body.textContent ?? "";
    expect(body).toContain("목록에 없는 주소이면 켠 답은 두 판정 어디에도 쓰이지 않습니다");
    expect(body).toContain("주소가 없으면 이 답과 아래 지역 유형대로 판정합니다");
    expect(body).not.toContain("사실과 다를 때만 바꾸세요");
  });
});
