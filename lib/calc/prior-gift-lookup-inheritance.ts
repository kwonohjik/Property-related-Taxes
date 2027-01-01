/**
 * 사전증여 이력 조회 — 상속세 모드 후보 추출 (`prior-gift-lookup.ts`에서 분리, 2026-12-10)
 *
 * 공개 경로는 그대로 `@/lib/calc/prior-gift-lookup`(재export)이다.
 */

import { isBefore, subYears } from "@/lib/tax-engine/utc-date";
import type {
  DonorRelation,
  GiftDonorRelation,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { CalculationRecord } from "@/lib/storage/types";
import { farmlandInheritanceExclusionLawRef } from "@/lib/tax-engine/gift-prior-aggregation";
import { resolveRoundComputedTax } from "@/lib/calc/prior-gift-round-tax";
import { isAggregatedByLaterOtherParent } from "@/lib/calc/prior-gift-round-tax";
import { innerPriorRows } from "@/lib/calc/prior-gift-round-tax";
import type { PriorRoundBasis } from "@/lib/calc/prior-gift-round-tax";
import { isValidDonor } from "@/lib/calc/prior-gift-lookup-record";
import { readSpecialHistory } from "@/lib/calc/prior-gift-lookup-record";
import { keepOutsideWindow } from "@/lib/calc/prior-gift-lookup-record";
import { makesGeneralRow } from "@/lib/calc/prior-gift-lookup-record";
import { hasSimultaneousGiftForms } from "@/lib/calc/prior-gift-lookup-record";
import { readHistoryProperty } from "@/lib/calc/prior-gift-lookup-record";
import { hasMixedPropertyTypes } from "@/lib/calc/prior-gift-lookup-record";
import { hasSpecificCorpDeemedGift } from "@/lib/calc/prior-gift-lookup-record";
import { resultBeforeSpecificCorpLimit } from "@/lib/calc/prior-gift-lookup-record";
import { LEGACY_SPECIAL_HISTORY_MESSAGE } from "@/lib/calc/prior-gift-lookup-record";
import { readAggregationValue } from "@/lib/calc/prior-gift-lookup-record";
import { readDonorPaidTax } from "@/lib/calc/prior-gift-lookup-record";
import { readFarmlandReduction } from "@/lib/calc/prior-gift-lookup-record";
import { hasLegacyGrossPriorRound } from "@/lib/calc/prior-gift-lookup-record";
import { hasLegacyUnpaidTaxPriorRound } from "@/lib/calc/prior-gift-lookup-record";
import { hasSeparatePaidTaxRow } from "@/lib/calc/prior-gift-lookup-record";
import { legacyFarmlandMessage } from "@/lib/calc/prior-gift-lookup-record";
import { withoutReducedFarmlandItems } from "@/lib/calc/prior-gift-lookup-record";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { historyPriorRows } from "@/lib/calc/prior-gift-round-tax";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import { LEGACY_UNPAID_TAX_PRIOR_ROUND_MESSAGE } from "@/lib/calc/prior-gift-lookup-record";
import { LEGACY_GROSS_PRIOR_ROUND_MESSAGE } from "@/lib/calc/prior-gift-lookup-record";
import type { LookupResult } from "@/lib/calc/prior-gift-lookup";
import type { LookupWarning } from "@/lib/calc/prior-gift-lookup";
import type { PriorGiftCandidate } from "@/lib/calc/prior-gift-lookup";

/** 피상속인 성별 — 피상속인 주민등록번호에서 `parseResidentNumber`로 도출한다(새 입력 칸 없음). */
export type DecedentGender = "male" | "female";

/**
 * 이력의 증여자 관계가 피상속인과 반대 성별의 부모인가(RO2612 별건 4, 사용자 결정 4-1).
 *
 * 상증법 §13①은 「피상속인이」 증여한 재산만 가산한다. donor는 수증자 기준 관계라 부 = 남성 증여자, 모 = 여성 증여자다.
 * 그래서 남성 피상속인 ↔ 모 이력, 여성 피상속인 ↔ 부 이력은 피상속인의 증여일 수 없다 → true.
 * 성별이 같다고 피상속인이라는 뜻은 아니다(다른 사람의 부일 수 있다). 조부모·배우자·형제자매·기타는 관계 값만으로
 * 판정할 수 없고, 성별을 모르면(undefined) 판정하지 않는다 → false(거르지 않음).
 */
export function isOppositeParentOfDecedent(
  donor: GiftDonorRelation | undefined,
  decedentGender: DecedentGender | undefined,
): boolean {
  return (decedentGender === "male" && donor === "mother") || (decedentGender === "female" && donor === "father");
}

/**
 * 그 회차에 실제로 공제된 §53의2 혼인·출산 공제(증여세 결과 deductionDetail) — 없거나 숫자가 아니면 0.
 * 증여세 엔진은 §53과 §53의2를 따로 정한 뒤 합계만 증여재산가액으로 자른다(`calcGiftDeductions` totalDeduction). 그래서
 * marriageBirthDeduction이 실제 공제 몫보다 클 수 있다(3천만 증여 + 혼인 7천만 → 관계 3천만·혼인 3천만·합계 3천만).
 * 실제 몫 = Min(혼인·출산, 합계 − §53 − 앞 회차 재차감) — 잘린 금액은 §53의2가 받은 것으로 보지 않는다(받지 않은 공제가 1억 한도를 쓰지 않게).
 * 앞 회차 재차감(`priorMarriageBirthReapplied`, 부표 3 ⑨)은 그 회차의 몫이 아니라 앞 회차 몫을 다시 뺀 값이라 합계에서 먼저 덜어낸다.
 * 재차감 도입 전에 저장된 옛 결과에는 이 필드가 없다 — 0으로 본다.
 */
export function roundMarriageBirthDeduction(result: Record<string, unknown>): number {
  const detail = result.deductionDetail as
    | {
        marriageBirthDeduction?: unknown;
        relationDeduction?: unknown;
        totalDeduction?: unknown;
        priorMarriageBirthReapplied?: unknown;
      }
    | undefined;
  const mb = detail?.marriageBirthDeduction;
  const rel = detail?.relationDeduction;
  const total = detail?.totalDeduction;
  if (typeof mb !== "number" || typeof rel !== "number" || typeof total !== "number") return 0;
  const reapplied = typeof detail?.priorMarriageBirthReapplied === "number" ? detail.priorMarriageBirthReapplied : 0;
  return Math.max(0, Math.min(mb, total - rel - reapplied));
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/**
 * 이미 추가된 회차 문구 — 감면받은 농지가 있으면 가산할 금액을 덧붙인다(예전에 불러온 행은 전액이 들어 있을 수 있는데 행에는 농지 표시가 없다).
 * 특정법인 한도가 걸린 이력과 증여자가 증여세를 대신 낸 이력도 예전 행의 금액이 달라 다시 불러오라고 알린다.
 * 이때는 고칠 행을 찾을 수 있게 증여일을 앞에 적는다 — 증여세 이력 제목은 저장일이라 제목만으로는 회차를 가릴 수 없다.
 */
function addedRoundMessage(
  title: string,
  input: Record<string, unknown> | undefined,
  result: Record<string, unknown> | undefined,
  deathDate: string,
  records: CalculationRecord[],
): string {
  const base = "이미 사전증여 목록에 추가된 회차";
  const aggregationValue = result && readAggregationValue(result);
  if (!input || !result || aggregationValue === undefined) return base;
  // 예전 ㉣으로 구한 감면농지 가액을 안내하지 않는다
  const legacyFarmland = legacyFarmlandMessage(input, result, records);
  if (legacyFarmland) return `${title}(증여일 ${input.giftDate}): ${base} — 추가해 둔 행을 삭제하고 다음을 따르세요. ${legacyFarmland.message}`;
  const farmland = readFarmlandReduction(input, result, aggregationValue);
  const donorPaidTax = readDonorPaidTax(result);
  const head = `${title}(증여일 ${input.giftDate}): ${base}`;
  if (!farmland) {
    const notes = [
      // 2026-12-26 전에 불러온 행에는 한도 적용 후 산출세액이 들어 있다
      ...(resultBeforeSpecificCorpLimit(result) === result
        ? []
        : ["특정법인 한도(상증법 §45의5②)가 걸린 증여입니다. 예전에 불러온 행이면 기납부 증여세가 한도 적용 후 금액이니 행을 삭제하고 다시 불러오세요"]),
      // 2026-12-27 전에 불러온 행에는 대신 낸 증여세가 빠져 있다
      ...(donorPaidTax > 0
        ? [`증여자가 대신 낸 증여세 ${won(donorPaidTax)}도 가산합니다(상증법 §36①). 가산할 금액은 ${won(aggregationValue + donorPaidTax)}입니다. 행의 증여재산가액이 이보다 작으면 행을 삭제하고 다시 불러오세요(영리법인으로 불러온 행은 제외)`]
        : []),
    ];
    return notes.length > 0 ? `${head} — ${notes.join(". ")}` : base;
  }
  const lawRef = farmlandInheritanceExclusionLawRef(deathDate);
  const remaining = aggregationValue + donorPaidTax - farmland.excludedValue;
  return remaining <= 0
    ? `${head} — 조특법 §71로 증여세를 감면받은 농지입니다(${lawRef}). 감면세액이 추징되지 않았으면 가산하지 않는 이력이니 행을 삭제하세요`
    : `${head} — 조특법 §71로 증여세를 감면받은 농지가 들어 있습니다(${lawRef}). 가산할 금액은 ${won(remaining)}입니다. 행의 증여재산가액·과세표준·기납부 증여세를 확인하세요`;
}

/**
 * 앞 회차 행이 가리키는 증여세 이력의 결과 — 행 가액이 순액 또는 순액 + 대납액인 것만. 출처 표시가 없는 행은 증여자·증여일·가액이
 * 같은 이력을 찾는다
 */
function priorRowHistoryResult(row: PriorGift, records: CalculationRecord[]): Record<string, unknown> | undefined {
  for (const r of records) {
    if (r.taxType !== "gift") continue;
    const input = r.inputData as Record<string, unknown> | undefined;
    const raw = r.resultData as Record<string, unknown> | undefined;
    const result = raw && typeof raw === "object" && "result" in raw ? (raw.result as Record<string, unknown>) : raw;
    const net = result && readAggregationValue(result);
    if (!result || net === undefined || (row.giftAmount !== net && row.giftAmount !== net + readDonorPaidTax(result))) continue;
    if (r.id === row.sourceCalculationId || (!row.sourceCalculationId && input?.donor === row.donor && input?.giftDate === row.giftDate)) {
      return result;
    }
  }
  return undefined;
}

/**
 * 앞 회차 행이 가리키는 이력에서 증여자가 대신 낸 증여세 — 행 가액이 그 이력의 순액(대납분을 뺀 값)일 때만. 가액에 대납분이 든
 * 행(이력 불러오기 현행·직접 더해 입력)과 대납액을 별도 행으로 넣은 이력은 합산 ⑤에도 들어 있어 0이다.
 */
function priorRowDonorPaidTax(row: PriorGift, records: CalculationRecord[], rows: PriorGift[]): number {
  const result = priorRowHistoryResult(row, records);
  if (!result || readAggregationValue(result) !== row.giftAmount) return 0;
  const paidTax = readDonorPaidTax(result);
  return hasSeparatePaidTaxRow(rows, row, paidTax) ? 0 : paidTax;
}

/**
 * 일부 감면·다른 재산과 섞인 감면 농지 이력을 남은 가액 비율로 나눌 수 있는가(사용자 결정 2027-01-01) — 앞 회차와 합산되지 않은 한 회차만.
 * 나눈 세액은 「산출세액 − 감면세액」과 같다. 과세표준 안분은 동시 증여의 공제 안분(상증령 §46①2호)과 같은 가액 비율이다.
 * 증여자가 증여세를 대신 냈거나 인수 채무가 있는 이력과 특례 이력은 종전대로 직접 입력을 안내한다.
 */
function isFarmlandApportionable(input: Record<string, unknown>, result: Record<string, unknown>, aggregationValue: number): boolean {
  if (result.aggregationExcludedDetail != null || readDonorPaidTax(result) > 0) return false;
  if (typeof result.debtAssumed === "number" && result.debtAssumed > 0) return false;
  if (readSpecialHistory(input, result).kind !== "none") return false;
  if (result.aggregatedGiftValue !== aggregationValue) return false;
  const matched = aggregatePriorGiftsForGift(historyPriorRows(input), input.giftDate as string, input.donor as GiftDonorRelation).matchedPriorGifts;
  return matched.length === 0;
}

/**
 * 이 회차 행의 감정평가수수료(이번 회차분 · 직전 회차분). 행 과세표준 = 합산 ⑤ − 직전 ⑤이고 직전 ⑤는 직전 수수료를 뺀 값이라
 * 「가액 − 과세표준」은 직전 수수료만큼 작다. drop-out으로 다시 뺀 회차의 수수료는 반대 방향(직전분이 음수)이고, 상한에 잘린 만큼은
 * 직전분에서 뺀다. 이번 회차 수수료 칸에는 다른 회차 금액을 섞지 않는다.
 * 직전 회차 이력을 찾지 못하면 직전 수수료는 0으로 둔다(알 수 없다).
 */
function roundAppraisalFee(
  result: Record<string, unknown>,
  priorRound: PriorRoundBasis | undefined,
  records: CalculationRecord[],
): { fee: number; priorFee: number } {
  const feeOf = (r: Record<string, unknown> | undefined): number =>
    typeof r?.appraisalFeeDeduction === "number" ? r.appraisalFeeDeduction : 0;
  const rowFee = (row: PriorGift | undefined): number => (row ? feeOf(priorRowHistoryResult(row, records)) : 0);
  const carry = rowFee(priorRound?.row) - rowFee(priorRound?.droppedRow);
  return { fee: feeOf(result), priorFee: carry < 0 ? carry : Math.max(0, carry - (priorRound?.capExcess ?? 0)) };
}

// ============================================================
// PR 1 (2026-05-22) — 상속세 모드 후보 추출 (옵션 B 전수 조회)
// ============================================================

/**
 * 상속세 모드 — 피상속인 전수 조회 (계획서 1 v2 옵션 B 단일 채택).
 *
 * 증여세 모드의 `filterPriorGiftCandidates` 와 달리:
 *   - donor §47 동일인 그룹 매칭 미적용 — 단, 피상속인 성별을 알면 반대편 부모 이력만 제외(RO2612 별건 4).
 *     그 밖의 증여자는 판정 불가라 모두 후보로 노출
 *   - clientId 격리 미적용 (currentClientId=null → 본인 record만 자연 노출)
 *   - cutoff 기준: 상속개시일 (deathDate) 기준 10년 (실제 cutoff는 isHeir에 따라
 *     5년/10년 결정되지만, 모달은 사용자가 선택 후 수동 매핑이므로 최대 10년 폭으로 검색)
 *   - 조특법 §71로 감면받은 농지가 든 이력 — 전액 감면은 제외(farmland_reduced). 일부·혼합은 앞 회차와 합산되지 않은 한 회차면
 *     감면받은 가액을 빼고 과세표준·산출세액을 남은 가액 비율로 나눠 후보로 두고(`isFarmlandApportionable`), 그 밖에는 제외하고
 *     직접 입력할 금액을 문구에 적는다
 *
 * @param records IndexedDB 에서 로드한 증여세 이력
 * @param deathDate 상속개시일 ISO YYYY-MM-DD
 * @param excludeCalculationIds 이미 추가된 calculationId
 * @param decedentGender 피상속인 성별(주민등록번호에서 도출) — 주면 반대편 부모 이력(`isOppositeParentOfDecedent`)을
 *   제외 목록(not_decedent_parent)으로 옮긴다. 없으면 거르지 않는다(현행). 이미 추가된 이력은 excluded 사유가 먼저다.
 */
export function filterInheritancePriorGiftCandidates(
  records: CalculationRecord[],
  deathDate: string,
  excludeCalculationIds: ReadonlyArray<string>,
  decedentGender?: DecedentGender,
): LookupResult {
  const current = new Date(deathDate);
  const candidates: PriorGiftCandidate[] = [];
  const warnings: LookupWarning[] = [];
  const excludeSet = new Set(excludeCalculationIds);

  for (const record of records) {
    if (record.taxType !== "gift") continue;

    const input = record.inputData as Record<string, unknown> | undefined;
    const rawResult = record.resultData as Record<string, unknown> | undefined;
    const result =
      rawResult && typeof rawResult === "object" && "result" in rawResult
        ? (rawResult.result as Record<string, unknown>)
        : rawResult;

    if (excludeSet.has(record.id)) {
      warnings.push({
        calculationId: record.id,
        reason: "excluded",
        message: addedRoundMessage(record.title, input, result, deathDate, records),
      });
      continue;
    }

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
    const sameDay = priorDate.getTime() === current.getTime();
    if (priorDate > current) {
      warnings.push({
        calculationId: record.id,
        reason: "future_date",
        message: `${record.title}: 증여일이 상속개시일 이후 (${inputGiftDate})`,
      });
      continue;
    }

    const specialHistory = readSpecialHistory(input, result);
    if (specialHistory.kind === "legacy" && !sameDay) {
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

    // 다른 제외 사유(결과 누락·상속개시일 뒤·옛 특례·10년 초과) 뒤에 판정 — 필터 요약 건수에 어차피 대상이 아닌 이력을 넣지 않는다.
    // 상증법 §13① — 피상속인이 증여한 재산만 가산. 반대편 부모 이력은 근거(이력 관계·주민등록번호상 성별)와 탈출 경로를 적어 제외
    // 동시증여 이력은 주 건 donor로만 판정해 레코드째 빠지므로, 후보 카드의 「동시증여 추가 건은 옮기지 않습니다」 안내를 여기에 옮긴다
    const simultaneousNote = hasSimultaneousGiftForms(input)
      ? " 이 이력의 동시증여 추가 건은 옮기지 않습니다 — 피상속인이 증여한 추가 건이 있으면 「직접 입력하기」로 넣으세요."
      : "";
    if (isOppositeParentOfDecedent(input.donor, decedentGender)) {
      const donorLabel = input.donor === "father" ? "부" : "모";
      const genderLabel = decedentGender === "male" ? "남성" : "여성";
      warnings.push({
        calculationId: record.id,
        reason: "not_decedent_parent",
        message: `${record.title}: ${donorLabel} 증여 이력 — 이력의 증여자 관계(${donorLabel})가 피상속인 성별(주민등록번호상 ${genderLabel})과 맞지 않아 제외했습니다. 실제로 피상속인이 증여했다면 「직접 입력하기」로 넣으세요.${simultaneousNote}`,
      });
      continue;
    }

    // 예전 ㉣으로 구한 감면농지 가액을 안내하지 않는다
    const legacyFarmland = legacyFarmlandMessage(input, result, records);
    if (legacyFarmland) {
      warnings.push({ calculationId: record.id, reason: legacyFarmland.reason, message: `${record.title}: ${legacyFarmland.message}` });
      continue;
    }

    // 조특법 §71⑥(구 ⑤) — 감면받은 농지는 가산하지 않는다. 아래 제외 사유들은 「직접 입력하세요」·「다시 계산하세요」라고 안내하므로 먼저 판정한다
    const farmland = readFarmlandReduction(input, result, aggregationValue);
    // 증여자가 대신 낸 증여세 — 같은 증여자의 재차증여라 함께 가산한다(상증법 §36①·§13①, 세액공제 리뷰 N-30)
    const donorPaidTax = readDonorPaidTax(result);
    const farmlandRemaining = farmland ? aggregationValue + donorPaidTax - farmland.excludedValue : 0;
    const apportionable = farmlandRemaining > 0 && !sameDay && isFarmlandApportionable(input, result, aggregationValue);
    if (farmland && !apportionable) {
      const lawRef = farmlandInheritanceExclusionLawRef(deathDate);
      const remaining = farmlandRemaining;
      const message =
        remaining <= 0
          ? `조특법 §71로 증여세를 감면받은 농지 이력 — 상속세 과세가액에 가산하지 않습니다(${lawRef}). 감면세액이 추징된 농지면 「직접 입력하기」로 넣으세요.`
          : `조특법 §71로 증여세를 감면받은 농지가 들어 있는 이력 — 감면받은 농지가액 ${won(farmland.excludedValue)}은 상속세 과세가액에 가산하지 않습니다(${lawRef}). ` +
            `「직접 입력하기」로 증여재산가액 ${won(remaining)}${donorPaidTax > 0 ? `(증여자가 대신 낸 증여세 ${won(donorPaidTax)} 포함)` : ""}을 넣고, 과세표준과 기납부 증여세도 그 부분에 해당하는 금액을 넣으세요. ` +
            `감면받은 농지가액 = 농지가액 × 감면세액 ${won(farmland.reductionAmount)} ÷ 농지분 산출세액 ${won(farmland.farmlandComputedTax)}(사전-2024-법규재산-0291). 농지가액은 인수 채무를 뺀 금액입니다. ` +
            "과세표준·기납부 증여세를 나누는 방법은 상속세에 대해 직접 답한 회신을 찾지 못했습니다 — 확인 필요. " +
            "감면세액이 추징된 농지면 그 농지가액도 넣으세요.";
      warnings.push({
        calculationId: record.id,
        reason: "farmland_reduced",
        message: `${record.title}(증여일 ${inputGiftDate}): ${message}${simultaneousNote}`,
      });
      continue;
    }

    // 상속개시일과 같은 날 — 가산하지 않을 이력(반대편 부모·감면 농지)을 위에서 먼저 거른 뒤 직접 입력을 안내한다(세액공제 리뷰 N-73).
    // 가산 여부는 직접 입력 행의 안내(`inheritancePriorGiftSameDayNotice`)와 같이 확인 필요로 둔다
    if (sameDay) {
      warnings.push({
        calculationId: record.id,
        reason: "future_date",
        message: `${record.title}: 상속개시일과 같은 날 증여 (${inputGiftDate}) — 피상속인이 사망 전에 한 증여이면 「직접 입력하기」로 넣으세요. 같은 날 증여의 상속세 과세가액 가산 여부는 확인 필요`,
      });
      continue;
    }

    const generalRow = makesGeneralRow(result, specialHistory, ordinaryOutsideWindow);
    if (generalRow && hasLegacyGrossPriorRound(input, records)) {
      warnings.push({
        calculationId: record.id,
        reason: "legacy_gross_prior_round",
        message: `${record.title}: ${LEGACY_GROSS_PRIOR_ROUND_MESSAGE}`,
      });
      continue;
    }
    if (generalRow && hasLegacyUnpaidTaxPriorRound(input, records)) {
      warnings.push({
        calculationId: record.id,
        reason: "legacy_unpaid_tax_prior_round",
        message: `${record.title}: ${LEGACY_UNPAID_TAX_PRIOR_ROUND_MESSAGE}`,
      });
      continue;
    }
    const beforeLimit = resultBeforeSpecificCorpLimit(result);
    const computedTax = beforeLimit.computedTax as number;
    const roundTax = resolveRoundComputedTax(input, beforeLimit, "inheritance", generalRow, aggregationValue + donorPaidTax, (row) =>
      priorRowDonorPaidTax(row, records, innerPriorRows(input)),
    );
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
    // 농지가 전부 감면됐으면 남은 재산만으로 자산 종류·명칭을 정한다
    const propertyInput = farmland && farmland.reductionAmount === farmland.farmlandComputedTax ? withoutReducedFarmlandItems(input) : input;
    const property = readHistoryProperty(propertyInput, result);
    const fees = generalRow ? roundAppraisalFee(result, roundTax.priorRound, records) : { fee: 0, priorFee: 0 };
    /** 감면받은 농지를 뺀 몫 — 농지가 없는 이력은 그대로 */
    const share = (amount: number) => (farmland ? safeMultiplyThenDivide(amount, farmlandRemaining, aggregationValue) : amount);
    const marriageBirth = generalRow ? share(roundMarriageBirthDeduction(result)) : 0;
    const fee = share(fees.fee);

    candidates.push({
      calculationId: record.id,
      giftDate: inputGiftDate,
      clientId: record.clientId,
      donor: input.donor as GiftDonorRelation,
      donorRelation,
      grossGiftValue: result.grossGiftValue as number,
      aggregationValue,
      ...(donorPaidTax > 0 ? { donorPaidTax } : {}),
      finalTax: typeof result.finalTax === "number" ? result.finalTax : 0,
      taxBase: result.taxBase as number,
      ...(farmland ? { farmlandApportioned: { ...farmland, lawRef: farmlandInheritanceExclusionLawRef(deathDate) } } : {}),
      ...(roundTax.roundTaxBase !== undefined ? { roundTaxBase: share(roundTax.roundTaxBase) } : {}),
      ...(marriageBirth > 0 ? { marriageBirthDeduction: marriageBirth } : {}),
      ...(fee > 0 ? { appraisalFee: fee } : {}),
      ...(fees.priorFee !== 0 ? { priorAppraisalFee: fees.priorFee } : {}),
      computedTax,
      ...(computedTax !== result.computedTax ? { beforeSpecificCorpLimit: true } : {}),
      ...(hasSpecificCorpDeemedGift(input) && !isBefore(new Date(inputGiftDate), subYears(current, 5))
        ? { specificCorpRemainderNotice: true }
        : {}),
      roundComputedTax: share(roundTax.roundComputedTax),
      ...(roundTax.grandparentMixNotice ? { grandparentMixNotice: true } : {}),
      ...(roundTax.parentMixApportioned ? { parentMixApportioned: true } : {}),
      ...(generalRow && isAggregatedByLaterOtherParent(record, records, result.grossGiftValue as number, aggregationValue, donorPaidTax) ? { laterParentMixNotice: true } : {}),
      additionalGenerationSkipSurcharge:
        typeof result.additionalGenerationSkipSurcharge === "number"
          ? result.additionalGenerationSkipSurcharge
          : 0,
      wasGenerationSkip: Boolean(input.isGenerationSkip),
      hasInnerPriorGifts,
      createdAt: record.createdAt,
      title: record.title,
      // 자산 종류는 물납 요건·한도 계산이 증여재산가액 전부에 쓴다 — 종류가 섞인 이력은 비워 두고(결과의 「종류 미선택」 안내) 재산명만 옮긴다
      ...property,
      ...(hasMixedPropertyTypes(propertyInput) ? { propertyCategory: undefined, mixedPropertyTypes: true } : {}),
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
