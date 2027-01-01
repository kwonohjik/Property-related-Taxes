/**
 * 재산세 별도합산 — 저가 건축물 부속토지 제외 판정 leaf(「지방세법 시행령」 §101①2호 나목·다목). 순수 함수.
 *
 * - 나목: 건축물 시가표준액 < 부속토지 시가표준액 × 2% — 소유자·사용 무관. 2011.5.30. 시행본부터 판정(그 전은 고지만).
 * - 다목: 2% 이상 5% 미만 ∧ 법인 소유 ∧ 그 건축물을 사업장(법 §85①10호)으로 사용하지 않는 토지. 2027.1.1. 이후 납세의무 성립분.
 * - 제외 대상은 «건축물의 바닥면적을 제외한 부속토지» — 바닥면적까지는 별도합산에 남는다.
 * - 두 목은 2호(§101①1호 공장용 건축물 제외)에만 있다. 1호는 읍·면·산업단지·공업지역 «외»의 공장만 가리키므로 용도지역이 공업지역인 공장은 2호 — 판정한다.
 *   그 밖의 공장용지는 읍·면·산업단지 소재를 묻지 않아 가릴 수 없다 — 판정하지 않고 고지한다.
 *   철거 경로(§103의2)는 §101②의 배율만 빌려 쓰므로 대상이 아니다.
 *
 * 한 번의 걷기(`walkLowValueBuilding`)가 판정과 «읽는 칸»을 함께 낸다 — ⑤ 노출 · ④ 전송 · ⑧ 차단 · ⑫ 400 · 엔진이 같은 값이다.
 * «모름»·미선택 = 혜택 불성립(제외) + 확인 필요. 시가표준액 자체가 없으면 판정하지 않고 확인 필요(입구 ⑧·⑫가 막는다).
 */
import { PROPERTY_SEPARATE, PROPERTY_SEPARATE_CONST } from "./legal-codes";
import { propertyBuildingChain } from "./property-separate-requirements";
import type { PropertyRequirementFact } from "./property-separate-requirements";
import { isBefore, parseISO } from "./utc-date";

export interface PropertyLowValueInput {
  taxBaseDate: Date;
  demolished?: boolean;
  isFactory?: boolean;
  /** 용도지역 — `industrial`(공업지역)이면 공장용지도 2호. 필수 키: 호출처가 빠뜨리면 공장이 조용히 판정에서 빠진다 */
  zoningDistrict: string | undefined;
  /** 허가·사용승인 답(영 §101① 단서) — 불성립이면 전량 이관이 확정이라 읽지 않는다 */
  permit: PropertyRequirementFact | undefined;
  landArea: number | undefined;
  buildingFloorArea: number | undefined;
  /** 건축물 시가표준액(원) */
  buildingStandardValue: number | undefined;
  /** 부속토지 시가표준액(원) — 개별공시지가 × 면적 합계 */
  landStandardValue: number | undefined;
  corporateOwned?: PropertyRequirementFact;
  usedAsWorkplace?: PropertyRequirementFact;
}

/** `not_applicable` 대상 아님 · `factory` 공장 · `before_clause` 2011.5.30. 전 · `no_value` 값 없음 · `holds` 제외 안 됨 · `na`·`da` 제외 */
export type PropertyLowValueOutcome = "not_applicable" | "factory" | "before_clause" | "no_value" | "holds" | "na" | "da";

export interface PropertyLowValueChain {
  /** 이 판정이 읽는 칸 — 앞 답이 결과를 확정하면 뒤 칸은 읽지 않는다 */
  asked: { buildingStandardValue: boolean; corporateOwned: boolean; usedAsWorkplace: boolean };
  outcome: PropertyLowValueOutcome;
  /** 다목에서 법인·사업장 답이 «모름»·미선택이라 혜택 불성립으로 처리했다 */
  unconfirmed: boolean;
  /** 다목 비율 구간에서 사업장 답을 읽었다(임차인 사업장 해석 고지 대상) */
  workplaceRead: boolean;
}

const NONE = { buildingStandardValue: false, corporateOwned: false, usedAsWorkplace: false };

function end(outcome: PropertyLowValueOutcome, asked: PropertyLowValueChain["asked"] = NONE): PropertyLowValueChain {
  return { asked, outcome, unconfirmed: false, workplaceRead: false };
}

export function walkLowValueBuilding(i: PropertyLowValueInput): PropertyLowValueChain {
  const land = i.landArea ?? 0;
  const floor = i.buildingFloorArea ?? 0;
  // 철거 · 허가 불성립 · 바닥면적 밖 토지가 없음 → 이 요건이 바꿀 것이 없다
  if (i.demolished === true || floor <= 0 || land <= floor) return end("not_applicable");
  if (!propertyBuildingChain({ taxBaseDate: i.taxBaseDate, permit: i.permit }).areaInputs) return end("not_applicable");
  if (isBefore(i.taxBaseDate, parseISO(PROPERTY_SEPARATE_CONST.LOW_VALUE_NA_FROM))) return end("before_clause");
  if (i.isFactory && i.zoningDistrict !== "industrial") return end("factory");

  const asked = { ...NONE, buildingStandardValue: true };
  const building = i.buildingStandardValue;
  const landValue = i.landStandardValue;
  if (!building || building <= 0 || !landValue || landValue <= 0) return end("no_value", asked);

  // 정수 비교 — 건축물 × 100 과 토지 × 비율(%). BigInt: 큰 가액의 overflow 방지
  const scaled = BigInt(Math.trunc(building)) * BigInt(100);
  const threshold = (percent: number) => BigInt(Math.trunc(landValue)) * BigInt(percent);
  if (scaled < threshold(PROPERTY_SEPARATE_CONST.LOW_VALUE_NA_PERCENT)) return end("na", asked);
  if (
    scaled >= threshold(PROPERTY_SEPARATE_CONST.LOW_VALUE_DA_PERCENT) ||
    isBefore(i.taxBaseDate, parseISO(PROPERTY_SEPARATE_CONST.LOW_VALUE_DA_FROM))
  ) {
    return end("holds", asked);
  }

  const corp = i.corporateOwned || undefined;
  const askedCorp = { ...asked, corporateOwned: true };
  if (corp === "no") return end("holds", askedCorp);
  if (!corp) return { ...end("da", askedCorp), unconfirmed: true };

  const use = i.usedAsWorkplace || undefined;
  const askedUse = { ...askedCorp, usedAsWorkplace: true };
  if (use === "yes") return { ...end("holds", askedUse), workplaceRead: true };
  return { ...end("da", askedUse), unconfirmed: corp !== "yes" || use !== "no", workplaceRead: true };
}

