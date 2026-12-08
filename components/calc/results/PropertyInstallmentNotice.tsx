/**
 * 재산세 분납 안내 카드 (PropertyTaxResultView에서 분리 — RO2612 view-acq-prop-comp-07)
 *
 * - 주택: 지방세법 §115①3호 — 산출세액 20만원 초과 시 7월·9월에 1/2씩 부과·징수.
 *   각 기분 재산세액(도시지역분 포함)이 그 연도 기준액을 넘으면(`housingSplitNotice` echo) §118 분할납부 안내를 덧붙인다 — 금액은 싣지 않는다.
 * - 비주택(토지·건축물 등): 지방세법 §118 분할납부 — 재산세액(본세 + §112 도시지역분)이 과세연도별 기준액을 초과, 납부기한이 지난 날부터
 *   기간 이내. 분할납부세액은 시행령 §116①. 기준액·구간·기간은 엔진 echo(`splitThreshold`·`splitUpper`·`splitPeriodText`)를 그대로 쓴다.
 *   엔진이 도시지역분 포함 기준으로 산정한 경우(`splitAmountRule` = "decree_116_1_incl_urban", RO2612 prop-118-installment)에만 금액을 싣는다.
 *   종전 "decree_116_1"(본세 기준)·echo 없는 비주택 이력은 금액이 새 기준과 달라 기준 문구만 그린다.
 * - `basis`가 없는 옛 이력은 종전(주택) 문구로 그린다.
 */
import type { InstallmentInfo } from "@/lib/tax-engine/types/property.types";
import { PROPERTY } from "@/lib/tax-engine/legal-codes";
import { ToneCard } from "@/components/calc/shared/ToneCard";

function formatKRW(amount: number): string {
  return amount.toLocaleString("ko-KR");
}

/** 기준액 echo → 법문 표기(「250만원」·「500만원」·「1천만원」) — echo 없는 옛 이력은 숫자를 싣지 않는다 */
function formatManWon(amount: number | undefined, fallback: string): string {
  if (amount === undefined) return fallback;
  return amount % 10_000_000 === 0 ? `${amount / 10_000_000}천만원` : `${(amount / 10_000).toLocaleString("ko-KR")}만원`;
}

export function PropertyInstallmentNotice({ installment }: { installment: InstallmentInfo }) {
  const threshold = formatManWon(installment.splitThreshold, "기준액");
  const upper = formatManWon(installment.splitUpper, "구간 경계액");
  const period = installment.splitPeriodText ?? "분할납부기간";

  if (installment.basis === "non_housing") {
    const withAmounts = installment.splitAmountRule === "decree_116_1_incl_urban";
    return (
      <ToneCard tone="sky" title={`분할납부 안내 (${PROPERTY.INSTALLMENT_SPLIT})`}>
        <p className="text-xs">
          재산세 납부세액(도시지역분 포함)이 {threshold}을 초과하여 납부할 세액의 일부를 납부기한이 지난 날부터 {period} 이내에 분할납부할 수 있습니다.
        </p>
        <p className="text-xs">
          분할납부세액: 납부할 세액이 {upper} 이하이면 {threshold}을 초과하는 금액, {upper}을 초과하면 그 세액의 100분의 50 이하 ({PROPERTY.INSTALLMENT_SPLIT_AMOUNT})
        </p>
        {withAmounts ? (
          <>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="rounded bg-white dark:bg-gray-900 border p-2 text-center">
                <div className="text-xs text-muted-foreground mb-1">재산세(도시지역분 포함) 납부기한까지 납부</div>
                <div className="font-semibold">{formatKRW(installment.firstPayment)}</div>
              </div>
              <div className="rounded bg-white dark:bg-gray-900 border p-2 text-center">
                <div className="text-xs text-muted-foreground mb-1">분할납부세액 (납부기한이 지난 날부터 {period} 이내)</div>
                <div className="font-semibold">{formatKRW(installment.secondPayment)}</div>
              </div>
            </div>
            <p className="text-xs">
              위 금액은 재산세 본세에 §112 도시지역분{installment.splitUrbanAreaTax ? `(${formatKRW(installment.splitUrbanAreaTax)}원)` : ""}을 합한 재산세액
              {installment.splitBase !== undefined ? `(${formatKRW(installment.splitBase)}원)` : ""} 기준입니다 ({PROPERTY.INSTALLMENT_SPLIT_RULING} 1.①).
            </p>
            {installment.splitUpper !== undefined && installment.splitBase !== undefined && installment.splitBase > installment.splitUpper && (
              <p className="text-xs">
                납부할 세액이 {upper}을 초과하므로 분할납부세액은 그 세액의 100분의 50 이하에서 정하며, 위 금액은 최대 금액입니다.
              </p>
            )}
          </>
        ) : (
          <p className="text-xs">
            이 이력은 종전 기준(재산세 본세만)으로 산정되어 금액을 싣지 않습니다 — 도시지역분을 포함한 재산세액이 기준액을 넘는지는 다시 계산해 확인하세요.
          </p>
        )}
        <p className="text-xs">
          지방교육세도 함께 분납 처리됩니다({PROPERTY.INSTALLMENT_SPLIT_RULING} 1.②) — 지방교육세 분할 금액은 관할 시·군·구 확인 필요.
        </p>
        {installment.fireServiceSplitNotice && (
          <p className="text-xs">
            소방분 지역자원시설세는 재산세를 분할납부하는 경우에 한해 분할납부가 준용됩니다({PROPERTY.INSTALLMENT_SPLIT_FIRE_SERVICE}) — 소방분 분할 금액은 관할 시·군·구 확인 필요.
          </p>
        )}
        <p className="text-xs">
          같은 시·군·구 안의 다른 재산세 물건과 합산해 기준액 초과 여부를 판정합니다 — 이 결과는 이 물건만 기준입니다.
        </p>
      </ToneCard>
    );
  }
  return (
    <ToneCard tone="sky" title={`분납 안내 (${PROPERTY.INSTALLMENT})`}>
      <p className="text-xs">
        재산세 산출세액이 20만원을 초과하여 7월과 9월에 2분의 1씩 나누어 부과·징수됩니다. 20만원 이하이면 조례로 정하는 바에 따라 7월에 한꺼번에 부과·징수할 수 있습니다.
      </p>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded bg-white dark:bg-gray-900 border p-2 text-center">
          <div className="text-xs text-muted-foreground mb-1">1차 (7월)</div>
          <div className="font-semibold">{formatKRW(installment.firstPayment)}</div>
        </div>
        <div className="rounded bg-white dark:bg-gray-900 border p-2 text-center">
          <div className="text-xs text-muted-foreground mb-1">2차 (9월)</div>
          <div className="font-semibold">{formatKRW(installment.secondPayment)}</div>
        </div>
      </div>
      {installment.housingSplitNotice && (
        <>
          <p className="text-xs">
            각 기분 재산세액(도시지역분 포함)이 {threshold}을 넘으면 납부기한이 지난 날부터 {period} 이내 분할납부할 수 있습니다(7월분·9월분 각각, {PROPERTY.INSTALLMENT_SPLIT}) — 판정 단위(기분별·연세액)는 관할 시·군·구 확인 필요.
          </p>
          <p className="text-xs">
            지방교육세도 함께 분납 처리됩니다({PROPERTY.INSTALLMENT_SPLIT_RULING} 1.②) — 지방교육세 분할 금액은 관할 시·군·구 확인 필요. 같은 시·군·구 안의 다른 재산세 물건과 합산해 판정합니다 — 이 결과는 이 물건만 기준입니다.
          </p>
        </>
      )}
    </ToneCard>
  );
}
