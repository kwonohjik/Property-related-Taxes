/**
 * 취득세 마법사 cross-field 유효성 검사 (⑧ 동기화 지점)
 *
 * components/calc/acquisition/shared.ts 의 validateStep(단계별 필수값 검증)이
 * 마지막에 이 함수를 호출한다. 이 파일은 "필드 간 조합" 조건만 담당:
 * 엔진이 침묵 기본값으로 흡수할 수 있는 미입력 조합을 명시 차단한다
 * (자동 안분·침묵 fallback 금지 정책).
 *
 * 주의: FormState는 type-only import — shared.ts → 본 파일 → shared.ts
 * 순환을 만들지 않는다 (타입 import는 컴파일 시 제거됨).
 */

import type { FormState } from "@/components/calc/acquisition/shared";
import { isFixedDeductionReductionVisible } from "@/components/calc/acquisition/shared";
import {
  TEMPORARY_TWO_HOUSE_REGION_MESSAGE,
  missingTemporaryTwoHouseRegions,
} from "@/lib/calc/acquisition-required-inputs";
import { hasAcquisitionDateInput } from "@/lib/calc/acquisition-cause-group";
import { isGiftLikeCause } from "@/lib/calc/acquisition-cause-group";
import { isInheritanceCause } from "@/lib/calc/acquisition-cause-group";
import { isOriginalCause } from "@/lib/calc/acquisition-cause-group";
import { parseAmount } from "@/lib/calc/number-parse";
import { formReportedPrice } from "@/lib/calc/acquisition-form-price";
import { smallHouseRequirementIssue } from "@/lib/tax-engine/acquisition-first-home-era";
import { smallHouseIssueMessage } from "@/lib/tax-engine/acquisition-first-home-era";
import { isSmallHouseCheckApplicable } from "@/lib/tax-engine/acquisition-first-home-era";
import { resolveFirstHomeRegime } from "@/lib/tax-engine/acquisition-first-home-era";
import { formAcquisitionDate } from "@/lib/calc/acquisition-form-date";
import { format } from "@/lib/tax-engine/utc-date";
import { localTodayAsUtc } from "@/lib/tax-engine/utc-date";

/**
 * 단계 공통 cross-field 검증.
 * @returns 오류 메시지 (null이면 통과)
 */
