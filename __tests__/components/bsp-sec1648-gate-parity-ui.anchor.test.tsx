/**
 * 묶음 ① §164⑧ 게이트 정합 — UI 층 anchor (리뷰 2026-11-30 F-15 · F-12).
 *
 * 로직 층(⑧·④·엔진)은 `__tests__/calc/building-std-sec1648-gate-parity.anchor.test.ts`.
 * 여기서는 화면이 같은 술어를 쓰는지만 본다: 숨은 칸을 요구하지 않고, 서로 지원하지 않는 두 토글이 함께 켜지지 않는다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { BuildingStdPriceForm } from "@/components/calc/building-std-price/BuildingStdPriceForm";
import type { BuildingStdPriceFormState } from "@/lib/calc/building-std-price-form";

afterEach(cleanup);

const COMPOSITE = /^복합구조 \(층·구역별 구조·용도 상이\)/;
const SEC1648 = "동일조정기간 환산 적용 (§164⑧)";
const SEC1648_SECTION = "동일조정기간 환산 (§164⑧)";

function renderWith(over: Partial<BuildingStdPriceFormState>, transferSectionLabel?: string) {
  render(
    <BuildingStdPriceForm
      lockedTaxType="transfer"
      transferSectionLabel={transferSectionLabel}
      initialForm={{
        builtYear: "2010",
        floorArea: "100",
        acqStructureKey: "rc",
        acqUsageNo: "1",
        acqLandPrice: "1000000",
        ...over,
      }}
      onResult={() => {}}
    />,
  );
}

const cardOf = (title: string | RegExp) =>
  screen.getByRole("switch", { name: title }).closest('[data-slot="toggle-card"]') as HTMLElement;
const isDisabled = (title: string | RegExp) => cardOf(title).hasAttribute("data-disabled");

describe("F-15 양도 복합구조 × 연도교차 §164⑧", () => {
  it("★ 복합구조가 켜져 있으면 §164⑧ 토글은 비활성이고 §164⑧ 섹션·안내는 열리지 않는다", () => {
    renderWith({ acquisitionYear: "2020", transferYear: "2021", compositeMode: true });
    expect(isDisabled(SEC1648)).toBe(true);
    expect(screen.queryByText(SEC1648_SECTION)).toBeNull();
    // 차단 메시지가 요구하는 양도 공시지가 칸이 화면에 있다
    expect(screen.queryByText("양도당시 ㎡당 개별공시지가")).not.toBeNull();
    expect(screen.queryByText(/양도당시 구조·용도·공시지가 입력이/)).toBeNull();
  });

  it("★ §164⑧ 이 켜져 있으면 복합구조 토글은 비활성이다", () => {
    renderWith({ acquisitionYear: "2020", transferYear: "2021", crossYearSameAdjust: true });
    expect(isDisabled(COMPOSITE)).toBe(true);
    expect(isDisabled(SEC1648)).toBe(false);
  });

  it("★ 둘 다 켜진 복원분은 복합구조를 남기고 §164⑧ opt-in 을 끈다(숨은 채 남지 않는다)", () => {
    renderWith({
      acquisitionYear: "2020",
      transferYear: "2021",
      compositeMode: true,
      crossYearSameAdjust: true,
    });
    expect(screen.queryByText(SEC1648_SECTION)).toBeNull();
    expect(screen.getByRole("switch", { name: SEC1648 }).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("switch", { name: COMPOSITE }).getAttribute("aria-checked")).toBe("true");
  });

  it("역방향 — 둘 다 꺼져 있으면 두 토글 모두 활성이다", () => {
    renderWith({ acquisitionYear: "2020", transferYear: "2021" });
    expect(isDisabled(COMPOSITE)).toBe(false);
    expect(isDisabled(SEC1648)).toBe(false);
  });

  it("역방향 — 복합구조 없이 §164⑧ 이 켜지면 종전처럼 §164⑧ 섹션이 열린다", () => {
    renderWith({ acquisitionYear: "2020", transferYear: "2021", crossYearSameAdjust: true });
    expect(screen.queryByText(SEC1648_SECTION)).not.toBeNull();
  });
});

describe("F-12 최초고시 시점 모드", () => {
  it("★ 취득연도 = 최초고시연도여도 §164⑧ 섹션·rose 안내가 열리지 않고 최초고시 칸이 있다", () => {
    renderWith({ acquisitionYear: "2010", transferYear: "2010" }, "최초고시 시점");
    expect(screen.queryByText(SEC1648_SECTION)).toBeNull();
    expect(screen.queryByText(/취득연도와 같은 해 양도/)).toBeNull();
    expect(screen.queryByText("최초고시당시 구조")).not.toBeNull();
    expect(screen.queryByText("최초고시당시 ㎡당 개별공시지가")).not.toBeNull();
    expect(screen.queryByTestId("bsp-first-notice-same-year-note")).not.toBeNull();
  });

  it("★ 복원분에 §164⑧ opt-in 이 켜져 있어도 연도교차에서 §164⑧ 섹션을 열지 않는다", () => {
    renderWith({ acquisitionYear: "2004", transferYear: "2005", crossYearSameAdjust: true }, "최초고시 시점");
    expect(screen.queryByText(SEC1648_SECTION)).toBeNull();
  });

  it("역방향 — 모드가 아니면(양도) 같은 해 양도는 종전대로 §164⑧ 이다", () => {
    renderWith({ acquisitionYear: "2010", transferYear: "2010" });
    expect(screen.queryByText(SEC1648_SECTION)).not.toBeNull();
    expect(screen.queryByText(/취득연도와 같은 해 양도/)).not.toBeNull();
    expect(screen.queryByTestId("bsp-first-notice-same-year-note")).toBeNull();
  });
});
