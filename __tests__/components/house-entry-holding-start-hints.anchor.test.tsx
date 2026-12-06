/**
 * @vitest-environment jsdom
 *
 * 12의2·구 12호 보유기간 기산 안내 문구 (P-03-a · MHS2612-MS-16 · MHS2612-MS-24).
 *
 * | # | 주장 |
 * |---|---|
 * | HH-1 | 「취득일」 칸 아래 상속 hint는 isInherited일 때만 · 상속개시일(완공 예외)·피상속인 취득일 아님을 말한다 |
 * | HH-2 | 경위 날짜 hint — 원조합원(기존주택)은 12의2·10년 보유 기산, 상가 출자는 확인 필요, 자가 재건축은 완공일부터(확인 필요) · 모두 150자 이하 |
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { HouseEntryBasicInfoSection } from "@/components/calc/transfer/HouseEntryBasicInfoSection";
import { HouseEntryNewHouseOriginBlock } from "@/components/calc/transfer/HouseEntryNewHouseOriginBlock";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

const row = (over: Partial<HouseEntry> = {}): HouseEntry =>
  ({
    id: "b", region: "capital", acquisitionDate: "2000-01-01", officialPrice: "300000000",
    isInherited: false, isLongTermRental: false, isApartment: false, isOfficetel: false, isUnsoldHousing: false, ...over,
  }) as HouseEntry;

describe("HH-1 MS-24 상속 행 취득일 hint", () => {
  it("상속 OFF에는 없고 ON에서만 나온다", () => {
    const { rerender } = render(<HouseEntryBasicInfoSection house={row()} onUpdate={vi.fn()} />);
    expect(screen.queryByTestId("house-row-acq-inherited-hint")).toBeNull();
    rerender(<HouseEntryBasicInfoSection house={row({ isInherited: true })} onUpdate={vi.fn()} />);
    const hint = screen.getByTestId("house-row-acq-inherited-hint").textContent ?? "";
    expect(hint).toContain("상속개시일");
    expect(hint).toContain("완공일");
    expect(hint).toContain("피상속인 취득일이 아닙니다");
  });
});

describe("HH-2 MS-16 경위 날짜 hint", () => {
  const hintOf = (origin: HouseEntry["acquisitionOrigin"]) => {
    render(<HouseEntryNewHouseOriginBlock house={row({ acquisitionOrigin: origin })} onUpdate={vi.fn()} />);
    const p = screen.getByTestId("house-row-right-acquisition-date").parentElement!.querySelector("p")!;
    return p.textContent ?? "";
  };
  it("원조합원(기존주택) — 한시 유예 2년·2020년 10년 보유 기산도 이 날부터", () => {
    const t = hintOf("original_member_house");
    expect(t).toContain("다주택 중과 한시 유예(2년)·2020년 10년 보유 배제의 보유기간도 이 날부터 셉니다");
    expect(t.length).toBeLessThanOrEqual(150);
  });
  it("원조합원(상가·토지 출자) — 완공일부터 · 건물 취득일 확인 필요", () => {
    const t = hintOf("original_member_non_house");
    expect(t).toContain("완공일부터 셉니다");
    expect(t).toContain("확인이 필요합니다");
    expect(t.length).toBeLessThanOrEqual(150);
  });
  it("자가 재건축 — 완공일부터(확인 필요)", () => {
    const t = hintOf("self_rebuild");
    expect(t).toContain("완공일부터 셉니다(확인 필요)");
    expect(t.length).toBeLessThanOrEqual(150);
  });
});
