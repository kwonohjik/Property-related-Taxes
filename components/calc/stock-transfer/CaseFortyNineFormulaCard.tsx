"use client";

/**
 * CaseFortyNineFormulaCard — 사례 49 산식 풀어쓰기 카드.
 *
 * [DM-3] 결과 카드에서 사용자가 환산취득가 산출 과정을 단계별로 추적할 수 있도록
 *  양도기준시가 → 취득기준시가 → 환산취득가 → 개산공제 4 섹션으로 한국어 풀어쓰기.
 *
 * 정책: feedback_result_view_korean_formula — 변수 약어 금지, 법령 인용 포함.
 *
 * 활성 조건: result.acqFaceValueOnly === true (Step4에서 prop 전달).
 */

import { LawArticleModal } from "@/components/ui/law-article-modal";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { netAssetOnlyCitationLabel } from "@/lib/tax-engine/stock-transfer/net-asset-only-basis";
import { UNLISTED_MESSAGES } from "@/lib/tax-engine/stock-transfer/unlisted-messages";

interface CaseFortyNineFormulaCardProps {
  transferPrice: number;
  acqFaceValuePerShare: number;
  shareCount: number;
  /** §165④1 가중평균 입력값 */
  niPerShare: number;
  naPerShare: number;
  isHeavyRE: boolean;
  /** 2007.2.27. 이전 양도 — max 산식(가중치 없음). `valuationDetail.section165_4Model` echo */
  isMaxModel: boolean;
  isNetAssetOnly: boolean;
  /** 순자산 단독 근거 echo (`valuationDetail.netAssetOnlyReason`) — 표기 라벨용 */
  netAssetOnlyReason?: string;
  /** engine result */
  weighted: number;
  transferStdPriceAfterFloor: number;
  floor80Applied: boolean;
  acquisitionStdPriceTotal: number;
  acquisitionPrice: number;  // 환산취득가
  /** §163⑥4 개산공제 echo(`result.estimatedDeduction`) — 단서가 발동해도 개산공제 산식 값 그대로 */
  estimatedDeduction: number;
  /** §97②2호 단서 발동 여부(`result.swapApplied`) */
  swapApplied: boolean;
  /** 단서 발동 시 필요경비로 한 실제 필요경비(`result.expenses`) */
  directExpenses: number;
}

