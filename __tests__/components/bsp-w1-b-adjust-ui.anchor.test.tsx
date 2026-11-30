/**
 * 건물 기준시가 리뷰(2026-11-30) 묶음 B — 조정률 모달·섹션 F-5 · F-6 · F-46 · F-18.
 * 리뷰 문서: docs/00-pm/building-std-price-review-2026-11.plan.md
 *
 * F-5  주거용(아파트 포함)에는 지능형건축물 조정률을 적용하지 않는다(고시 제2025-39호 제11조 구분 II
 *      적용범위 「주거용건물은 아파트에 한해 최고층수기준만 적용한다」) — 모달이 주거여도 지능형을 고르게 했다.
 * F-6  섹션 칩·모달 미리보기가 주거·아파트를 용도번호 없이 플래그만으로 판정해 엔진과 다른 %를 보였다.
 * F-46 지능형을 「없음」으로 되돌려도 키가 undefined 로 남아 칩이 「특성 1개」로 셌다.
 * F-18 조정률 직접입력 칸 placeholder 「100」(숫자 예시 금지) + hint 가 빈칸(구분 II 자동)과 100 을 같게 읽혔다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import * as fs from "node:fs";
import { AdjustmentRateModal } from "@/components/calc/building-std-price/AdjustmentRateModal";
import { BuildingStdPriceForm } from "@/components/calc/building-std-price/BuildingStdPriceForm";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import type { BuildingStdPriceFormState } from "@/lib/calc/building-std-price-form";
import type { SpecialAdjustmentFeatures } from "@/lib/tax-engine/types/building-standard-price.types";

afterEach(cleanup);

function renderModal(over: {
  isResidential?: boolean;
  isApartment?: boolean;
  floorArea?: number;
  initial?: SpecialAdjustmentFeatures | null;
  usageYear?: number;
  usageNo?: number;
}) {
  const onApply = vi.fn<(f: SpecialAdjustmentFeatures, res: boolean, apt: boolean) => void>();
  render(
    <AdjustmentRateModal
      open
      onOpenChange={() => {}}
      structureIndex={100}
      structureKey="rc"
      floorArea={over.floorArea ?? 500}
      isResidential={over.isResidential ?? false}
      isApartment={over.isApartment ?? false}
      initial={over.initial ?? null}
      onApply={onApply}
      usageYear={over.usageYear}
      usageNo={over.usageNo}
    />,
  );
  return onApply;
}

const radio = (label: string) => screen.getByRole("radio", { name: label }) as HTMLInputElement;

describe("F-46 지능형 「없음」으로 되돌리면 키가 남지 않는다", () => {
  it("3·4등급 → 없음 → 적용: features 에 intelligentBuildingGrade 키가 없다", () => {
    const onApply = renderModal({});
    fireEvent.click(radio("3·4등급 (110)"));
    // 「없음」 라디오는 II 지능형·V 개축 두 그룹에 있다 — 지능형이 첫 그룹
    fireEvent.click(screen.getAllByRole("radio", { name: "없음" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "적용" }));
    const features = onApply.mock.calls[0][0] as SpecialAdjustmentFeatures;
    expect(Object.keys(features)).toEqual([]);
  });
});

describe("F-5 모달 — 주거용이면 지능형 등급을 고를 수 없다", () => {
  it("주거 토글 ON → 3·4등급·1·2등급 비활성, 「없음」은 고를 수 있다", () => {
    renderModal({ isResidential: true });
    expect(radio("3·4등급 (110)").disabled).toBe(true);
    expect(radio("1·2등급 (120)").disabled).toBe(true);
    expect(screen.getAllByRole("radio", { name: "없음" })[0].hasAttribute("disabled")).toBe(false);
  });

  it("역방향 가드 — 비주거면 지능형 등급을 고를 수 있다", () => {
    renderModal({ isResidential: false, usageYear: 2026, usageNo: 28 });
    expect(radio("1·2등급 (120)").disabled).toBe(false);
  });

  it("용도번호가 주거(단독 #2)면 토글이 꺼져 있어도 비활성 — 엔진은 용도번호로 판정한다", () => {
    renderModal({ isResidential: false, usageYear: 2026, usageNo: 2 });
    expect(radio("1·2등급 (120)").disabled).toBe(true);
  });

  // 리뷰 보정: 예전에 고른 등급이 draft 에 남으면 비활성 라디오가 선택된 채 보이고, 적용 시 그 키가
  // 저장돼 칩 「특성 N개」가 엔진이 무시하는 항목까지 셌다(금액 0원 영향).
  it("주거인데 예전 등급이 남아 있으면 「없음」이 선택돼 보이고, 적용 시 그 키를 빼고 돌려준다", () => {
    const onApply = renderModal({ initial: { intelligentBuildingGrade: "1-2", houseTypeTier: 17 }, usageYear: 2026, usageNo: 2 });
    expect(radio("1·2등급 (120)").checked).toBe(false);
    expect((screen.getAllByRole("radio", { name: "없음" })[0] as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "적용" }));
    expect(onApply.mock.calls[0][0]).toEqual({ houseTypeTier: 17 });
  });

  it("역방향 가드 — 비주거면 예전 등급을 그대로 돌려준다", () => {
    const onApply = renderModal({ initial: { intelligentBuildingGrade: "1-2" }, usageYear: 2026, usageNo: 28 });
    expect(radio("1·2등급 (120)").checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "적용" }));
    expect(onApply.mock.calls[0][0]).toEqual({ intelligentBuildingGrade: "1-2" });
  });
});

describe("F-6 모달 미리보기 = 엔진 조정률 (용도번호 판정 공유)", () => {
  it("단독 #2 400㎡ {houseTypeTier:17} 플래그 없음 → 미리보기 140.0%(종전 126.0% = 9번 90 이 섞임)", () => {
    renderModal({ floorArea: 400, initial: { houseTypeTier: 17 }, usageYear: 2026, usageNo: 2 });
    expect(screen.getByText(/예상 조정률/).textContent).toContain("140.0%");
    // 엔진 대조(같은 입력)
    const r = calcBuildingStandardPrice({
      taxType: "inheritance_gift",
      floorArea: 400,
      builtYear: 2000,
      valuationYear: 2026,
      valuation: { structureKey: "rc", usageNo: 2, landPricePerM2: 2_500_000 },
      specialFeatures: { houseTypeTier: 17 },
    });
    expect(r.valuation?.adjustmentRate).toBe(1.4);
  });

  it("적용 시 돌려주는 주거 플래그는 사용자 토글 그대로다(용도번호 판정값을 플래그로 굳히지 않는다)", () => {
    const onApply = renderModal({ floorArea: 400, initial: { houseTypeTier: 17 }, usageYear: 2026, usageNo: 2 });
    fireEvent.click(screen.getByRole("button", { name: "적용" }));
    expect(onApply.mock.calls[0][1]).toBe(false);
    expect(onApply.mock.calls[0][2]).toBe(false);
  });
});

function renderInheritance(over: Partial<BuildingStdPriceFormState>) {
  render(
    <BuildingStdPriceForm
      lockedTaxType="inheritance_gift"
      initialForm={{
        builtYear: "2000",
        floorArea: "400",
        eventDate: "2026-03-01",
        valStructureKey: "rc",
        valUsageNo: "2",
        valLandPrice: "2,500,000",
        ...over,
      }}
      onResult={() => {}}
    />,
  );
}

describe("F-6 섹션 칩 = 엔진 조정률", () => {
  it("단독 #2 {houseTypeTier:17} 모달 미개봉(플래그 false) → 칩 140.0%(종전 126.0%)", () => {
    renderInheritance({ adjustmentMode: "features", adjustmentFeatures: { houseTypeTier: 17 } });
    const chip = screen.getByText(/특성 1개 적용/);
    expect(chip.textContent).toContain("140.0%");
  });

  it("아파트 #1 500㎡ {roofMaterial:1} → 칩 100.0%(종전 90.0% = 연면적 9번이 붙음)", () => {
    renderInheritance({ valUsageNo: "1", floorArea: "500", adjustmentMode: "features", adjustmentFeatures: { roofMaterial: 1 } });
    expect(screen.getByText(/특성 1개 적용/).textContent).toContain("100.0%");
  });
});

describe("F-18 조정률 직접입력 칸 — 숫자 placeholder 없음 · 빈칸 의미 안내", () => {
  it("단일 직접입력 칸에 placeholder 「100」이 없고, hint 가 빈칸 = 구분 II 자동 적용을 알린다", () => {
    renderInheritance({ valUsageNo: "41", adjustmentMode: "manual", manualAdjustmentRate: "" });
    expect(screen.queryByPlaceholderText("100")).toBeNull();
    expect(document.body.textContent).toContain("비우면");
    expect(document.body.textContent).not.toContain("100 = 1.0(미적용)");
  });

  it("복합 부분 조정률·공용 조정률 칸에도 숫자 placeholder 가 없다", () => {
    const src = fs.readFileSync("components/calc/building-std-price/CompositePartsSection.tsx", "utf8");
    expect(src).not.toMatch(/placeholder="100"/);
  });
});
