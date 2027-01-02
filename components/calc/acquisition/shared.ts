/**
 * AcquisitionTaxForm 공유 상수·타입·유틸
 *
 * Step별 파일(Step0.tsx~Step5.tsx)과 메인 컴포넌트(AcquisitionTaxForm.tsx) 사이의
 * 공통 의존성을 집약한다.
 *
 * Phase 5-UI: FormState 18 필드 → ~78 필드 확장
 */

import { validateAcquisitionCrossFields } from "@/lib/calc/acquisition-tax-validate";
import { isOnerousCause } from "@/lib/calc/acquisition-cause-group";
import { nonRealtyKindIssue } from "@/lib/tax-engine/acquisition-non-realty-rate";
import type { DeemedProviso } from "@/lib/tax-engine/acquisition-deemed-proviso";
import type { SelfCultivationLandKind } from "@/lib/tax-engine/types/acquisition.types";
import type { RentalReductionPath, RentalUnitKind } from "@/lib/tax-engine/types/acquisition-rental.types";
import { RENTAL_UNIT_KINDS_BY_PROPERTY } from "@/lib/tax-engine/acquisition-private-rental-reduction";
import { resolveRentalPath } from "@/lib/tax-engine/acquisition-private-rental-reduction";
import { REPLACEMENT_CAUSES } from "@/lib/tax-engine/acquisition-replacement-reduction";
import { URBAN_REDEV_CAUSES } from "@/lib/tax-engine/acquisition-urban-redev-common";
import { NON_FARMLAND_ACQUISITION_CAUSES } from "@/lib/tax-engine/acquisition-self-cultivation-reduction";
import type { FormState } from "./form-state";

// 폼 상태·초기값은 `form-state.ts` — 기존 import 경로 유지를 위해 재수출한다.
export { createOwnedHouseInfo, INITIAL_FORM } from "./form-state";
export type { FormState, OwnedHouseInfo } from "./form-state";

// ============================================================
// 상수 레이블
// ============================================================

export const PROPERTY_TYPE_LABELS: [string, string][] = [
  ["housing", "주택 (아파트·단독·연립·다세대)"],
  ["land", "토지 (주택 외)"],
  ["land_farmland", "농지 (전·답·과수원·축산용 목장용지)"],
  ["building", "건물 (비주거용)"],
  ["vehicle", "차량"],
  ["machinery", "기계장비"],
  ["aircraft", "항공기"],
  ["vessel", "선박"],
  ["mining_right", "광업권"],
  ["fishing_right", "어업권·양식업권"],
  ["membership", "회원권 (골프·승마·콘도 등)"],
  ["standing_tree", "입목"],
];

export const ACQUISITION_CAUSE_LABELS: [string, string][] = [
  ["purchase", "매매"],
  ["exchange", "교환"],
  ["auction", "공매·경매"],
  ["in_kind_investment", "현물출자"],
  ["inheritance", "상속"],
  ["inheritance_farmland", "농지 상속 (2.3% 특례)"],
  ["gift", "증여"],
  ["burdened_gift", "부담부증여"],
  ["donation", "기부"],
  ["new_construction", "신축"],
  ["extension", "증축"],
  ["reconstruction", "개축"],
  ["reclamation", "공유수면 매립·간척"],
  // 간주취득 3종 (지방세법 §7④⑤·§10의6)
  ["deemed_major_shareholder", "간주취득 — 과점주주"],
  ["deemed_land_category",     "간주취득 — 지목변경"],
  ["deemed_renovation",        "간주취득 — 건물 개수(改修)"],
];

/**
 * 법정 지목 28종 옵션 (공간정보의 구축 및 관리 등에 관한 법률 §67)
 * 지목변경 간주취득 패널에서 사용
 */
export const LAND_CATEGORY_OPTIONS: [string, string][] = [
  ["전", "전 (田) — 밭"],
  ["답", "답 (畓) — 논"],
  ["과수원", "과수원"],
  ["목장용지", "목장용지"],
  ["임야", "임야"],
  ["광천지", "광천지"],
  ["염전", "염전"],
  ["대", "대 (垈) — 주택·건물 부지"],
  ["공장용지", "공장용지"],
  ["학교용지", "학교용지"],
  ["주차장", "주차장"],
  ["주유소용지", "주유소용지"],
  ["창고용지", "창고용지"],
  ["도로", "도로"],
  ["철도용지", "철도용지"],
  ["하천", "하천"],
  ["제방", "제방"],
  ["구거", "구거 (溝渠) — 용수로·배수로"],
  ["유지", "유지 (溜池) — 저수지·연못"],
  ["양어장", "양어장"],
  ["수도용지", "수도용지"],
  ["공원", "공원"],
  ["체육용지", "체육용지"],
  ["유원지", "유원지"],
  ["종교용지", "종교용지"],
  ["사적지", "사적지"],
  ["묘지", "묘지"],
  ["잡종지", "잡종지"],
];

