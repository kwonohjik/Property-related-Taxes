/**
 * 주택 세부담상한 경과조치(2024~2028 귀속) — 직전 연도 고지서 재산세(본세) 입력 판정 leaf.
 *
 * 근거: 종합부동산세법 시행령 대통령령 제35352호 부칙 제6조① (COMPREHENSIVE.TAX_CAP_HOUSING_TRANSITIONAL).
 * 3중 패턴 — ⑤ 위젯(숨김)·④ API 변환(전송)·⑧ validate가 **같은 술어**를 import한다(UI 통과 ↔ 서버·validate 차단 모순 방지).
 * 엔진 게이트(`comprehensive-property-tax-lines.ts`)와 같은 조건: 귀속 2024~2028 ∧ 재산세 부과세액 직접입력 없음.
 * 법인(§9② 전 유형 — §9②3호 포함)도 대상이다: 종전 지방세법 §122 단서가 「주택[법인 소유의 주택은 제외한다]」이라 법인 주택은 본문 150%를 받는다.
 * 연도 상수는 `PROPERTY_CONST.HOUSING_TAX_CAP_ABOLISHED_YEAR`·`HOUSING_TAX_CAP_EXPIRY_YEAR` 재사용 — 화면이 연도를 따로 적지 않는다.
 *
 * 의미(엔진 계약): 양수 = 상한 적용 · 0 = 「직전 과세 없음(신축 등)」 미적용·경고 없음 · 빈칸 = 미적용 + 엔진 경고.
 * 그러므로 빈칸은 막지 않는다(신축·직전 무과세·직접입력 사용자) — 음수·숫자 아님만 막는다.
 */

import { PROPERTY_CONST } from "@/lib/tax-engine/legal-codes";
import type { ComprehensiveFormData, PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";

/** 과세연도(귀속)가 경과조치 적용 연도(2024~2028)인가 */
export function isHousingTransitionalCapYear(assessmentYear: number): boolean {
  return (
    assessmentYear >= PROPERTY_CONST.HOUSING_TAX_CAP_ABOLISHED_YEAR &&
    assessmentYear <= PROPERTY_CONST.HOUSING_TAX_CAP_EXPIRY_YEAR
  );
}

/**
 * 이 주택에 「직전 연도 재산세(본세)」 칸을 묻는가 — 위젯 노출·API 전송·validate 공통.
 * `propertyTaxAmount`(고지서 직접입력)가 있으면 이미 경과조치가 반영된 실부과액이라 묻지 않는다(엔진도 무시).
 */
export function housingTransitionalCapInputApplies(args: {
  assessmentYear: number;
  propertyTaxAmount: string | undefined;
}): boolean {
  return (
    isHousingTransitionalCapYear(args.assessmentYear) &&
    !args.propertyTaxAmount // 직접입력과 같은 판정 — comprehensive-api.ts `p.propertyTaxAmount ? … : undefined`
  );
}

/** 폼의 과세연도 → 숫자 (API body와 같은 기본값) */
function assessmentYearOf(formData: Pick<ComprehensiveFormData, "assessmentYear">): number {
  return parseInt(formData.assessmentYear) || new Date().getFullYear();
}

/**
 * ④ API 변환 — 주택별 `previousYearHousingBaseTax`. 술어 불성립·빈칸 = undefined(미전송), 값(0 포함) = number.
 * 숫자가 아닌 값은 보내지 않는다(⑧이 먼저 막는다).
 */
export function previousYearHousingBaseTaxApiValue(
  p: Pick<PropertyEntry, "previousYearHousingBaseTax" | "propertyTaxAmount">,
  ctx: { assessmentYear: number },
): number | undefined {
  if (!housingTransitionalCapInputApplies({ ...ctx, propertyTaxAmount: p.propertyTaxAmount })) return undefined;
  const raw = (p.previousYearHousingBaseTax ?? "").replace(/,/g, "").trim();
  if (raw === "" || !/^\d+$/.test(raw)) return undefined;
  return parseInt(raw, 10);
}

/**
 * ⑧ validate — 값이 있으면 0 이상 정수만. 빈칸은 막지 않는다. 술어 불성립(연도 밖·직접입력)은 무시.
 * 최종 계산 직전 체인(page.tsx)에도 연결한다 — Step1에서 과세연도를 나중에 바꾼 경로 방어.
 */
export function validateHousingTransitionalCap(
  formData: ComprehensiveFormData,
): string | null {
  const assessmentYear = assessmentYearOf(formData);
  for (let i = 0; i < formData.properties.length; i++) {
    const p = formData.properties[i];
    if (!housingTransitionalCapInputApplies({ assessmentYear, propertyTaxAmount: p.propertyTaxAmount })) {
      continue;
    }
    const raw = (p.previousYearHousingBaseTax ?? "").replace(/,/g, "").trim();
    if (raw !== "" && !/^\d+$/.test(raw)) {
      return `주택 ${i + 1}: 직전 연도 재산세(본세)는 0원 이상의 원 단위 정수로 입력하세요.`;
    }
  }
  return null;
}
