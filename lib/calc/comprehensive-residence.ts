/**
 * 주택별 거주 여부(2027 귀속부터 — 종합부동산세법 §8①②)·부부 공동명의 각자 납부 입력 판정.
 * 화면 노출·API 전송·⑧ 검증·Zod가 같은 술어를 쓴다.
 */
import { RESIDENCE_DEDUCTION_FIRST_YEAR } from "@/lib/tax-engine/comprehensive-basic-deduction";
import { JOINT_COMPARISON_FIRST_YEAR } from "@/lib/tax-engine/comprehensive-joint-comparison";
import { PERIOD_CREDIT_FIRST_YEAR } from "@/lib/tax-engine/comprehensive-period-credit";
import { fullYearsUTC } from "@/lib/tax-engine/comprehensive-tax-helpers";
import type { ResidenceStatus } from "@/lib/tax-engine/types/comprehensive-residence.types";
import type { ComprehensiveFormData } from "@/lib/stores/comprehensive-wizard-store";

export const RESIDENCE_STATUSES = ["resident", "non_resident", "unavoidable"] as const satisfies readonly ResidenceStatus[];

/** 거주 여부를 묻는 주택인가 — 2027 귀속부터 · 개인 · 합산배제를 신청하지 않은 주택 */
export function residenceInputApplies(ctx: {
  assessmentYear: number;
  isCorporate: boolean;
  exclusionType?: string;
}): boolean {
  return (
    ctx.assessmentYear >= RESIDENCE_DEDUCTION_FIRST_YEAR && !ctx.isCorporate && (ctx.exclusionType ?? "none") === "none"
  );
}

/** 부부 공동명의 1주택 각자 납부 카드를 보이는가 */
export function spouseSeparateApplies(ctx: { assessmentYear: number; isCorporate: boolean }): boolean {
  return ctx.assessmentYear >= RESIDENCE_DEDUCTION_FIRST_YEAR && !ctx.isCorporate;
}

/** 공동명의 특례의 신청인 지분율을 묻는가 — 2027 귀속부터 두 방식을 비교한다(§10의2②) */
export function jointRatioApplies(ctx: { assessmentYear: number; isCorporate: boolean; isJointSpecial: boolean }): boolean {
  return ctx.assessmentYear >= JOINT_COMPARISON_FIRST_YEAR && !ctx.isCorporate && ctx.isJointSpecial;
}

/** 신청인 지분율의 문제 (없으면 null) — 화면 ⑧과 Zod가 같이 쓴다 */
export function jointRatioIssue(v: Parameters<typeof jointRatioApplies>[0] & { ratio?: number }): string | null {
  if (!jointRatioApplies(v)) return null;
  if (v.ratio !== undefined && v.ratio > 0 && v.ratio < 1) return null;
  return "1단계에서 부부 공동명의 특례 신청인의 지분율을 0% 초과 100% 미만으로 입력하세요 — 부부가 각각 낼 때의 세액과 비교합니다(종합부동산세법 §10의2②).";
}

/** 1세대 1주택 세액공제용 거주기간을 묻는가 — 2027 귀속부터 · 개인 · 1세대 1주택자(부부 특례·§8⑤ 의제 포함) */
export function residenceYearsApplies(ctx: {
  assessmentYear: number;
  isCorporate: boolean;
  isOneHouseTreatment: boolean;
}): boolean {
  return ctx.assessmentYear >= PERIOD_CREDIT_FIRST_YEAR && !ctx.isCorporate && ctx.isOneHouseTreatment;
}

/**
 * 거주기간 입력의 문제 (없으면 null) — 화면 ⑧과 Zod가 같이 쓴다.
 * 필수는 1세대 1주택자·부부 공동명의 특례를 고른 경우만이다. §8⑤ 의제는 2단계에서 정해져 이 칸이 나중에 나타나므로
 * 막지 않고 결과에 고지한다(periodCreditNotices).
 */
