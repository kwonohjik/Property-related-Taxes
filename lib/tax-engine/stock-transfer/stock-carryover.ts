/**
 * 주식 이월과세 §97의2① — 게이트 판정 · 시나리오 A/B · ②3호 비교과세
 *
 * 계획서: docs/02-design/features/stock-carryover-97-2-necessary-expense.plan.md
 *
 * ## 이 모듈이 정하는 것
 *
 * 1. **「§97의2①에 해당하는 자산」인가** (`isStockCarryoverEligible`) — 게이트 5축
 * 2. 해당하면 **필요경비를 증여자 기준으로 재구성**한 입력(시나리오 A)
 * 3. 해당하지 않거나 ②3호로 배제되면 **수증자 기준**(시나리오 B)
 * 4. **②3호 비교** — 판정은 **자산별**, 비교 금액은 **전체 결정세액**
 *
 * ## 🔑 배제되면 세율도 함께 돌아간다
 *
 * §104②2호의 대상은 「§97의2제1항에 **해당하는 자산**」이다. ①이 적용되지 않으면 그 자산은
 * 해당 자산이 아니므로 보유기간도 수증일 기산으로 돌아간다. 그래서 시나리오 B는
 * `acquisitionCause`를 **`"purchase"`로 되돌린다** — 부동산 `buildInputB`와 같은 규약이다
 * (`transfer-tax-carryover.ts:616-645` · 선행 계획서 D-2가 연혁으로 종결).
 *
 * ⚠️ 이 되돌림을 빼면 「배제됐는데 세율만 소급」하는 과소과세가 된다(계획서 P-2).
 *
 * ## ⚠️ 기타자산은 **나목(시설물이용권)만** 대상이다
 *
 * 영 §163의2①이 확장하는 자산은 §94①**2호가목**과 §94①**4호나목**(= **시설물이용권**)이다.
 * 4호 **다목·라목** 주식은 대상이 아니다(계획서 §1.2). 나목은 주식(3호)과 기간이 다르다 —
 * 1년이 아니라 부동산과 같은 10년(2023.1.1. 전 증여분 5년)이고, 2025.1.1. 증여분 게이트도 없다.
 *
 * Layer 2 (Pure Engine): DB 직접 호출 없음. 세액 계산 함수는 매개변수로 주입받는다.
 */

import { actualAcquisitionPerShare } from "./stock-actual-acquisition";
import { isCarryoverRelationExcluded } from "../carryover-donor-death";
import { isStockCarryoverEra, isWithinCarryoverPeriod } from "../data/carryover-scope-era";
import { isFacilityRight } from "./stock-facility-right";
import { isSplitMode } from "./stock-transfer-helpers";
import { isSection94_4Asset, type Section94_4Facts } from "./stock-deemed-acquisition-date";
import { isWithinFacilityCarryoverPeriod } from "./stock-facility-right-carryover";
import { isBookLostAtAcquisition } from "./gift-acquisition-163-9";
import { isGiftLikeEstimationBlocked } from "./gift-acquisition-163-9";
import { assertStockRelatedPartyAcquisitionBeforeCarryoverReset } from "./stock-related-party-adjust";
import { resolveDeemedProfit453 } from "./stock-deemed-profit-45-3";
import { assertTaxedGiftBeforeCarryoverReset } from "./stock-taxed-gift-163-10";
import type { StockTransferInput, AcquisitionLot } from "./types/stock-transfer.types";
import type { ForeignStockInput } from "./types/foreign-stock.types";
import { isForeignStockItem, type AggregateStockItemInput } from "./foreign-stock-aggregate-adapter";
import { isForeignCarryoverEligible, buildForeignScenarioA, buildForeignScenarioB } from "./foreign-stock-carryover";
import { solveCarryoverCombination } from "./stock-carryover-solver";

/**
 * carryover 대상 종목 수 상한 — 2ⁿ 조합을 전수 계산하므로 방어선이 필요하다.
 * 실무상 1~2건이다. 초과는 입력 오류로 본다(⑧ validate가 먼저 막아야 한다).
 */
export const MAX_CARRYOVER_ITEMS = 10;

// ============================================================
// 1. 게이트 — 「§97의2①에 해당하는 자산」인가
// ============================================================

/**
 * §94② 제4호(기타자산) 자산은 §97의2① 대상이 아니다. 시설물이용권(4호 나목)만 영 §163의2①로 대상.
 *
 * §97의2① 대상은 §94①1호·3호와 영 §163의2①의 §94①2호가목·4호나목이고, §94②는 3호·4호에 모두
 * 해당하면 4호를 적용한다 — 그래서 시장 선택(`marketType`)이 아니라 **분류와 같은 leaf**로 본다.
 * ⑫(`stock-transfer-tax-refines-single-mode.ts`)가 같은 함수를 쓴다.
 */
