/**
 * 가업상속 재산가액 — 자산별 차감(상증령 §15⑤ 1·2호)과 가업상속인이 받은 몫.
 *
 * §15⑤ 「제3항제2호의 요건을 모두 갖춘 상속인(이하 "가업상속인")이 받거나 받을 상속재산의 가액」 — 다른 상속인이 받은 가업재산은
 * 공제 대상이 아니다(사전-2016-법령해석재산-0238 「대표자 승계지분에 대해」 · 서면-2017-법령해석재산-1278 공동상속).
 * 협의분할이 없으면 법정상속분만 — 사용자 결정(2026-12-25, 영농과 같은 기준). 직접 다룬 해석례는 찾지 못했다.
 *
 * 공제 계산·200% 판정·별지 제1호·연부연납 자동값·화면 미리보기가 모두 여기를 쓴다.
 * 계획서: docs/00-pm/inheritance-family-business-bundle-fix.plan.md
 */
import { scaleMapToTotal } from "../inheritance-allocation-deductions";
import { computeLegalShares, distributeByLegalShares, statutoryHeirIds } from "../inheritance-legal-share";
import { resolveEngineValuatedAmount } from "../property-valuation";
import { calcCorporateStockAdjustedValue } from "../property-valuation-corporate";
import type { EstateItem, FamilyBusinessInheritanceInput, Heir } from "../types/inheritance-gift.types";
import type { FamilyBusinessAssetShare, FamilyBusinessHeirShareDetail } from "../types/inheritance-family-business.types";
import { computeSecuredClaim, resolveEstateItemValue } from "../valuation/resolve-estate-item-value";
import { resolveFamilyBusinessHeirId } from "./family-business-autoderive";

/** 이 날부터 공동상속·일부 상속도 받은 몫만큼 공제한다(대통령령 제26960호 부칙 §2). 그 전은 상속인 1명이 전부 받아야 한다 */
export const FAMILY_BUSINESS_JOINT_HEIR_FROM = "2016-02-05";

export function allowsJointFamilyBusinessHeirs(deathDate: string | undefined): boolean {
  return !deathDate || deathDate >= FAMILY_BUSINESS_JOINT_HEIR_FROM;
}

/** 개인가업 담보채무 차감(상증령 §15⑤1호)은 이 날 이후 상속부터 (대통령령 제27835호 부칙 §2) */
export const FAMILY_BUSINESS_SECURED_DEBT_FROM = "2017-02-07";

/** 화면 안내·평가 공용 — 상속개시일 미입력은 현행 규정 */
export function deductsFamilyBusinessSecuredDebt(deathDate: string | undefined): boolean {
  return !deathDate || deathDate >= FAMILY_BUSINESS_SECURED_DEBT_FROM;
}

/**
 * 개인가업 자산에 임대료·임대보증금이 있으면 「임대 부분 가액」을 물어야 한다(없으면 0 입력). 타인에게 임대한 부분은
 * 「가업에 직접 사용되는」 자산(상증령 §15⑤1호)이 아니다 — 조심 2013부1082 · 2019중2136. 법인은 사업무관자산(2호)으로 뺀다.
 */
export function needsFamilyBusinessLeasedValue(item: EstateItem): boolean {
  return (
    item.familyBusinessCategory !== undefined &&
    item.familyBusinessCategory !== "corporate_stock" &&
    ((item.leaseDeposit ?? 0) > 0 || (item.monthlyRent ?? 0) > 0)
  );
}

/** 가업상속 재산에서 빼는 임대 부분 가액 — 임대 정보가 없는 자산에 남은 값은 읽지 않는다 */
export function familyBusinessLeasedValue(item: EstateItem): number {
  return needsFamilyBusinessLeasedValue(item) ? (item.familyBusinessLeasedValue ?? 0) : 0;
}

/**
 * 자산의 상속세 평가액 — 상속재산에 넣는 값과 같다(§61⑤ 임대료환산·§66 담보채권액 하한 포함).
 * 입력 중이라 평가 함수가 예외를 던지면 §60 우선순위 값으로 보인다.
 */
export function familyBusinessAssetValuation(item: EstateItem, deathDate?: string): number {
  try {
    return resolveEngineValuatedAmount(item, deathDate || undefined);
  } catch {
    return resolveEstateItemValue(item, deathDate);
  }
}

/**
 * 자산의 평가액에서 가업상속 재산가액에 들지 않는 부분을 뺀 가액 (상증령 §15⑤).
 * - 2호 법인가업(corporate_stock + 총자산): 주식가액 × (총자산 − 사업무관자산)/총자산. 총자산이 없으면 차감하지 않는다.
 * - 1호 개인가업: 임대 부분 가액을 뺀다. 2017.2.7. 이후 상속은 거기서 그 자산의 담보채무도 빼고, 음수면 0. 담보채무는 §14로 따로 빼므로 여기서도 빼지 않으면 두 번 빠진다(C-11).
 *   그 전 시행령에는 담보채무를 빼는 문언이 없어 자산가액 그대로다.
 */
