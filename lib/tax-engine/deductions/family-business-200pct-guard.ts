/**
 * §18의2② 중견기업 200% 판정 — 가업상속인마다 비교할 두 금액을 구한다.
 *
 *   비교 세액(상증령 §15⑦) = 가업상속공제를 받지 않았을 때 그 가업상속인이 낼 상속세 × 200%.
 *     법 §3의2① 배부(영 §3① — 과세표준 비율)를 그대로 돌린다: 가업상속공제만 뺀 공제 → 과세표준 → 산출세액 → 상속인별 배부표.
 *     증여세액공제를 빼기 전 금액 — 별지 제1호서식 부표 1 라.㉯ 「산출세액 중 가업상속인의 부담분」 (사용자 결정 2026-12-25).
 *   가업외 상속재산(상증령 §15⑥) = 받은 상속재산 + 가산하는 본인 증여재산 − 맡은 채무(§10①) − 가업상속 재산가액.
 *     담보채무는 채무로 한 번, 가업상속 재산가액에서 한 번 빠져 서로 지워진다. 사업무관자산 몫은 가업외에 남는다(문언 — 확인 필요).
 *
 * 중견기업(enterpriseSize="medium") 경로에서만 부른다.
 */
import { calcHeirAllocation } from "../inheritance-allocation";
import { resolveAllocationsByHeir } from "../inheritance-allocation-deductions";
import { allocationSourceParams } from "../inheritance-allocation-source";
import { corporateLegateeIds, withoutCorporateLegateeGifts } from "../inheritance-bequest-recipients";
import { computeCorporateExemptionStep } from "../inheritance-corporate-exemption-step";
import { calcInheritanceGiftTax } from "../inheritance-gift-common";
import { computeLegalShares } from "../inheritance-legal-share";
import { computeInheritanceTaxBase } from "../inheritance-tax-base-step";
import type { runEstateValuationSteps } from "../inheritance-tax-estate-steps";
import type { TaxBracket } from "../types";
import type { FamilyBusinessMediumGuard } from "../types/inheritance-family-business.types";
import type { InheritanceTaxInput, PriorGift } from "../types/inheritance-gift.types";
import { appliesMediumOtherEstateLimit, check200PercentGuard } from "./family-business";
import {
  familyBusinessAssetShares,
  familyBusinessTotal,
  familyBusinessValuesFor,
  resolveFamilyBusinessHeirIds,
} from "./family-business-value";

export interface FamilyBusinessGuardArgs {
  input: InheritanceTaxInput;
  estate: ReturnType<typeof runEstateValuationSteps>;
  /** §53 관계공제를 도출한 사전증여 (본 계산 STEP 0.5와 같은 배열) */
  preGifts: PriorGift[];
  brackets: TaxBracket[];
  /** 가업상속공제를 뺀 상속공제 합계 */
  totalDeductionWithoutFamilyBusiness: number;
}

export function computeFamilyBusinessGuards(args: FamilyBusinessGuardArgs): FamilyBusinessMediumGuard[] {
  const { input, estate, preGifts, brackets, totalDeductionWithoutFamilyBusiness } = args;
  const fb = input.deductionInput.familyBusiness;
  if (fb?.enterpriseSize !== "medium" || !appliesMediumOtherEstateLimit(input.deathDate)) return [];
  const heirIds = resolveFamilyBusinessHeirIds(input.heirs, fb, input.deathDate);
  if (heirIds.length === 0) return [];

  const { taxableEstateValue } = estate;
  const { taxBase } = computeInheritanceTaxBase(input, taxableEstateValue, totalDeductionWithoutFamilyBusiness);
  const computedTax = calcInheritanceGiftTax(taxBase, brackets);
  const corporate = computeCorporateExemptionStep(
    withoutCorporateLegateeGifts(preGifts, corporateLegateeIds(input.heirs, input)),
    input.deathDate, computedTax, taxBase, taxableEstateValue,
  );
  const source = allocationSourceParams(input, estate);
  const { perHeir } = calcHeirAllocation({
    ...source,
    taxBase,
    computedTax,
    generationSkipSurcharge: 0, // 산출세액 부담분(⑪)에 영향 없음
    corporateExemption: corporate.corporateExemption?.amount ?? 0,
    corporateGiftTaxBase: corporate.corporateGiftTaxBase,
    isFiledOnTime: false,
    filingCreditRate: 0,
  });

  const manualMain = input.deductionInput.familyBusinessValue;
  const shares = familyBusinessAssetShares(input.estateItems, input.heirs, input.deathDate);
  const legal = computeLegalShares(input.heirs);
  const corporateStocks = input.estateItems.filter((i) => i.familyBusinessCategory === "corporate_stock");
  const stockReceived = resolveAllocationsByHeir(corporateStocks, (i) => source.valuatedAmountById.get(i.id) ?? 0, legal);
  const stockIds = new Set(corporateStocks.map((i) => i.id));

  return heirIds.flatMap((heirId) => {
    const row = perHeir[heirId];
    const typed = heirId === heirIds[0] ? fb.heirOtherEstateValue : undefined;
    const familyBusinessValue = familyBusinessTotal(
      familyBusinessValuesFor({
        fb,
        shares,
        heirIds,
        ids: [heirId],
        manualMain,
      }),
    );
    // 받은 가업재산이 없는 공동 가업상속인은 뺄 몫도 없다
    if (heirId !== heirIds[0] && familyBusinessValue === 0) return [];
    const other =
      typed !== undefined
        ? typed - (fb.heirDebt ?? 0)
        : row
          ? row.directEstateAmount +
            row.priorGiftAmount -
            (row.debtPrincipalShare ?? 0) -
            (row.aggregateDebtShare ?? 0) -
            familyBusinessValue
          : 0;
    const guard = check200PercentGuard(fb, row?.computedTaxShare, other)!;
    // 갈림 고지 — 다른 읽기로 비교하면 판정이 바뀌는가
    const taxAfterCredit = (row?.computedTaxShare ?? 0) - (row?.priorGiftCredit ?? 0);
    const nonBusiness =
      (stockReceived.get(heirId) ?? 0) -
      shares.filter((s) => stockIds.has(s.estateItemId)).reduce((sum, s) => sum + (s.byHeir[heirId] ?? 0), 0);
    return [{
      ...guard,
      heirId,
      familyBusinessValue,
      ...(typed !== undefined ? { typedOtherEstate: true } : {}),
      ...(guard.active && !guard.exceeded && check200PercentGuard(fb, taxAfterCredit, other)!.exceeded
        ? { differsAfterGiftCredit: true }
        : {}),
      ...(guard.exceeded && typed === undefined && manualMain === undefined && nonBusiness > 0 && !check200PercentGuard(fb, row?.computedTaxShare, other - nonBusiness)!.exceeded
        ? { differsWithoutNonBusiness: true }
        : {}),
    }];
  });
}