/**
 * 간주취득 원인 판별 헬퍼
 */
/**
 * 과점주주 §15② 단서 물건별 구분 행 (「지방세법」 §15② 단서)
 *
 * 과세표준 근거는 §10의6④ — 「결산서와 그 밖의 장부 등에 따른 … **총가액**」이다.
 * 시가표준액이 아니다(조심 1998-0634도 「법인 장부가액」으로 과세했다).
 */
export interface DeemedAssetBucketRow {
  id: string;
  /** 물건 이름 (예: "회원제 골프장 구분등록 토지") */
  label: string;
  /** 장부상 가액 (CurrencyInput 문자열) */
  bookValue: string;
  /** §15② 본문·단서 구분 — 엔진 leaf `DeemedProviso` 단일 소스 */
  proviso: DeemedProviso;
  /** 사치성 유형 (§13⑤ 2~5호) — proviso가 "luxury"일 때만 */
  luxuryType: string;
}

export function isDeemedAcquisitionCause(cause: string): boolean {
  return ["deemed_major_shareholder", "deemed_land_category", "deemed_renovation"].includes(cause);
}

/**
 * 생애최초(지특법 §36의3) 카드가 화면에 보이는가 — Step5 노출 조건(주택 · 개인)과 같은 술어.
 * §36의3① 「본인(대한민국 국민으로 한정한다) 및 배우자」 — 개인만. ④(body)·⑧(validate)이 이것을 써서,
 * 개인으로 켠 뒤 법인·비영리로 바꾼 숨은 값이 body에 실려 법인 중과가 풀리거나 숨은 「소형주택」 칸이 계산을 막지 않게 한다(3중 패턴).
 */
export function isFirstHomeReductionVisible(form: Pick<FormState, "propertyType" | "acquiredBy">): boolean {
  return form.propertyType === "housing" && form.acquiredBy === "individual";
}

/**
 * 생애최초 오피스텔(§36의3 · 2027.1.1.~)을 켠 상태인가 — 건물 · 개인. ④·⑧이 같이 쓴다(3중 패턴).
 * 취득일 구간은 엔진이 판정한다(2026.12.31. 이전이면 감면 없이 고지).
 */
export function isOfficetelFirstHomeSelected(
  form: Pick<FormState, "propertyType" | "acquiredBy" | "isFirstHome" | "isOfficetelFirstHome">,
): boolean {
  return form.propertyType === "building" && form.acquiredBy === "individual" && form.isFirstHome && form.isOfficetelFirstHome;
}

/**
 * 출산·양육(§36의5)·전세사기(§36의4) 칸이 화면에 보이는가 — Step5 노출 조건(주택 · 개인 · 간주취득 아님)과 같은 술어.
 * ④(body)·⑧(validate)이 이것을 써서, 법인·간주취득으로 바꾼 뒤 숨은 토글 값이 계산을 막거나 body에 실리지 않게 한다(3중 패턴).
 */
export function isFixedDeductionReductionVisible(form: Pick<FormState, "propertyType" | "acquiredBy" | "acquisitionCause">): boolean {
  return form.propertyType === "housing" && form.acquiredBy === "individual" && !isDeemedAcquisitionCause(form.acquisitionCause);
}

/**
 * 자경농민 감면(지특법 §6①) 카드가 화면에 보이는가 — 개인이 농지(land_farmland) 또는 농지 조성용 임야(land)를 취득.
 * 원시취득(신축·증축·개축·매립·간척)·간주취득은 엔진이 항상 불성립이라 카드를 숨긴다(리뷰 AR-13 · 귀농인 카드와 같은 원인 조건).
 * Step5(⑤)·④(body)·⑧(validate)이 같은 술어를 써서, 숨은 토글 값이 body에 실리거나 계산을 막지 않게 한다(3중 패턴).
 */
