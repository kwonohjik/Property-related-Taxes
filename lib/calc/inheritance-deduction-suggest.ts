/**
 * 상속세 추가 공제 자동 채움 (Step4 AutoSuggestBadge 도출 함수)
 *
 * 계획서: docs/00-pm/inheritance-additional-deduction-autofill.plan.md (v2.2)
 * 정책: single-source-engine-helper · feedback_no_silent_apportion_fallback ·
 *       mirror-pattern (useEffect → store 미러링 금지, 사용자 명시 action만 store write)
 *
 * 본 모듈은 EstateItem·DebtItem·PriorGift·Heir 데이터로부터
 * Step4 입력 필드 6종의 자동 제안값을 derive (순수 함수).
 * AutoSuggestBadge 컴포넌트는 본 함수 결과를 useMemo로 받아 표시.
 */

import {
  resolveFinancialDebt,
  resolveFinancialEligibility,
  tryResolveFormFinancialAssetValue,
} from "@/lib/calc/financial-deduction-resolver";
import {
  aggregateDebtFinancialNotice,
  excludedBondNotice,
  exemptFinancialNotice,
} from "@/lib/tax-engine/deductions/financial-deduction-notices";
import { deriveCollateralDebts } from "@/lib/tax-engine/inheritance-collateral-debt";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import { sumCollateralFinancialDebt } from "@/lib/tax-engine/inheritance-collateral-debt";
import { priorGiftRelationDeductions } from "@/lib/tax-engine/deductions/inheritance-deduction-limit";
import { calcCorporateStockAdjustedValue } from "@/lib/tax-engine/property-valuation-corporate";
import { resolveEngineValuatedAmount } from "@/lib/tax-engine/property-valuation";
import { resolveEstateItemValue } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { computeSecuredClaim } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { buildInheritanceEngineItems } from "@/lib/calc/inheritance-engine-items";
import { resolveFamilyBusinessAssetValue } from "@/lib/tax-engine/deductions/family-business";
import { resolveEffectiveQualifiedHeirIds } from "@/lib/tax-engine/deductions/inheritance-farming-deduction";
import { computeLegalShares } from "@/lib/tax-engine/inheritance-legal-share";
import { gcd } from "@/lib/tax-engine/inheritance-legal-share";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { cohabitHouseholdRequirement } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { isCohabitDeductionEligibleHeir } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { isCohabitHouseItem } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { deductsCohabitSecuredDebt } from "@/lib/tax-engine/deductions/inheritance-deduction-items";
import type {
  DebtItem,
  DonorRelation,
  EstateItem,
  ExemptionCheckedItem,
  FarmingInheritanceInput,
  Heir,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

// ============================================================
// 공용 타입
// ============================================================

export interface DeductionSuggestion {
  /** 제안 금액 (원). 음수는 0으로 clamp. */
  value: number;
  /** 한 줄 요약 — 도출 근거 */
  reason: string;
  /** 산식 펼침 (여러 줄) — AutoSuggestBadge 토글에서 표시 */
  breakdown: string[];
  /** 도출 가능 여부 — false면 배지 미렌더 */
  isApplicable: boolean;
  /** 추가 안내 메시지 (legacy 모드 등) */
  notes?: string[];
}

// ============================================================
// 평가액 도출 (단일 진실 — 캐시된 평가 결과 우선)
// ============================================================

/**
 * EstateItem의 §22 합산 평가액 도출.
 *
 * 우선순위:
 *   1. marketValue (시가 직접 입력 — AN-2 보존: 명시값이 있으면 항상 우선)
 *   2. appraisedValue (감정평가액)
 *   3. 주식 카테고리(listed_stock·unlisted_stock): computeStockValuation(item) — 주식은 standardPrice를 쓰지 않는다(§63)
 *   4. standardPrice (기준시가 — 주식 외)
 *      — 상장 avg×shares / 비상장 V2 evaluateUnlistedStockV2 / V1 calcUnlistedStockPerShareValue
 *   5. 0 (도출 불가)
 *
 * Phase 0 수정 (2026-05-27):
 *   기존: 주식은 listedStockAvgPrice × listedStockShares 만 참조 → 비상장 V2·V1 누락
 *   변경: 주식 카테고리에서 명시 평가액이 없을 때 computeStockValuation으로 derive
 *   정책: marketValue useEffect 미러링 금지 (mirror-pattern). derive만 수행, store write 없음.
 *
 * export: 결과뷰(InheritanceTaxResultView)가 동일 함수를 재사용하도록 export 제공.
 * (단일 진실 — single-source-engine-helper 정책)
 */
export function getValuatedAmount(
  item: EstateItem,
  /** 상속개시일 — 주식 보충평가 평가기준일 (엔진과 같은 값 · U-18) */
  deathDate?: string,
): number {
  // J-1: §60 평가 우선순위(시가→감정가→기준시가→주식 보충평가→0)는 엔진 단일 진실로 통일.
  // 기존 5단계 로직과 동치(resolveEstateItemValue로 이동). family-business와 동일 소스 사용.
  return resolveEstateItemValue(item, deathDate);
}

/**
 * 영농자산의 평가액(차감 전)과 영농상속재산가액 기준액.
 *   - 평가액은 상속재산에 넣는 값과 같아야 한다 — 엔진 평가(§66 담보채권액 하한 포함)를 쓴다.
 *   - 영농법인 주식은 사업무관자산을 뺀다(§16⑤2호 — §15⑤2호 준용). 총자산 미입력 시 차감하지 않는다.
 */
function farmingItemAmounts(item: EstateItem, deathDate?: string): { raw: number; adjusted: number } {
  let raw: number;
  try {
    const [engineItem] = buildInheritanceEngineItems([item], deathDate || undefined);
    raw = resolveEngineValuatedAmount(engineItem, deathDate || undefined);
  } catch {
    raw = getValuatedAmount(item, deathDate); // 입력 중인 카드 — 평가 함수가 예외를 던진다
  }
  if (item.farmingCategory !== "corporate_stock" || !item.corporateTotalAssets) return { raw, adjusted: raw };
  return {
    raw,
    adjusted: calcCorporateStockAdjustedValue(
      raw,
      item.corporateTotalAssets,
      item.corporateNonBusinessAssets,
      deathDate,
    ).adjustedValue,
  };
}

function formatKrw(n: number): string {
  return n.toLocaleString("ko-KR");
}

// ============================================================
// A-4: 순 금융재산 §22 (필드 #2)
// ============================================================

/**
 * 순 금융재산 자동 도출 — 상증법 §22 + 시행령 §19①·④.
 *
 * 산식: Σ(resolveFinancialEligibility=true EstateItem 평가액)
 *       − Σ(resolveFinancialDebt=true DebtItem 금액)
 * 음수는 0으로 clamp (Math.max).
 *
 * legacy debts 모드(debtItems undefined)에서는 debts=0 + 안내 메시지.
 */
export function suggestNetFinancialAssets(
  estateItems: EstateItem[],
  debtItems: DebtItem[] | undefined,
  /** 상속개시일 — 엔진 §22 rows와 같은 평가기준일 (U-18) */
  deathDate?: string,
  /** 안내 문구용 — 한 금액으로 넣은 공과금·채무, 비과세·불산입 입력. 자동값에는 쓰지 않는다 */
  extra: { aggregateDebt?: number; exemptions?: ExemptionCheckedItem[]; decedentType?: "resident" | "non_resident" } = {},
): DeductionSuggestion {
  const eligibleAssets = estateItems.filter(resolveFinancialEligibility);
  const eligibleDebts = (debtItems ?? []).filter(resolveFinancialDebt);
  // 종류별 평가기 반영 — 시가류 칸만 보면 대여금·전환사채·전세보증금·신탁수익권이 0원(IB-1)
  const values = eligibleAssets.map((i) => tryResolveFormFinancialAssetValue(i, deathDate));
  const assets = values.reduce<number>((sum, v) => sum + (v ?? 0), 0);
  const debtItemsSum = eligibleDebts.reduce((sum, d) => sum + d.amount, 0);
  // 담보채무 §14 자동공제 중 금융채무(저당분)를 §22 순금융 차감에도 반영 (collateral-debt-auto-deduction)
  const collateralFinancial = sumCollateralFinancialDebt(
    deriveCollateralDebts(estateItems),
  );
  const debts = debtItemsSum + collateralFinancial;
  const value = Math.max(0, assets - debts);

  const breakdown: string[] = [
    `금융자산 합계: ${formatKrw(assets)}원 (${eligibleAssets.length}건)`,
    `금융채무 합계: ${formatKrw(debtItemsSum)}원 (${eligibleDebts.length}건)`,
    ...(collateralFinancial > 0
      ? [`담보채무(금융 저당) 차감: ${formatKrw(collateralFinancial)}원`]
      : []),
    `순 금융재산: ${formatKrw(value)}원`,
  ];

  const notes: string[] = [];
  if (collateralFinancial > 0) {
    notes.push(
      "🔒 자산 평가의 담보채무(금융 저당)가 §22 순금융재산 제안에 반영되었습니다. 순 금융재산 칸을 비워 두면 이 금액으로 계산합니다.",
    );
  }
  if (debtItems === undefined) {
    notes.push(
      "💡 부채 협의분할 모드를 켜면 §22 금융채무 차감을 자동 적용할 수 있습니다.",
    );
  }
  // 결과 「주의 사항」과 같은 문구 — 채무를 넣지 않았거나 금융재산이 없으면 달라질 것이 없다
  const resident = extra.decedentType !== "non_resident"; // 비거주자는 §22 공제가 없다
  if (value > 0 && resident) {
    if (!debtItems?.length && (extra.aggregateDebt ?? 0) > 0) notes.push(`⚠️ ${aggregateDebtFinancialNotice(extra.aggregateDebt!)}`);
    const exempt = exemptFinancialNotice((extra.exemptions ?? []).map((e) => ({ ruleId: e.ruleId, amount: e.claimedAmount })));
    if (exempt) notes.push(`⚠️ ${exempt}`);
  }
  const bond = resident ? excludedBondNotice(estateItems) : undefined;
  if (bond) notes.push(`⚠️ ${bond}`);
  const unfinished = values.some((v) => v === undefined);
  if (unfinished) {
    notes.push("⚠️ 입력이 끝나지 않아 평가액을 구하지 못한 금융재산은 0원으로 두었습니다. 상속재산 단계에서 입력을 마치세요.");
  }
  if (assets - debts < 0) {
    notes.push("⚠️ 차감 채무가 자산보다 큽니다 — 순 금융재산은 0원으로 처리됩니다.");
  }

  return {
    value,
    reason: "§22 대상 금융재산 − 금융채무",
    breakdown,
    // 제안할 금액이 없어도 알릴 것(기본으로 뺀 회사채·평가 중인 재산)이 있으면 배지를 보인다
    isApplicable: assets > 0 || debts > 0 || bond !== undefined || unfinished,
    notes: notes.length > 0 ? notes : undefined,
  };
}

// ============================================================
// A-5: 사전증여 증여재산공제 합계 §24 (필드 #9)
// ============================================================

const DONOR_RELATION_LABEL: Record<DonorRelation, string> = {
  spouse: "배우자",
  lineal_ascendant_adult: "직계존속(성년)",
  lineal_ascendant_minor: "직계존속(미성년)",
  lineal_descendant: "직계비속",
  other_relative: "기타친족",
  none: "비친족(공제 없음)",
};

/**
 * 사전증여 증여재산공제 합계 자동 도출 — §24 3호와 같은 산식(`priorGiftRelationDeductions`):
 * 관계별로 묶어 각 사전증여일의 §53 한도로 날짜순 순차 공제한다. 증여일이 빈 건은 합계에서 뺀다.
 */
export function suggestPriorGiftDeductionTotal(
  priorGifts: PriorGift[],
): DeductionSuggestion {
  if (priorGifts.length === 0) {
    return {
      value: 0,
      reason: "사전증여 없음",
      breakdown: [],
      isApplicable: false,
    };
  }

  const unknown = priorGifts.filter((g) => !g.doneeRelation);
  const undated = priorGifts.filter((g) => g.doneeRelation && !g.giftDate);
  const sumAmount = (rows: PriorGift[]) => rows.reduce((s, g) => s + g.giftAmount, 0);

  let total = 0;
  const breakdown: string[] = [];
  for (const [rel, group] of priorGiftRelationDeductions(priorGifts.filter((g) => g.giftDate))) {
    total += group.deduction;
    breakdown.push(
      `${DONOR_RELATION_LABEL[rel]}: 증여재산 ${formatKrw(group.giftAmount)}원 → 공제 ${formatKrw(group.deduction)}원`,
    );
  }

  const notes: string[] = [];
  if (unknown.length > 0) {
    notes.push(
      `⚠️ 수증자 관계 미입력 ${unknown.length}건(${formatKrw(sumAmount(unknown))}원)은 자동 합계에서 제외 — Step3에서 관계 입력 후 재제안 받으세요.`,
    );
  }
  if (undated.length > 0) {
    notes.push(
      `증여일 미입력 ${undated.length}건(${formatKrw(sumAmount(undated))}원)은 자동 합계에서 제외 — 증여일 입력 후 재제안 받으세요.`,
    );
  }
  breakdown.push(`사전증여 공제 합계: ${formatKrw(total)}원`);

  return {
    value: total,
    reason: "§53 관계별 한도 그룹 합산",
    breakdown,
    isApplicable: true,
    notes: notes.length > 0 ? notes : undefined,
  };
}

// ============================================================
// A-6: 가업상속재산가액 §18의2 (필드 #6)
// ============================================================

export function suggestFamilyBusinessValue(
  estateItems: EstateItem[],
  deathDate?: string,
): DeductionSuggestion {
  const eligible = estateItems.filter((i) => i.isFamilyBusinessAsset === true);
  if (eligible.length === 0) {
    return {
      value: 0,
      reason: "가업상속 자산 미지정",
      breakdown: [],
      isApplicable: false,
    };
  }
  // §15⑤ 단일 진실(엔진 deriveFamilyBusinessValue와 동일): corporate_stock 사업무관자산 차감(2호) +
  // 개인가업 담보채무 차감(1호). 종전에는 영농과 같은 함수를 써서 담보차감이 빠졌다.
  const value = eligible.reduce((sum, i) => sum + resolveFamilyBusinessAssetValue(i, deathDate), 0);
  return {
    value,
    reason: "가업 자산으로 표시한 자산 합산 (법인=사업무관자산·개인가업=담보채무 차감)",
    breakdown: eligible.map((i) => {
      const adj = resolveFamilyBusinessAssetValue(i, deathDate);
      const raw = getValuatedAmount(i, deathDate);
      const note = adj !== raw ? ` (사업무관자산·담보채무 차감 / 평가 ${formatKrw(raw)}원)` : "";
      return `${i.name}: ${formatKrw(adj)}원${note}`;
    }).concat([
      `가업재산 합계: ${formatKrw(value)}원`,
    ]),
    isApplicable: true,
  };
}

// ============================================================
// A-7+: 영농상속재산가액 §18의3 (필드 #5)
// ============================================================

const FARMING_CATEGORY_LABEL: Record<NonNullable<EstateItem["farmingCategory"]>, string> = {
  farmland: "농지",
  pasture: "초지",
  forest_land: "산림지",
  fishing_vessel: "어선",
  fishing_right: "어업권·양식업권",
  agricultural_building: "농업용 건축물",
  salt_field: "염전",
  corporate_stock: "법인 영농 주식",
};

/**
 * 상속개시일 기준 "2년 전" 날짜 문자열 반환 (§16⑤1호 자동판정 전용).
 *
 * string 조작만 사용 — Date·parseISO·new Date 금지 ([[feedback_api_date_serialize]]).
 * 윤년 2/29 edge(2024-02-29 → 2022-02-29): 드물어 무시 (실무상 2/28 또는 3/1로 보정 필요 시
 * 사용자가 수동 입력하면 됨 — 자동판정은 근사값으로 충분).
 *
 * @param deathDate YYYY-MM-DD 상속개시일
 * @returns YYYY-MM-DD (연도만 -2)
 */
export function twoYearsBefore(deathDate: string): string {
  const [y, m, d] = deathDate.split("-");
  return `${Number(y) - 2}-${m}-${d}`;
}

/**
 * 영농상속재산가액 자동 도출 (§18의3 + 시행령 §16⑤).
 * - estateItems 중 farmingCategory 지정된 자산 합
 * - §16⑤1호 — 담보채무 차감(`computeSecuredClaim`, 2026.2.27. 이후 상속분). 평가액은 상속재산에 넣은 값과 같다(§66 하한 포함)
 * - 30억 cap은 엔진에서 적용 (본 헬퍼는 한도 적용 전 값 반환)
 * - 자격자 분배분만 합산 (§16⑤ 본문) — resolveEffectiveQualifiedHeirIds 단일진실로 자격자 도출:
 *   heirAssessments(부록A 자동도출)·명시 qualifiedHeirIds 모두 반영 (C-14 — 자동도출 모드 미필터 정정).
 * - 협의분할을 입력하지 않은 자산은 자격자의 법정상속분만 (사용자 결정 2026-12-25 — 배우자 실제 상속액·상속인별 배부표와 같은 기준).
 *   자격자를 정하지 않았으면(undefined) 모두 자격자로 보아 전액.
 */
export function suggestFarmingAssetValue(
  estateItems: EstateItem[],
  farming?: FarmingInheritanceInput,
  deathDate?: string,
  /**
   * 상속인·수유자 전체 — 수유자 등 상속인이 아닌 사람의 몫을 빼고(§16③⑤ 「상속인」), 나누지 않은 자산에서 자격자의
   * 법정상속분을 구한다. 생략하면 상속인 여부를 가리지 않고, 자격자가 정해진 미분할 자산은 0이다.
   */
  heirs?: Heir[],
): DeductionSuggestion {
  // D4: §16⑤1호 2년 영농사용 판정 헬퍼 — 자동판정(farmingUseStartDate) 우선, 수동 boolean fallback
  // KoreanLaw 검증 2026-06-04: "상속개시일 2년 전부터 영농에 사용한 자산" (취득일 기준 아님 — 조심2014중4319)
  const twoYearsBeforeDate = deathDate ? twoYearsBefore(deathDate) : undefined;
  const isFarmingTwoYearMet = (i: EstateItem): boolean => {
    if (i.farmingUseStartDate !== undefined && twoYearsBeforeDate !== undefined) {
      // 자동판정: 영농 사용 개시일이 "2년 전" 이전이면 충족 (string 비교 YYYY-MM-DD)
      return i.farmingUseStartDate <= twoYearsBeforeDate;
    }
    // fallback: 수동 boolean (farmingUseStartDate 미입력 시)
    // undefined=충족 가정(legacy 호환), false=제외
    return i.farmingUsedTwoYears !== false;
  };

  const eligible = estateItems.filter((i) => {
    if (i.farmingCategory === undefined) return false;
    // PR-RE-1: §16⑤마목 단서 — 마을어업·협동양식업 면허 제외
    if (i.farmingCategory === "fishing_right" && i.fishingLicenseExcluded === true) {
      return false;
    }
    // D4: §16⑤1호 본문 — 자동판정(farmingUseStartDate) 우선, 수동 fallback
    if (!isFarmingTwoYearMet(i)) return false;
    return true;
  });
  const excludedFishing = estateItems.filter(
    (i) => i.farmingCategory === "fishing_right" && i.fishingLicenseExcluded === true,
  );
  const excludedTwoYear = estateItems.filter(
    (i) => i.farmingCategory !== undefined && !isFarmingTwoYearMet(i),
  );
  // G3: §16⑤1호 담보채무 차감 — 2026.2.27 이후 상속분부터 (시행령 부칙5). string 비교, deathDate undefined=차감(legacy)
  const applyMortgage = deathDate === undefined || deathDate >= "2026-02-27";
  if (eligible.length === 0) {
    // 자동판정 제외 or 수동 제외된 경우에도 notes 안내 생성
    const earlyNotes: string[] = [];
    if (excludedTwoYear.length > 0) {
      const autoExcluded = excludedTwoYear.filter(
        (i) => i.farmingUseStartDate !== undefined && twoYearsBeforeDate !== undefined,
      );
      const manualExcluded = excludedTwoYear.length - autoExcluded.length;
      if (autoExcluded.length > 0) {
        earlyNotes.push(
          `ℹ️ 영농 사용 개시일이 상속개시 2년 이내인 자산 ${autoExcluded.length}건 제외 (§16⑤1호 자동판정)`,
        );
      }
      if (manualExcluded > 0) {
        earlyNotes.push(
          `ℹ️ '상속개시일 2년 전부터 영농 사용' 미충족 ${manualExcluded}건 제외 (§16⑤1호, 수동 설정)`,
        );
      }
    }
    return {
      value: 0,
      reason: earlyNotes.length > 0 ? "영농 자산 미지정 (2년 미충족 제외)" : "영농 자산 미지정",
      breakdown: [],
      isApplicable: false,
      notes: earlyNotes.length > 0 ? earlyNotes : undefined,
    };
  }
  // C-14: 엔진 단일진실. heirAssessments(부록A) 자동도출·명시 override 모두 반영 →
  // 자동도출 모드에서 미자격 상속인 분배분이 그대로 합산되던 갭 해소 (§16⑤ 본문).
  const qualifiedIds = farming
    ? resolveEffectiveQualifiedHeirIds(farming, deathDate)
    : undefined;
  const useAllocation = qualifiedIds !== undefined;
  // 나누지 않은 자산에서 자격자가 받을 몫 (민법 §1009 — 상속포기자·수유자는 0)
  const legal = computeLegalShares(heirs ?? []);
  const statutoryIds = heirs ? statutoryHeirIds(heirs) : undefined;
  /** 이 사람이 받은 몫을 넣는가 — 상속인이면서 자격자(자격자를 정하지 않았으면 상속인 전원) */
  const counts = (heirId: string) =>
    (statutoryIds?.has(heirId) ?? true) && (qualifiedIds?.includes(heirId) ?? true);
  const qualifiedNumerator = legal.shares.reduce(
    (sum, s) => sum + (qualifiedIds?.includes(s.heirId) ? s.numerator : 0),
    0,
  );
  const shareGcd = gcd(qualifiedNumerator, legal.denominator);
  const qualifiedShare = `${qualifiedNumerator / shareGcd}/${legal.denominator / shareGcd}`; // 표시용 약분

  let totalValue = 0;
  let totalMortgage = 0;
  let undividedCount = 0;
  let leaseDeducted = false;
  let nonHeirExcluded = false;
  const breakdown: string[] = [];
  for (const item of eligible) {
    const { raw, adjusted: fullValue } = farmingItemAmounts(item, deathDate);
    let itemValue = fullValue;
    // 담보채무는 §16⑤1호(개인 영농 자산)에서만 뺀다 — 2호(법인 주식)에는 빼는 규정이 없다.
    //   같은 문언의 가업 §15⑤1호·§66 평가 하한과 같은 금액(저당 − 신용보증 + 임대보증금)을 쓴다.
    //   평가액이 이 금액 이상이라 자산마다 0 아래로 내려가지 않고, 다른 자산의 가액도 줄이지 않는다.
    const deductible = applyMortgage && item.farmingCategory !== "corporate_stock" ? computeSecuredClaim(item) : 0;
    let itemMortgage = deductible;
    const allocations = item.heirAllocations?.length ? item.heirAllocations : undefined;
    const givenToNonHeir = allocations?.some((a) => a.amount > 0 && statutoryIds?.has(a.heirId) === false) ?? false;
    if (givenToNonHeir) nonHeirExcluded = true;

    if (useAllocation && qualifiedIds!.length === 0) {
      // 받을 자격자가 없다 — 협의분할 유무와 관계없이 0 (§16⑤ 본문)
      itemValue = 0;
      itemMortgage = 0;
    } else if (allocations && (useAllocation || givenToNonHeir)) {
      // 자격자(상속인) 분배분만 합산 (§16⑤ 본문)
      itemValue = allocations.filter((a) => counts(a.heirId)).reduce((sum, a) => sum + a.amount, 0);
      // 담보채무도 자격자 분배 비율로 차감 — G3 시행시기 게이트(applyMortgage) 동일 적용(2026-12-14)
      const totalAllocated = allocations.reduce((s, a) => s + a.amount, 0);
      itemMortgage =
        totalAllocated > 0
          ? safeMultiplyThenDivide(deductible, itemValue, totalAllocated) // 비율 먼저 곱하면 1원 과소(2026-12-14)
          : 0;
      // 배분 금액은 사업무관자산을 빼기 전 평가액 기준 — 같은 비율로 줄인다 (§16⑤2호)
      if (fullValue !== raw && raw > 0) itemValue = safeMultiplyThenDivide(itemValue, fullValue, raw);
    } else if (useAllocation) {
      itemValue = safeMultiplyThenDivide(fullValue, qualifiedNumerator, legal.denominator);
      itemMortgage = safeMultiplyThenDivide(deductible, qualifiedNumerator, legal.denominator);
      undividedCount += 1;
    }
    if (itemMortgage > 0 && (item.leaseDeposit ?? 0) > 0) leaseDeducted = true;
    totalValue += itemValue;
    totalMortgage += itemMortgage;
    const label = FARMING_CATEGORY_LABEL[item.farmingCategory!];
    const sourceNote = !useAllocation && !givenToNonHeir
      ? ""
      : allocations
        ? ` (자격자 분배 / 전체 ${formatKrw(fullValue)}원)`
        : qualifiedNumerator > 0 && qualifiedNumerator < legal.denominator
          ? ` (자격자 법정상속분 ${qualifiedShare}, 전체 ${formatKrw(fullValue)}원)`
          : "";
    breakdown.push(
      `${label} ${item.name || "(자산명 미입력)"}: ${formatKrw(itemValue)}원${sourceNote}` +
        (itemMortgage > 0 ? ` − 담보채무 ${formatKrw(itemMortgage)}원` : ""),
    );
  }
  const value = Math.max(0, totalValue - totalMortgage);
  breakdown.push(
    applyMortgage
      ? `영농자산 합계: ${formatKrw(value)}원 (자산 ${formatKrw(totalValue)} − 담보 ${formatKrw(totalMortgage)}, 30억 한도 적용 전)`
      : `영농자산 합계: ${formatKrw(value)}원 (30억 한도 적용 전)`,
  );
  const notes: string[] = [];
  if (value > 3_000_000_000) {
    notes.push("💡 30억 한도 적용 시 공제액 = 30억 (§18의3①)");
  }
  if (useAllocation && qualifiedIds!.length === 0) {
    notes.push("⚠️ 자격 충족 상속인 0명 — 영농상속재산가액 0 (§16⑤ 본문)");
  }
  if (nonHeirExcluded) {
    notes.push("ℹ️ 상속인이 아닌 사람(수유자 등)이 받은 영농자산은 뺐습니다 (§16⑤ 「상속인이 받거나 받을 상속재산」)");
  }
  if (undividedCount > 0 && qualifiedNumerator === 0) {
    notes.push(
      `ℹ️ 자격 충족으로 정한 사람에게 법정상속분이 없어(상속포기·수유자·후순위 상속인) 협의분할을 입력하지 않은 영농자산 ${undividedCount}건은 0원으로 넣었습니다. 실제로 받으면 자산 카드에서 협의분할을 입력하세요.`,
    );
  } else if (undividedCount > 0 && qualifiedNumerator < legal.denominator) {
    notes.push(
      `ℹ️ 협의분할을 입력하지 않은 영농자산 ${undividedCount}건은 자격 충족 상속인의 법정상속분(${qualifiedShare})만 넣었습니다. 실제로 받는 금액이 다르면 자산 카드에서 협의분할을 입력하세요.`,
    );
  }
  if (leaseDeducted) {
    notes.push(
      "ℹ️ 임대보증금도 그 자산에 담보된 채무로 보아 뺐습니다(가업상속공제와 같은 기준). 영농상속공제에서 직접 다룬 해석례는 찾지 못했습니다(확인 필요).",
    );
  }
  if (excludedFishing.length > 0) {
    notes.push(
      `ℹ️ 마을어업·협동양식업 면허 ${excludedFishing.length}건 제외 (§16⑤마목 단서)`,
    );
  }
  if (excludedTwoYear.length > 0) {
    const autoExcluded = excludedTwoYear.filter(
      (i) => i.farmingUseStartDate !== undefined && twoYearsBeforeDate !== undefined,
    );
    const manualExcluded = excludedTwoYear.length - autoExcluded.length;
    if (autoExcluded.length > 0) {
      notes.push(
        `ℹ️ 영농 사용 개시일이 상속개시 2년 이내인 자산 ${autoExcluded.length}건 제외 (§16⑤1호 자동판정)`,
      );
    }
    if (manualExcluded > 0) {
      notes.push(
        `ℹ️ '상속개시일 2년 전부터 영농 사용' 미충족 ${manualExcluded}건 제외 (§16⑤1호, 수동 설정)`,
      );
    }
  }
  if (!applyMortgage) {
    notes.push(
      // 종전 §16⑤1호(2025.10.1. 시행본)는 「영농에 사용한 자산의 가액」뿐 — 직접 입력도 차감 전 금액(2026-12-15)
      "ℹ️ 2026.2.27. 전 상속개시 — 종전 시행령 §16⑤1호에는 담보채무를 빼는 규정이 없습니다(부칙 <대통령령 제36131호> 제5조). 직접 입력할 때도 담보채무를 빼지 않은 금액을 넣으세요.",
    );
  }
  const mortgageReason = applyMortgage ? " − 담보채무" : "";
  return {
    value,
    reason: useAllocation
      ? `영농상속 자산 합 (자격자 분배분)${mortgageReason} (시행령 §16⑤)`
      : `영농상속 자산 합${mortgageReason} (시행령 §16⑤)`,
    breakdown,
    isApplicable: true,
    notes: notes.length > 0 ? notes : undefined,
  };
}

// ============================================================
// A-9: 동거주택 후보 §23의2 (필드 #3)
// ============================================================

export interface CohabitHouseCandidate {
  itemId: string;
  name: string;
  /** 상속주택가액 — 상속재산 평가액(getValuatedAmount, §60 시가 우선) */
  houseValue: number;
}

export interface CohabitHouseCandidates {
  candidates: CohabitHouseCandidate[];
  /**
   * 동거를 선언한 공제 대상 상속인(`isCohabitDeductionEligibleHeir`)이 있는지 — 엔진·편집 카드와 같은 술어.
   * 하위 호환을 위해 필드명 hasCohabitantChild 유지.
   */
  hasCohabitantChild: boolean;
  /** 도출 가능 여부 — 후보 1건 이상 + 동거 상속인 존재 */
  isApplicable: boolean;
}

/** 동거를 선언한 §23의2 공제 대상 상속인이 있는가 */
const hasCohabitDeductionHeir = (heirs: Heir[], deathDate?: string) =>
  heirs.some((h) => h.isCohabitant === true && isCohabitDeductionEligibleHeir(h, heirs, deathDate));

/**
 * 동거주택 §23의2 후보 자산 도출.
 * - 주택 카테고리(real_estate_apartment·real_estate_building)
 * - 상속재산 평가액 1원 이상 — §23의2① 「상속주택가액」. deriveCohabitHouseStdPrice와 같은 기준
 *   (종전 standardPrice 고정은 시가만 입력한 주택을 후보에서 뺐다)
 * - 동거를 선언한 공제 대상 상속인 존재 (앞 순위가 생겨 상속인이 아니게 된 손자녀는 값이 남아 있어도 세지 않는다)
 */
export function suggestCohabitHouseCandidates(
  estateItems: EstateItem[],
  heirs: Heir[],
  /** 상속개시일 — 평가기준일 (getValuatedAmount와 같은 값) */
  deathDate?: string,
): CohabitHouseCandidates {
  const hasCohabitantChild = hasCohabitDeductionHeir(heirs, deathDate);
  const candidates: CohabitHouseCandidate[] = [];
  for (const item of estateItems) {
    if (
      item.category !== "real_estate_apartment" &&
      item.category !== "real_estate_building"
    ) {
      continue;
    }
    const houseValue = getValuatedAmount(item, deathDate);
    if (houseValue <= 0) {
      continue;
    }
    candidates.push({
      itemId: item.id,
      name: item.name || "(자산명 미입력)",
      houseValue,
    });
  }
  return {
    candidates,
    hasCohabitantChild,
    isApplicable: candidates.length > 0 && hasCohabitantChild,
  };
}

// ============================================================
// A-9+: 상속주택가액 자동도출 §23의2 (필드 #3, v3)
// ============================================================

/**
 * §23의2 상속주택가액 자동도출.
 * - `isCohabitantHouse === true` 단일 주택 자산. 복수면 자동도출 포기(isApplicable=false, §23의2 1세대1주택).
 * - `value = 상속재산 평가액`(getValuatedAmount — §60 시가 → 감정가 → 기준시가 순, **gross — 담보채무 차감 금지**).
 *   §23의2① 본문이 「상속주택가액」이라 상속재산으로 평가한 가액을 쓴다(종전 standardPrice 고정은 시가만 입력하면
 *   0, 시가·기준시가 둘 다 입력하면 기준시가로 공제했다). securedDebt = mortgageAmount.
 *   ★ E-1: §23의2① 담보채무 차감은 엔진 calcCohabitationDeduction(deductions.ts:294)이 단일 수행.
 *   derive가 또 빼면 이중차감(5억·저당1억 → 공제 3억, 정답 4억).
 * - 담보채무 = 저당 등 담보권 설정 채무만(KoreanLaw §23의2① mst 276123 검증). 일반 임대보증금(무담보) 제외.
 * - heirs: 동거를 선언한 공제 대상 상속인 존재 여부 (`hasCohabitDeductionHeir`).
 */
export function deriveCohabitHouseStdPrice(
  estateItems: EstateItem[],
  heirs: Heir[],
  /** 상속개시일 — 평가기준일 (getValuatedAmount와 같은 값) */
  deathDate?: string,
): DeductionSuggestion & { securedDebt: number } {
  const houses = estateItems.filter(isCohabitHouseItem);
  const hasCohabitantChild = hasCohabitDeductionHeir(heirs, deathDate);

  if (houses.length === 0) {
    return {
      value: 0,
      securedDebt: 0,
      reason: "동거주택 미지정",
      breakdown: [],
      isApplicable: false,
    };
  }
  if (houses.length > 1) {
    return {
      value: 0,
      securedDebt: 0,
      reason: "동거주택 복수 지정 — 1건만 선택",
      breakdown: houses.map(
        (h) => `${h.name || "(자산명 미입력)"}: ${formatKrw(getValuatedAmount(h, deathDate))}원`,
      ),
      isApplicable: false,
      notes: ["⚠️ §23의2는 1세대 1주택 — 동거주택을 1건만 지정하세요."],
    };
  }

  const h = houses[0];
  const houseValue = getValuatedAmount(h, deathDate);
  if (houseValue <= 0) {
    return {
      value: 0,
      securedDebt: 0,
      reason: "상속주택가액 미입력",
      breakdown: [],
      isApplicable: false,
      notes: ["주택 자산의 평가액(시가 또는 기준시가)을 입력하세요."],
    };
  }

  // §23의2① "담보된 피상속인 채무" = 저당 등 담보권 설정 채무(임대보증금 제외).
  const securedDebt = deductsCohabitSecuredDebt(deathDate) ? (h.mortgageAmount ?? 0) : 0;

  const breakdown: string[] = [
    `상속주택가액: ${formatKrw(houseValue)}원`,
    ...(securedDebt > 0
      ? [`§23의2① 담보채무(저당) 차감: ${formatKrw(securedDebt)}원`]
      : []),
  ];
  const notes: string[] = [];
  if (!hasCohabitantChild) {
    notes.push(
      `ⓘ 동거로 표시된 자녀 상속인이 없습니다 — §23의2 10년 동거와 ${cohabitHouseholdRequirement(deathDate)} 요건을 확인하세요.`,
    );
  }

  return {
    value: houseValue, // ★ gross — securedDebt 차감은 엔진 단일 수행
    securedDebt,
    reason: "상속주택가액 자동도출 (§23의2)",
    breakdown,
    isApplicable: true,
    notes: notes.length > 0 ? notes : undefined,
  };
}