export function isCarryoverAssetExcluded(f: Section94_4Facts & Parameters<typeof isFacilityRight>[0]): boolean {
  return !isFacilityRight(f) && isSection94_4Asset(f);
}

/**
 * §97의2① 대상 여부. **다섯 축을 모두 통과해야 한다.**
 *
 *   ⓐ 취득원인이 `carryover_gift`     — 사용자의 §97의2① 해당 **선언**
 *   ⓑ §94② 제4호(기타자산)가 아닐 것  — 영 §163의2①(`isCarryoverAssetExcluded`). 나목 시설물이용권은 별도 기간으로 판정
 *   ⓒ 증여일 ≥ 2025-01-01             — 부칙 제20615호 §8 「시행 이후 **증여받는 자산**부터」
 *   ⓓ 양도일 − 증여일 ≤ **1년**        — §97의2① 괄호(주식은 10년이 아니다)
 *   ⓔ **관계 요건**                    — 배우자 사별 제외 · 직계존비속 양도 당시 사망 제외 ·
 *                                       배우자·직계존비속이 아니면 본문 요건 불충족
 *
 * ⓔ는 부동산이 쓰는 무의존 leaf를 **그대로 재사용**한다 — 인자가 사실만 받으므로
 * 자산 종류와 무관하다(메모리 `feedback_sibling_path_already_implements_rule`).
 *
 * ⚠️ **증여자 취득일이 없으면 대상이 아니다** — ①1호·§104②2호가 그 날짜로 기산하므로
 *    값이 없으면 승계를 계산할 수 없다(⑧ validate가 먼저 막는다).
 */
export function isStockCarryoverEligible(input: StockTransferInput): boolean {
  if (input.acquisitionCause !== "carryover_gift") return false;
  if (isFacilityRight(input)) {
    return (
      input.donorAcquisitionDate !== undefined &&
      isWithinFacilityCarryoverPeriod(input.acquisitionDate, input.transferDate) &&
      !isCarryoverRelationExcluded(input.donorRelation, input.donorDeceased, input.transferDate)
    );
  }
  if (isCarryoverAssetExcluded(input)) return false; // ⓑ
  if (!input.donorAcquisitionDate) return false;
  if (!isStockCarryoverEra(input.acquisitionDate)) return false; // ⓒ
  if (!isWithinCarryoverPeriod(input.acquisitionDate, input.transferDate, "stock")) return false; // ⓓ
  // ⓔ — 직계존비속 「양도 당시 사망」 괄호의 기준일은 **양도일**이다(2025.12.23. 개정 부칙 제7조 「양도하는 경우부터」)
  if (isCarryoverRelationExcluded(input.donorRelation, input.donorDeceased, input.transferDate)) {
    return false;
  }
  return true;
}

/**
 * **lot(split) 판** — sub-lot 하나의 취득단가를 정한다.
 *
 * 🔑 **1년 요건(§97의2① 괄호)은 「매도 시점」 기준이다.** lot의 기산일은 매도 매칭 **전에**
 * 확정되므로 lot만 보고는 판정할 수 없고, 하나의 매수 lot이 1년 경계를 사이에 둔 두 매도에
 * 걸릴 수도 있다 — 그때는 **sub-lot마다 답이 갈린다**(계획서 L-3).
 * 그래서 세율 축의 `resolveLotStartDate`와 달리 `saleDate`를 받는다.
 *
 * 승계 조건을 못 넘으면 **수증 당시 평가액**(= lot 자신의 단가)으로 돌아간다.
 */
export function resolveLotAcquisitionPrice(
  lot: AcquisitionLot,
  saleDate: Date,
): number {
  const own = lot.perShareAcquisitionPrice;
  if (lot.donorAcquisitionPrice === undefined) return own;
  return isLotCarryoverApplicable(lot, saleDate) ? lot.donorAcquisitionPrice : own;
}

/**
 * **「이 sub-lot에 §97의2①이 걸리는가」** — 게이트 4축(종목 축 ⓐ는 lot의 `acquisitionCause`).
 *
 * ①1호(취득가액 승계)·①2호(증여자 자본적지출)·①3호(증여세 상당액)가 **같은 판정**을 써야 한다.
 * 취득가액만 승계하고 자본적지출은 안 받는 식으로 갈리면 조문 하나를 반만 적용하는 것이 된다.
 *
 * ⚠️ ①1호는 **추가로** `donorAcquisitionPrice`가 있어야 의미가 있지만(없으면 승계할 값이 없다),
 *    ①2호·①3호는 그 값과 무관하게 성립한다 — 그래서 여기서는 취득가액 유무를 보지 않는다.
 */
