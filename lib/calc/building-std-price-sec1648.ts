/**
 * 건물 기준시가 폼 — §164⑧(동일조정기간) **적용 여부**의 폼 상태 판정 이음매.
 *
 * 엔진·④변환·⑧검증·UI 네 층이 같은 술어(`isSameAdjustmentPeriodConversion`)를 **같은 제외 모드**와 함께
 * 물어야 한다. 한 층만 모드를 빼면 「화면에 없는 칸을 요구하는 차단」(복합 × 연도교차 — F-15) 또는
 * 「§164⑧ 입력이 조용히 버려짐」, 「법적 근거 없는 ⑧ 강제 환산」(최초고시 모드 — F-12)이 된다.
 *
 * 제외 모드(= §164⑧ 을 적용하지 않는 모드):
 *  · 양도 복합구조 — 별도 반환 경로(`calcTransferComposite`)라 ⑧ 을 지원하지 않는다
 *    (설계 building-std-price-nts-report.ui.design.md:58·98, 동일연도 복합 미지원의 연장)
 *  · 둘째 시점이 최초고시·최초공시(`secondPointFirstNotice`) — 소령 §164⑦ 괄호 단서는 합계액이 같을 때만
 *    ⑧ 을 준용하므로 건물분만 ⑧ 환산할 근거가 없다(합계 일치 판정은 A11 — 이 이음매의 범위 밖)
 *
 * 폼 상태 `f` 만 읽는다 — `useEffect → store` 미러링 없이 렌더·검증·변환이 같은 함수를 부른다.
 */
import { isSameAdjustmentPeriodConversion } from "@/lib/tax-engine/same-adjustment-period-std-price";
import type { BuildingStdPriceFormState } from "./building-std-price-form";

/** 연도 문자열 → 정수(미입력·비숫자 = undefined). `form.ts` 의 `intOrUndef` 와 같은 규칙 — 순환 import 회피용 복제 */
const yearOf = (s: string): number | undefined => {
  const n = parseInt(s, 10);
  return Number.isNaN(n) ? undefined : n;
};

type Sec1648Fields = Pick<
  BuildingStdPriceFormState,
  | "taxType"
  | "isMechanicalParking"
  | "apartmentConversionMode"
  | "compositeMode"
  | "secondPointFirstNotice"
  | "crossYearSameAdjust"
  | "acquisitionYear"
  | "transferYear"
>;

/** 양도 복합구조가 실제로 계산 경로가 되는가 — ④ 복합 분기·⑧ 복합 분기와 같은 조건 */
export function isCompositeTransferActive(
  f: Pick<BuildingStdPriceFormState, "isMechanicalParking" | "apartmentConversionMode" | "compositeMode">,
): boolean {
  return f.compositeMode && !f.isMechanicalParking && !f.apartmentConversionMode;
}

/** §164⑧ 을 적용하지 않는 모드인가 — 복합구조 · 최초고시 둘째 시점 */
export function isSec1648ExcludedMode(
  f: Pick<
    BuildingStdPriceFormState,
    "isMechanicalParking" | "apartmentConversionMode" | "compositeMode" | "secondPointFirstNotice"
  >,
): boolean {
  return isCompositeTransferActive(f) || f.secondPointFirstNotice === true;
}

/**
 * 폼 상태에서 §164⑧ 환산이 **적용되는가** — 네 층의 단일 술어.
 * (연도 축 판정은 엔진 leaf, 제외 모드는 위 이음매.)
 */
export function isSec1648Applied(f: Sec1648Fields): boolean {
  if (f.taxType !== "transfer") return false;
  if (f.isMechanicalParking || f.apartmentConversionMode) return false;
  return isSameAdjustmentPeriodConversion(
    yearOf(f.acquisitionYear),
    yearOf(f.transferYear),
    f.crossYearSameAdjust,
    isSec1648ExcludedMode(f),
  );
}
