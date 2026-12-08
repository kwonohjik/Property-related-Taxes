"use client";

/**
 * PostListingFormulaPreview — 취득 후 상장 환산 미리보기 (Phase G + P2 G-02·G-05 분리).
 *
 * 6단계 환산 산출 표시:
 *   [1] 종가 1개월 평균 (H-01)
 *   [2] 상장연도 1주당 가중평균 (H-02 + H-03 + H-04)
 *   [3] 취득연도 1주당 가중평균 (full/listing_only 분기)
 *   [4] 환산비율 + 1주당 취득기준시가 + 취득기준시가 합계(개산공제 기준 — 환산취득가 아님)
 *
 * D-12 점진적 표시 (M-08 placeholder 표준):
 *   - 단계별 미완 시 회색 placeholder 표시
 *   - 입력 완성도에 따라 자동 단계 활성화
 *
 * 이중 진실 차단 — H-01·H-02·H-03·H-04 엔진 함수 직접 import.
 */

import { useMemo } from "react";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
// ⚠️ 본칙 가중평균(`calcUnlistedPerShareWeighted`)이 아니라 「제4항에 따른 평가액」을 보여야
//    엔진 결과와 일치한다 — §165④1 단서(80% 하한)와 연혁 게이팅이 여기에 들어 있다.
// §165④3 사유가 있는 쪽은 순자산가치 단독 — 엔진과 같은 함수(U-14)
import { calcPostListingSideValue } from "@/lib/tax-engine/stock-transfer/stock-valuation-post-listing";
import { isSection165_4EraUnsupported } from "@/lib/tax-engine/stock-transfer/valuation-165-4-basis";
import { zeroFlooredSection165_4Inputs } from "@/lib/tax-engine/stock-transfer/valuation-165-4-basis";
import { UNLISTED_MESSAGES } from "@/lib/tax-engine/stock-transfer/unlisted-messages";
import {
  adaptFlatToPostListingDetail,
  buildPostListingFromDetail,
  resolveListingClosingAvg,
} from "@/lib/tax-engine/stock-transfer/post-listing-flat-adapter";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { isReversalCorpForm } from "@/lib/calc/stock-transfer-section94-4-form";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { STOCK } from "@/lib/tax-engine/legal-codes/stock";

interface PostListingFormulaPreviewProps {
  form: StockTransferFormData;
}

interface StageData {
  listingAvg: number;
  listingNI: number;
  listingNA: number;
  acqNI: number;
  acqNA: number;
  /** 0 하한(§56① 후단 준용)으로 바뀐 순손익가치 원값 — 바뀌지 않았으면 undefined */
  listingNIRaw?: number;
  acqNIRaw?: number;
  listingEval: number;
  acqEval: number;
  /** 단서(80% 하한) 적용 전 가중평균 — 하한 발동 시 산식을 두 줄로 보여주기 위해 필요 */
  listingWeightedRaw: number;
  acqWeightedRaw: number;
  listingFloorApplied: boolean;
  acqFloorApplied: boolean;
  ratio: number;
  perShareStdPrice: number;
  totalAcqPrice: number;
  shareCount: number;
  isHeavyRE: boolean;
  /** 2007.2.27. 이전 양도 — max 산식(가중치 없음) */
  isMaxModel: boolean;
  /** §165④3 사유로 순자산가치 단독인 쪽 */
  listingNaOnly: boolean;
  acqNaOnly: boolean;
}

/** 순자산가치 단독 줄 — 가중평균·80% 하한 대신 (소득세법 시행령 §165④3) */
function NetAssetOnlyRow({ netAsset, value }: { netAsset: number; value: number }) {
  return (
    <p>
      = 순자산가치 {netAsset.toLocaleString("ko-KR")} → <strong>{value.toLocaleString("ko-KR")}</strong>{" "}
      <span className="text-caption">(순자산가치 단독 — 소득세법 시행령 §165④3)</span>
    </p>
  );
}

/** 산식 앞 「원값 → 0」 줄 — 결과 카드(`PostListingDetailCard`, U-37)와 같은 표기 */
function NetIncomeZeroFloorNote({ raw, value }: { raw?: number; value: number }) {
  if (raw === undefined) return null;
  return (
    <p className="text-caption">
      순손익가치 {raw.toLocaleString("ko-KR")} → {value.toLocaleString("ko-KR")} ({STOCK.INH_DECREE_56_1_NET_INCOME_ZERO_FLOOR} 후단 준용)
    </p>
  );
}

function PlaceholderRow({ message }: { message: string }) {
  return (
    <p className="text-xs text-muted-foreground italic">{message}</p>
  );
}