export function residenceYearsIssue(v: {
  assessmentYear: number;
  isCorporate: boolean;
  isOneHouseSelected: boolean;
  residenceYears?: number;
  acquisitionDate?: string;
  /** 과세기준일 YYYY-MM-DD */
  assessmentDate: string;
}): string | null {
  if (v.isCorporate || v.assessmentYear < PERIOD_CREDIT_FIRST_YEAR) return null;
  if (v.residenceYears === undefined) {
    return v.isOneHouseSelected
      ? "1단계에서 이 주택에 거주한 기간(만 연수)을 입력하세요 — 거주한 적이 없으면 0을 넣습니다(종합부동산세법 §9⑧)."
      : null;
  }
  if (v.acquisitionDate) {
    const holding = Math.max(fullYearsUTC(new Date(v.acquisitionDate), new Date(v.assessmentDate)), 0);
    if (v.residenceYears > holding) {
      return `거주한 기간(${v.residenceYears}년)이 최초 취득일부터 과세기준일까지의 보유기간(만 ${holding}년)보다 깁니다 — 보유기간 중 거주한 기간만 입력하세요.`;
    }
  }
  return null;
}

/** 직전연도의 거주 여부·거주기간을 묻는가 — 직전연도가 2027 이후(2028 귀속부터) · 개인 · 직전 공시가격 자동계산 */
export function priorResidenceApplies(ctx: { assessmentYear: number; isCorporate: boolean; usesPriorYearAuto: boolean }): boolean {
  return ctx.usesPriorYearAuto && !ctx.isCorporate && ctx.assessmentYear - 1 >= RESIDENCE_DEDUCTION_FIRST_YEAR;
}

/** 직전연도 거주 입력의 문제 (없으면 null) — 화면 ⑧과 Zod가 같이 쓴다 */
export function priorResidenceIssue(v: {
  assessmentYear: number;
  isCorporate: boolean;
  usesPriorYearAuto: boolean;
  isPriorOneHouse: boolean;
  /** 주택별 직전연도 거주 여부 (합산배제 신청 주택은 묻지 않고 false). undefined = 미응답 */
  priorResident: (boolean | undefined)[];
  priorResidenceYears?: number;
  /** 당해 과세기준일까지의 거주 만 연수 — 있으면 직전연도 값과 1년 넘게 어긋나는지 본다 */
  residenceYears?: number;
  acquisitionDate?: string;
}): ResidenceIssue | null {
  if (!priorResidenceApplies(v)) return null;
  const prior = v.assessmentYear - 1;
  const missing = v.priorResident.findIndex((r) => r === undefined);
  if (missing >= 0) {
    return {
      index: missing,
      message: `직전연도(${prior}년 6월 1일) 현재 이 주택에 거주했는지 선택하세요 — 직전연도 세액을 ${prior}년 법으로 계산합니다(종합부동산세법 시행령 §5②2호).`,
    };
  }
  if (v.priorResident.filter(Boolean).length > 1) {
    return { index: v.priorResident.lastIndexOf(true), message: "직전연도에 거주한 주택은 1채만 선택할 수 있습니다." };
  }
  if (!v.isPriorOneHouse) return null;
  const years = v.priorResidenceYears;
  if (years === undefined) {
    return {
      index: null,
      message: `직전연도(${prior}년 6월 1일)까지 이 주택에 거주한 기간(만 연수)을 입력하세요 — 거주한 적이 없으면 0을 넣습니다.`,
    };
  }
  if (v.acquisitionDate) {
    const holding = Math.max(fullYearsUTC(new Date(v.acquisitionDate), new Date(`${prior}-06-01`)), 0);
    if (years > holding) {
      return {
        index: null,
        message: `직전연도까지 거주한 기간(${years}년)이 최초 취득일부터 ${prior}년 6월 1일까지의 보유기간(만 ${holding}년)보다 깁니다.`,
      };
    }
  }
  if (v.residenceYears !== undefined && ![v.residenceYears, v.residenceYears - 1].includes(years)) {
    return {
      index: null,
      message: `직전연도까지 거주한 기간(${years}년)은 1단계의 거주한 기간(${v.residenceYears}년)과 같거나 1년 짧아야 합니다.`,
    };
  }
  return null;
}