export function isLotCarryoverApplicable(lot: AcquisitionLot, saleDate: Date): boolean {
  if (lot.acquisitionCause !== "carryover_gift") return false;
  if (!isStockCarryoverEra(lot.acquisitionDate)) return false;
  if (!isWithinCarryoverPeriod(lot.acquisitionDate, saleDate, "stock")) return false;
  return !isCarryoverRelationExcluded(lot.donorRelation, lot.donorDeceased, saleDate);
}

/**
 * lot 판 ①2호·①3호 — **매도된 몫만** 산입한다.
 *
 * · ①2호 자본적지출: `floor(총액 × 매칭주식수 / lot 주식수)`
 * · ①3호 증여세: 영 §163의2② 안분 = `산출세액 × (양도한 해당 자산가액 / 증여세 과세가액)`.
 *   분자는 **매칭주식수 × 증여 당시 1주당 평가액**(= `perShareAcquisitionPrice`, §163⑨)이다 —
 *   lot 자체가 그 증여로 받은 주식이라 엔진이 안다(종목 축은 증여재산에 주식 외가 섞일 수
 *   있어 사용자에게 직접 묻는다).
 *
 * 한도(영 §163의2② 후단)는 **종목 단위**라 여기서 걸지 않는다 — 오케스트레이터의 몫이다.
 */
export function accrueLotCarryoverExpense(
  lot: AcquisitionLot,
  matchedShares: number,
  saleDate: Date,
): { capex: number; giftTax: number } {
  if (matchedShares <= 0 || lot.shareCount <= 0) return { capex: 0, giftTax: 0 };
  if (!isLotCarryoverApplicable(lot, saleDate)) return { capex: 0, giftTax: 0 };

  const totalCapex = lot.donorCapitalExpenditure ?? 0;
  const capex =
    totalCapex > 0
      ? Number((BigInt(totalCapex) * BigInt(matchedShares)) / BigInt(lot.shareCount))
      : 0;

  const tax = lot.donorGiftTaxAmount ?? 0;
  const taxable = lot.donorGiftTaxableValue ?? 0;
  const transferred = matchedShares * lot.perShareAcquisitionPrice;
  const giftTax =
    tax > 0 && taxable > 0 && transferred > 0
      ? Number((BigInt(tax) * BigInt(transferred)) / BigInt(taxable))
      : 0;

  return { capex, giftTax };
}

/**
 * split 종목에 §97의2①이 걸릴 lot이 하나라도 있는가 — ②3호 비교 대상 판정용.
 *
 * 🔑 **기준은 `donorAcquisitionDate`다**(취득가액이 아니다). ①이 적용되면 그 자산은
 * 「§97의2①에 해당하는 자산」이므로 **②3호 비교를 거쳐야 한다** — 승계할 취득가액을
 * 입력하지 않아 효과가 세율 소급(§104②2호)뿐이더라도 마찬가지다. 종전에는
 * `donorAcquisitionPrice`가 있는 lot만 대상으로 봐서, 세율 축만 걸린 lot이 **비교 없이
 * 무조건 소급**됐다(P-10 — 단건 `isStockCarryoverEligible`은 날짜만 요구해 비대칭이었다).
 */
export function hasCarryoverLot(input: StockTransferInput): boolean {
  if (isCarryoverAssetExcluded(input)) return false;
  return (input.acquisitionLots ?? []).some(
    (l) =>
      l.acquisitionCause === "carryover_gift" &&
      l.donorAcquisitionDate !== undefined &&
      isStockCarryoverEra(l.acquisitionDate) &&
      // 관계 요건의 직계존비속 사망 기준일은 양도일이다. 분할 매도는 한 과세기간 안이라(`stock-split-sale-period-gate`)
      // 대표 양도일(가장 이른 매도일)로 판정해도 2026.1.1. 경계를 넘나들지 않는다.
      !isCarryoverRelationExcluded(l.donorRelation, l.donorDeceased, input.transferDate),
  );
  // 1년 요건(ⓓ)은 매도일을 알아야 하므로 여기서 보지 않는다 — 매칭 시점의
  // `isLotCarryoverApplicable`이 판정하며, 넘기지 못하면 A와 B가 같아져 동률로 수렴한다.
}