export function validateAcquisitionCrossFields(
  step: number,
  form: FormState,
): string | null {
  // ── step 1 (물건 상세 — 사치성 재산) ──
  // 별장 중과 폐지(2023.3.14.)는 §20 취득일로 갈린다(법률 제19230호 부칙 제2조). 취득일을 정할
  // 날짜가 하나도 없으면 엔진은 오늘을 임시 취득일로 써서 날짜 없이 결과가 정해진다 → 막는다(Q-1).
  // 과점주주 물건별 구분 모드는 ④가 최상위 사치성 플래그를 보내지 않으므로 행별 별장 선택을 본다.
  if (step === 1) {
    const bucketMode =
      form.acquisitionCause === "deemed_major_shareholder" && form.deemedMajorUseBuckets === true;
    const villaChosen = bucketMode
      ? (form.deemedMajorAssetBuckets ?? []).some((r) => r.proviso === "luxury" && r.luxuryType === "villa")
      : form.isLuxuryProperty && form.luxuryType === "villa";
    if (villaChosen && !hasAcquisitionDateInput(form)) {
      return "별장은 취득일이 2023년 3월 14일 전인지에 따라 중과 여부가 갈립니다 — 취득일을 정할 날짜(잔금일·등기접수일·증여계약일·상속개시일·사용승인일 등)를 입력하세요.";
    }
  }

  // ── step 1 (물건 상세) — 과세표준을 정할 값이 하나도 없으면 막는다 (V-4 · Q-2) ──
  // 엔진은 값이 없으면 과세표준 0원으로 조용히 계산한다. ④가 보내는 칸(`standardValue`·`marketValue`·
  // `constructionCost`)과 같은 칸을 본다 — ㎡당 단가 입력도 총액이 `standardValue`에 채워진다.
  if (step === 1) {
    const msg = missingTaxBaseSourceMessage(form);
    if (msg) return msg;
  }

  // ── step 5 (감면) — 생애최초 소형주택(지특법 §36의3①1호 가~다목) 요건 대조 ──
  // ⑫(`lib/validators/acquisition-input.ts`)·엔진과 같은 술어. ④가 보내는 조건(주택·생애최초)과 같은 축.
  // 엔진이 요건을 보는 경우(유상거래 · 2025.1.1. 이후 취득)만 막는다 — 그 밖은 엔진이 200만원 한도·감면 제외로 계산하고 고지한다.
  // 취득일은 화면 Step5와 같은 값(비면 오늘 — 엔진 규약).
  if (
    step === 5 && form.propertyType === "housing" && form.isFirstHome && form.isSmallHouseFirstHome &&
    isSmallHouseCheckApplicable({
      acquisitionCause: form.acquisitionCause,
      acquisitionDate: formAcquisitionDate(form) ?? format(localTodayAsUtc(), "yyyy-MM-dd"),
    })
  ) {
    const area = parseFloat(form.areaSqm);
    const small = smallHouseRequirementIssue({
      areaSqm: Number.isFinite(area) ? area : undefined,
      // ④가 보내는 값 그대로(비유상 0 · 연부 회차 합산) — ⑫와 같은 가액을 본다
      acquisitionValue: formReportedPrice(form),
      isMetropolitanRegion: form.isMetropolitanRegion,
    });
    if (small) return smallHouseIssueMessage(small, form.isMetropolitanRegion);
  }

  // ── step 5 (감면) — 생애최초 지분 취득(지특법 §36의3②): 공동취득 총 감면액 한도는 다른 공동취득자 감면액 없이 정할 수 없다 ──
  // 한도가 있는 구간(2022.6.21. 이후 취득 · 감면 기한 안)만 — 엔진(`acquisition-surcharge` calcFirstHomeReduction)과 같은 술어.
  if (step === 5 && form.propertyType === "housing" && form.acquiredBy === "individual" && form.isFirstHome) {
    const share = parseFloat(form.acquisitionOwnershipShare);
    const regime = resolveFirstHomeRegime(formAcquisitionDate(form) ?? format(localTodayAsUtc(), "yyyy-MM-dd"));
    const capped = regime !== "pre_19232" && regime !== "before_36_3" && regime !== "sunset";
    if (capped && share < 1 && !form.firstHomeCoAcquirersReduction.trim()) {
      return "생애최초 감면 — 지분 취득이면 같은 주택을 함께 취득한 다른 사람이 받는 생애최초 감면액 합계를 입력하세요 (없으면 0, 지방세특례제한법 §36의3②)";
    }
  }

  // ── step 5 (감면) — 출산·양육(지특법 §36의5①): 출산일 없이는 기간 요건을 판정할 수 없다 (⑫와 같은 술어) ──
  if (step === 5 && isFixedDeductionReductionVisible(form) && form.isBirthChildcare && !form.childBirthDate) {
    return "출산·양육 감면(지방세특례제한법 §36의5①)은 자녀 출산일이 필요합니다";
  }

  // ── step 5 (감면) — 자경농지(지특령 §3②2·3호): 면적 한도·거주 요건은 숫자 없이 판정할 수 없다 ──
  // 화면 노출 조건(농지·개인·신청)과 같은 술어. 엔진은 미입력을 「확인 필요 · 불성립」으로 계산한다.
  if (step === 5 && form.propertyType === "land_farmland" && form.acquiredBy === "individual" && form.isSelfCultivatedFarmer) {
    if (!form.farmlandArea.trim()) return "자경농지 감면 — 취득 농지 면적(㎡)을 입력하세요 (지방세특례제한법 시행령 §3②3호)";
    if (!form.existingFarmlandArea.trim()) return "자경농지 감면 — 본인·배우자가 이미 소유한 농지·임야 면적을 입력하세요 (없으면 0, 지방세특례제한법 시행령 §3②3호)";
    if (!form.residesInSameOrAdjacentJurisdiction && !form.farmlandLocationDistance.trim()) {
      return "자경농지 감면 — 농지 소재 시·군·구(인접 포함) 거주가 아니면 농지까지 거리(km)를 입력하세요 (지방세특례제한법 시행령 §3②2호)";
    }
  }

  // ── step 3 (중과 분기) ──
  if (step === 3) {
    // 일시적 2주택 처분기한(시행령 §28의5)은 종전·신규 주택 지역 조합으로
    // 결정된다. 미선택 시 엔진이 비조정으로 침묵 기본 처리하므로 명시 차단.
    // ⑫와 같은 술어 — `lib/calc/acquisition-required-inputs.ts`.
    const [first] = missingTemporaryTwoHouseRegions({
      isHousing: form.propertyType === "housing",
      isTemporaryTwoHouse: form.isTemporaryTwoHouse,
      previousHouseRegion: form.previousHouseRegion,
      newHouseRegion: form.newHouseRegion,
    });
    if (first) return TEMPORARY_TWO_HOUSE_REGION_MESSAGE[first];
  }

  // ── step 2 (주택 현황 — 보유주택 목록) ──
  if (step === 2 && form.propertyType === "housing") {
    const msg = validateOwnedHouses(form);
    if (msg) return msg;
  }

  return null;
}

/**
 * 보유주택 목록 — 엔진이 날짜 없이 조용히 계산하는 조합을 막는다(④·⑫와 같은 조건).
 *
 * - 입주권·분양권·오피스텔 행: 취득일 필수 — 법률 제17473호 부칙 제3조(2020.8.12. 전 취득분 제외)
 * - 분양권·입주권으로 취득(소급): 권리취득일 필수, 모든 행 취득일 필수 — §28의4① 후단 기준일 비교
 * - 상속 토글 ON: 상속개시일 필수 — ④는 날짜가 없으면 상속 정보를 통째로 보내지 않는다
 */
