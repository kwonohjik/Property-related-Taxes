/**
 * 영농상속공제 자격 평가 + 공제 계산 (§18의3 + 시행령 §16)
 *
 * 원본: inheritance-deductions.ts에서 800줄 정책에 따라 분리 (2026-05-31).
 * 모든 export는 inheritance-deductions.ts가 re-export하므로 외부 import 경로 무변경.
 */

import { farmingIncomeArticle, hasFarmingGrossReceiptTest } from "../data/farming-income-article";
import type {
  CalculationStep,
  EstateItem,
  Heir,
} from "../types/inheritance-gift.types";
import type {
  FarmingDeductionDetail,
  FarmingEligibilityResult,
  FarmingHeirAssessment,
  FarmingInheritanceInput,
} from "../types/inheritance-farming.types";
import { resolveFarmingDeductionLimit } from "../data/farming-deduction-limit";
import { farmingYearsAnswerHolds, resolveFarmingDecedentYears } from "../data/farming-deduction-limit";
import { checkFarmingResidenceCompliance } from "@/lib/calc/farming-residence-check";
import { getAdjacentSigunguCodes } from "@/lib/geo/administrative-district-adjacency";
import { farmingWholeTransferCheck } from "@/lib/calc/farming-asset-eligibility";
import { needsFarmingWholeReceiptConfirm } from "@/lib/calc/farming-asset-eligibility";
import { FARMING_WHOLE_RECEIPT_UNCONFIRMED_REASON } from "@/lib/calc/farming-asset-eligibility";
import { FRAUD_TRACK_FROM } from "./farming-post-mgmt";
import { inheritanceDeductionArticles } from "../data/inheritance-deduction-article";
import { farmingDecreeText } from "../data/farming-decree-article";

// ============================================================
// 영농 자격 평가
// ============================================================

/**
 * §18의3⑥ 조세포탈·회계부정 배제 — 2023.1.1. 이후 상속개시분 (법률 제19195호 부칙 §8②).
 * 입력 화면이 칸을 보일지도 이 술어로 정한다. 상속개시일이 비면 현행 규정.
 */
export const farmingFraudExclusionApplies = (deathDate?: string): boolean =>
  !deathDate || deathDate >= FRAUD_TRACK_FROM;

/** 단독으로 공제를 배제하는 사유 — 있으면 다른 요건을 보지 않는다 */
function standaloneExclusion(input: FarmingInheritanceInput, deathDate?: string): string | undefined {
  // §18의3⑥ 조세포탈·회계부정 — 우선 배제
  if (input.hasTaxFraudConviction && farmingFraudExclusionApplies(deathDate)) return "§18의3⑥ — 조세포탈·회계부정 형 확정 (공제 배제)";
  // §16② 단서 — 영농상속 후 최대주주 사망 상속 (corporate 전용, F-9 2026-05-21)
  // KoreanLaw MCP 검증: 시행령 §16② 단서 — "제2호에 해당하는 경우로서 영농상속이 이루어진 후에
  // 영농상속 당시 최대주주등에 해당하는 사람(영농상속을 받은 상속인은 제외한다)의 사망으로 상속이
  // 개시되는 경우는 적용하지 아니한다."
  if (input.type === "corporate" && input.isSecondaryAfterFarmingInheritance === true) {
    return "§16② 단서 — 영농상속 후 최대주주 사망에 의한 상속 (적용 배제)";
  }
  return undefined;
}

/**
 * §16⑭ 영농 부정 — 소득세법 영농(personal 트랙)에만 적용 (P-2).
 * KoreanLaw 검증 2026-07-17: §16⑭은 §16④("직접 영농에 종사")를 수정하며, §16④/⑭은
 *   §16②1호가목·§16③1호가목(소득세법 영농)에만 적용된다. 법인세법 영농(corporate,
 *   §16②2호·§16③2호)은 "경영/기업 종사" 요건이라 결격소득(직접 종사 부정) 대상이 아니다.
 * KoreanLaw 검증 2026-06-04: §16⑭1호 = 사업소득금액+총급여 3,700만 이상
 *                             §16⑭2호 = 사업소득 총수입금액 소령§208⑤2호 기준 이상 (2026.2.27 신설)
 *
 * @param who 누구의 소득인지 — 상속인별 평가를 켰거나 상속인 쪽을 보지 않는 경우의 일괄 칸은 「피상속인 」
 */
