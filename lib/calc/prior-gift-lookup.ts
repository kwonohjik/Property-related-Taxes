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
 * 파일 구성(2026-12-10 분리): 상속세 모드 후보 추출 = `prior-gift-lookup-inheritance.ts`,
 *   두 모드 공용 이력 판별 헬퍼 = `prior-gift-lookup-record.ts`. 공개 경로는 이 파일(재export)이다.
 *
 * Design: docs/02-design/features/gift-tax-prior-gift-history-lookup.design.md
 * Plan:   docs/00-pm/gift-tax-prior-gift-history-lookup.plan.md
 */

import { resolveIsMinorDonee } from "@/lib/calc/gift-donee-minor";
import { isBefore, subYears } from "@/lib/tax-engine/utc-date";
import { isWithinSec47Window } from "@/lib/tax-engine/gift-prior-aggregation";
import { collectDroppedSubPriors } from "@/lib/tax-engine/gift-prior-aggregation";
import { isSameDonorGroup } from "@/lib/tax-engine/gift-prior-aggregation";
import type {
  DonorRelation,
  GiftDonorRelation,
  GiftPriorPropertyCategory,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { CalculationRecord } from "@/lib/storage/types";
import { toDoneeRelationFromGiftDonorRelation } from "@/lib/calc/prior-gift-deduction-perspective";
import { exclusionClause } from "@/lib/tax-engine/gift-special-exclusion-gate";
import { resolveRoundComputedTax } from "@/lib/calc/prior-gift-round-tax";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { roundMarriageBirthDeduction } from "@/lib/calc/prior-gift-lookup-inheritance";
import { roundMarriageBirthApplicableRow } from "@/lib/calc/gift-round-marriage-birth";
import { isValidDonor } from "@/lib/calc/prior-gift-lookup-record";
import { readSpecialHistory } from "@/lib/calc/prior-gift-lookup-record";
import { keepOutsideWindow } from "@/lib/calc/prior-gift-lookup-record";
import { makesGeneralRow } from "@/lib/calc/prior-gift-lookup-record";
import { resultBeforeSpecificCorpLimit } from "@/lib/calc/prior-gift-lookup-record";
import { hasSimultaneousGiftForms } from "@/lib/calc/prior-gift-lookup-record";
import { readHistoryProperty } from "@/lib/calc/prior-gift-lookup-record";
import { readFarmlandReduction } from "@/lib/calc/prior-gift-lookup-record";
import { hasStaleFarmlandPriorRow } from "@/lib/calc/prior-gift-lookup-record";
import { LEGACY_SPECIAL_HISTORY_MESSAGE } from "@/lib/calc/prior-gift-lookup-record";
import { readAggregationValue } from "@/lib/calc/prior-gift-lookup-record";
import { readDonorPaidTax } from "@/lib/calc/prior-gift-lookup-record";
import { hasLegacyGrossPriorRound } from "@/lib/calc/prior-gift-lookup-record";
import { hasLegacyUnpaidTaxPriorRound } from "@/lib/calc/prior-gift-lookup-record";
import { legacyFarmlandMessage } from "@/lib/calc/prior-gift-lookup-record";
import { LEGACY_UNPAID_TAX_PRIOR_ROUND_MESSAGE } from "@/lib/calc/prior-gift-lookup-record";
import { LEGACY_GROSS_PRIOR_ROUND_MESSAGE } from "@/lib/calc/prior-gift-lookup-record";
import { parseAmount } from "@/lib/calc/number-parse";

// 분리한 파일의 공개 이름 — 기존 import 경로(`@/lib/calc/prior-gift-lookup`)를 유지한다
export { LEGACY_SPECIAL_HISTORY_MESSAGE } from "@/lib/calc/prior-gift-lookup-record";
export { LEGACY_GROSS_PRIOR_ROUND_MESSAGE } from "@/lib/calc/prior-gift-lookup-record";
export { LEGACY_UNPAID_TAX_PRIOR_ROUND_MESSAGE } from "@/lib/calc/prior-gift-lookup-record";
export { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup-inheritance";
export { isOppositeParentOfDecedent } from "@/lib/calc/prior-gift-lookup-inheritance";
export type { DecedentGender } from "@/lib/calc/prior-gift-lookup-inheritance";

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
  /** result.grossGiftValue (증여재산가액 — 채무·비과세 차감 전, 카드 표시·일반 행 생성 조건) */
  grossGiftValue: number;
  /**
   * §47② 합산·§13 가산 가액 = 그 회차 증여세 과세가액 중 이번 회차분(증여재산가액 − 비과세·과세가액불산입 − 수증자 인수 채무,
   * 상증법 §47① — `readAggregationValue`). 일반 사전증여 행 giftAmount로 옮긴다(RO2612 남은 별건 2, 사용자 결정 K2-1).
   * 필수 — `?? grossGiftValue` 같은 기본값은 총액을 조용히 되살린다.
   */
  aggregationValue: number;
  /**
   * 증여자가 대신 낸 증여세(`readDonorPaidTax`). 재차증여라 함께 합산·가산한다(상증법 §36①·§47②·§13①) — 일반 행
   * 증여재산가액 = aggregationValue + 이 값(영리법인 행 제외). 없으면 비운다.
   */
  donorPaidTax?: number;
  /**
   * 상속 모드 — 조특법 §71로 감면받은 농지가액을 빼고 과세표준·산출세액을 남은 가액 비율로 나눈 한 회차 이력(사용자 결정 2027-01-01).
   * 일반 행 증여재산가액 = aggregationValue − excludedValue. roundTaxBase·roundComputedTax·수수료·혼인·출산 공제는 이미 나눈 값이다.
   */
  farmlandApportioned?: { excludedValue: number; reductionAmount: number; farmlandComputedTax: number; lawRef: string };
  /** result.finalTax — 그 회차 납부세액(신고세액공제 등 차감 뒤). 카드 표시 전용 — 기납부 증여세는 roundComputedTax */
  finalTax: number;
  /** result.taxBase = ⑤ (그 이력의 §47② 합산 과세표준) — 증여 모드 사전증여 행 giftTaxBase(§58② 분자 = 직전 합산 ⑤) */
  taxBase: number;
  /**
   * 상속 모드 후보만 — 그 회차 과세표준(§28② 「가산한 증여재산의 과세표준」, 서면4팀-916·조심2018서4769) = 합산 ⑤ − 앞 회차 몫.
   * 상속 모드 사전증여 행 giftTaxBase로 옮긴다. 산식·제외 규칙: `lib/calc/prior-gift-round-tax.ts`(RO2612 별건 3).
   * 일반 행을 만들지 않는 이력(기간 밖 특례 등)은 비운다.
   */
  roundTaxBase?: number;
  /**
   * 상속 모드 후보만 — 그 회차에 적용된 §53의2 혼인·출산 공제(result.deductionDetail.marriageBirthDeduction, 0이면 비움).
   * 상속 모드 사전증여 행 marriageBirthDeduction으로 옮겨, 과세표준은 그대로 두고 같은 수증자 다른 회차의 §53의2③ 1억 한도에서
   * 빼게 한다(2026-12-14 사전증여 리뷰 4번 별건 ②). 일반 행을 만들지 않는 이력은 비운다.
   */
  marriageBirthDeduction?: number;
  /**
   * 상속 모드 후보만 — 그 회차 감정평가수수료와, 행 과세표준을 구할 때 직전 ⑤에 이미 빠져 있던 직전 회차 수수료(0이면 비움).
   * 일반 행 giftAppraisalFee·giftPriorAppraisalFee로 옮겨 §24 3호·§53 한도 소비에서 증여재산공제와 구분한다.
   */
  appraisalFee?: number;
  priorAppraisalFee?: number;
  /**
   * 증여 모드 후보만 — 그 회차에 실제로 공제된 §53의2 혼인·출산 공제(별지 제10호서식 부표 3 ⑨ 재차감용, `roundMarriageBirthDeduction(result)`).
   * 증여일 2024.1.1. 이후 직계존속 일반 회차에서만 채운다 — 0도 명시한다(공란은 ⑧·⑫가 차단하므로 「공제 없음」을 0으로 옮긴다).
   * 상속 모드 후보·특례 행·그 밖의 회차는 비운다.
   */
  roundMarriageBirthDeduction?: number;
  /** result.computedTax = ⑦ — 특정법인 한도(상증법 §45의5②)가 걸린 이력은 한도 적용 전 금액 */
  computedTax: number;
  /** computedTax가 한도 적용 전 금액이라 그 이력의 산출세액과 다르다(카드 안내). 할증 ⑫는 한도 후(낸) 금액 그대로다 */
  beforeSpecificCorpLimit?: boolean;
  /**
   * 상속 모드 — 상속개시 전 5년 안의 특정법인 증여의제 이력. 법인이 받은 이익 가운데 증여의제이익을 뺀 금액도 상속재산에
   * 가산하는데(기획재정부 재산세제과-490, 2025.6.9.) 이력에는 그 금액이 없어 직접 입력하라고 알린다(카드 안내).
   */
  specificCorpRemainderNotice?: boolean;
  /**
   * 기납부 증여세로 옮길 「그 회차 증여세산출세액」(상증법 §28①·§58① 괄호) = ⑦ − 그 회차 §58 기납부세액공제(0 하한).
   * 상속 모드 부·모 혼합 이력은 합산 ⑦을 과세가액(순액 — 사용자 결정 K2-2)으로 안분한 피상속인 증여분(재산세과-1658·재산세과-81).
   * 산식·제외 규칙: `lib/calc/prior-gift-round-tax.ts`.
   */
  roundComputedTax: number;
  /**
   * 증여 모드 — 그 회차에 실제 적용된 §58 납부세액공제(⑦ − roundComputedTax). 사전증여 행 「그 회차 납부세액공제」(roundPriorTaxCredit —
   * 겹쳐 쌓이지 않는 합산의 재산세과-602 계산)로 옮긴다. 상속 모드·특례 이력은 비운다.
   */
  roundPriorTaxCredit?: number;
  /** 증여 모드 — 그 회차 증여세 과세가액(result.aggregatedGiftValue − 대납 가산). 사전증여 행 roundGiftTaxableValue로 옮긴다 */
  roundGiftTaxableValue?: number;
  /** 상속 모드 조부모 이력에 합산된 앞 회차가 있다 — 다른 조부모 증여가 섞였는지 관계 값으로 가릴 수 없다(카드 안내) */
  grandparentMixNotice?: boolean;
  /** 상속 모드 부·모 혼합 이력 — roundComputedTax를 과세가액(순액) 비율로 나눈 값이다(카드 안내) */
  parentMixApportioned?: boolean;
  /** 상속 모드 — 뒤의 다른 부모 증여 이력이 이 회차를 합산했다(재산세과-1658 사실관계 — 값 그대로, 카드 확인 필요 안내) */
  laterParentMixNotice?: boolean;
  /** result.additionalGenerationSkipSurcharge = ⑫ */
  additionalGenerationSkipSurcharge: number;
  /** inputData.isGenerationSkip */
  wasGenerationSkip: boolean;
  /** inputData.priorGifts.length > 0 — UI 배지용 메타 (앞 회차 이력도 각각 불러오라는 모드별 안내) */
  /**
   * 증여 모드 — 그 회차에 조특법 §71 감면세액이 있는 농지. reductionAmount = 감면세액, taxablePortion = 합산 가액 중
   * 감면받지 않은 부분 ㉯(농지가액 × 감면세액 ÷ 농지분 산출세액을 뺀 값 — 재재산-521, 전액 감면이면 0). 채무 있는 농지는 확인 필요.
   */
  farmland?: {
    reductionAmount: number;
    taxablePortion: number;
    /** 그 이력의 「10년 내 기사용 공제」 — 그 회차에 합산되지 않은 증여가 쓴 공제(사전증여 행 roundOtherUsedDeduction) */
    otherUsedDeduction: number;
  };
  /** 증여 모드 — 앞 감면 농지를 지금과 다른 합산 가액으로 계산해 저장한 이력(`hasStaleFarmlandPriorRow`) — 카드 안내 */
  staleFarmlandRound?: boolean;
  hasInnerPriorGifts: boolean;
  /**
   * 증여 모드만 — 그 이력 입력의 앞 회차 가운데 이번 합산기간 밖이라 목록에 없는 R-6 탈락 회차 전부의 증여일(엔진
   * `collectDroppedSubPriors` 그대로, 오름차순·같은 날 1번). 엔진은 그 행들이 priorGifts에 있어야 직전 ⑦에서 빼고(⑭ — 가장 최근 1건)
   * §58② 가산 과세표준의 직전 회차 공제를 역산하므로(법규과-2208 을설 — 탈락 행 전부) 직접 입력하라고 알린다(사용자 결정 2-2·K1).
   * 상속 모드는 비운다.
   */
  droppedSubPriorDates?: string[];
  /** 저장 시각 — 정렬 동률 시 사용 */
  createdAt: string;
  /** 자동 생성 title — 결과 화면 링크 라벨 */
  title: string;
  // 신고서 부표 1 표시 메타 (2026-05-20) — 자동 채움 prefill용
  /** 출처 EstateItem.category → PriorGift.propertyCategory 자동 prefill */
  propertyCategory?: GiftPriorPropertyCategory;
  /** 일반 재산·조특법 특례 재산의 평가기준코드 → PriorGift.valuationMethodCode */
  valuationMethodCode?: string;
  specialValuationMethodCode?: string;
  /** 출처 EstateItem.name → PriorGift.propertyName 자동 prefill */
  propertyName?: string;
  /** 상속 모드 — 재산 종류가 둘 이상이라 자산 종류를 비워 둔다(카드 안내 — 물납 요건·한도가 자산 종류를 읽는다) */
  mixedPropertyTypes?: boolean;
  /** 조특법 특례 이력(적격·새 형식)만 — 특례 행·일반 행 분리 정보. 없으면 종전 일반 행 1개 */
  special?: PriorGiftCandidateSpecial;
  /** inputData.simultaneousGiftForms가 있다 — 주 건 결과만 옮기고 추가 건(`resultData.simultaneousResults`)은 옮기지 않는다(UI 안내용) */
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
  /** 그 회차 특례분 과세표준 — 상속 엔진 자동 도출(가액 − 특례 공제)과 다를 때만(`prior-gift-lookup-record.ts` specialRoundTaxBase). 상속 모드 특례 행으로 옮긴다 */
  roundTaxBase?: number;
  /** 그 회차에 낸 특례세액 = result.specialStreamTax (앞 회차 기납부 특례세액 차감 후) */
  taxPaid: number;
  /** 그 이력 입력에 있던 같은 유형 앞 특례 행 수 — 특례는 모든 회차를 합산하므로 앞 회차 이력도 불러와야 한다(UI 안내용) */
  priorSpecialRowCount: number;
  /** 합산기간(증여 §47②·상속 10년) 밖 — 특례 행만 옮기고 일반 부분은 옮기지 않는다 */
  ordinaryOutsideWindow: boolean;
  /** 2023.1.1. 이후 가업승계 이력의 부모 가업 영위기간(완성된 햇수) — 특례 행 PriorGift.familyBusinessYears로 옮긴다. 비웠으면 없음 */
  familyBusinessYears?: number;
  /** 2016.1.1. 이후 창업자금 이력의 「10명 이상 신규 고용」이 켜져 있었으면 true — 특례 행 PriorGift.startupNewHiresAtLeast10으로 옮긴다 */
  startupNewHiresAtLeast10?: true;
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
  | "mixed_parent_rounds"
  /** 상속 모드 — 그 회차 과세표준을 이력 echo로 구할 수 없다(사망한 다른 증여자분·감면 농지 앞 회차가 섞인 합산, RO2612 별건 3) */
  | "round_tax_base_unresolved"
  /** 고치기 전 방식(앞 회차 부담부증여 이력을 총액으로 합산)으로 저장된 뒤 회차 이력(RO2612 남은 별건 2, 사용자 결정 K2-1) */
  | "legacy_gross_prior_round"
  | "legacy_unpaid_tax_prior_round"
  | "legacy_donor_paid_farmland"
  | "legacy_farmland_share"
  /** 상속 모드 — 이력의 증여자 관계(부·모)가 피상속인 성별과 반대라 피상속인의 증여일 수 없다(RO2612 별건 4) */
  | "not_decedent_parent"
  /** 상속 모드 — 조특법 §71로 증여세를 감면받은 농지가 들어 있다(전액·일부·다른 재산과 섞인 이력 모두, 상속세액공제 리뷰 N-04) */
  | "farmland_reduced";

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
 *   5. result.taxBase/computedTax/grossGiftValue/exemptAmount 누락 → warnings.result_missing
 *   6. priorDate >= current → warnings.future_date (sanity)
 *   7. §47② 합산기간 밖(엔진 isWithinSec47Window) → warnings.exceed_10y,
 *      10년 안이지만 1999.1.1. 전 증여분이라 5년이 지났으면 warnings.exceed_5y_pre1999
 *   8. 위 모두 통과 → candidates.push
 *
 * 정렬: giftDate desc → createdAt desc
 *
 * @param currentDonor 이번 증여자 — 창 경계 메타(droppedSubPriorDates)의 엔진 술어 인자. 엔진 R-6은 그 이력 행이 이번 합산에
 *   들어갈 때만 걸리므로 이력 증여자가 이번 증여자와 같은 관계 그룹일 때만 판정한다. 없으면 그 이력의 증여자로 판정한다.
 */
/** 이미 추가한 회차 — 대납액을 빼고 불러온 예전 행(2026-12-31 전)은 다시 불러오라고 알린다 */
function addedGiftRoundMessage(record: CalculationRecord, records: CalculationRecord[]): string {
  const base = "이미 사전증여 목록에 추가된 회차";
  const raw = record.resultData as Record<string, unknown> | undefined;
  const result = raw && typeof raw === "object" && "result" in raw ? (raw.result as Record<string, unknown>) : raw;
  const net = result && readAggregationValue(result);
  const paidTax = result ? readDonorPaidTax(result) : 0;
  const input = record.inputData as Record<string, unknown> | undefined;
  const giftDate = input?.giftDate;
  const legacyFarmland = input && result ? legacyFarmlandMessage(input, result, records) : undefined;
  if (legacyFarmland) return `${record.title}(증여일 ${giftDate}): ${base} — 추가해 둔 행을 삭제하고 다음을 따르세요. ${legacyFarmland.message}`;
  if (net === undefined || paidTax <= 0) return base;
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  return (
    `${record.title}(증여일 ${giftDate}): ${base} — 증여자가 대신 낸 증여세 ${won(paidTax)}도 가산합니다(상증법 §36①). ` +
    `가산할 금액은 ${won(net + paidTax)}입니다. 행의 증여재산가액이 이보다 작으면 행을 삭제하고 다시 불러오세요` +
    "(대신 낸 증여세를 별도 행으로 넣어 두었으면 그 행도 삭제하세요)"
  );
}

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
        message: addedGiftRoundMessage(record, records),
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
        message: `${record.title}: 증여자 관계 미입력`,
      });
      continue;
    }

    const aggregationValue = result ? readAggregationValue(result) : undefined;
    if (
      typeof result?.grossGiftValue !== "number" ||
      typeof result?.taxBase !== "number" ||
      typeof result?.computedTax !== "number" ||
      aggregationValue === undefined
    ) {
      warnings.push({
        calculationId: record.id,
        reason: "result_missing",
        message: `${record.title}: 계산 결과 일부 누락 (과세표준·산출세액·증여재산가액·공제액)`,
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

    if (makesGeneralRow(result, specialHistory, ordinaryOutsideWindow) && hasLegacyGrossPriorRound(input, records)) {
      warnings.push({
        calculationId: record.id,
        reason: "legacy_gross_prior_round",
        message: `${record.title}: ${LEGACY_GROSS_PRIOR_ROUND_MESSAGE}`,
      });
      continue;
    }

    if (makesGeneralRow(result, specialHistory, ordinaryOutsideWindow) && hasLegacyUnpaidTaxPriorRound(input, records)) {
      warnings.push({
        calculationId: record.id,
        reason: "legacy_unpaid_tax_prior_round",
        message: `${record.title}: ${LEGACY_UNPAID_TAX_PRIOR_ROUND_MESSAGE}`,
      });
      continue;
    }

    const legacyFarmland = legacyFarmlandMessage(input, result, records);
    if (legacyFarmland) {
      warnings.push({ calculationId: record.id, reason: legacyFarmland.reason, message: `${record.title}: ${legacyFarmland.message}` });
      continue;
    }

    const donorPaidTax = readDonorPaidTax(result);
    const beforeLimit = resultBeforeSpecificCorpLimit(result);
    const computedTax = beforeLimit.computedTax as number;
    const roundTax = resolveRoundComputedTax(
      input,
      beforeLimit,
      "gift",
      makesGeneralRow(result, specialHistory, ordinaryOutsideWindow),
      aggregationValue,
    );
    if (roundTax.kind === "excluded") {
      warnings.push({ calculationId: record.id, reason: roundTax.reason, message: `${record.title}: ${roundTax.message}` });
      continue;
    }

    const donorRelationRaw = input.donorRelation;
    // 직계존속 이력의 성년·미성년은 그 계산이 쓴 판정(주민등록번호 우선)으로 정한다 — 저장된 관계 값은 주민등록번호 입력을 따라가지 않는다
    const donorRelation: DonorRelation | undefined =
      donorRelationRaw === "lineal_ascendant_adult" || donorRelationRaw === "lineal_ascendant_minor"
        ? resolveIsMinorDonee({
            doneeResidentNumber: input.doneeResidentNumber as string | undefined,
            giftDate: inputGiftDate,
            isMinorDonee: donorRelationRaw === "lineal_ascendant_minor",
          })
          ? "lineal_ascendant_minor"
          : "lineal_ascendant_adult"
        : typeof donorRelationRaw === "string"
          ? (donorRelationRaw as DonorRelation)
          : undefined;

    const farmland = makesGeneralRow(result, specialHistory, ordinaryOutsideWindow)
      ? readFarmlandReduction(input, result, aggregationValue)
      : undefined;

    const priorGifts = input.priorGifts;
    const hasInnerPriorGifts = Array.isArray(priorGifts) && priorGifts.length > 0;
    const droppedSubPriors =
      hasInnerPriorGifts &&
      makesGeneralRow(result, specialHistory, ordinaryOutsideWindow) &&
      isSameDonorGroup(input.donor as GiftDonorRelation, currentDonor ?? (input.donor as GiftDonorRelation))
        ? collectDroppedSubPriors(
            priorGifts as PriorGift[],
            inputGiftDate,
            currentGiftDate,
            currentDonor ?? (input.donor as GiftDonorRelation),
          )
        : [];

    candidates.push({
      calculationId: record.id,
      giftDate: inputGiftDate,
      clientId: record.clientId,
      donor: input.donor as GiftDonorRelation,
      donorRelation,
      grossGiftValue: result.grossGiftValue as number,
      aggregationValue,
      finalTax: typeof result.finalTax === "number" ? result.finalTax : 0,
      taxBase: result.taxBase as number,
      computedTax,
      ...(computedTax !== result.computedTax ? { beforeSpecificCorpLimit: true } : {}),
      roundComputedTax: roundTax.roundComputedTax,
      ...(roundTax.roundPriorTaxCredit !== undefined ? { roundPriorTaxCredit: roundTax.roundPriorTaxCredit } : {}),
      // 행 가액(순액 + 대납액)과 같은 기준 — 합산 과세가액에는 §36 대납 재차증여 가산분이 들어 있다
      ...(roundTax.roundPriorTaxCredit !== undefined && typeof result.aggregatedGiftValue === "number"
        ? { roundGiftTaxableValue: result.aggregatedGiftValue }
        : {}),
      ...(donorPaidTax > 0 ? { donorPaidTax } : {}),
      ...(roundTax.grandparentMixNotice ? { grandparentMixNotice: true } : {}),
      additionalGenerationSkipSurcharge:
        typeof result.additionalGenerationSkipSurcharge === "number"
          ? result.additionalGenerationSkipSurcharge
          : 0,
      wasGenerationSkip: Boolean(input.isGenerationSkip),
      ...(makesGeneralRow(result, specialHistory, ordinaryOutsideWindow) &&
      roundMarriageBirthApplicableRow({ giftDate: inputGiftDate, donor: input.donor as GiftDonorRelation, specialTreatmentType: undefined })
        ? { roundMarriageBirthDeduction: roundMarriageBirthDeduction(result) }
        : {}),
      hasInnerPriorGifts,
      ...(farmland
        ? {
            farmland: {
              reductionAmount: farmland.reductionAmount,
              taxablePortion: aggregationValue - farmland.excludedValue,
              otherUsedDeduction: parseAmount(typeof input.priorUsedDeduction === "string" ? input.priorUsedDeduction : ""),
            },
          }
        : {}),
      ...(hasStaleFarmlandPriorRow(input, records) ? { staleFarmlandRound: true } : {}),
      ...(droppedSubPriors.length > 0
        ? { droppedSubPriorDates: [...new Set(droppedSubPriors.map((g) => g.giftDate))].sort() }
        : {}),
      createdAt: record.createdAt,
      title: record.title,
      ...readHistoryProperty(input, result),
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
 *     · `corporateGiftComputedTax` = 증여재산가액(grossGiftValue) 기준 앱 영리법인 자동식(`autoComputePriorGiftTax` — §53 공제 없이 가액 전체에
 *       §56 세율). 이력의 산출세액(⑦)은 가져오지 않는다 — 자연인 §53 공제·§47② 앞 회차 합산이 섞인 값이라 영리법인 기준과 어긋난다
 *       (사용자 결정 R-1, RO2612 별건 R: 상증법 §28① 「증여 당시의 그 증여재산에 대한 증여세산출세액」·재산세과-7 갑설 — 영리법인이 증여받을 때
 *       계산되는 산출세액·§53 「거주자가」)
 *     · 자연인 enum 필드(donor·doneeRelation)는 set 안 함
 *   - `forInheritance: true` — 상속세 사전증여. `doneeRelation`은 피상속인 관점이므로 뒤집는다.
 *   - 상속·증여 모두 미성년 직계존속 증여였으면 `doneeWasMinorAtGift`를 남긴다.
 *   - 옵션 없음 — 자연인 사전증여 (기존 동작 보존)
 */
export function candidateToPriorGift(
  c: PriorGiftCandidate,
  options: { asCorporate?: boolean; forInheritance?: boolean } = {},
): PriorGift {
  if (options.asCorporate) {
    // 순액(그 회차 과세가액 중 이번 회차분 = 총액 − 인수 채무·비과세) — 일반 행(아래)과 같다(RO2612 별건 S, 사용자 결정 S-1). ⑩a 산정도 같은 값을 쓴다.
    // 근거: 상증법 §47① 「증여세 과세가액 = 증여재산가액 − 수증자 인수 채무」·조심2016서3286(일반 행 결정 K2-1과 같은 구조 — 채무 인수분은 증여가
    // 아니라 유상 이전). 수증자가 영리법인인 경우에도 §47①이 적용되어 인수 채무를 뺀 금액이 증여세 과세가액이다 — 국세청 재산세과-285(2009.9.23.).
    // 확인 필요: 그 과세가액에서 파생되는 ⑩a 산출세액 상당액·§28② 한도 분자·§13① 가산액을 영리법인도 순액으로 본다는 직접 문언은 없다(과세가액에서 이어지는 해석).
    const giftAmount = c.aggregationValue;
    return {
      giftDate: c.giftDate,
      isHeir: false, // §13①2호 5년 cutoff 강제
      giftAmount,
      giftTaxPaid: 0, // §4의2③ 비과세 (영리법인은 법인세 처리)
      // §28② 한도 분자 fallback (corporateGiftComputedTax가 우선). 합산 ⑤·⑦ 그대로 — 상속 모드 자연인 행의 「그 회차 과세표준」
      // (roundTaxBase, RO2612 별건 3)은 여기에 쓰지 않는다: 자연인 증여세 이력을 영리법인 사전증여로 옮기는 경로의 의미 자체가
      // 확인 필요(별건)라 이번 범위 밖이다. 상속 모드에서 이 행의 가액을 고치면 편집기가 비운다(GiftRowEditor staleTaxBaseReset — RO2612 별건 N).
      // 자연인 증여세의 합산 ⑤(§53 공제 뒤 값)를 그대로 둔다 — 영리법인에는 §53 공제가 없어 엔진 입력에서는 쓰이지 않는다:
      // ④ 정제본 `applyCorporateGiftTaxBase`가 가액으로 바꾼다(RO2612 별건 Q — 고치지 않은 행·옛 저장분 포함, store 값은 불변).
      giftTaxBase: c.taxBase,
      beneficiaryType: "corporate",
      // §28① 증여세 산출세액 상당액 — 이 행의 가액(giftAmount, 순액)과 같은 값 기준 자동식(이력 ⑦ 아님, 사용자 결정 R-1). 이력이 공제 없이(비친족)
      // 계산됐고 채무·비과세가 없으면 이력 ⑦과 같은 값이다. 같은 영리법인 여러 건의 §47② 합산은 수증자(doneeId)를 지정하면 목록 갱신이 처리한다(재산상속46014-2182 · N-36, 2026-12-28 — 이력 행은 수증자 미지정이라
      // 여기서는 단건값). §28② 한도 분자는 직접 근거를 찾지 못했다(확인 필요 — 결정 문서 followupR).
      corporateGiftComputedTax: autoComputePriorGiftTax(giftAmount, undefined, c.giftDate),
      sourceCalculationId: c.calculationId,
      propertyCategory: c.propertyCategory,
      valuationMethodCode: c.valuationMethodCode,
      propertyName: c.propertyName,
      // donor / doneeRelation: 자연인 enum이므로 corporate 모드에서 미설정
      // doneeId: Heir.id 참조 필요 — 사용자가 별도 매핑 (Phase 2 후속에서 입력 UI 동반)
    };
  }
  // 과세표준이 가액까지 잘린 행은 가액 − 과세표준까지만(⑧ 「과세표준 + 수수료 > 가액」)
  const takesFee = options.forInheritance && c.roundTaxBase !== undefined;
  const giftAmount = c.aggregationValue + (c.donorPaidTax ?? 0) - (c.farmlandApportioned?.excludedValue ?? 0);
  const gap = takesFee ? giftAmount - c.roundTaxBase! : 0;
  const priorFee = takesFee ? Math.max(c.priorAppraisalFee ?? 0, -gap) : 0;
  const appraisalFee = takesFee ? Math.min(c.appraisalFee ?? 0, gap + priorFee) : 0;
  return {
    giftDate: c.giftDate,
    isHeir: true, // 상속세 모드 미사용 시 무영향 (default)
    // 그 회차 과세가액 중 이번 회차분(순액) — 엔진 §47② 합산(priorAggregatedValue)·상속 §13 가산이 그대로 쓴다(사용자 결정 K2-1).
    // 증여자가 대신 낸 증여세도 더한다 — 과세표준·산출세액에는 이미 들어 있다(세액공제 리뷰 N-30 · 증여 모드 2026-12-31)
    // 상속: 조특법 §71로 감면받은 농지가액은 뺀다(§71⑥)
    giftAmount,
    giftTaxPaid: c.roundComputedTax, // 그 회차 증여세산출세액(§28①·§58① 괄호) — 증여 모드는 표시만(§58은 computedTax ⑦)
    // 상속: 그 회차 과세표준(§28② 「가산한 증여재산의 과세표준」 — roundTaxBase) / 증여: 합산 ⑤(§58② 분자 = 직전 합산 과세표준)
    giftTaxBase: options.forInheritance && c.roundTaxBase !== undefined ? c.roundTaxBase : c.taxBase,
    doneeRelation:
      options.forInheritance && c.donorRelation
        ? toDoneeRelationFromGiftDonorRelation(c.donorRelation)
        : c.donorRelation,
    ...(c.donorRelation === "lineal_ascendant_minor" ? { doneeWasMinorAtGift: true } : {}),
    // 상속: 그 회차에 적용된 §53의2 — 과세표준(roundTaxBase)에 이미 반영. 같은 수증자 다른 회차 1억 한도에서 뺀다(별건 ②)
    ...(options.forInheritance && c.marriageBirthDeduction ? { marriageBirthDeduction: c.marriageBirthDeduction } : {}),
    ...(appraisalFee > 0 ? { giftAppraisalFee: appraisalFee } : {}),
    ...(priorFee !== 0 ? { giftPriorAppraisalFee: priorFee } : {}),
    // 증여: 그 회차에 실제로 공제된 §53의2 — 이번 증여의 증여재산공제에 다시 뺀다(부표 3 ⑨). 0도 채운다(공란은 ⑧·⑫ 차단)
    ...(!options.forInheritance && c.roundMarriageBirthDeduction !== undefined
      ? { roundMarriageBirthDeduction: c.roundMarriageBirthDeduction }
      : {}),
    donor: c.donor,
    // 증여: 조특법 §71 감면 농지 회차 — 감면 표시·감면세액(5년 1억 누계)·과세부분 ㉯(§47② 합산 가액, 전액 감면이면 0)
    ...(!options.forInheritance && c.farmland
      ? {
          farmlandReductionApplied: true,
          farmlandReductionAmount: c.farmland.reductionAmount,
          // 대신 낸 증여세는 농지가 아니라 현금이라 전부 과세부분
          farmlandTaxablePortion: c.farmland.taxablePortion + (c.donorPaidTax ?? 0),
          roundOtherUsedDeduction: c.farmland.otherUsedDeduction,
        }
      : {}),
    computedTax: c.computedTax, // ⑦
    // 증여: 그 회차 납부세액공제 — 겹쳐 쌓이지 않는 합산 ⑭ = Σ(⑦ − 이 값)(재산세과-602)에서만 엔진이 읽는다
    ...(!options.forInheritance && c.roundPriorTaxCredit !== undefined ? { roundPriorTaxCredit: c.roundPriorTaxCredit } : {}),
    // 증여: 그 회차 증여세 과세가액 — 탈락 회차 역산 공제가 한도보다 작을 때 ⑧·⑫가 빠진 더 이른 증여를 찾는 데 쓴다
    ...(!options.forInheritance && c.roundGiftTaxableValue !== undefined ? { roundGiftTaxableValue: c.roundGiftTaxableValue } : {}),
    additionalGenerationSkipSurcharge: c.additionalGenerationSkipSurcharge, // ⑫
    wasGenerationSkip: c.wasGenerationSkip,
    sourceCalculationId: c.calculationId,
    // 부표 1 표시 메타 (자동 prefill) — 사용자 수정 시 hasUserEditedFields가 sourceCalculationId 제거
    propertyCategory: c.propertyCategory,
    valuationMethodCode: c.valuationMethodCode,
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
 *     (조특법 §30의5⑩ — 특례 증여세액 공제). 산출세액·할증 칸은 비운다. 과세표준은 증여 모드는 비우고(특례 행에 쓰지 않음), 상속 모드는
 *     엔진 도출(가액 − 특례 공제)과 다를 때만 그 회차 값을 옮긴다(special.roundTaxBase — 세액공제 리뷰 N-38).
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
      marriageBirthDeduction: _mb, // §53의2는 일반 행 몫 — 특례 증여에는 없다
      roundMarriageBirthDeduction: _rmb, // 부표 3 ⑨ 재차감도 일반 행 몫
      roundPriorTaxCredit: _rptc, // 그 회차 §58 납부세액공제도 일반 스트림 몫
      roundGiftTaxableValue: _rgtv, // 그 회차 과세가액도 일반 스트림 몫
      giftAppraisalFee: _fee, // 감정평가수수료도 일반 스트림 몫(§24 3호는 특례 행을 보지 않는다)
      giftPriorAppraisalFee: _priorFee,
      farmlandReductionApplied: _fra, // §71 감면 농지는 일반 행 몫
      farmlandReductionAmount: _fram,
      farmlandTaxablePortion: _ftp,
      roundOtherUsedDeduction: _roud,
      ...common
    } = general;
    rows.push({
      ...common,
      giftAmount: s.currentValue,
      specialTreatmentType: s.type,
      valuationMethodCode: c.specialValuationMethodCode,
      ...(options.forInheritance && s.roundTaxBase !== undefined ? { giftTaxBase: s.roundTaxBase } : {}),
      ...(s.familyBusinessYears !== undefined ? { familyBusinessYears: s.familyBusinessYears } : {}),
      ...(s.startupNewHiresAtLeast10 ? { startupNewHiresAtLeast10: true } : {}),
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
