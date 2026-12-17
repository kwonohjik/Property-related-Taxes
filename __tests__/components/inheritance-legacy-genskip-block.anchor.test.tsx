/**
 * 옛 이력의 세대생략 할증(§27) 전역 입력 차단 — 사용자 결정 2026-12-18 A안
 *
 * 2026-06-01 전 이력은 전역 「세대생략 상속」 토글·금액을 폼에 담고 있고, 「수정」 복원은 그것을 그대로 펼친다. 화면에는 칸이 없어
 * 보이지도 지울 수도 없었다(실측: 손자 유증을 지운 뒤에도 할증 17,932,330원이 남아 결정세액 231,345,000 → 248,739,360).
 * 1단계 단계 오류 ↔ 계산 직전 폼 검사가 같은 술어·문구이고, 1단계 카드의 「옛 입력 지우기」만 푼다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, applyRestoredInheritanceForm, type FormState } from "@/components/calc/inheritance/shared";
import { LegacyGenerationSkipCard } from "@/components/calc/inheritance/LegacyGenerationSkipCard";
import { LEGACY_GLOBAL_GENERATION_SKIP_MESSAGE } from "@/lib/calc/inheritance-legacy-generation-skip";
import { CLEARED_LEGACY_GENERATION_SKIP } from "@/lib/calc/inheritance-legacy-generation-skip";
import { legacyGlobalGenerationSkipError } from "@/lib/calc/inheritance-legacy-generation-skip";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const CHILD: Heir = { id: "c", name: "자녀", relation: "child", birthDate: "1975-01-01" };
const GRAND: Heir = { id: "g", name: "손자", relation: "legatee", birthDate: "2000-01-01" };
/** 2026-06-01 전 저장 이력 — 전역 3필드가 켜져 있고 손자 카드에는 지정이 없다 */
const OLD_RECORD: Partial<FormState> = {
  deathDate: "2026-05-21",
  heirs: [CHILD, GRAND],
  isGenerationSkip: true,
  isMinorHeir: false,
  generationSkipAssetAmount: "500,000,000",
};
const restored = () => applyRestoredInheritanceForm(INITIAL_FORM, OLD_RECORD);

describe("옛 이력 전역 세대생략 입력 — 복원·차단·지우기", () => {
  it("복원하면 전역 필드가 그대로 남고 1단계 단계 오류가 막는다 · 계산 직전 폼 검사도 같은 문구", () => {
    const form = restored();
    expect(form.isGenerationSkip).toBe(true);
    expect(collectStepErrors(0, form)).toContain(LEGACY_GLOBAL_GENERATION_SKIP_MESSAGE);
    expect(legacyGlobalGenerationSkipError(form)).toBe(LEGACY_GLOBAL_GENERATION_SKIP_MESSAGE);
  });

  it("손자 카드를 지정해도 지우기 전에는 막는다(카드 지정 = 자동 해제 아님)", () => {
    const form = { ...restored(), heirs: [CHILD, { ...GRAND, isGenerationSkipBeneficiary: true }] };
    expect(collectStepErrors(0, form)).toContain(LEGACY_GLOBAL_GENERATION_SKIP_MESSAGE);
  });

  it("새 폼·지운 뒤에는 막지 않는다", () => {
    expect(collectStepErrors(0, { ...INITIAL_FORM, deathDate: "2026-05-21", heirs: [CHILD] })).not.toContain(
      LEGACY_GLOBAL_GENERATION_SKIP_MESSAGE,
    );
    const cleared = { ...restored(), ...CLEARED_LEGACY_GENERATION_SKIP };
    expect(collectStepErrors(0, cleared)).not.toContain(LEGACY_GLOBAL_GENERATION_SKIP_MESSAGE);
    expect(legacyGlobalGenerationSkipError(cleared)).toBeNull();
  });

  it("카드: 옛 입력값 표시 · 「옛 입력 지우기」가 전역 3필드를 기본값으로 · 꺼져 있으면 렌더하지 않는다", () => {
    const onClear = vi.fn();
    render(<LegacyGenerationSkipCard form={restored()} onClear={onClear} />);
    expect(screen.getByTestId("legacy-global-genskip-values").textContent).toContain("세대생략 상속재산 500,000,000원");
    fireEvent.click(screen.getByTestId("legacy-global-genskip-clear"));
    expect(onClear).toHaveBeenCalledWith({ isGenerationSkip: false, isMinorHeir: false, generationSkipAssetAmount: "" });
    cleanup();
    render(<LegacyGenerationSkipCard form={{ ...restored(), generationSkipAssetAmount: "" }} onClear={onClear} />);
    expect(screen.getByTestId("legacy-global-genskip-values").textContent).toContain("입력 없음(산출세액 전액 할증)");
    cleanup();
    render(<LegacyGenerationSkipCard form={INITIAL_FORM} onClear={onClear} />);
    expect(screen.queryByTestId("legacy-global-genskip-card")).toBeNull();
  });
});
