/**
 * 주식 양도소득세 — **STEP 3 취득가액 결정** (오케스트레이터에서 분리)
 *
 * `acquisitionMode` 4종(actual / face_value / estimated / sale_case)과
 * 환산(`estimated`) 하위 **5분기**(취득후상장 · 거래정지(양도) · 비상장 보충평가 ·
 * 취득일 거래정지 · 상장 1개월 종가평균)를 모두 여기서 가른다.
 *
 * [800줄 정책 분할 2026-08-11] `stock-transfer-tax.ts`(793줄)에서 추출했다.
 * **로직은 한 줄도 바꾸지 않았다** — `appliedRules`/`warnings` 직접 push를
 * delta 배열 반환으로 돌린 것이 유일한 차이다(호출부가 기존 순서대로 병합한다).
 *
 * ⚠️ §97의2① 이월과세의 **취득측 오버라이드**(`acquisitionStdPriceOverridePerShare`)가
 *    이 파일의 환산 분기 3곳과 `stock-valuation-unlisted.ts` 2곳에 걸려 있다.
 *    분기를 늘릴 때 오버라이드를 빠뜨리면 이월과세 환산이 **조용히 수증자 기준**이 된다.
 *
 * Layer 2 (Pure Engine): DB 직접 호출 없음.
 */

import { actualAcquisitionTotal, actualAcquisitionPerShare } from "./stock-actual-acquisition";
import type { StockTransferInput, StockTransferResult, LotMatchingDetail } from "./types/stock-transfer.types";
import { calcPostListingConversion } from "./stock-valuation-post-listing";
import type { PostListingValuationResult } from "./stock-valuation-post-listing";
import { synthesizePostListingInput } from "./post-listing-flat-adapter";
import { calcListedValuation } from "./stock-valuation-listed";
import {
  calcUnlistedValuation,
  calcFaceValueTransferEstimated,
  calcTransferStdPriceForFaceValue,
  calcAcquisitionStdPerShareSupplementary,
} from "./stock-valuation-unlisted";
import { haltAcquisitionValuationEcho } from "./stock-valuation-unlisted-single-side";
import { calcHaltTransferOnlyConversion } from "./stock-valuation-unlisted-single-side";
import { isTransferOnlyHalt } from "./trading-halt-market-scope";
import { usesUnlistedSupplementaryValuation } from "./supplementary-valuation-market";
import { isSection165_4_1ReversalCorp } from "./section165-4-reversal-corp";
import { getValuationWeights } from "./valuation-165-4-basis";
import { resolveNetAssetOnlyBasis } from "./net-asset-only-basis";
import { isFacilityRight } from "./stock-facility-right";
import { facilityEstimatedBasis } from "./stock-facility-right-valuation";
import { facilitySampleBasis } from "./stock-facility-right-valuation";
import { apply163_9Conversion, resolveTransferStd } from "./apply-163-9-conversion";
import { STOCK_ESTIMATED_EXPENSE_RATE } from "@/lib/tax-engine/legal-codes/stock";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";

export interface AcquisitionBasisResult {
  acquisitionPrice: number;
  usedEstimatedAcquisition: boolean;
  estimatedBase: number | undefined;
  estimatedDeduction: number | undefined;
  valuationDetail: StockTransferResult["valuationDetail"] | undefined;
  postListingDetail: PostListingValuationResult | undefined;
  /** 호출부가 기존 순서대로 `appliedRules`에 병합한다 */
  appliedRulesDelta: StockTransferResult["appliedRules"];
  /** 호출부가 기존 순서대로 `warnings`에 병합한다 */
  warningsDelta: string[];
}

/**
 * STEP 3 — 취득가액·개산공제 산정.
 *
 * @param transferPrice      STEP 2에서 확정된 양도가액 (환산의 분자로 쓰인다)
 * @param lotMatchingDetail  split 모드 매칭 결과 (있으면 lot 합계를 그대로 쓴다)
 */
