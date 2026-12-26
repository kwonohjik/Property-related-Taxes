/**
 * 겸용주택 파트 카드 **후처리** — 주택 카드의 세율 기산일 · 비과세 보유 기산일 · 「주택」 판정 승계 · §97의3·4 · 상가 카드의 세율 종류.
 *
 * `mixed-use-part-cards.ts`에서 분리했다(800줄 정책). 금액 조립은 그 파일, 조립된 카드에 «판정 축»을 얹는 일은 이 파일이다(단방향 import).
 */
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { resolveRateBasisAcquisitionDate } from "@/lib/tax-engine/transfer-rate-holding-basis";
import { resolveBaseHoldingStartDate } from "@/lib/tax-engine/transfer-tax-exemption-holding";
import { giftHouseholdHoldingStart } from "@/lib/tax-engine/one-house/gift-household-basis";
import { RENTAL_97_LTHD_IDS } from "@/lib/tax-engine/transfer-reductions/rental-97-router";
import { USAGE_CHANGE_PART_IDS, usageChangeCardRateBasis } from "./mixed-use-usage-change-cards";

/** 파트 카드 id 접미사 — 결과뷰·신고서가 자산을 되짚을 수 있게 `#<assetId>`를 붙인다. */
export const MIXED_USE_PART_IDS = {
  housingLand: "mu-house-land",
  housingBuilding: "mu-house-bld",
  commercialLand: "mu-comm-land",
  commercialBuilding: "mu-comm-bld",
  nonBusinessLand: "mu-nbl",
  /** OH-17 · 1동 — 상가 토지분 중 비과세 한도(건물 전체 정착면적 × 배율)를 넘는 몫. 비사업용이 아니라 상가 토지로 일반 과세한다(계획서 §12). */
  commercialLandExcess: "mu-comm-land-excess",
  /** 주택 부분 증축으로 늘어난 한도 내 토지 중 상가 부수토지 몫 — 비과세 대상이 아니라 상가 토지로 과세한다(겸용 엔진 `exemptCommercialPartAsHouse`의 `extensionLandGain`). */
  commercialLandExtension: "mu-comm-land-ext",
  /** SR1225-136 — 일부가 이미 주택이던 겸용에서 상가를 주택으로 바꾼 부분(`mixed-use-usage-change-cards.ts`) */
  ...USAGE_CHANGE_PART_IDS,
} as const;