export function isSelfCultivationVisible(form: Pick<FormState, "propertyType" | "acquiredBy" | "acquisitionCause">): boolean {
  return (form.propertyType === "land_farmland" || form.propertyType === "land") && form.acquiredBy === "individual"
    && !NON_FARMLAND_ACQUISITION_CAUSES.includes(form.acquisitionCause);
}

/** 지특령 §3②3호 지목 — 「토지」는 농지 조성용 임야, 농지는 폼 선택(기본 논·밭·과수원). 화면·④·⑧ 단일 소스 */
export function resolveSelfCultivationLandKind(
  form: Pick<FormState, "propertyType" | "selfCultivationLandKind">,
): SelfCultivationLandKind {
  return form.propertyType === "land" ? "forest" : form.selfCultivationLandKind === "pasture" ? "pasture" : "field";
}

/**
 * 민간임대사업자 감면(지특법 §31·§31의3) 카드가 화면에 보이는가 — 경로는 엔진 `resolveRentalPath` 단일 소스
 * (신축=건축 · 매매=최초 분양·유상취득 · 토지+매매=토지) + 공동주택·오피스텔·임대형기숙사를 담는 물건 유형만.
 * Step5(⑤)·④(body)·⑧(validate)이 같은 술어를 쓴다(3중 패턴) — 증여 등으로 바꾼 뒤 남은 숨은 값이 body에 실리거나 계산을 막지 않게.
 */
export function rentalReductionPath(form: Pick<FormState, "propertyType" | "acquisitionCause">): RentalReductionPath | undefined {
  if (!RENTAL_UNIT_KINDS_BY_PROPERTY[form.propertyType]) return undefined;
  return resolveRentalPath(form.propertyType, form.acquisitionCause);
}

export function isRentalReductionVisible(form: Pick<FormState, "propertyType" | "acquisitionCause">): boolean {
  return rentalReductionPath(form) !== undefined;
}

/** 이 물건·경로에서 고를 수 있는 대상 구분 — 오피스텔은 분양(최초 유상취득) 경로만(엔진 사유와 같은 조건) */
export function rentalUnitKindChoices(form: Pick<FormState, "propertyType" | "acquisitionCause">): readonly RentalUnitKind[] {
  const path = rentalReductionPath(form);
  return (RENTAL_UNIT_KINDS_BY_PROPERTY[form.propertyType] ?? []).filter((k) => k !== "officetel" || path === "presale");
}

/** 저장값이 지금 물건·경로에 맞지 않으면 미선택("")으로 읽는다 — 화면·④·⑧ 단일 해석 */
export function resolveRentalUnitKind(form: Pick<FormState, "propertyType" | "acquisitionCause" | "rentalUnitKind">): "" | RentalUnitKind {
  return form.rentalUnitKind && rentalUnitKindChoices(form).includes(form.rentalUnitKind) ? form.rentalUnitKind : "";
}

/**
 * 토지수용 등 대체취득 감면(지특법 §73) 카드가 화면에 보이는가 — 물건 4종 + 원인(엔진 `REPLACEMENT_CAUSES` 단일 소스).
 * Step5(⑤)·④(body)·⑧(validate)이 같은 술어를 쓴다(3중 패턴). 개인·법인 모두(문언 제한 없음).
 */
export function isReplacementReductionVisible(form: Pick<FormState, "propertyType" | "acquisitionCause">): boolean {
  return ["housing", "land", "land_farmland", "building"].includes(form.propertyType) && REPLACEMENT_CAUSES.includes(form.acquisitionCause);
}

/**
 * 주거환경개선·재개발 감면(지특법 §74④⑤) 카드가 화면에 보이는가 — 물건 4종 + 원인(엔진 `URBAN_REDEV_CAUSES` 단일 소스: 신축·매매).
 * Step5(⑤)·④(body)·⑧(validate)이 같은 술어를 쓴다(3중 패턴).
 */
export function isUrbanRedevReductionVisible(form: Pick<FormState, "propertyType" | "acquisitionCause">): boolean {
  return ["housing", "land", "land_farmland", "building"].includes(form.propertyType) && URBAN_REDEV_CAUSES.includes(form.acquisitionCause);
}

export const STEPS = [
  "취득 정보",
  "물건 상세",
  "주택 현황",
  "중과 분기",
  "법인·특수",
  "감면 확인",
];

