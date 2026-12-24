/**
 * 비상장주식 평가 이력 조회·변환 — Mediator (UI ↔ Storage ↔ EstateItem)
 *
 * 책임:
 *   1. IndexedDB의 상속·증여 이력에서 비상장주식 평가 후보 추출
 *   2. 다중 자산(estateItems[] / giftItems[] / stockItems[] / 동시증여 추가 건) 각각을 독립 후보로 분리
 *   3. UnlistedStockCandidate → Partial<UnlistedStockValuationInput> 변환 (Q1 B안 — 법인 정보만)
 *
 * 정책:
 *   - memory `history-lookup-modal` skill 전수 준수
 *   - 후보 함수는 records 인자만 받음 (repository 호출 책임은 modal에 위임)
 *   - 손상 레코드는 warnings에 기록 후 silent skip (throw 금지)
 *   - 상속·증여 cross 조회 허용 (Q6 A안 — 법인 정보 공용)
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-history-lookup.plan.md
 * Design: docs/02-design/features/inheritance-unlisted-stock-history-lookup.design.md
 *
 * KoreanLaw 영향: 없음 (UI 메타데이터만 — 엔진 산식 무영향)
 */

import { netAssetOnlyReasonsOf } from "@/lib/tax-engine/property-valuation/net-asset-only-reasons";
import { netAssetOnlyReasonsPatch } from "@/lib/tax-engine/property-valuation/net-asset-only-reasons";
import { isNetAssetOnlySelected } from "@/lib/tax-engine/property-valuation/net-asset-only-reasons";
import type {
  UnlistedStockValuationInput,
} from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { CalculationRecord } from "@/lib/storage/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { injectUnlistedV2EvaluationDate } from "@/lib/calc/unlisted-valuation-mode";

// ============================================================
// 공개 타입
// ============================================================

export interface UnlistedStockCandidate {
  /** Source 식별자 — `${record.id}-${item.id}` 합성 (1 record → N candidates 분리용) */
  calculationId: string;
  /** record 원본 ID (sourceCalculationId 추적용) */
  recordId: string;
  /** EstateItem.id (다중 자산 식별) */
  itemId: string;
  /** 의뢰인 ID (세무사 모드 — null = 본인) */
  clientId: string | null;

  /** ★ 매칭 키: 법인명 */
  corpName: string;
  /** 평가기준일 (ISO YYYY-MM-DD) */
  evaluationDate: string;

  /** 발행주식총수 (참고용 표시) */
  totalShares: number;
  /** 1주당 액면가 */
  faceValuePerShare: number;
  /** 1주당 평가액 (⑥) — 카드 라벨 표시 (result 추출, 없으면 0) */
  finalPerShareValue: number;
  /** 총 평가액 — 카드 라벨 표시 */
  totalValuation: number;

  /** 상속·증여 구분 (UI 배지) */
  sourceTaxType: "inheritance" | "gift";
  /** 저장 시각 — 정렬 동률 시 사용 */
  createdAt: string;
  /** record.title */
  title: string;

  /** ★ 전체 입력 객체 (prefill 원본) — Partial 추출용 */
  fullInput: UnlistedStockValuationInput;
}

export type UnlistedStockLookupWarningReason =
  | "corp_missing"
  | "input_missing"
  | "result_missing"
  | "excluded"
  | "different_client"
  | "different_corp";

export interface UnlistedStockLookupWarning {
  calculationId: string;
  reason: UnlistedStockLookupWarningReason;
  message: string;
}

export interface UnlistedStockLookupResult {
  candidates: UnlistedStockCandidate[];
  warnings: UnlistedStockLookupWarning[];
}

// ============================================================
// 내부 헬퍼
// ============================================================

interface EstateItemLite {
  id?: unknown;
  category?: unknown;
  unlistedStockValuationV2?: unknown;
}

interface UnlistedStockV2Lite {
  corpName?: unknown;
  evaluationDate?: unknown;
  totalShares?: unknown;
  ownedShares?: unknown;
  faceValuePerShare?: unknown;
  [k: string]: unknown;
}