interface ResidenceIssueInput {
  assessmentYear: number;
  isCorporate: boolean;
  isSpouseJointSeparate: boolean;
  properties: {
    exclusionType?: string;
    residenceStatus?: string;
    section8para4Type?: string;
    /** 0~1. 미입력 = 단독 */
    ownershipRatio?: number;
  }[];
}

export interface ResidenceIssue {
  message: string;
  /** 문제가 된 주택 순번(0부터). 전체 문제면 null */
  index: number | null;
}

/** 거주 여부·각자 납부 입력의 문제 (없으면 null) */
export function residenceInputIssue(v: ResidenceIssueInput): ResidenceIssue | null {
  if (v.isCorporate || v.assessmentYear < RESIDENCE_DEDUCTION_FIRST_YEAR) return null;
  const asked = v.properties
    .map((p, index) => ({ ...p, index }))
    .filter((p) => residenceInputApplies({ ...v, exclusionType: p.exclusionType }));

  const missing = asked.find((p) => !RESIDENCE_STATUSES.includes(p.residenceStatus as ResidenceStatus));
  if (missing) {
    return {
      index: missing.index,
      message: "과세기준일(6월 1일) 현재 이 주택에 거주하는지 선택하세요 — 2027년 귀속부터 거주 여부에 따라 기본공제가 달라집니다(종합부동산세법 §8①).",
    };
  }
  const living = asked.filter((p) => p.residenceStatus === "resident");
  if (living.length > 1) {
    return {
      index: living[1].index,
      message: "거주하는 주택은 1채만 선택할 수 있습니다 — 과세기준일 현재 실제로 거주하는 주택만 「거주」로 고르세요.",
    };
  }
  if (v.isSpouseJointSeparate) {
    const only = asked[0];
    if (asked.length !== 1 || (only.section8para4Type ?? "none") !== "none") {
      return {
        index: null,
        message: "부부 공동명의 1주택 각자 납부는 부부가 그 1주택만 소유한 경우에만 적용됩니다(종합부동산세법 §8①2호). 다른 주택이 있으면 선택을 해제하세요.",
      };
    }
    if (only.ownershipRatio === undefined || only.ownershipRatio >= 1) {
      return {
        index: only.index,
        message: "부부 공동명의 1주택 각자 납부는 본인 지분율을 입력해야 합니다(100% 미만).",
      };
    }
  }
  return null;
}

/** ⑧ 화면 검증 — Zod와 같은 판정 */
export function validateResidence(formData: ComprehensiveFormData): string | null {
  const issue = residenceInputIssue({
    assessmentYear: parseInt(formData.assessmentYear) || new Date().getFullYear(),
    isCorporate: (formData.taxpayerType ?? "individual") !== "individual",
    isSpouseJointSeparate: formData.isSpouseJointSeparate ?? false,
    properties: formData.properties.map((p) => ({
      exclusionType: p.exclusionType,
      residenceStatus: p.residenceStatus,
      section8para4Type: p.section8para4Type,
      ownershipRatio: p.ownershipRatio ? parseFloat(p.ownershipRatio) / 100 : undefined,
    })),
  });
  if (!issue) return null;
  return issue.index === null ? issue.message : `주택 ${issue.index + 1}: ${issue.message}`;
}

function jointRatioArgs(formData: ComprehensiveFormData) {
  const ratio = parseFloat(formData.jointApplicantRatio ?? "");
  return {
    assessmentYear: parseInt(formData.assessmentYear) || new Date().getFullYear(),
    isCorporate: (formData.taxpayerType ?? "individual") !== "individual",
    isJointSpecial: formData.isJointOwnershipSpecialCase ?? false,
    ratio: Number.isFinite(ratio) ? ratio / 100 : undefined,
  };
}

/** ⑧ 화면 검증 — 공동명의 특례 신청인 지분율 */
export function validateJointRatio(formData: ComprehensiveFormData): string | null {
  return jointRatioIssue(jointRatioArgs(formData));
}

/** ④ API 전송값 — 공동명의 특례 신청인 지분율 (0~1) */
export function jointRatioApiValue(formData: ComprehensiveFormData): number | undefined {
  const a = jointRatioArgs(formData);
  return jointRatioApplies(a) ? a.ratio : undefined;
}

