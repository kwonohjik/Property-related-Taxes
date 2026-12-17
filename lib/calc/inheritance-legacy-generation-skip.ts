/**
 * 상속세 — 옛 이력에 남은 세대생략 할증(§27) 전역 입력 차단 (사용자 결정 2026-12-18 A안)
 *
 * 2026-06-01(커밋 004ddb0ea) 전에는 화면에 전역 「세대생략 상속」 토글·「세대생략 상속재산」 금액 칸이 있었다. 지금은
 * 1단계 수유자 카드의 「§27 세대생략 할증 대상」(heirs[].isGenerationSkipBeneficiary)으로 지정하고 전역 칸은 화면에 없다.
 * 그런데 이력은 폼 전체를 저장하고 「수정」은 그것을 그대로 펼치므로(applyRestoredInheritanceForm), 그때 켜 둔 이력을 불러오면
 * 보이지도 지울 수도 없는 전역 입력이 API로 가 엔진 레거시 경로(inheritance-generation-skip.ts)를 탄다.
 *
 * 실측(2026-12-18, 상속재산 20억·배우자+자녀+손자 수유자 유증 5억·전역 세대생략 상속재산 5억):
 *   - 손자 카드를 지정하지 않으면 상속인별 배부표가 생략된다(결과 화면은 엔진 경고를 보여 주지 않는다).
 *   - 손자 유증을 지운 뒤에도 할증 17,932,330원이 남아 결정세액 231,345,000 → 248,739,360.
 *   - 영리법인 유증 2억이 함께 있으면 §3의2② 면제가 빠져 결정세액 225,546,879 → 248,739,360.
 * 자동으로 카드를 고르거나 지우지 않는다(어느 카드인지 알 수 없고, 조용히 지우면 할증이 사라진다) — 1단계에 옛 입력값과 「옛 입력 지우기」를
 * 보여 주고, 지우기 전에는 1단계 단계 오류와 계산 직전 폼 검사가 막는다. API(⑫)·엔진의 전역 경로는 직접 호출용으로 그대로 둔다.
 */
import { INH } from "@/lib/tax-engine/legal-codes";

/** 판정에 쓰는 폼 필드 (components/calc/inheritance/shared.ts FormState) */
export interface LegacyGenerationSkipFields {
  isGenerationSkip: boolean;
  isMinorHeir: boolean;
  generationSkipAssetAmount: string;
}

/** 옛 이력의 전역 세대생략 입력이 켜져 있는가 */
export function hasLegacyGlobalGenerationSkip(form: Pick<LegacyGenerationSkipFields, "isGenerationSkip">): boolean {
  return form.isGenerationSkip === true;
}

export const LEGACY_GLOBAL_GENERATION_SKIP_MESSAGE =
  `옛 이력의 세대생략 할증(${INH.GENERATION_SKIP}) 전역 입력이 남아 있습니다 — 지금은 1단계 수유자 카드에서 ` +
  "「§27 세대생략 할증 대상」을 켜서 지정합니다. 세대생략 상속인·수유자 카드를 지정한 뒤 1단계의 「옛 입력 지우기」를 누르세요" +
  "(지우기 전에는 계산할 수 없습니다).";

/** 1단계 단계 오류·계산 직전 폼 검사 — 같은 문구 */
export function legacyGlobalGenerationSkipError(form: Pick<LegacyGenerationSkipFields, "isGenerationSkip">): string | null {
  return hasLegacyGlobalGenerationSkip(form) ? LEGACY_GLOBAL_GENERATION_SKIP_MESSAGE : null;
}

/** 「옛 입력 지우기」 — 전역 3필드를 새 폼 기본값으로 */
export const CLEARED_LEGACY_GENERATION_SKIP: LegacyGenerationSkipFields = {
  isGenerationSkip: false,
  isMinorHeir: false,
  generationSkipAssetAmount: "",
};