function disqualifyingReasons(
  type: FarmingInheritanceInput["type"],
  flags: Pick<FarmingInheritanceInput, "hasDisqualifyingIncome" | "hasDisqualifyingGrossReceipt">,
  deathDate: string | undefined,
  who: "" | "피상속인 " = "",
): string[] {
  if (type !== "personal") return [];
  const reasons: string[] = [];
  if (flags.hasDisqualifyingIncome === true) {
    reasons.push(`${farmingIncomeArticle(deathDate).label} — ${who}사업소득금액+총급여 3,700만원 이상 과세기간 (직접 종사 부정)`);
  }
  // §16⑭2호는 2026.2.27 신설 — 부칙: 영 시행일 이후 상속개시분부터 적용 (P-4).
  //   구(舊) 상속에 소급 결격 금지. 상속개시일 미상=적용(legacy·엔진은 항상 deathDate 보유).
  if (hasFarmingGrossReceiptTest(deathDate) && flags.hasDisqualifyingGrossReceipt === true) {
    reasons.push(
      `§16⑭2호 — ${who}사업소득 총수입금액 소령§208⑤2호 기준 이상 과세기간 (직접 종사 부정, 2026.2.27 신설)`,
    );
  }
  return reasons;
}

/**
 * 상속인 본인의 §16⑭ 소득을 보지 않는 경우 — ⑭은 「직접 영농에 종사하지 않은 것으로 본다」는 규정이라
 * 직접 종사 요건이 없는 상속인(후계자 — §16③ 후단 · 2년 종사 면제 — §16③1호가목 단서)에게는 판정할 것이 없다.
 * 피상속인 요건(§16②1호가)에는 면제가 없어 피상속인의 소득은 그대로 본다.
 *
 * 2016.2.5. 전 시행본(구 §16⑥)은 범위를 §16①~③ 전체로 적어 그대로 둔다.
 * 직접 다룬 해석례는 찾지 못했다(확인 필요 — 사용자 결정 2026-12-26).
 */
export function isHeirIncomeTestExempt(
  input: Pick<FarmingInheritanceInput, "decedentEarlyDeath">,
  heir: Pick<FarmingHeirAssessment, "isDesignatedSuccessor">,
  deathDate?: string,
): boolean {
  if (deathDate && deathDate < "2016-02-05") return false;
  return heir.isDesignatedSuccessor === true || input.decedentEarlyDeath === true;
}

/** 피상속인 요건 §16② — 종사·경영 기간 연수는 상속개시일을 따른다 */
function decedentReasons(input: FarmingInheritanceInput, deathDate?: string): string[] {
  const years = resolveFarmingDecedentYears(deathDate);
  if (input.type === "corporate") {
    return farmingYearsAnswerHolds(input.decedentCorporateMet, input.decedentCorporateAnsweredYears, deathDate)
      ? []
      : [`§16②2호 — 피상속인 법인 ${years}년 경영 + 최대주주 50%+ 미충족`];
  }
  return [
    ...(farmingYearsAnswerHolds(input.decedentEightYearFarming, input.decedentFarmingAnsweredYears, deathDate)
      ? []
      : [`§16②1호가 — 피상속인 ${years}년 직접 영농 종사 미충족`]),
    ...(input.decedentResidenceMet ? [] : ["§16②1호나 — 피상속인 거주지 미충족"]),
  ];
}

/** 상속인 요건 §16③ — 후계자는 18세·2년·거주 면제 */
function heirReasons(
  input: Pick<FarmingInheritanceInput, "type" | "decedentEarlyDeath">,
  heir: Omit<FarmingHeirAssessment, "heirId">,
): string[] {
  if (heir.isDesignatedSuccessor === true) return [];
  const reasons: string[] = [];
  if (!heir.heirIsAdult) {
    reasons.push("§16③ — 상속인 18세 이상 미충족");
  }
  const skip2Year = input.decedentEarlyDeath === true;
  if (!skip2Year && !heir.heirTwoYearFarming) {
    reasons.push(
      input.type === "personal"
        ? "§16③1호가 — 상속인 2년 직접 영농 종사 미충족 (피상속인 65세 이전 사망·천재지변 등은 면제)"
        : "§16③2호가 — 상속인 2년 법인 종사 미충족 (피상속인 65세 이전 사망·천재지변 등은 면제)",
    );
  }
  if (input.type === "personal" && !heir.heirResidenceMet) {
    reasons.push("§16③1호나 — 상속인 거주지 미충족");
  }
  if (input.type === "corporate" && !heir.heirCorporateOfficer) {
    reasons.push("§16③2호나 — 상속인 신고기한 내 임원 + 2년 내 대표이사 미충족");
  }
  return reasons;
}

