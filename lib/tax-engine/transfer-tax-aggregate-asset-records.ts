/**
 * 다건 집계 — **자산별 단건 엔진 호출 + 세율군 분류** (800줄 분리, 2026-09-11)
 *
 * `transfer-tax-aggregate.ts` 가 811줄로 정책(트리거 800 · 착지 ≤700)을 넘겨 분리했다.
 * `computeAggregateOnce` 는 580줄짜리 **단일 함수**라 함수 이동이 불가능했다 —
 * 플레이북의 **「거대 단일 함수는 구조분해」** 를 적용해 스텝 경계마다 입출력을 실측했다:
 *
 * | 스텝 | 줄 | in | out |
 * |---|---:|---:|---|
 * | **M-1+M-2** | **138** | **1**(`warnings`) | **1**(`assetRecords`) |
 * | M-3 | 35 | 5 | 4 |
 * | M-10 | 51 | 8 | 4 |
 *
 * M-1+M-2 가 압도적으로 좁다. 호출부가 `const assetRecords = buildAssetRecords(...)` 로
 * 받으면 **하류 참조가 하나도 바뀌지 않는다** — 무동작임을 diff 의 형태가 보장한다.
 *
 * ⚠️ `warnings` 는 **참조로 받아 push 한다**(블록 안에서 경고를 쌓는다). 복사본을 넘기면
 *    경고가 조용히 사라진다.
 */

import { compareKeys } from "./transfer-tax-aggregate-content-key";
import { contentKeyOf } from "./transfer-tax-aggregate-content-key";
import {
  calcTax,
  calculateTransferTax,
  type TransferTaxInput,
} from "./transfer-tax";
import { lossOffsetRateKey } from "./loss-offset-rate-key";
import { splitPartsForLossOffset } from "./transfer-tax-split-part-seeds";
import { splitPartKeyOf } from "./transfer-tax-split-part-key";
import { rentalExcessPartDetail, rentalLaterLandPartDetail } from "./transfer-tax-rental-housing-nbl-split";
import type { SplitGainResult } from "./types/transfer-split-gain.types";
import type { AssetRecord } from "./transfer-tax-aggregate-helpers";
import { parsedRatesOnce } from "./transfer-tax-aggregate-helpers";
import type { RateClause } from "./transfer-tax-rate-clause";
import type { ParsedRates } from "./transfer-tax-helpers";
import type { MultiHouseSurchargeResult } from "./multi-house-surcharge";
import {
} from "./transfer-tax-penalty";
import {
} from "./transfer-tax-aggregate-reduction-step";
import {
  type CarryoverScenarioOverrides,
} from "./transfer-tax-aggregate-carryover-scope";
import { TaxCalculationError } from "./tax-errors";
import { soleSplitRightShareDateNotice, soleSplitRightFactsWithheldNotice } from "./transfer-tax-redevelopment-shared-ownership";
import { nblShareExemptionWithheldNotice } from "./non-business-land/sole-split-share-notice";
import {
  applyOneHouseUnitPrice,
  oneHouseUnitOrder,
  resolveOneHouseUnit,
  resolveUnitExcessShares,
  isUnitExcessSignMixed,
  unitExcess915NotApplied,
  UNIT_EXCESS_915_NOT_APPLIED_NOTICE,
  toHouseVerdict,
} from "./transfer-tax-one-house-unit";
import { highValueExcessRulingNoticeText } from "./transfer-tax-appurtenant-land";
import {
  classifyRateGroup,
} from "./transfer-tax-aggregate-helpers";
// picker 6종 + 세율군 1-pass 집계 — 800줄 정책 분리(Phase A-0)
import {
} from "./transfer-tax-aggregate-pickers";

export { classifyRateGroup };

import type { TaxRatesMap } from "@/lib/db/tax-rates";
import { ratesForTransferDate, type RatesByTransferDate } from "./transfer-tax-item-rates";
import { separateLandCardReductionNotice } from "./transfer-reductions/new-housing-appurtenant-land-2x";
import { incomeDeductionReducibleOf, incomeDeductionSourceIdOf, housingTaxReductionIdOf } from "./transfer-tax-aggregate-pickers";
import { landOnlyRateInput } from "./land-only-owner-household";
import { nblNetShareFields } from "./transfer-tax-lthd-nbl-part";
import { lthdAfterSameRateParts, sameGbPieceKey, type SameRateGain } from "./lthd-same-piece";
// transfer-tax-penalty 직접 호출 없음 — 자산별 가산세는 단건 엔진이 처리, aggregate는 합산만 수행.

