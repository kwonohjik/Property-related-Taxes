/**
 * 종합부동산세 클라이언트 검증 (동기화 지점 ⑧) + 법인 §9② class 도출.
 *
 * `comprehensive-api.ts`에서 순수 이동(800줄 정책 — 동작 변경 없음). 기존 import 경로(`@/lib/calc/comprehensive-api`)는
 * 그 파일이 다시 내보내 그대로 유지한다.
 */

import { parseAmount } from "@/lib/calc/number-parse";
import { parseDecimal } from "@/lib/calc/number-parse";
import { section8Ref } from "@/lib/tax-engine/comprehensive-section8-number";
import { specialActCombinationIssue } from "@/lib/tax-engine/comprehensive-special-act-house";
import { specialActApiFields } from "./comprehensive-special-act";
import { section8para4RequirementIssue } from "@/lib/tax-engine/comprehensive-s84-requirements";
import { countsAsNormalHouse } from "@/lib/tax-engine/comprehensive-s84-requirements";
import type { RegionalLowPriceMetroArea } from "@/lib/tax-engine/comprehensive-s84-requirements";
import type { ComprehensiveFormData, LandParcelForm } from "@/lib/stores/comprehensive-wizard-store";
import { resolveCorporateHousingClass } from "@/lib/tax-engine/comprehensive-corporate-class";

/**
 * 법인 §9② class 도출 (시행령 §4의4) — 엔진과 동일 헬퍼로 단일 진실. 개인이면 undefined.
 */
export function deriveCorporateClass(formData: ComprehensiveFormData) {
  return (formData.taxpayerType ?? "individual") === "corporate"
    ? resolveCorporateHousingClass(formData.corporateHousingType ?? "general_corp", {
        corpHoldsOnlyPublicPurposeHousing: formData.corpHoldsOnlyPublicPurposeHousing,
        corpHoldsQualifyingRentalHousingOnly: formData.corpHoldsQualifyingRentalHousingOnly,
        corpMeetsSocialEnterpriseRequirements: formData.corpMeetsSocialEnterpriseRequirements,
      }, parseInt(formData.assessmentYear) || undefined)
    : undefined;
}

/**
 * 토지 필지 모드 검증 (⑧ — API/Zod와 동기화). 통과 시 null, 오류 시 메시지.
 * Zod(서버)가 최종 차단하나, UI 통과↔차단 모순 방지를 위해 클라에서 선검증.
 */
export function validateLandParcels(formData: ComprehensiveFormData): string | null {
  const year = parseInt(formData.assessmentYear) || new Date().getFullYear();
  const checkKind = (
    enabled: boolean,
    mode: string,
    parcels: LandParcelForm[],
    priorMode: string,
    label: string,
  ): string | null => {
    if (!enabled || mode !== "parcels") return null;
    const valid = parcels.filter(
      (p) => parseDecimal(p.area) > 0 && parseAmount(p.officialPricePerSqm) > 0,
    );
    if (valid.length === 0) {
      return `${label} 필지 모드에서는 면적·당해 공시지가를 입력한 필지가 1개 이상 필요합니다.`;
    }
    for (const p of valid) {
      if (!p.jurisdiction.trim()) return `${label}: 모든 필지에 시군구를 입력하세요.`;
      const share = parseDecimal(p.shareRatio);
      if (share <= 0 || share > 100) return `${label}: 지분율은 0 초과 100 이하여야 합니다.`;
    }
    if (priorMode === "auto") {
      if (year < 2022) {
        return `${label}: 직전연도 자동 계산은 2022년 이후 귀속만 지원합니다. 직접 입력을 사용하세요.`;
      }
      const withPrior = valid.filter((p) => parseAmount(p.priorOfficialPricePerSqm) > 0).length;
      if (withPrior !== valid.length) {
        return `${label}: 직전연도 공시지가는 전 필지를 입력해야 합니다 (일부만 입력 불가).`;
      }
    }
    return null;
  };
  return (
    checkKind(
      formData.hasAggregateLand,
      formData.landAggregateMode,
      formData.landAggregateParcels,
      formData.landAggregatePriorMode,
      "종합합산 토지",
    ) ??
    checkKind(
      formData.hasSeparateLand,
      formData.landSeparateMode,
      formData.landSeparateParcels,
      formData.landSeparatePriorMode,
      "별도합산 토지",
    )
  );
}

/**
 * 사례6 건물·부속토지 소유자 분리 검증 (⑧ — API/UI 동기화). 분리 ON 시 시가표준액 필수.
 * 미입력 시 callComprehensiveApi가 appurtenantSplit를 strip → 안분 미적용 침묵 누락 → 여기서 차단
 * (UI 통과↔validate 차단 모순 방지 — API strip 게이트(>0)와 동일 조건).
 */