interface ExtractedStockItem {
  item: EstateItemLite;
  /**
   * resultData(그 이력의 엔진 결과)에 이 항목의 평가액이 있을 수 있는가.
   * 동시증여 추가 건은 false — 아래 추출은 resultData 최상위(건 0 결과)만 읽는다
   * (추가 건 결과는 `resultData.simultaneousResults`에 따로 저장되지만 이 경로는 읽지 않는다 — 추가 건은 옮기지 않는 정책).
   */
  inMainResult: boolean;
  /**
   * 이 항목이 속한 폼의 상속개시일·증여일(V2 평가기준일 칸을 비웠을 때 ④가 싣는 날 — U-06).
   * 동시증여 추가 건도 첫 건의 giftDate(`buildSimultaneousGiftInputs`가 첫 건 날짜로 덮어쓴다).
   */
  fallbackEvaluationDate: string | undefined;
}

/** ④와 같은 fallback 칸 — 상속 `InheritanceTaxForm` buildInput `form.deathDate` · 증여 `buildGiftTaxInput` `form.giftDate` */
type FallbackDateKey = "deathDate" | "giftDate";

const ITEM_KEYS = ["estateItems", "giftItems", "stockItems"] as const;

function pushItems(
  out: ExtractedStockItem[],
  form: Record<string, unknown>,
  inMainResult: boolean,
  fallbackKey: FallbackDateKey,
): void {
  const fallback = form[fallbackKey];
  const fallbackEvaluationDate = typeof fallback === "string" && fallback ? fallback : undefined;
  for (const key of ITEM_KEYS) {
    const arr = form[key];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (item && typeof item === "object") {
        out.push({ item: item as EstateItemLite, inMainResult, fallbackEvaluationDate });
      }
    }
  }
}

/**
 * record.inputData(마법사 폼 전체 — 자동 저장 `inputData: form`)에서 자산 목록을 추출.
 *   - 상속: estateItems[] + stockItems[] (주식은 stockItems — `InheritanceTaxForm` buildInput이 둘을 합쳐 엔진에 넘긴다)
 *   - 증여: giftItems[] + stockItems[] + 동시증여 추가 건 simultaneousGiftForms[].{giftItems, stockItems}
 *   - 레거시 모양(주식이 estateItems·giftItems 안에 있던 이력)도 같은 키로 읽힌다.
 */
function extractUnlistedStockItems(
  input: Record<string, unknown> | undefined,
  fallbackKey: FallbackDateKey,
): ExtractedStockItem[] {
  if (!input) return [];
  const out: ExtractedStockItem[] = [];
  pushItems(out, input, true, fallbackKey);
  const subs = input.simultaneousGiftForms;
  if (Array.isArray(subs)) {
    for (const sub of subs) {
      if (sub && typeof sub === "object") {
        pushItems(out, { ...(sub as Record<string, unknown>), [fallbackKey]: input[fallbackKey] }, false, fallbackKey);
      }
    }
  }
  return out;
}

/**
 * record.resultData(엔진 결과 — InheritanceTaxResult·GiftTaxResult)에서 특정 항목의 평가 결과 추출.
 * `valuationResults[].estateItemId` = 폼 항목 id(`evaluateAllEstateItems`가 item.id를 싣는다).
 *
 * 결과 구조: { valuationResults: [{ estateItemId, valuatedAmount, breakdown: [{ label, amount }] }] }
 *   (자동 저장 `useAutoSaveCalculation`·수동 저장 `save-handler-builders` 모두 엔진 result를 그대로 넣는다.
 *    아래 `{ result: {...} }` 래퍼 분기는 그 모양을 쓰는 생산 경로가 없다 — 레거시 방어로 남겨 둔 것.)
 * 매칭 실패 → null(금액 없음). 금액을 추정하지 않는다.
 */
function extractItemResult(
  resultData: Record<string, unknown> | undefined,
  itemId: string,
): { totalValuation: number; finalPerShareValue: number } | null {
  if (!resultData) return null;
  const root =
    resultData.result && typeof resultData.result === "object"
      ? (resultData.result as Record<string, unknown>)
      : resultData;

  const valuations = root.valuationResults;
  if (!Array.isArray(valuations)) return null;
  const matched = valuations.find(
    (v) =>
      v && typeof v === "object" && (v as Record<string, unknown>).estateItemId === itemId,
  ) as Record<string, unknown> | undefined;
  if (!matched) return null;

  const totalValuation =
    typeof matched.valuatedAmount === "number" ? matched.valuatedAmount : 0;

  // breakdown에서 "1주당 평가액 ⑥" 라벨로 추출 (엔진 `evaluateUnlistedStockV2AsPropertyResult` 행 — CalculationStep.amount)
  let finalPerShareValue = 0;
  const breakdown = matched.breakdown;
  if (Array.isArray(breakdown)) {
    const perShareRow = breakdown.find(
      (b) =>
        b &&
        typeof b === "object" &&
        typeof (b as Record<string, unknown>).label === "string" &&
        ((b as Record<string, unknown>).label as string).includes("1주당 평가액"),
    ) as Record<string, unknown> | undefined;
    if (perShareRow && typeof perShareRow.amount === "number") {
      finalPerShareValue = perShareRow.amount;
    }
  }

  return { totalValuation, finalPerShareValue };
}