/**
 * §165④1 **단서** 적용 줄. 하한이 걸리면 가중평균과 최종 평가액이 달라지므로,
 * 산식 한 줄만 보여주면 화면의 산수가 맞지 않는다(「50×3/5 + 200×2/5 = 160」).
 * ⇒ 단서 단계를 명시적으로 한 줄 더 쓴다.
 */
function Floor80Row({ netAsset, value }: { netAsset: number; value: number }) {
  return (
    <p className="text-violet-800 dark:text-violet-200">
      → 순자산가치 {netAsset.toLocaleString("ko-KR")} × 80% = <strong>{value.toLocaleString("ko-KR")}</strong>{" "}
      <span className="text-caption">
        (가중평균이 순자산가치의 80%에 미달 — 소득세법 시행령 §165④1 단서)
      </span>
    </p>
  );
}

export function PostListingFormulaPreview({ form }: PostListingFormulaPreviewProps) {
  const mode = form.unlistedDetailMode || "simple";
  // §165④1호 괄호(2:3) — 엔진과 같은 leaf
  const isHeavyRE = isReversalCorpForm(form);
  const shareCount = parseInt(form.shareCount || "0", 10);

  // 입력값 합성 (mode별)
  const data = useMemo<Partial<StageData>>(() => {
    let listingAvg: number;
    let listingNI: number;
    let listingNA: number;
    let acqNI: number;
    let acqNA: number;

    if (mode === "simple") {
      // ② 종가평균은 direct/daily 어느 쪽이든 파생 헬퍼가 정본이다 (adapter·validate와 동일 함수).
      listingAvg = resolveListingClosingAvg(form);
      listingNI = parseAmount(form.listingYearNetIncomePerShare);
      listingNA = parseAmount(form.listingYearNetAssetPerShare);
      acqNI = parseAmount(form.acquisitionYearNetIncomePerShare);
      acqNA = parseAmount(form.acquisitionYearNetAssetPerShare);
    } else {
      // 결산서 모드는 closing·상장연도 결산서가 늘 만들어진다 ⇒ ④ adaptFlatToApiBody와 같게 합성값 그대로(U-39).
      //   `합성값 || 간이 칸`이면 결손 법인의 1주당 순손익가치 0(§56① 후단 준용)이 store에 남은 간이 값으로 바뀐다.
      const detail = adaptFlatToPostListingDetail(form);
      const synth = buildPostListingFromDetail(detail);
      listingAvg = synth.listingDatePriceAvg1Month;
      listingNI = synth.listingYearNetIncomePerShare;
      listingNA = synth.listingYearNetAssetPerShare;
      if (mode === "full") {
        acqNI = synth.acquisitionYearNetIncomePerShare;
        acqNA = synth.acquisitionYearNetAssetPerShare;
      } else {
        acqNI = parseAmount(form.acquisitionYearNetIncomePerShare);
        acqNA = parseAmount(form.acquisitionYearNetAssetPerShare);
      }
    }

    // §165④3 사유가 있는 쪽은 순손익가치를 보지 않는다(엔진 `calcPostListingSideValue`)
    const listingReason = form.listingNetAssetOnlyReason || undefined;
    const acqReason = form.acquisitionNetAssetOnlyReason || undefined;

    // 단계별 활성화 — 단계별로 정의된 임계 부분 입력 시도.
    // 순손익은 「값이 양수인가」가 아니라 「입력되었는가」 — 결손 법인의 0도 산식에 들어간다(U-39).
    //   간이 칸은 입력 여부, 결산서는 주식수(1주당 산정의 분모) 입력 여부.
    const listingNiEntered =
      mode === "simple" ? !!form.listingYearNetIncomePerShare : parseAmount(form.niShareCountListing) > 0;
    const acqNiEntered =
      mode === "full" ? parseAmount(form.niShareCountAcq) > 0 : !!form.acquisitionYearNetIncomePerShare;
    const stage1Active = listingAvg > 0;
    const stage2Active = (listingNiEntered || !!listingReason) && listingNA > 0;
    const stage3Active = (acqNiEntered || !!acqReason) && acqNA > 0;

    // 양도일 미입력·형식오류면 연혁 게이팅 기준이 없다 → 프리뷰 미산출(임의 기준일 fallback 금지)
    // 2000.4.2. 이전 양도도 미산출 — 산식이 달라 계산하지 않는다(⑧·⑫ 차단)
    const td = form.transferDate ? new Date(form.transferDate) : undefined;
    const evalDate = td && !isNaN(td.getTime()) && !isSection165_4EraUnsupported(td) ? td : undefined;
    const listingSec =
      stage2Active && evalDate
        ? calcPostListingSideValue(listingNI, listingNA, listingReason, isHeavyRE, evalDate)
        : undefined;
    const acqSec =
      stage3Active && evalDate
        ? calcPostListingSideValue(acqNI, acqNA, acqReason, isHeavyRE, evalDate)
        : undefined;
    // 산식 변수값은 엔진과 같은 0 하한 후 값(U-37 결과 카드와 같게). 순자산은 위 게이트(> 0)라 하한이 걸리지 않는다.
    const listingNIFloored = evalDate
      ? zeroFlooredSection165_4Inputs(listingNI, listingNA, evalDate).netIncomeValue
      : listingNI;
    const acqNIFloored = evalDate ? zeroFlooredSection165_4Inputs(acqNI, acqNA, evalDate).netIncomeValue : acqNI;
    const listingEval = listingSec?.value ?? 0;
    const acqEval = acqSec?.value ?? 0;

    const stage4Active = stage1Active && stage2Active && stage3Active && listingEval > 0;
    const ratio = stage4Active ? acqEval / listingEval : 0;
    const perShareStdPrice = stage4Active ? Math.floor((listingAvg * acqEval) / listingEval) : 0; // 엔진과 같은 정수 분수식
    const totalAcqPrice = stage4Active && shareCount > 0 ? perShareStdPrice * shareCount : 0;

    return {
      listingAvg, listingNA, acqNA,
      listingNI: listingNIFloored,
      acqNI: acqNIFloored,
      listingNIRaw: listingNIFloored !== listingNI ? listingNI : undefined,
      acqNIRaw: acqNIFloored !== acqNI ? acqNI : undefined,
      listingEval, acqEval, ratio,
      listingWeightedRaw: Math.floor(listingSec?.weightedRaw ?? 0),
      acqWeightedRaw: Math.floor(acqSec?.weightedRaw ?? 0),
      listingFloorApplied: listingSec?.floorApplied ?? false,
      acqFloorApplied: acqSec?.floorApplied ?? false,
      perShareStdPrice, totalAcqPrice, shareCount, isHeavyRE,
      isMaxModel: (listingSec ?? acqSec)?.model === "max",
      listingNaOnly: !!listingReason,
      acqNaOnly: !!acqReason,
    };
  }, [form, mode, isHeavyRE, shareCount]);

  return (
    <div className="rounded-lg border border-violet-300 bg-violet-50 px-4 py-3 text-sm dark:bg-violet-950/40">
      <p className="font-semibold text-violet-800 mb-2 dark:text-violet-200">환산취득가 미리보기</p>

      <div className="space-y-2 text-violet-700 text-xs dark:text-violet-300">
        {/* [1] 종가 평균 */}
        <div>
          <p className="font-medium text-violet-800 dark:text-violet-200">[1] 종가 1개월 평균</p>
          {(data.listingAvg ?? 0) > 0 ? (
            <p>
              상장일 이후 1개월 종가평균 ={" "}
              <strong>{(data.listingAvg ?? 0).toLocaleString("ko-KR")}</strong>
            </p>
          ) : (
            <PlaceholderRow message="거래일별 종가 입력 시 평균이 표시됩니다" />
          )}
        </div>

        {/* [2] 상장연도 가중평균 */}
        <div>
          <p className="font-medium text-violet-800 dark:text-violet-200">[2] 상장연도 1주당 평가액</p>
          {(data.listingEval ?? 0) > 0 ? (
            <div className="space-y-0.5">
              {!data.listingNaOnly && (
                <NetIncomeZeroFloorNote raw={data.listingNIRaw} value={data.listingNI ?? 0} />
              )}
              {data.listingNaOnly ? (
                <NetAssetOnlyRow netAsset={data.listingNA ?? 0} value={data.listingEval ?? 0} />
              ) : data.isMaxModel ? (
                <p>
                  = 순손익가치 {(data.listingNI ?? 0).toLocaleString("ko-KR")}·순자산가치{" "}
                  {(data.listingNA ?? 0).toLocaleString("ko-KR")} 중 큰 금액 ={" "}
                  <strong>{(data.listingEval ?? 0).toLocaleString("ko-KR")}</strong>
                </p>
              ) : (
                <p>
                  = {(data.listingNI ?? 0).toLocaleString("ko-KR")}×{isHeavyRE ? "2/5" : "3/5"} +{" "}
                  {(data.listingNA ?? 0).toLocaleString("ko-KR")}×{isHeavyRE ? "3/5" : "2/5"} ={" "}
                  <strong>{(data.listingWeightedRaw ?? 0).toLocaleString("ko-KR")}</strong>
                </p>
              )}
              {data.listingFloorApplied && (
                <Floor80Row netAsset={data.listingNA ?? 0} value={data.listingEval ?? 0} />
              )}
            </div>
          ) : (
            <PlaceholderRow message="상장연도 결산서 입력 완료 시 1주당 가중평균이 표시됩니다" />
          )}
        </div>

        {/* [3] 취득연도 가중평균 */}
        <div>
          <p className="font-medium text-violet-800 dark:text-violet-200">[3] 취득연도 1주당 평가액</p>
          {(data.acqEval ?? 0) > 0 ? (
            <div className="space-y-0.5">
              {!data.acqNaOnly && <NetIncomeZeroFloorNote raw={data.acqNIRaw} value={data.acqNI ?? 0} />}
              {data.acqNaOnly ? (
                <NetAssetOnlyRow netAsset={data.acqNA ?? 0} value={data.acqEval ?? 0} />
              ) : data.isMaxModel ? (
                <p>
                  = 순손익가치 {(data.acqNI ?? 0).toLocaleString("ko-KR")}·순자산가치{" "}
                  {(data.acqNA ?? 0).toLocaleString("ko-KR")} 중 큰 금액 ={" "}
                  <strong>{(data.acqEval ?? 0).toLocaleString("ko-KR")}</strong>
                </p>
              ) : (
                <p>
                  = {(data.acqNI ?? 0).toLocaleString("ko-KR")}×{isHeavyRE ? "2/5" : "3/5"} +{" "}
                  {(data.acqNA ?? 0).toLocaleString("ko-KR")}×{isHeavyRE ? "3/5" : "2/5"} ={" "}
                  <strong>{(data.acqWeightedRaw ?? 0).toLocaleString("ko-KR")}</strong>
                </p>
              )}
              {data.acqFloorApplied && (
                <Floor80Row netAsset={data.acqNA ?? 0} value={data.acqEval ?? 0} />
              )}
            </div>
          ) : (
            <PlaceholderRow message="취득연도 결산서 입력 완료 시 환산비율이 표시됩니다" />
          )}
        </div>

        {/* [4] 환산비율 + 1주당 + 취득기준시가 합계 */}
        <div>
          <p className="font-medium text-violet-800 dark:text-violet-200">[4] 환산비율 → 1주당 취득기준시가 → 취득기준시가 합계</p>
          {(data.perShareStdPrice ?? 0) > 0 ? (
            <div className="space-y-0.5">
              <p>
                환산비율 ={" "}
                <Frac
                  top={(data.acqEval ?? 0).toLocaleString("ko-KR")}
                  bottom={(data.listingEval ?? 0).toLocaleString("ko-KR")}
                />{" "}
                ={" "}
                <strong>{(data.ratio ?? 0).toFixed(5)}</strong>
              </p>
              <p>
                1주당 취득기준시가 = 종가평균 {(data.listingAvg ?? 0).toLocaleString("ko-KR")} ×{" "}
                {(data.ratio ?? 0).toFixed(5)} ={" "}
                <strong>{(data.perShareStdPrice ?? 0).toLocaleString("ko-KR")}</strong>
              </p>
              {(data.shareCount ?? 0) > 0 && (
                <p className="text-violet-900 font-medium dark:text-violet-200">
                  {/* U-40 — 1주당 × 주식수는 개산공제 기준액이다. 환산취득가(§176의2②1호)는 위 안내 산식(양도가 기준) */}
                  취득 당시 기준시가 합계 (개산공제 기준 — {STOCK.ENFORCEMENT_DECREE_163_6_4_ESTIMATED_EXPENSE}) ={" "}
                  {(data.perShareStdPrice ?? 0).toLocaleString("ko-KR")} ×{" "}
                  {(data.shareCount ?? 0).toLocaleString("ko-KR")}주 ={" "}
                  <strong>{(data.totalAcqPrice ?? 0).toLocaleString("ko-KR")}</strong>
                </p>
              )}
            </div>
          ) : (
            <PlaceholderRow message="위 3단계 완료 시 1주당 취득기준시가가 표시됩니다" />
          )}
        </div>
      </div>

      {data.isMaxModel && (
        <p className="mt-2 text-micro text-violet-700 dark:text-violet-400">※ {UNLISTED_MESSAGES.MAX_MODEL_CAPTION}</p>
      )}

      {/* 80% 하한 미적용 안내 (D-12 강화) */}
      <div className="mt-3 pt-2 border-t border-violet-200 text-micro text-violet-700 dark:text-violet-400">
        ※ 환산「비율」자체에는 80% 하한을 적용하지 않습니다 — 하한은 분자·분모 <strong>각 평가액에 개별로</strong> 걸립니다 (§165④1 단서)
      </div>
    </div>
  );
}
