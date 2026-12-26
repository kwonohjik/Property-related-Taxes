/**
 * SR1225-136 — 함께 양도 · 지분으로 나눈 겸용 파트 카드가 단건 겸용과 같은 상가 → 주택 용도변경 판정을 하게 한다(`mixed-use-part-cards.ts`).
 *
 * · 취득 때 전부 상가였던 건물 — 주택 카드가 카드마다 비과세를 다시 판정하므로, 겸용 엔진과 같은 입력(`nonHousingToHousingConversion` ·
 *   §155① 종전주택 취득일)을 싣는다. 장특은 취득일부터라 §95⑤ 혼합 공제율은 끈다(`mixedPartUsageConversion`).
 * · 일부가 이미 주택이던 건물 — 겸용 엔진이 바꾼 부분을 비과세에서 뗐으면(`housingPart.usageChangePart`) 그 몫을 주택 카드에서 떼어
 *   «바꾼 부분» 카드 두 장으로 보낸다. 판정은 다시 하지 않는다 — 엔진이 뗀 몫을 그대로 과세한다(세대 축을 지워 비과세 · 표2가 걸리지 않는다).
 *   다주택 중과는 단건이 바꾼 부분에 한 판정(`usageChangeSurcharge` — 사용자 결정 14)을 따른다(`usageChangeCardSurcharge`). 세대 축을 지운 카드는
 *   명부로 판정하므로 1세대1주택 의제의 중과 배제(영 §167의10①15호 등)가 빠진다 — 결정 14가 바로 그 결론이다(바꾼 부분은 §154① 요건 미충족).
 *   취득가액 · 경비는 같은 면적 비율(마이크로㎡ 정수)로 나누고 양도가액이 잔액을 흡수한다 — 카드 양도차익이 엔진 echo와 정확히 같다(증축 증가분 카드와 같은 규약).
 */
import { toAreaMicro } from "@/lib/tax-engine/area-limit";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import { mixedConversionReqInput, mixedConversionTemporaryTwoHouse, resolveMixedUsageChange } from "@/lib/tax-engine/transfer-tax-mixed-use-usage-change";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { MixedUseAssetInput, MixedUseGainBreakdown, MixedUseHousingPart } from "@/lib/tax-engine/types/transfer-mixed-use.types";

type Amounts = { transferPrice: number; acquisitionPrice: number; expenses: number };

/** «바꾼 부분» 카드 id 접미사 — `MIXED_USE_PART_IDS`에 합친다. */
export const USAGE_CHANGE_PART_IDS = {
  housingLandUsageChange: "mu-house-land-chg",
  housingBuildingUsageChange: "mu-house-bld-chg",
} as const;

/** 전부 상가였던 건물의 주택 카드(§154③ 본문으로 주택 카드가 된 상가 카드 포함)에 싣는 사실. 그 밖에는 빈 객체. */
export function usageConversionHousingCardFacts(
  mixedAsset: MixedUseAssetInput,
  companionEngine: TransferTaxItemInput,
  transferDate: Date,
): Partial<TransferTaxItemInput> {
  const change = resolveMixedUsageChange(mixedAsset);
  if (change?.shape !== "all_commercial") return {};
  return {
    ...mixedConversionReqInput(change),
    mixedPartUsageConversion: true,
    temporaryTwoHouse: mixedConversionTemporaryTwoHouse(companionEngine.temporaryTwoHouse, change, transferDate),
  };
}

/**
 * SR1225-136(사용자 결정 14) — 바꾼 부분 카드의 다주택 중과. 단건 겸용이 바꾼 부분을 §154① 요건 미충족으로 다시 판정해(`usageChangeSurcharge`)
 * 중과를 걸었으면 카드도 명부로 판정한다(같은 명부 · 15호 등 의제 배제 없음 · 같은 결론). 걸지 않았으면(한시 유예 · 15호 밖 배제 등) 카드도 닫는다 —
 * 카드 명부 판정이 단건이 본 사실 일부를 갖지 않아도 단건 결론과 갈리지 않게 한다. 실제로 갈리는 시료: 조특법 §98의2 미분양주택 — 단건은 감면 주택이라
 * 중과에서 빼는데(`reductionExclusion`), «바꾼 부분» 카드는 결정 15로 §98의2를 싣지 않아 다시 판정하면 중과가 걸린다(D2-R4 anchor).
 * §155⑧ 수도권 밖 부득이 주택을 가진 세대도 이 분기 없이는 갈린다(D2-R1 anchor). 반대 방향(단건이 중과)은 2주택 · 3주택(§155① + §155②) 시료로 잰다.
 */