/**
 * Date 복원 — JSON round-trip 후 string으로 직렬화된 Date 필드를 복원.
 * UnlistedStockValuationInput의 Date 필드:
 *   - businessStartDate
 *   - evaluationDate
 *   - fiscalYears[i].fiscalYearEndDate
 *   - capitalChanges[i].changeDate
 */
function restoreDate(v: unknown): Date | undefined {
  if (v instanceof Date) return v;
  if (typeof v === "string" && v.length > 0) {
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d;
  }
  return undefined;
}

function restoreUnlistedStockInput(raw: UnlistedStockV2Lite): UnlistedStockValuationInput | null {
  const businessStartDate = restoreDate(raw.businessStartDate);
  const evaluationDate = restoreDate(raw.evaluationDate);
  if (!businessStartDate || !evaluationDate) return null;

  const fiscalYearsRaw = raw.fiscalYears;
  if (!Array.isArray(fiscalYearsRaw) || fiscalYearsRaw.length !== 3) return null;
  // H-27: toLite가 src.fiscalYears를 엔진 필드명 그대로 저장(:463)하므로 복원도 엔진 필드명으로 읽어야 한다.
  //   이전 구현은 addDividendInclude·subCorpTax 등 존재하지 않는 필드명으로 읽어 §56④ 가감 22항목과
  //   fiscalYearStartDate(§17의3② 연환산)가 전부 소실됐고, as unknown as 이중 캐스팅이 tsc 검출을 막았다.
  //   num 인자를 keyof FYA로 두어 필드명 오타를 컴파일 타임에 차단한다.
  type FYA = UnlistedStockValuationInput["fiscalYears"][number];
  const fiscalYears = fiscalYearsRaw.map((fy): FYA | null => {
    const fyObj = fy as Record<string, unknown>;
    const fiscalYearEndDate = restoreDate(fyObj.fiscalYearEndDate);
    if (!fiscalYearEndDate) return null;
    const num = (k: keyof FYA): number | undefined =>
      typeof fyObj[k] === "number" ? (fyObj[k] as number) : undefined;
    return {
      fiscalYearLabel: String(fyObj.fiscalYearLabel ?? ""),
      fiscalYearEndDate,
      fiscalYearStartDate: restoreDate(fyObj.fiscalYearStartDate) ?? undefined,
      taxableIncome: num("taxableIncome") ?? 0,
      addRefundInterest: num("addRefundInterest"),
      addLossFromDividend: num("addLossFromDividend"),
      addCarriedDonation: num("addCarriedDonation"),
      addCarriedCarPayment: num("addCarriedCarPayment"),
      addForexValuationGain: num("addForexValuationGain"),
      addOtherByOrdinance: num("addOtherByOrdinance"),
      subCorporateTax: num("subCorporateTax"),
      subAdditionalTaxes: num("subAdditionalTaxes"),
      subFines: num("subFines"),
      subCompulsoryPublicCharges: num("subCompulsoryPublicCharges"),
      subPunitiveDamages: num("subPunitiveDamages"),
      subWithholdingPenalty: num("subWithholdingPenalty"),
      subExcessiveExpenses: num("subExcessiveExpenses"),
      subDonationExcess: num("subDonationExcess"),
      subEntertainmentExcess: num("subEntertainmentExcess"),
      subNonBusinessExpenses: num("subNonBusinessExpenses"),
      subNonBusinessCarExpenses: num("subNonBusinessCarExpenses"),
      subInterestPayment: num("subInterestPayment"),
      subDepreciationShortage: num("subDepreciationShortage"),
      subForexValuationLoss: num("subForexValuationLoss"),
      subOtherByOrdinance: num("subOtherByOrdinance"),
    };
  });
  if (fiscalYears.some((fy) => fy === null)) return null;

  const capitalChangesRaw = raw.capitalChanges;
  // changeDate는 optional — undefined 행도 그대로 복원 (엔진·validate가 각자 처리)
  const capitalChanges = Array.isArray(capitalChangesRaw)
    ? capitalChangesRaw.map((c) => {
        const cObj = c as Record<string, unknown>;
        const d = restoreDate(cObj.changeDate); // undefined면 그대로 undefined
        return {
          changeType: cObj.changeType as "paid_in" | "free_issue" | "capital_reduction" | "free_reduction",
          changeDate: d,
          sharesIssued: typeof cObj.sharesIssued === "number" ? cObj.sharesIssued : 0,
          pricePerShare: typeof cObj.pricePerShare === "number" ? cObj.pricePerShare : undefined,
        };
      })
    : [];

  return {
    corpName: String(raw.corpName ?? ""),
    representative: typeof raw.representative === "string" ? raw.representative : undefined,
    businessStartDate,
    evaluationDate,
    faceValuePerShare: typeof raw.faceValuePerShare === "number" ? raw.faceValuePerShare : 0,
    totalShares: typeof raw.totalShares === "number" ? raw.totalShares : 0,
    ownedShares: typeof raw.ownedShares === "number" ? raw.ownedShares : 0,
    isRealEstateHeavy: Boolean(raw.isRealEstateHeavy),
    // §22② boolean (신규) 우선, 없으면 레거시 3-state string 마이그레이션 (manual_on→true, manual_off·auto→false)
    isSection22MajorShareholder:
      typeof raw.isSection22MajorShareholder === "boolean"
        ? raw.isSection22MajorShareholder
        : raw.section22MajorShareholderMode === "manual_on"
          ? true
          : raw.section22MajorShareholderMode === "manual_off" ||
              raw.section22MajorShareholderMode === "auto"
            ? false
            : undefined,
    netAssetOnlyReasons: Array.isArray(raw.netAssetOnlyReasons)
      ? (raw.netAssetOnlyReasons as UnlistedStockValuationInput["netAssetOnlyReasons"])
      : undefined,
    netAssetOnlyReason: raw.netAssetOnlyReason as UnlistedStockValuationInput["netAssetOnlyReason"],
    fiscalYears: fiscalYears as UnlistedStockValuationInput["fiscalYears"],
    capitalChanges: capitalChanges as UnlistedStockValuationInput["capitalChanges"],
    netAssetValueRaw: (raw.netAssetValueRaw as UnlistedStockValuationInput["netAssetValueRaw"]) ?? {
      bsTotalAssets: 0, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0,
      otherEarnedRights: 0, prepaidExpenses: 0, preGiftRetainedEarnings: 0,
      bsTotalLiabilities: 0, corporateTaxPayable: 0, farmingSurtax: 0, localIncomeTax: 0,
      dividendPayable: 0, retirementProvision: 0, otherProvision: 0, reserveExcluded: 0,
      allowanceExcluded: 0, deferredTaxAdjustment: 0,
    },
    isContinuousLossLastThreeYears: Boolean(raw.isContinuousLossLastThreeYears),
    capitalizationRate: typeof raw.capitalizationRate === "number" ? raw.capitalizationRate : 0.10,
    goodwillRate: typeof raw.goodwillRate === "number" ? raw.goodwillRate : undefined,
    // PR-0d 영업권 보완 입력 — 객체 통째(형식 검사는 ⑧·⑫)
    goodwillInputs:
      raw.goodwillInputs && typeof raw.goodwillInputs === "object"
        ? (raw.goodwillInputs as UnlistedStockValuationInput["goodwillInputs"])
        : undefined,
    isMaxShareholder: Boolean(raw.isMaxShareholder),
    companySize: (raw.companySize as "small" | "medium" | "large") ?? "large",
  };
}