// ============================================================
// 타입 — ./types/transfer-aggregate.types 로 분리 (800줄 정책)
// 기존 소비자들을 위해 본체 파일에서 재수출한다.
// ============================================================

import {
} from "./transfer-tax-lthd-steps";
import type {
  TransferTaxItemInput,
  AggregateTransferInput,
} from "./types/transfer-aggregate.types";

/**
 * §102② 통산 키의 재료(적용 호 · 적용 세율) — **차손 자산만 재계산한다**.
 *
 * 🔴 **차손 자산은 세율 정보를 갖지 않는다.** 양도차익이 0 이하면 `calculateTransferTax`가
 *   `buildLossTransferTaxResult`로 조기반환하는데, 그 결과는 `appliedRate: 0`을 싣고
 *   `rateClause`를 **아예 넣지 않는다**(세율 단계에 도달하지 않는다). 그래서 결과값을 그대로
 *   키로 쓰면 **모든 차손이 «자기만의 키»에 갇혀 §167의2①1호가 영구 공전한다** — 통산이
 *   전부 2호 안분으로 떨어지고, 그것이 곧 제보된 결함이다.
 *
 * ⇒ 차손 자산에 한해 **같은 `calcTax`를 과세표준 0으로 한 번 더 태워** 적용 호·세율만 얻는다.
 *   세액을 만들지 않으므로 결과에 영향이 없고, 「같은 판정을 손으로 다시 적는」 dual truth도
 *   생기지 않는다(memory `feedback_ui_engine_dual_truth_avoidance`).
 *
 * ⚠️ **차익 자산은 결과값을 그대로 쓴다** — 재계산하면 안 된다. 조특법 특칙(§98①1호 20% 등)은
 *   엔진 **내부 플래그**(`forceFlatRate20`)로 주입돼 밖에서 `calcTax`를 불러도 재현되지 않는다.
 *   그런 자산의 `rateClause`는 애초에 undefined이고, 그때는 `solo:` 키로 묶지 않는 것이 안전측이다.
 *
 * ⚠️ 과세표준 0에서는 §104① 후단(「둘 이상의 호에 해당하면 **큰** 산출세액」) 비교가 전부 동률이라
 *   **특례 호가 그대로 남는다**(`compareWithClause1`은 「큰 것」이라 동률에서 바뀌지 않는다).
 *   차손 자산에는 산출세액이 없어 「어느 호가 이겼는가」라는 물음 자체가 성립하지 않으므로,
 *   자산의 성격이 지목하는 호를 쓰는 것이 자연스럽다.
 */
function resolveRateFacts(
  pa: { correctedSingleInput: TransferTaxInput; result: { transferGain: number; rateClause?: RateClause; appliedRate: number; surchargeReliefRate?: number; multiHouseSurchargeEvaluation?: MultiHouseSurchargeResult } },
  parsedRates: ParsedRates,
): { rateClause: RateClause | undefined; appliedRate: number; surchargeReliefRate: number | undefined } {
  if (pa.result.transferGain > 0) {
    return { rateClause: pa.result.rateClause, appliedRate: pa.result.appliedRate, surchargeReliefRate: pa.result.surchargeReliefRate };
  }
  const tr = calcTax(0, parsedRates, pa.correctedSingleInput, pa.result.multiHouseSurchargeEvaluation);
  return { rateClause: tr.rateClause, appliedRate: tr.appliedRate, surchargeReliefRate: tr.surchargeReliefRate };
}

