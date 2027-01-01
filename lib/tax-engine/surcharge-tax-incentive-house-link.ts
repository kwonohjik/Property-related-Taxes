/**
 * 명부 행 ⑥ 「주택 수 제외(조특법 감면주택)」 선언 → 다주택 중과 「일반주택」 판정의 영 §167의3①**5호** 주택 (결정 #16 공백).
 *
 * ⑥ 선언(`specialHouseExclusions`)은 비과세(「소득세법」 §89①3호) 주택 수에서만 빼고, 중과 10호(영 §167의10①10호 ·
 * 3주택 이상은 §167의3①10호 — 「제1호부터 제8호까지 … 해당하는 주택을 제외하고 1개의 주택만」)는 행의 5호 표시
 * (`HouseInfo.isUnsoldHousing`)만 봤다. 판정 메뉴는 그 표시를 숨기고 ⑥이 유일한 입력이라, 같은 감면주택을 두고
 * 계산기(표시 켬)는 10호 배제, 판정 메뉴 → 계산기 넘김은 2주택 중과로 갈렸다.
 *
 * ## 법문 (영 §167의3① · 실독)
 *
 * - 5호 「「조세특례제한법」 제77조, 제98조의2, 제98조의3, 제98조의5부터 제98조의8까지, 제99조, 제99조의2 및
 *   제99조의3에 따라 양도소득세가 감면되는 주택」 — 현행 MST 290841 · 2021.7.1. 시행본 MST 231965 같은 문언.
 *   2018.4.1. 시행본(제28637호 · MST 202148)에서 §98의2~§99의2가 들어왔고(그 전은 §99·§99의3 「신축주택」뿐 —
 *   MST 202082), 그날은 법 §104⑦ 시행일과 같다. 그 전 양도분은 중과 자체가 없어(`transfer-tax-rate-calc.ts`) 연혁
 *   게이트를 따로 두지 않는다. §77(공익사업용 토지 등)은 ⑥ 선언 조문이 아니다.
 * - 3호 「「조세특례제한법」 제97조ㆍ제97조의2 및 제98조에 따라 양도소득세가 감면되는 임대주택으로서 **5년 이상
 *   임대한** 국민주택」 — ⑥ 선언은 「임대를 개시한 때부터」 소유주택 의제를 판정할 뿐(재산46014-259) 5년 임대·
 *   국민주택 사실을 받지 않는다 ⇒ **잇지 않는다**(모름 = 혜택 불성립). 결론을 가를 때만 확인 필요를 알린다.
 *
 * ## 「확인된」 선언만
 *
 * 그 주택이 해당 조문 **제1항 감면 요건**을 갖췄을 때만 잇는다(`meetsSpecialHouseReductionRequirements` — 취득기간·
 * 본 요건 확인). §99②·§99의3②의 「다른 주택을 2007.12.31.까지 양도하는 경우에만」은 §89①3호 의제에만 붙은 시한이라
 * 5호 판정에는 쓰지 않는다(조특법 §99 MST 284389 실독).
 *
 * 행 id가 없는 선언은 어느 주택인지 모르므로 잇지 않는다(계산기 ⑧이 막는 옛 선언과 같은 독법 —
 * `house-count-exclusion-rows.ts` Q-1). 같은 행에 5호 표시와 ⑥이 함께 있어도 boolean 하나라 한 번이다.
 *
 * 단건(`runMultiHouseSurchargeStep` — 다건·컴패니언·판정 메뉴 경유 포함)과 겸용(`calcMixedUseTransferTax`)이 이 함수를 부른다.
 */
import { MULTI_HOUSE } from "./legal-codes";
import type { SurchargeHousehold } from "./surcharge-exclusion-basis";
import {
  evaluateSpecialHouseReductionRequirements,
  meetsSpecialHouseReductionRequirements,
  resolveSpecialHouseExclusions,
  type SpecialHouseExclusionArticle,
  type SpecialHouseExclusionInput,
} from "./transfer-reductions/unsold-hybrid-p5";
import { isPresaleRightCounted } from "./multi-house-surcharge-count";
import { isTaxIncentiveRentalSaleDeadlinePassed } from "./multi-house-surcharge-count";
import { taxIncentiveRentalSaleDeadlineNotice } from "./rental-2ho-notices";
import { houseLabel } from "./rental-cancellation-deeming";
import type {
  HouseCountExclusionRules,
  HouseInfo,
  MultiHouseSurchargeResult,
  PresaleRight,
} from "./types/multi-house-surcharge.types";