export function resolveAcquisitionBasis(
  input: StockTransferInput,
  transferPrice: number,
  lotMatchingDetail: LotMatchingDetail | undefined,
): AcquisitionBasisResult {
  const { shareCount } = input;
  const appliedRulesDelta: StockTransferResult["appliedRules"] = [];
  const warningsDelta: string[] = [];

  // ──────────────────────────────────────────────────────────
  // STEP 3: 취득가액 결정
  // ──────────────────────────────────────────────────────────
  let acquisitionPrice = 0;
  let usedEstimatedAcquisition = false;
  let estimatedBase: number | undefined;   // 개산공제 기준 = 취득기준시가 총액 (§163⑥4)
  let postListingDetail: PostListingValuationResult | undefined;  // Round 4 C-04 echo
  let estimatedDeduction: number | undefined;
  let valuationDetail: StockTransferResult["valuationDetail"] | undefined;

  const { acquisitionMode } = input;

  if (lotMatchingDetail) {
    // split 모드 — lot 합계 취득가 사용 (actual만 허용 — Zod·validate에서 차단)
    acquisitionPrice = lotMatchingDetail.totalAcquisitionPrice;
    valuationDetail = {
      method: "actual_acquisition",
      netAssetFloorApplied: false,
      finalPerShareValue:
        lotMatchingDetail.weightedAvgPerShare ??
        (lotMatchingDetail.matched[0]?.perShareBuyPrice ?? 0),
    };
  } else if (acquisitionMode === "actual") {
    // 실거래가 — 1주당 단가 × 주식수 또는 **합계 직접 입력**(양도측 total 규약과 대구)
    acquisitionPrice = actualAcquisitionTotal(input);
    valuationDetail = {
      method: "actual_acquisition",
      netAssetFloorApplied: false,
      finalPerShareValue: actualAcquisitionPerShare(input),
    };

  } else if (acquisitionMode === "face_value") {
    // §99①4 장부분실 액면가
    // 취득기준시가 = 액면가, 양도기준시가 = 비상장 보충 평가
    // 환산취득가 = 양도가 × (액면가 / 양도기준시가)
    usedEstimatedAcquisition = true;
    appliedRulesDelta.push("장부분실액면가");

    // 양도기준시가 산출 (§165④1 가중평균 + 80% 하한)
    const transferStdResult = calcTransferStdPriceForFaceValue(input);
    const faceValue = input.faceValuePerShare ?? 0;

    // 환산취득가 = 양도가 × 액면가 / 양도기준시가
    acquisitionPrice = calcFaceValueTransferEstimated(
      transferPrice,
      faceValue,
      transferStdResult.perShare,
    );

    // 개산공제 기준 = 취득기준시가 총액 = 액면가 × 주식수 (§163⑥4)
    estimatedBase = faceValue * shareCount;

    valuationDetail = {
      method: "face_value",
      netAssetFloorApplied: transferStdResult.netAssetFloorApplied,
      netAssetFloorValue: transferStdResult.netAssetFloorValue,
      finalPerShareValue: faceValue,
    };

    if (transferStdResult.netAssetFloorApplied) {
      appliedRulesDelta.push("80%하한");
    }

  } else if (acquisitionMode === "estimated") {
    // 환산취득가
    usedEstimatedAcquisition = true;

    if (isFacilityRight(input)) {
      ({ acquisitionPrice, estimatedBase, valuationDetail } = facilityEstimatedBasis(input, transferPrice));

    } else if (input.acquiredBeforeListing) {
      // [C-3] 거래정지(양도)+취득후상장은 법령상 양립 불가(§165⑤ 양도일 §3항 전제 ↔ §52의2③ 거래정지 제외).
      //   validate G-5 + Zod refine 이중 차단 → 본 분기는 거래정지 미동반 전제(post-listing 先行 안전).
      // 취득 후 상장 — §165⑤ 본문 (1주당 취득기준시가) + 시령 §176의2②1호 환산 (D-2 정정)
      // §165⑤: 1주당 취득기준시가 = 상장일 이후 1개월 종가평균 × (취득연도/상장연도 가중평균)
      // §176의2②1호: 환산취득가 = 양도가 × (취득시 기준시가 / 양도시 기준시가)
      const postListingResult = calcPostListingConversion(synthesizePostListingInput(input));
      // §97의2①1호 — 이월과세면 분자를 **증여자 취득 당시** 기준시가로 대체한다.
      const acqStdPerShare =
        input.acquisitionStdPriceOverridePerShare ?? postListingResult.finalPerShareValue;
      // §176의2②1호 환산 — 분모 미입력은 **차단**한다(Q-1 정본). 일반 상장 환산의 0-가드와 같은 문구.
      const transferStd = resolveTransferStd(input.transferDatePriceAvg1Month);
      if (transferStd <= 0) {
        warningsDelta.push(
          "양도일 이전 1개월 종가평균이 0 이하 — 상장 환산취득가·개산공제가 0으로 산출됩니다 (시행령 §176의2②1호 환산비율 분모)",
        );
      }
      acquisitionPrice = apply163_9Conversion(transferPrice, acqStdPerShare, transferStd, 0);
      estimatedBase = acqStdPerShare * shareCount;       // §163⑥4 base
      postListingDetail = postListingResult;
      const dailyMode = input.transferStdInputMode === "daily";
      valuationDetail = {
        method: "post_listing_conversion", netAssetFloorApplied: false, finalPerShareValue: acqStdPerShare,
        conversionAcqStdPerShare: acqStdPerShare, conversionTransferStd: transferStd,
        transferDailyModeUsed: dailyMode, transferDailyAverage: dailyMode ? (input.transferDatePriceAvg1Month ?? 0) : undefined,
        listingDailyModeUsed: input.listingStdInputMode === "daily",
      };

      // `appliedRules`(조문 인용)는 경고로 옮기지 않는다 — 결과 카드(PostListingDetailCard)가 배지·산식으로 보여 준다.
      warningsDelta.push(...postListingResult.warnings);

      if (postListingResult.monthlyAccrualApplied) {
        appliedRulesDelta.push("월할가산");
      }

    } else if (isTransferOnlyHalt(input)) {
      // 양도일만 거래정지 — 분모만 §165④ 보충평가, 분자는 취득일 1개월 종가평균 (§165③·⑤ 시점별)
      appliedRulesDelta.push("거래정지우회");
      const conversion = calcHaltTransferOnlyConversion(input, transferPrice);
      ({ acquisitionPrice, estimatedBase, valuationDetail } = conversion);
      if (valuationDetail.netAssetFloorApplied) appliedRulesDelta.push("80%하한");
      if (valuationDetail.netAssetOnlyReason) appliedRulesDelta.push("80%하한미적용");
      warningsDelta.push(...conversion.warnings);

    } else if (input.tradingHaltAtTransfer) {
      // 거래정지·관리종목 → 비상장 보충 평가 우회 (§165③)
      appliedRulesDelta.push("거래정지우회");
      const unlistedResult = calcUnlistedValuation(input, transferPrice);
      acquisitionPrice = unlistedResult.totalAcquisitionPrice;
      // 개산공제 기준 = 취득기준시가 총액
      estimatedBase = unlistedResult.acquisitionStdPriceTotal;
      // [C-2] 비상장 분기와 동일 passthrough — full/사례49/순자산단독/§165⑨ 결과 카드 정합
      valuationDetail = {
        method:
          unlistedResult.method === "acq_face_value_only"
            ? "acq_face_value_only"
            : unlistedResult.method === "net_asset_only"
              ? "net_asset_only"
              : "weighted_avg",
        netAssetFloorApplied: unlistedResult.netAssetFloorApplied,
        netAssetFloorValue: unlistedResult.netAssetFloorValue,
        acquisitionNetAssetFloorApplied: unlistedResult.acquisitionNetAssetFloorApplied,
        finalPerShareValue: unlistedResult.perShareValue,
        weightedAvgPerShare: unlistedResult.weightedAvgRaw !== undefined
          ? Math.floor(unlistedResult.weightedAvgRaw)
          : undefined,
        acqFaceValuePerShare: input.acqFaceValuePerShare,
        niPerShare: unlistedResult.netIncomeValue,
        naPerShare: unlistedResult.netAssetValue,
        isHeavyRE: isSection165_4_1ReversalCorp(input),
        section165_4Model: getValuationWeights(input.transferDate).model,
        netAssetOnlyReason: unlistedResult.netAssetOnlyReason,
        acquisitionNetAssetOnlyReason: unlistedResult.acquisitionNetAssetOnlyReason,
        acquisitionStdPriceTotal: unlistedResult.acquisitionStdPriceTotal,
        section1659Detail: unlistedResult.section1659Detail,
        // 신고서 12-1·12-2 — 환산 분자·분모 echo(RO2612 r2-misc-output-04). 환산이 성립한 분기에서만 실린다.
        conversionAcqStdPerShare: unlistedResult.conversionAcqStdPerShare,
        conversionTransferStd: unlistedResult.conversionTransferStd,
      };
      if (unlistedResult.netAssetFloorApplied) {
        appliedRulesDelta.push("80%하한");
      }
      if (unlistedResult.netAssetOnlyReason) {
        appliedRulesDelta.push("80%하한미적용");
      }
      if (unlistedResult.section1659Detail) {
        appliedRulesDelta.push("월할가산");
      }
      // `unlistedResult.appliedRules`(조문·내부 표시)는 경고로 옮기지 않는다 — 평가 방법은 결과 카드가 echo로 보여 준다
      // (`components/calc/results/shared/stock-valuation-basis-lines.ts`). 아래 형제 분기도 같다.
      warningsDelta.push(...unlistedResult.warnings);

    } else if (usesUnlistedSupplementaryValuation(input.marketType)) {
      // 비상장 보충 평가 (§165④1 + 80% 하한 + 순자산 단독 4사유)
      const unlistedResult = calcUnlistedValuation(input, transferPrice);
      acquisitionPrice = unlistedResult.totalAcquisitionPrice;
      // ★ PR-2 정정: estimatedBase = 취득기준시가 총액 (환산취득가 아님)
      estimatedBase = unlistedResult.acquisitionStdPriceTotal;
      valuationDetail = {
        // [사례 49] acq_face_value_only는 그대로 passthrough (UI 결과 카드 분기용)
        method:
          unlistedResult.method === "acq_face_value_only"
            ? "acq_face_value_only"
            : unlistedResult.method === "net_asset_only"
              ? "net_asset_only"
              : "weighted_avg",
        netAssetFloorApplied: unlistedResult.netAssetFloorApplied,
        netAssetFloorValue: unlistedResult.netAssetFloorValue,
        acquisitionNetAssetFloorApplied: unlistedResult.acquisitionNetAssetFloorApplied,
        finalPerShareValue: unlistedResult.perShareValue,
        weightedAvgPerShare: unlistedResult.weightedAvgRaw !== undefined
          ? Math.floor(unlistedResult.weightedAvgRaw)
          : undefined,
        // [GAP-D 사례 49] FormulaCard 입력값 echo — 역산 회피
        acqFaceValuePerShare: input.acqFaceValuePerShare,
        niPerShare: unlistedResult.netIncomeValue,
        naPerShare: unlistedResult.netAssetValue,
        isHeavyRE: isSection165_4_1ReversalCorp(input),
        section165_4Model: getValuationWeights(input.transferDate).model,
        netAssetOnlyReason: unlistedResult.netAssetOnlyReason,
        acquisitionNetAssetOnlyReason: unlistedResult.acquisitionNetAssetOnlyReason,
        acquisitionStdPriceTotal: unlistedResult.acquisitionStdPriceTotal,
        // [B-4 §165⑨ 본체] 양도·취득 기준시가 동일 월할 보정 echo
        section1659Detail: unlistedResult.section1659Detail,
        // 신고서 12-1·12-2 — 환산 분자·분모 echo(RO2612 r2-misc-output-04). 환산이 성립한 분기에서만 실린다.
        conversionAcqStdPerShare: unlistedResult.conversionAcqStdPerShare,
        conversionTransferStd: unlistedResult.conversionTransferStd,
      };
      if (unlistedResult.netAssetFloorApplied) {
        appliedRulesDelta.push("80%하한");
      }
      if (unlistedResult.netAssetOnlyReason) {
        appliedRulesDelta.push("80%하한미적용");
      }
      if (unlistedResult.section1659Detail) {
        appliedRulesDelta.push("월할가산");
      }
      warningsDelta.push(...unlistedResult.warnings);

    } else if (input.tradingHaltAtAcquisition) {
      // [C-1] 취득일 거래정지 — 취득시 기준시가만 §165④ 보충 평가 (소령 §165③ 후문, §165⑤ 비적용 판정)
      // 분모(양도시)는 1개월 종가평균 유지. unlisted 분기 뒤 배치 = 상장만 도달 (M-5 가드)
      appliedRulesDelta.push("취득일거래정지우회");
      const acqSideRaw = calcAcquisitionStdPerShareSupplementary(input);
      // §97의2①1호 — 이월과세면 취득측을 **증여자 취득 당시** 기준시가로 대체한다.
      const acqSide =
        input.acquisitionStdPriceOverridePerShare !== undefined
          ? { ...acqSideRaw, perShare: input.acquisitionStdPriceOverridePerShare }
          : acqSideRaw;
      const haltTransferStd = Math.floor(input.transferDatePriceAvg1Month ?? 0);
      if (acqSide.perShare <= 0 || haltTransferStd <= 0) {
        // division 가드 — validate 우회(엔진 직접 호출) 방어
        acquisitionPrice = 0;
        estimatedBase = 0;
        warningsDelta.push(
          haltTransferStd <= 0
            ? "양도일 이전 1개월 종가평균이 0 이하 — 환산취득가 산출 불가"
            : "취득시 보충평가액이 0 이하 — 취득연도 순손익·순자산가치를 확인하세요",
        );
      } else {
        // 환산취득가 = 양도가 × (취득 보충평가 / 양도 종가평균) — BigInt overflow 안전, 총액 floor 1회
        acquisitionPrice = Number(
          (BigInt(transferPrice) * BigInt(acqSide.perShare)) / BigInt(haltTransferStd),
        );
        estimatedBase = acqSide.perShare * shareCount; // §163⑥4 base
      }
      valuationDetail = {
        method: "halt_acquisition_conversion",
        // §165④1 단서 실제 발동 여부 — 하드코딩 false 였다(하한이 걸려도 결과뷰·신고서가 계속 false).
        // 구 이력·신고서 호환으로 남긴다 — 취득측 하한은 아래 echo의 acquisitionNetAssetFloorApplied(U-34)
        netAssetFloorApplied: acqSide.floorApplied,
        finalPerShareValue: acqSide.perShare,
        conversionAcqStdPerShare: acqSide.perShare,
        conversionTransferStd: haltTransferStd,
        // 결과 카드 산식 echo(가중평균·0 하한 후 변수값·가중치·연혁·순자산 단독 근거) — 비과세 정보용 분기와 공유
        ...haltAcquisitionValuationEcho(input, acqSide),
        acquisitionStdPriceTotal: acqSide.perShare * shareCount,
      };
      warningsDelta.push(...acqSide.warnings);

    } else {
      // 상장 — 1개월 종가평균 환산 (시행령 §176의2②1호 직접 적용 — D-2 정정)
      const listedResult = calcListedValuation(input, transferPrice);
      acquisitionPrice = listedResult.totalAcquisitionPrice;
      // ★ Bug-B 정정: §163⑥4 개산공제 base = 취득기준시가 총액 (양도기준시가 아님)
      estimatedBase = listedResult.stdPriceTotalForEstimatedDeduction;
      valuationDetail = {
        method: "monthly_avg_listed",
        netAssetFloorApplied: false,
        // ★ Bug-A 정정: 환산 후 1주당 취득가 (기존: 양도시 기준시가 그대로 = 잘못된 값)
        finalPerShareValue: listedResult.perShareAcquisitionPrice,
        // 신고서 12-1·12-2 — 환산 분자·분모 echo(RO2612 r2-misc-output-04). 입력 누락으로 환산이 0이면 싣지 않는다.
        ...(listedResult.perShareAcquisitionStdPrice > 0 && listedResult.perShareTransferStdPrice > 0
          ? {
              conversionAcqStdPerShare: listedResult.perShareAcquisitionStdPrice,
              conversionTransferStd: listedResult.perShareTransferStdPrice,
            }
          : {}),
      };
      // 입력 누락 방어 분기의 사유를 응답에 남긴다 — 형제 분기(취득일 거래정지·비상장 보충평가)와 대칭.
      warningsDelta.push(...listedResult.warnings);
      // [B-4 M-8 §165⑨] 상장 종가평균 양도·취득 동일 — §81④ 2호(보정 없음) 정보성 안내.
      // §81④ 1호 산식은 사업연도 기준시가 모수라 상장(§99①3 종가평균) 미적용.
      if (
        listedResult.perShareTransferStdPrice > 0 &&
        listedResult.perShareTransferStdPrice === listedResult.perShareAcquisitionStdPrice
      ) {
        warningsDelta.push("§165⑨ — 상장 양도·취득 종가평균이 동일합니다(§81④ 2호, 보정 없음).");
      }
    }

  } else if (acquisitionMode === "sale_case" && isFacilityRight(input)) {
    ({ acquisitionPrice, estimatedBase, valuationDetail } = facilitySampleBasis(input));

  } else if (acquisitionMode === "sale_case") {
    // R-1' 매매사례가액 — 영§176의2③1호 (주권상장법인 주식등 제외)
    // 우선순위: acquisitionMarketSamplePrice → perShareAcquisitionPrice (legacy fallback)
    const samplePerShare = input.acquisitionMarketSamplePrice && input.acquisitionMarketSamplePrice > 0
      ? Math.floor(input.acquisitionMarketSamplePrice)
      : (input.perShareAcquisitionPrice ?? 0);
    acquisitionPrice = samplePerShare * shareCount;

    /**
     * 개산공제 base — 취득당시 기준시가 총액 (소령 §163⑥4 「제1호 내지 제3호외의 자산」 ×1/100).
     * §97②2호 본문은 「제1항제1호나목의 금액(매매사례가액)에 자산별 대통령령 금액을 더한 금액」이다.
     * 비상장·기타자산 주식등의 취득기준시가는 §99①4 → 영 §165④ 보충평가(§165⑧1호가 기타자산 주식등도 같게 본다).
     *
     * 🔑 `usedEstimatedAcquisition`은 **세팅하지 않는다** — 그 플래그는 §97②2호 **단서**(실비로 갈아타기)의
     *    게이트이고 단서는 «환산취득가액으로 하는 경우»에 한정이라 매매사례에는 없다.
     *    개산공제 산정은 아래 합류 지점이 `acquisitionMode === "sale_case"`로 따로 받는다.
     */
    /**
     * §97의2① 이월과세 A(증여자 매매사례)면 「취득당시의 기준시가」가 **증여자 취득 당시**의 것이다 —
     * `stock-carryover.ts`가 `donorAcquisitionStdPrice`로 override를 채운다(없으면 0 → 개산공제 없음).
     * 보충평가 헬퍼는 수증연도 순손익·순자산을 읽으므로 override가 있으면 부르지 않는다.
     */
    const override = input.acquisitionStdPriceOverridePerShare;
    const acqStd =
      override !== undefined
        ? { perShare: Math.floor(override), floorApplied: false, warnings: [] as string[] }
        : calcAcquisitionStdPerShareSupplementary(input);
    estimatedBase = acqStd.perShare > 0 ? acqStd.perShare * shareCount : 0;
    if (override !== undefined && !(override > 0)) {
      warningsDelta.push("증여자 취득 당시 기준시가가 없어 개산공제(소득세법 시행령 §163⑥4)를 적용하지 않았습니다.");
    }
    warningsDelta.push(...acqStd.warnings);

    valuationDetail = {
      method: "actual_acquisition",
      netAssetFloorApplied: false,
      acquisitionNetAssetFloorApplied: acqStd.floorApplied,
      finalPerShareValue: samplePerShare,
      acquisitionStdPriceTotal: estimatedBase,
      // 개산공제 기준(취득 당시 기준시가)의 평가 방법 echo — 증여자 기준시가를 쓰면 평가하지 않았으므로 싣지 않는다
      ...(override === undefined
        ? {
            isHeavyRE: isSection165_4_1ReversalCorp(input),
            section165_4Model: getValuationWeights(input.transferDate).model,
            acquisitionNetAssetOnlyReason: resolveNetAssetOnlyBasis(input, "acquisition"),
          }
        : {}),
    };

  } else {
    // 이론상 도달 불가 — acquisitionMode 4종 enum 모두 위에서 분기됨
    acquisitionPrice = 0;
    valuationDetail = {
      method: "actual_acquisition",
      netAssetFloorApplied: false,
      finalPerShareValue: 0,
    };
  }

  /**
   * [부담부증여 §159①] 개산공제 base에만 채무비율(B/C)을 안분한다.
   *
   * `acquisitionPrice`는 어느 환산 분기에서든 `transferPrice`(=채무 B) 기반이라 이미
   * 안분돼 있지만, `estimatedBase`는 **취득 당시 기준시가 × 전체 주식수**라 안분이 없다.
   * 종전에는 이 보정이 비상장 분기 **안쪽**에만 있어 상장 환산의 개산공제가 C/B배 과대였다
   * (부담부증여 상장 경로가 종가평균을 못 보내 취득가액이 0인 동안 가려져 있었다).
   * 분기별로 두면 새 환산 분기가 생길 때마다 같은 누락이 재발하므로 **합류 지점 1곳**에 둔다.
   *
   * 곱셈은 `safeMultiplyThenDivide(base, B, C)` — 소령 §159①의 분수 `A × B/C`를 소수 비율로 바꾸지 않고
   * 정수 분자·분모로 곱한 뒤 나눈다. B는 `transferPrice`(실가·총액 양도에서 =`transferTotalPrice`, ⑫ refine이 형태를 강제),
   * C는 와이어 필드 `burdenedGiftValuationAmount`다. 순환 소수 비율(14/110 등)에서도 참값이 정수인 곱이 1원 모자라지 않는다.
   * C 미지정 = 안분하지 않는다(일반 양도 — 빈 값을 자동으로 채우지 않는다). `B === C`는 곱해도 같은 값이라 건너뛴다.
   */
  if (
    estimatedBase !== undefined &&
    input.burdenedGiftValuationAmount !== undefined &&
    input.burdenedGiftValuationAmount > 0 &&
    transferPrice > 0 &&
    transferPrice < input.burdenedGiftValuationAmount
  ) {
    estimatedBase = safeMultiplyThenDivide(estimatedBase, transferPrice, input.burdenedGiftValuationAmount);
  }

  // 개산공제 계산 (취득기준시가 총액 × 1%) — §163⑥4
  // ★ PR-2 정정: estimatedBase = 취득기준시가 총액 (환산취득가가 아님)
  if (
    (usedEstimatedAcquisition || acquisitionMode === "sale_case") &&
    estimatedBase !== undefined &&
    estimatedBase > 0
  ) {
    estimatedDeduction = Math.floor(estimatedBase * STOCK_ESTIMATED_EXPENSE_RATE);
  }


  return {
    acquisitionPrice,
    usedEstimatedAcquisition,
    estimatedBase,
    estimatedDeduction,
    valuationDetail,
    postListingDetail,
    appliedRulesDelta,
    warningsDelta,
  };
}