/** 사유는 현행 번호로 적고, 내보낼 때 상속개시일 시행본 번호로 바꾼다 */
const toResult = (reasons: string[], deathDate: string | undefined): FarmingEligibilityResult => ({
  eligible: reasons.length === 0,
  reasons: reasons.map((r) => farmingDecreeText(r, deathDate)),
});

/**
 * 영농상속공제 자격 평가 — 상속인 요건도 일괄 칸으로 보는 경우 (§18의3 + 시행령 §16).
 *
 * KoreanLaw MCP 검증 2026-05-21:
 *   - §16②(피상속인 8년 종사·거주), §16③(상속인 2년·18세·후계자),
 *     §16⑭(영농 부정), §18의3⑥(조세포탈)
 *
 * 순서: 단독 배제(§18의3⑥·§16② 단서) → §16⑭ 영농 부정 → 피상속인 요건 → 상속인 요건(후계자 면제).
 * 상속인별 평가(`heirAssessments`)를 켠 경우의 최종 판정은 `evaluateFarmingForDeduction`.
 */
export function evaluateFarmingEligibility(
  input: FarmingInheritanceInput,
  deathDate?: string,
): FarmingEligibilityResult {
  const excluded = standaloneExclusion(input, deathDate);
  if (excluded) return toResult([excluded], deathDate);
  // 일괄 칸은 「피상속인 또는 상속인」 — 상속인 쪽을 보지 않는 경우에는 피상속인 것으로 읽는다
  const who = isHeirIncomeTestExempt(input, input, deathDate) ? "피상속인 " : "";
  return toResult([
    ...disqualifyingReasons(input.type, input, deathDate, who),
    ...decedentReasons(input, deathDate),
    ...heirReasons(input, input),
  ], deathDate);
}

/**
 * 상속인별 평가를 켰을 때 모든 상속인에게 공통인 사유 — 단독 배제 + 피상속인 §16⑭ + 피상속인 §16②.
 * 일괄 칸의 §16⑭ 토글은 이때 피상속인 것으로 본다(「피상속인 또는 상속인」 — 상속인 것은 상속인별 카드).
 */
function commonReasonsForAssessments(
  input: FarmingInheritanceInput,
  deathDate?: string,
): { reasons: string[]; standalone: boolean } {
  const excluded = standaloneExclusion(input, deathDate);
  if (excluded) return { reasons: [excluded], standalone: true };
  return {
    reasons: [
      ...disqualifyingReasons(input.type, input, deathDate, "피상속인 "),
      ...decedentReasons(input, deathDate),
    ],
    standalone: false,
  };
}

/**
 * 상속인별 자격 평가 (부록 A, FH-1~6, 2026-05-22).
 *
 * 법령 근거 (KoreanLaw MCP 검증 `20f75e2`):
 *   - §16③ "상속인이 ... 요건을 충족하는 경우" — 상속인 단위 평가
 *   - §16⑭ "피상속인 또는 상속인" — 상속인별 결격소득 분리
 *
 * 공통 사유(피상속인 등)가 있으면 모든 상속인이 미충족이고, 없으면 그 상속인의 요건만 본다.
 *
 * @param input    폼-수준 FarmingInheritanceInput
 * @param assessment 상속인별 평가 (heirAssessments 항목)
 */
export function evaluateFarmingEligibilityForHeir(
  input: FarmingInheritanceInput,
  assessment: FarmingHeirAssessment,
  deathDate?: string,
): FarmingEligibilityResult {
  const common = commonReasonsForAssessments(input, deathDate);
  if (common.standalone) return toResult(common.reasons, deathDate);
  return toResult([
    ...(isHeirIncomeTestExempt(input, assessment, deathDate)
      ? []
      : disqualifyingReasons(input.type, assessment, deathDate)),
    ...common.reasons,
    ...heirReasons(input, assessment),
  ], deathDate);
}

/**
 * 공제 여부 최종 판정 — `calcFarmingDeduction`과 입력 화면 미리보기가 함께 쓴다.
 *   - 상속인별 평가를 켜면 공통 사유(피상속인 등)만 보고, 상속인 요건은 자격자 목록으로 본다.
 *   - 자격자가 0명으로 정해지면 받을 상속인이 없으므로 공제하지 않는다(§16⑤ 본문).
 *   - 2016.2.5. 전 상속은 영농상속재산·상속인(`ctx`)을 주면 「전부」 요건까지 본다.
 */