export function applyMixedUsePartCardOverrides(
  cards: TransferTaxItemInput[],
  ctx: {
    r: MixedUseGainBreakdown;
    landAcqDate: Date;
    bldAcqDate: Date;
    /** SR1225-136 — 전부 상가였던 건물의 주택 카드 사실(`usageConversionHousingCardFacts`). 그 밖에는 빈 객체. */
    conversionFacts: Partial<TransferTaxItemInput>;
  },
): TransferTaxItemInput[] {
  const { r, landAcqDate, bldAcqDate, conversionFacts } = ctx;
  /**
   * 「소득세법」 §104①2호 괄호 — 토지를 **먼저** 산 겸용은 주택을 취득하기 전의 토지 보유기간을 세지 않는다(조심 2024인3140 — 토지를 먼저 산
   * 사안이다). 주택 카드는 장특을 파트별로 계산하려고 취득일을 따로 가지므로, 세율 기산일만 주택 카드들의 §104② 기산일 중
   * 늦은 날로 맞춘다 — 단건 겸용 `rateParts`와 같은 규칙. 종전엔 카드마다 자기 취득일로 판정해 토지 2015·건물 2023-09 매매에서
   * 토지 카드가 누진(정답 70%)이었다.
   * SR1225-23(결정 Q-11) — 토지를 **나중에** 사 토지에만 단기세율이 걸리면 건물 카드에는 싣지 않는다(건물은 건물 취득일부터 센다). 위 심판례는
   * 토지의 짧은 보유기간을 건물로 옮기는 근거가 아니다. 가를지는 서브엔진이 정한 echo(`housingRatePartsSplit`)를 읽는다 — 여기서 다시 판정하지 않는다.
   * §154③ 본문으로 주택이 된 상가 카드는 같은 토지·건물
   * 날짜라 최댓값을 바꾸지 않고, 그 카드에는 이 날짜를 싣지 않는다(아래 `nonHousingForRate`).
   */
  const housingDates = cards
    .filter((c) => c.propertyType === "housing")
    .map((c) => resolveRateBasisAcquisitionDate(c).getTime());
  const housingRateBasis = Math.max(...housingDates);
  const rateBasis = housingDates.every((t) => t === housingRateBasis)
    ? {}
    : { housingRateBasisDate: new Date(housingRateBasis) };

  /**
   * 「소득세법 시행령」 §154① — 1세대1주택 비과세 보유기간은 「해당 주택」의 보유기간이다. 토지를 먼저 샀어도 주택을 취득하기
   * 전의 토지 보유는 주택부수토지로서의 보유가 아니므로, 주택 토지 카드의 기산일을 건물 카드의 기산일로 늦춘다 — 단건 겸용
   * (건물 취득일로 판정)·분리취득(`split-part-rate.anchor` A-13)과 같은 결과. 토지를 나중에 샀으면 토지 카드 자기 취득일이 이미
   * 늦으므로 그대로다(분리취득 G-3 — 나중 토지 2년 미만분은 과세). 종전엔 토지 2015·건물 2023-09에서 토지 카드가 자기 취득일로
   * 보유 2년을 채워 비과세됐다. 상가 토지 카드는 §154③ 본문으로 주택이 될 때(서브엔진이 건물 보유 2년 이상으로 비과세를
   * 판정했을 때)만 주택 카드라 늦춰도 판정이 같다 — 대상에서 뺐다.
   */
  const buildingCard = cards.find((c) => c.propertyId.startsWith(`${MIXED_USE_PART_IDS.housingBuilding}#`))!;
  const buildingStart = resolveBaseHoldingStartDate({ ...buildingCard, ...conversionFacts }); // SR1225-136 — 기산일 비교도 같은 사실로
  const isCommercialCard = (c: TransferTaxItemInput) =>
    c.propertyId.startsWith(`${MIXED_USE_PART_IDS.commercialLand}#`) ||
    c.propertyId.startsWith(`${MIXED_USE_PART_IDS.commercialBuilding}#`);
  /**
   * 결정 #38 후속 — 증여 세대 통산(`giftHouseholdBasis`)은 카드 자기 취득일을 보지 않고 세대 보유 시작일을 돌려준다. 주택(건물)보다
   * **나중에** 취득한 토지 카드는 「소득세법 시행령」 §154①의 「해당 주택」 보유가 아니라 그 토지를 취득한 날부터 세야 하므로
   * 통산을 걸지 않는다 — 단건 겸용 엔진(`isLaterAcquiredLandHeldTooShort(토지, 건물, 양도일)` — 실제 취득일 비교)과 같은 결과.
   * 종전엔 토지 2023-10·건물 2023-09 증여(통산 시작 2000)에서 컴패니언이 붙으면 토지 카드가 비과세됐고 단건은 과세였다.
   * 상가 토지 카드도 §154③ 본문으로 주택 카드일 때 같다(단건 `exemptCommercialPartAsHouse`의 토지분 제외).
   */
  const landLaterThanBuilding = landAcqDate.getTime() > bldAcqDate.getTime();
  const laterLandOwnStart = (c: TransferTaxItemInput) =>
    landLaterThanBuilding &&
    (c.propertyId.startsWith(`${MIXED_USE_PART_IDS.housingLand}#`) ||
      c.propertyId.startsWith(`${MIXED_USE_PART_IDS.commercialLand}#`)) &&
    giftHouseholdHoldingStart(c.giftHouseholdBasis) !== undefined
      ? { exemptionHoldingStartDate: c.acquisitionDate }
      : {};
  /**
   * 「소득세법」 §89①3호 — 비과세 요건은 「주택」이 갖춰야 하고 딸린 토지는 그 주택을 따른다. 토지 카드의 `acquisitionDate`는 토지 취득일이라
   * 그대로 두면 §154① 거주요건·단서가 토지 날짜로 판정된다 — 선후와 관계없이 건물 취득일로 판정한다(단독 겸용 계산과 같다).
   * 토지를 나중에 산 고유 요건(보유 2년 · 조정대상지역 거주 2년)은 서브엔진이 판정한 결론을 받아 그 토지분의 비과세만 거둔다.
   */
  const landJudgedByHouse = (c: TransferTaxItemInput): Partial<TransferTaxItemInput> =>
    c.propertyId.startsWith(`${MIXED_USE_PART_IDS.housingLand}#`) || c.propertyId.startsWith(`${MIXED_USE_PART_IDS.commercialLand}#`)
      ? {
          houseJudgmentAcquisitionDate: bldAcqDate,
          ...(r.housingPart.laterLandExemptExcluded ? { unitLandExemptExcluded: true as const } : {}),
        }
      : {};
  /**
   * 조특법 §97의3·§97의4 — 특례는 주택부분(주택 토지·건물 카드)에만 붙는다. 판정은 겸용 엔진이 주택 단위로 이미 했으므로(`rental97LthdDetail`)
   * 카드에는 그 두 취득일과 채택 결과를 싣는다. 겸용 엔진이 판정하지 않았으면(§155⑳ 거주주택 등) 카드에서도 뺀다. §154③ 본문으로 주택 카드가 된 상가 카드는 대상이 아니다.
   */
  const rental97 = r.total.reductionDetails?.rental97LthdDetail;
  const rental97Card = (c: TransferTaxItemInput, isHousePart: boolean): Partial<TransferTaxItemInput> => {
    if (isHousePart && rental97) {
      const c97 = rental97 as { specialApplied?: boolean; deductionWithSpecial?: number; deductionWithoutSpecial?: number };
      const comparison =
        c97.specialApplied !== undefined && c97.deductionWithSpecial !== undefined && c97.deductionWithoutSpecial !== undefined
          ? { specialApplied: c97.specialApplied, deductionWithSpecial: c97.deductionWithSpecial, deductionWithoutSpecial: c97.deductionWithoutSpecial }
          : undefined;
      return { rental97HouseUnit: { buildingAcquisitionDate: bldAcqDate, landAcquisitionDate: landAcqDate, ...(comparison ? { comparison } : {}) } };
    }
    // §98의2도 주택부분에만 붙는다 — 주택 카드가 된 상가 카드에서 뺀다. 주택 카드는 일반 엔진이 스스로 판정한다(파트별 공제라 주택 단위 값이 필요 없다).
    const drop = (type: string) => RENTAL_97_LTHD_IDS.has(type) || (!isHousePart && type === "unsold_98_2");
    return c.reductions?.some((x) => drop(x.type)) ? { reductions: c.reductions.filter((x) => !drop(x.type)) } : {};
  };
  /**
   * 나중 취득 토지분만 과세되고 주택 전체는 비과세인 때, 건물 카드의 차손은 비과세분 차손이다(상속증여세과-209 — 통산하지 않는다).
   * §155⑳ 거주주택은 차손 카드가 특례 STEP 전에 반환돼 카드 엔진이 스스로 비과세를 알 수 없다 — 겸용 서브엔진의 결론을 싣는다.
   */
  const exemptLoss = (c: TransferTaxItemInput): Partial<TransferTaxItemInput> =>
    r.housingPart.laterLandExemptExcluded &&
    r.housingPart.isExempt &&
    (c.propertyId.startsWith(`${MIXED_USE_PART_IDS.housingBuilding}#`) || c.propertyId.startsWith(`${MIXED_USE_PART_IDS.commercialBuilding}#`)) &&
    c.transferPrice - c.acquisitionPrice - c.expenses < 0
      ? { unitHouseExemptLoss: true as const }
      : {};
  return cards.map((c) => {
    if (c.propertyType !== "housing") return c;
    const changedRateBasis = usageChangeCardRateBasis(c, r.housingRatePartsSplit === true, rateBasis); // SR1225-136
    if (changedRateBasis) return { ...c, ...changedRateBasis, ...rental97Card(c, false) }; // SR1225-136(결정 15) — 바꾼 부분에는 §97의3 · §97의4 · §98의2 특례를 싣지 않는다
    /**
     * 「소득세법 시행령」 §154③ 본문은 「법 제89조제1항제3호를 적용할 때」 전부를 주택으로 본다 — 비과세 축 규정이다. 상가 카드는
     * 비과세 판정 때문에 주택 카드로 싣지만 세율은 상가 토지·건물 그대로(단건 겸용 `rateParts`의 `commercial_land`·`commercial_building`).
     * 종전엔 나중에 취득한 상가 토지(보유 2년 미만 — 비과세 제외)가 주택 단기세율(1년 미만 70%)을 받았다(정답 50%).
     */
    if (isCommercialCard(c)) return { ...c, ...conversionFacts, nonHousingForRate: true, ...rental97Card(c, false), ...laterLandOwnStart(c), ...landJudgedByHouse(c), ...exemptLoss(c) };
    const laterStart =
      c.propertyId.startsWith(`${MIXED_USE_PART_IDS.housingLand}#`) && buildingStart > resolveBaseHoldingStartDate({ ...c, ...conversionFacts });
    const exemptionStart = laterStart ? { exemptionHoldingStartDate: buildingStart } : {};
    // SR1225-23 — 서브엔진이 토지·건물 세율을 갈랐으면 건물 카드는 건물 취득일부터 센다.
    const cardRateBasis = r.housingRatePartsSplit && c === buildingCard ? {} : rateBasis;
    return { ...c, ...conversionFacts, ...cardRateBasis, ...rental97Card(c, true), ...exemptionStart, ...laterLandOwnStart(c), ...landJudgedByHouse(c), ...exemptLoss(c) };
  });
}
