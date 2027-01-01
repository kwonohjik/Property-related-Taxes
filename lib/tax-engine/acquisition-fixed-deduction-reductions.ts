/**
 * 정액 공제형 취득세 감면 2종 — 출산·양육(지특법 §36의5) · 전세사기피해자(지특법 §36의4)
 * (계획: docs/00-pm/acquisition-birth-jeonse-reduction.plan.md)
 *
 * 둘 다 §36의3과 같은 모양이다: 산출세액 ≤ 한도 → 취득세 면제 / 초과 → 산출세액에서 한도 공제.
 * 면제 구간은 감면율 100%(지방교육세 연동 · `acquisition-reduction-surtax.ts`), 공제 구간은 정액이라 감면율 없음.
 *
 * - 출산·양육: 산출세액 = 「지방세법 §11①의 세율을 적용하여 산출한 취득세액」(중과세율 배제). 주택은 §11①8호 = 유상거래 주택.
 *   연혁은 **취득일**(납세의무 성립) 기준 — 2026.1.1. 이후 신본문(법률 제21309호 부칙 제1조·제6조①), 그 전(2024.1.1.~) 구본문.
 * - 전세사기피해자: 산출세액 = 「지방세법에 따라 산출한 취득세액」(엔진의 취득세 본세). 주택 수·가액·취득원인 제한 없음.
 * - 추징은 계산하지 않고 고지한다 (생애최초와 같은 방침).
 */
import { ACQUISITION, ACQUISITION_CONST } from "./legal-codes";
import { FIRST_HOME_ONEROUS_CAUSES } from "./acquisition-first-home-era";
import { isLuxuryReductionExcluded } from "./acquisition-surcharge/luxury";
import { reductionExclusionBasis } from "./acquisition-surcharge/luxury";
import { reductionWholeHouseValue, reductionWholeHouseValueNotice, type WholeHouseShare } from "./acquisition-reduction-whole-value";
import type { ReductionWarningSource } from "./acquisition-reduction-unselected";

export type BirthChildcareRegime = "before_2024" | "old_2024" | "new_2025_12_31";

export interface FixedDeductionReductionResult {
  isEligible: boolean;
  /** 취득세 감면세액 (불성립이면 0) */
  amount: number;
  /** 결과 화면 산식 — 성립일 때만 */
  formula?: string;
  /** 면제 구간만 1 (지방세법 §151①1호 다목1) 지방교육세 연동) · 공제 구간은 undefined */
  reductionRate?: number;
  warnings: string[];
}

const won = (n: number) => n.toLocaleString("ko-KR");
/** §177 제외 문구의 물건 이름 — 2023.3.14. 전 취득 별장도 제외되므로(§177 1호 삭제 전) 별장은 별장으로 적는다 */
const luxuryNoun = (luxuryType: string | undefined) => (luxuryType === "villa" ? "별장" : "고급주택");