/**
 * 매수 건(분할·일자별 다건)이 있는 국내 종목의 **종목 축** 이월과세 입력을 떼어 낸다.
 *
 * 두 축이 함께 오면 증여자 자본적지출·증여세 상당액이 두 번 빠진다(ST-24). ④는 다건에서 종목 축을
 * 싣지 않으므로 여기는 직접 API·저장 이력의 방어선이다 — 400으로 막지 않고 경고로 알린다.
 * ⚠️ `buildStockScenarioB`를 쓰지 않는다(매수 건까지 되돌린다). 상속·합병 원인은 금액 이중 반영이 없어 둔다.
 */
function dropItemCarryoverForLots(input: StockTransferInput): StockTransferInput {
  if (input.acquisitionCause !== "carryover_gift" || !isSplitMode(input)) return input;
  return {
    ...input,
    acquisitionCause: "purchase",
    donorRelation: undefined,
    donorDeceased: undefined,
    donorAcquisitionDate: undefined,
    donorAcquisitionPrice: undefined,
    donorAcquisitionStdPrice: undefined,
    donorAcquisitionMethod: undefined,
    donorAcquisitionMarketSamplePrice: undefined,
    donorAcquisitionMarketSampleDate: undefined,
    donorCapitalExpenditure: undefined,
    giftTaxAmount: undefined,
    transferredAssetValue: undefined,
    giftTaxableValue: undefined,
    itemCarryoverIgnoredForLots: true,
  };
}

/** 종목 축이든 매수 건이든 이월과세를 선언했는가 */
function declaresCarryover(input: StockTransferInput): boolean {
  return (
    input.acquisitionCause === "carryover_gift" ||
    (input.acquisitionLots ?? []).some((l) => l.acquisitionCause === "carryover_gift")
  );
}

// ============================================================
// 2. 증여세 상당액 — 영 §163의2②
// ============================================================

/**
 * 영 §163의2② 안분 (한도 적용 **전**).
 *
 * > 증여세 상당액 = **증여세 산출세액** × (**양도한 해당 자산가액** / **증여세 과세가액**)
 *
 * 분모가 0이면 산입하지 않는다(0 나눗셈 방어).
 * 곱셈이 조 단위를 넘을 수 있어 BigInt로 계산한 뒤 원 미만 절사한다.
 */
export function apportionStockGiftTax(input: StockTransferInput): number {
  const tax = input.giftTaxAmount ?? 0;
  const transferred = input.transferredAssetValue ?? 0;
  const taxable = input.giftTaxableValue ?? 0;
  if (tax <= 0 || transferred <= 0 || taxable <= 0) return 0;
  return Number((BigInt(tax) * BigInt(transferred)) / BigInt(taxable));
}

// ============================================================
// 3. 시나리오 빌더
// ============================================================

/**
 * 시나리오 B — §97의2① **미적용**.
 *
 * 취득가액은 사용자가 입력한 **증여 당시 평가액** 그대로이고,
 * `acquisitionCause`를 `"purchase"`로 되돌려 **세율 축(§104②2호)도 함께** 미적용으로 만든다.
 * 승계용 입력은 전부 제거해 하류가 실수로 읽지 못하게 한다.
 */
