/**
 * @vitest-environment jsdom
 *
 * MHS2612-MS-58 UI — 중과 메뉴 ② 보유 주택 단계: 조합원입주권 양도에는 양도 주택 전용 배제 섹션이 닫히고, 주택으로 되돌리면 다시 열린다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { Step2 } from "@/app/calc/one-house-exemption/steps/Step2";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { makeHouse } from "./one-house-rulings/harness";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

function form(kind: "housing" | "right_to_move_in", transferDate = "2021-06-01"): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    isOneHousehold: true,
    transferDate,
    contractTotalPrice: "500000000",
    assets: [{ ...f.assets[0], assetKind: kind, acquisitionDate: "2015-01-01", regionCode: "1168010100" }],
    houses: [makeHouse("h1", { acquisitionDate: "2010-01-01", region: "capital" }), makeHouse("h2", { acquisitionDate: "2011-01-01", region: "capital" })],
  } as OneHouseJudgmentFormData;
}
const text = (f: OneHouseJudgmentFormData) => {
  const { container } = render(<Step2 form={f} onChange={() => {}} menu="surcharge" />);
  const t = container.textContent ?? "";
  cleanup();
  return t;
};

describe("MHS2612-MS-58 양도 주택 전용 섹션 게이트", () => {
  it("[1] 주택 양도에는 사원용 주택 섹션이 있고 입주권 양도에는 없다", () => {
    expect(text(form("housing"))).toContain("사원용");
    expect(text(form("right_to_move_in"))).not.toContain("사원용 주택");
  });
  it("[5] 입주권 → 주택으로 되돌리면 섹션이 다시 열린다", () => {
    expect(text(form("right_to_move_in"))).not.toContain("사원용 주택");
    expect(text(form("housing"))).toContain("사원용");
  });
  it("[6] 한시 유예 섹션 — 2026-07-01 주택 양도에는 열리고 입주권 양도에는 닫힌다(hideGracePeriod 게이트)", () => {
    const title = "중과 경과조치 조건 입력";
    expect(text(form("housing", "2026-07-01"))).toContain(title);
    expect(text(form("right_to_move_in", "2026-07-01"))).not.toContain(title);
  });
  it("[3] 2024-06-01 한시 배제 창 안 — 주택 양도에도 유예 섹션이 닫혀 있다(회귀 가드)", () => {
    expect(text(form("housing", "2024-06-01"))).not.toContain("중과 경과조치 조건 입력");
  });
});
