/**
 * 영농상속재산가액(§18의3 + 시행령 §16⑤) 자동 도출.
 *
 * `inheritance-deduction-suggest`에서 다시 내보낸다. 금융재산공제 §22② 검사(`section22-major-shareholder-conflict`)도
 * 이 값을 읽는데, 그쪽이 suggest 모듈을 직접 import하면 순환(suggest → financial-deduction-notices → §22② 검사)이 된다.
 */
import { farmingDecreeText } from "@/lib/tax-engine/data/farming-decree-article";
import type { DeductionSuggestion } from "@/lib/calc/inheritance-deduction-suggest";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import { computeSecuredClaim } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { farmingAssetExclusion } from "@/lib/calc/farming-asset-eligibility";
import { farmingItemAmounts } from "@/lib/calc/farming-item-amounts";
import { farmingStockTwoYearNote } from "@/lib/calc/farming-asset-eligibility";
import { farmingExclusionNotes } from "@/lib/calc/farming-asset-eligibility";
import { farmingMissingAcquisitionNote } from "@/lib/calc/farming-asset-eligibility";
import { farmingWholeTransferCheck } from "@/lib/calc/farming-asset-eligibility";
import { farmingQualificationRequiredIssue } from "@/lib/calc/inheritance-farming-issue";
import { resolveFarmingDeductionLimit } from "@/lib/tax-engine/data/farming-deduction-limit";
import { formatFarmingLimit } from "@/lib/tax-engine/data/farming-deduction-limit";
import { resolveEffectiveQualifiedHeirIds } from "@/lib/tax-engine/deductions/inheritance-farming-deduction";
import { computeLegalShares } from "@/lib/tax-engine/inheritance-legal-share";
import { gcd } from "@/lib/tax-engine/inheritance-legal-share";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type {
  EstateItem,
  FarmingInheritanceInput,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { HeirAllocation } from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";

function formatKrw(n: number): string {
  return n.toLocaleString("ko-KR");
}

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

/** 영농상속재산가액에 넣는 자산 1건의 몫 — 자동 합산과 별지 제2호서식 가-1·가-2가 함께 쓴다 */
export interface FarmingAssetRow {
  item: EstateItem;
  /** 평가액 (사업무관자산 차감 전) */
  rawValue: number;
  /** 평가액 (사업무관자산 차감 후) */
  fullValue: number;
  /** 자격자 몫, 사업무관자산 차감 전 */
  grossValue: number;
  /** 자격자 몫, 사업무관자산 차감 후 (담보채무 빼기 전) */
  value: number;
  /** 자격자 몫에서 빼는 담보채무 */
  mortgage: number;
  /** 협의분할에서 센 분배분 — 분배분 합산 경로만 */
  qualifiedAllocations?: HeirAllocation[];
  givenToNonHeir: boolean;
  /** 협의분할이 없어 자격자의 법정상속분만 넣었는가 */
  undivided: boolean;
}

// G3: §16⑤1호 담보채무 차감 — 2026.2.27 이후 상속분부터 (시행령 부칙5). string 비교, deathDate undefined=차감(legacy)
const appliesFarmingMortgage = (deathDate?: string): boolean =>
  deathDate === undefined || deathDate >= "2026-02-27";

/** 누구의 몫을 넣는가 */
function farmingShareContext(farming?: FarmingInheritanceInput, deathDate?: string, heirs?: Heir[]) {
  // C-14: 엔진 단일진실. heirAssessments(부록A) 자동도출·명시 override 모두 반영 →
  // 자동도출 모드에서 미자격 상속인 분배분이 그대로 합산되던 갭 해소 (§16⑤ 본문).
  const qualifiedIds = farming
    ? resolveEffectiveQualifiedHeirIds(farming, deathDate)
    : undefined;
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
  return { qualifiedIds, statutoryIds, counts, qualifiedNumerator, denominator: legal.denominator };
}

/** 영농상속재산가액에 넣는 자산별 몫 — 인자는 `suggestFarmingAssetValue`와 같다 */
export function farmingAssetRows(
  estateItems: EstateItem[],
  farming?: FarmingInheritanceInput,
  deathDate?: string,
  heirs?: Heir[],
): FarmingAssetRow[] {
  const eligible = estateItems.filter(
    (i) => i.farmingCategory !== undefined && farmingAssetExclusion(i, farming?.type, deathDate) === null,
  );
  const applyMortgage = appliesFarmingMortgage(deathDate);
  const { qualifiedIds, statutoryIds, counts, qualifiedNumerator, denominator } = farmingShareContext(
    farming,
    deathDate,
    heirs,
  );
  const useAllocation = qualifiedIds !== undefined;
  return eligible.map((item): FarmingAssetRow => {
    const { raw, adjusted: fullValue } = farmingItemAmounts(item, deathDate);
    let itemValue = fullValue;
    let grossValue = raw;
    // 담보채무는 §16⑤1호(개인 영농 자산)에서만 뺀다 — 2호(법인 주식)에는 빼는 규정이 없다.
    //   같은 문언의 가업 §15⑤1호·§66 평가 하한과 같은 금액(저당 − 신용보증 + 임대보증금)을 쓴다.
    //   평가액이 이 금액 이상이라 자산마다 0 아래로 내려가지 않고, 다른 자산의 가액도 줄이지 않는다.
    const deductible = applyMortgage && item.farmingCategory !== "corporate_stock" ? computeSecuredClaim(item) : 0;
    let itemMortgage = deductible;
    let qualifiedAllocations: HeirAllocation[] | undefined;
    let undivided = false;
    const allocations = item.heirAllocations?.length ? item.heirAllocations : undefined;
    const givenToNonHeir = allocations?.some((a) => a.amount > 0 && statutoryIds?.has(a.heirId) === false) ?? false;

    if (useAllocation && qualifiedIds!.length === 0) {
      // 받을 자격자가 없다 — 협의분할 유무와 관계없이 0 (§16⑤ 본문)
      itemValue = 0;
      grossValue = 0;
      itemMortgage = 0;
    } else if (allocations && (useAllocation || givenToNonHeir)) {
      // 자격자(상속인) 분배분만 합산 (§16⑤ 본문)
      qualifiedAllocations = allocations.filter((a) => counts(a.heirId));
      itemValue = qualifiedAllocations.reduce((sum, a) => sum + a.amount, 0);
      grossValue = itemValue;
      // 담보채무도 자격자 분배 비율로 차감 — G3 시행시기 게이트(applyMortgage) 동일 적용(2026-12-14)
      const totalAllocated = allocations.reduce((s, a) => s + a.amount, 0);
      itemMortgage =
        totalAllocated > 0
          ? safeMultiplyThenDivide(deductible, itemValue, totalAllocated) // 비율 먼저 곱하면 1원 과소(2026-12-14)
          : 0;
      // 배분 금액은 사업무관자산을 빼기 전 평가액 기준 — 같은 비율로 줄인다 (§16⑤2호)
      if (fullValue !== raw && raw > 0) itemValue = safeMultiplyThenDivide(itemValue, fullValue, raw);
    } else if (useAllocation) {
      itemValue = safeMultiplyThenDivide(fullValue, qualifiedNumerator, denominator);
      grossValue = safeMultiplyThenDivide(raw, qualifiedNumerator, denominator);
      itemMortgage = safeMultiplyThenDivide(deductible, qualifiedNumerator, denominator);
      undivided = true;
    }
    return {
      item,
      rawValue: raw,
      fullValue,
      grossValue,
      value: itemValue,
      mortgage: itemMortgage,
      qualifiedAllocations,
      givenToNonHeir,
      undivided,
    };
  });
}

/**
 * 영농상속재산가액 자동 도출 (§18의3 + 시행령 §16⑤).
 * - estateItems 중 farmingCategory 지정된 자산 합
 * - §16⑤1호 — 담보채무 차감(`computeSecuredClaim`, 2026.2.27. 이후 상속분). 평가액은 상속재산에 넣은 값과 같다(§66 하한 포함)
 * - 넣는 자산 판정은 `farming-asset-eligibility.ts` (영농 유형·취득일·사용 개시일·마을어업)
 * - 한도 cap은 엔진에서 적용 (본 헬퍼는 한도 적용 전 값 반환)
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
  /** 「누가 영농 상속인인지」 차단 안내를 ⑧과 같은 조건으로 내기 위한 값 — 비거주자 여부·「영농상속재산가액」 직접 입력값 */
  gate?: { decedentType?: InheritanceTaxInput["decedentType"]; typedValue?: number },
): DeductionSuggestion {
  const classified = estateItems.filter((i) => i.farmingCategory !== undefined);
  const eligible = classified.filter((i) => farmingAssetExclusion(i, farming?.type, deathDate) === null);
  const stockNote = farmingStockTwoYearNote(classified, farming?.type, deathDate);
  const exclusionNotes = [
    ...farmingExclusionNotes(classified, farming?.type, deathDate),
    ...(stockNote ? [stockNote] : []),
  ].map((n) => `ℹ️ ${n}`);
  const applyMortgage = appliesFarmingMortgage(deathDate);
  if (eligible.length === 0) {
    return {
      value: 0,
      reason: exclusionNotes.length > 0 ? "영농 자산 미지정 (요건 미충족 제외)" : "영농 자산 미지정",
      breakdown: [],
      isApplicable: false,
      notes: exclusionNotes.length > 0 ? exclusionNotes : undefined,
    };
  }
  const { qualifiedIds, qualifiedNumerator, denominator } = farmingShareContext(farming, deathDate, heirs);
  const useAllocation = qualifiedIds !== undefined;
  const shareGcd = gcd(qualifiedNumerator, denominator);
  const qualifiedShare = `${qualifiedNumerator / shareGcd}/${denominator / shareGcd}`; // 표시용 약분

  let totalValue = 0;
  let totalMortgage = 0;
  let undividedCount = 0;
  let leaseDeducted = false;
  let nonHeirExcluded = false;
  const breakdown: string[] = [];
  for (const row of farmingAssetRows(estateItems, farming, deathDate, heirs)) {
    const { item, fullValue, givenToNonHeir } = row;
    const itemValue = row.value;
    const itemMortgage = row.mortgage;
    const allocations = item.heirAllocations?.length ? item.heirAllocations : undefined;
    if (givenToNonHeir) nonHeirExcluded = true;
    if (row.undivided) undividedCount += 1;
    if (itemMortgage > 0 && (item.leaseDeposit ?? 0) > 0) leaseDeducted = true;
    totalValue += itemValue;
    totalMortgage += itemMortgage;
    const label = FARMING_CATEGORY_LABEL[item.farmingCategory!];
    const sourceNote = !useAllocation && !givenToNonHeir
      ? ""
      : allocations
        ? ` (자격자 분배 / 전체 ${formatKrw(fullValue)}원)`
        : qualifiedNumerator > 0 && qualifiedNumerator < denominator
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
      ? `영농자산 합계: ${formatKrw(value)}원 (자산 ${formatKrw(totalValue)} − 담보 ${formatKrw(totalMortgage)}, ${formatFarmingLimit(deathDate)} 한도 적용 전)`
      : `영농자산 합계: ${formatKrw(value)}원 (${formatFarmingLimit(deathDate)} 한도 적용 전)`,
  );
  const notes: string[] = [];
  const limitText = formatFarmingLimit(deathDate);
  if (value > resolveFarmingDeductionLimit(deathDate)) {
    notes.push(`💡 ${limitText} 한도 적용 시 공제액 = ${limitText} (${shortArticle(inheritanceDeductionArticles(deathDate).farmingAmount)})`);
  }
  if (useAllocation && qualifiedIds!.length === 0) {
    notes.push("⚠️ 자격 충족 상속인 0명 — 영농상속재산가액 0 (§16⑤ 본문)");
  }
  if (nonHeirExcluded) {
    notes.push("ℹ️ 상속인이 아닌 사람(수유자 등)이 받은 영농자산은 뺐습니다 (§16⑤ 「상속인이 받거나 받을 상속재산」)");
  }
  // 값은 바꾸지 않는다 — 0 처리는 엔진이 해서 직접 입력한 금액도 함께 막힌다
  const whole = farmingWholeTransferCheck(classified, farming, deathDate, heirs, qualifiedIds);
  // 2016.2.5. 전 「전부」 요건에 걸리면 0원이라 「법정상속분만 넣었습니다」를 적지 않는다
  const undividedToExplain = whole.reason ? 0 : undividedCount;
  if (undividedToExplain > 0 && qualifiedNumerator === 0) {
    notes.push(
      `ℹ️ 자격 충족으로 정한 사람에게 법정상속분이 없어(상속포기·수유자·후순위 상속인) 협의분할을 입력하지 않은 영농자산 ${undividedCount}건은 0원으로 넣었습니다. 실제로 받으면 자산 카드에서 협의분할을 입력하세요.`,
    );
  } else if (undividedToExplain > 0 && qualifiedNumerator < denominator) {
    notes.push(
      `ℹ️ 협의분할을 입력하지 않은 영농자산 ${undividedCount}건은 자격 충족 상속인의 법정상속분(${qualifiedShare})만 넣었습니다. 실제로 받는 금액이 다르면 자산 카드에서 협의분할을 입력하세요.`,
    );
  }
  if (leaseDeducted) {
    notes.push(
      "ℹ️ 임대보증금도 그 자산에 담보된 채무로 보아 뺐습니다(가업상속공제와 같은 기준). 영농상속공제에서 직접 다룬 해석례는 찾지 못했습니다(확인 필요).",
    );
  }
  notes.push(...exclusionNotes);
  if (whole.reason) notes.push(`⚠️ ${whole.reason} — 공제되지 않습니다`);
  if (whole.notice) notes.push(`ℹ️ ${whole.notice}`);
  // 영농 상속인 미상 — ⑧과 같은 술어. 계산을 누르기 전에 알린다
  const farmingUnknown = farmingQualificationRequiredIssue({
    deathDate: deathDate ?? "",
    decedentType: gate?.decedentType ?? "resident",
    estateItems: classified,
    heirs: heirs ?? [],
    deductionInput: { farming, farmingAssetValue: gate?.typedValue ?? value },
  });
  if (farmingUnknown) notes.push(`⚠️ ${farmingUnknown}`);
  const missingAcquisition = farmingMissingAcquisitionNote(classified, farming?.type, deathDate);
  if (missingAcquisition) notes.push(`ℹ️ ${missingAcquisition}`);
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
      ? farmingDecreeText(`영농상속 자산 합 (자격자 분배분)${mortgageReason} (시행령 §16⑤)`, deathDate)
      : farmingDecreeText(`영농상속 자산 합${mortgageReason} (시행령 §16⑤)`, deathDate),
    breakdown,
    isApplicable: true,
    notes: notes.length > 0 ? notes.map((n) => farmingDecreeText(n, deathDate)) : undefined,
  };
}