export function buildStockScenarioB(input: StockTransferInput): StockTransferInput {
  // 특수관계인 가격 조정 취득측(영 §163⑩) — 아래에서 취득원인을 매매로 되돌리기 전에 범위를 본다
  assertStockRelatedPartyAcquisitionBeforeCarryoverReset(input);
  // 영 §163⑩1호 증여의제이익 가산도 «매매» 취득만 받는다 — 매매로 되돌린 뒤에는 범위 판정을 우회하므로 원래 입력으로 먼저 막는다
  if (input.deemedProfit453 !== undefined || input.deemedProfit453HeldShares !== undefined) {
    // 취득원인이 «purchase»가 아니라 의제취득일 판정 전에 범위 밖으로 막힌다 — 그래서 false로 둔다
    resolveDeemedProfit453(input, (input.acquisitionLots?.length ?? 0) > 0, false);
  }
  // 과세받은 증여재산가액 가감(영 §163⑩1호)도 이월과세 원인은 범위 밖이다 — 같은 이유로 원래 입력으로 먼저 막는다
  assertTaxedGiftBeforeCarryoverReset(input);
  /**
   * 영 §163⑨ — B의 취득가액은 증여일 상증법 평가액이고 이를 «실지거래가액으로 본다»(가목).
   * 수증자 측에는 나목(매매사례·환산)이 들어설 자리가 없다(국심2007중1761). UI·⑧·⑫가 이 조합을
   * 막지만, 구 이력·API 직접 호출이 넘긴 추계 모드가 B에 남으면 «평가액이 아닌 값 + 개산공제»로
   * 계산된다 — 그래서 B에서 실가로 되돌린다. 술어는 ⑧·⑫와 같은 단일 소스다.
   * 장부분실(법 §99①4 후단)이면 환산이 열려 있어 건드리지 않는다 — 술어가 거짓이다.
   */
  const giftEstimation163_9 = isGiftLikeEstimationBlocked(
    input.acquisitionCause,
    input.acquisitionMode,
    isBookLostAtAcquisition(input),
  );
  return {
    ...input,
    ...(giftEstimation163_9
      ? {
          acquisitionMode: "actual" as const,
          expenseMode: "actual" as const,
          acquisitionMarketSamplePrice: undefined,
          acquisitionMarketSampleDate: undefined,
        }
      : {}),
    // 배제됐다는 **사실**을 남긴다 — 아래에서 `acquisitionCause`를 되돌리므로 흔적이 사라진다.
    carryoverOutcome: "excluded",
    // A/B 비교 표시용 echo — 아래에서 승계 입력을 전부 지우므로 여기서 떠 둔다.
    carryoverGiftDateValuationPerShare: actualAcquisitionPerShare(input),
    // 비교표 「적용」 열 — 증여자 매매사례면 그 사례가가 A의 1주당 취득가액이다(환산은 엔진 산출이라 echo 없음)
    carryoverDonorPricePerShare:
      resolveDonorAcquisitionMethod(input) === "sale_case"
        ? input.donorAcquisitionMarketSamplePrice
        : input.donorAcquisitionPrice,
    /**
     * split 모드 — **lot도 함께** 되돌린다. 종목 축만 바꾸면 `allocateLots`가 lot의
     * `carryover_gift`를 보고 계속 승계해 「배제됐는데 취득가액은 승계」가 된다.
     */
    acquisitionLots: input.acquisitionLots?.map((l) =>
      l.acquisitionCause === "carryover_gift"
        ? {
            ...l,
            acquisitionCause: "purchase" as const,
            donorAcquisitionDate: undefined,
            donorAcquisitionPrice: undefined,
            donorCapitalExpenditure: undefined,
            donorGiftTaxAmount: undefined,
            donorGiftTaxableValue: undefined,
          }
        : l,
    ),
    acquisitionCause: "purchase",
    donorAcquisitionDate: undefined,
    donorAcquisitionPrice: undefined,
    donorAcquisitionStdPrice: undefined,
    // `donorAcquisitionMethod`는 남긴다 — B는 `acquisitionCause`가 purchase라 엔진이 읽지 않고, 결과 라벨 echo로만 쓴다
    donorAcquisitionMarketSamplePrice: undefined,
    donorAcquisitionMarketSampleDate: undefined,
    donorCapitalExpenditure: undefined,
    giftTaxAmount: undefined,
    transferredAssetValue: undefined,
    giftTaxableValue: undefined,
  };
}

/**
 * 증여자 취득가액 **산정 방식** — §97의2①1호 「§97①1호에 따른 금액」의 가목/나목.
 *
 * 명시값이 우선이고, 부재(구 이력·API 직접 호출)면 종전 규약을 그대로 도출한다:
 * 증여자 실가가 있으면 가목, 수증자 `acquisitionMode`가 `estimated`면 환산(Phase 3).
 * 둘 다 아니면 `undefined` — 승계할 취득가액이 없어 세율 축(§104②2호)·①2호·①3호만 걸린다.
 *
 * ⚠️ 종전 `sale_case`(수증자 매매사례)는 **도출하지 않는다** — 그 값은 증여일 기준이라
 *    증여자 취득 당시 금액이 될 수 없다(§176의2③1호 「취득일 전후 3개월」의 취득일은 증여자의 것).
 */
export function resolveDonorAcquisitionMethod(
  input: Pick<StockTransferInput, "donorAcquisitionMethod" | "donorAcquisitionPrice" | "acquisitionMode">,
): StockTransferInput["donorAcquisitionMethod"] {
  if (input.donorAcquisitionMethod) return input.donorAcquisitionMethod;
  if (input.donorAcquisitionPrice !== undefined) return "actual";
  if (input.acquisitionMode === "estimated") return "estimated";
  return undefined;
}

/**
 * 시나리오 A 골격 — §97의2① 적용. 증여세 상당액은 **한도 계산 후** 주입받는다.
 *
 * · ①1호 — 취득가액을 **증여자 취득 당시 실지거래가액**으로 승계(§97①1호 가목)
 * · ①2호 — 증여자 자본적지출을 필요경비에 포함 (⚠️ 양도비 §97①3호는 제외)
 * · ①3호 — 증여세 상당액 산입
 *
 * · 나목 — 증여자 매매사례(영 §176의2③1호) · 증여자 기준 환산(Phase 3). 방식은
 *   `resolveDonorAcquisitionMethod`가 정한다(계획서 `stock-carryover-sale-case-donor-basis.plan.md`).
 *
 * ⚠️ `acquisitionCause`는 `"carryover_gift"`를 **유지**한다 — 세율 축이 증여자 취득일로
 *    기산해야 하기 때문이다(§104②2호).
 */