export function validateAppurtenantSplit(formData: ComprehensiveFormData): string | null {
  const corporateClass = deriveCorporateClass(formData);
  const capMode = formData.previousYearCapMode ?? "none";
  const autoMode = corporateClass !== "corporate_special" && capMode === "auto";
  for (const p of formData.properties) {
    if (!p.appurtenantSplitEnabled) continue;
    if (parseAmount(p.landStdValue) <= 0 || parseAmount(p.buildingStdValue) <= 0) {
      return "건물·부속토지 소유자 분리 시 당해연도 토지·건물 시가표준액을 모두 입력해야 합니다.";
    }
    // 직전 시가표준액은 세부담상한 자동계산 모드에서만 사용 → 그때만 필수 (자동 안분 fallback 금지)
    if (
      autoMode &&
      (parseAmount(p.priorLandStdValue) <= 0 ||
        parseAmount(p.priorBuildingStdValue) <= 0)
    ) {
      return "세부담상한 자동계산 시 직전연도 토지·건물 시가표준액을 모두 입력해야 합니다.";
    }
  }
  return null;
}

/**
 * 주택 세부담상한 직전 공시가격 검증 (⑧ — API/UI 동기화).
 * auto 모드 시 전 주택 priorAssessedValue > 0 필수 — 변환은 전 주택 입력 시만 priorHouseValues를
 *   파생하므로 혼재(일부 미입력)는 침묵 누락. 자동 안분 fallback 금지(CLAUDE.md §2).
 * none 모드·corporate_special(상한 미적용)은 직전공시 불필요(미입력 허용).
 */
export function validatePriorAssessedValue(formData: ComprehensiveFormData): string | null {
  const corporateClass = deriveCorporateClass(formData);
  if (corporateClass === "corporate_special") return null;
  const capMode = formData.previousYearCapMode ?? "none";
  if (capMode !== "auto") return null;
  const missing = formData.properties.some(
    (p) => parseAmount(p.priorAssessedValue) <= 0,
  );
  if (missing) {
    return "세부담상한 자동계산 모드에서는 모든 주택의 직전연도 공시가격을 입력해야 합니다.";
  }
  return null;
}

/**
 * 트랙 A 다가구주택 면적안분 검증 (⑧ — API/UI 동기화).
 * multiFamilyEnabled ON 시 유효 행(area>0) 1개 이상, 각 area>0, Σ>0 강제.
 * UI 통과↔validate 차단 모순 방지 (자동 안분 fallback 금지 정책 — CLAUDE.md §2).
 */
export function validateMultiFamily(formData: ComprehensiveFormData): string | null {
  for (const p of formData.properties) {
    if (!p.multiFamilyEnabled) continue;
    if (p.floorUnits.length === 0) {
      return "다가구주택 층별 면적 입력 시 구별(층별) 행을 1개 이상 추가해야 합니다.";
    }
    for (const u of p.floorUnits) {
      if (parseDecimal(u.area) <= 0) {
        return `다가구주택 구별 면적은 0㎡ 초과여야 합니다 (미입력 또는 0 불가). 입력란: "${u.label || "행"}".`;
      }
    }
    const totalArea = p.floorUnits.reduce((s, u) => s + parseDecimal(u.area), 0);
    if (totalArea <= 0) {
      return "다가구주택 구별 면적 합계가 0㎡입니다. 면적을 입력해 주세요.";
    }
  }
  return null;
}

/**
 * 1세대1주택자(또는 부부 공동명의 특례) 토글 ↔ 과세 일반주택 수 정합성 검증 (⑧).
 *
 * 종부세법 §8①1호 1세대1주택자 기본공제 12억·고령자/장기보유 세액공제(§9⑤~⑨)는
 *   "1주택" 전제다. 엔진(comprehensive-tax.ts:373)은 토글값(isOneHouseOwner)만으로
 *   oneHouseTreatment를 켜 12억 공제·세액공제를 적용하므로, 합산배제·§8④ 의제 제외
 *   일반 과세주택이 2채 이상이면 과도 공제(과소세액·법령 위반)가 침묵 산출된다.
 *   → UI에서 차단 (UI 통과↔잘못된 계산 모순 금지 — CLAUDE.md ⑧).
 *
 * normalHouseCount는 엔진 정의(exclusionType "none" && §8④ 미지정)와 동일.
 *   요건 미충족으로 과세 포함되는 합산배제 신청 주택은 세지 않아(하한) 오탐 없음 —
 *   "확실한 일반주택 ≥ 2"만 차단한다. 정확히 1채(또는 §8④ 의제 1+특례)일 때만 통과.
 *   법인은 토글 자체가 strip되어(comprehensive-api.ts:455) 미적용.
 */
