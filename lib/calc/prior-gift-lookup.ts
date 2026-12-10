/**
 * 증여세 사전증여 이력 조회·변환 — Mediator (UI ↔ Storage ↔ Engine helper)
 *
 * 책임:
 *   1. IndexedDB의 증여세 이력(CalculationRecord[])에서 §47 합산 후보를 추출
 *   2. 엔진 헬퍼(isSameDonorGroup)·§47② 합산기간(isWithinSec47Window)을 single source of truth로 재사용
 *   3. PriorGiftCandidate → PriorGift 변환
 *
 * 정책:
 *   - 후보 함수는 records 인자만 받음 (repository 호출 책임은 modal에 위임)
 *   - 손상 레코드는 warnings에 기록 후 silent skip (throw 금지)
 *   - inputData는 GiftTaxForm.FormState 그대로 직렬화된 형태 (priorGifts·donor·donorRelation 등)
 *   - 합산 회차(inputData.priorGifts.length > 0)는 포함 + hasInnerPriorGifts 메타 부착 — 앞 회차 이력도 각각 불러오라는 안내용
 *     (엔진은 회차마다 그 회차 증여재산가액만 더하고 ⑤·⑦은 가장 최근 회차 값을 써서 이중 합산되지 않는다, RO2612 별건 2)
 *   - 기납부 증여세로 옮길 값은 「그 회차 증여세산출세액」(`roundComputedTax` — 상증법 §28①·§58① 괄호, `prior-gift-round-tax.ts`).
 *     합산배제 증여재산이 섞인 이력·산출세액을 구할 수 없는 이력은 후보에서 빼고 사유를 남긴다(RO2612 별건 1).
 *   - 조특법 §30의5(창업자금)·§30의6(가업승계) 특례 이력은 엔진 echo로 특례 행·일반 행을 나눈다(`candidateToPriorGifts`,
 *     RO2612 별건 3) — 옛 형식(echo 없음)은 후보에서 빼고 사유를 남긴다.
 *
 * Design: docs/02-design/features/gift-tax-prior-gift-history-lookup.design.md
 * Plan:   docs/00-pm/gift-tax-prior-gift-history-lookup.plan.md
 */

