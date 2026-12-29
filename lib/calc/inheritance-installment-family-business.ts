/**
 * 상속세 연부연납 — 가업상속재산분(상증법 §71②1호가목) 입력 해석.
 *
 * 20년(또는 10년 거치 후 10년)은 ① 가업상속공제를 받았거나 ② 공제 없이 상증령 §68③ 요건을 모두 갖춘 때만 된다.
 * 입력 칸(⑤)·검증(⑧)·결과 카드(⑦)가 이 파일의 같은 판정을 쓴다. 연부연납은 결정세액에 영향을 주지 않는
 * 납부 계획이라 API로 보내지 않는다.
 */
import {
  familyBusinessInstallmentEraBlock,
  type FamilyBusinessInstallmentMode,
  type InstallmentScheduleInput,
} from "@/lib/tax-engine/credits/installment-payment";
import {
  unmetInstallmentFbRequirements,
  type InstallmentFbBusinessType,
} from "@/lib/tax-engine/credits/installment-family-business";
import { familyBusinessCap } from "@/lib/tax-engine/deductions/family-business";
import { familyBusinessDirectYears } from "@/lib/tax-engine/deductions/family-business";
import { familyBusinessTotal } from "@/lib/tax-engine/deductions/family-business-value";
import { needsFamilyBusinessLeasedValue } from "@/lib/tax-engine/deductions/family-business-value";
import { familyBusinessFormValues } from "./family-business-form-values";
import type { EstateItem, FamilyBusinessInheritanceInput, Heir, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { isRealIsoDate, parseISO } from "@/lib/tax-engine/utc-date";
import { isManualItemActive, type ChecklistFormSlice } from "./inheritance-deduction-checklist";
import { parseAmount, parseDecimal } from "./number-parse";

const SHARE = TAX_CREDIT.INSTALLMENT_FAMILY_BUSINESS_SHARE;
const REQ = TAX_CREDIT.INSTALLMENT_FAMILY_BUSINESS_REQUIREMENTS;

/** 가업분 20년의 근거 — 가업상속공제를 받음 / 공제 없이 상증령 §68③ 요건 충족 */
export type InstallmentFbBasis = "deduction" | "requirements";

/** 상증령 §68③ 요건 입력 (폼 문자열 그대로) */
export interface InstallmentFbRequirementsForm {
  isSmeOrMedium: boolean;
  businessType: InstallmentFbBusinessType;
  sharePercent: string;
  shareHeldSince: string;
  managedSince: string;
  ceoFrom: string;
  /** 빈칸 = 상속개시일까지 재직 */
  ceoTo: string;
  heirSucceededCeo: boolean;
  heirIsAdult: boolean;
  heirOfficerByDeadline: boolean;
  heirCeoWithinTwoYears: boolean;
}

export const INITIAL_INSTALLMENT_FB_REQUIREMENTS: InstallmentFbRequirementsForm = {
  isSmeOrMedium: false,
  businessType: "individual",
  sharePercent: "",
  shareHeldSince: "",
  managedSince: "",
  ceoFrom: "",
  ceoTo: "",
  heirSucceededCeo: false,
  heirIsAdult: false,
  heirOfficerByDeadline: false,
  heirCeoWithinTwoYears: false,
};

export interface InstallmentFbSlice extends ChecklistFormSlice {
  deathDate: string;
  decedentType: "resident" | "non_resident";
  heirs: Heir[];
  estateItems: EstateItem[];
  stockItems: EstateItem[];
  installmentFamilyBusiness: boolean;
  installmentFbMode: FamilyBusinessInstallmentMode;
  installmentFbBasis: InstallmentFbBasis;
  installmentFbBusinessValue: string;
  installmentFbRequirements: InstallmentFbRequirementsForm;
}

/** 결과 화면에 넘기는 가업분 선택 — 「가업상속재산 포함」을 끄면 undefined */
export interface InstallmentFbSelection {
  mode: FamilyBusinessInstallmentMode;
  basis: InstallmentFbBasis;
  /** 기업상속재산가액 (직접 입력 칸 → 가업상속재산가액 칸 → 「가업상속 재산」 표시 자산 중 가업상속인 몫). 0 = 알 수 없음 */
  businessValue: number;
  /** 근거가 §68③ 요건일 때 갖추지 못한 요건 */
  unmetRequirements: string[];
}

/** 상속개시일이 2023.1.1. 전이면 가업분 일정표를 만들지 않는다 — 그 사유(입력 칸 안내용). 미입력이면 undefined */
export function installmentFbEraBlock(deathDate: string): string | undefined {
  return isRealIsoDate(deathDate) ? familyBusinessInstallmentEraBlock(parseISO(deathDate)) : undefined;
}

/** 직접 입력한 가업상속공제액 (공제 항목이 꺼져 있거나 비거주자면 0 — 엔진과 같은 게이트·경영 연수별 한도) */
function directDeduction(form: InstallmentFbSlice): number {
  if (form.decedentType === "non_resident" || !isManualItemActive(form, "familyBusiness")) return 0;
  const years = familyBusinessDirectYears({
    familyBusiness: form.familyBusiness as FamilyBusinessInheritanceInput | undefined,
    familyBusinessYears: form.familyBusinessYears ? parseInt(form.familyBusinessYears, 10) : undefined,
  });
  return Math.min(parseAmount(form.familyBusinessDirectAmount), familyBusinessCap(years, form.deathDate || undefined));
}

/**
 * 기업상속재산가액 칸이 비었을 때 쓰는 값 — 가업상속재산가액 칸 → 「가업상속 재산」으로 표시한 자산 중 가업상속인이 받은 몫
 * (상증령 §68② 후단 — 요건을 갖춘 상속인이 받은 재산). 상속인이 둘 이상인데 가업상속인을 고르지 않았으면 0 — ⑧이 입력을 요구한다.
 */
export function installmentFbAutoValue(form: InstallmentFbSlice): number {
  const active = isManualItemActive(form, "familyBusiness");
  const values = familyBusinessFormValues({
    fb: active ? (form.familyBusiness as FamilyBusinessInheritanceInput | undefined) : undefined,
    estateItems: [...form.estateItems, ...form.stockItems],
    heirs: form.heirs,
    deathDate: form.deathDate || undefined,
    manualMain: (active && parseAmount(form.familyBusinessValue)) || undefined,
  });
  return values ? familyBusinessTotal(values) : active ? parseAmount(form.familyBusinessValue) : 0;
}

/**
 * 기업상속재산가액 칸이 필요한가 — 가업상속공제를 계산으로 받으면 엔진이 쓴 가액(finalValue)이 있다.
 * 공제액을 직접 입력했거나 공제 없이 §68③ 요건으로 가면 따로 알아야 한다.
 */
export function installmentFbNeedsValue(form: InstallmentFbSlice): boolean {
  return form.installmentFbBasis === "requirements" || directDeduction(form) > 0;
}

/** 상증령 §68③ 요건 중 갖추지 못한 것 */
export function installmentFbUnmet(form: InstallmentFbSlice): string[] {
  const r = form.installmentFbRequirements;
  return unmetInstallmentFbRequirements({
    ...r,
    deathDate: form.deathDate,
    sharePercent: parseDecimal(r.sharePercent),
    shareHeldSince: r.shareHeldSince || undefined,
    managedSince: r.managedSince || undefined,
    ceoFrom: r.ceoFrom || undefined,
    ceoTo: r.ceoTo || undefined,
  });
}

export function buildInstallmentFbSelection(form: InstallmentFbSlice): InstallmentFbSelection | undefined {
  if (!form.installmentFamilyBusiness) return undefined;
  return {
    mode: form.installmentFbMode,
    basis: form.installmentFbBasis,
    // 빈칸일 때만 자동값 — 0은 0으로 보고 ⑧이 막는다
    businessValue:
      form.installmentFbBusinessValue.trim() === ""
        ? installmentFbAutoValue(form)
        : parseAmount(form.installmentFbBusinessValue),
    unmetRequirements:
      form.installmentFbBasis === "requirements" && isRealIsoDate(form.deathDate) ? installmentFbUnmet(form) : [],
  };
}

/** 상증령 §68③ 요건 칸의 빈칸·잘못된 값 — 비어 있으면 요건을 판정할 수 있다 */
export function installmentFbRequirementIssues(form: InstallmentFbSlice): string[] {
  if (!isRealIsoDate(form.deathDate)) return [];
  const r = form.installmentFbRequirements;
  const issues: string[] = [];
  const dates: { label: string; value: string; required: boolean }[] = [
    { label: "경영을 시작한 날", value: r.managedSince, required: true },
    { label: "대표이사 재직 시작일", value: r.ceoFrom, required: true },
    { label: "대표이사 재직 종료일", value: r.ceoTo, required: false },
  ];
  if (r.businessType !== "individual") {
    const share = parseDecimal(r.sharePercent);
    if (share <= 0 || share > 100) issues.push("지분율을 0% 초과 100% 이하로 입력하세요.");
    dates.unshift({ label: "지분 보유 시작일", value: r.shareHeldSince, required: true });
  }
  for (const { label, value, required } of dates) {
    if (!value) {
      if (required) issues.push(`${label}을 입력하세요.`);
    } else if (!isRealIsoDate(value) || value > form.deathDate) {
      issues.push(`${label}은 상속개시일 이전의 날짜로 입력하세요.`);
    }
  }
  if (isRealIsoDate(r.ceoFrom) && isRealIsoDate(r.ceoTo) && r.ceoTo < r.ceoFrom) {
    issues.push("대표이사 재직 종료일이 시작일보다 빠릅니다.");
  }
  return issues;
}

/** ⑧ — 가업분 입력 오류. 2023.1.1. 전 상속개시는 일정표를 만들지 않으므로 묻지 않는다 */
export function installmentFbIssues(form: InstallmentFbSlice): string[] {
  const selection = buildInstallmentFbSelection(form);
  if (!selection || installmentFbEraBlock(form.deathDate)) return [];
  const byRequirements = form.installmentFbBasis === "requirements";
  const issues = byRequirements
    ? installmentFbRequirementIssues(form).map((m) => `연부연납 가업상속재산(${REQ}): ${m}`)
    : [];

  // 가액은 실제로 나눌 때만 필요하다 — 요건을 못 갖추면 전액 일반분이라 묻지 않는다(입력 칸 안내와 같은 조건)
  const direct = directDeduction(form);
  if (direct > 0 || (byRequirements && issues.length === 0 && selection.unmetRequirements.length === 0)) {
    // 자동값을 쓰면 임대 부분을 먼저 알아야 한다(상증령 §68④1호 — 타인에게 임대하는 부동산 제외)
    const leasedUnknown = [...form.estateItems, ...form.stockItems].some(
      (i) => needsFamilyBusinessLeasedValue(i) && i.familyBusinessLeasedValue === undefined,
    );
    if (form.installmentFbBusinessValue.trim() === "" && leasedUnknown) {
      issues.push("연부연납 가업상속재산: 임대료·임대보증금이 있는 가업 자산의 「임대 부분 가액」을 입력하세요(없으면 0).");
    }
    if (selection.businessValue <= 0) {
      issues.push(
        `연부연납 가업상속재산분을 나누려면 가업상속재산가액이 필요합니다(${SHARE}) — 「기업상속재산가액」에 요건을 갖춘 상속인이 받은 가액을 입력하거나, 재산 단계에서 「가업상속 재산」으로 표시하고 가업상속인을 고르세요.`,
      );
    } else if (selection.businessValue < direct) {
      issues.push(
        `연부연납 가업상속재산가액(${selection.businessValue.toLocaleString("ko-KR")}원)이 가업상속공제 직접 입력액(${direct.toLocaleString("ko-KR")}원)보다 작습니다.`,
      );
    }
  }
  return issues;
}

export type InstallmentFbResolution =
  /** 전액 일반 상속재산으로 계산 — notice는 토글을 켰는데 적용하지 않은 이유 */
  | { kind: "general"; notice?: string }
  /** 일정표를 만들지 않는다 */
  | { kind: "blocked"; reason: string }
  | { kind: "applied"; input: NonNullable<InstallmentScheduleInput["familyBusiness"]>; notice?: string };

/** 결과(가업상속공제 실제 적용액)를 보고 가업분을 적용할지 정한다 */
export function resolveInheritanceInstallmentFb(
  selection: InstallmentFbSelection | undefined,
  result: Pick<InheritanceTaxResult, "grossEstateValue" | "priorGiftAggregated" | "deductionDetail">,
  eventDate: Date,
): InstallmentFbResolution {
  if (!selection) return { kind: "general" };
  const deduction = result.deductionDetail.familyBusinessDeduction;
  const detail = result.deductionDetail.familyBusinessDetail;
  const byRequirements = selection.basis === "requirements";

  // 시기 판정이 먼저다 — 당시에도 공제 없이 가업분이 되는 길이 있었으므로 공제 0원만으로 일반분이라 하지 않는다
  const era = familyBusinessInstallmentEraBlock(eventDate);
  if (era) {
    return { kind: "blocked", reason: `${era} 「가업상속재산 포함」을 끄면 전액을 일반 상속재산으로 본 일정표가 나옵니다.` };
  }
  if (deduction <= 0 && !byRequirements) {
    return {
      kind: "general",
      notice:
        `가업상속공제를 받지 않아(공제액 0원) 「가업상속재산 포함」을 적용하지 않고 전액 일반 상속재산으로 계산했습니다(상증법 §71②1호가목). 공제를 받지 않아도 ${REQ} 요건을 모두 갖추면 가업상속재산분은 20년까지 됩니다 — 해당하면 근거를 「공제 없이 요건 충족」으로 바꿔 요건을 입력하세요.`,
    };
  }
  if (deduction <= 0 && selection.unmetRequirements.length > 0) {
    return {
      kind: "general",
      notice: `${REQ} 요건을 갖추지 못해 「가업상속재산 포함」을 적용하지 않고 전액 일반 상속재산으로 계산했습니다. 갖추지 못한 요건: ${selection.unmetRequirements.join(" · ")}.`,
    };
  }

  // 공제를 계산으로 받았으면 엔진이 쓴 가액, 직접 입력·§68③이면 입력한 가액(직접 입력 때 finalValue는 공제액이라 쓰지 않는다)
  const value = deduction > 0 && !detail?.usedDirectInput ? (detail?.finalValue ?? 0) : selection.businessValue;
  if (value <= 0) {
    return {
      kind: "blocked",
      reason:
        `가업상속재산가액을 알 수 없어 가업상속재산분과 일반분의 세액을 나누지 못했습니다(${SHARE}). 「공제·세액공제」 단계의 연부연납 칸에 기업상속재산가액을 입력하세요.`,
    };
  }
  return {
    kind: "applied",
    input: {
      familyBusinessValue: value,
      familyBusinessDeduction: deduction,
      // 별지 제11호서식 부표 작성방법 7 — 「제13조에 따라 가산하는 증여재산을 포함한다」
      grossEstateValue: result.grossEstateValue + result.priorGiftAggregated,
      mode: selection.mode,
    },
    notice:
      deduction <= 0
        ? `가업상속공제를 받지 않았지만 입력한 사실로 ${REQ} 요건을 모두 갖춘 것으로 보고 가업상속재산분을 따로 나눴습니다. 기업상속재산가액은 요건을 갖춘 상속인이 받은 재산만 넣어야 합니다(${SHARE} 후단).`
        : byRequirements
          ? `가업상속공제 ${deduction.toLocaleString("ko-KR")}원을 받아 그 공제를 근거로 나눴습니다 — 입력한 ${REQ} 요건은 쓰지 않았습니다. 가업상속재산가액은 ${value.toLocaleString("ko-KR")}원으로 계산했습니다.`
          : undefined,
  };
}