/** ⑥ 선언 조문 → 영 §167의3① 호. 키 누락은 컴파일러가 잡는다(`satisfies`). */
const ARTICLE_167_3_CLAUSE = {
  unsold_98: "3",
  rental_97: "3",
  rental_97_2: "3",
  unsold_98_2: "5",
  unsold_98_3: "5",
  unsold_98_5: "5",
  unsold_98_6: "5",
  unsold_98_7: "5",
  unsold_98_8: "5",
  unsold_99_2: "5",
  new_99: "5",
  new_99_3: "5",
} as const satisfies Record<SpecialHouseExclusionArticle, "3" | "5">;

const clauseOf = (article: string): "3" | "5" | undefined =>
  (ARTICLE_167_3_CLAUSE as Record<string, "3" | "5" | undefined>)[article];

/**
 * MHS2612-MS-21 — ⑥ 선언이 5호 조문이고 그 주택이 감면 요건을 갖췄는가(양도 주택 전환이 같은 술어를 쓴다 — 사본 금지).
 * `linked5hoIds`의 선언 한 건 조건과 같다. 행 id·양도 주택 여부는 호출부가 본다.
 */
export function isConfirmed5hoDeclaration(d: SpecialHouseExclusionInput, transferDate: Date): boolean {
  return clauseOf(d.article) === "5" && meetsSpecialHouseReductionRequirements(d, transferDate);
}

/** 5호로 잇는 행 id — 행 id가 있고 감면 요건을 갖춘 선언만. 양도 주택 행은 ⑥의 대상이 아니다. */
function linked5hoIds(
  declarations: SpecialHouseExclusionInput[] | undefined,
  transferDate: Date,
  sellingHouseId: string,
): Set<string> {
  const ids = new Set<string>();
  for (const d of declarations ?? []) {
    if (!d.houseId || d.houseId === sellingHouseId) continue;
    if (isConfirmed5hoDeclaration(d, transferDate)) ids.add(d.houseId);
  }
  return ids;
}

/** 명부에 ⑥의 확인된 5호 조문을 5호 표시로 싣는다. 바뀐 행이 없으면 **같은 배열**을 돌려준다. */
export function linkTaxIncentiveHouse5ho(
  houses: HouseInfo[],
  declarations: SpecialHouseExclusionInput[] | undefined,
  transferDate: Date,
  sellingHouseId: string,
): HouseInfo[] {
  const ids = linked5hoIds(declarations, transferDate, sellingHouseId);
  if (ids.size === 0 || !houses.some((h) => ids.has(h.id) && !h.isUnsoldHousing)) return houses;
  return houses.map((h) => (ids.has(h.id) && !h.isUnsoldHousing ? { ...h, isUnsoldHousing: true } : h));
}

export const TAX_INCENTIVE_RENTAL_3HO_UNCONFIRMED_NOTICE =
  `주택 수 제외로 선언한 조세특례제한법 §97·§97의2·§98 감면 임대주택이 ${MULTI_HOUSE.TAX_INCENTIVE_RENTAL_3_BASIS}` +
  "(5년 이상 임대한 국민주택 — 의무임대기간 전이면 같은 조 ④)에 해당하는지는 그 선언으로 판정하지 않았습니다. " +
  `해당하면 ${MULTI_HOUSE.TWO_HOUSE_ONLY_GENERAL}(3주택 이상은 ${MULTI_HOUSE.THREE_HOUSE_EXCLUSION_SOLE})로 중과가 배제될 수 있어 확인이 필요합니다 — ` +
  "계산기 명부 행의 「조특법 감면 임대주택(3호)」에 임대 사실을 입력하면 판정합니다.";

/**
 * 3호 조문 ⑥ 선언(§89①3호 의제가 선 것)이 있는 행 중 3호·5호 표시가 없는 행을 3호 주택으로 본다면 중과가 꺼지는가 —
 * 그때만 확인 필요를 싣는다. 반사실은 그 행을 「일반주택」 판정에서 빼는 효과만 같으면 되므로 5호 표시로 세운다
 * (`isGroupExcludable`에서 둘 다 무조건 배제다).
 */
export function withTaxIncentiveRental3hoNotice(
  result: MultiHouseSurchargeResult,
  houses: HouseInfo[],
  declarations: SpecialHouseExclusionInput[] | undefined,
  transferDate: Date,
  sellingHouseId: string,
  judge: (houses: HouseInfo[]) => MultiHouseSurchargeResult,
): MultiHouseSurchargeResult {
  if (!result.surchargeApplicable) return result;
  const targets = rental3hoTargets(houses, declarations, transferDate, sellingHouseId);
  if (targets.length === 0) return result;
  if (judge(flipToUnsold(houses, targets)).surchargeApplicable) return result;
  return { ...result, warnings: [...result.warnings, ...rental3hoNotices(targets, houses, transferDate, sellingHouseId)] };
}