export function buildAssetRecords(
  input: AggregateTransferInput,
  rates: TaxRatesMap,
  carryoverOverrides: CarryoverScenarioOverrides,
  warnings: string[],
  /** E-14n — 자산별 양도일 세율. 없으면 `rates` 하나로 전 자산을 계산한다(종전 · 같은 양도일 번들). */
  ratesByTransferDate?: RatesByTransferDate,
): AssetRecord[] {
  // M-1: 건별 단건 엔진 호출 (기본공제 스킵, 차손 허용)
  const computeOne = (item: TransferTaxItemInput, assetIdx: number) => {
    // 단건 route와 같은 기준 — 그 자산의 양도일로 고른 세율 행(E-14n).
    const itemRates = ratesForTransferDate(item.transferDate, rates, ratesByTransferDate);
    const singleInput: TransferTaxInput = {
      ...(item as unknown as TransferTaxInput),
      annualBasicDeductionUsed: 0,
      skipBasicDeduction: true,
      // [E4] 신고서 단위 amendment가 route에서 primary item에 spread돼도 자산별 계산에
      // 누수되지 않도록 strip. 정정은 아래 집계 결정세액에 대해 1회만 계산한다(§3.3 누수 버그 수정).
      amendment: undefined,
    };
    // 자산 단위 계산 오류에 **자산 번호를 붙인다** — 이 루프에는 try/catch가 없어 예외가
    // 그대로 route까지 전파되는데, 다건에서는 어느 자산이 원인인지 메시지만으로 알 수 없다.
    let result;
    try {
      // §97의2②3호 — 신고단위 비교 결과를 내려보낸다(지정 없으면 단건 엔진이 자체 판정).
      const scenarioOverride = carryoverOverrides[assetIdx];
      result = calculateTransferTax(
        singleInput,
        itemRates,
        scenarioOverride ? { carryoverScenarioOverride: scenarioOverride } : undefined,
      );
    } catch (e: unknown) {
      if (e instanceof TaxCalculationError) {
        throw new TaxCalculationError(e.code, `자산 ${assetIdx + 1}: ${e.message}`, {
          ...(e.details ?? {}),
          assetIndex: assetIdx + 1,
        });
      }
      throw e;
    }
    /**
     * 🔴 **단건 경고를 집계가 통째로 버리고 있었다** (2026-08-26 · R-5 실측).
     *
     * `computeAggregateOnce`는 `warnings` 배열을 만들고 **한 번도 채우지 않았다**
     * (`warnings.push` 0건). 그래서 §89② 판정 불가 안내·§155⑦3호 귀농 사후관리·
     * §156의2⑬ 추징 등 **모든 단건 경고**가 다건·일괄양도에서 사라졌다.
     *
     * ⚠️ 자산이 여럿이므로 **어느 자산의 경고인지** 라벨을 붙인다 — 안 붙이면 3자산 번들에서
     *    같은 문구가 세 번 나오고 무엇을 확인해야 하는지 알 수 없다.
     * ⚠️ 같은 자산에서 중복은 그대로 둔다(단건 엔진이 이미 dedupe한다).
     */
    // 축 B 입주권 — 첫 지분 판정 선언을 쓴 지분의 취득일 차이 고지(지분 전부를 보는 이 층에서만 판정된다).
    const shareDateNotice = soleSplitRightShareDateNotice(
      item,
      input.properties[0],
      result.redevelopmentDetail,
    );
    // 축 B 입주권 — 첫 지분이 승계라 원조합원인 이 지분에 §89①4호 판정 선언이 없는 경우의 고지(옮길 선언이 없고 입력 경로도 없다).
    const factsWithheldNotice = soleSplitRightFactsWithheldNotice(singleInput, input.properties[0]);
    // 축 B 토지 — 첫 지분의 취득 경위 의존 의제 선언을 이 지분 판정에 끈 경우의 고지(④ `buildFractionalShareNblRecord`).
    const nblShareNotice = nblShareExemptionWithheldNotice(item, input.properties[0]);
    for (const w of [...(result.warnings ?? []), ...(shareDateNotice ? [shareDateNotice] : []), ...(factsWithheldNotice ? [factsWithheldNotice] : []), ...(nblShareNotice ? [nblShareNotice] : [])]) {
      const label = item.propertyLabel ? `[${item.propertyLabel}] ` : "";
      const line = `${label}${w}`;
      if (!warnings.includes(line)) warnings.push(line);
    }

    // 정밀 NBL 판정이 원시 플래그를 override한 경우, 결과가 노출한 판정값으로 item을 교정.
    // (원시 isNonBusinessLand=사용자 체크박스 vs 정밀판정=사업용 불일치 시 그룹·세율 오적용 방지)
    const nblJudgment = result.nonBusinessLandJudgmentDetail;
    /**
     * 🔴 STEP 0.62(상업용건물 부수토지 초과분)도 `nblOverride`의 소스여야 한다 (E6-01, 2026-09-02 코드리뷰).
     *
     * 단건 엔진은 `runCommercialAppurtenantLandStep`이 `effectiveInput`에
     * `isNonBusinessLand: true` + `nonBusinessLandAreaRatio`를 **파생 주입**하고 그 값으로 세율을 정한다.
     * 그런데 그 파생 입력은 result에 echo되지 않아 여기 `correctedSingleInput`에 복원되지 않았고,
     * 그룹 세액 재계산에서 「소득세법」 §104①8호 +10%p가 통째로 사라졌다
     * (실측 그룹세액 −14,403,750원 → §104⑤ 1호 바닥 완충 후 최종 **11,683,750원 과소**).
     * clause8 echo도 0이 되어 §104⑤ 8호 크로스 조정이 함께 소실됐다.
     *
     * ⇒ 단건 엔진이 낸 **echo**(`result.commercialNblPart.injected`)를 그대로 쓴다. 재판정하면 dual truth가 된다 — 2026-11 이후 비율은
     *    면적 비율이 아니라 «토지분 양도차익 × 초과 비율 ÷ 자산 양도차익»(NBL2611-V5-BX01)이라 양도가액·취득가액·경비가 필요하고,
     *    그 값을 만든 곳은 단건 엔진뿐이다.
     */
    const cbNblPart = result.commercialNblPart;
    const nblOverrideBase = nblJudgment
      ? {
          isNonBusinessLand: nblJudgment.isNonBusinessLand,
          nonBusinessLandAreaRatio: nblJudgment.surcharge.nonBusinessAreaRatio,
        }
      : cbNblPart
        ? { ...cbNblPart.injected }
        : undefined;
    // NBL2611-V5-G1 — 파트별 장특이 갈린 자산은 «장특 차감 후» 비사업용 파트 몫을 그대로 싣는다(자산 `income`이 장특 차감 후 값이다 — 면적 비율로 다시 나누면 파트 소득이 어긋난다).
    const nblNetShare = result.nblPartLthd?.netShare;
    // 원시 플래그(정밀 판정 없음)로 부분 비사업용을 넣은 자산은 `nblOverrideBase`가 없다 — 그래도 몫은 싣는다(단건 STEP 7과 같은 입력).
    const nblOverride = nblNetShare ? { ...nblOverrideBase, ...nblNetShareFields(nblNetShare) } : nblOverrideBase;
    /**
     * 배우자등 이월과세(§97의2) — **채택된 시나리오의 §104② 기산 사실**로 item을 교정.
     *
     * 단건 엔진은 STEP 0.475에서 `workingInput`을 채택 시나리오 입력으로 갈아탄 뒤 세율을
     * 정한다(A=증여자 취득일·`gift` / B=증여 등기접수일·`purchase`). 그런데 여기 `item`은
     * **원본**이라 `acquisitionCause`가 `"carryover_gift"` 그대로다 —
     * 아래 두 소비자가 **채택 결과를 못 보고** 최상위 `donorAcquisitionDate` 유무만으로 갈렸다:
     *   · `classifyRateGroup`      (M-2 세율군 = §104⑤ 버킷·§102② 통산 범위·기본공제 우선순위)
     *   · `aggregateByGroup`→`calcTax` (`correctedSingleInput`이 곧 `taxRateInput`)
     *
     * 실측(토지 10억 · 증여자 2010-01-01 취득 · 2025-09-01 증여 · 2026-06-01 양도, mock 세율):
     *   · **A 채택**인데 `short_term`으로 분류 → 단건 228,660,000 vs 일괄 315,000,000 (**+86,340,000 과대**)
     *   · **B 채택**인데 `progressive`로 분류 → 단건 350,000,000 vs 일괄 258,060,000 (**−91,940,000 과소**)
     * 두 방향이 **정확히 반대**라 최상위 `donorAcquisitionDate` 배선만으로는 한쪽을 고치면
     * 다른 쪽이 깨진다 — 교정은 「채택 결과를 반영」하는 이 층에서만 성립한다.
     * anchor `aggregate-carryover-adopted-rate-basis.anchor.test.ts` (되돌리면 C-2·C-5·C-6 3건 red).
     *
     * ⚠️ 사실을 그대로 덮어쓸 뿐 「어느 세율군인가」를 넘기지 않는다(엔진 헬퍼는 사실만 받는다).
     */
    // 토지·건물 파트 이월과세는 파트별 취득일·원인을 `splitDetail`에 싣는다(자산 단위와 상호배제) — 안 덮으면 증여일로 단기세율이 붙는다.
    const rateBasisOverride = result.carryoverTaxationDetail?.adoptedRateBasis ?? result.splitDetail?.carryoverRateBasis;
    /**
     * 토지만 본인 — 단건 STEP 7과 같은 세율 판정 입력(`landOnlyRateInput`)을 따른다: 같은 세대는 `max(토지, 주택)`(토지가 나중일 때만 토지 취득일 —
     * 계획서 `land-only-lthd-rate-basis.plan.md` Q-2 a), 다른 세대는 토지 취득일 + 비주택 세율(Q-3 a · 서면법규과-944).
     * 이월과세 채택 시나리오 교정이 뒤에서 덮는다(A면 증여자 취득일).
     */
    const landOnlyRate = landOnlyRateInput(singleInput);
    const landOnlyOverride = landOnlyRate === singleInput
      ? undefined
      : { acquisitionDate: landOnlyRate.acquisitionDate, ...(landOnlyRate.nonHousingForRate ? { nonHousingForRate: true } : {}) };
    /**
     * 명부 없는 fallback 감면주택 중과 배제(STEP 0.45 — 리뷰 US-38)도 단건 엔진 안에서만 파생 주입된다.
     * 원 입력으로 그룹 세액을 다시 구하면 `calcTax`가 원시 플래그로 중과를 되살린다(실측: 컴패니언 겸용 §99의3 매매 284,205,000 ↔ 겸용 먼저 242,772,000).
     */
    const reductionExclOverride = result.surchargeExcludedByReduction ? { surchargeExcludedByReduction: true } : undefined;
    /**
     * 조특법 세율 특칙(§98①1호 20% · §98의3④·§98의5③·§98의6③) — 단건 STEP 7이 세율 입력에만 주입하는 내부 플래그라
     * 원 입력으로 그룹 세액을 다시 구하면 소실된다(리뷰 US-39). 결과 echo로 같은 입력을 되살린다.
     * 감면 자체는 별개 축이라 감면 입력은 건드리지 않는다.
     */
    const special = result.rateSpecialInjected;
    const rateSpecialOverride: Partial<TransferTaxInput> | undefined =
      special?.kind === "flat_rate_20"
        ? { forceFlatRate20: true }
        : special?.kind === "suppress_short_term"
          ? { suppressShortTermRate: true, ...(special.by ? { suppressShortTermRateBy: special.by } : {}) }
          : undefined;
    const hasOverride =
      nblOverride !== undefined || rateBasisOverride !== undefined || landOnlyOverride !== undefined || reductionExclOverride !== undefined ||
      rateSpecialOverride !== undefined;
    const correctedItem: TransferTaxItemInput = hasOverride
      ? { ...item, ...landOnlyOverride, ...nblOverride, ...rateBasisOverride, ...reductionExclOverride, ...rateSpecialOverride }
      : item;
    const correctedSingleInput: TransferTaxInput = hasOverride
      ? { ...singleInput, ...landOnlyOverride, ...nblOverride, ...rateBasisOverride, ...reductionExclOverride, ...rateSpecialOverride }
      : singleInput;
    return { item, correctedItem, correctedSingleInput, singleInput, result, rates: itemRates };
  };

  /**
   * F-13 — 「1세대1주택 단위」(주택 + 배율 이내 부수토지 카드)가 있으면 12억 분모를 합계액으로 두고
   * 주택 카드를 **먼저** 계산해 그 판정을 부수토지 카드에 넘긴다(`transfer-tax-one-house-unit.ts`).
   * 단위가 없으면 종전과 같은 순서·입력이다.
   */
  const unit = resolveOneHouseUnit(input.properties, warnings);
  const unitItems = applyOneHouseUnitPrice(input.properties, unit);
  const perAsset: ReturnType<typeof computeOne>[] = new Array(unitItems.length);
  // 일반건물 파트 카드 — 같은 물건·같은 공제율끼리 합계 × 율이 되도록 앞 카드의 (공제율, 과세 양도차익)을 뒤 카드에 넘긴다(`lthd-same-piece.ts`).
  const priorLthdGains = new Map<string, SameRateGain[]>();
  for (const assetIdx of oneHouseUnitOrder(unitItems.length, unit)) {
    const item =
      unit && unit.landIdxs.includes(assetIdx)
        ? {
            ...unitItems[assetIdx],
            appurtenantHouseVerdict: toHouseVerdict(unitItems[unit.houseIdx], perAsset[unit.houseIdx].result),
          }
        : unitItems[assetIdx];
    const pieceKey = sameGbPieceKey(item.propertyId);
    const prior = pieceKey === undefined ? undefined : priorLthdGains.get(pieceKey);
    perAsset[assetIdx] = computeOne(prior ? { ...item, samePiecePriorLthdGains: prior } : item, assetIdx);
    if (pieceKey !== undefined) {
      const { taxableGain, longTermHoldingRate: rate, longTermHoldingDeduction } = perAsset[assetIdx].result;
      // 누계 산식으로 정해진 공제액만 잇는다 — 특례(가업상속·임대 등)로 정해진 공제액은 「차익 × 율」이 아니라 이어 붙일 수 없다.
      if (rate > 0 && taxableGain > 0 && longTermHoldingDeduction === lthdAfterSameRateParts(prior, taxableGain, rate))
        priorLthdGains.set(pieceKey, [...(prior ?? []), { rate, taxableGain }]);
    }
  }
  /**
   * #17-2 확장 — 고가주택 단위 + 배율 초과 부수토지: 기획재정부 재산세제과-915(2011.10.27.) 회신 방식은 «전체 부수토지»의 안분값에서 초과분 양도차익을 한 번 뺀다.
   * 위 1차 계산은 카드마다 자기 양도차익만 안분해(한도 내 카드가 초과분 카드를 모른다) 초과분이 반영되지 않는다 — 1차 결과로 단위 몫을 정하고 해당 카드만 다시 계산한다.
   * 몫을 줄 카드가 없으면(12억 이하 · 비과세 아님 · 초과분 없음) 아무것도 하지 않는다.
   */
  if (unit) {
    const shares = resolveUnitExcessShares(unitItems, unit, perAsset.map((pa) => pa.result));
    for (const [assetIdx, share] of shares) {
      const base = unit.landIdxs.includes(assetIdx)
        ? { ...unitItems[assetIdx], appurtenantHouseVerdict: toHouseVerdict(unitItems[unit.houseIdx], perAsset[unit.houseIdx].result) }
        : unitItems[assetIdx];
      perAsset[assetIdx] = computeOne({ ...base, highValueExcessShare: share }, assetIdx);
    }
    if (shares.size > 0) {
      const line = highValueExcessRulingNoticeText(unitItems[unit.houseIdx].transferDate);
      if (!warnings.includes(line)) warnings.push(line);
      // 주택 카드가 토지·건물 가액 구분 없이 자기 토지를 들고 있으면(분리 파트 없음) 그 토지는 «전체 부수토지»에 합산할 수 없다 — 한도 내 부수토지 카드끼리만 계산했다는 사실을 밝힌다.
      if (!perAsset[unit.houseIdx].result.splitDetail && (unitItems[unit.houseIdx].acquisitionArea ?? 0) > 0) {
        const lumped =
          "주택 카드가 토지·건물 가액 구분 없이 자기 토지를 포함하고 있어, 그 토지의 양도차익은 위 «전체 부수토지»에 합산하지 못했습니다 — " +
          "한도 내 부수토지 카드와 배율 초과 카드만으로 계산했습니다(확인 필요).";
        if (!warnings.includes(lumped)) warnings.push(lumped);
      }
      // 토지 차손 단위 — 같은 식을 부호만 대칭으로 썼다는 사실(음수 몫)을 밝힌다.
      if ([...shares.values()].some((s) => s < 0)) {
        const loss =
          "부수토지가 모두 양도차손이라 같은 식을 부호만 바꿔 적용했습니다 — 기준면적 이내 토지분은 전체 부수토지 양도차손의 안분값에서 " +
          "배율 초과분 양도차손을 뺀 금액(양수면 0)입니다. 이 회신은 양도차익만 다뤘고, 고가주택 양도차손을 기준금액 초과분만 통산한 조세심판원 결정" +
          "(조심2016부0323)에 맞춰 같은 틀을 썼습니다.";
        if (!warnings.includes(loss)) warnings.push(loss);
      }
    }
    // SR1225-139 — 반대 경우: 몫을 주지 못한 것이 주택 카드에 토지 · 건물 구분이 없어서다(세액 그대로 · 고지만).
    if (unitExcess915NotApplied(unitItems, unit, perAsset.map((pa) => pa.result), shares) && !warnings.includes(UNIT_EXCESS_915_NOT_APPLIED_NOTICE))
      warnings.push(UNIT_EXCESS_915_NOT_APPLIED_NOTICE);
    if (isUnitExcessSignMixed(unitItems, unit, perAsset.map((pa) => pa.result))) {
      const mixed =
        "고가주택 단위의 부수토지에 양도차익과 양도차손이 섞여 있어, 기획재정부 재산세제과-915(2011.10.27.) 회신 방식의 «전체 부수토지»에는 " +
        "양도차익이 난 토지만 합산하고 양도차손이 난 토지는 카드마다 따로 계산했습니다 — 이익과 차손이 섞인 경우의 계산 방법을 다룬 해석례는 확인하지 못했습니다(확인 필요).";
      if (!warnings.includes(mixed)) warnings.push(mixed);
    }
  }

  // NH-31 — 주택 카드에 주택 감면(소득금액 차감 · 5년 이내 세액감면)이 적용됐는데 별도 토지 카드가 함께 있으면 토지 카드가 감면에서 빠진다는 고지(세액 불변).
  const separateLandNotice = separateLandCardReductionNotice(
    unitItems,
    perAsset.map((pa) => incomeDeductionReducibleOf(pa.result)),
    perAsset.map((pa) => incomeDeductionSourceIdOf(pa.result)),
    perAsset.map((pa) => housingTaxReductionIdOf(pa.result)),
  );
  if (separateLandNotice && !warnings.includes(separateLandNotice)) warnings.push(separateLandNotice);

  // M-2: 세율군 분류 — 정밀판정·이월과세 채택 교정 item 기준 (원시 플래그 오분류 방지)
  //
  // ⚠️ `rateGroup`은 **§104⑤2호(비교과세) 합산 단위**다 — 그 축은 예규가 확정한 「**호**」다.
  //    §102② 차손 통산의 축은 영 §167의2①1호가 정한 「**세율**」이라 **다른 키**를 함께 만든다
  //    (`loss-offset-rate-key.ts` — 두 축이 직교한다는 실측·조문 근거가 그 파일 헤더에 있다).
  const classified = perAsset.map((pa) => ({
    ...pa,
    rateGroup: classifyRateGroup(pa.correctedItem, pa.result),
    lossOffsetRateKey: lossOffsetRateKey({
      ...resolveRateFacts(pa, parsedRatesOnce(pa.rates)),
      propertyType: pa.correctedItem.propertyType,
      propertyId: pa.item.propertyId,
      transferDate: pa.correctedSingleInput.transferDate, // SR1225-30
    }),
  }));

  // 자산별 원시 income 및 세율군 정리
  // 장특공제는 양수 양도차익에만 적용되므로 (소득세법 §95②), 차손 자산은 income = transferGain
  const assetRecords = classified.map((pa) => {
    if (pa.result.isExempt) {
      return { ...pa, taxableGain: 0, lthd: 0, income: 0 };
    }
    const transferGain = pa.result.transferGain;
    // 자산 전체가 차손이어도 과세분이 양수일 수 있다(비과세 건물 차손 + 비사업용 배율 초과분 이익 — 단건이 정상 경로로 장특까지 계산하고,
    //   §155⑳ 특례도 그때만 돈다). 그 자산은 아래 분기로 간다(장특 차감 · 특례 슬롯 규약).
    if (transferGain < 0 && pa.result.taxableGain < 0) {
      // 통산하는 차손은 과세 양도차익(차손)이다 — 1세대1주택 고가주택이면 기준금액 초과분만(조심2016부0323 · 단건 `taxableGain`). 그 밖에는 양도차익 그대로.
      const lossIncome = pa.result.taxableGain;
      // 순손실 split 자산도 파트 행으로 낸다(계획서 P2 B) — 건물 차손이 다른 자산으로 가면 토지 소득이 남아 토지 세율로 과세된다.
      const lossParts = lossPartsOf(pa, lossIncome, pa.result.splitDetail);
      return { ...pa, taxableGain: lossIncome, lthd: 0, income: lossIncome, ...(lossParts ? { lossParts } : {}) };
    }
    const taxableGain = pa.result.taxableGain;
    const lthd = pa.result.longTermHoldingDeduction;
    /**
     * 🔴 E-14g — §155⑳ 특례 경로는 `taxableGain` 슬롯에 **장특공제·§161 안분이 끝난 과세대상 양도소득금액**을
     *    싣는다(`transfer-tax-rental-housing-step.ts` `taxableGain: totalTaxableIncome`). 장특공제를 다시 빼면
     *    이중 차감이다 — 실측(거주 + 임대 · 20억 · RH-A2) 299,200,000 − 374,000,000 = −74,800,000 → 다건 총세액 0
     *    (단건 102,086,600). 결과 화면·신고서 소비층이 같은 플래그로 이미 분기한다(`FilingFormTableHelpers.ts` ·
     *    `DetailedStatementHelpers.ts` `isRentalHousingException`). `lthd`는 단건 echo 그대로 싣는다(표시축).
     */
    const rentalException = pa.result.rentalHousingExceptionDetail?.applied === true;
    const income = rentalException ? taxableGain : taxableGain - lthd;
    // 특례 자산은 G-3(나중 취득 토지분을 뗀 결과)와 A의 배율 초과분 분리(이내 토지 · 건물 · 배율 초과분)만 파트 행으로 낸다 — 다건 세율 판정이 같은 파트 소득을 쓴다.
    //   그 밖의 특례 자산(B의 §161 안분 등)은 파트로 나눌 근거값이 없어 자산 한 행이다.
    const rentalDetail = rentalException
      ? (rentalLaterLandPartDetail(pa.result.splitDetail, income) ??
        rentalExcessPartDetail(pa.result.splitDetail, pa.result.rentalHousingExceptionDetail, income))
      : undefined;
    const lossParts = rentalException ? (rentalDetail ? lossPartsOf(pa, income, rentalDetail) : undefined) : lossPartsOf(pa, income, pa.result.splitDetail);
    return { ...pa, taxableGain, lthd, income, ...(lossParts ? { lossParts } : {}) };
  });
  return input.sameDayEqualTaxOrder === "marginalRateThenAssetNumber" ? withContentOrder(assetRecords) : assetRecords;
}