export function deductFromFamilyBusinessAsset(item: EstateItem, value: number, deathDate?: string): number {
  if (item.familyBusinessCategory === "corporate_stock") {
    return item.corporateTotalAssets
      ? calcCorporateStockAdjustedValue(value, item.corporateTotalAssets, item.corporateNonBusinessAssets, deathDate)
          .adjustedValue
      : value;
  }
  if (item.familyBusinessCategory === undefined) return value;
  const securedDebt = deductsFamilyBusinessSecuredDebt(deathDate) ? computeSecuredClaim(item) : 0;
  return Math.max(0, value - familyBusinessLeasedValue(item) - securedDebt);
}

/** 자산 1건의 가업상속 재산가액(받은 사람 구분 전) */
export function resolveFamilyBusinessAssetValue(item: EstateItem, deathDate?: string): number {
  return deductFromFamilyBusinessAsset(item, familyBusinessAssetValuation(item, deathDate), deathDate);
}

/** 가업으로 분류한 자산의 가액 합 — 누가 받았는지 보지 않는다 */
export function deriveFamilyBusinessValue(estateItems: EstateItem[] | undefined, deathDate?: string): number {
  return (estateItems ?? [])
    .filter((item) => item.familyBusinessCategory !== undefined)
    .reduce((sum, item) => sum + resolveFamilyBusinessAssetValue(item, deathDate), 0);
}

/** 가업상속인 id — 지정한 사람(없으면 상속인 1명 자동) + 요건을 갖췄다고 고른 공동 가업상속인. 상속인이 아닌 id는 뺀다 */
export function resolveFamilyBusinessHeirIds(
  heirs: Heir[],
  fb: Pick<FamilyBusinessInheritanceInput, "heirId" | "coHeirIds"> | undefined,
  deathDate?: string,
): string[] {
  const statutory = statutoryHeirIds(heirs);
  const main = resolveFamilyBusinessHeirId(heirs, fb?.heirId);
  if (main === undefined || !statutory.has(main)) return [];
  const co = allowsJointFamilyBusinessHeirs(deathDate) ? (fb?.coHeirIds ?? []) : [];
  return [main, ...new Set(co.filter((id) => id !== main && statutory.has(id)))];
}

/** 자산마다 차감한 가액을 받은 비율로 나눈다 — 협의분할 비율, 없으면 법정상속분. 사람별 몫의 합은 자산 가액과 같다 */
export function familyBusinessAssetShares(
  estateItems: EstateItem[] | undefined,
  heirs: Heir[],
  deathDate?: string,
): FamilyBusinessAssetShare[] {
  const legal = computeLegalShares(heirs);
  return (estateItems ?? [])
    .filter((item) => item.familyBusinessCategory !== undefined)
    .map((item) => {
      const netValue = resolveFamilyBusinessAssetValue(item, deathDate);
      const allocated = (item.heirAllocations?.length ?? 0) > 0;
      const weights = new Map<string, number>();
      if (allocated) {
        for (const a of item.heirAllocations!) weights.set(a.heirId, (weights.get(a.heirId) ?? 0) + a.amount);
      } else {
        for (const s of legal.shares) weights.set(s.heirId, s.numerator);
      }
      const byHeir = allocated ? scaleMapToTotal(weights, netValue) : distributeByLegalShares(netValue, legal);
      return {
        estateItemId: item.id,
        netValue,
        allocated,
        weightTotal: [...weights.values()].reduce((s, v) => s + v, 0),
        weights: Object.fromEntries(weights),
        byHeir: Object.fromEntries(byHeir),
      };
    });
}

/**
 * 구 상증령 §15④2호다목(2016.2.5. 전) — 상속인 1명이 가업의 전부를 상속해야 한다. 가액이 아니라 「전부」라서
 * 가업상속 재산가액이 0원인 자산도 다른 사람이 받았으면 걸린다. 유류분으로 나뉜 경우는 가액 칸에 직접 넣는다.
 */
export function violatesSoleSuccessor(
  shares: readonly FamilyBusinessAssetShare[],
  heirId: string | undefined,
  deathDate: string | undefined,
): boolean {
  if (heirId === undefined || allowsJointFamilyBusinessHeirs(deathDate)) return false;
  return shares.some((a) => a.netValue > 0) && shares.some((a) => a.weights[heirId] !== a.weightTotal);
}