/** 3단계 「수도권 소재」를 묻는가 — 주택(중과·감면), 그 밖은 민간임대사업자 분양 경로의 취득가액 한도(§31의3②) */
export function isMetroRegionAsked(form: Pick<FormState, "propertyType" | "acquisitionCause">): boolean {
  return form.propertyType === "housing" || rentalReductionPath(form) === "presale";
}

/**
 * 거치는 단계(0-based) — 화면 표시·이동·검증의 단일 소스.
 * 주택이 아니면 「주택 현황」은 없고, 3단계는 물을 것(수도권 · 배우자·직계 부담부증여 관계)이 있을 때만 있다.
 */
export function visibleStepIndices(form: Pick<FormState, "propertyType" | "acquisitionCause">): number[] {
  if (isDeemedAcquisitionCause(form.acquisitionCause)) return [0, 1];
  const all = STEPS.map((_, i) => i);
  if (form.propertyType === "housing") return all;
  const asksStep3 = isMetroRegionAsked(form) || form.acquisitionCause === "burdened_gift";
  return all.filter((i) => i !== 2 && (i !== 3 || asksStep3));
}

export function stepLabel(form: Pick<FormState, "propertyType" | "acquisitionCause">, step: number): string {
  if (isDeemedAcquisitionCause(form.acquisitionCause)) return ["취득 정보", "간주취득 상세"][step];
  return step === 3 && form.propertyType !== "housing" ? "지역·관계" : STEPS[step];
}

// ============================================================
// 유효성 검사
// ============================================================