/** ⑧ 화면 검증 — 거주기간 (Zod와 같은 판정) */
export function validateResidenceYears(formData: ComprehensiveFormData): string | null {
  const assessmentYear = parseInt(formData.assessmentYear) || new Date().getFullYear();
  return residenceYearsIssue({
    assessmentYear,
    isCorporate: (formData.taxpayerType ?? "individual") !== "individual",
    isOneHouseSelected: formData.isOneHouseOwner || (formData.isJointOwnershipSpecialCase ?? false),
    residenceYears: residenceYearsApiValue(formData),
    acquisitionDate: formData.acquisitionDate || undefined,
    assessmentDate: `${assessmentYear}-06-01`,
  });
}

/** 화면 입력 → 직전연도 거주 판정 인자. ⑧ 검증과 ④ 전송이 함께 쓴다 */
function priorResidenceArgs(formData: ComprehensiveFormData) {
  const years = formData.previousYearAutoResidenceYears ?? "";
  return {
    assessmentYear: parseInt(formData.assessmentYear) || new Date().getFullYear(),
    isCorporate: (formData.taxpayerType ?? "individual") !== "individual",
    usesPriorYearAuto: (formData.previousYearCapMode ?? "none") === "auto",
    isPriorOneHouse: formData.previousYearAutoIsOneHouse,
    priorResident: formData.properties.map((p) =>
      p.exclusionType !== "none" ? false : p.priorResidence ? p.priorResidence === "resident" : undefined,
    ),
    priorResidenceYears: years === "" ? undefined : parseInt(years),
    residenceYears: residenceYearsApiValue(formData),
    acquisitionDate: formData.acquisitionDate || undefined,
  };
}

/** ⑧ 화면 검증 — 직전연도 거주 여부·거주기간 (Zod와 같은 판정) */
export function validatePriorResidence(formData: ComprehensiveFormData): string | null {
  const issue = priorResidenceIssue(priorResidenceArgs(formData));
  if (!issue) return null;
  return issue.index === null ? issue.message : `주택 ${issue.index + 1}: ${issue.message}`;
}

/** ④ API 전송값 — previousYearAuto에 펼친다. 하나라도 답하지 않았으면 보내지 않아 Zod가 막는다 */
export function priorResidenceApiFields(formData: ComprehensiveFormData): {
  priorHouseResident?: boolean[];
  residenceYears?: number;
} {
  const a = priorResidenceArgs(formData);
  if (!priorResidenceApplies(a)) return {};
  return {
    priorHouseResident: a.priorResident.every((r) => r !== undefined) ? (a.priorResident as boolean[]) : undefined,
    residenceYears: a.isPriorOneHouse ? a.priorResidenceYears : undefined,
  };
}

/** ④ API 전송값 — 거주기간. 묻지 않는 경우·미입력은 보내지 않는다 */
export function residenceYearsApiValue(formData: ComprehensiveFormData): number | undefined {
  const applies = residenceYearsApplies({
    assessmentYear: parseInt(formData.assessmentYear) || new Date().getFullYear(),
    isCorporate: (formData.taxpayerType ?? "individual") !== "individual",
    isOneHouseTreatment:
      formData.isOneHouseOwner ||
      (formData.isJointOwnershipSpecialCase ?? false) ||
      formData.properties.some((p) => (p.section8para4Type ?? "none") !== "none" && p.exclusionType === "none"),
  });
  if (!applies || (formData.oneHouseResidenceYears ?? "") === "") return undefined;
  return parseInt(formData.oneHouseResidenceYears);
}

/** ④ API 전송값 — 묻지 않는 주택·미응답은 보내지 않는다 */
export function residenceStatusApiValue(
  p: { residenceStatus?: string; exclusionType?: string },
  ctx: { assessmentYear: number; isCorporate: boolean },
): ResidenceStatus | undefined {
  if (!residenceInputApplies({ ...ctx, exclusionType: p.exclusionType })) return undefined;
  return RESIDENCE_STATUSES.find((s) => s === p.residenceStatus);
}