function buildStockScenarioABase(
  input: StockTransferInput,
  giftTaxIncluded: number,
): StockTransferInput {
  const donorCapex = input.donorCapitalExpenditure ?? 0;
  const method = resolveDonorAcquisitionMethod(input);

  /**
   * ①1호 **가목** — 증여자 취득 당시 실지거래가액을 아는 경우. 실가로 승계한다.
   * (실가 경로에서는 필요경비가 실비 합산이다 — 개산공제는 추계(나목) 전용.)
   */
  if (method === "actual" && input.donorAcquisitionPrice !== undefined) {
    return {
      ...input,
      acquisitionMode: "actual",
      perShareAcquisitionPrice: input.donorAcquisitionPrice,
      /**
       * 🔴 **입력 «방식»도 함께 되돌린다.** 수증자가 「합계 직접 입력」으로 자기 취득가를
       * 넣어 뒀다면 `acquisitionActualInputMode: "total"`이 남고, STEP 3이 그 합계를 우선해
       * **위에서 덮어쓴 증여자 실가를 무시**한다 — 이월과세가 조용히 무력화된다.
       * anchor AT-5가 이 자리를 지킨다.
       */
      acquisitionActualInputMode: "per_share",
      acquisitionTotalPrice: undefined,
      expenseMode: "actual",
      // ①2호 — 증여자 자본적지출
      actualExpenses: (input.actualExpenses ?? 0) + donorCapex,
      // ①3호 — 증여세는 필요경비 확정 **후** 가산한다(타입 주석 참조)
      carryoverGiftTaxExpense: giftTaxIncluded,
      carryoverOutcome: "applied",
      // 표시 전용 echo — 위에서 `perShareAcquisitionPrice`를 덮어쓰므로 여기서 남겨 둔다.
      carryoverDonorCapexApplied: donorCapex,
      carryoverGiftDateValuationPerShare: actualAcquisitionPerShare(input),
      carryoverDonorPricePerShare: input.donorAcquisitionPrice,
    };
  }

  /**
   * ①1호 **나목 — 매매사례가액**(영 §176의2③1호) — 증여자 취득일 전후 3개월 이내 매매사례.
   *
   * 취득가액 = 증여자 사례가 × 주식수. §97②2호 **본문**이라 필요경비 = 개산공제(영 §163⑥4)이고,
   * 그 「취득당시의 기준시가」는 **증여자 취득 당시**의 것(`donorAcquisitionStdPrice`)이다.
   * 기준시가가 없으면 override를 0으로 둔다 — 비워 두면 basis가 **수증연도** 순손익·순자산으로
   * 기준시가를 만들어 증여일 기준 개산공제가 섞인다.
   *
   * 🔑 증여자 자본적지출(①2호)은 **산입하지 않는다** — §97②2호 본문은 나목 금액에 개산공제만
   *    더하고 §97①2호 금액을 더하지 않는다(실비로 갈아타는 단서는 환산 한정). echo도 0이다.
   *    사례가가 없으면 승계할 금액이 없으므로 아래 종전 경로(세율 축만)로 간다.
   */
  if (method === "sale_case" && (input.donorAcquisitionMarketSamplePrice ?? 0) > 0) {
    return {
      ...input,
      acquisitionMode: "sale_case",
      acquisitionMarketSamplePrice: input.donorAcquisitionMarketSamplePrice,
      acquisitionMarketSampleDate: input.donorAcquisitionMarketSampleDate,
      acquisitionStdPriceOverridePerShare: input.donorAcquisitionStdPrice ?? 0,
      ...(isFacilityRight(input) ? { facilityStdPriceAtAcquisition: input.donorAcquisitionStdPrice } : {}),
      expenseMode: "estimated",
      carryoverGiftTaxExpense: giftTaxIncluded,
      carryoverOutcome: "applied",
      carryoverDonorCapexApplied: 0,
      carryoverGiftDateValuationPerShare: actualAcquisitionPerShare(input),
      carryoverDonorPricePerShare: input.donorAcquisitionMarketSamplePrice,
    };
  }

  /**
   * ①1호 **나목** — 증여자 실지거래가액을 확인할 수 없어 **환산**하는 경우.
   *
   * 환산취득가 = 양도가 × (**취득 당시 기준시가** / 양도 당시 기준시가)이고,
   * 이월과세면 분자가 **증여자 취득 당시**의 것이다. 분모(양도측)는 이월과세와 무관하므로
   * 건드리지 않는다.
   *
   * 🔑 **분자를 재계산하지 않고 「취득측 입력」을 증여자 값으로 갈아 끼운다.** 환산 분기가
   *   5개(취득후상장·거래정지·비상장·취득일거래정지·상장)이고 각각 분모 산정이 달라서,
   *   분모를 밖으로 꺼내 재환산하면 분기마다 다른 코드가 필요하다. 입력 치환은 **한 곳**이다.
   */
  const donorStd = input.donorAcquisitionStdPrice;
  return {
    ...input,
    /**
     * 수증자 측 모드는 영 §163⑨로 실가(평가액)다 — 증여자 환산이면 A에서만 환산으로 바꾼다.
     * 종전(Phase 3)은 수증자 `acquisitionMode: "estimated"`를 그대로 흘려 보냈다.
     */
    ...(method === "estimated"
      ? { acquisitionMode: "estimated" as const, expenseMode: "estimated" as const }
      : {}),
    ...(donorStd !== undefined
      ? {
          // 상장 1개월 종가평균 경로의 취득측 입력
          acquisitionDatePriceAvg1Month: donorStd,
          // 취득측 보충평가(비상장·거래정지)를 우회하고 이 값을 취득기준시가로 확정한다
          acquisitionStdPriceOverridePerShare: donorStd,
          ...(isFacilityRight(input) ? { facilityStdPriceAtAcquisition: donorStd } : {}),
        }
      : {}),
    // ①2호 — 환산 모드에서도 증여자 자본적지출은 **나목(자본적지출+양도비)** 의 일부다.
    //   §97②2호 단서 비교에 참여해야 하므로 `actualExpenses`가 맞다.
    actualExpenses: (input.actualExpenses ?? 0) + donorCapex,
    carryoverGiftTaxExpense: giftTaxIncluded,
    carryoverOutcome: "applied",
    carryoverDonorCapexApplied: donorCapex,
    carryoverGiftDateValuationPerShare: actualAcquisitionPerShare(input),
  };
}