const sumOf = (record: Record<string, number>, ids: readonly string[]) => ids.reduce((s, id) => s + (record[id] ?? 0), 0);

export interface FamilyBusinessValues {
  /** 주 가업 — 직접 입력값이 있으면 그 값, 없으면 추가 가업에 연결하지 않은 자산 중 가업상속인이 받은 몫 */
  main: number;
  /** 주 가업 자산에서 가업상속인이 받은 몫(직접 입력과 무관) */
  mainAuto: number;
  /** 추가 가업별 — 연결한 자산이 있으면 그 몫, 없으면 입력한 금액 */
  additional: number[];
}

/** 추가 가업에 연결한 자산 id 중 실제로 가업으로 분류돼 있는 것 */
export function linkedAssetIds(
  business: { estateItemIds?: string[] },
  shares: readonly { estateItemId: string }[],
): string[] {
  const known = new Set(shares.map((s) => s.estateItemId));
  return (business.estateItemIds ?? []).filter((id) => known.has(id));
}

/**
 * 주 가업·추가 가업의 가액 — `ids`가 받은 몫만. `heirIds`는 가업상속인 전원(첫 번째 = 대표로 고른 사람).
 * 직접 입력한 주 가업 가액은 전원의 합계로 본다: 공동 가업상속인의 몫은 자산 카드에서 받은 몫, 나머지가 첫 번째 사람의 것.
 * 금액만 넣은 추가 가업은 첫 번째 사람의 것이다.
 */
export function familyBusinessValuesFor(args: {
  fb: Pick<FamilyBusinessInheritanceInput, "additionalFamilyBusinesses">;
  shares: readonly FamilyBusinessAssetShare[];
  heirIds: readonly string[];
  ids: readonly string[];
  manualMain?: number;
}): FamilyBusinessValues {
  const { fb, shares, heirIds, ids, manualMain } = args;
  const includesMain = ids.includes(heirIds[0]);
  const additional = fb.additionalFamilyBusinesses ?? [];
  const links = additional.map((b) => new Set(linkedAssetIds(b, shares)));
  const received = (keep: (id: string) => boolean, who: readonly string[] = ids) =>
    shares.filter((s) => keep(s.estateItemId)).reduce((sum, s) => sum + sumOf(s.byHeir, who), 0);
  const inMain = (id: string) => !links.some((l) => l.has(id));
  const mainAuto = received(inMain);
  const manualPart = (manual: number) =>
    includesMain
      ? Math.max(0, manual - received(inMain, heirIds.slice(1).filter((id) => !ids.includes(id))))
      : Math.min(manual, mainAuto);
  return {
    mainAuto,
    main: manualMain === undefined ? mainAuto : manualPart(manualMain),
    additional: additional.map((b, i) =>
      links[i].size > 0 ? received((id) => links[i].has(id)) : includesMain ? b.businessValue : 0,
    ),
  };
}

export const familyBusinessTotal = (v: FamilyBusinessValues) => v.main + v.additional.reduce((s, x) => s + x, 0);

/** 가업상속인이 받은 몫의 근거 — 중견기업 자산을 받는 사람이 전체와 다르면 자산에 따로 적는다 */
export function buildFamilyBusinessHeirShare(args: {
  shares: FamilyBusinessAssetShare[];
  heirIds: string[];
  includedIds: string[];
  smeAssetIds: ReadonlySet<string>;
  typedSmeValue: boolean;
}): FamilyBusinessHeirShareDetail | undefined {
  const { shares, heirIds, includedIds, smeAssetIds, typedSmeValue } = args;
  if (heirIds.length === 0 || shares.length === 0) return undefined;
  const echoIds = heirIds.filter(
    (id) =>
      includedIds.includes(id) ||
      (typedSmeValue && id === heirIds[0]) ||
      shares.some((a) => smeAssetIds.has(a.estateItemId) && (a.byHeir[id] ?? 0) > 0),
  );
  const assets = shares.map((a) =>
    echoIds.length === includedIds.length || smeAssetIds.has(a.estateItemId) ? a : { ...a, receiverIds: includedIds },
  );
  const receiversOf = (a: (typeof assets)[number]) => a.receiverIds ?? echoIds;
  return {
    heirIds: echoIds,
    grossValue: shares.reduce((sum, a) => sum + a.netValue, 0),
    receivedValue: assets.reduce((sum, a) => sum + receiversOf(a).reduce((t, id) => t + (a.byHeir[id] ?? 0), 0), 0),
    usedLegalShare: assets.some(
      (a) => !a.allocated && receiversOf(a).reduce((t, id) => t + (a.weights[id] ?? 0), 0) < a.weightTotal,
    ),
    assets,
  };
}
