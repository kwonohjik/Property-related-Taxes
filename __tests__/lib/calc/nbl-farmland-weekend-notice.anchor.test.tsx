// @vitest-environment jsdom
/**
 * ⑤ UI 위젯 anchor — 집행기준 104의3-168의8-6 주말·체험영농 토글 안내 (입력 칸 없음 · 2026-12-14 사용자 결정)
 *
 * 법문(농지법 §7③ 후단)은 「세대원 전부가 소유하는 총 면적」이 1,000㎡ 미만일 것을 요구하나 엔진은 이 농지 1필지의 면적만 본다.
 * 또 소령 부칙 제31659호 제3조②(2021.5.4. 전 사업인정고시 수용은 종전 규정)는 반영하지 않는다.
 * 두 갭을 화면에서 알리는 문구가 사라지면 사용자는 세대 합산과 종전규정 예외가 자동 처리된다고 오인할 수 있다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { FarmlandDetailSection } from "@/components/calc/transfer/nbl/FarmlandDetailSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterEach(cleanup);

describe("주말·체험영농 토글 안내 (집행기준 104의3-168의8-6)", () => {
  it("세대원 합산·2022.1.1. 이후 양도·종전규정 예외(확인 필요)를 알린다", () => {
    const { container } = render(<FarmlandDetailSection asset={makeDefaultAsset(1)} onAssetChange={() => {}} />);
    const text = container.textContent ?? "";
    expect(text).toContain("세대원 전부가 소유한 총 면적");
    expect(text).toContain("직접 합산");
    expect(text).toContain("2022.1.1. 이후");
    expect(text).toContain("부칙 제31659호 제3조②");
    expect(text).toContain("반영하지 않으므로 확인 필요");
  });

  it("라벨은 「미만」이고 「이하」가 아니다 (농지법 §7③)", () => {
    const { container } = render(<FarmlandDetailSection asset={makeDefaultAsset(1)} onAssetChange={() => {}} />);
    expect(container.textContent).toContain("주말농장 (의제자경, 1,000㎡ 미만)");
    expect(container.textContent).not.toContain("1,000㎡ 이하");
  });
});
