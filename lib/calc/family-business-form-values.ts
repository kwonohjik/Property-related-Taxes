/** 입력 화면에서 보는 가업상속 재산가액 — 엔진과 같은 함수로 구한다(미리보기·연부연납 자동값). */
import {
  familyBusinessAssetShares,
  familyBusinessTotal,
  familyBusinessValuesFor,
  resolveFamilyBusinessHeirIds,
  violatesSoleSuccessor,
  type FamilyBusinessValues,
} from "@/lib/tax-engine/deductions/family-business-value";
import { evaluateFamilyBusinessEligibility, resolveFamilyBusinessHeirId } from "@/lib/tax-engine/deductions/family-business";
import {
  assetsOutsideSoleSuccessorCheck,
  isPerBusinessReason,
  judgeFamilyBusinesses,
  resolveFamilyBusinessInput,
  substituteCandidate,
} from "@/lib/tax-engine/deductions/family-business-per-business";
import { buildInheritanceEngineItems } from "./inheritance-engine-items";
import type { EstateItem, FamilyBusinessInheritanceInput, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type {
  FamilyBusinessAssetShare,
  FamilyBusinessIneligibleReason,
} from "@/lib/tax-engine/types/inheritance-family-business.types";

export interface FamilyBusinessFormValues extends FamilyBusinessValues {
  heirIds: string[];
  shares: FamilyBusinessAssetShare[];
}

/** 가업상속인이 정해지지 않았으면 null */
export function familyBusinessFormValues(args: {
  fb: FamilyBusinessInheritanceInput | undefined;
  estateItems: EstateItem[];
  heirs: Heir[];
  deathDate: string | undefined;
  manualMain?: number;
}): FamilyBusinessFormValues | null {
  const heirIds = resolveFamilyBusinessHeirIds(args.heirs, args.fb, args.deathDate);
  if (heirIds.length === 0) return null;
  // 엔진과 같은 입력(무체재산 잔존연수 등 주입)으로 평가한다
  const shares = familyBusinessAssetShares(buildInheritanceEngineItems(args.estateItems, args.deathDate), args.heirs, args.deathDate);
  return {
    heirIds,
    shares,
    ...familyBusinessValuesFor({ fb: args.fb ?? {}, shares, heirIds, ids: heirIds, manualMain: args.manualMain }),
  };
}

/**
 * 입력 화면의 요건 미리보기 — 엔진과 같은 기업별 판정. 중견기업 200% 배제는 결과에서만 판정한다.
 * 상속개시일이 없으면 판정하지 않는다(`evalResult: null`).
 */
export function familyBusinessPreview(args: {
  fb: FamilyBusinessInheritanceInput | undefined;
  estateItems: EstateItem[];
  /** 상속인 — 없으면 가업상속인·받은 몫을 판정하지 않는다 */
  heirs: Heir[] | undefined;
  deathDate: string | undefined;
  manualMain: number | undefined;
  decedentType: "resident" | "non_resident" | undefined;
  foreignAddressHeir: boolean | undefined;
}) {
  const { fb, estateItems, heirs, deathDate, manualMain, decedentType, foreignAddressHeir } = args;
  const values =
    heirs && fb ? familyBusinessFormValues({ fb, estateItems, heirs, deathDate, manualMain }) : null;
  const assetIds = estateItems.filter((e) => e.familyBusinessCategory !== undefined).map((e) => e.id);
  const resolved =
    fb && deathDate
      ? resolveFamilyBusinessInput(
          heirs ? fb : { ...fb, heirId: undefined },
          { heirs: heirs ?? [], decedentType, foreignAddressHeir },
          deathDate,
        ).resolvedInput
      : null;
  let evalResult: { eligible: boolean; reasons: FamilyBusinessIneligibleReason[] } | null = null;
  if (resolved) {
    const result = evaluateFamilyBusinessEligibility(resolved);
    // 가업상속인을 고르지 않으면 계산도 막힌다 — 「충족」으로 보이지 않게 한다
    const undesignated = (heirs?.length ?? 0) > 0 && resolveFamilyBusinessHeirId(heirs!, resolved.heirId) === undefined;
    evalResult = undesignated
      ? { eligible: false, reasons: [...result.reasons, "heir_not_designated"] }
      : result;
  }
  const judged = resolved ? judgeFamilyBusinesses(resolved, deathDate, assetIds) : [];
  const candidate = judged[0]?.reasons.length ? substituteCandidate(judged) : undefined;
  const failedAssets = assetsOutsideSoleSuccessorCheck(judged, !!candidate);
  const soleViolation =
    values !== null &&
    (manualMain === undefined || !!candidate) &&
    violatesSoleSuccessor(values.shares.filter((a) => !failedAssets.has(a.estateItemId)), values.heirIds[0], deathDate);
  /** 주 가업만 빠지고 추가 가업은 공제받는다 */
  const mainReplaced =
    !!candidate && !soleViolation && !!evalResult && evalResult.reasons.every(isPerBusinessReason);
  const excluded = judged.filter((b) => (b.key === 0 ? mainReplaced : b.reasons.length > 0));
  const excludedKeys = new Set(excluded.map((b) => b.key));
  const excludedIds = new Set(excluded.flatMap((b) => b.assetIds));
  const grossValue =
    values?.shares.filter((a) => !excludedIds.has(a.estateItemId)).reduce((sum, a) => sum + a.netValue, 0) ?? 0;
  const countedTotal = values
    ? familyBusinessTotal({
        ...values,
        main: mainReplaced ? 0 : values.main,
        additional: values.additional.map((v, i) => (excludedKeys.has(i + 1) ? 0 : v)),
      })
    : 0;
  /** 요건은 갖췄지만 누가 받았는지 때문에 공제하지 않는 경우 — 엔진과 같은 술어 */
  const shareReasons: FamilyBusinessIneligibleReason[] =
    values === null || (manualMain !== undefined && !mainReplaced)
      ? []
      : soleViolation
        ? ["heir_not_sole_successor"]
        : grossValue > 0 && countedTotal === 0
          ? ["heir_received_nothing"]
          : [];
  const previewEligible = evalResult !== null && (evalResult.eligible || mainReplaced) && shareReasons.length === 0;
  return { values, evalResult, judged, excludedKeys, mainReplaced, shareReasons, previewEligible };
}
