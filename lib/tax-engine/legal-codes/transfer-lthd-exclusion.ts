/**
 * 장기보유특별공제 배제 사유와 산식 문구 — `transfer-house.ts`에서 분리(800줄 정책). `transfer-house.ts`가 재수출한다.
 */
import { TRANSFER_AMENDMENT_2027 } from "./transfer-amendment-2027";

/** 장특공제 배제 사유 (§95② 본문 괄호 — 미등기·§104⑦ 중과 자산 등). UI 표시 전용 echo. */
export type LthdExclusionReason =
  | "unregistered"
  | "presale_right"
  | "successor_right_to_move_in"
  | "multi_house_surcharge"
  | "non_business_land_pre_2016"
  | "non_business_land_2028";

/**
 * 배제 사유별 산식 문구 — "보유 0년×2%" 오도 표시 방지. 엔진 step 산식·클라이언트 UI 공용 단일 소스.
 * ⚠️ 클라이언트 컴포넌트가 직접 import — 이 파일(legal-codes)은 서버 전용 모듈(supabase 등) 무의존 유지.
 */
export const LTHD_EXCLUSION_LABEL: Record<LthdExclusionReason, string> = {
  unregistered: "미등기 양도자산 — 장기보유특별공제 배제 (§95② 본문 괄호)",
  presale_right: "분양권 — 장기보유특별공제 배제 (§95②)",
  successor_right_to_move_in: "승계취득 조합원입주권 — 장기보유특별공제 배제 (§95②)",
  multi_house_surcharge:
    "조정대상지역 다주택 중과 대상 — 장기보유특별공제 배제 (§95② 본문 괄호·§104⑦)",
  non_business_land_pre_2016:
    "비사업용 토지 — 2016.1.1. 전 양도분은 장기보유특별공제 배제 (구 「소득세법」 §95② 본문 괄호)",
  non_business_land_2028:
    `비사업용 토지 — 2028.1.1. 이후 양도분은 장기보유 소득공제 배제 (${TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_NBL})`,
};

/**
 * SR1225-63 — 2028.1.1. 이후 양도(법률 부칙 §1 1호·§11①)의 배제 문구. 근거가 §95② 괄호에서 §95④ 각 호로 옮겨 가고, 공제 이름이 주택은 「장기거주
 * 소득공제」(②) · 그 밖의 토지 · 건물은 「장기보유 소득공제」(③)로 갈린다. 미등기는 토지에도 쓰이므로 두 이름을 함께 적는다.
 * 분양권 · 승계 입주권은 ④의 목록이 아니라 ②·③의 대상에 들지 않는다(두 항은 부동산과 「조합원입주권」만 들고 「조합원으로부터 취득한 것은 제외한다」).
 */
const RIGHTS_NOT_ELIGIBLE_BASIS_2028 = `${TRANSFER_AMENDMENT_2027.LONG_RESIDENCE_DEDUCTION} · ${TRANSFER_AMENDMENT_2027.LONG_HOLDING_DEDUCTION}`;
const LTHD_EXCLUSION_LABEL_2028: Partial<Record<LthdExclusionReason, string>> = {
  unregistered: `미등기 양도자산 — 장기거주·장기보유 소득공제 배제 (${TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_UNREGISTERED})`,
  presale_right: `분양권 — 장기거주·장기보유 소득공제 대상 아님 (${RIGHTS_NOT_ELIGIBLE_BASIS_2028})`,
  successor_right_to_move_in: `승계취득 조합원입주권 — 장기거주·장기보유 소득공제 대상 아님 (${RIGHTS_NOT_ELIGIBLE_BASIS_2028})`,
  multi_house_surcharge: `조정대상지역 다주택 중과 대상 — 장기거주 소득공제 배제 (${TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_SURCHARGE}·§104⑦)`,
};

/** 배제 근거가 §95④로 옮겨 간 양도인가 — 응답 날짜는 문자열이다. 양도일을 모르면 false. */
export function isLthdExclusionClause4Era(transferDate: Date | string | undefined): boolean {
  if (!transferDate) return false;
  return (typeof transferDate === "string" ? transferDate : transferDate.toISOString()).slice(0, 10) >= "2028-01-01";
}

/** 공제의 이름 — 2028.1.1. 이후 양도는 「장기거주 소득공제」(§95②)·「장기보유 소득공제」(§95③)를 묶어 부른다. */
export function lthdDeductionNameOf(transferDate: Date | string | undefined): string {
  return isLthdExclusionClause4Era(transferDate) ? "장기거주·장기보유 소득공제" : "장기보유특별공제";
}

/**
 * 문장 속 옛 이름(「장기보유특별공제」·「장특」)을 새 이름으로 바꾼다 — **2028.1.1. 이후 양도의 결과 문구에만** 쓴다(호출부가 가른다).
 * 단계는 `stepKey`로 찾으므로 라벨을 바꿔도 소비처가 끊기지 않는다(`transfer-step-key.ts`).
 */
export function renameLthdText(text: string): string {
  return text.replace(/장기보유특별공제|장기보유공제|장특공제/g, "장기거주·장기보유 소득공제").replace(/장특/g, "공제");
}

/** 엔진 결과(단계·경고)의 공제 이름을 양도일에 맞춘다. 2028.1.1. 전 양도는 그대로 돌려준다. */
export function withLthdDeductionName<T extends { steps: { label: string; formula: string }[]; warnings?: string[] }>(
  result: T,
  transferDate: Date | string | undefined,
): T & { lthdName?: string } {
  if (!isLthdExclusionClause4Era(transferDate)) return result;
  return {
    ...result,
    lthdName: lthdDeductionNameOf(transferDate),
    steps: result.steps.map((s) => ({ ...s, label: renameLthdText(s.label), formula: renameLthdText(s.formula) })),
    ...(result.warnings ? { warnings: result.warnings.map(renameLthdText) } : {}),
  };
}

/** 양도일에 맞는 배제 문구 — 양도일을 모르거나 2028.1.1. 전이면 `LTHD_EXCLUSION_LABEL` 그대로다. */
export function lthdExclusionLabel(reason: LthdExclusionReason, transferDate?: Date | string): string {
  return (isLthdExclusionClause4Era(transferDate) ? LTHD_EXCLUSION_LABEL_2028[reason] : undefined) ?? LTHD_EXCLUSION_LABEL[reason];
}

/** 2028.1.1. 이후 배제의 근거(§95④ 각 호 · 권리는 ②·③) — 그 밖의 사유 · 그 전 양도는 undefined(호출부의 종전 근거를 쓴다). */
export function lthdExclusionBasis(reason: LthdExclusionReason, transferDate?: Date | string): string | undefined {
  if (!isLthdExclusionClause4Era(transferDate)) return undefined;
  if (reason === "unregistered") return TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_UNREGISTERED;
  if (reason === "non_business_land_2028") return TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_NBL;
  if (reason === "presale_right" || reason === "successor_right_to_move_in") return RIGHTS_NOT_ELIGIBLE_BASIS_2028;
  return reason === "multi_house_surcharge" ? TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_SURCHARGE : undefined;
}

/** 양도일이 없는 화면(자산 breakdown) — 엔진 산식에 실린 배제 문구의 연혁을 따른다. */
export function lthdExclusionLabelFromSteps(reason: LthdExclusionReason, steps: readonly { formula?: string }[] | undefined): string {
  const clause4 = lthdExclusionLabel(reason, "2028-01-01");
  return steps?.some((s) => s.formula?.includes(clause4)) ? clause4 : LTHD_EXCLUSION_LABEL[reason];
}
