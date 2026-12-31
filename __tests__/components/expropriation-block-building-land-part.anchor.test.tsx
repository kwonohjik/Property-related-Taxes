/**
 * DOM anchor — 공익수용 ② 보상가액: 건물(토지 제외)은 토지분을 직접 받는다 (V-16 Q-3 a)
 *
 * 계획서: docs/00-pm/building-164-9-no1-denominator.plan.md §4.3 · D1.
 * 종전: 현금 + 채권 ÷ 양도면적을 자동으로 채워 건물 보상금이 섞였다(현금 10억 · 100㎡ → 10,000,000). 양도가액 자동 반영은 그대로다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { ExpropriationBlock } from "@/components/calc/transfer/ExpropriationBlock";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

function Harness({ init, onPatch }: { init: Partial<AssetForm>; onPatch?: (p: Partial<AssetForm>) => void }) {
  const [a, setA] = useState<AssetForm>({
    ...makeDefaultAsset(1), acquisitionCause: "purchase", acquisitionDate: "2022-01-10", useEstimatedAcquisition: true, transferCause: "public_expropriation",
    acquisitionArea: "100", transferArea: "100", standardPricePerSqmAtTransfer: "2400000", buildingStandardPriceAtTransfer: "160000000",
    reductions: [{ type: "public_expropriation", expropriationCash: "0", expropriationBond: "0" }], ...init,
  } as unknown as AssetForm);
  return <ExpropriationBlock asset={a} onChange={(p) => { onPatch?.(p); setA((x) => ({ ...x, ...p })); }} transferDate="2026-03-01" />;
}
const typeCash = (c: HTMLElement) => {
  const el = c.querySelector<HTMLInputElement>('[data-testid="expr-cash"]')!;
  fireEvent.change(el.tagName === "INPUT" ? el : el.querySelector("input")!, { target: { value: "1000000000" } });
};

describe("② 보상가액 자동 채움", () => {
  it.each([
    ["building", "", "② 토지분 보상가액", "건물 보상금은 빼고"],
    ["general_building", "", "② 보상가액", "건물 보상금은 빼고"],
    ["land", "10000000", "② 보상가액", "자동 산정"],
  ] as const)("%s — 현금 10억 → ② = %j · 양도가액은 10억 반영", (assetKind, comp, label, hint) => {
    const got: Partial<AssetForm> = {};
    const { container } = render(<Harness onPatch={(p) => Object.assign(got, p)} init={{ assetKind, gbTransferLandPricePerSqm: "2400000" } as Partial<AssetForm>} />);
    typeCash(container);
    expect(got.compensationPerSqm || "").toBe(comp);
    expect(got.actualSalePrice).toBe("1000000000");
    expect(container.textContent).toContain(label);
    expect(container.textContent).toContain(hint);
  });

  it("건물 — 적용 문구가 토지분 + 건물분 · 토지는 종전 문구", () => {
    const filled = { compensationPerSqm: "2000000", compensationBasisStdPrice: "2200000" };
    const b = render(<Harness init={{ assetKind: "building", ...filled }} />).container.textContent!.replace(/\s+/g, " ");
    expect(b).toContain("→ 적용 양도시 기준시가 = 토지분 2,000,000 원/㎡ (셋 중 최소) × 토지 면적 + 건물분 160,000,000 원");
    cleanup();
    const l = render(<Harness init={{ assetKind: "land", ...filled }} />).container.textContent!.replace(/\s+/g, " ");
    expect(l).toContain("→ 적용 양도시 기준시가 = 2,000,000 원/㎡ (셋 중 최소)");
    expect(l).not.toContain("건물분");
  });

  it("§164⑧ 환산을 켠 토지 — ㎡당 최솟값 대신 비교 대상을 알린다(V-18) · 건물은 종전 문구", () => {
    const filled = { compensationPerSqm: "9000000", compensationBasisStdPrice: "9000000", sapEnabled: true };
    const l = render(<Harness init={{ assetKind: "land", ...filled }} />).container.textContent!.replace(/\s+/g, " ");
    expect(l).toContain("① 대신 시행령 §164⑧로 환산한 총액을 ②·③ × 면적과 비교해");
    expect(l).not.toContain("셋 중 최소");
    cleanup();
    expect(render(<Harness init={{ assetKind: "building", ...filled }} />).container.textContent).toContain("셋 중 최소");
  });
});
