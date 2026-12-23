/**
 * 장기거주 1세대1주택 기본공제(「소득세법」 §103① 단서 · 2027.1.1. 이후 양도) 요건 질문의 범위 — ⑤ 노출과 ④ 전송이 같은 술어를 쓴다.
 *
 * 거주 10년 · 30억원 이하 · 실제 1주택인 과세 주택에서만 묻는다. 가액은 주택과 딸린 토지 카드를 합쳐 보고, 모르면(함께 양도 「안분」) 묻는다. 답하지 않으면 모름이고 엔진이 연 250만원으로 계산하며 사유를 고지한다(⑧은 막지 않는다).
 * 부담부증여는 답과 무관하게 250만원이라 묻지 않는다. 1주택으로 보는 특례(일시적 2주택 등)도 같다.
 */
import { amendment2027FormFacts } from "./amendment-2027-form-notices";
import { housingPlusRightsOfForm } from "./house-count-inputs-scope";
import { isFullFractionalBundle } from "./transfer-tax-api-asset-basics";
import { getOwnershipRatio } from "@/lib/calc/transfer-tax-api-asset-basics";
import { effectiveBundledSaleMode } from "./bundled-sale-mode";
import { highValueThresholdForDisplay } from "./high-value-threshold-display";
import { parseAmount } from "./number-parse";
import { primaryEnginePropertyType } from "./transfer-tax-api-helpers";
import { buildRedevelopmentPayload } from "./transfer-tax-api-redev";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import {
  LONG_RESIDENCE_DEDUCTION_FROM,
  LONG_RESIDENCE_MAX_PRICE,
  LONG_RESIDENCE_MIN_MONTHS,
  longResidenceMonthsOf,
  type LongResidenceAnswer,
  type LongResidenceFacts,
} from "@/lib/tax-engine/long-residence-basic-deduction";
import { isUnrelatedCounterparty, relatedPartyCounterpartyOf } from "@/lib/tax-engine/related-party-price-adjustment";

export interface LongResidenceScope {
  /** 요건을 묻는 주택 카드의 위치(지분 분할 취득이면 첫 카드가 물건 전체의 답이다) */
  assetIndex: number;
  /** 지분 양도 — 나머지 지분을 배우자가 소유하는지 묻는다 */
  asksCoOwner: boolean;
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

export function longResidenceScope(form: TransferFormData): LongResidenceScope | undefined {
  const rows = amendment2027FormFacts(form);
  const assetIndex = rows.findIndex(({ facts, isMixedHead }) => facts.isOneHouse || isMixedHead);
  if (assetIndex < 0) return undefined;
  const { facts } = rows[assetIndex];
  const asset = form.assets[assetIndex];
  const propertyType = primaryEnginePropertyType(asset);
  const residenceMonths = longResidenceMonthsOf({
    propertyType,
    residencePeriodMonths: facts.residenceMonths ?? 0,
    redevelopment: propertyType === "redevelopment_apt" ? (buildRedevelopmentPayload(asset) as unknown as TransferTaxInput["redevelopment"]) : undefined,
  });
  const price = housePriceOf(form, assetIndex);
  if (
    facts.transferDate < LONG_RESIDENCE_DEDUCTION_FROM ||
    facts.isUnregistered ||
    residenceMonths < LONG_RESIDENCE_MIN_MONTHS ||
    (price.known && price.amount > LONG_RESIDENCE_MAX_PRICE) ||
    price.amount <= highValueThresholdForDisplay(form.transferDate).amount ||
    asset.transferType === "burdened_gift" ||
    housingPlusRightsOfForm(form) > 1
  )
    return undefined;
  const counterparty = relatedPartyCounterpartyOf(asset.rpSaleCounterparty);
  return {
    assetIndex,
    asksCoOwner: getOwnershipRatio(asset) < 1 && !isFullFractionalBundle(form.assets, form.assetSplitMode),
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
    ...(scope.asksCoOwner && answers.coOwnerSpouse ? { coOwnerSpouse: answers.coOwnerSpouse } : {}),
  };
  return Object.keys(longResidenceFacts).length > 0 ? { longResidenceFacts } : {};
}