export function validateStep(step: number, form: FormState): string | null {
  if (step === 0) {
    if (!form.propertyType) return "물건 유형을 선택하세요.";
    if (!form.acquisitionCause) return "취득 원인을 선택하세요.";
    const kindIssue = nonRealtyKindIssue(form);
    if (kindIssue) return kindIssue;
    // 간주취득은 취득가액 없음 — skip
    if (!isDeemedAcquisitionCause(form.acquisitionCause)) {
      const isOnerous = isOnerousCause(form.acquisitionCause);
      // 연부취득: 취득가액 대신 계약일 검증
      if (isOnerous && form.isInstallmentAcquisition) {
        if (!form.installmentContractDate) {
          return "연부취득 매매계약일을 입력하세요.";
        }
        // reportedPrice 검증 skip — 회차 합산이 과세표준
      } else if (isOnerous && !form.reportedPrice) {
        return "취득가액을 입력하세요.";
      }
      if (form.acquisitionCause === "burdened_gift" && !form.encumbrance) {
        return "부담부증여 채무액을 입력하세요.";
      }
    }
  }

  if (step === 1) {
    // 연부취득 회차 검증
    if (form.acquisitionCause === "purchase" && form.isInstallmentAcquisition) {
      const rows = form.installments ?? [];
      if (rows.length < 2) {
        return "연부취득은 최소 2회차 이상 입력해야 합니다.";
      }
      for (let i = 0; i < rows.length; i++) {
        if (!rows[i].paymentDate) {
          return `${i + 1}번 회차 지급일을 입력하세요.`;
        }
        // parseAmount는 CurrencyInput 유틸에서 가져오므로, 여기서는 간단 체크
        const amtStr = rows[i].amount.replace(/,/g, "");
        const amt = parseInt(amtStr, 10);
        if (isNaN(amt) || amt <= 0) {
          return `${i + 1}번 회차 지급액을 입력하세요.`;
        }
      }
    }

    // 간주취득 유형별 유효성 검증
    if (form.acquisitionCause === "deemed_major_shareholder") {
      if (!form.deemedMajorIsListed && !form.deemedMajorIsFoundingShare) {
        const useBuckets = form.deemedMajorUseBuckets === true;
        if (useBuckets) {
          /**
           * §15② 단서 물건별 구분 — **전수 입력 강제**.
           * 일부만 넣으면 빠진 물건이 조용히 과세표준에서 사라진다(세액 과소).
           */
          const rows = form.deemedMajorAssetBuckets ?? [];
          if (rows.length === 0) return "물건별 구분 입력: 물건을 1건 이상 추가하세요.";
          for (let i = 0; i < rows.length; i++) {
            const amt = parseInt(rows[i].bookValue.replace(/,/g, ""), 10);
            if (isNaN(amt) || amt <= 0)
              return `${i + 1}번 물건의 장부상 가액을 입력하세요.`;
            if (rows[i].proviso === "luxury" && !rows[i].luxuryType)
              return `${i + 1}번 물건의 사치성 유형(§13⑤)을 선택하세요.`;
          }
        } else if (!form.deemedMajorCorporateAssetValue) {
          // 비상장법인 단일 입력: 장부상 총가액 필수 (§10의6④)
          return "법인 보유 부동산등 장부상 총가액을 입력하세요.";
        }
        const prev = parseFloat(form.deemedMajorPrevShareRatio ?? "");
        const next = parseFloat(form.deemedMajorNewShareRatio ?? "");
        if (isNaN(next)) return "취득 후 지분율을 입력하세요.";
        if (!isNaN(prev) && next <= prev)
          return "취득 후 지분율은 취득 전보다 커야 합니다.";
        if (next <= 50)
          return "취득 후 지분율이 50% 이하이면 과점주주 요건 미충족입니다.";
      }
      // 상장법인·설립 시 취득(§7⑤)이면 검증 없이 통과 (비과세 처리)
    }

    /**
     * §15② 단서 — 사치성을 켰으면 유형(§13⑤ 2~5호)을 반드시 고르게 한다.
     * 유형 미선택이면 ④가 `luxuryType`을 안 실어 보내고, 엔진은 `luxuryType` 없이도
     * §13⑤ 분기를 타므로 **화면 근거 없이 10%가 적용**된다 — 별장 폐지 판정도 못 한다.
     */
    if (isDeemedAcquisitionCause(form.acquisitionCause)) {
      const bucketMode =
        form.acquisitionCause === "deemed_major_shareholder" &&
        form.deemedMajorUseBuckets === true;
      if (!bucketMode && form.isLuxuryProperty && !form.luxuryType) {
        return "사치성 재산(§13⑤) 유형을 선택하세요.";
      }
    }

    if (form.acquisitionCause === "deemed_land_category") {
      if (!form.deemedLandPrevCategory) return "변경 전 지목을 선택하세요.";
      if (!form.deemedLandNewCategory)  return "변경 후 지목을 선택하세요.";
      if (form.deemedLandPrevCategory === form.deemedLandNewCategory)
        return "변경 전·후 지목이 동일합니다.";
      /**
       * 과세표준 축 — 본칙(§10의6①1호)과 보충(§10의6②1호)은 **상호배타**다.
       * 본칙을 켜면 시가표준액은 요구하지 않는다. ④가 보내지 않으므로 요구하면 모순이 된다
       * (`feedback_validation_sync_8th_point`).
       */
      if (form.deemedLandActualPriceKnown === true) {
        if (!form.deemedLandActualPrice)
          return "지목변경으로 증가한 가액에 해당하는 사실상취득가격을 입력하세요.";
      } else {
        if (!form.deemedLandPrevStandardValue) return "변경 전 시가표준액을 입력하세요.";
        if (!form.deemedLandNewStandardValue)  return "변경 후 시가표준액을 입력하세요.";
      }
    }

    if (form.acquisitionCause === "deemed_renovation") {
      if (!form.deemedRenovationType)              return "개수 유형을 선택하세요.";
      if (!form.deemedRenovationPrevStandardValue) return "개수 전 시가표준액을 입력하세요.";
      if (!form.deemedRenovationNewStandardValue)  return "개수 후 시가표준액을 입력하세요.";
    }
  }

  if (step === 2) {
    // 주택인 경우 보유 주택 현황 최소 검증
    if (form.propertyType === "housing" && parseInt(form.houseCountAfter) < 1) {
      return "취득 후 보유 주택 수를 입력하세요.";
    }
  }

  // ⑧ cross-field 검증 (lib/calc/acquisition-tax-validate.ts) — 단계 공통 위임
  return validateAcquisitionCrossFields(step, form);
}

// ============================================================
// 공통 스타일 유틸
// ============================================================

export const selectCls = "mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
export const labelCls = "text-sm font-medium leading-none";
export const checkboxWrapCls = "flex items-center gap-2";
export const infoBannerCls = "rounded-lg border bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 p-3 text-sm text-blue-800 dark:text-blue-300";
export const warnBannerCls = "rounded-lg border bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 p-3 text-sm text-amber-800 dark:text-amber-300";
