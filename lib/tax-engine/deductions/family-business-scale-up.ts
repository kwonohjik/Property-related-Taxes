/**
 * 2016년 상속의 가업 범위 — 중소기업이 아닌 기업은 「규모의 확대 등으로 중소기업에 해당하지 아니하게 된 기업」이어야 한다
 * (상증법 §18②1, 2016.1.1. 시행 법률 제13557호). 2017.1.1.부터는 「중견기업」이라 묻지 않는다(법률 제14388호 부칙 §1·§2).
 * 기업마다 판정한다. 엔진·⑧·⑫·입력 화면이 함께 쓴다.
 */
import type { FamilyBusinessInheritanceInput } from "../types/inheritance-gift.types";
import { linkedAssetIds } from "./family-business-value";

type AdditionalBusiness = NonNullable<FamilyBusinessInheritanceInput["additionalFamilyBusinesses"]>[number];

export function appliesScaleUpRequirement(deathDate: string | undefined): boolean {
  return !!deathDate && deathDate >= "2016-01-01" && deathDate < "2017-01-01";
}

/** 이 기업에 확인이 필요한데 하지 않았다 */
export function lacksScaleUpConfirmation(
  business: { enterpriseSize?: "sme" | "medium"; scaleUpFromSmeConfirmed?: boolean },
  deathDate: string | undefined,
): boolean {
  return appliesScaleUpRequirement(deathDate) && business.enterpriseSize === "medium" && !business.scaleUpFromSmeConfirmed;
}

/** 연결한 자산(지운 카드는 빼고)이 있거나 금액을 넣은 추가 가업 — 빈 행은 판정하지 않는다 */
export function isUsedAdditionalBusiness(b: AdditionalBusiness, assetIds: readonly string[]): boolean {
  return b.businessValue > 0 || linkedAssetIds(b, assetIds.map((estateItemId) => ({ estateItemId }))).length > 0;
}

export interface ScaleUpExclusion {
  /** 주 가업이 확인되지 않았다 */
  main: boolean;
  /** 추가 가업별 */
  additional: boolean[];
  /** 주 가업을 빼도 공제할 추가 가업이 남는다 — 처음 것 */
  substitute?: AdditionalBusiness;
  /** 확인되지 않은 주 가업의 재산 (추가 가업에 연결하지 않은 가업재산) */
  mainAssetIds: string[];
  /** 확인되지 않은 추가 가업에 연결한 재산 */
  additionalAssetIds: string[];
}

/** @param assetIds 「가업상속 재산」으로 분류한 자산 카드 전체 */
export function scaleUpExclusion(
  fb: FamilyBusinessInheritanceInput,
  deathDate: string | undefined,
  assetIds: readonly string[],
): ScaleUpExclusion {
  const list = fb.additionalFamilyBusinesses ?? [];
  const assets = assetIds.map((estateItemId) => ({ estateItemId }));
  const links = list.map((b) => linkedAssetIds(b, assets));
  const linked = new Set(links.flat());
  const main = lacksScaleUpConfirmation(fb, deathDate);
  const additional = list.map((b) => lacksScaleUpConfirmation(b, deathDate));
  return {
    main,
    additional,
    substitute: main
      ? list.find((b, i) => !additional[i] && b.operatingYears >= 10 && isUsedAdditionalBusiness(b, assetIds))
      : undefined,
    mainAssetIds: main ? assetIds.filter((id) => !linked.has(id)) : [],
    additionalAssetIds: links.filter((_, i) => additional[i]).flat(),
  };
}