/**
 * 시나리오 A 확정 — 증여세 상당액의 **한도**까지 반영한다.
 *
 * 영 §163의2② 후단: 「필요경비로 산입되는 증여세 상당액은 **양도가액에서 법 제97조제1항 및
 * 제2항의 금액을 공제한 잔액을 한도**로 한다」 = **증여세 가산 직전 양도차익**.
 *
 * ⇒ 증여세를 0으로 둔 A를 한 번 계산해 그 양도차익을 한도로 삼는다(부동산과 동형 —
 *   `transfer-tax-carryover.ts:360-366`). 한도는 **그 종목 단독**으로 정해지므로
 *   조합마다 다시 구할 필요가 없다.
 */
export function buildStockScenarioA(
  input: StockTransferInput,
  calcTransferIncome: (i: StockTransferInput) => number,
): StockTransferInput {
  const apportioned = apportionStockGiftTax(input);
  if (apportioned <= 0) return buildStockScenarioABase(input, 0);

  const cap = Math.max(0, calcTransferIncome(buildStockScenarioABase(input, 0)));
  return buildStockScenarioABase(input, Math.min(apportioned, cap));
}

// ============================================================
// 4. ②3호 비교 — 자산별 판정 · 전체 결정세액
// ============================================================

/**
 * carryover 종목의 A/B를 확정해 **그대로 계산에 넘길 수 있는 입력 배열**을 돌려준다.
 *
 * ## ②3호를 조건으로 옮기면
 *
 * > 3. 제1항을 적용하여 계산한 양도소득 **결정세액**이 제1항을 적용하지 아니하고 계산한
 * >    양도소득 **결정세액**보다 **적은 경우**
 *
 * 자산 *i* 는 `T(i=적용) < T(i=미적용)` 이면 배제된다. 나머지 자산의 상태는 그대로 둔다.
 * ⇒ 최종 조합은 **자기 자신을 재생산하는 조합**이어야 한다:
 *
 * ```
 *   모든 i:  (i가 적용 상태인가)  ===  (T(i=적용) ≥ T(i=미적용))
 * ```
 *
 * (동률은 「적은 경우」가 아니므로 **적용을 유지**한다 — 그래서 `≥`다.)
 *
 * ## 왜 전체 결정세액인가 (Q-2)
 *
 * 「결정세액」은 §92의 계산 순서를 거친 **과세기간 단위** 개념이고, 조문에 「자산별 결정세액」은
 * 없다. 주식은 §103① 기본공제가 **그룹 단위 연 1회**라 종목 단위로 비교하면 실제로 판정이
 * 뒤집힌다(실측 격자 56건 중 4건 · 계획서 §4 Q-2).
 *
 * ## 복수해 (Q-2b)
 *
 * 조건을 만족하는 조합이 여럿이면 **적용(A)이 가장 많은 것**을 택한다. 실측 24건에서
 * 복수해는 **전부 세액 동률**이었다 — 이 규칙은 세액이 아니라 표시·세율 축을 결정론적으로
 * 고정하기 위한 것이다.
 *
 * @param inputs          종목 배열 (그대로의 사용자 입력)
 * @param computeTotalTax 배열 전체의 **결정세액** 합계 (순환 방지를 위해 주입)
 * @param calcTransferIncome 단건 양도소득금액 (증여세 한도 계산용)
 */
