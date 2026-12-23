/**
 * DOM anchor — 「건물(토지 제외)」 소유자 분리 · 매매 · 환산: ③ 양도시 기준시가 = 읽기 전용 합계 + 안내 (V-6).
 * 계획서 `docs/00-pm/building-std-remaining-fixes.plan.md` §6 (Q-1~Q-4 a). 짝: `__tests__/calc/building-std-owner-split-transfer-total.anchor.test.ts`.
 *
 * 수정 전(D-1 실측): ③에 단가×면적 위젯(`StandardPriceInput`, data-field `standardPriceAtTransfer`)이 남아 같은 ㎡당 3,000,000 칸이 2개(축 A 카드 + 위젯)였고
 * 계산에 쓰이지 않는 총액을 따로 요구했다. 일괄양도 안분 모드는 총액이 안분 키라 종전 위젯을 유지한다(Q-3 a).
 */
import { useState } from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent, within } from "@testing-library/react";
import { CompanionAcquisitionCauseSection } from "@/components/calc/transfer/CompanionAcquisitionCauseSection";
import { CompanionAssetsSection } from "@/components/calc/transfer/CompanionAssetsSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const PARTS = {
  acquisitionArea: "100", transferArea: "100", standardPricePerSqmAtAcq: "100000", buildingStandardPriceAtAcq: "5000000", standardPriceAtAcq: "15000000",
  standardPricePerSqmAtTransfer: "3000000", buildingStandardPriceAtTransfer: "40000000", standardPriceAtTransfer: "340000000",
};
const asset = (over: Partial<AssetForm> = {}) => ({
  ...makeDefaultAsset(1), assetId: "b", addressJibun: "서울 강남구 테스트동 5-1", assetKind: "building", transferType: "regular",
  selfOwns: "building_only", hasSeperateLandAcquisitionDate: true, acquisitionCause: "purchase", acquisitionDate: "2005-06-01", landAcquisitionDate: "2005-06-01",
  useEstimatedAcquisition: true, ...PARTS, ...over,
}) as AssetForm;

function mount(a: AssetForm, transferStdIsApportionKey?: boolean) {
  const { container } = render(
    <CompanionAcquisitionCauseSection asset={a} onChange={vi.fn()} transferDate="2026-02-16" isNewConstruction={false} transferStdIsApportionKey={transferStdIsApportionKey} />,
  );
  return container;
}
const persqmInputs = (c: HTMLElement) => [...c.querySelectorAll("input")].filter((i) => (i as HTMLInputElement).value === "3,000,000").length;

describe("[D1] 소유자 분리 매매 환산 — 총액 칸 대신 합계 + 안내", () => {
  for (const selfOwns of ["building_only", "land_only"] as const)
    for (const saleSplitMode of ["apportioned", "actual", "appraisal"] as const)
      it(`${selfOwns} · 양도가액 ${saleSplitMode} — data-field standardPriceAtTransfer 0 · ㎡당 칸 1 · 합계 340,000,000원 (수정 전 1 · 2 · 없음)`, () => {
        const c = mount(asset({ selfOwns, saleSplitMode, landAppraisalAtTransfer: "500000000", buildingAppraisalAtTransfer: "700000000" } as Partial<AssetForm>));
        expect(c.querySelectorAll('[data-field="standardPriceAtTransfer"]').length).toBe(0);
        expect(persqmInputs(c)).toBe(1);
        expect(screen.getByTestId("owner-split-std-total-transfer-value").textContent).toBe("340,000,000원");
        expect(screen.getByTestId("owner-split-std-total-transfer-note").textContent).toContain("위 「양도시 기준시가 (§99①1호 가목·나목)」 카드");
        expect(screen.queryByTestId("split-sale-std-card")).not.toBeNull();
      });
});

