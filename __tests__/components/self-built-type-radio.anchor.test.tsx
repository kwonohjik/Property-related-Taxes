/**
 * 「본인이 신축 또는 증축한 건물입니까?」 구분 — native 버튼(선택 상태 aria 없음)을 `RadioCardGroup`으로 바꿨다(UI 규칙 「토글 가시성 원칙」).
 * 값 축(`new`·`extension`)과 선택 상태·onChange를 값으로 본다(`__tests__/components/CLAUDE.md`).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { SelfBuiltSection } from "@/components/calc/transfer/SelfBuiltSection";
import { radioValues, checkedRadioValue } from "./_helpers/radio-values";

afterEach(cleanup);

const noop = () => {};
function section(buildingType: "new" | "extension" | "", onBuildingTypeChange: (v: "new" | "extension" | "") => void = noop) {
  return (
    <SelfBuiltSection
      isSelfBuilt
      onIsSelfBuiltChange={noop}
      buildingType={buildingType}
      onBuildingTypeChange={onBuildingTypeChange}
      constructionDate=""
      onConstructionDateChange={noop}
      extensionFloorArea=""
      onExtensionFloorAreaChange={noop}
      extensionStdPriceAtAcquisition=""
      onExtensionStdPriceAtAcquisitionChange={noop}
    />
  );
}

describe("SelfBuiltSection — 신축·증축 구분 라디오", () => {
  it("선택지 값은 new·extension, 미선택이면 아무것도 체크되지 않는다", () => {
    const { container } = render(section(""));
    expect(radioValues(container, "buildingType")).toEqual(["new", "extension"]);
    expect(checkedRadioValue(container, "buildingType")).toBeUndefined();
    expect(container.querySelector('[data-field="buildingType"]')).toBeTruthy();
  });

  it("저장값이 선택 상태로 보이고, 고르면 그 값으로 onChange", () => {
    const onChange = vi.fn();
    const { container, getByTestId } = render(section("new", onChange));
    expect(checkedRadioValue(container, "buildingType")).toBe("new");
    fireEvent.click(getByTestId("self-built-type-extension"));
    expect(onChange).toHaveBeenCalledWith("extension");
  });

  it("자산 카드가 둘이어도 라디오 이름이 겹치지 않는다", () => {
    const { container } = render(
      <>
        {section("new")}
        {section("extension")}
      </>,
    );
    const names = new Set(Array.from(container.querySelectorAll('input[type="radio"]')).map((r) => (r as HTMLInputElement).name));
    expect(names.size).toBe(2);
  });
});