export function resolveStockCarryover<T extends AggregateStockItemInput>(
  inputs: T[],
  computeTotalTax: (list: T[]) => number,
  calcTransferIncome: (i: T) => number,
): T[] {
  const isForeign = (v: T): v is T & ForeignStockInput => isForeignStockItem(v);
  // 매수 건이 있으면 이월과세는 매수 건이 정본이다 — 이후 대상 판정·A/B·base는 떼어 낸 배열을 읽는다
  inputs = inputs.map((v) => (isForeign(v) ? v : (dropItemCarryoverForLots(v as StockTransferInput) as T)));

  const targets: number[] = [];
  for (let i = 0; i < inputs.length; i++) {
    const v = inputs[i];
    // 국외주식(§94①3호다목)은 같은 §97의2①이지만 필요경비 틀이 §118의4라 게이트·시나리오를 따로 둔다.
    // 국내 split 종목은 종목 축 `acquisitionCause`가 아니라 **lot**에 이월과세가 실린다.
    const eligible = isForeign(v)
      ? isForeignCarryoverEligible(v)
      : isStockCarryoverEligible(v as StockTransferInput) || hasCarryoverLot(v as StockTransferInput);
    if (eligible) targets.push(i);
  }

  /**
   * 게이트를 못 넘은 `carryover_gift`는 **여기서 B로 되돌린다**.
   *
   * 🔑 이것이 계획서 **P-6**의 수정이다 — 종전에는 `calcHoldingPeriod`가 게이트 중
   * ⓒ·ⓓ만 보고 **관계 요건(ⓔ)을 판정하지 않아**, 배우자 사별·직계존비속 사망·관계
   * 부적격인데도 증여자 취득일로 소급했다(과소과세).
   */
  const base = inputs.map((v, i) => {
    if (targets.includes(i)) return v;
    if (isForeign(v)) return v.acquisitionCause === "carryover_gift" ? (buildForeignScenarioB(v) as T) : v;
    const d = v as StockTransferInput;
    // 제4호 자산은 매수 건의 선언도 되돌려야 한다 — `hasCarryoverLot`이 거짓이라 남겨 두면 lot 엔진이 승계한다
    if (isCarryoverAssetExcluded(d) && declaresCarryover(d)) {
      return { ...buildStockScenarioB(d), carryoverExclusionReason: "not_eligible_asset" } as T;
    }
    return d.acquisitionCause === "carryover_gift" || hasCarryoverLot(d) ? (buildStockScenarioB(d) as T) : v;
  });

  if (targets.length === 0) return base;
  if (targets.length > MAX_CARRYOVER_ITEMS) {
    throw new Error(
      `이월과세 대상 종목이 ${targets.length}건입니다 — ${MAX_CARRYOVER_ITEMS}건을 초과하면 ` +
        `§97의2②3호 조합 비교를 계산할 수 없습니다.`,
    );
  }

  // 시나리오는 종목마다 한 번만 만든다(조합 수와 무관).
  const scenarioA = new Map<number, T>();
  const scenarioB = new Map<number, T>();
  for (const i of targets) {
    const v = inputs[i];
    if (isForeign(v)) {
      scenarioA.set(i, buildForeignScenarioA(v, (x) => calcTransferIncome(x as unknown as T)) as T);
      scenarioB.set(i, buildForeignScenarioB(v) as T);
    } else {
      scenarioA.set(i, buildStockScenarioA(v as StockTransferInput, (x) => calcTransferIncome(x as unknown as T)) as T);
      scenarioB.set(i, buildStockScenarioB(v as StockTransferInput) as T);
    }
  }

  return solveCarryoverCombination<T>({
    targets,
    base,
    scenarioA,
    scenarioB,
    computeTotalTax,
    attachComparison: (item, comparison) => ({ ...item, carryoverComparison: comparison }),
  });
}