/**
 * 화면 경로(함께 양도 · 다건)의 자산 순서 키(`AssetRecord.sortId`) — **자산 내용**으로 정한다: 한계세율 ↓ → 양도소득금액 ↓ →
 * 나머지 입력 내용 → (내용까지 같을 때만) 자산 번호. 원 미만 잔액 · 차손 통산 잔액 1원이 목록 위치를 따르면 순서만 바꿔도
 * 세액이 갈린다(계획서 `transfer-multi-order-invariance.plan.md`). 함께 양도와 다건은 id가 달라도 내용이 같아 같은 순서가 된다.
 * 한 자산에서 펼친 카드(`orderGroup`)는 한 묶음이고 그 안은 propertyId 순이다 — 단건 계산기의 카드 순서와 같다.
 */
function withContentOrder<T extends Pick<AssetRecord, "item" | "result" | "income">>(records: T[]): (T & { sortId: string })[] {
  const groups = new Map<string | number, number[]>();
  records.forEach((r, i) => {
    const key = r.item.orderGroup ?? i;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  });
  const ranked = [...groups.values()]
    .map((members) => {
      const cards = [...members].sort((a, b) => compareKeys(records[a].item.propertyId, records[b].item.propertyId));
      return {
        members,
        rate: Math.max(...members.map((i) => records[i].result.appliedRate)),
        income: members.reduce((s, i) => s + records[i].income, 0),
        content: contentKeyOf(cards.map((i) => [records[i].result.reductionTypeApplied, records[i].result.reductionAmount, records[i].item])),
      };
    })
    .sort((a, b) => b.rate - a.rate || b.income - a.income || compareKeys(a.content, b.content) || a.members[0] - b.members[0]);
  const rankOf = new Map(ranked.flatMap((g, rank) => g.members.map((i) => [i, rank] as const)));
  return records.map((r, i) => ({ ...r, sortId: `${String(rankOf.get(i)).padStart(6, "0")}|${r.item.propertyId}` }));
}