// ============================================================
// 후보 필터링
// ============================================================

/**
 * 상속·증여 이력에서 비상장주식 평가 후보를 추출.
 *
 * @param records 전체 사용자 이력 (taxType 무관)
 * @param currentClientId 세무사 모드 의뢰인 ID (null = 본인)
 * @param currentCorpName 매칭 필터 (undefined = 전체 / set = corpName 정확 일치)
 * @param excludeCalculationIds 이미 자산 목록에 추가된 calculationId 배열
 *
 * 알고리즘 (Design §2):
 *   1. taxType !== inheritance && !== gift → silent skip
 *   2. clientId !== currentClientId → warnings.different_client
 *   3. inputData에서 활성 모드 unlistedStockValuationV2 자산 추출 (estateItems / giftItems / stockItems /
 *      simultaneousGiftForms[] · 간편평가의 잔존 V2 제외)
 *   4. 각 자산을 독립 후보로 분리 (calculationId = `${recordId}-${itemId}`)
 *   5. corpName 누락 → warnings.corp_missing
 *   6. totalShares/ownedShares 누락 → warnings.input_missing
 *   7. result 누락·id 매칭 실패·동시증여 추가 건 → 카드는 표시하되 finalPerShareValue·totalValuation = 0 (warnings 미푸시)
 *   8. excludeCalculationIds 포함 → warnings.excluded
 *   9. currentCorpName 지정 + 불일치 → warnings.different_corp (silent — UI에서 "다른 법인" 그룹)
 *
 * 정렬: evaluationDate desc → createdAt desc
 */
