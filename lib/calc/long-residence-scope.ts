/**
 * 장기거주 1세대1주택 기본공제(「소득세법」 §103① 단서 · 2027.1.1. 이후 양도) 요건 질문의 범위 — ⑤ 노출과 ④ 전송이 같은 술어를 쓴다.
 *
 * 거주 10년 · 30억원 이하 · 실제 1주택인 과세 주택에서만 묻는다. 가액은 주택과 딸린 토지 카드를 합쳐 보고, 모르면(함께 양도 「안분」) 묻는다. 매수자 부담 양도소득세를 더하는 카드는 매매대금이 12억원 이하여도 양도가액이 넘을 수 있어 하한을 보지 않는다. 답하지 않으면 모름이고 엔진이 연 250만원으로 계산하며 사유를 고지한다(⑧은 막지 않는다).
 * 부담부증여 · 재개발 청산금 단독 신고는 답과 무관하게 250만원이라 묻지 않는다. 실제 1주택이 아닌 세대(1주택으로 보는 특례 포함 — 엔진 `isActualOneHouse`)도 같다.
 */
import { amendment2027FormFacts } from "./amendment-2027-form-facts";
import { heldRightsForEngine, soleHouseFactsOfCard } from "./house-count-inputs-scope";
import { axisBEffectiveAsset } from "./axis-b-effective-asset";
import { earlierSharePriorResidence, shareRedevResidenceSplit } from "./axis-b-share-residence";
import { isFullFractionalBundle } from "./transfer-tax-api-asset-basics";
import { getOwnershipRatio } from "@/lib/calc/transfer-tax-api-asset-basics";
import { effectiveBundledSaleMode } from "./bundled-sale-mode";
import { effectiveSelfOwns } from "./self-owns-scope";
import { highValueThresholdForDisplay } from "./high-value-threshold-display";
import { parseAmount } from "./number-parse";
import { primaryEnginePropertyType } from "./transfer-tax-api-helpers";
import { buildRedevelopmentPayload } from "./transfer-tax-api-redev";
import { isReceiveOnlyFiling } from "./redev-field-scope";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import {
  LONG_RESIDENCE_DEDUCTION_FROM,
  LONG_RESIDENCE_MAX_PRICE,
  LONG_RESIDENCE_MIN_MONTHS,
  isActualOneHouse,
  longResidenceMonthsOf,
  type LongResidenceAnswer,
  type LongResidenceFacts,
} from "@/lib/tax-engine/long-residence-basic-deduction";
import { isUnrelatedCounterparty, relatedPartyCounterpartyOf } from "@/lib/tax-engine/related-party-price-adjustment";

export interface LongResidenceScope {
  /** 요건을 묻는 주택 카드의 위치(지분 분할 취득이면 첫 카드가 물건 전체의 답이다) */
  assetIndex: number;
  /** 본인 소유가 아닌 부분 — 모두 배우자가 소유하는지 묻는다. 본인이 전부 소유하면 `undefined` */
  othersOwn: { share: boolean; part?: "land" | "building" } | undefined;
  /** 「양도 상대방」(§96③ 입력)에서 이미 답한 특수관계 여부 — 있으면 다시 묻지 않는다 */
  answeredRelatedBuyer: Extract<LongResidenceAnswer, "yes" | "no"> | undefined;
}

/** 주택 + 딸린 토지 카드의 양도가액(지분이면 물건 전체). 안분 전이라 모르면 묶음 총액을 상한으로 준다. */
function housePriceOf(form: TransferFormData, assetIndex: number): { amount: number; known: boolean } {
  const whole = parseAmount(form.contractTotalPrice);
  if (form.assets.length === 1 || isFullFractionalBundle(form.assets, form.assetSplitMode)) return { amount: whole, known: true };
  if (effectiveBundledSaleMode(form) !== "actual") return { amount: whole, known: false };
  const unit = form.assets.filter((a, i) => i === assetIndex || (a.assetKind === "land" && a.landNature === "appurtenant"));
  return { amount: unit.reduce((s, a) => s + parseAmount(a.actualSalePrice), 0), known: true };
}

/** 실제 1주택인가 — 엔진과 같은 술어. 세대 사실은 ④가 싣는 값과 같은 leaf로 만든다. */
const isActualOneHouseForm = (form: TransferFormData, assetIndex: number): boolean =>
  isActualOneHouse({
    isOneHousehold: form.isOneHousehold,
    householdHousingCount: parseInt(form.householdHousingCount || "1", 10) || 0,
    presaleRights: heldRightsForEngine(form),
    ...soleHouseFactsOfCard(form, assetIndex),
  });