export const PROPERTY_LOW_VALUE_ISSUE_MESSAGE = {
  buildingStandardValue:
    "건축물 시가표준액(원)을 입력하세요 — 부속토지 시가표준액의 2%·5% 미달 여부를 판정합니다(「지방세법 시행령」 제101조 제1항 제2호).",
  corporateOwned:
    "이 토지가 법인 소유인지 선택하세요 — 건축물이 토지의 2% 이상 5% 미만이면 법인 소유 여부에 따라 달라집니다(모르면 「모름」).",
  usedAsWorkplace: "이 건축물을 사업장으로 사용하는지 선택하세요(모르면 「모름」).",
} as const;

export type PropertyLowValueIssueField = keyof typeof PROPERTY_LOW_VALUE_ISSUE_MESSAGE;

/** ⑧·⑫ 공유 — 읽는데 비어 있는 첫 칸. 명시 «아니오»·«모름»은 막지 않는다 */
export function propertyLowValueFactIssue(
  i: PropertyLowValueInput,
): { field: PropertyLowValueIssueField; message: string } | null {
  const { asked } = walkLowValueBuilding(i);
  const issue = (field: PropertyLowValueIssueField) => ({ field, message: PROPERTY_LOW_VALUE_ISSUE_MESSAGE[field] });
  if (asked.buildingStandardValue && !((i.buildingStandardValue ?? 0) > 0)) return issue("buildingStandardValue");
  if (asked.corporateOwned && !i.corporateOwned) return issue("corporateOwned");
  if (asked.usedAsWorkplace && !i.usedAsWorkplace) return issue("usedAsWorkplace");
  return null;
}

const WORKPLACE_UNSETTLED =
  "임차인의 사업장도 「사업장으로 사용」에 포함되는지는 해석례를 찾지 못했습니다 — 확인 필요.";
const MULTI_BUILDING_UNSETTLED =
  "한 울타리 안 여러 건축물을 합산해 비교하는 해석(행정안전부 부동산세제과-1292)은 나목에 관한 것이라 다목에도 같은지는 확인 필요합니다.";

/** 판정 고지 — 제외 면적(`excludedArea`)은 제외가 확정된 때만 쓴다 */
export function propertyLowValueNotices(chain: PropertyLowValueChain, excludedArea: number): string[] {
  switch (chain.outcome) {
    case "factory":
      return [
        `공업지역이 아닌 곳의 공장용 건축물은 읍·면지역·산업단지 소재 여부에 따라 ${PROPERTY_SEPARATE.LOW_VALUE_BUILDING_NA}·다목의 대상인지가 갈리는데, 이 계산기는 그 소재를 묻지 않아 건축물 시가표준액 비율 요건을 판정하지 않았습니다 — 확인 필요.`,
      ];
    case "before_clause":
      return [
        `과세기준일이 2011.5.30. 전이라 건축물 시가표준액 비율 요건(${PROPERTY_SEPARATE.LOW_VALUE_BUILDING_NA})은 판정하지 않았습니다(당시 시행령의 기준이 다를 수 있습니다) — 확인 필요.`,
      ];
    case "no_value":
      return [
        `건축물 시가표준액이 입력되지 않아 부속토지 시가표준액 대비 비율 요건(${PROPERTY_SEPARATE.LOW_VALUE_BUILDING_NA}·다목)을 판정하지 않았습니다 — 확인 필요.`,
      ];
    case "na":
      return [
        `건축물 시가표준액이 부속토지 시가표준액의 2%에 미달해 바닥면적을 제외한 부속토지 ${excludedArea}㎡를 별도합산에서 빼고 종합합산으로 이관했습니다(${PROPERTY_SEPARATE.LOW_VALUE_BUILDING_NA}).`,
      ];
    case "da":
      return [
        `건축물 시가표준액이 부속토지 시가표준액의 2% 이상 5% 미만이고 법인 소유 토지의 건축물을 사업장으로 사용하지 않는 것으로 보아 바닥면적을 제외한 부속토지 ${excludedArea}㎡를 종합합산으로 이관했습니다(${PROPERTY_SEPARATE.LOW_VALUE_BUILDING_DA}).`,
        ...(chain.unconfirmed ? ["법인 소유·사업장 사용이 「모름」(미선택)이라 별도합산 요건 충족을 인정하지 않았습니다 — 확인 필요."] : []),
        WORKPLACE_UNSETTLED,
        MULTI_BUILDING_UNSETTLED,
      ];
    case "holds":
      return chain.workplaceRead
        ? [`사업장으로 사용한다는 답에 따라 ${PROPERTY_SEPARATE.LOW_VALUE_BUILDING_DA}을 적용하지 않았습니다. ${WORKPLACE_UNSETTLED}`]
        : [];
    default:
      return [];
  }
}