export function filterUnlistedStockCandidates(
  records: CalculationRecord[],
  currentClientId: string | null,
  currentCorpName: string | undefined,
  excludeCalculationIds: ReadonlyArray<string>,
): UnlistedStockLookupResult {
  const candidates: UnlistedStockCandidate[] = [];
  const warnings: UnlistedStockLookupWarning[] = [];
  const excludeSet = new Set(excludeCalculationIds);
  const normalizedCorpFilter = currentCorpName?.trim() || undefined;

  for (const record of records) {
    if (record.taxType !== "inheritance" && record.taxType !== "gift") continue;

    if (record.clientId !== currentClientId) {
      warnings.push({
        calculationId: record.id,
        reason: "different_client",
        message: `${record.title}: 다른 의뢰인의 이력 — 격리됨`,
      });
      continue;
    }

    const input = record.inputData as Record<string, unknown> | undefined;
    const items = extractUnlistedStockItems(input, record.taxType === "inheritance" ? "deathDate" : "giftDate");

    for (const { item, inMainResult, fallbackEvaluationDate } of items) {
      if (item.category !== "unlisted_stock") continue;
      const itemId = typeof item.id === "string" ? item.id : "";
      const calcId = `${record.id}-${itemId}`;
      // 간편평가 항목에 남은 V2는 후보가 아니다 — 그 이력의 평가액은 V1이다 (U-05, 활성 모드 단일 헬퍼)
      // 평가기준일 칸을 비운 정식 카드는 ④와 같은 순서·헬퍼로 상속개시일·증여일을 싣는다 — 엔진이 그 날로 평가했다 (U-06).
      //   이 날은 후보 표시·정렬에만 쓰이고 대상 폼으로 옮기지 않는다(candidateToUnlistedStockInput ❌ evaluationDate).
      const v2Raw = injectUnlistedV2EvaluationDate(
        resolveActiveUnlistedValuation(item as unknown as EstateItem),
        fallbackEvaluationDate,
      ).unlistedStockValuationV2 as UnlistedStockV2Lite | undefined;

      if (!v2Raw || typeof v2Raw !== "object") {
        warnings.push({
          calculationId: calcId,
          reason: "input_missing",
          message: `${record.title}: V2 입력 누락`,
        });
        continue;
      }

      const corpName = typeof v2Raw.corpName === "string" ? v2Raw.corpName.trim() : "";
      if (!corpName) {
        warnings.push({
          calculationId: calcId,
          reason: "corp_missing",
          message: `${record.title}: 법인명 미입력`,
        });
        continue;
      }

      if (
        typeof v2Raw.totalShares !== "number" ||
        v2Raw.totalShares <= 0 ||
        typeof v2Raw.ownedShares !== "number" ||
        v2Raw.ownedShares <= 0
      ) {
        warnings.push({
          calculationId: calcId,
          reason: "input_missing",
          message: `${record.title}: 발행주식·보유주식수 누락`,
        });
        continue;
      }

      if (excludeSet.has(calcId)) {
        warnings.push({
          calculationId: calcId,
          reason: "excluded",
          message: `${record.title}: 이미 자산 목록에 추가됨`,
        });
        continue;
      }

      if (normalizedCorpFilter && corpName !== normalizedCorpFilter) {
        warnings.push({
          calculationId: calcId,
          reason: "different_corp",
          message: `${record.title}: 다른 법인 "${corpName}"`,
        });
        continue;
      }

      // Date 복원 검증
      const fullInput = restoreUnlistedStockInput(v2Raw);
      if (!fullInput) {
        warnings.push({
          calculationId: calcId,
          reason: "input_missing",
          message: `${record.title}: Date 필드 복원 실패`,
        });
        continue;
      }

      // 평가일 ISO 추출
      const evalDate = fullInput.evaluationDate;
      const evalDateIso = evalDate.toISOString().slice(0, 10);

      // 결과 추출 (없으면 0 — 카드는 표시). 추가 건은 resultData에 그 건 결과가 없다.
      const resultData = record.resultData as Record<string, unknown> | undefined;
      const itemResult = inMainResult ? extractItemResult(resultData, itemId) : null;

      candidates.push({
        calculationId: calcId,
        recordId: record.id,
        itemId,
        clientId: record.clientId,
        corpName,
        evaluationDate: evalDateIso,
        totalShares: fullInput.totalShares,
        faceValuePerShare: fullInput.faceValuePerShare,
        finalPerShareValue: itemResult?.finalPerShareValue ?? 0,
        totalValuation: itemResult?.totalValuation ?? 0,
        sourceTaxType: record.taxType as "inheritance" | "gift",
        createdAt: record.createdAt,
        title: record.title,
        fullInput,
      });
    }
  }

  // 정렬: evaluationDate desc → createdAt desc
  candidates.sort((a, b) => {
    if (a.evaluationDate !== b.evaluationDate) return b.evaluationDate.localeCompare(a.evaluationDate);
    return b.createdAt.localeCompare(a.createdAt);
  });

  return { candidates, warnings };
}