/** 본인 소유가 아닌 부분 — 공유 지분과 토지 · 건물 한쪽(소유자 다름). 다른 세대 소유 건물에 딸린 토지는 실제 1주택이 아니라 여기 오지 않는다. */
function othersOwnOf(form: TransferFormData, asset: TransferFormData["assets"][number]): LongResidenceScope["othersOwn"] {
  const share = getOwnershipRatio(asset) < 1 && !isFullFractionalBundle(form.assets, form.assetSplitMode);
  const selfOwns = effectiveSelfOwns(asset);
  const part = selfOwns === "building_only" ? "land" : selfOwns === "land_only" ? "building" : undefined;
  return share || part ? { share, ...(part ? { part } : {}) } : undefined;
}

/**
 * 본인의 거주 개월 — 지분으로 나눠 취득한 주택은 가장 긴 지분의 값이다(어느 지분이든 10년이 되면 묻는다 · 카드 순서와 무관하다).
 * 지분 카드는 첫 카드의 거주를 승계하고, 첫 카드가 배우자에게 증여받은 지분이면 그 전부터 보유한 지분은 더 길다. 재개발 완공주택은 카드마다 종전 · 신축주택 거주를 따로 받는다.
 */
function longestResidenceMonths(form: TransferFormData, assetIndex: number, inputMonths: number): number {
  const monthsOf = (asset: TransferFormData["assets"][number], inherited: number, share?: ReturnType<typeof shareRedevResidenceSplit>): number => {
    const propertyType = primaryEnginePropertyType(asset);
    const redevelopment = propertyType === "redevelopment_apt" ? { ...buildRedevelopmentPayload(asset), ...(share && { priorHouseResidenceMonths: share.priorHouseResidenceMonths }) } : undefined;
    return longResidenceMonthsOf({ propertyType, residencePeriodMonths: inherited, redevelopment: redevelopment as unknown as TransferTaxInput["redevelopment"] });
  };
  if (!isFullFractionalBundle(form.assets, form.assetSplitMode)) return monthsOf(form.assets[assetIndex], inputMonths);
  return Math.max(
    ...form.assets.map((raw, i) => {
      const asset = axisBEffectiveAsset(form, i);
      return i === 0 ? monthsOf(asset, inputMonths) : monthsOf(asset, inputMonths + earlierSharePriorResidence(raw, form.assets[0]), shareRedevResidenceSplit(asset));
    }),
  );
}

export function longResidenceScope(form: TransferFormData): LongResidenceScope | undefined {
  const rows = amendment2027FormFacts(form);
  const assetIndex = rows.findIndex(({ facts, isMixedHead }) => facts.isOneHouse || isMixedHead);
  if (assetIndex < 0) return undefined;
  const { facts } = rows[assetIndex];
  const asset = form.assets[assetIndex];
  const residenceMonths = longestResidenceMonths(form, assetIndex, facts.residenceMonths ?? 0);
  const price = housePriceOf(form, assetIndex);
  if (
    facts.transferDate < LONG_RESIDENCE_DEDUCTION_FROM ||
    facts.isUnregistered ||
    residenceMonths < LONG_RESIDENCE_MIN_MONTHS ||
    (price.known && price.amount > LONG_RESIDENCE_MAX_PRICE) ||
    (asset.buyerPaysTransferTax !== true && price.amount <= highValueThresholdForDisplay(form.transferDate).amount) ||
    asset.transferType === "burdened_gift" ||
    isReceiveOnlyFiling(asset) ||
    !isActualOneHouseForm(form, assetIndex)
  )
    return undefined;
  const counterparty = relatedPartyCounterpartyOf(asset.rpSaleCounterparty);
  return {
    assetIndex,
    othersOwn: othersOwnOf(form, asset),
    answeredRelatedBuyer: counterparty === "none" ? undefined : isUnrelatedCounterparty(counterparty) ? "no" : "yes",
  };
}

/** ④ 자산별 전송 값 — 질문이 뜨지 않는 카드에 남은 답은 싣지 않는다. */
export function longResidencePayload(form: TransferFormData, index: number): { longResidenceFacts?: LongResidenceFacts } {
  const scope = longResidenceScope(form);
  if (!scope || (index !== scope.assetIndex && !isFullFractionalBundle(form.assets, form.assetSplitMode))) return {};
  const answers = form.assets[scope.assetIndex].longResidenceFacts ?? {};
  const relatedBuyer = scope.answeredRelatedBuyer ?? answers.relatedBuyer;
  const longResidenceFacts: LongResidenceFacts = {
    ...(relatedBuyer ? { relatedBuyer } : {}),
    ...(answers.nonResident ? { nonResident: answers.nonResident } : {}),
    ...(scope.othersOwn && answers.coOwnerSpouse ? { coOwnerSpouse: answers.coOwnerSpouse } : {}),
  };
  return Object.keys(longResidenceFacts).length > 0 ? { longResidenceFacts } : {};
}