describe("[D2·D3·D4] 옛 저장값 · 안분 키 · 대조", () => {
  it("D2 옛 총액 300M(합 340M과 다름) — 합계 「—」 · 안내가 위 카드를 가리킨다", () => {
    mount(asset({ standardPriceAtTransfer: "300000000" }));
    expect(screen.getByTestId("owner-split-std-total-transfer-value").textContent).toBe("—");
    const legacy = screen.getByTestId("owner-split-std-total-transfer-legacy").textContent ?? "";
    expect(legacy).toContain("300,000,000원");
    expect(legacy).toContain("위 카드의 두 칸");
  });
  it("D2b 총액 빈칸 · 두 부분은 참 — 「—」만 두지 않고 기록 안 됨 안내(「전에 저장한」 아님)", () => {
    mount(asset({ standardPriceAtTransfer: "" }));
    expect(screen.getByTestId("owner-split-std-total-transfer-value").textContent).toBe("—");
    expect(screen.queryByTestId("owner-split-std-total-transfer-legacy")).toBeNull();
    const note = screen.getByTestId("owner-split-std-total-transfer-unrecorded").textContent ?? "";
    expect(note).toContain("아직 기록되지 않았습니다");
    expect(note).toContain("위 카드의 두 칸");
  });
  it("D3 일괄양도 안분 키(transferStdIsApportionKey) — 종전 위젯 그대로(총액 칸 1 · ㎡당 칸 2 · 합계 없음)", () => {
    const c = mount(asset(), true);
    expect(c.querySelectorAll('[data-field="standardPriceAtTransfer"]').length).toBe(1);
    expect(persqmInputs(c)).toBe(2);
    expect(screen.queryByTestId("owner-split-std-total-transfer")).toBeNull();
  });
  it("D4 대조 — 양쪽 소유(F-2)는 종전 두 칸 블록 · 실지취득 소유자 분리는 양도시 칸 자체가 없다", () => {
    mount(asset({ selfOwns: "both", hasSeperateLandAcquisitionDate: false }));
    expect(screen.queryByTestId("bundled-std-total-transfer")).not.toBeNull();
    expect(screen.queryByTestId("owner-split-std-total-transfer")).toBeNull();
    cleanup();
    const c = mount(asset({ useEstimatedAcquisition: false }));
    expect(screen.queryByTestId("owner-split-std-total-transfer")).toBeNull();
    expect(c.querySelectorAll('[data-field="standardPriceAtTransfer"]').length).toBe(0);
  });
});

describe("[D5] 배선 — CompanionAssetsSection이 안분 키 여부를 ③까지 내리고, 축 A 건물분 입력이 같은 이벤트에서 합계를 쓴다", () => {
  const LAND = {
    ...makeDefaultAsset(2), assetId: "l", assetKind: "land", acquisitionCause: "purchase", transferType: "regular", acquisitionDate: "2020-06-01",
    acquisitionArea: "100", transferArea: "100", standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000",
  } as AssetForm;
  const holder: { latest: AssetForm[] } = { latest: [] };
  function Harness({ initial, mode }: { initial: AssetForm[]; mode: "actual" | "apportioned" }) {
    const [assets, setAssets] = useState(initial);
    return (
      <CompanionAssetsSection
        assets={assets}
        bundledSaleMode={mode}
        onChange={(a) => { holder.latest = a; setAssets(a); }}
        transferDate="2026-02-16"
        splitMode="companion"
        onFractionalToggle={() => {}}
        assetErrors={{ 0: "펼침", 1: "펼침" }}
      />
    );
  }
  const typeBuilding = (v: string) => {
    const card = screen.getAllByTestId("split-sale-std-card")[0];
    fireEvent.change(within(card).getByTestId("split-building-std-transfer"), { target: { value: v } });
  };

  it("구분 기재 — 합계 표시 · 건물분 45,000,000 입력 → 저장 총액 345000000", () => {
    render(<Harness initial={[asset({ buildingStandardPriceAtTransfer: "", standardPriceAtTransfer: "" }), LAND]} mode="actual" />);
    expect(screen.queryByTestId("owner-split-std-total-transfer")).not.toBeNull();
    typeBuilding("45000000");
    expect(holder.latest[0].standardPriceAtTransfer).toBe("345000000");
    expect(screen.getByTestId("owner-split-std-total-transfer-value").textContent).toBe("345,000,000원");
  });
  it("실지취득에서 축 A 두 칸을 먼저 넣고 「환산취득가」(value=estimated)를 고르면 같은 이벤트에서 합계 340,000,000원 (수정 전 총액 \"\" · 「—」)", () => {
    render(<Harness initial={[asset({ useEstimatedAcquisition: false, buildingStandardPriceAtTransfer: "", standardPriceAtTransfer: "" }), LAND]} mode="actual" />);
    typeBuilding("40000000");
    expect(holder.latest[0].standardPriceAtTransfer).toBe("");
    const estimated = document.querySelectorAll<HTMLInputElement>('input[type="radio"][value="estimated"]');
    expect(estimated.length).toBeGreaterThan(0);
    fireEvent.click(estimated[0]);
    expect(holder.latest[0].useEstimatedAcquisition).toBe(true);
    expect(holder.latest[0].standardPriceAtTransfer).toBe("340000000");
    expect(screen.getByTestId("owner-split-std-total-transfer-value").textContent).toBe("340,000,000원");
  });
  it("일괄양도 안분 — 종전 위젯 · 건물분을 입력해도 안분 키(총액 300M)를 덮어쓰지 않는다", () => {
    render(<Harness initial={[asset({ standardPriceAtTransfer: "300000000" }), LAND]} mode="apportioned" />);
    expect(screen.queryByTestId("owner-split-std-total-transfer")).toBeNull();
    typeBuilding("45000000");
    expect(holder.latest[0].buildingStandardPriceAtTransfer).toBe("45000000");
    expect(holder.latest[0].standardPriceAtTransfer).toBe("300000000");
  });
});
