/**
 * 거주지 자동 검증 미리보기 — 30km를 벗어난 필지와 거리 표시 (상증령 §16②1호나·③1호나)
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { FarmingEligibilitySection } from "@/components/calc/inheritance/FarmingEligibilitySection";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const plot = (id: string, name: string, lat: number): EstateItem =>
  ({
    id, name, category: "real_estate_land", farmingCategory: "farmland", marketValue: 300_000_000,
    estateLatLng: { lat, lng: 127.0 }, estateSigunguCode: "4111000000",
  }) as EstateItem;
const near = plot("n", "가까운 농지", 37.05);
const far = plot("f", "먼 농지", 37.6);

const farming = (met: boolean): FarmingInheritanceInput => ({
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: met,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: met,
  decedentResidenceLatLng: { lat: 37.0, lng: 127.0 },
  decedentResidenceSigunguCode: "9999900000",
  heirResidenceLatLng: { lat: 37.0, lng: 127.0 },
  heirResidenceSigunguCode: "9999900000",
});

const rows = () => screen.queryAllByText((_, el) => el?.tagName === "P" && /먼 농지\(66\.7km\)/.test(el.textContent ?? ""));

describe("ResidenceCheckPreviewCard — 벗어난 필지 행", () => {
  it("가까운 필지가 있어도 먼 필지와 거리를 당사자별로 보여준다", () => {
    render(<FarmingEligibilitySection farming={farming(true)} estateItems={[near, far]} onChange={() => {}} />);
    expect(rows()).toHaveLength(2);
    for (const row of rows()) expect(row.textContent).toContain("확인 필요");
  });

  it("먼 필지 하나뿐이면 모순 안내와 합쳐 당사자마다 한 번만 말한다", () => {
    render(<FarmingEligibilitySection farming={farming(true)} estateItems={[far]} onChange={() => {}} />);
    expect(rows()).toHaveLength(2);
    for (const row of rows()) expect(row.textContent).toContain("사용자 명시 통과 / 자동 30km 초과");
    expect(screen.queryAllByText(/자동 30km 초과/)).toHaveLength(2);
    expect(screen.queryByText(/직선거리 30km를 넘는 재산/)).toBeNull();
  });

  it("거주 요건을 켜지 않았으면 벗어난 필지 행만 보여준다", () => {
    render(<FarmingEligibilitySection farming={farming(false)} estateItems={[far]} onChange={() => {}} />);
    expect(rows()).toHaveLength(2);
    expect(screen.queryByText(/사용자 명시 통과/)).toBeNull();
  });

  it("모두 30km 이내면 행이 없다", () => {
    render(<FarmingEligibilitySection farming={farming(true)} estateItems={[near]} onChange={() => {}} />);
    expect(rows()).toHaveLength(0);
  });
});