function validateOwnedHouses(form: FormState): string | null {
  if (form.acquiredViaRight && !form.rightAcquisitionDate) {
    return "분양권·입주권으로 취득 — 권리취득일(분양계약일)을 입력하세요.";
  }
  // §28의4⑥6호 — ⑤(토글 안 혼인일)·④(acquiredViaRight && acquiredViaPreMarriageRight)와 같은 조건
  if (form.acquiredViaRight && form.acquiredViaPreMarriageRight) {
    if (!form.marriageDate) {
      return "혼인 전 소유한 주택분양권으로 취득 — 혼인일(혼인신고일)을 입력하세요.";
    }
    if (form.rightAcquisitionDate && form.rightAcquisitionDate >= form.marriageDate) {
      return "혼인 전 소유한 주택분양권으로 취득 — 권리취득일(분양계약일)이 혼인일보다 앞서야 합니다.";
    }
  }
  const rows = form.ownedHouses ?? [];
  for (let i = 0; i < rows.length; i++) {
    const h = rows[i];
    const isRightOrOffice =
      h.propertyType === "officetel" || h.propertyType === "right" || h.propertyType === "subscription_right";
    if (!h.acquisitionDate && isRightOrOffice) {
      return `보유 주택 #${i + 1} — 입주권·분양권·오피스텔은 취득일을 입력하세요 (2020.8.12. 전 취득분은 주택 수에서 제외).`;
    }
    if (!h.acquisitionDate && form.acquiredViaRight) {
      return `보유 주택 #${i + 1} — 권리취득일 기준 소급 산정에는 취득일이 필요합니다.`;
    }
    if (h.isInherited && !h.inheritanceDate) {
      return `보유 주택 #${i + 1} — 상속개시일을 입력하세요.`;
    }
    const officeHansi = validateOfficeHansi(h, i);
    if (officeHansi) return officeHansi;
  }
  return null;
}

/**
 * 오피스텔 행의 한시 특례(§28의4⑥8·9호) — 선언을 켰으면 ④가 읽는 사실을 모두 받는다.
 * ④(`officeHansiFields`)·⑫(`officeAssetSchema` refine)와 같은 조건이다: 유형이 8호·9호가 아니면(오피스텔 행에 남은 주택용
 * `unsold_apt`·빈 값) ④가 선언을 보내지 않아 조용히 버려지므로 선택을 요구하고, 사실이 비면 엔진이 제외를 판정할 수 없다.
 */
function validateOfficeHansi(h: FormState["ownedHouses"][number], index: number): string | null {
  if (h.propertyType !== "officetel" || !h.isHansiBenefit) return null;
  const label = `보유 주택 #${index + 1}(오피스텔) 한시 특례`;
  if (h.hansiBenefitType !== "new_build" && h.hansiBenefitType !== "lease_registered") {
    return `${label} — 신축 최초 유상승계(시행령 §28의4⑥8호)와 유상승계 + 임대등록(⑥9호) 중에서 고르세요.`;
  }
  if (!(parseFloat(h.officeExclusiveAreaSqm) > 0)) return `${label} — 전용면적(㎡)을 입력하세요.`;
  if (!h.officeAcquisitionValue.trim()) return `${label} — 취득당시가액을 입력하세요.`;
  if (h.hansiBenefitType === "new_build") {
    if (!h.officeApprovalDate) return `${label} — 사용승인일을 입력하세요 (시행령 §28의4⑥8호).`;
  } else if (!h.officeLeaseRegisteredDate) {
    return `${label} — 임대주택 등록일을 입력하세요 (시행령 §28의4⑥9호).`;
  }
  return null;
}

const positive = (v: string | undefined) => parseAmount(v) > 0;

/** 비유상 원인의 과세표준 원천이 모두 비었으면 안내 문구, 아니면 null */
function missingTaxBaseSourceMessage(form: FormState): string | null {
  const cause = form.acquisitionCause;
  const sv = positive(form.standardValue);
  if (isGiftLikeCause(cause) && !sv && !positive(form.marketValue)) {
    return "과세표준을 정할 값이 없습니다 — 시가인정액 또는 시가표준액을 입력하세요.";
  }
  if (isInheritanceCause(cause) && !sv) {
    return "과세표준을 정할 값이 없습니다 — 상속은 시가표준액으로 과세하므로 시가표준액을 입력하세요.";
  }
  if (isOriginalCause(cause) && !sv && !positive(form.constructionCost)) {
    return "과세표준을 정할 값이 없습니다 — 공사비(사실상 취득가액) 또는 시가표준액을 입력하세요.";
  }
  return null;
}
