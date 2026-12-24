/**
 * 양도세 사이드바 — 자산별 요약 순수 함수.
 *
 * 마법사 좌측 사이드바에 자산 1·2·… 별로 「양도가액·취득가액·필요경비·공제·감면」을
 * 분리 표시하기 위한 계산. `computeTransferSummary`(aggregate)와 별개 — 이 함수는
 * 자산 단위로 분해하며, 안분(§166⑥) 모드의 양도가액을 엔진 함수로 산출한다.
 *
 * 정책:
 *   - 안분 계산은 엔진 `apportionBundledSale` 재사용 (재구현 금지, single-source).
 *   - 기준시가 미입력 시 자동 안분 금지 → salePending(«계산 후 표시»). silent fallback 금지.
 *   - 무한 루프 방지: 소비처(TransferTaxCalculator)에서 useMemo로 래핑.
 *   - 결과(bundled) 매칭은 위치 인덱스가 아니라 assetId로 (payload primary/companion 별도 조립).
 *
 * 근거: 소득세법 시행령 §166⑥ (양도가액 기준시가 비율 안분).
 */

import { preDeemedPurchaseApplies } from "@/lib/calc/transfer-pre-deemed-purchase-form";
import { effectiveBuildingCauseMix } from "@/lib/calc/transfer-land-part-cause";
import { deriveSec163_9BaseDate } from "@/lib/calc/transfer-163-9-base-date";
import { isSec163_9PreDeemed } from "@/lib/calc/transfer-163-9-base-date";
import { inheritanceIncidentalCostPayload } from "@/lib/calc/inheritance-incidental-cost";
import { gbInheritanceIncidentalCostOf } from "@/lib/calc/inheritance-incidental-cost";
import { hasStaleSplitInput } from "@/lib/calc/transfer-land-part-cause";
import { neutralizeCarryoverDonorSplitForCompanion } from "@/lib/calc/transfer-land-part-cause";
import type { TransferFormData } from "./calc-wizard-store";
import type { AssetForm } from "./calc-wizard-asset";
import type { ReductionType } from "./calc-wizard-asset-reduction";
import type { TransferAPIResult } from "@/lib/calc/transfer-tax-api";
import { mixedUseDisplayedAcqPrice } from "@/lib/calc/mixed-use-part-acq-split";
import { isMixedBurdenedGift } from "@/lib/calc/burdened-gift-mixed-use-scope";
import { mixedBgNoTransferNote } from "@/lib/calc/burdened-gift-mixed-use-scope";
import { mixedBgNoTransferNoteOfForm } from "@/lib/calc/burdened-gift-mixed-use-scope";
import { isSuccessorRightTransfer } from "@/lib/calc/transfer-successor-right";
import { burdenedGiftTransferPrice } from "@/lib/calc/burdened-gift-transfer-price-scope";
import { isBlockedMixedBurdenedGiftBundle } from "@/lib/calc/burdened-gift-transfer-price-scope";
import { usesSelfComputedTransferPrice } from "@/lib/calc/burdened-gift-transfer-price-scope";
import { burdenedGiftPerAssetTotals } from "@/lib/tax-engine/burdened-gift-totals";
import { SHARE_ID_SEPARATOR } from "@/lib/tax-engine/general-building-share-id";
import { cardSuffixOf } from "@/lib/tax-engine/general-building-share-id";
import { isPurchasedPieceId } from "@/lib/tax-engine/general-building-share-id";
import { parseRaw } from "./transfer-per-asset-direct";
import { isParcelMode } from "./transfer-per-asset-direct";
import { isRedevelopmentPath } from "./transfer-per-asset-direct";
import { parcelAcqSum } from "./transfer-per-asset-direct";
import { directAcqRaw } from "./transfer-per-asset-direct";
import { directExpenseRaw } from "./transfer-per-asset-direct";
import { splitHasNonActualOwnedPart } from "@/lib/calc/transfer-tax-split-acq-mode";
import { isReceiveOnlyFiling } from "@/lib/calc/redev-field-scope";
import { redevPreApprovalExpensesUnused } from "@/lib/calc/redev-pre-approval-acq-mode";
import { redevPreApprovalExpensesScenarioDependent } from "@/lib/calc/redev-pre-approval-acq-mode";
import { withInScopeTransferExpenses } from "@/lib/calc/transfer-expense-in-scope";
import { redevFilingTotals } from "@/components/calc/results/transfer/redev-acquisition-inverse";
import { calculateEstimatedAcquisitionPrice } from "@/lib/tax-engine/tax-utils";
import { applyRatio } from "@/lib/tax-engine/tax-utils";
import { isFullFractionalBundle } from "@/lib/calc/transfer-tax-api-asset-basics";
import { mergePrimaryBasic } from "@/lib/calc/transfer-tax-api-helpers";
import { computeEstimatedDeduction } from "@/lib/tax-engine/tax-utils";
import { estimatedDeductionRate } from "@/lib/tax-engine/legal-codes/transfer-nbl";
import { previewCommercialBuildingEstimated } from "@/lib/calc/transfer-estimated-preview";
import { previewGeneralBuildingEstimated } from "@/lib/calc/transfer-estimated-preview";
import { previewConversionDenominator } from "@/lib/calc/transfer-estimated-preview";
import { primaryReductionsWithRows } from "@/lib/calc/house-count-exclusion-rows";
import { depreciationSupport } from "@/lib/calc/depreciation-scope";
import { summarizeSplitGain } from "@/lib/tax-engine/transfer-tax-split-display";
import { purchasedPartTotals } from "./transfer-per-asset-debt-pieces";
import { carryoverCardTotals } from "./transfer-per-asset-debt-pieces";
import { ownershipRatioOf } from "./transfer-per-asset-summary-helpers";
import { isLumpSumMode } from "./transfer-per-asset-summary-helpers";
import { isGbNonActualPart } from "./transfer-per-asset-summary-helpers";
import { isPlainLumpSumAsset } from "./transfer-per-asset-summary-helpers";
import { canApportion } from "./transfer-per-asset-summary-helpers";
import { computeApportionedSaleMap } from "./transfer-per-asset-summary-helpers";
import { previewStdPriceAtTransfer } from "./transfer-per-asset-summary-helpers";
import { buyerPaidTaxOn } from "./calc-wizard-asset-buyer-paid-tax";
import { relatedPartySummaryPrices } from "./transfer-per-asset-summary-related-party";
import { multiParcelIgnoresAssetSec163_9 } from "@/lib/calc/multi-parcel-sec163-9";

export interface TransferAssetSummaryRow {
  assetId: string;
  /** 1-based 순번 — "자산 N" 헤더용 */
  index: number;
  assetLabel: string;
  assetKind: AssetForm["assetKind"];
  salePrice: number;
  acqPrice: number;
  /**
   * 취득가액 라벨 — 표시값의 **범위가 자산 종류마다 다르므로** 라벨로 구분한다.
   *
   * 재개발·입주권(§166)의 취득가액은 자산 전체가 아니라 **인가 전 분 종전주택** 취득가액이다
   * (인가 후 분은 분양가 = 권리가액 ± 청산금으로 따로 산정된다 — `RedevelopmentBlock.tsx:341`).
   * 그냥 「취득가액」으로 두면 전체 취득가액으로 오독된다. 입력 카드 문구
   * (「인가전 분 종전 주택 취득가액」)와 같은 어휘를 쓴다.
   */
  acqLabel: string;
  expense: number;
  reductionTypes: ReductionType[];
  /** «계산 후 표시» 플래그 (환산/안분 미충족 등) */
  salePending: boolean;
  acqPending: boolean;
  expensePending: boolean;
  /** 양도가액이 기준시가 비율 안분값이면 true → «기준시가 안분» 라벨 */
  saleIsApportioned: boolean;
  /**
   * 겸용 × 부담부증여에서 한쪽(주택/상가)에 채무가 귀속되지 않아 **양도가 없을 때**의 보조 문구
   * (예: 「주택분 양도 없음 (채무 귀속: 상가)」). 비과세가 아니라 «양도 여부»다. 없으면 undefined.
   */
  saleTransferNote?: string;
  /** 취득가액 보조 문구 — 특수관계인 가격 조정(영 §163⑩) 가산 후 값일 때 */
  acqNote?: string;
  /** < 1 이면 지분 단계취득 → «지분 N%» 라벨 */
  ownershipRatio: number;
}