export function evaluateFarmingForDeduction(
  input: FarmingInheritanceInput,
  deathDate?: string,
  ctx?: { estateItems: EstateItem[]; heirs?: Heir[] },
): FarmingEligibilityResult {
  const base =
    input.heirAssessments === undefined
      ? evaluateFarmingEligibility(input, deathDate)
      : toResult(commonReasonsForAssessments(input, deathDate).reasons, deathDate);
  if (!base.eligible) return base;
  const qualifiedIds = resolveEffectiveQualifiedHeirIds(input, deathDate);
  if (qualifiedIds?.length === 0) return toResult(["자격 충족 상속인 0명 — 영농상속재산가액 0 (§16⑤ 본문)"], deathDate);
  const whole = ctx && farmingWholeTransferCheck(ctx.estateItems, input, deathDate, ctx.heirs, qualifiedIds).reason;
  return whole ? toResult([whole], deathDate) : base;
}

/**
 * heirAssessments 입력 시 자격 충족 상속인 ID 자동 도출 (부록 A, FH-1~6).
 *
 * @returns 자격 충족 상속인 ID 목록.
 *   - heirAssessments 미입력 시 undefined 반환 (legacy 폼-수준 평가 사용 신호)
 *   - 폼-수준 사유(피상속인 등) 미충족 시 [] 반환 (모든 heir 미충족)
 *   - 그 외 각 heir 평가 → eligible=true만 합산
 */
export function deriveQualifiedHeirIds(
  input: FarmingInheritanceInput,
  deathDate?: string,
): string[] | undefined {
  const assessments = input.heirAssessments;
  if (assessments === undefined) return undefined;
  return assessments
    .filter((a) => evaluateFarmingEligibilityForHeir(input, a, deathDate).eligible)
    .map((a) => a.heirId);
}

/**
 * 영농상속재산가액 산정에 실제 적용할 자격자 ID 목록 (PR5 — 명시 override 우선).
 *
 * 우선순위 (시행령 §16⑤ 본문 — 제3항 요건 갖춘 상속인이 받는 가액):
 *   1. heirAssessments 미입력(부록 A 미사용) → 폼-수준 명시 qualifiedHeirIds 그대로 (legacy)
 *   2. heirAssessments 입력 + qualifiedHeirIds 명시값 존재 → **명시값 우선(override)**
 *      (사용자가 자동도출과 다르게 지정 — §16③ 요건과 다를 수 있으므로 UI 경고 배지)
 *   3. heirAssessments 입력 + qualifiedHeirIds 미입력 → deriveQualifiedHeirIds(자동도출)
 */
export function resolveEffectiveQualifiedHeirIds(
  input: FarmingInheritanceInput,
  deathDate?: string,
): string[] | undefined {
  if (input.heirAssessments === undefined) return input.qualifiedHeirIds;
  if (input.qualifiedHeirIds !== undefined) return input.qualifiedHeirIds;
  return deriveQualifiedHeirIds(input, deathDate);
}

/**
 * 「전부 상속」 확인이 결과를 바꾸는가 — 확인한 것으로 쳐도 다른 요건이 미충족이면 칸을 보일 이유가 없다.
 * 화면(Step4)이 쓴다.
 */
export function farmingWholeReceiptConfirmApplies(
  farmingAssetValue: number,
  farming: FarmingInheritanceInput | undefined,
  estateItems: EstateItem[],
  deathDate: string | undefined,
  heirs: Heir[] | undefined,
): boolean {
  return (
    needsFarmingWholeReceiptConfirm(estateItems, farming?.type, deathDate, farmingAssetValue) &&
    calcFarmingDeduction(farmingAssetValue, farming, estateItems, deathDate, heirs, true).detail.eligible
  );
}

// ============================================================
// 영농상속공제 계산
// ============================================================

/**
 * 영농상속공제 (§18의3)
 * 농지·초지·산림지·어선·어업권·농업용 건축물·염전 + 법인 영농 주식, 최대 30억 (§18의3①)
 *
 * farming 미입력 시 legacy 호환 (evaluated=false, eligible=true 가정).
 */