/** 대상 행의 고지 — 조특법 양도기한이 지난 행은 임대 사실을 입력해도 3호가 아니므로 입력 안내 대신 기한을 알린다. */
function rental3hoNotices(targets: HouseInfo[], houses: HouseInfo[], transferDate: Date, sellingHouseId: string): string[] {
  const passed = targets.filter((h) => isTaxIncentiveRentalSaleDeadlinePassed(h, transferDate));
  return [
    ...(passed.length < targets.length ? [TAX_INCENTIVE_RENTAL_3HO_UNCONFIRMED_NOTICE] : []),
    ...passed.map((h) => taxIncentiveRentalSaleDeadlineNotice(houseLabel(h, sellingHouseId, houses))),
  ];
}

/** 대상 행만 5호 표시로 세운 명부 — 반사실 재판정용(`isGroupExcludable`에서 3호·5호 모두 무조건 배제). */
const flipToUnsold = (houses: HouseInfo[], targets: HouseInfo[]): HouseInfo[] =>
  houses.map((h) => (targets.includes(h) ? { ...h, isUnsoldHousing: true } : h));

/** 3호 조문 ⑥ 선언(§89①3호 의제가 선 것)이 있는 행 중 3호·5호 표시가 없는 행. */
function rental3hoTargets(
  houses: HouseInfo[],
  declarations: SpecialHouseExclusionInput[] | undefined,
  transferDate: Date,
  sellingHouseId: string,
): HouseInfo[] {
  const ids = new Set(
    resolveSpecialHouseExclusions(
      (declarations ?? []).filter((d) => d.houseId && d.houseId !== sellingHouseId && clauseOf(d.article) === "3"),
      transferDate,
    )
      .entries.filter((e) => e.eligible && e.houseId)
      .map((e) => e.houseId!),
  );
  return houses.filter((h) => ids.has(h.id) && !h.isUnsoldHousing && !h.isTaxIncentiveRental);
}

/**
 * 중과 판정이 확정한 세대 구성 — STEP 0.45 배제 근거의 두 축(NH-82 · US-85 · `withSurchargeExclusionRegime`).
 * 권리 수 산식은 정본(`determineMultiHouseSurcharge`의 `countedRightCount`)과 같다: 산입 술어(`isPresaleRightCounted`)를 통과한 권리 수 −
 * 혼인 합가 배우자 보유 차감분(영 §167의4⑤ — `excludedPresaleRights`). 판정 결과가 없으면(명부 없음) undefined(기본 근거).
 */
export function surchargeHousehold(
  presaleRights: readonly PresaleRight[],
  rules: Pick<HouseCountExclusionRules, "presaleRightStartDate">,
  result: Pick<MultiHouseSurchargeResult, "excludedPresaleRights" | "effectiveHouseCount"> | undefined,
): SurchargeHousehold | undefined {
  if (!result) return undefined;
  const start = new Date(rules.presaleRightStartDate);
  const countedRightCount = Math.max(
    0,
    presaleRights.filter((r) => isPresaleRightCounted(r, start)).length - (result.excludedPresaleRights?.length ?? 0),
  );
  return { countedRightCount, effectiveHouseCount: result.effectiveHouseCount };
}

/**
 * 5호 조문 ⑥ 선언이 「모름」·미답 때문에 영 §167의3①5호 감면주택으로 잇지 못한 행의 확인 필요 (C-4).
 * 「모름 = 혜택 불성립 + 확인 필요」 — 잇지 않은 채 중과로 판정하되, 그 행이 5호 주택이라면 중과가 꺼지는 경우에만 알린다
 * (3호 고지 `withTaxIncentiveRental3hoNotice`와 같은 반사실 재판정). 본 요건 확인이 꺼진 선언은 「모름」이 답이어도
 * 어차피 불성립이라 결론을 가르지 못하므로 알리지 않는다. 사유(`reason`)는 leaf `evaluateSpecialHouseExclusion`이 쓴 문구 그대로다.
 */
export function withTaxIncentiveHouse5hoUnconfirmedNotice(
  result: MultiHouseSurchargeResult,
  houses: HouseInfo[],
  declarations: SpecialHouseExclusionInput[] | undefined,
  transferDate: Date,
  sellingHouseId: string,
  judge: (houses: HouseInfo[]) => MultiHouseSurchargeResult,
): MultiHouseSurchargeResult {
  if (!result.surchargeApplicable) return result;
  const { targets, reasons } = unconfirmed5hoTargets(houses, declarations, transferDate, sellingHouseId);
  if (targets.length === 0) return result;
  if (judge(flipToUnsold(houses, targets)).surchargeApplicable) return result;
  return { ...result, warnings: [...result.warnings, house5hoUnconfirmedNotice(reasons)] };
}