export interface TransferPerAssetSummary {
  rows: TransferAssetSummaryRow[];
  /** Σ rows.salePrice — 사이드바 합계 양도가액 푸터용 */
  totalSalePrice: number;
}

export function computeTransferPerAssetSummary(
  formDataInput: TransferFormData,
  result: TransferAPIResult | null,
): TransferPerAssetSummary {
  // ④와 같은 입력 — 화면에 없는 총 양도비·꺼진 자산 양도비는 합계에도 넣지 않는다(O-9).
  const formData = withInScopeTransferExpenses(formDataInput);
  const isSingle = formData.assets.length === 1;
  // 특수관계인 가격 조정(§96③·영 §163⑩) — 입력만으로 계산되는 조정 후 가액. ⑧·⑫와 같은 술어, 첫 자산만(④가 첫 자산만 싣는다).
  const rpAdj = relatedPartySummaryPrices(formData);
  const bundledResult = result?.mode === "bundled" ? result : null;
  const singleResult = result?.mode === "single" ? result.result : null;
  // 겸용주택(§160①단서)은 별도 mode "mixed-use"(MixedUseGainBreakdown) — single/bundled 어디에도
  // 안 걸려, 처리 없으면 취득가액·필요경비가 계산 후에도 «-»로 누락된다. 겸용은 단일 자산 전제
  // (transfer-tax-api.ts:129 primary만 판정)라 primary 행(i===0)에만 적용.
  const mixedResult = result?.mode === "mixed-use" ? result.result : null;

  /**
   * ⑧이 막는 혼합 묶음(일반 양도 + 부담부증여) — 계산이 오지 않으므로 안분 프리뷰 대신 양도가액을 「-」 + 「함께 양도 불가」로 둔다
   * (계획서 `docs/00-pm/burdened-gift-bundle-residuals.plan.md` Q-1 a). 종전에는 일반 주택 600,000,000을 171,428,571로 보였다.
   */
  const blockedMixedBg = isBlockedMixedBurdenedGiftBundle(formData.assets, formData.assetSplitMode);
  // 계산 전 안분 프리뷰 맵 (bundled 결과가 없을 때만 사용). 축 B(같은 물건 지분 분할)는 총액 × 지분율이 확정가라 안분 모드가 아니어도(실가 모드) 맵을 만든다 —
  // 서버가 floor 절사 잔액을 한 자산에 흡수하는 것까지 같은 함수로 미리 보여야 계산 전 합이 총액과 같다(`computeApportionedSaleMap`).
  const apportionedMap =
    !bundledResult &&
    (canApportion(formData) ||
      (isFullFractionalBundle(formData.assets, formData.assetSplitMode) && parseRaw(formData.contractTotalPrice) > 0))
      ? computeApportionedSaleMap(formData)
      : null;

  /**
   * 단건 환산 프리뷰 게이트 — **공통 §176의2② 경로**(양도가액 × 취득시 기준시가 ÷ 양도시 기준시가)를
   * 타는 자산인가.
   *
   * 엔진의 환산 산식은 자산 종류를 보지 않는다(`transfer-tax-helpers.ts:312-330` —
   * `input.useEstimatedAcquisition`만 판정). 따라서 게이트도 종류 화이트리스트가 아니라
   * **전용 환산 경로를 타는 자산의 제외**로 정의한다. 종전의 `land || housing` 화이트리스트는
   * 같은 산식을 쓰는 `building`·`presale_right`를 근거 없이 «계산 후 표시»에 묶어 두었다.
   *
   * 제외 대상(각자 별도 산식·별도 입력 필드):
   *   · `general_building`   — 토지·건물 파트별 환산(`general-building-valuation.ts`)
   *   · `commercial_building`— §164⑧ 기준시가 조정(`commercial-building-valuation.ts`)
   *   · 재개발·입주권         — §166 인가 전·후 분리
   *   · 겸용주택·다필지·별개취득·부담부증여 — 파트/필지 단위 계산
   *
   * ⚠️ 일반건물·상가는 이 게이트에서 빠지지만 **프리뷰가 없는 것은 아니다** — 각자 전용
   *    엔진 함수를 재사용하는 `transfer-estimated-preview.ts`가 담당한다(아래 `dedicatedPreview`).
   *    여기서 제외하는 것은 「공통 식으로 계산하지 말라」는 뜻이지 「미리 보여주지 말라」가 아니다.
   */
  const primary = formData.assets[0];
  const canPreviewEstimated =
    isSingle &&
    !!primary &&
    primary.useEstimatedAcquisition &&
    !primary.parcelMode &&
    !primary.isMixedUseHouse &&
    (!primary.hasSeperateLandAcquisitionDate || hasStaleSplitInput(primary)) &&
    primary.transferType !== "burdened_gift" &&
    primary.assetKind !== "general_building" &&
    primary.assetKind !== "commercial_building" &&
    !isRedevelopmentPath(primary);

  /** 축 B(같은 물건 지분 분할)인가 — 함께 양도 묶음의 지분 자산과 갈린다(④와 같은 판정). */
  const axisBBundle = isFullFractionalBundle(formData.assets, formData.assetSplitMode);
  const rows: TransferAssetSummaryRow[] = formData.assets.map((rawAsset, i) => {
    // 함께 양도 자산은 파트 이월과세(C) 토글을 꺼진 것으로 읽는다 — ④·⑧과 같은 사실(`neutralizeCarryoverDonorSplitForCompanion`).
    // 축 B 둘째 지분부터는 ① 기본정보가 숨겨져 저장값(자산 종류 기본값 «주택» 등)이 아니라 첫 카드 값을 쓴다 — ④(`transfer-tax-api-bundled.ts`)와
    // 같은 함수·같은 순서(`mergePrimaryBasic` → 중립화). 종전에는 저장값을 읽어 «자산 2 — 주택»·분양권 개산공제율 3% 등 엔진과 다른 값을 보였다.
    const a = neutralizeCarryoverDonorSplitForCompanion(axisBBundle && i > 0 ? mergePrimaryBasic(rawAsset, primary) : rawAsset, i > 0);
    const ratio = ownershipRatioOf(a);
    const fractional = ratio < 1;
    /**
     * 겸용 × 부담부증여 — 취득 입력·계약금액이 아니라 BG 블록·엔진 echo가 정본이다.
     * 단건은 주 자산(겸용은 단건 전제)이고, 함께 양도 묶음은 자산마다다(PR-B) — 묶음의 엔진 echo는 `aggregated.mixedUseBgDetailsByAsset[자산 id]`(주 자산 키 `primary`)에 있다.
     */
    const bgMixed = isMixedBurdenedGift(a);

    /**
     * 전용 환산 프리뷰(일반건물·상가) — 계산 **전** 산출값. 산식은 재구현하지 않고 route가 쓰는
     * 엔진 함수를 그대로 부른다(`transfer-estimated-preview.ts`). 입력이 덜 찼으면 null이라
     * «계산 후 표시»가 유지된다.
     *
     * 단건 자산에만 적용한다 — 멀티 자산은 양도가액이 안분으로 갈리고 그 안분값이 환산 분자에
     * 들어가므로, 자산 하나만 떼어 계산하면 실제와 다른 값이 나온다.
     */
    // 일반건물은 원건물 실가 + 증축도 프리뷰한다 — 증축분 취득가액·개산공제, 일괄 취득 시 필요경비가 카드에서 정해진다(함수 머리 참조).
    const dedicatedPreview =
      isSingle && !result && a.transferType !== "burdened_gift"
        ? a.assetKind === "commercial_building" && a.useEstimatedAcquisition
          ? previewCommercialBuildingEstimated(a, formData)
          : a.assetKind === "general_building" && (a.useEstimatedAcquisition || a.gbHasExtension)
            ? previewGeneralBuildingEstimated(a, formData)
            : null
        : null;
    // bundled 결과의 primary(주 자산) 엔트리는 route.ts에서 assetId "primary"로 하드코딩됨
    // (companion만 실제 assetId 유지) → i===0 은 "primary"로 매칭. 미러링 누락 시
    // 주 자산이 bundledMatch 실패 → salePending("계산 후 표시")로 잘못 빠짐.
    const bundledAssetId = i === 0 ? "primary" : a.assetId;
    /** 겸용 부담부증여 4부분 명세(엔진 echo) — 단건은 겸용 결과, 묶음은 자산별 슬롯. 계산 전·막힌 조합은 undefined. */
    const bgMixedDetail = bgMixed
      ? (bundledResult ? bundledResult.aggregated?.mixedUseBgDetailsByAsset?.[bundledAssetId] : mixedResult?.burdenedGift)
      : undefined;
    const bgMixedParts = bgMixedDetail ? Object.values(bgMixedDetail.perPart) : undefined;
    const bundledMatch = bundledResult?.apportionment.apportioned.find((p) => p.assetId === bundledAssetId);
    // 엔진이 이 자산에 **실제로 쓴** 취득가액·필요경비(E-U1 이후 분리 자산도 파트 합) — 취득·경비 두 칸이 같은 축을 읽는다.
    const bundledProperty = bundledResult?.aggregated?.properties?.find((p) => p.propertyId === bundledAssetId);
    // 함께 양도 — 엔진이 이 자산에 실제로 쓴 값. 한 자산이 여러 카드로 갈라지면(일반건물 `land#${id}`·`building#${id}`, 배율 초과 부수토지 `${id}__appurtenant`·`${id}__excess`) 카드 합이다.
    const bundledCardsOfAsset = (bundledResult?.aggregated?.properties ?? []).filter(
      (p) => !isPurchasedPieceId(p.propertyId) && (cardSuffixOf(p.propertyId) === bundledAssetId || p.propertyId.startsWith(`${bundledAssetId}__`)),
    );
    const bundledEcho = bundledProperty
      ? { acq: bundledProperty.acquisitionPrice, exp: bundledProperty.necessaryExpense }
      : bundledCardsOfAsset.length > 0
        ? bundledCardsOfAsset.reduce((acc, p) => ({ acq: acc.acq + p.acquisitionPrice, exp: acc.exp + p.necessaryExpense }), { acq: 0, exp: 0 })
        : null;
    // 이월과세 채무 부분(매입분) — `${id}__purchased` 행은 같은 자산의 일부라 양도가액·취득가액·필요경비에 더한다(없으면 null).
    const purchased = purchasedPartTotals(bundledResult, bundledAssetId);

    /**
     * **자산카드 분해 결과의 귀속** — 일반건물(§166⑥·§104의3 비사업용 분할)은 폼 자산 1건이
     * 엔진에서 여러 자산카드로 쪼개져 돌아온다. 그때 `apportioned[].assetId`는 폼의 assetId가
     * 아니라 **카드 ID**(`land_business`·`land_nbl`·`building` — `general-building-route-cards.ts:200`)라
     * 위 매칭이 반드시 실패한다. 그 결과 계산을 마친 뒤에도 취득가액·필요경비가 «-»로 남았다.
     *
     * 폼 자산이 1건이면 카드 전부가 그 자산의 것이므로 합계로 귀속한다. 멀티 자산에서는
     * 카드↔자산 대응이 성립하지 않으므로 적용하지 않는다(잘못된 자산에 남의 금액이 붙는다).
     */
    const apportionedCards =
      isSingle && bundledResult && !bundledMatch
        ? bundledResult.apportionment.apportioned.reduce(
            (acc, p) => ({
              sale: acc.sale + p.allocatedSalePrice,
              acq: acc.acq + p.allocatedAcquisitionPrice,
              exp: acc.exp + p.allocatedExpenses,
            }),
            { sale: 0, acq: 0, exp: 0 },
          )
        : null;
    // 이월과세 일반건물은 취득가액·필요경비를 엔진이 실제로 차감한 집계 값에서 읽는다(안분 행은 시나리오 A 채택·채무 조각을 반영하지 못한다). 양도가액은 어느 쪽이나 같다.
    const carryoverCards = apportionedCards ? carryoverCardTotals(bundledResult) : null;
    const bundledCards = apportionedCards && carryoverCards ? { ...apportionedCards, ...carryoverCards } : apportionedCards;

    // 축 B 일반건물 지분 — 그 지분 카드(`land#i`·`building#i`) 합 = 엔진이 실제 쓴 값(부담부증여면 §159로 정한 값). `bundledMatch`(폼 assetId)·`bundledCards`(단건 전용)가
    // 못 잡아 부담부증여는 계산 후에도 «계산 후 표시»에 갇혔고(PR-3 실측), 일반 양도는 floor 폴백(합 ≠ 총액)·취득가액 0으로 떨어졌다(`axis-b-sidebar-nonland.plan.md` D-1).
    // 양도가액은 안분 행 합, 취득가액·필요경비는 엔진이 실제 차감한 집계 값 합 — 안분 행은 이월과세 시나리오 A 채택·개산공제를 반영하지 못한다(`carryoverCardTotals`와 같은 이유).
    const gbShareSuffix = `${SHARE_ID_SEPARATOR}${i}`;
    const gbShareCards =
      axisBBundle && bundledResult && a.assetKind === "general_building"
        ? {
            n: bundledResult.apportionment.apportioned.filter((p) => p.assetId.endsWith(gbShareSuffix)).length,
            sale: bundledResult.apportionment.apportioned
              .filter((p) => p.assetId.endsWith(gbShareSuffix))
              .reduce((n, p) => n + p.allocatedSalePrice, 0),
            ...(bundledResult.aggregated?.properties ?? [])
              .filter((p) => p.propertyId.endsWith(gbShareSuffix))
              .reduce((acc, p) => ({ acq: acc.acq + p.acquisitionPrice, exp: acc.exp + p.necessaryExpense }), { acq: 0, exp: 0 }),
          }
        : null;

    // 일반건물 × 부담부증여 × 함께 양도(축 A) — 엔진은 자산 하나를 `land#${자산id}`·`building#${자산id}` 카드로 쪼개 돌려준다(이월과세 꼬리 `land__purchased#${자산id}` 포함).
    // `bundledProperty`(propertyId === 자산id)는 이 모양을 못 잡고, 안분 행 취득가액은 §159 입력 전 값(0)이라 계산 후에도 취득가액·필요경비가 「-」였다.
    // 그 자산의 카드 합 = 엔진이 §159로 실제 쓴 값이다. 축 B는 위 `gbShareCards`가 맡는다.
    const gbBundledBgCards =
      !axisBBundle && !isSingle && bundledMatch && a.assetKind === "general_building" && usesSelfComputedTransferPrice(a)
        ? (bundledResult?.aggregated?.properties ?? [])
            .filter((p) => cardSuffixOf(p.propertyId) === bundledAssetId)
            .reduce((acc, p) => ({ n: acc.n + 1, acq: acc.acq + p.acquisitionPrice, exp: acc.exp + p.necessaryExpense }), { n: 0, acq: 0, exp: 0 })
        : null;

    // ── 양도가액 ──
    let salePrice = 0;
    let salePending = false;
    let saleIsApportioned = false;
    /**
     * 청산금 수령분 **단독 신고** — 신고 단위가 청산금 수령액이다(C1-05).
     *
     * ④가 `transferPrice`를 이 값으로 바꿔 보내므로(다른 모드보다 **우선**한다) 여기서도
     * 체인 맨 앞에 둔다. 술어·인자 모두 ④와 같은 leaf를 쓴다
     * (memory `feedback_shared_predicate_argument_parity`).
     */
    const receiveOnlySalePrice = isReceiveOnlyFiling(a) ? parseRaw(a.redevSettlementAmount) : 0;
    if (receiveOnlySalePrice > 0) {
      salePrice = receiveOnlySalePrice;
    } else if (blockedMixedBg) {
      // 계산 불가 묶음 — 「계산 후 표시」도 쓰지 않는다(계산이 오지 않는다). 메모는 아래 `saleTransferNote`.
    } else if (bgMixed) {
      // 겸용 × 부담부증여 — 양도가액은 채무액을 부분별로 안분한 **엔진 값**이다(A×B/C를 클라이언트에서 다시 계산하지 않는다).
      // 계산 전에는 «계산 후 표시», 계산 후에는 엔진 echo(4부분 양도가액 합)를 쓴다.
      if (bgMixedParts) salePrice = bgMixedParts.reduce((n, p) => n + p.transferPrice, 0);
      else salePending = true;
    } else if (usesSelfComputedTransferPrice(a)) {
      /**
       * 부담부증여 — 양도가액은 엔진이 §159로 정한다(소득세법 시행령 §159①). 계약서 가액 칸이 화면에 없고(⑤ `AssetSectionTransfer`),
       * 안분 키도 세액에 쓰이지 않는다. 계산 전에는 「계산 후 표시」, 계산 후에는 엔진 값이다 — 묶음은 route 확정 가액 Bᵢ
       * (= §159 양도가액, #2365), 단건은 결과 명세. 종전에는 안분 프리뷰(10억/6억)·숨은 계약서 가액·「-」를 보였다(계획서 §1.1).
       */
      const brkd = singleResult?.transferBurdenedGiftBreakdown;
      if (bundledMatch) salePrice = bundledMatch.allocatedSalePrice;
      else if (gbShareCards?.n) salePrice = gbShareCards.sale;
      else if (isSingle && brkd) salePrice = burdenedGiftTransferPrice(brkd);
      else salePending = true;
    } else if (bundledMatch) {
      salePrice = bundledMatch.allocatedSalePrice + (purchased?.sale ?? 0);
      saleIsApportioned = bundledMatch.saleMode === "apportioned";
    } else if (bundledCards && bundledCards.sale > 0) {
      // 자산카드 분해(일반건물) — 카드 양도가액 합 = 그 자산의 양도가액. 카드 간 분할은
      // 자산 내부 안분이므로 «기준시가 안분» 라벨은 붙이지 않는다.
      salePrice = bundledCards.sale;
    } else if (gbShareCards?.n) {
      // 축 B 일반건물 지분 — 카드 합이 서버의 확정 가액(잔액 흡수 포함)이다. 안분 라벨은 붙이지 않는다.
      salePrice = gbShareCards.sale;
    } else if (apportionedMap && apportionedMap.has(a.assetId)) {
      // 안분 프리뷰 (지분 자산 포함 — 엔진과 동일하게 fixedSalePrice 제외·잔여흡수 반영).
      // 축 B 지분 자산만 고정값(«지분 N%»), 나머지(함께 양도 묶음의 지분 자산 포함)는 기준시가 안분값(«기준시가 안분»).
      salePrice = apportionedMap.get(a.assetId)!;
      saleIsApportioned = !(fractional && axisBBundle);
    } else if (fractional && !axisBBundle && !isSingle && formData.bundledSaleMode === "actual") {
      // 함께 양도 묶음의 지분 자산(실거래가 구분 기재) — 물건 전체(100%) 입력 × 지분율(④와 같다)
      salePrice = applyRatio(parseRaw(a.actualSalePrice), ratio);
    } else if (fractional && (axisBBundle || isSingle)) {
      // 지분 단계취득 (안분 프리뷰 불가 시) — 총액 × 지분 (API :493-495와 일치)
      salePrice = applyRatio(parseRaw(formData.contractTotalPrice), ratio);
    } else if (formData.bundledSaleMode === "apportioned" && !isSingle) {
      salePending = true; // 기준시가 미입력 등 — «계산 후 표시»
    } else {
      // 실가 모드 · 단일 자산
      salePrice = parseRaw(a.actualSalePrice);
    }

    // 특수관계인 가격 조정 — 조정 후 양도가액(법 §96③ 본문: 그 가액을 양도 당시의 실지거래가액으로 본다)
    const rpSale = i === 0 ? rpAdj?.sale : undefined;
    if (rpSale !== undefined) salePrice = rpSale;
    const rpAcq = i === 0 ? rpAdj?.acq : undefined;
    // 매수자 부담세액 합산 — 계산 전에는 매매대금, 계산 후에는 엔진이 쓴 합산 양도가액
    const buyerPaidOn = i === 0 && buyerPaidTaxOn(formData);
    const buyerPaid = i === 0 ? singleResult?.buyerPaidTaxAddition : undefined;
    if (buyerPaid) salePrice = buyerPaid.adjustedTransferPrice;
    const saleAdjustNote = buyerPaid ? "매수자 부담세액 합산" : buyerPaidOn && !result ? "매매대금 · 부담세액은 계산 후 합산" : rpSale !== undefined ? "가격 조정 반영" : undefined;

    /**
     * §166 재개발·입주권 — 계산 후 합계 취득가액·필요경비 (C1-04).
     *
     * 신고서·계산명세서가 쓰는 **같은 leaf**를 그대로 쓴다. 파트 합이 아니라 **역산**인 이유는
     * §166이 단계별 의제라 「파트 합 ≠ 양도가액」이 설계상 정상이기 때문이다
     * (`redev-acquisition-inverse.ts` 헤더 주석).
     *
     * 🔴 종전에는 계산 전 «계산 후 표시»를 안내하고도 계산 후 **«-»**가 남았다 —
     *    `directAcqRaw`가 §166 실가 필드만 읽어 환산 모드에서 0이고, fallback이 보는
     *    `estimatedBase`를 §166 결과가 싣지 않기 때문이다(실측: 값은 분기 안에 있었다).
     */
    const redevResultTotals =
      singleResult?.redevelopmentDetail && i === 0
        ? redevFilingTotals(singleResult.redevelopmentDetail, salePrice)
        : null;
    // 청산금 **수령** 동시신고는 신고 단위가 두 개의 양도다 — 사이드바 양도가액도 신고서 합계와
    // 같은 값을 말해야 한다(그러지 않으면 「양도가 = 취득가 + 경비 + 차익」이 사이드바에서 깨진다).
    if (redevResultTotals) salePrice = redevResultTotals.transferPrice;

    // ── 취득가액 ──
    const acqSource = directAcqRaw(a);
    let acqPrice = fractional ? applyRatio(acqSource.value, ratio) : acqSource.value;
    // 증여 취득세 등 부대비용(영 §89①3호) — 엔진이 증여 신고가액(위 ⑤ `fixedAcquisitionPrice`)에 더한다. ④와 같은 leaf(칸이 열린 경로 · × 지분율).
    //   의제취득일 전은 ③ 환산 채택 여부를 엔진만 알아 더하지 않는다(그때 엔진은 더하지 않는다).
    //   D2(건물 상속·증여 + 토지 매매)는 상속도 · 의제취득일 전도 건물 파트(평가액 또는 §164 비교 뒤)에 늘 더한다(C-2 · 위 파트 합에 가산).
    const d2 = effectiveBuildingCauseMix(a) !== "";
    if (acqPrice > 0 && (d2 || (a.acquisitionCause === "gift" && !isSec163_9PreDeemed(a))))
      acqPrice += inheritanceIncidentalCostPayload(a, ratio, fractional).incidentalCost ?? 0;
    // 일반건물 증여 파트 부대비용(3차 C-1) — 계산 전 값이 파트 칸 합(증여 신고가액)일 때 그 파트 몫만 더한다(엔진은 파트 슬롯에 더한다).
    //   상속 파트 값은 이 합에 들어 있지 않고 · 단서 구간은 합이 미확정(pending)이라 더하지 않는다. 계산 후는 엔진 값이 덮는다.
    if (acqPrice > 0 && !acqSource.pending && a.assetKind === "general_building") {
      const gift = (["land", "building"] as const).filter((p) => (p === "land" ? a.acquisitionCause : a.gbBuildingAcquisitionCause) === "gift");
      const inc = gift.reduce((t, p) => t + gbInheritanceIncidentalCostOf(a, p), 0);
      if (inc > 0) acqPrice += fractional ? applyRatio(inc, ratio) : inc;
    }
    // 특수관계인 가격 조정 — 거래대가에 증여재산가액 등을 더한 조정 후 취득가액(영 §163⑩, 실지거래가액·매매 취득만 — 범위 밖이면 rpAcq가 없다)
    if (rpAcq !== undefined) acqPrice = rpAcq;
    // 미확정 파트·필지가 있으면 계산 후 확정 — 부분합을 총액으로 표시하지 않는다.
    let acqPending = acqSource.pending;
    /** 아래 분기가 이미 감가상각비를 공제한 값을 내는가(일반건물 카드 합) — 이중 공제 방지. */
    let depAlreadyDeducted = false;
    // 의제취득일 전 매수 영 §176조의2④ — 취득가액은 ①·② 비교 후 엔진이 정한다(계산 전 「계산 후 확정」 · 주식과 같은 규약).
    //   ② 채택이면 엔진 값(②) · ① 채택이면 아래 기존 분기(환산·감정·매매사례 프리뷰·결과)가 그대로 맞다.
    const pdDetail = isSingle ? singleResult?.preDeemedPurchaseDetail : bundledProperty?.preDeemedPurchaseDetail;
    // 결과가 오면 내린다 — 일반건물 결과는 `mode: "bundled"` 카드 합이라 `singleResult`·`bundledProperty`로는 못 잡는다.
    const pdPending = preDeemedPurchaseApplies(a) && !pdDetail && !result;
    // 재개발은 ②가 인가전 분 기준일 뿐이다 — 자산 취득가액 합은 §166 분해(아래 `redevResultTotals`)가 정본이다.
    //   파트 비교도 같다 — ②는 한 파트 금액이고 자산 합은 분리 결과(`splitDetail`)가 정본이다.
    if (pdDetail?.selected === "clause2" && !redevResultTotals && !pdDetail.part) {
      acqPrice = pdDetail.clause2Amount;
      acqPending = false;
    } else if (pdPending) {
      acqPrice = 0;
      acqPending = true;
    } else if (mixedResult && i === 0) {
      // 겸용주택: 결과 카드와 같은 단일 소스(B1 파트 모델은 단서 판정 후 실제 차감값).
      acqPrice = mixedUseDisplayedAcqPrice(mixedResult);
      if (bgMixed) acqPending = false;
    } else if (bgMixed) {
      // 겸용 × 부담부증여 — 숨은 stale 취득 입력(`fixedAcquisitionPrice` 등)을 보이지 않는다. 취득가액은 채무비율 적용 후 엔진 값이다.
      // 함께 양도 묶음은 결과가 오면 그 자산의 4부분 취득가액 합이다(엔진이 §159로 정한 값이라 감가상각 등을 다시 빼지 않는다).
      if (bgMixedParts) {
        acqPrice = bgMixedParts.reduce((n, p) => n + p.acquisitionPrice, 0);
        acqPending = false;
        depAlreadyDeducted = true;
      } else {
        acqPrice = 0;
        acqPending = true;
      }
    } else if (!result && a.isMixedUseHouse && (a.acquisitionCause === "inheritance" || a.acquisitionCause === "gift")) {
      /**
       * 겸용 × 상속·증여(§163⑨) — 취득가액은 겸용 엔진이 주택·상가 기준시가 섹션의 상속개시일·증여일 평가액으로 정한다
       * (화면 안내 「겸용주택 상속개시일 평가액 자동 적용」 · 증여 신고가액 칸은 숨김 — `mixed-gift-fixed-acq-price.plan.md`).
       * 종전 계산 전에는 숨은 칸 값을 보였다(2026-11-11 실측 · 엔진 537,500,000): 증여 단건·묶음 600,000,000 · 지분 60/40 360,000,000·240,000,000,
       * 상속 단건 600,000,000(`publishedValueAtInheritance`) · 상속 묶음·지분 0(pending 아님 — 「-」). 계산 후는 위 `mixedResult`·아래 `bundledMatch`가 엔진 값이다.
       * 「계산 후 표시」 규약은 겸용 부담부증여(바로 위)·청산금 수령 단독과 같다. 세액 무관(표시 전용).
       */
      acqPrice = 0;
      acqPending = true;
    } else if (bundledMatch) {
      // 안분 행은 입력값이라 환산·감정·매매사례 첫째 자산이면 0이다 — 아래 필요경비와 같은 축(엔진 표시 echo · §97③ 공제 후)을 읽는다.
      acqPrice = (bundledEcho?.acq ?? bundledMatch.allocatedAcquisitionPrice) + (purchased?.acq ?? 0);
      if (bundledEcho) depAlreadyDeducted = true;
      // 엔진이 이 자산의 취득가액을 확정했다 — 입력 단계 pending(환산 파트·필지)을 내린다. 남겨 두면 엔진 값이 0일 때
      // 계산 후에도 「계산 후 표시」에 갇힌다.
      acqPending = false;
      // 분리(split) 자산은 안분 프리뷰가 아니라 **엔진 echo**(E-U1 — 소유 파트 차감 취득가 합)가 정본이다. 별개 취득은 자산 단위
      // 취득가액 칸이 숨어 프리뷰가 0이고, 아래 필요경비(집계 값)와 축이 갈렸다. 엔진 값은 §97③ 공제 후라 아래에서 또 빼지 않는다.
      if (bundledProperty?.splitDetail) {
        acqPrice = bundledProperty.acquisitionPrice;
        depAlreadyDeducted = true;
      }
      // 부담부증여 — 안분 입력(`allocatedAcquisitionPrice`)은 화면에 없는 자산 일반 칸이다. 엔진 표시 echo가 §159 취득가액이다(#2386).
      if (bundledProperty && usesSelfComputedTransferPrice(a)) {
        acqPrice = bundledProperty.acquisitionPrice;
        depAlreadyDeducted = true;
      }
      if (gbBundledBgCards?.n) {
        acqPrice = gbBundledBgCards.acq;
        depAlreadyDeducted = true;
      }
    } else if (bundledCards) {
      // 자산카드 분해(일반건물) — 카드별 취득가액 합. 엔진이 실제 쓴 값이라 환산·실가 모두 정확.
      // §97③ 감가상각비는 `buildApportionment`가 이미 공제한 **후** 값이다 — 아래에서 또 빼지 않는다.
      acqPrice = bundledCards.acq;
      acqPending = false;
      depAlreadyDeducted = true;
    } else if (gbShareCards?.n) {
      // 축 B 일반건물 지분 — 그 지분 카드의 취득가액 합(엔진이 실제 쓴 값 — 감가상각은 `buildApportionment`가 공제한 후이고, 부담부증여 §159 경로는 공제 대상이 아니다).
      acqPrice = gbShareCards.acq;
      acqPending = false;
      depAlreadyDeducted = true;
    } else if (isParcelMode(a) && singleResult?.parcelDetails?.length) {
      // 다필지 — 필지별 결과 취득가액 합(환산 필지 포함). 계산 전 pending을 여기서 해소한다.
      acqPrice = singleResult.parcelDetails.reduce((s, p) => s + p.acquisitionPrice, 0);
      acqPending = false;
    } else if (redevResultTotals) {
      acqPrice = redevResultTotals.acquisition;
      acqPending = false;
    } else if (receiveOnlySalePrice > 0) {
      // 청산금 수령 단독 신고 — 취득가액은 종전 취득가액 중 청산금분 안분액이라 엔진이 정한다. ⑤ 종전 취득가액 전액을 보이면
      // 양도가액(청산금) 옆에 그보다 큰 금액이 서 손실처럼 읽힌다(실측 300,000,000 ↔ 엔진 33,333,333).
      acqPrice = 0;
      acqPending = true;
    } else if (usesSelfComputedTransferPrice(a)) {
      /**
       * 부담부증여 — 취득가액은 엔진이 §159로 정한다(취득시 기준시가 × 채무비율 등 — 소득세법 시행령 §159①). 화면에 자산 일반
       * 취득가액 칸이 없어(Playwright 0개) 그 칸에 남은 값을 보이면 엔진이 쓰지 않는 금액이다(실측 300,000,000 vs 200,000,000).
       * 계산 전 「계산 후 표시」, 단건 계산 후 §159 명세. §166 자산(입주권)은 위 역산 분기, 묶음은 위 echo, 일반건물은 카드 합이 먼저다.
       * 계획서 `docs/00-pm/burdened-gift-display-acquisition.plan.md` D2.
       */
      const brkd = singleResult?.transferBurdenedGiftBreakdown;
      if (isSingle && brkd) {
        acqPrice = burdenedGiftPerAssetTotals(brkd).acquisitionPrice;
        acqPending = false;
        depAlreadyDeducted = true;
      } else {
        acqPrice = 0;
        acqPending = true;
      }
    } else if (dedicatedPreview) {
      /**
       * 일반건물·상가 전용 환산 프리뷰 — 계산 후 값과 **같은 엔진 함수**에서 나온다.
       *
       * `acqPrice === 0` 조건 **앞**에 둔다. 환산 모드에서는 자산 전체 실가 칸이 UI에서
       * 숨겨지지만 폼 값은 보존되므로(토글 OFF 시 복원용), stale 실가가 남아 있으면 그것이
       * 표시되어 **계산에 쓰이지 않는 금액**을 보여주게 된다. 환산이 확정한 값이 우선이다.
       */
      acqPrice = dedicatedPreview.acqPrice;
      acqPending = false;
      // 일반건물·상가 프리뷰는 §97③ 감가상각비를 이미 공제한 값이다 — 아래에서 또 빼지 않는다.
      depAlreadyDeducted = true;
    } else if (isSingle && (acqPending || pdDetail?.part) && singleResult?.splitDetail) {
      // 토지·건물 분리(split) — 환산·감정 파트, 영 §163⑨ 단서 1호(D1-4)·2호(D2-4)의 max는 입력 단계에서 엔진만 알아 pending
      // (`separateAcqPartsSum`)이다. 결과가 오면 엔진이 실제로 차감한 파트 합으로 푼다(bundled split 분기와 같은 정본
      // `summarizeSplitGain().acquisitionDeducted`). 종전엔 D1-4·D2-2 원인 혼합에만 열려 있어 **일반 매매 split의 환산 파트**는
      // 계산 후에도 「계산 후 표시」에 갇혔다(실측). **입력 프리뷰가 pending일 때만** — 실가·평가액처럼 프리뷰로 확정되는 경우에
      // 이 분기를 타면 결과 도착 후 입력을 고쳐도 옛 엔진 값에 머문다(D2-2 Check).
      // 의제취득일 전 매수 파트는 프리뷰(입력 합)가 ②를 모른다 — 엔진 값이 정본이다(영 §176조의2④).
      acqPrice = summarizeSplitGain(singleResult.splitDetail).acquisitionDeducted;
      acqPending = false;
      depAlreadyDeducted = true;
    } else if (acqPrice === 0 && isSingle) {
      // 단건 fallback 체인 (상속의제 → 계산 결과 환산 → 환산 프리뷰)
      /**
       * A18(2026-09-02): 종전 게이트는 `a.inheritanceMode === "post-deemed" | "pre-deemed"`였는데
       * **`inheritanceMode`는 쓰기 지점이 전 저장소에 0건인 죽은 필드였다** — factory가 null로
       * 만들고 마이그레이션 둘이 undefined를 null로 강제하며, 유일한 읽기 지점도 로컬 파생
       * fallback을 탔다. 도입 시 계획된 「onChange → 자동 결정」이 구현되지 않았다.
       * ⇒ **2026-09-03에 그 필드 자체를 제거했다.** 분기는 이제 상속개시일에서 그때그때
       *   파생된다(`InheritedAcquisitionDeemedSection.computeMode`가 유일한 산출 지점).
       *
       * 그 결과 상속 자산의 사이드바 취득가액이 계산 전후 모두 0이 되어 **「취득가액 -」**로
       * 표시됐다. 결과 화면·신고서에는 값이 나오므로 같은 화면 안에서 어긋났다.
       * 세액은 불변(표시 전용).
       *
       * ⚠️ 취득원인을 **`inheritance`로 좁힌다.** `isSec163_9Cause`는 `inheritance || gift`인데,
       *    증여는 신고가액을 `fixedAcquisitionPrice`(required)에 쓰므로 상위 ⑤ 분기가 이미 값을
       *    돌려 여기 도달조차 하지 않는다 — 그대로 쓰면 항상 0을 읽는 무의미 분기가 된다.
       *
       * ⚠️ 다건 축은 이 체인 자체가 `isSingle` 게이트 안이라 도달하지 않는다(별건).
       */
      // D2(건물 상속·증여 + 토지 매매) — 건물 평가액은 파트 칸이 정본이라 숨은 `publishedValueAtInheritance`를 읽지 않는다(미입력 = pending).
      //
      // 🔴 상속개시일은 `deriveSec163_9BaseDate`로 읽는다(취득일 fallback) — ④·⑤가 쓰는 같은 파생이다.
      //    판정 메뉴 「이 결과로 세액 계산」은 `acquisitionDate`만 채우고 `inheritanceStartDate`를 비워 두는데,
      //    종전 raw 게이트는 그 자산을 이 분기에서 떨어뜨려 계산 **후에도** 「취득가액 -」을 보였다(2026-12-21 방배동 실측).
      // 다필지 — 자산 단위 평가액 칸은 숨겨져 있고 계산에 쓰이지 않는다. 필지 칸이 비면 그 값이 아니라 pending이어야 한다(3차 PR-F 리뷰 L-2).
      if (a.acquisitionCause === "inheritance" && deriveSec163_9BaseDate(a) && !effectiveBuildingCauseMix(a) && !multiParcelIgnoresAssetSec163_9(a)) {
        // 계산 결과(§163⑨ max(상증법 평가액, §164④~⑦)) 우선, 미계산 시 상증법 평가액 프리뷰
        acqPrice =
          singleResult?.inheritedAcquisitionDetail?.acquisitionPrice ||
          (isSec163_9PreDeemed(a) ? 0 : parseRaw(a.publishedValueAtInheritance) + (inheritanceIncidentalCostPayload(a, 1, false).incidentalCost ?? 0));
        /**
         * 계산 전에는 「계산 후 표시」 — 상속 자산의 취득가액은 「없음」일 수 없다.
         * · 의제취득일 전: ① 상증법 평가액·② §164 기준시가·③ 환산취득가액 중 큰 금액이라 엔진만 안다
         *   (①만 보여 주면 ②·③이 더 클 때 계산에 쓰지 않는 금액을 보인다).
         * · 의제취득일 이후 ① 미입력: 값이 아직 없다.
         * 종전엔 둘 다 0 → 「-」로 떠 「취득가액 없음」처럼 읽혔다.
         */
        if (acqPrice === 0 && !result) acqPending = true;
      } else if (singleResult?.usedEstimatedAcquisition) {
        /**
         * §97②2호 **단서**(swap)이면 환산취득가액은 차감되지 않는다 — 취득가액은 **0**이고
         * 필요경비가 자본적지출 + 양도비 전액이다(`transfer-tax-helpers.ts:396`).
         *
         * 🔴 종전에는 swap에서도 `estimatedBase`를 실어 사이드바가 「취득가액 200,000,000 +
         *   필요경비 230,000,000」을 나란히 보여줬다(실측 2026-09-15). 합이 430,000,000이라
         *   실제 차감액 230,000,000과 어긋나고, 같은 화면 결과 탭(취득가액 230,000,000 ·
         *   필요경비 –)과도 축이 달랐다. 0이면 사이드바 정책상 그 행이 표시되지 않는다.
         *
         * 바로 아래 상가(§164⑧) 분기는 같은 교리를 이미 적용하고 있었다 — 환산 분기만 빠졌다.
         */
        acqPrice = singleResult.swapApplied ? 0 : (singleResult.estimatedBase ?? 0);
      } else if (
        singleResult?.commercialBuildingValuationDetail &&
        !singleResult.swapApplied
      ) {
        // 상가·오피스텔(§164⑧) — STEP 0.35가 `useEstimatedAcquisition`을 false로 되돌리므로
        // `usedEstimatedAcquisition`·`estimatedBase`가 비어 위 분기에 걸리지 않는다
        // (`transfer-tax-commercial-step.ts:136` · `transfer-tax.ts:654`). 전용 상세에서 읽는다.
        // §97②2호 swap이 발동하면 환산취득가액 대신 실가 쪽이 채택되므로 제외한다.
        acqPrice = singleResult.commercialBuildingValuationDetail.estimatedAcquisitionTotal;
      } else if (canPreviewEstimated && !(buyerPaidOn && !result)) { // 환산 분자는 합산 양도가액 — 계산 전에는 모른다
        const stdAcq = parseRaw(a.standardPriceAtAcq);
        // ⑥ §164⑧ 동일조정기간 환산 — 사이드바 추정도 엔진과 **같은 leaf**를 쓴다.
        //    안 쓰면 취득·양도 기준시가가 같은 구간에서 사이드바만 「양도차익 0」을 보여준다.
        const stdTransfer = previewStdPriceAtTransfer(a, formData.transferDate);
        // ⑥ §164⑨ 수용·공매 특례 — 엔진은 §164⑧ 값에서 한 번 더 분모를 낮춘다(같은 leaf · `previewConversionDenominator`).
        //    종전엔 이 단계가 없어 공주 협의매도 사례에서 150,000,000(엔진 210,000,000)을 보였다.
        const denominator = stdTransfer > 0 ? previewConversionDenominator(a, formData.transferDate, stdTransfer) : 0;
        const sale = rpSale ?? parseRaw(a.actualSalePrice);
        acqPrice =
          stdAcq > 0 && denominator > 0 && sale > 0
            ? calculateEstimatedAcquisitionPrice(sale, stdAcq, denominator)
            : 0;
      }
      if (acqPrice === 0 && !result && a.useEstimatedAcquisition) acqPending = true;
    } else if (acqPrice === 0 && !result && a.useEstimatedAcquisition) {
      // 멀티 환산 — 프리뷰 미지원
      acqPending = true;
    }

    // §97③ 감가상각비 — 취득가액에서 공제한 값이 엔진이 차감하는 취득가액이다. 위 체인의 값은 전부
    // 공제 **전**(입력 실가·환산 `estimatedBase`·상가 환산 총액·안분액)이라 여기서 한 번만 뺀다.
    // 받을 수 없는 구조(파트별 취득가액 등)는 엔진도 공제하지 않으므로 빼지 않는다(`depreciation-scope.ts`
    // — ⑤·⑧과 같은 술어). swap(§97②2호 단서)은 취득가액이 0이라 뺄 것이 없다.
    if (acqPrice > 0 && !depAlreadyDeducted && !singleResult?.swapApplied && depreciationSupport(a).status === "ok") {
      const depRaw = parseRaw(a.depreciationAmount);
      const dep = fractional ? applyRatio(depRaw, ratio) : depRaw;
      if (dep > 0) acqPrice = Math.max(0, acqPrice - dep);
    }

    // ── 필요경비 ──
    const expBase = directExpenseRaw(a);
    let expense = fractional ? applyRatio(expBase, ratio) : expBase;
    // 다필지에 환산 필지가 섞이면 그 필지의 개산공제(§163⑥)가 계산 후에야 확정된다 —
    // 입력분만 더한 부분합을 총액으로 보이지 않게 pending으로 시작한다.
    let expensePending = isParcelMode(a) && parcelAcqSum(a).pending;
    if (expensePending) expense = 0;
    if (pdPending) {
      // 의제취득일 전 매수 — ①(개산공제)·②(실비) 중 어느 쪽인지 비교 후에야 정해진다(위 취득가액과 같은 술어).
      expense = 0;
      expensePending = true;
    } else if (mixedResult && i === 0) {
      // 겸용주택 필요경비 = 주택·상가 각 토지·건물분 개산공제(§163⑥) 합.
      // (swap §97② 발동 시 실제 필요경비와 달라질 수 있음 — 계획서 §6 리스크 참조)
      const { housingPart: h, commercialPart: c } = mixedResult;
      expense =
        h.landAppraisalDed + h.buildingAppraisalDed + c.landAppraisalDed + c.buildingAppraisalDed;
    } else if (bgMixed) {
      // 겸용 × 부담부증여 계산 전 — 개산공제·실비 안분은 취득시 기준시가 × 채무비율이라 엔진만 안다. 묶음은 결과가 오면 4부분 개산공제·실비 합이다.
      if (bgMixedParts) {
        expense = bgMixedParts.reduce((n, p) => n + p.estimatedDeduction, 0);
      } else {
        expense = 0;
        expensePending = true;
      }
    } else if (bundledMatch) {
      // 엔진이 자산별로 **실제 차감한** 필요경비 — 안분 결과(`allocatedExpenses`)는 입력 경비만
      // 담고 개산공제(§163⑥)는 그 뒤 단건 엔진이 더하므로, 추계 자산에서 0으로 보였다(F-14).
      expense = gbBundledBgCards?.n ? gbBundledBgCards.exp : (bundledEcho?.exp ?? bundledMatch.allocatedExpenses) + (purchased?.exp ?? 0);
      if (bundledEcho) expensePending = false; // 다필지 환산 필지의 개산공제까지 확정된 값이다
    } else if (bundledCards) {
      // 자산카드 분해(일반건물) — 카드별 필요경비 합(개산공제 포함).
      expense = bundledCards.exp;
    } else if (gbShareCards?.n) {
      expense = gbShareCards.exp; // 축 B 일반건물 지분 — 그 지분 카드의 개산공제·실비 합
    } else if (isParcelMode(a) && singleResult?.parcelDetails?.length) {
      // 다필지 — 필지별 결과 필요경비 합(환산 필지의 개산공제 §163⑥ 포함). pending 해소.
      //   엔진 `ParcelResult`는 개산공제를 `estimatedDeduction`에 따로 두고 환산 필지의 `expenses`는 0이다(swap이면 반대) —
      //   둘을 더해야 엔진이 차감한 필요경비다(종전에는 `expenses`만 더해 개산공제가 빠졌다 · V-7 리뷰 LOW-2).
      expense = singleResult.parcelDetails.reduce((s, p) => s + p.expenses + p.estimatedDeduction, 0);
      expensePending = false;
    } else if (redevResultTotals) {
      // §166 — 분기별 필요경비 합(환산 경로의 §163⑥ 개산공제 포함). 위 역산과 **같은 인자**다.
      expense = redevResultTotals.expenses;
      expensePending = false;
    } else if (dedicatedPreview) {
      // 환산의 필요경비는 개산공제(§163⑥)이지 폼의 자본적지출이 아니다 — §97②2호 swap이
      // 발동한 경우에만 실제 경비가 채택되며, 그 판정도 프리뷰 함수 안에서 끝난다.
      expense = dedicatedPreview.expense;
      expensePending = false;
    } else if (!result && usesSelfComputedTransferPrice(a)) {
      // 부담부증여 계산 전 — 필요경비는 §159 취득가액의 개산공제(§163⑥)이거나 §97②2호 단서 비교 결과라 엔진만 안다.
      // 화면의 자본적지출을 그대로 보이면 엔진 값과 다르다(실측 50,000,000 vs 6,000,000). 계산 후는 아래 엔진 `expenses`·echo.
      expense = 0;
      expensePending = true;
    } else if (!result && isRedevelopmentPath(a) && (redevPreApprovalExpensesUnused(a, axisBBundle) || redevPreApprovalExpensesScenarioDependent(a))) {
      // 원조합원 재개발 · 환산 — 인가 전 분 필요경비는 개산공제(§163⑥)라 계산 후 확정된다. 재개발 블록이 숨긴 인가 전 실비를 더한
      // 부분합을 보이면 쓰이지 않는 금액을 보여 준다(실측 10,000,000 ↔ 엔진 9,000,000 — `burdened-gift-residuals-o3-o5-o8.plan.md` D3).
      // 이월과세 ② 환산 ON은 칸이 보이지만 A(개산공제)·B(실비) 채택이 계산 후에 정해진다(`redev-carryover-est-pre-approval-expense.plan.md` Q-2 a).
      expense = 0;
      expensePending = true;
    } else if (!result && isGbNonActualPart(a)) {
      // 일반건물 파트 모드가 비-actual(환산·감정·매매사례) — 필요경비는 개산공제(§163⑥)뿐이라 파트 자본적지출은 계산에 쓰이지 않는다.
      // 입력분(`landDirectExpenses`+`buildingDirectExpenses`)을 부분합으로 보이면 쓰이지 않는 금액을 보여 준다(A2 §8.2).
      // ⚠️ `dedicatedPreview`(환산 전용 프리뷰) **뒤**에 둔다 — 앞에 두면 환산 프리뷰를 가로채 사이드바 spec 2건이 깨진다.
      expense = 0;
    } else if (!result && splitHasNonActualOwnedPart(a)) {
      // 토지·건물 분리(split)에 비-actual 파트 — 그 파트의 필요경비(개산공제 §163⑥ 또는 §97②2호 단서)는 계산 후 확정이다.
      // 일반건물 파트 모드(바로 위)와 같은 규약: 입력 경비 부분합을 보이지 않고 아래에서 「계산 후 표시」로 둔다.
      expense = 0;
    } else if (isSingle && singleResult) {
      // 계산 후 — 엔진이 **실제 차감한** 필요경비(`expensesApplied`). 환산 본문은 개산공제,
      // §97②2호 단서(swap)는 자본적지출·양도비다. 종전에는 폼에 자본적지출이 남아 있으면 그 합을
      // 보여 엔진과 어긋났다(F-14 실측 7,000,000 ↔ 3,000,000).
      // split은 `expenses`가 파트 직접경비만 싣고 개산공제는 `estimatedDeduction`에 따로 둔다(`calcTransferGain` split 분기) —
      // 파트 합(직접경비 + 개산공제, 소유 파트만)이 정본이다. 종전엔 환산 파트의 개산공제가 사이드바에서 빠졌다(실측).
      expense = singleResult.splitDetail
        ? summarizeSplitGain(singleResult.splitDetail).necessaryExpense
        : (singleResult.expenses ?? 0);
    } else if (!result && isLumpSumMode(a) && isPlainLumpSumAsset(a)) {
      /**
       * 계산 전 개산공제 — 율·절사 모두 **엔진 leaf**(F-14). 종전 `applyRate(stdAcq, 0.03)`은
       * 미등기 0.3%(§163⑥1호 단서)도 §163⑥4호 1%(분양권·입주권)도 보지 못했다.
       *
       * 미등기 축은 엔진이 받는 값과 같아야 한다 — 주 자산은 폼-전역 값(`transfer-tax-api.ts`),
       * 컴패니언은 자산 값(`transfer-tax-api-companion-payload.ts`). 주 자산에 남은 자산 값은 쓰지 않는다.
       * §97②2호 단서(swap)는 환산취득가액이 있어야 판정되므로 계산 후에 확정된다.
       */
      const unregistered = i === 0 ? formData.isUnregistered : a.isUnregistered;
      const rate = estimatedDeductionRate(unregistered, a.assetKind);
      expense = computeEstimatedDeduction(parseRaw(a.standardPriceAtAcq), rate, ratio);
    }
    if (expense === 0 && !result && (isLumpSumMode(a) || isGbNonActualPart(a) || splitHasNonActualOwnedPart(a))) expensePending = true;
    // 일반건물 원건물 실가 + 증축 — 프리뷰(단건·입력 완료)가 없으면 증축분 취득가액·필요경비가 계산 후에야 정해진다.
    // 원건물 실가만 보이면 자산 전체 값으로 읽힌다(계산 전 200,000,000 ↔ 엔진 232,395,915). 부담부증여는 위 §159 분기가 맡는다.
    if (!result && !dedicatedPreview && a.assetKind === "general_building" && a.gbHasExtension && !a.useEstimatedAcquisition && !usesSelfComputedTransferPrice(a)) {
      acqPrice = 0;
      acqPending = true;
      expense = 0;
      expensePending = true;
    }

    // 한쪽에 양도가 없으면(채무가 한 부분에만 귀속) 사이드바가 그 사실을 한 줄로 말한다 — 「비과세」로 읽히지 않게 «양도 없음»이다.
    const saleTransferNote = blockedMixedBg
      ? "함께 양도 불가"
      : bgMixed
      ? bgMixedDetail
        ? mixedBgNoTransferNote(bgMixedDetail.debtAttribution.housingDebt, bgMixedDetail.debtAttribution.commercialDebt)
        : isSingle
          ? mixedBgNoTransferNoteOfForm(a)
          : undefined // 묶음은 채무를 재배분해 전부 구분 불분명으로 본다 — 입력 귀속 선언으로 계산 전 문구를 만들지 않는다
      : undefined;

    return {
      assetId: a.assetId,
      index: i + 1,
      assetLabel: a.assetLabel,
      assetKind: a.assetKind,
      salePrice,
      acqPrice,
      /**
       * 승계조합원은 종전 부동산을 소유한 적이 없어 「인가 전 분」이 성립하지 않는다 —
       * 두 종류 모두 일반 라벨을 쓴다.
       *   · 완공APT 승계조합원(사례 48, `redevIsSuccessorMember`) — §166 안분 우회
       *   · 입주권 승계조합원(`isSuccessorRightToMoveIn`)          — §166 미적용(§97①1호 가목)
       * 후자를 빠뜨리면 「승계취득가액 + 추가분담금」 합계에 「인가전 분」 라벨이 붙어
       * 화면의 입력 카드와 사이드바가 서로 다른 개념을 가리킨다(2026-08-23 브라우저 실측).
       *
       * 「인가전 분」은 계산 전 ⑤ 입력값일 때만이다. 계산 후 값은 신고서·계산명세서의 「취득가액」 합계(역산)라
       * 납부 청산금 등을 포함한다(실측 납부 2억: 인가 전 분 300,000,000 ↔ 표시 500,000,000). 청산금 수령 단독 신고는
       * 인가 전 분을 신고하지 않으므로 계산 전에도 쓰지 않는다.
       */
      acqLabel:
        isRedevelopmentPath(a) &&
        a.redevIsSuccessorMember !== "yes" &&
        !isSuccessorRightTransfer(a) &&
        !result &&
        receiveOnlySalePrice === 0
          ? "인가전 분 취득가액"
          : "취득가액",
      expense,
      // 대표 자산은 명부 행 ⑥의 §99의4·§98의9도 칩으로(④와 같은 leaf — 행으로 옮겨도 칩이 사라지지 않게)
      reductionTypes: (i === 0 ? primaryReductionsWithRows(formData) : (a.reductions ?? [])).map((r) => r.type),
      salePending,
      acqPending,
      expensePending,
      saleIsApportioned,
      ...(saleTransferNote ? { saleTransferNote } : saleAdjustNote ? { saleTransferNote: saleAdjustNote } : {}),
      ...(rpAcq !== undefined ? { acqNote: "가격 조정 반영" } : {}),
      ownershipRatio: ratio,
    };
  });

  const totalSalePrice = rows.reduce((acc, r) => acc + r.salePrice, 0);
  return { rows, totalSalePrice };
}
