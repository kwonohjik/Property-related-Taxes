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
import { sumCollateralFinancialDebt } from "@/lib/tax-engine/inheritance-collateral-debt";
import { priorGiftRelationDeductions } from "@/lib/tax-engine/deductions/inheritance-deduction-limit";
import { resolveEstateItemValue } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { computeEffectiveValuation } from "@/lib/calc/estate-item-valuation";
import { resolveFamilyBusinessAssetValue } from "@/lib/tax-engine/deductions/family-business";
import { familyBusinessAssetValuation } from "@/lib/tax-engine/deductions/family-business-value";
import { cohabitHouseholdRequirement } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { isCohabitDeductionEligibleHeir } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { isCohabitHouseItem } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { deductsCohabitSecuredDebt } from "@/lib/tax-engine/deductions/inheritance-deduction-items";
// 영농상속재산가액(§18의3)은 §22② 검사도 읽는다 — 순환을 피해 별도 파일에 둔다
export { suggestFarmingAssetValue } from "@/lib/calc/farming-asset-value-suggest";
import type {
  DebtItem,
  DonorRelation,
  EstateItem,
  ExemptionCheckedItem,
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
    reason: "가업 자산으로 표시한 자산 합산 (법인=사업무관자산·개인가업=임대 부분·담보채무 차감)",
    breakdown: eligible.map((i) => {
      const adj = resolveFamilyBusinessAssetValue(i, deathDate);
      const raw = familyBusinessAssetValuation(i, deathDate);
      const note = adj !== raw ? ` (사업무관자산·임대 부분·담보채무 차감 / 평가 ${formatKrw(raw)}원)` : "";
      return `${i.name}: ${formatKrw(adj)}원${note}`;
    }).concat([
      `가업재산 합계: ${formatKrw(value)}원`,
    ]),
    isApplicable: true,
  };
}

// ============================================================
// A-9: 동거주택 후보 §23의2 (필드 #3)
// ============================================================

export interface CohabitHouseCandidate {
  itemId: string;
  name: string;
  /** 상속주택가액 — 상속재산 평가액(§60 시가 우선 · §61⑤ 임대료환산 · §66 담보채권액 하한) */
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
  /** 상속개시일 — 평가기준일 */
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
    const houseValue = computeEffectiveValuation(item, deathDate);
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
 * - `value = 상속재산 평가액`(computeEffectiveValuation — 상속재산에 넣는 값과 같다, §61⑤·§66 포함. **gross — 담보채무 차감 금지**).
 *   §23의2① 본문이 「상속주택가액」이라 상속재산으로 평가한 가액을 쓴다(종전 standardPrice 고정은 시가만 입력하면
 *   0, 시가·기준시가 둘 다 입력하면 기준시가로 공제했다). securedDebt = mortgageAmount.
 *   ★ E-1: §23의2① 담보채무 차감은 엔진 calcCohabitationDeduction(deductions.ts:294)이 단일 수행.
 *   derive가 또 빼면 이중차감(5억·저당1억 → 공제 3억, 정답 4억).
 * - 담보채무 = 저당 등 담보권 설정 채무만(KoreanLaw §23의2① mst 276123 검증). 임대보증금·전세금은 자동으로 빼지 않는다(직접 해석 미확인 — cohabitLeaseDeposit 입력으로 뺀다).
 * - heirs: 동거를 선언한 공제 대상 상속인 존재 여부 (`hasCohabitDeductionHeir`).
 */
export function deriveCohabitHouseStdPrice(
  estateItems: EstateItem[],
  heirs: Heir[],
  /** 상속개시일 — 평가기준일 */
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
        (h) => `${h.name || "(자산명 미입력)"}: ${formatKrw(computeEffectiveValuation(h, deathDate))}원`,
      ),
      isApplicable: false,
      notes: ["⚠️ §23의2는 1세대 1주택 — 동거주택을 1건만 지정하세요."],
    };
  }

  const h = houses[0];
  const houseValue = computeEffectiveValuation(h, deathDate);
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

  // §23의2① "담보된 피상속인 채무"의 자동값 = 저당 등 담보권 설정 채무. 임대보증금·전세금은 직접 해석이 없어
  // 자동으로 빼지 않는다 — 빼려면 「차감할 임대보증금·전세금」(cohabitLeaseDeposit)에 입력한다.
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