/** 「모름」·미답으로 5호로 잇지 못한 행과 그 사유(leaf `evaluateSpecialHouseExclusion`이 쓴 문구 그대로). */
function unconfirmed5hoTargets(
  houses: HouseInfo[],
  declarations: SpecialHouseExclusionInput[] | undefined,
  transferDate: Date,
  sellingHouseId: string,
): { targets: HouseInfo[]; reasons: string[] } {
  const unconfirmed = (declarations ?? [])
    .filter((d) => d.houseId && d.houseId !== sellingHouseId && clauseOf(d.article) === "5" && d.requirementsConfirmed === true)
    .map((d) => ({ d, entry: evaluateSpecialHouseReductionRequirements(d, transferDate) }))
    .filter(({ entry }) => !entry.eligible && entry.unconfirmed === true);
  const ids = new Set(unconfirmed.map(({ d }) => d.houseId!));
  const targets = houses.filter((h) => ids.has(h.id) && !h.isUnsoldHousing);
  const reasons = [...new Set(unconfirmed.filter(({ d }) => targets.some((h) => h.id === d.houseId)).map(({ entry }) => entry.reason ?? ""))];
  return { targets, reasons };
}

const house5hoUnconfirmedNotice = (reasons: string[]): string =>
  `확인 필요: 주택 수 제외로 선언한 감면주택이 ${MULTI_HOUSE.TAX_INCENTIVE_HOUSE_5_BASIS}에 해당하는지 확인되지 않아 해당하지 않는 것으로 보고 중과로 판정했습니다 — ${reasons.join(" / ")} ` +
  `해당하면 ${MULTI_HOUSE.TWO_HOUSE_ONLY_GENERAL}(3주택 이상은 ${MULTI_HOUSE.THREE_HOUSE_EXCLUSION_SOLE})로 중과가 배제될 수 있습니다.`;

/** 3호·5호 고지가 함께 실릴 때의 보충 — 둘 중 하나만 해당하면 중과가 유지된다는 점. */
export const TAX_INCENTIVE_HOUSE_3HO_5HO_COMBINED_NOTICE =
  "확인 필요: 위 3호 임대주택 확인과 5호 감면주택 확인은 둘 다 해당할 때에만 중과 배제 결론이 바뀌고, 하나만 해당하면 중과가 유지됩니다.";

/**
 * 감면주택 ⑥ 선언이 영 §167의3① 3호·5호로 잇지 못한 행의 확인 필요 고지 — 단건·겸용·판정 메뉴가 같은 leaf를 부른다.
 *
 * 3호 고지·5호 고지는 각자의 행만 뒤집어 재판정한다. 3호 미확인 행과 5호 「모름」 행이 함께 있고 **둘 다** 뒤집어야
 * 중과가 꺼지는 세대는 어느 쪽 단독 재판정도 결론을 가르지 못해 고지가 하나도 안 실렸다(「모름 = 혜택 불성립 + 확인 필요」 위반).
 * 두 고지가 모두 안 실린 채 양쪽 대상이 다 있으면 합쳐 뒤집어 한 번 더 재판정하고, 꺼지면 두 고지와 보충 고지를 싣는다.
 */
export function withTaxIncentiveHouseNotices(
  result: MultiHouseSurchargeResult,
  houses: HouseInfo[],
  declarations: SpecialHouseExclusionInput[] | undefined,
  transferDate: Date,
  sellingHouseId: string,
  judge: (houses: HouseInfo[]) => MultiHouseSurchargeResult,
): MultiHouseSurchargeResult {
  const single = withTaxIncentiveHouse5hoUnconfirmedNotice(
    withTaxIncentiveRental3hoNotice(result, houses, declarations, transferDate, sellingHouseId, judge),
    houses,
    declarations,
    transferDate,
    sellingHouseId,
    judge,
  );
  if (!result.surchargeApplicable || single.warnings.length !== result.warnings.length) return single;
  const rental = rental3hoTargets(houses, declarations, transferDate, sellingHouseId);
  const { targets: unsold, reasons } = unconfirmed5hoTargets(houses, declarations, transferDate, sellingHouseId);
  if (rental.length === 0 || unsold.length === 0) return single;
  if (judge(flipToUnsold(houses, [...rental, ...unsold])).surchargeApplicable) return single;
  return {
    ...single,
    warnings: [
      ...single.warnings,
      ...rental3hoNotices(rental, houses, transferDate, sellingHouseId),
      house5hoUnconfirmedNotice(reasons),
      TAX_INCENTIVE_HOUSE_3HO_5HO_COMBINED_NOTICE,
    ],
  };
}