// ============================================================
// 후보 → Partial<Input> 변환 (Q1 B안 — 법인 정보만)
// ============================================================

/**
 * UnlistedStockCandidate → Partial<UnlistedStockValuationInput> 변환.
 *
 * Q1 B안 — 법인 정보만 prefill:
 *   ✅ 포함: corpName·representative·businessStartDate·faceValuePerShare·totalShares·
 *           isRealEstateHeavy·isSection22MajorShareholder·netAssetOnlyReasons·
 *           fiscalYears·capitalChanges·netAssetValueRaw(17 + evaluationDeltaRows + corpTaxReservedRows + 보험 3 — 통째 복사)·
 *           isContinuousLossLastThreeYears·capitalizationRate·goodwillRate·goodwillInputs·companySize
 *   ❌ 제외: evaluationDate·ownedShares·isMaxShareholder·isMaxShareholderOver50 (사용자 입력 보존 — Q1·Q7 B안, 50% 초과는 평가기준일의 보유비율)
 */
export function candidateToUnlistedStockInput(
  c: UnlistedStockCandidate,
): Partial<UnlistedStockValuationInput> {
  const src = c.fullInput;
  return {
    // 법인 정보
    corpName: src.corpName,
    representative: src.representative,
    businessStartDate: src.businessStartDate,
    faceValuePerShare: src.faceValuePerShare,
    totalShares: src.totalShares,

    // §54① 부동산과다 + §22② 최대주주 해당 여부(금융재산공제 배제)
    isRealEstateHeavy: src.isRealEstateHeavy,
    isSection22MajorShareholder: src.isSection22MajorShareholder,

    // §54④ 순자산 단독 평가 사유
    // 배열로 옮기고 옛 단일 값은 지운다 — 폼에 남은 값과 섞이지 않게
    ...netAssetOnlyReasonsPatch(isNetAssetOnlySelected(src) ? netAssetOnlyReasonsOf(src) : undefined),

    // 3년 사업연도·자본금변동·재무상태표 (PR-N evaluationDeltaRows + PR-M 보험 3필드 포함)
    fiscalYears: src.fiscalYears,
    capitalChanges: src.capitalChanges,
    netAssetValueRaw: src.netAssetValueRaw,

    // 영업권·환원율
    isContinuousLossLastThreeYears: src.isContinuousLossLastThreeYears,
    capitalizationRate: src.capitalizationRate,
    goodwillRate: src.goodwillRate,
    // PR-0d 영업권 보완 입력(「아」·§55③2호 단서·개인사업 기간) — 법인 정보
    goodwillInputs: src.goodwillInputs,

    // 회사 규모 (할증 배제 분기)
    companySize: src.companySize,

    // ❌ 제외 — 사용자 입력 보존
    // evaluationDate, ownedShares, isMaxShareholder, isMaxShareholderOver50
  };
}