export const usageChangeCardSurcharge = (r: Pick<MixedUseGainBreakdown, "usageChangeSurcharge">): Partial<TransferTaxItemInput> =>
  r.usageChangeSurcharge?.applied ? {} : { forceNoMultiHouseSurcharge: true };

/** 바꾼 부분 카드 금액 — 엔진이 떼지 않았으면 undefined. `landBase`는 주택 토지 카드의 (배율 초과분 뺀) 취득가액 · 경비다. */
export function usageChangePartAmounts(
  hp: MixedUseHousingPart,
  landBase: { acquisitionPrice: number; expenses: number },
): { land: Amounts; building: Amounts } | undefined {
  const u = hp.usageChangePart;
  if (!u) return undefined;
  const share = (v: number) => safeMultiplyThenDivide(v, toAreaMicro(u.changedArea), toAreaMicro(u.residentialFloorArea));
  const part = (gain: number, acq: number, exp: number): Amounts => {
    const acquisitionPrice = share(acq);
    const expenses = share(exp);
    return { transferPrice: gain + acquisitionPrice + expenses, acquisitionPrice, expenses };
  };
  return {
    land: part(u.landGain, landBase.acquisitionPrice, landBase.expenses),
    building: part(u.buildingGain, hp.buildingAcqPrice, hp.buildingAppraisalDed),
  };
}

/** `buildMixedUsePartCards`의 카드 조립 함수 모양 */
type CardFn = (
  idBase: string,
  label: string,
  propertyType: TransferTaxItemInput["propertyType"],
  isBuilding: boolean,
  amounts: Amounts,
  acquisitionDate: Date,
  extra?: Partial<TransferTaxItemInput>,
) => TransferTaxItemInput;

/**
 * «바꾼 부분» 카드 두 장 — 주택 세율 · 취득일부터 표1(세대 축을 지워 비과세 · 표2가 걸리지 않는다 — 단건 겸용 `usageChangeCarve`와 같다) ·
 * 중과는 단건 주택분 판정을 따른다(`usageChangeCardSurcharge`). 엔진이 떼지 않았으면 빈 배열.
 */
export function usageChangeCards(
  card: CardFn,
  changed: ReturnType<typeof usageChangePartAmounts>,
  acquisitionDates: { land: Date; building: Date },
  nonHousing: Partial<TransferTaxItemInput>,
  r: Pick<MixedUseGainBreakdown, "usageChangeSurcharge">,
): TransferTaxItemInput[] {
  if (!changed) return [];
  const extra = { ...nonHousing, ...usageChangeCardSurcharge(r) };
  return [
    card(USAGE_CHANGE_PART_IDS.housingLandUsageChange, "주택 부수토지(상가에서 바꾼 부분)", "housing", false, changed.land, acquisitionDates.land, extra),
    card(USAGE_CHANGE_PART_IDS.housingBuildingUsageChange, "주택 건물(상가에서 바꾼 부분)", "housing", true, changed.building, acquisitionDates.building, extra),
  ];
}

/**
 * «바꾼 부분» 카드의 세율 기산 — 주택 카드와 같게 한다(SR1225-23 — 서브엔진이 주택 토지 · 건물 세율을 갈랐으면 건물 카드는 건물 취득일부터 센다).
 * 바꾼 부분 카드가 아니면 undefined.
 */
export function usageChangeCardRateBasis(
  c: Pick<TransferTaxItemInput, "propertyId">,
  housingRatePartsSplit: boolean,
  rateBasis: Partial<TransferTaxItemInput>,
): Partial<TransferTaxItemInput> | undefined {
  if (c.propertyId.startsWith(`${USAGE_CHANGE_PART_IDS.housingBuildingUsageChange}#`)) return housingRatePartsSplit ? {} : rateBasis;
  return c.propertyId.startsWith(`${USAGE_CHANGE_PART_IDS.housingLandUsageChange}#`) ? rateBasis : undefined;
}

export const minusAmounts = (a: Amounts, b: Amounts | undefined): Amounts =>
  b ? { transferPrice: a.transferPrice - b.transferPrice, acquisitionPrice: a.acquisitionPrice - b.acquisitionPrice, expenses: a.expenses - b.expenses } : a;