/**
 * 비주택 토지·건물 split 자산의 차손 통산 파트 행(Q-F3a) — 파트마다 「같은 세율을 적용받는 자산」 키를 만든다.
 * 한 필지 중 일부만 비사업용인 토지도 파트로 통산한다(대법원 2012두15371 · 영 §167의2①은 세율 기준. 차손 통산을 정면으로
 * 다룬 해석례는 없다 — 계획서 `transfer-partial-nbl-loss-offset.investigation.plan.md` §3).
 * 파트 소득 합이 자산 양도소득금액과 어긋나면(감면 등으로 축이 다르면) 자산 한 행으로 둔다.
 */
function lossPartsOf(
  pa: Pick<AssetRecord, "item" | "correctedSingleInput" | "rates" | "result">,
  income: number,
  splitDetail: SplitGainResult | undefined,
): AssetRecord["lossParts"] {
  const parts = splitPartsForLossOffset(
    splitDetail,
    pa.correctedSingleInput,
    parsedRatesOnce(pa.rates),
    pa.result.multiHouseSurchargeEvaluation,
    income,
    pa.result.parcelRateParts,
  );
  if (!parts || parts.reduce((s, p) => s + p.income, 0) !== income) return undefined;
  return parts.map((p) => ({
    // 필지별 파트는 이름(「필지 1」)이 종류를 대신한다 — 통산 표가 그대로 보인다.
    kind: p.label ?? p.kind,
    ...(p.label ? { key: splitPartKeyOf(p) } : {}),
    income: p.income,
    rateKey: lossOffsetRateKey({
      rateClause: p.rateClause,
      appliedRate: p.appliedRate,
      propertyType: p.propertyType,
      propertyId: `${pa.item.propertyId}#${splitPartKeyOf(p)}`,
      surchargeReliefRate: p.surchargeReliefRate,
      transferDate: pa.correctedSingleInput.transferDate, // SR1225-30
    }),
  }));
}