export function CaseFortyNineFormulaCard({
  transferPrice,
  acqFaceValuePerShare,
  shareCount,
  niPerShare,
  naPerShare,
  isHeavyRE,
  isMaxModel,
  isNetAssetOnly,
  netAssetOnlyReason,
  weighted,
  transferStdPriceAfterFloor,
  floor80Applied,
  acquisitionStdPriceTotal,
  acquisitionPrice,
  estimatedDeduction,
  swapApplied,
  directExpenses,
}: CaseFortyNineFormulaCardProps) {
  const niWeight = isHeavyRE ? 2 : 3;
  const naWeight = isHeavyRE ? 3 : 2;
  const floor80Value = Math.floor(naPerShare * 0.8);

  return (
    <div
      data-testid="case49-formula-card"
      className="rounded-lg border border-fuchsia-200 bg-fuchsia-50/60 p-4 space-y-4 text-sm dark:bg-fuchsia-950/40"
    >
      <p className="font-semibold text-fuchsia-900 dark:text-fuchsia-200">
        사례 49 산식 풀어쓰기 (<LawArticleModal legalBasis="소득세법 §99 ① 4호" label="§99①4 후단" /> + <LawArticleModal legalBasis="소득세법 시행령 §165 ④" label="§165④" /> 혼합)
      </p>

      {/* 양도기준시가 */}
      <section className="space-y-1">
        <p className="font-semibold text-fuchsia-800 dark:text-fuchsia-200">① 양도기준시가 (<LawArticleModal legalBasis="소득세법 시행령 §165 ④ 1호" label="§165④1" />)</p>
        {isNetAssetOnly ? (
          <p className="text-fuchsia-700 dark:text-fuchsia-300">
            순자산가치 단독 평가 ({netAssetOnlyCitationLabel(netAssetOnlyReason)}) = 1주당 순자산가치 ={" "}
            <strong>{naPerShare.toLocaleString("ko-KR")}</strong>
          </p>
        ) : isMaxModel ? (
          <>
            <p className="text-fuchsia-700 dark:text-fuchsia-300">
              양도기준시가 = 순손익가치 {niPerShare.toLocaleString("ko-KR")}·순자산가치 {naPerShare.toLocaleString("ko-KR")} 중 큰 금액 ={" "}
              <strong>{transferStdPriceAfterFloor.toLocaleString("ko-KR")}</strong>
            </p>
            <p className="text-caption text-fuchsia-700 dark:text-fuchsia-300">({UNLISTED_MESSAGES.MAX_MODEL_CAPTION})</p>
          </>
        ) : (
          <>
            <p className="text-fuchsia-700 dark:text-fuchsia-300">
              가중평균 ={" "}
              <Frac
                top={`1주당 순손익가치 × ${niWeight} + 1주당 순자산가치 × ${naWeight}`}
                bottom="5"
              />
            </p>
            <p className="text-fuchsia-700 dark:text-fuchsia-300">
              ={" "}
              <Frac
                top={`${niPerShare.toLocaleString("ko-KR")} × ${niWeight} + ${naPerShare.toLocaleString("ko-KR")} × ${naWeight}`}
                bottom="5"
              />{" "}
              = <strong>{weighted.toLocaleString("ko-KR")}</strong>
            </p>
            {floor80Applied && (
              <p className="text-rose-700 dark:text-rose-300">
                ※ 80% 하한 발동 (§165④1 단서): 1주당 순자산가치 × 80% ={" "}
                {naPerShare.toLocaleString("ko-KR")} × 80% = <strong>{floor80Value.toLocaleString("ko-KR")}</strong>
                {" "}→ 양도기준시가 = <strong>{transferStdPriceAfterFloor.toLocaleString("ko-KR")}</strong>
              </p>
            )}
            {!floor80Applied && (
              <p className="text-emerald-700 dark:text-emerald-300">
                양도기준시가 = <strong>{transferStdPriceAfterFloor.toLocaleString("ko-KR")}</strong>{" "}
                (80% 하한 미발동)
              </p>
            )}
          </>
        )}
      </section>

      {/* 취득기준시가 */}
      <section className="space-y-1">
        <p className="font-semibold text-fuchsia-800 dark:text-fuchsia-200">
          ② 취득기준시가 (<LawArticleModal legalBasis="소득세법 §99 ① 4호" label="§99①4 후단" /> — 장부분실 액면가)
        </p>
        <p className="text-fuchsia-700 dark:text-fuchsia-300">
          = 1주당 액면가 × 주식수 = {acqFaceValuePerShare.toLocaleString("ko-KR")} ×{" "}
          {shareCount.toLocaleString("ko-KR")}주 ={" "}
          <strong>{acquisitionStdPriceTotal.toLocaleString("ko-KR")}</strong>
        </p>
      </section>

      {/* 환산취득가 */}
      <section className="space-y-1">
        <p className="font-semibold text-fuchsia-800 dark:text-fuchsia-200">
          ③ 환산취득가 (<LawArticleModal legalBasis="소득세법 §99 ① 4호" label="§99①4" /> 후단 + <LawArticleModal legalBasis="소득세법 시행령 §165 ④" label="§165④" /> 혼합)
        </p>
        <p className="text-fuchsia-700 dark:text-fuchsia-300">
          = 양도가 × <Frac top="1주당 액면가" bottom="양도기준시가" />
        </p>
        <p className="text-fuchsia-700 dark:text-fuchsia-300">
          = {transferPrice.toLocaleString("ko-KR")} ×{" "}
          <Frac
            top={acqFaceValuePerShare.toLocaleString("ko-KR")}
            bottom={transferStdPriceAfterFloor.toLocaleString("ko-KR")}
          />{" "}
          ={" "}
          <strong className="text-fuchsia-900 dark:text-fuchsia-200">{acquisitionPrice.toLocaleString("ko-KR")}</strong>
        </p>
      </section>

      {/* 개산공제 */}
      <section className="space-y-1">
        <p className="font-semibold text-fuchsia-800 dark:text-fuchsia-200">
          ④ 개산공제 (<LawArticleModal legalBasis="소득세법 시행령 §163 ⑥ 4호" label="§163⑥4" /> — 1% 자동 적용)
        </p>
        <p className="text-fuchsia-700 dark:text-fuchsia-300">
          = 취득기준시가 × 1% = {acquisitionStdPriceTotal.toLocaleString("ko-KR")} × 1% ={" "}
          <strong>{estimatedDeduction.toLocaleString("ko-KR")}</strong>
        </p>
        {swapApplied && (
          <p data-testid="case49-swap-note" className="text-rose-700 dark:text-rose-300">
            ※ §97②2호 단서 — (③ 환산취득가 + ④ 개산공제)보다 실제 필요경비{" "}
            <strong>{directExpenses.toLocaleString("ko-KR")}</strong>가 커서 그 금액을 필요경비로 합니다. ③·④는 양도차익에서 빼지 않습니다.
          </p>
        )}
      </section>
    </div>
  );
}