import { isBefore, subYears } from "@/lib/tax-engine/utc-date";
import { isWithinSec47Window } from "@/lib/tax-engine/gift-prior-aggregation";
import { findDroppedSubPrior } from "@/lib/tax-engine/gift-prior-aggregation";
import { isSameDonorGroup } from "@/lib/tax-engine/gift-prior-aggregation";
import type {
  DonorRelation,
  GiftDonorRelation,
  GiftPriorPropertyCategory,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { CalculationRecord } from "@/lib/storage/types";
import { toDoneeRelationFromGiftDonorRelation } from "@/lib/calc/prior-gift-deduction-perspective";
import { filterSpecialPriors } from "@/lib/tax-engine/gift-special-stream";
import { exclusionClause } from "@/lib/tax-engine/gift-special-exclusion-gate";
import { resolveRoundComputedTax } from "@/lib/calc/prior-gift-round-tax";
import { isAggregatedByLaterOtherParent } from "@/lib/calc/prior-gift-round-tax";

// ============================================================
// 공개 타입
// ============================================================

export interface PriorGiftCandidate {
  /** Source 식별자 (record.id) — 선택 후 PriorGift.sourceCalculationId로 전달 */
  calculationId: string;
  /** ISO YYYY-MM-DD */
  giftDate: string;
  /** 의뢰인 ID (세무사 모드 — null = 본인) */
  clientId: string | null;
  /** §47 그룹 판정 키 (정보용 — 카드 라벨 표시) */
  donor: GiftDonorRelation;
  /** 당시 수증자-증여자 관계 (정보용) */
  donorRelation: DonorRelation | undefined;
  /** result.grossGiftValue (증여재산가액) */
  grossGiftValue: number;
  /** result.finalTax — 그 회차 납부세액(신고세액공제 등 차감 뒤). 카드 표시 전용 — 기납부 증여세는 roundComputedTax */
  finalTax: number;
  /** result.taxBase = ⑤ */
  taxBase: number;
  /** result.computedTax = ⑦ */
  computedTax: number;
  /**
   * 기납부 증여세로 옮길 「그 회차 증여세산출세액」(상증법 §28①·§58① 괄호) = ⑦ − 그 회차 §58 기납부세액공제(0 하한).
   * 상속 모드 부·모 혼합 이력은 합산 ⑦을 증여재산가액으로 안분한 피상속인 증여분(재산세과-1658·재산세과-81).
   * 산식·제외 규칙: `lib/calc/prior-gift-round-tax.ts`.
   */
  roundComputedTax: number;
  /** 상속 모드 조부모 이력에 합산된 앞 회차가 있다 — 다른 조부모 증여가 섞였는지 관계 값으로 가릴 수 없다(카드 안내) */
  grandparentMixNotice?: boolean;
  /** 상속 모드 부·모 혼합 이력 — roundComputedTax를 증여재산가액 비율로 나눈 값이다(카드 안내) */
  parentMixApportioned?: boolean;
  /** 상속 모드 — 뒤의 다른 부모 증여 이력이 이 회차를 합산했다(재산세과-1658 사실관계 — 값 그대로, 카드 확인 필요 안내) */
  laterParentMixNotice?: boolean;
  /** result.additionalGenerationSkipSurcharge = ⑫ */
  additionalGenerationSkipSurcharge: number;
  /** inputData.isGenerationSkip */
  wasGenerationSkip: boolean;
  /** inputData.priorGifts.length > 0 — UI 배지용 메타 (앞 회차 이력도 각각 불러오라는 모드별 안내) */
  hasInnerPriorGifts: boolean;
  /**
   * 증여 모드만 — 그 이력 입력의 앞 회차 가운데 이번 합산기간 밖이라 목록에 없는 R-6 탈락 회차의 증여일(엔진 `findDroppedSubPrior`
   * 그대로). 엔진은 그 행이 priorGifts에 있어야 직전 ⑦에서 빼므로 직접 입력하라고 알린다(사용자 결정 2-2). 상속 모드는 비운다.
   */
  droppedSubPriorDate?: string;
  /** 저장 시각 — 정렬 동률 시 사용 */
  createdAt: string;
  /** 자동 생성 title — 결과 화면 링크 라벨 */
  title: string;
  // 신고서 부표 1 표시 메타 (2026-05-20) — 자동 채움 prefill용
  /** 출처 EstateItem.category → PriorGift.propertyCategory 자동 prefill */
  propertyCategory?: GiftPriorPropertyCategory;
  /** 출처 EstateItem.name → PriorGift.propertyName 자동 prefill */
  propertyName?: string;
  /** 조특법 특례 이력(적격·새 형식)만 — 특례 행·일반 행 분리 정보. 없으면 종전 일반 행 1개 */
  special?: PriorGiftCandidateSpecial;
  /** inputData.simultaneousGiftForms가 있다 — 저장 결과는 주 건뿐이라 추가 건은 옮기지 않는다(UI 안내용) */
  hasSimultaneousGifts?: boolean;
}

/**
 * 특례 이력(조특법 §30의5 창업자금·§30의6 가업승계, 특례 성립)의 이번 회차 특례분.
 *
 * 엔진 echo 역산(자동 안분 아님): 특례 스트림 한도 안 과세가액(specialStreamEligibleValue) = min(신규 특례분 + Σ 같은 유형 앞 특례 행,
 * 한도)이고 한도 초과 신규분은 일반 스트림으로 갔다(gift-special-stream-by-type.ts). 그래서 이번 회차 특례 금액 =
 * max(0, 한도 안 과세가액 − Σ 그 이력 입력의 같은 유형 특례 행 giftAmount)이다.
 */
export interface PriorGiftCandidateSpecial {
  type: SpecialKind;
  /** 이번 회차 특례 금액 — 0이면 특례 행을 만들지 않는다 */
  currentValue: number;
  /** 그 회차에 낸 특례세액 = result.specialStreamTax (앞 회차 기납부 특례세액 차감 후) */
  taxPaid: number;
  /** 그 이력 입력에 있던 같은 유형 앞 특례 행 수 — 특례는 모든 회차를 합산하므로 앞 회차 이력도 불러와야 한다(UI 안내용) */
  priorSpecialRowCount: number;
  /** 합산기간(증여 §47②·상속 10년) 밖 — 특례 행만 옮기고 일반 부분은 옮기지 않는다 */
  ordinaryOutsideWindow: boolean;
}

type SpecialKind = "startup" | "family_business";

export type LookupWarningReason =
  | "donor_missing"
  | "result_missing"
  | "future_date"
  | "exceed_10y"
  | "exceed_5y_pre1999"
  | "excluded"
  | "different_client"
  | "legacy_special"
  | "special_outside_window"
  | "aggregation_excluded"
  | "mixed_parent_rounds";

export interface LookupWarning {
  calculationId: string;
  reason: LookupWarningReason;
  message: string;
}

export interface LookupResult {
  candidates: PriorGiftCandidate[];
  warnings: LookupWarning[];
}

// ============================================================
// 상수 — donor enum 가드용
// ============================================================

const VALID_DONORS: ReadonlyArray<GiftDonorRelation> = [
  "father",
  "mother",
  "grandparent",
  "spouse",
  "lineal_descendant",
  "sibling",
  "other_relative",
  "other",
];

function isValidDonor(v: unknown): v is GiftDonorRelation {
  return typeof v === "string" && VALID_DONORS.includes(v as GiftDonorRelation);
}

// ============================================================
// 조특법 특례 이력 판별 (RO2612 별건 3)
// ============================================================

/** 특례 이력 판별·역산이 읽는 결과 echo 키 — 결과 타입 키로 묶어 엔진에서 이름이 바뀌면 tsc가 잡는다 */
const SPECIAL_HISTORY_ECHO = {
  eligible: "specialTreatmentEligible",
  eligibleValue: "specialStreamEligibleValue",
  specialTax: "specialStreamTax",
  ordinaryTax: "ordinaryStreamTax",
} as const satisfies Record<string, keyof GiftTaxResult>;

/** 옛 형식 특례 이력 제외 사유 (사용자 결정 3-1) */
export const LEGACY_SPECIAL_HISTORY_MESSAGE =
  "옛 형식 특례 이력이라 특례 금액을 알 수 없습니다 — 직접 입력하거나 그 이력을 다시 계산해 저장한 뒤 불러오세요";

type SpecialHistory =
  | { kind: "none" }
  | { kind: "legacy" }
  | { kind: "special"; special: Omit<PriorGiftCandidateSpecial, "ordinaryOutsideWindow"> };

/**
 * 이력이 특례 이력인가.
 *   - 특례 미선택·불성립(specialTreatmentEligible === false — 특례 자산 전액을 일반 스트림으로 계산) → none(종전 일반 행 1개)
 *   - 특례 선택인데 적격 여부·한도 안 과세가액 echo가 없는 옛 저장분 → legacy(후보 제외)
 */
function readSpecialHistory(
  input: Record<string, unknown>,
  result: Record<string, unknown>,
): SpecialHistory {
  const type = input.specialTreatment;
  if (type !== "startup" && type !== "family_business") return { kind: "none" };
  const eligible = result[SPECIAL_HISTORY_ECHO.eligible];
  if (eligible === false) return { kind: "none" };
  const eligibleValue = result[SPECIAL_HISTORY_ECHO.eligibleValue];
  const specialTax = result[SPECIAL_HISTORY_ECHO.specialTax];
  const ordinaryTax = result[SPECIAL_HISTORY_ECHO.ordinaryTax];
  if (
    eligible !== true ||
    typeof eligibleValue !== "number" ||
    typeof specialTax !== "number" ||
    typeof ordinaryTax !== "number"
  ) {
    return { kind: "legacy" };
  }
  // 엔진과 같은 필터(filterSpecialPriors)로 같은 유형 앞 특례 행을 고른다 — ④는 priorGifts를 1:1로 넘긴다
  const innerPriors = Array.isArray(input.priorGifts) ? (input.priorGifts as PriorGift[]) : [];
  const sameType = filterSpecialPriors(innerPriors, type);
  const priorValue = sameType.reduce((s, p) => s + (typeof p.giftAmount === "number" ? p.giftAmount : 0), 0);
  return {
    kind: "special",
    special: {
      type,
      currentValue: Math.max(0, eligibleValue - priorValue),
      taxPaid: specialTax,
      priorSpecialRowCount: sameType.length,
    },
  };
}

/**
 * 합산기간 밖 이력을 특례 행으로 남길지 (사용자 결정 3-2). 특례 금액이 0이면 남기지 않는다.
 *   - 창업자금: 증여·상속 모두 기간 무관(조특법 §30의5① 후단 합산·§30의5⑨ 상속 가산·중복 배제 — 기간 문언 없음)
 *   - 가업승계: 상속만 기간 무관(§30의6⑤가 §30의5⑨ 준용). 증여 모드는 제외 목록에 사유를 남긴다.
 */
function keepOutsideWindow(sh: SpecialHistory, mode: "gift" | "inheritance"): boolean {
  if (sh.kind !== "special" || sh.special.currentValue <= 0) return false;
  return mode === "inheritance" || sh.special.type === "startup";
}

/** 이 이력이 일반(특례 아닌) 사전증여 행을 만드는가 — `candidateToPriorGifts`의 일반 행 조건과 같다(일반 부분 > 0·기간 안) */
function makesGeneralRow(
  result: Record<string, unknown>,
  sh: SpecialHistory,
  ordinaryOutsideWindow: boolean,
): boolean {
  return (result.grossGiftValue as number) > 0 && !(sh.kind === "special" && ordinaryOutsideWindow);
}

function hasSimultaneousGiftForms(input: Record<string, unknown>): boolean {
  return Array.isArray(input.simultaneousGiftForms) && input.simultaneousGiftForms.length > 0;
}

// ============================================================
// 후보 필터링
// ============================================================

/**
 * 증여세 이력에서 동일 수증자(=의뢰인) 사전증여 후보를 추출.
 *
 * 수증자 식별 모델 (단일 진실):
 *   - 일반 납세자 모드: 수증자 = 본인. records는 이미 userId 필터링됨 → currentClientId === null이면 record.clientId === null만 노출.
 *   - 세무사 모드: 수증자 = 의뢰인. currentClientId 매칭으로 의뢰인별 이력 격리.
 *
 * 알고리즘:
 *   1. taxType !== "gift" → silent skip
 *   2. excludeCalculationIds 포함 → warnings.excluded
 *   3. record.clientId !== currentClientId → warnings.different_client
 *   4. donor 누락 또는 비-enum → warnings.donor_missing
 *   5. result.taxBase/computedTax/grossGiftValue 누락 → warnings.result_missing
 *   6. priorDate >= current → warnings.future_date (sanity)
 *   7. §47② 합산기간 밖(엔진 isWithinSec47Window) → warnings.exceed_10y,
 *      10년 안이지만 1999.1.1. 전 증여분이라 5년이 지났으면 warnings.exceed_5y_pre1999
 *   8. 위 모두 통과 → candidates.push
 *
 * 정렬: giftDate desc → createdAt desc
 *
 * @param currentDonor 이번 증여자 — 창 경계 메타(droppedSubPriorDate)의 엔진 술어 인자. 엔진 R-6은 그 이력 행이 이번 합산에
 *   들어갈 때만 걸리므로 이력 증여자가 이번 증여자와 같은 관계 그룹일 때만 판정한다. 없으면 그 이력의 증여자로 판정한다.
 */
export function filterPriorGiftCandidates(
  records: CalculationRecord[],
  currentGiftDate: string,
  currentClientId: string | null,
  excludeCalculationIds: ReadonlyArray<string>,
  currentDonor?: GiftDonorRelation,
): LookupResult {
  const current = new Date(currentGiftDate);
  const candidates: PriorGiftCandidate[] = [];
  const warnings: LookupWarning[] = [];
  const excludeSet = new Set(excludeCalculationIds);

  for (const record of records) {
    if (record.taxType !== "gift") continue; // 다른 세목 — silent

    if (excludeSet.has(record.id)) {
      warnings.push({
        calculationId: record.id,
        reason: "excluded",
        message: "이미 사전증여 목록에 추가된 회차",
      });
      continue;
    }

    // 수증자(=의뢰인) 격리 — clientId 정확 일치
    if (record.clientId !== currentClientId) {
      warnings.push({
        calculationId: record.id,
        reason: "different_client",
        message: `${record.title}: 다른 의뢰인의 이력 — 격리됨`,
      });
      continue;
    }

    const input = record.inputData as Record<string, unknown> | undefined;
    const rawResult = record.resultData as Record<string, unknown> | undefined;
    const result =
      rawResult && typeof rawResult === "object" && "result" in rawResult
        ? (rawResult.result as Record<string, unknown>)
        : rawResult;

    if (!isValidDonor(input?.donor)) {
      warnings.push({
        calculationId: record.id,
        reason: "donor_missing",
        message: `${record.title}: 증여자 관계(donor) 미입력`,
      });
      continue;
    }

    if (
      typeof result?.grossGiftValue !== "number" ||
      typeof result?.taxBase !== "number" ||
      typeof result?.computedTax !== "number"
    ) {
      warnings.push({
        calculationId: record.id,
        reason: "result_missing",
        message: `${record.title}: 계산 결과 누락 (taxBase/computedTax/grossGiftValue)`,
      });
      continue;
    }

    const inputGiftDate = input?.giftDate;
    if (typeof inputGiftDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(inputGiftDate)) {
      warnings.push({
        calculationId: record.id,
        reason: "result_missing",
        message: `${record.title}: 증여일 형식 오류`,
      });
      continue;
    }

    const priorDate = new Date(inputGiftDate);
    if (priorDate >= current) {
      warnings.push({
        calculationId: record.id,
        reason: "future_date",
        message: `${record.title}: 증여일이 현재 증여일 이후 (${inputGiftDate})`,
      });
      continue;
    }

    const specialHistory = readSpecialHistory(input, result);
    if (specialHistory.kind === "legacy") {
      warnings.push({
        calculationId: record.id,
        reason: "legacy_special",
        message: `${record.title}: ${LEGACY_SPECIAL_HISTORY_MESSAGE}`,
      });
      continue;
    }

    const ordinaryOutsideWindow = !isWithinSec47Window(inputGiftDate, current);
    if (ordinaryOutsideWindow && !keepOutsideWindow(specialHistory, "gift")) {
      if (specialHistory.kind === "special" && specialHistory.special.currentValue > 0) {
        // 기간 밖 가업승계 특례 — 이번 증여가 창업자금 특례면 중복 배제 판정(기간 무관)에만 필요하다(사용자 결정 3-2)
        warnings.push({
          calculationId: record.id,
          reason: "special_outside_window",
          message:
            `${record.title}: 기간 밖 가업승계 특례 (${inputGiftDate}) — 이번 증여가 창업자금 특례면 중복 배제 판정을 위해 ` +
            `직접 입력하세요(${exclusionClause("family_business", currentGiftDate)} 중복 배제)`,
        });
        continue;
      }
      const overTenYears = isBefore(priorDate, subYears(current, 10));
      warnings.push({
        calculationId: record.id,
        reason: overTenYears ? "exceed_10y" : "exceed_5y_pre1999",
        message: overTenYears
          ? `${record.title}: 10년 초과 (${inputGiftDate})`
          : `${record.title}: 1999.1.1. 전 증여분 — 합산기간 5년 초과 (${inputGiftDate})`,
      });
      continue;
    }

    const roundTax = resolveRoundComputedTax(input, result, "gift", makesGeneralRow(result, specialHistory, ordinaryOutsideWindow));
    if (roundTax.kind === "excluded") {
      warnings.push({ calculationId: record.id, reason: roundTax.reason, message: `${record.title}: ${roundTax.message}` });
      continue;
    }

    const donorRelationRaw = input.donorRelation;
    const donorRelation: DonorRelation | undefined =
      typeof donorRelationRaw === "string"
        ? (donorRelationRaw as DonorRelation)
        : undefined;

    const priorGifts = input.priorGifts;
    const hasInnerPriorGifts = Array.isArray(priorGifts) && priorGifts.length > 0;
    const droppedSubPrior =
      hasInnerPriorGifts &&
      makesGeneralRow(result, specialHistory, ordinaryOutsideWindow) &&
      isSameDonorGroup(input.donor as GiftDonorRelation, currentDonor ?? (input.donor as GiftDonorRelation))
        ? findDroppedSubPrior(
            priorGifts as PriorGift[],
            inputGiftDate,
            currentGiftDate,
            currentDonor ?? (input.donor as GiftDonorRelation),
          )
        : undefined;

    // 부표 1 표시 메타 prefill — 출처 EstateItem 첫 항목 활용
    // input.giftItems가 GiftTaxForm FormState 구조이면 직접, 그 외 fallback
    const giftItems = Array.isArray(input.giftItems) ? input.giftItems : [];
    const stockItems = Array.isArray(input.stockItems) ? input.stockItems : [];
    const firstItem =
      (giftItems[0] as { category?: string; name?: string } | undefined) ??
      (stockItems[0] as { category?: string; name?: string } | undefined);
    const VALID_CATEGORIES: GiftPriorPropertyCategory[] = [
      "cash", "real_estate_land", "real_estate_apartment", "real_estate_building",
      "listed_stock", "unlisted_stock", "financial", "deposit", "other",
    ];
    const prefilledCategory =
      firstItem?.category && VALID_CATEGORIES.includes(firstItem.category as GiftPriorPropertyCategory)
        ? (firstItem.category as GiftPriorPropertyCategory)
        : undefined;
    const prefilledName =
      typeof firstItem?.name === "string" && firstItem.name.trim()
        ? firstItem.name.trim()
        : undefined;

    candidates.push({
      calculationId: record.id,
      giftDate: inputGiftDate,
      clientId: record.clientId,
      donor: input.donor as GiftDonorRelation,
      donorRelation,
      grossGiftValue: result.grossGiftValue as number,
      finalTax: typeof result.finalTax === "number" ? result.finalTax : 0,
      taxBase: result.taxBase as number,
      computedTax: result.computedTax as number,
      roundComputedTax: roundTax.roundComputedTax,
      ...(roundTax.grandparentMixNotice ? { grandparentMixNotice: true } : {}),
      additionalGenerationSkipSurcharge:
        typeof result.additionalGenerationSkipSurcharge === "number"
          ? result.additionalGenerationSkipSurcharge
          : 0,
      wasGenerationSkip: Boolean(input.isGenerationSkip),
      hasInnerPriorGifts,
      ...(droppedSubPrior ? { droppedSubPriorDate: droppedSubPrior.giftDate } : {}),
      createdAt: record.createdAt,
      title: record.title,
      propertyCategory: prefilledCategory,
      propertyName: prefilledName,
      ...(specialHistory.kind === "special"
        ? { special: { ...specialHistory.special, ordinaryOutsideWindow } }
        : {}),
      ...(hasSimultaneousGiftForms(input) ? { hasSimultaneousGifts: true } : {}),
    });
  }

  // 정렬: giftDate desc (최근 우선), 동률 시 createdAt desc
  candidates.sort((a, b) => {
    if (a.giftDate !== b.giftDate) return b.giftDate.localeCompare(a.giftDate);
    return b.createdAt.localeCompare(a.createdAt);
  });

  return { candidates, warnings };
}

// ============================================================
// 후보 → PriorGift 변환
// ============================================================

/**
 * PriorGiftCandidate 를 GiftTaxForm.FormState.priorGifts 에 append 가능한 PriorGift 로 변환.
 *
 * 자동 채움 9필드 + sourceCalculationId 메타 1.
 * 추론 불가 필드(doneeId/beneficiaryType)는 옵션 파라미터로 처리.
 *
 * @param c 후보 데이터 (저장된 증여세 이력에서 추출)
 * @param options 변환 옵션:
 *   - `asCorporate: true` — 영리법인 사전증여로 변환 (§13①2호 + §3의2②)
 *     · `isHeir=false` 강제 (5년 cutoff 활성)
 *     · `giftTaxPaid=0` 강제 (§4의2③ 비과세, §28 공제 중복 방지)
 *     · `beneficiaryType="corporate"` set
 *     · `corporateGiftComputedTax = c.computedTax` 매핑 (§3의2② 한도 분자)
 *     · 자연인 enum 필드(donor·doneeRelation)는 set 안 함
 *   - `forInheritance: true` — 상속세 사전증여. `doneeRelation`은 피상속인 관점이므로 뒤집고,
 *     미성년 직계존속 증여였으면 `doneeWasMinorAtGift`를 남긴다.
 *   - 옵션 없음 — 자연인 사전증여 (기존 동작 보존)
 */
export function candidateToPriorGift(
  c: PriorGiftCandidate,
  options: { asCorporate?: boolean; forInheritance?: boolean } = {},
): PriorGift {
  if (options.asCorporate) {
    return {
      giftDate: c.giftDate,
      isHeir: false, // §13①2호 5년 cutoff 강제
      giftAmount: c.grossGiftValue,
      giftTaxPaid: 0, // §4의2③ 비과세 (영리법인은 법인세 처리)
      giftTaxBase: c.taxBase, // §28② 한도 분자 fallback (corporateGiftComputedTax가 우선)
      beneficiaryType: "corporate",
      corporateGiftComputedTax: c.computedTax, // §28 증여세 산출세액 상당액
      sourceCalculationId: c.calculationId,
      propertyCategory: c.propertyCategory,
      propertyName: c.propertyName,
      // donor / doneeRelation: 자연인 enum이므로 corporate 모드에서 미설정
      // doneeId: Heir.id 참조 필요 — 사용자가 별도 매핑 (Phase 2 후속에서 입력 UI 동반)
    };
  }
  return {
    giftDate: c.giftDate,
    isHeir: true, // 상속세 모드 미사용 시 무영향 (default)
    giftAmount: c.grossGiftValue,
    giftTaxPaid: c.roundComputedTax, // 그 회차 증여세산출세액(§28①·§58① 괄호) — 증여 모드는 표시만(§58은 computedTax ⑦)
    giftTaxBase: c.taxBase, // ⑤
    doneeRelation:
      options.forInheritance && c.donorRelation
        ? toDoneeRelationFromGiftDonorRelation(c.donorRelation)
        : c.donorRelation,
    ...(options.forInheritance && c.donorRelation === "lineal_ascendant_minor"
      ? { doneeWasMinorAtGift: true }
      : {}),
    donor: c.donor,
    computedTax: c.computedTax, // ⑦
    additionalGenerationSkipSurcharge: c.additionalGenerationSkipSurcharge, // ⑫
    wasGenerationSkip: c.wasGenerationSkip,
    sourceCalculationId: c.calculationId,
    // 부표 1 표시 메타 (자동 prefill) — 사용자 수정 시 hasUserEditedFields가 sourceCalculationId 제거
    propertyCategory: c.propertyCategory,
    propertyName: c.propertyName,
    // propertyLocation은 EstateItem에 소재지 필드가 없어 자동 prefill 불가 — 사용자 명시 입력
    // doneeId / beneficiaryType / corporateGiftComputedTax: 이력 추론 불가 → 미설정
  };
}

/**
 * 후보 → 사전증여 행 1~2개 (RO2612 별건 3). 특례 이력이 아니면 `candidateToPriorGift` 1개(종전).
 *
 * 특례 이력:
 *   - 특례 행(특례 금액 > 0일 때만 — 0원 특례 행이 중복 배제 게이트를 오발동시키지 않게): giftAmount = 이번 회차 특례 금액,
 *     specialTreatmentType. 증여 모드는 priorSpecialTaxPaid = 특례세액·giftTaxPaid 0, 상속 모드는 giftTaxPaid = 특례세액
 *     (조특법 §30의5⑩ — 특례 증여세액 공제). 과세표준·산출세액·할증 칸은 비운다(상속은 특례 공제로 도출, 증여는 특례 행에 쓰지 않음).
 *     doneeId는 비운다(이력에 상속인 식별자가 없다 — ⑧이 수증자 선택을 요구한다).
 *   - 일반 행(일반 부분이 있고 합산기간 안일 때): `candidateToPriorGift` 그대로 — 기납부 증여세 = 그 회차 일반 스트림 산출세액
 *     (roundComputedTax: 2-스트림 이력의 computedTax·creditDetail은 일반 스트림 값. 결정세액 ordinaryStreamTax는 신고세액공제 차감 뒤라 쓰지 않는다).
 *   - 두 행 모두 없으면(특례 금액 0·일반 부분 0) 일반 행 1개를 남긴다.
 * asCorporate는 특례 이력에 쓰지 않는다(영리법인은 §30의5①·§30의6①의 거주자가 아님 — 모달이 버튼을 숨긴다).
 */
export function candidateToPriorGifts(
  c: PriorGiftCandidate,
  options: { asCorporate?: boolean; forInheritance?: boolean } = {},
): PriorGift[] {
  const s = c.special;
  if (!s || options.asCorporate) return [candidateToPriorGift(c, options)];
  const general = candidateToPriorGift(c, { forInheritance: options.forInheritance });
  const rows: PriorGift[] = [];
  if (s.currentValue > 0) {
    const {
      giftTaxBase: _base,
      computedTax: _computed,
      additionalGenerationSkipSurcharge: _surcharge,
      wasGenerationSkip: _skip,
      ...common
    } = general;
    rows.push({
      ...common,
      giftAmount: s.currentValue,
      specialTreatmentType: s.type,
      ...(options.forInheritance
        ? { giftTaxPaid: s.taxPaid }
        : { giftTaxPaid: 0, priorSpecialTaxPaid: s.taxPaid }),
    });
  }
  if (!s.ordinaryOutsideWindow && (c.grossGiftValue > 0 || rows.length === 0)) {
    rows.push(general);
  }
  return rows;
}

// ============================================================
// PR 1 (2026-05-22) — 상속세 모드 후보 추출 (옵션 B 전수 조회)
// ============================================================

/**
 * 상속세 모드 — 피상속인 전수 조회 (계획서 1 v2 옵션 B 단일 채택).
 *
 * 증여세 모드의 `filterPriorGiftCandidates` 와 달리:
 *   - donor §47 동일인 그룹 매칭 미적용 (모든 증여자 후보 노출)
 *   - clientId 격리 미적용 (currentClientId=null → 본인 record만 자연 노출)
 *   - cutoff 기준: 상속개시일 (deathDate) 기준 10년 (실제 cutoff는 isHeir에 따라
 *     5년/10년 결정되지만, 모달은 사용자가 선택 후 수동 매핑이므로 최대 10년 폭으로 검색)
 *
 * @param records IndexedDB 에서 로드한 증여세 이력
 * @param deathDate 상속개시일 ISO YYYY-MM-DD
 * @param excludeCalculationIds 이미 추가된 calculationId
 */
export function filterInheritancePriorGiftCandidates(
  records: CalculationRecord[],
  deathDate: string,
  excludeCalculationIds: ReadonlyArray<string>,
): LookupResult {
  const current = new Date(deathDate);
  const candidates: PriorGiftCandidate[] = [];
  const warnings: LookupWarning[] = [];
  const excludeSet = new Set(excludeCalculationIds);

  for (const record of records) {
    if (record.taxType !== "gift") continue;

    if (excludeSet.has(record.id)) {
      warnings.push({
        calculationId: record.id,
        reason: "excluded",
        message: "이미 사전증여 목록에 추가된 회차",
      });
      continue;
    }

    const input = record.inputData as Record<string, unknown> | undefined;
    const rawResult = record.resultData as Record<string, unknown> | undefined;
    const result =
      rawResult && typeof rawResult === "object" && "result" in rawResult
        ? (rawResult.result as Record<string, unknown>)
        : rawResult;

    if (!isValidDonor(input?.donor)) {
      warnings.push({
        calculationId: record.id,
        reason: "donor_missing",
        message: `${record.title}: 증여자 관계(donor) 미입력`,
      });
      continue;
    }

    if (
      typeof result?.grossGiftValue !== "number" ||
      typeof result?.taxBase !== "number" ||
      typeof result?.computedTax !== "number"
    ) {
      warnings.push({
        calculationId: record.id,
        reason: "result_missing",
        message: `${record.title}: 계산 결과 누락`,
      });
      continue;
    }

    const inputGiftDate = input?.giftDate;
    if (typeof inputGiftDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(inputGiftDate)) {
      warnings.push({
        calculationId: record.id,
        reason: "result_missing",
        message: `${record.title}: 증여일 형식 오류`,
      });
      continue;
    }

    const priorDate = new Date(inputGiftDate);
    if (priorDate >= current) {
      warnings.push({
        calculationId: record.id,
        reason: "future_date",
        message: `${record.title}: 증여일이 상속개시일 이후 (${inputGiftDate})`,
      });
      continue;
    }

    const specialHistory = readSpecialHistory(input, result);
    if (specialHistory.kind === "legacy") {
      warnings.push({
        calculationId: record.id,
        reason: "legacy_special",
        message: `${record.title}: ${LEGACY_SPECIAL_HISTORY_MESSAGE}`,
      });
      continue;
    }

    const ordinaryOutsideWindow = isBefore(priorDate, subYears(current, 10));
    if (ordinaryOutsideWindow && !keepOutsideWindow(specialHistory, "inheritance")) {
      warnings.push({
        calculationId: record.id,
        reason: "exceed_10y",
        message: `${record.title}: 10년 초과 (${inputGiftDate})`,
      });
      continue;
    }

    const generalRow = makesGeneralRow(result, specialHistory, ordinaryOutsideWindow);
    const roundTax = resolveRoundComputedTax(input, result, "inheritance", generalRow);
    if (roundTax.kind === "excluded") {
      warnings.push({ calculationId: record.id, reason: roundTax.reason, message: `${record.title}: ${roundTax.message}` });
      continue;
    }

    const donorRelationRaw = input.donorRelation;
    const donorRelation: DonorRelation | undefined =
      typeof donorRelationRaw === "string"
        ? (donorRelationRaw as DonorRelation)
        : undefined;

    const priorGifts = input.priorGifts;
    const hasInnerPriorGifts = Array.isArray(priorGifts) && priorGifts.length > 0;

    candidates.push({
      calculationId: record.id,
      giftDate: inputGiftDate,
      clientId: record.clientId,
      donor: input.donor as GiftDonorRelation,
      donorRelation,
      grossGiftValue: result.grossGiftValue as number,
      finalTax: typeof result.finalTax === "number" ? result.finalTax : 0,
      taxBase: result.taxBase as number,
      computedTax: result.computedTax as number,
      roundComputedTax: roundTax.roundComputedTax,
      ...(roundTax.grandparentMixNotice ? { grandparentMixNotice: true } : {}),
      ...(roundTax.parentMixApportioned ? { parentMixApportioned: true } : {}),
      ...(generalRow && isAggregatedByLaterOtherParent(record, records, result.grossGiftValue as number) ? { laterParentMixNotice: true } : {}),
      additionalGenerationSkipSurcharge:
        typeof result.additionalGenerationSkipSurcharge === "number"
          ? result.additionalGenerationSkipSurcharge
          : 0,
      wasGenerationSkip: Boolean(input.isGenerationSkip),
      hasInnerPriorGifts,
      createdAt: record.createdAt,
      title: record.title,
      ...(specialHistory.kind === "special"
        ? { special: { ...specialHistory.special, ordinaryOutsideWindow } }
        : {}),
      ...(hasSimultaneousGiftForms(input) ? { hasSimultaneousGifts: true } : {}),
    });
  }

  candidates.sort((a, b) => {
    if (a.giftDate !== b.giftDate) return b.giftDate.localeCompare(a.giftDate);
    return b.createdAt.localeCompare(a.createdAt);
  });

  return { candidates, warnings };
}
