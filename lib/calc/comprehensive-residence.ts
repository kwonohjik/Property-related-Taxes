/**
 * 주택별 거주 여부(2027 귀속부터 — 종합부동산세법 §8①②)·부부 공동명의 각자 납부 입력 판정.
 * 화면 노출·API 전송·⑧ 검증·Zod가 같은 술어를 쓴다.
 */
import { RESIDENCE_DEDUCTION_FIRST_YEAR } from "@/lib/tax-engine/comprehensive-basic-deduction";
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

/** ④ API 전송값 — 묻지 않는 주택·미응답은 보내지 않는다 */
export function residenceStatusApiValue(
  p: { residenceStatus?: string; exclusionType?: string },
  ctx: { assessmentYear: number; isCorporate: boolean },
): ResidenceStatus | undefined {
  if (!residenceInputApplies({ ...ctx, exclusionType: p.exclusionType })) return undefined;
  return RESIDENCE_STATUSES.find((s) => s === p.residenceStatus);
}