export function calcFarmingDeduction(
  farmingAssetValue: number,
  farming?: FarmingInheritanceInput,
  estateItems?: EstateItem[],
  deathDate?: string,
  heirs?: Heir[],
  wholeReceiptConfirmed?: boolean,
): {
  deduction: number;
  breakdown: CalculationStep[];
  detail: FarmingDeductionDetail;
} {
  // 요건을 입력하지 않아도 2016.2.5. 전 「전부」 요건(수유자 수령 등)은 협의분할로 알 수 있다
  const untypedWhole =
    !farming && estateItems
      ? farmingWholeTransferCheck(estateItems, undefined, deathDate, heirs, undefined).reason
      : null;
  const baseResult: FarmingEligibilityResult = farming
    ? evaluateFarmingForDeduction(farming, deathDate, estateItems && { estateItems, heirs })
    : toResult(untypedWhole ? [untypedWhole] : [], deathDate);
  // 2016.2.5. 전 + 분류 자산의 평가액을 넘는 직접 입력액 — 「전부」 확인이 있어야 공제한다
  const unconfirmed =
    baseResult.eligible &&
    !wholeReceiptConfirmed &&
    !!estateItems &&
    needsFarmingWholeReceiptConfirm(estateItems, farming?.type, deathDate, farmingAssetValue);
  const evalResult = unconfirmed
    ? toResult([...baseResult.reasons, FARMING_WHOLE_RECEIPT_UNCONFIRMED_REASON], deathDate)
    : baseResult;
  const evaluated = farming !== undefined;
  const safeAssetValue = Math.max(0, farmingAssetValue);
  // G1: 상속개시 연도별 한도 (§18의3① + 부칙) — string 비교, deathDate undefined=현행 30억
  const limit = resolveFarmingDeductionLimit(deathDate);

  // 부록 A — heirAssessments 입력 시 자격자 N명 / 전체 M명 메타 계산
  //   직접 지정은 평가 목록 밖의 상속인도 고를 수 있어 「전체 M명」과 견주지 않는다
  const totalHeirCount =
    farming?.qualifiedHeirIds === undefined ? farming?.heirAssessments?.length : undefined;
  const qualifiedHeirCount =
    farming?.heirAssessments !== undefined
      ? (resolveEffectiveQualifiedHeirIds(farming, deathDate) ?? []).length // 직접 지정이 있으면 그 인원
      : undefined;

  // v4.1.1 D8/14지점 ⑦ — type="personal"일 때만 거주지 OR echo 생성 (corporate 트랙은 §16②2호 거주지 요건 없음)
  const residence =
    farming?.type === "personal" && estateItems
      ? (() => {
          // v4.1.1 PR-3 — adjacency resolver 자동 주입. Phase 1-C 매트릭스 데이터 주입 전까지
          // resolver는 빈 배열 반환 → adjacent_district 분기 비활성, within_30km로 fallback
          const r = checkFarmingResidenceCompliance(estateItems, farming, {
            adjacentSigunguCodes: getAdjacentSigunguCodes,
          });
          return {
            decedentMatchKind: r.decedentMatchKind,
            heirMatchKind: r.heirMatchKind,
            decedentAutoMet: r.decedentAutoMet,
            heirAutoMet: r.heirAutoMet,
            decedentMinDistanceKm: r.decedentMinDistanceKm,
            heirMinDistanceKm: r.heirMinDistanceKm,
            ...(r.decedentOutOfRange && { decedentOutOfRange: r.decedentOutOfRange }),
            ...(r.heirOutOfRange && { heirOutOfRange: r.heirOutOfRange }),
          };
        })()
      : undefined;

  // 자격 미충족 — 공제 0 + 사용자 입력값은 detail에 보존
  if (!evalResult.eligible) {
    return {
      deduction: 0,
      breakdown: [
        { label: "영농자산가액 (입력)", amount: safeAssetValue },
        {
          label: "영농상속공제 (자격 미충족)",
          amount: 0,
          lawRef: inheritanceDeductionArticles(deathDate).farming,
          note: evalResult.reasons.join(" / "),
        },
      ],
      detail: {
        eligible: false,
        evaluated,
        ineligibleReasons: evalResult.reasons,
        appliedAssetValue: safeAssetValue,
        cappedDeduction: 0,
        appliedLimit: limit,
        qualifiedHeirCount,
        totalHeirCount,
        residence,
      },
    };
  }

  if (safeAssetValue <= 0) {
    return {
      deduction: 0,
      breakdown: [],
      detail: {
        eligible: true,
        evaluated,
        ineligibleReasons: [],
        appliedAssetValue: 0,
        cappedDeduction: 0,
        appliedLimit: limit,
        qualifiedHeirCount,
        totalHeirCount,
        residence,
      },
    };
  }

  const capped = Math.min(safeAssetValue, limit);
  return {
    deduction: capped,
    breakdown: [
      { label: "영농자산가액", amount: safeAssetValue },
      {
        label: `영농상속공제 (한도 ${(limit / 100_000_000).toLocaleString("ko-KR")}억)`,
        amount: capped,
        lawRef: inheritanceDeductionArticles(deathDate).farming,
      },
    ],
    detail: {
      eligible: true,
      evaluated,
      ineligibleReasons: [],
      appliedAssetValue: safeAssetValue,
      cappedDeduction: capped,
      appliedLimit: limit,
      qualifiedHeirCount,
      totalHeirCount,
      residence,
    },
  };
}