/** 「YYYY-MM-DD」에 년수를 더한다 — 말일에 해당일이 없으면 그 달 말일(민법 §160③ · 2.29. → 2.28.) */
export function shiftIsoYears(iso: string, years: number): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const ty = y + years;
  const isLeap = (ty % 4 === 0 && ty % 100 !== 0) || ty % 400 === 0;
  const day = m === 2 && d === 29 && !isLeap ? 28 : d;
  return `${String(ty).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** §36의5 연혁 — 취득일(§20) 기준 · 경계 당일은 새 체계(「시행 이후」) */
export function resolveBirthChildcareRegime(acquisitionDate: string): BirthChildcareRegime {
  const d = acquisitionDate.slice(0, 10);
  if (d < ACQUISITION_CONST.BIRTH_CHILDCARE_FROM) return "before_2024";
  if (d < ACQUISITION_CONST.BIRTH_CHILDCARE_NEW_FROM) return "old_2024";
  return "new_2025_12_31";
}

/** 면제(≤한도)·공제(초과) 금액과 산식 — §36의3 `calcFirstHomeReductionAmount`의 현행 구조와 같다 */
export function calcFixedDeductionAmount(args: {
  /** 한도와 견주는 산출세액 */
  assessedTax: number;
  /** 실제 부과되는 취득세 본세 — 감면세액은 이를 넘지 않는다 */
  acquisitionTax: number;
  cap: number;
}): { amount: number; formula: string; reductionRate?: number } {
  const { assessedTax, acquisitionTax, cap } = args;
  if (assessedTax <= cap) {
    return {
      amount: acquisitionTax,
      reductionRate: 1,
      formula: `산출세액 ${won(assessedTax)} ≤ ${won(cap)}원 — 취득세 전액 감면(면제) = ${won(acquisitionTax)}`,
    };
  }
  const amount = Math.min(cap, acquisitionTax);
  return {
    amount,
    formula: `산출세액 ${won(assessedTax)} > ${won(cap)}원 — ${won(cap)}원 공제 감면 = ${won(amount)}`,
  };
}

const none = (warnings: string[]): FixedDeductionReductionResult => ({ isEligible: false, amount: 0, warnings });

export function calcBirthChildcareReduction(args: {
  /** 토글 — 꺼져 있으면 판정하지 않는다 */
  isBirthChildcare?: boolean;
  propertyType: string;
  acquisitionCause: string;
  acquiredBy: string;
  /** §177 감면 제외 — 고급주택 등 사치성 재산 */
  isLuxuryProperty?: boolean;
  /** 사치성 유형 — 별장은 2023.3.14. 이후 취득이면 §177 제외 아님(`isLuxuryReductionExcluded`) */
  luxuryType?: string;
  /** §20 취득일 */
  acquisitionDate: string;
  /** 자녀 출산일 */
  childBirthDate?: string;
  /** §10 취득당시가액(과세표준) — 지분 취득이면 지분 가액 */
  acquisitionValue: number;
  /** 취득 지분율(0~1) — 12억 요건은 주택 전체 가액으로 판정(조세심판원 2025지2487 유추 · Q-5) */
  acquisitionOwnershipShare?: number;
  /** 가액 요건의 전체 주택 환산 — 부속토지만 취득이면 두 시가표준액, 아니면 지분율 */
  wholeHouseShare?: WholeHouseShare;
  /** §11① 세율을 적용한 산출세액 (중과 배제) */
  baseRateTax: number;
  /** 실제 부과되는 취득세 본세 */
  acquisitionTax: number;
  /** 영 §17의4① 1가구 1주택 (취득일부터 3개월 내 포함) — 모름·미체크면 불성립 */
  birthOneHomeHousehold?: boolean;
}): FixedDeductionReductionResult {
  if (!args.isBirthChildcare) return none([]);
  const L = ACQUISITION.BIRTH_CHILDCARE_REDUCTION;
  const C = ACQUISITION_CONST;
  if (args.propertyType !== "housing") {
    return none([`출산·양육 감면 미적용 — ${L}은 주택 취득에만 적용합니다.`]);
  }
  const onerous = FIRST_HOME_ONEROUS_CAUSES.includes(args.acquisitionCause);
  if (args.acquiredBy !== "individual") {
    return none([`출산·양육 감면 미적용 — ${L}①은 자녀를 출산한 부모(개인)의 취득에만 적용합니다.`]);
  }
  if (isLuxuryReductionExcluded(args, args.acquisitionDate)) {
    return none([`출산·양육 감면 미적용 — 사치성 재산(${ACQUISITION.LUXURY_SURCHARGE_PROVISION})인 ${luxuryNoun(args.luxuryType)}은 ${reductionExclusionBasis(args.acquisitionDate)}에 따라 감면대상에서 제외됩니다.`]);
  }
  const regime = resolveBirthChildcareRegime(args.acquisitionDate);
  if (regime === "before_2024") {
    return none([`출산·양육 감면 미적용 — ${L}은 2024.1.1. 시행본부터이며, 그 전에 취득한 주택에는 적용하지 않습니다.`]);
  }
  // 종전(2024.1.1.~2025.12.31. 취득) 문언은 「1주택을 취득」·「그 산출세액」 — 유상거래 한정 문구는 없으나 유상거래 주택으로 판정해 왔다(확인 필요)
  if (!onerous && regime === "old_2024") {
    return none([`출산·양육 감면 미적용(확인 필요) — 2025.12.31. 이전 취득은 종전 ${L}①을 유상거래로 취득한 주택에 적용하는 것으로 계산합니다(증여·상속·신축 등 제외). 종전 문언(「1주택을 취득」)에는 유상거래 한정 문구가 없어 무상취득·원시취득 적용 여부는 확인이 필요합니다.`]);
  }
  const birth = args.childBirthDate?.slice(0, 10);
  if (!birth) {
    return none([`출산·양육 감면 미적용(확인 필요) — 자녀 출산일이 없어 ${L}① 기간 요건을 판정할 수 없습니다.`]);
  }
  if (birth < C.BIRTH_CHILDCARE_FROM) {
    return none([`출산·양육 감면 미적용 — ${L}은 2024.1.1. 이후 출산한 자녀부터 적용합니다(2024.1.1. 시행본 부칙 제5조).`]);
  }
  const birthUntil = regime === "old_2024" ? C.BIRTH_CHILDCARE_OLD_BIRTH_UNTIL : C.BIRTH_CHILDCARE_NEW_BIRTH_UNTIL;
  if (birth > birthUntil) {
    return none([
      regime === "old_2024"
        ? `출산·양육 감면 미적용 — 2025.12.31. 이전 취득에는 종전 ${L}①(출산 ${birthUntil}까지)을 적용하며 출산일이 그 뒤입니다(${ACQUISITION.BIRTH_CHILDCARE_21309_APPLICATION}①: 개정규정은 시행일 이후 취득부터).`
        : `출산·양육 감면 미적용 — ${L}①은 ${birthUntil}까지 출산한 경우에 적용합니다.`,
    ]);
  }
  const windowFrom = shiftIsoYears(birth, -1);
  const windowTo = shiftIsoYears(birth, 5);
  const acq = args.acquisitionDate.slice(0, 10);
  if (acq < windowFrom || acq > windowTo) {
    return none([`출산·양육 감면 미적용 — 취득일(${acq})이 출산일 전 1년(${windowFrom})부터 출산일 후 5년(${windowTo}) 사이가 아닙니다(${L}①).`]);
  }
  const wholeShare = args.wholeHouseShare ?? args.acquisitionOwnershipShare;
  const wholeValue = reductionWholeHouseValue(args.acquisitionValue, wholeShare);
  const shareNotice = reductionWholeHouseValueNotice({
    reductionName: "출산·양육 감면", legalBasis: `${L}①`, shareValue: args.acquisitionValue, share: wholeShare, byAnalogy: true,
  });
  const shareNotices = shareNotice ? [shareNotice] : [];
  if (wholeValue > C.BIRTH_CHILDCARE_PRICE_LIMIT) {
    return none([...shareNotices, `출산·양육 감면 미적용 — 취득당시가액 ${won(wholeValue)}원${shareNotice ? "(주택 전체)" : ""}이 12억원을 넘습니다(${L}①).`]);
  }
  if (!args.birthOneHomeHousehold) {
    return none([...shareNotices, `출산·양육 감면 미적용(확인 필요) — 1가구 1주택(${ACQUISITION.BIRTH_CHILDCARE_ONE_HOUSE}, 취득일부터 3개월 내 1가구 1주택이 되는 경우 포함) 요건 충족이 확인되지 않았습니다.`]);
  }

  const calc = calcFixedDeductionAmount({
    assessedTax: args.baseRateTax,
    acquisitionTax: args.acquisitionTax,
    cap: C.BIRTH_CHILDCARE_MAX_REDUCTION,
  });
  const warnings: string[] = [...shareNotices, `가족관계등록부로 자녀의 출생 사실이 확인되어야 합니다(${L}①1호).`];
  // 리뷰 Q-1 결정 — 현행 ①은 「주택(「지방세법」 제11조제1항제8호에 따른 주택을 말하며 …)」·「제11조제1항의 세율을 적용하여 산출한 취득세액」으로,
  // 같은 날 개정된 §36의3①과 달리 「유상거래」 문구가 없다 → 문언대로 무상취득·원시취득에도 적용하고 확인 필요를 단다(해석례 없음)
  if (!onerous) {
    warnings.push(`출산·양육 감면 — 증여·상속·신축 등 유상거래가 아닌 취득에도 ${L}①을 적용했습니다 — 현행 ①은 「지방세법」 §11①8호의 「주택」 정의만 빌리고 유상거래 요건 문구가 없으나(같은 날 개정된 ${ACQUISITION.FIRST_HOME_REDUCTION}①은 유상거래 명시), 이를 유상거래 주택으로 한정해 읽는 견해도 있어 확인이 필요합니다. 산출세액은 §11① 세율(무상취득은 §11①1·2호, 신축은 §11①3호)을 적용한 세액입니다.`);
  }
  if (acq === windowFrom || acq === windowTo) {
    warnings.push(`취득일이 출산일 전 1년·후 5년 기간의 마지막 날(${acq})입니다 — 기간 경계 해석(확인 필요)에 따라 결과가 달라질 수 있습니다.`);
  }
  if (regime === "new_2025_12_31") {
    warnings.push(
      `자녀 1명당 먼저 감면을 신청하는 1개의 주택에 한해 감면합니다 — 같은 자녀로 다른 주택에 이미 신청했는지는 계산에 반영하지 않습니다(확인 필요, ${L}①).`,
      `추징(${ACQUISITION.BIRTH_CHILDCARE_CLAWBACK}): 취득일(임차인이 계속 거주하는 임대인 지위 승계는 임대차 만료일)부터 3년 이내에 매각·증여(배우자 지분 제외)하거나 다른 용도(임대 포함)로 사용하면 감면세액을 추징합니다 — 계산하지 않습니다.`,
    );
  } else {
    warnings.push(
      `추징(종전 ${ACQUISITION.BIRTH_CHILDCARE_CLAWBACK}): 취득일(출산일 전 취득은 출산일)부터 3개월 내 자녀와 상시 거주를 시작하지 않거나, 상시 거주 기간 3년 미만에 매각·증여(배우자 지분 제외)·다른 용도(임대 포함) 사용 시 추징합니다 — 계산하지 않습니다.`,
    );
  }
  return { isEligible: true, ...calc, warnings };
}

export function calcJeonseFraudReduction(args: {
  isJeonseFraudVictim?: boolean;
  propertyType: string;
  acquiredBy: string;
  isLuxuryProperty?: boolean;
  luxuryType?: string;
  acquisitionDate: string;
  /** 지방세법에 따라 산출한 취득세액 = 엔진의 취득세 본세 */
  acquisitionTax: number;
}): FixedDeductionReductionResult {
  if (!args.isJeonseFraudVictim) return none([]);
  const L = ACQUISITION.JEONSE_FRAUD_REDUCTION;
  if (args.propertyType !== "housing") {
    return none([`전세사기피해자 감면 미적용 — ${L}①은 전세사기피해주택(주택) 취득에만 적용합니다.`]);
  }
  if (args.acquiredBy !== "individual") {
    return none([`전세사기피해자 감면 미적용 — ${L}①은 전세사기피해자(개인)의 취득에만 적용합니다.`]);
  }
  if (isLuxuryReductionExcluded(args, args.acquisitionDate)) {
    return none([`전세사기피해자 감면 미적용 — 사치성 재산(${ACQUISITION.LUXURY_SURCHARGE_PROVISION})인 ${luxuryNoun(args.luxuryType)}은 ${reductionExclusionBasis(args.acquisitionDate)}에 따라 감면대상에서 제외됩니다.`]);
  }
  if (args.acquisitionDate.slice(0, 10) > ACQUISITION_CONST.JEONSE_FRAUD_UNTIL) {
    return none([`전세사기피해자 감면 미적용 — ${L}①은 ${ACQUISITION_CONST.JEONSE_FRAUD_UNTIL}까지 취득한 경우에 적용합니다(일몰).`]);
  }
  const calc = calcFixedDeductionAmount({
    assessedTax: args.acquisitionTax,
    acquisitionTax: args.acquisitionTax,
    cap: ACQUISITION_CONST.JEONSE_FRAUD_MAX_REDUCTION,
  });
  return {
    isEligible: true,
    ...calc,
    warnings: [
      `「전세사기피해자 지원 및 주거안정에 관한 특별법」에 따른 전세사기피해자 결정과 전세사기피해주택 해당 여부는 입력값을 그대로 믿고 계산합니다(확인 필요, ${L}①).`,
      ...(args.acquisitionDate.slice(0, 10) >= ACQUISITION_CONST.JEONSE_FRAUD_CLAWBACK_FROM
        ? [`추징 — 전세사기피해자 결정이 같은 법 제15조의2제1항제1호 또는 제3호에 해당하여 취소되면 감면된 취득세를 추징합니다(${ACQUISITION.JEONSE_FRAUD_CLAWBACK}).`]
        : []),
    ],
  };
}

/** `acquisition-tax.ts`의 감면 후보(§180 max 패턴)에 그대로 들어가는 모양 */
export interface FixedDeductionCandidate {
  amount: number;
  type: "birth_childcare" | "jeonse_fraud";
  legalBasis: string;
  label: string;
  formula?: string;
  reductionRate?: number;
  /** 6호 농특세 재산정(결정 Q-2 (가))에 쓰는 정액 한도 */
  fixedDeductionCap: number;
}

/** 출산·양육 · 전세사기 두 감면을 판정해 성립한 것만 후보로, 판정 고지는 모두 돌려준다 */
export function collectFixedDeductionCandidates(args: {
  isBirthChildcare?: boolean;
  childBirthDate?: string;
  birthOneHomeHousehold?: boolean;
  isJeonseFraudVictim?: boolean;
  propertyType: string;
  acquisitionCause: string;
  acquiredBy: string;
  isLuxuryProperty?: boolean;
  luxuryType?: string;
  acquisitionDate: string;
  acquisitionValue: number;
  acquisitionOwnershipShare?: number;
  wholeHouseShare?: WholeHouseShare;
  baseRateTax: number;
  acquisitionTax: number;
}): { candidates: FixedDeductionCandidate[]; warnings: string[]; sources: ReductionWarningSource[] } {
  const candidates: FixedDeductionCandidate[] = [];
  const warnings: string[] = [];
  const sources: ReductionWarningSource[] = [];
  const birth = calcBirthChildcareReduction(args);
  warnings.push(...birth.warnings);
  if (birth.isEligible) {
    candidates.push({
      amount: birth.amount,
      type: "birth_childcare",
      legalBasis: ACQUISITION.BIRTH_CHILDCARE_REDUCTION,
      label: "출산·양육 감면",
      formula: birth.formula,
      reductionRate: birth.reductionRate,
      fixedDeductionCap: ACQUISITION_CONST.BIRTH_CHILDCARE_MAX_REDUCTION,
    });
    sources.push({ type: "birth_childcare", isEligible: true, amount: birth.amount, warnings: birth.warnings });
  }
  const jeonse = calcJeonseFraudReduction(args);
  warnings.push(...jeonse.warnings);
  if (jeonse.isEligible) {
    candidates.push({
      amount: jeonse.amount,
      type: "jeonse_fraud",
      legalBasis: ACQUISITION.JEONSE_FRAUD_REDUCTION,
      label: "전세사기피해자 감면",
      formula: jeonse.formula,
      reductionRate: jeonse.reductionRate,
      fixedDeductionCap: ACQUISITION_CONST.JEONSE_FRAUD_MAX_REDUCTION,
    });
    sources.push({ type: "jeonse_fraud", isEligible: true, amount: jeonse.amount, warnings: jeonse.warnings });
  }
  return { candidates, warnings, sources };
}
