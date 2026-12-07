/**
 * @vitest-environment jsdom
 *
 * MHS2612-MS-06 (P-07-e) — 명부 행 ④ 인구감소 토글 안 「취득일 현재 기준시가」 칸 재노출.
 * 다·라목 가액 한도는 취득일 현재 기준시가다. 같은 필드(`acquisitionOfficialPrice`)를 §71의2 블록도 받는다.
 *
 * | # | 주장 |
 * |---|---|
 * | U-1 | 토글 ON · 2026 취득 · 블록 닫힘 → 칸 노출, 입력은 `acquisitionOfficialPrice`로 올라간다 |
 * | U-2 | 취득일이 비어 있어도 칸 노출 |
 * | U-3 | 2025-12-31 취득(다·라목 밖) → 칸 숨김 |
 * | U-4 | §71의2 블록이 열린 행(`popDeclineBlockShown`) → 칸 숨김 + 안내 한 줄 |
 * | U-5 | 토글 OFF → 칸 숨김(자식은 ToggleCard가 닫는다) |
 * | U-6 | HouseEntryEditor 경유 — popDeclineEnabled 켜진 후보 행은 칸 숨김 + 안내 / 꺼지면 칸 노출(prop 연결 안전망) |
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { HouseEntryEditor } from "@/components/calc/transfer/HouseEntryEditor";
import { HouseEntrySpecialExclusionSection } from "@/components/calc/transfer/HouseEntrySpecialExclusionSection";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

afterEach(cleanup);

const row = (over: Partial<HouseEntry> = {}): HouseEntry =>
  ({
    id: "g",
    region: "non_capital",
    regionCode: "5176025021",
    acquisitionDate: "2026-03-01",
    officialPrice: "200000000",
    isPopulationDeclineArea: true,
    isInherited: false,
    isLongTermRental: false,
    isApartment: false,
    isOfficetel: false,
    isUnsoldHousing: false,
    ...over,
  }) as HouseEntry;

describe("MS-06 ④ 인구감소 토글 — 취득일 현재 기준시가 칸", () => {
  it("[U-1] 2026 취득 · 블록 닫힘 → 칸 노출 + 입력이 acquisitionOfficialPrice로 올라간다", () => {
    const onUpdate = vi.fn();
    render(<HouseEntrySpecialExclusionSection house={row()} onUpdate={onUpdate} />);
    const wrap = screen.getByTestId("house-pop-second-home-acq-price-g");
    const input = wrap.querySelector("input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "390000000" } });
    expect(onUpdate).toHaveBeenCalled();
    expect(onUpdate.mock.calls.at(-1)?.[0]).toHaveProperty("acquisitionOfficialPrice");
  });
  it("[U-2] 취득일이 비어 있어도 칸 노출", () => {
    render(<HouseEntrySpecialExclusionSection house={row({ acquisitionDate: "" })} onUpdate={vi.fn()} />);
    expect(screen.getByTestId("house-pop-second-home-acq-price-g")).toBeTruthy();
  });
  it("[U-3] 2025-12-31 취득(다·라목 밖) → 칸 숨김", () => {
    render(<HouseEntrySpecialExclusionSection house={row({ acquisitionDate: "2025-12-31" })} onUpdate={vi.fn()} />);
    expect(screen.queryByTestId("house-pop-second-home-acq-price-g")).toBeNull();
    expect(screen.queryByTestId("house-pop-second-home-acq-price-note-g")).toBeNull();
  });
  it("[U-4] §71의2 블록이 열린 행 → 칸 숨김 + 안내 한 줄", () => {
    render(<HouseEntrySpecialExclusionSection house={row()} onUpdate={vi.fn()} popDeclineBlockShown />);
    expect(screen.queryByTestId("house-pop-second-home-acq-price-g")).toBeNull();
    expect(screen.getByTestId("house-pop-second-home-acq-price-note-g").textContent).toContain("§71의2");
  });
  it("[U-5] 토글 OFF → 칸 숨김", () => {
    render(<HouseEntrySpecialExclusionSection house={row({ isPopulationDeclineArea: false })} onUpdate={vi.fn()} />);
    expect(screen.queryByTestId("house-pop-second-home-acq-price-g")).toBeNull();
  });
  // MHS2612-MS-06 — Editor가 popDeclineBlockShown을 Section에 넘기는 연결(prop 전달을 지우면 U-4만으로는 못 잡는다)
  it("[U-6] HouseEntryEditor · popDeclineEnabled=true 후보 행 → 칸 숨김 + 안내 한 줄", () => {
    render(<HouseEntryEditor house={row()} onUpdate={vi.fn()} popDeclineEnabled />);
    expect(screen.getByTestId("house-pop-second-home-acq-price-note-g")).toBeTruthy();
    expect(screen.queryByTestId("house-pop-second-home-acq-price-g")).toBeNull();
  });
  it("[U-6b] HouseEntryEditor · popDeclineEnabled=false → 칸 노출 · 안내 없음", () => {
    render(<HouseEntryEditor house={row()} onUpdate={vi.fn()} popDeclineEnabled={false} />);
    expect(screen.getByTestId("house-pop-second-home-acq-price-g")).toBeTruthy();
    expect(screen.queryByTestId("house-pop-second-home-acq-price-note-g")).toBeNull();
  });
});