/**
 * ⑧ §8④2~4호 1세대 1주택자 의제 요건 (종합부동산세법 시행령 §4의2) — Zod superRefine과 같은 판정
 * (`section8para4RequirementIssue` 단일 소스). 엔진은 지정만 보고 의제하므로 요건 미충족 지정은 계산 전에 막는다.
 * 값은 ④(`callComprehensiveApi`)가 보내는 그대로 읽는다 — 공시가격 `parseAmount` · 지분율 `parseFloat`.
 */
export function validateSection8para4Requirements(formData: ComprehensiveFormData): string | null {
  if ((formData.taxpayerType ?? "individual") !== "individual") return null;
  const year = parseInt(formData.assessmentYear);
  if (!Number.isFinite(year)) return null;
  const baseDate = `${year}-06-01`;
  for (const [i, p] of formData.properties.entries()) {
    if (p.exclusionType !== "none") continue; // ⑤: 합산배제 신청 주택은 §8④ 카드가 없다
    const issue = section8para4RequirementIssue(
      {
        section8para4Type: p.section8para4Type,
        assessedValue: parseAmount(p.assessedValue),
        location: p.location,
        newHouseAcquisitionDate: p.newHouseAcquisitionDate || undefined,
        inheritanceOpenDate: p.inheritanceOpenDate || undefined,
        inheritanceShareRatio: p.inheritanceShareRatio ? parseFloat(p.inheritanceShareRatio) : undefined,
        regionalLowPriceMetroArea:
          p.location === "metro" && p.regionalLowPriceMetroArea
            ? (p.regionalLowPriceMetroArea as RegionalLowPriceMetroArea)
            : undefined,
        area: p.area ? parseFloat(p.area) : undefined,
        ...specialActApiFields(p),
      },
      year,
      baseDate,
    );
    if (issue) return `주택 ${i + 1}: ${issue}`;
  }
  const combination = specialActCombinationIssue(
    formData.properties.map((p) => (p.exclusionType === "none" ? p.section8para4Type : undefined)),
  );
  if (combination) return `주택 ${combination.index + 1}: ${combination.message}`;
  return null;
}

/** 공시가격을 넣지 않은(0원) 주택 칸 — 화면이 처음부터 두는 빈 칸·추가만 하고 비운 칸. */
export function isBlankHouseRow(p: { assessedValue: string }): boolean {
  return parseAmount(p.assessedValue) <= 0;
}

/**
 * 빈 주택 칸 (⑧ — Zod assessedValue 양수와 동기화). 모든 칸이 비면 API가 주택 0채로 보내므로 통과(토지만 계산하는 흐름).
 * 일부만 비면 그 칸이 공시가격 0원 주택 1채로 세율 주택 수에 들어가 세율이 바뀌므로(2채 → 3주택 이상) 막는다.
 */
export function validateBlankHouseRows(formData: ComprehensiveFormData): string | null {
  if (formData.properties.every(isBlankHouseRow)) return null;
  const i = formData.properties.findIndex(isBlankHouseRow);
  return i < 0
    ? null
    : `${i + 1}번째 주택의 공시가격을 입력하거나 그 주택을 삭제하세요 — 비어 있는 주택도 주택 수에 들어가 세율이 달라집니다.`;
}

export function validateOneHouseConsistency(formData: ComprehensiveFormData): string | null {
  const isCorporate = (formData.taxpayerType ?? "individual") !== "individual";
  if (isCorporate) return null;
  const claimsOneHouse =
    formData.isOneHouseOwner || (formData.isJointOwnershipSpecialCase ?? false);
  if (!claimsOneHouse) return null;
  const normalHouseCount = formData.properties.filter(
    (p) => p.exclusionType === "none" && countsAsNormalHouse(p.section8para4Type, parseInt(formData.assessmentYear)),
  ).length;
  if (normalHouseCount >= 2) {
    const label = formData.isJointOwnershipSpecialCase
      ? "부부 공동명의 1주택자 특례(§10의2)"
      : "1세대 1주택자(§8①1호)";
    return (
      `${label}는 과세 대상 일반주택이 1채일 때만 적용됩니다. ` +
      `현재 일반주택이 ${normalHouseCount}채입니다. ` +
      `특례를 끄거나, 1주택 외의 주택에 합산배제 또는 ${section8Ref(parseInt(formData.assessmentYear), "④")} 의제 유형(일시적 2주택·상속·지방 저가주택 등)을 지정하세요.`
    );
  }
  return null;
}

