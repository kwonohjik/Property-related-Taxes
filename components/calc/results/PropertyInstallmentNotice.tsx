/**
 * 재산세 분납 안내 카드 (PropertyTaxResultView에서 분리 — RO2612 view-acq-prop-comp-07)
 *
 * - 주택: 지방세법 §115①3호 — 산출세액 20만원 초과 시 7월·9월에 1/2씩.
 * - 비주택(토지·건축물 등): 지방세법 §118 분할납부 — 납부세액 250만원 초과, 납부기한이 지난 날부터 3개월 이내.
 *   분할납부세액은 시행령 §116①(500만원 이하: 250만원 초과 금액 / 500만원 초과: 100분의 50 이하) —
 *   엔진이 그 기준으로 산정한 경우(`splitAmountRule` echo, RO2612 X-prop-inst)에만 금액을 싣는다.
 *   echo가 없는 비주택 이력은 종전 1/2 균등 금액이라 기준 문구만 그린다.
 * - `basis`가 없는 옛 이력은 종전(주택) 문구로 그린다.
 */
import type { InstallmentInfo } from "@/lib/tax-engine/types/property.types";
import { PROPERTY } from "@/lib/tax-engine/legal-codes";
import { PROPERTY_CONST } from "@/lib/tax-engine/legal-codes";

function formatKRW(amount: number): string {
  return amount.toLocaleString("ko-KR");
}

export function PropertyInstallmentNotice({ installment }: { installment: InstallmentInfo }) {
  if (installment.basis === "non_housing") {
    return (
      <section className="rounded-md bg-blue-50 border border-blue-200 p-4 space-y-2 dark:bg-blue-950/40">
        <h4 className="text-sm font-semibold text-blue-800 dark:text-blue-200">
          분할납부 안내 ({PROPERTY.INSTALLMENT_SPLIT})
        </h4>
        <p className="text-xs text-blue-700 dark:text-blue-300">
          재산세 납부세액이 250만원을 초과하여 납부할 세액의 일부를 납부기한이 지난 날부터 3개월 이내에 분할납부할 수 있습니다.
        </p>
        <p className="text-xs text-blue-700 dark:text-blue-300">
          분할납부세액: 납부할 세액이 500만원 이하이면 250만원을 초과하는 금액, 500만원을 초과하면 그 세액의 100분의 50 이하 ({PROPERTY.INSTALLMENT_SPLIT_AMOUNT})
        </p>
        {installment.splitAmountRule === "decree_116_1" && (
          <>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="rounded bg-white dark:bg-gray-900 border p-2 text-center">
                <div className="text-xs text-muted-foreground mb-1">재산세(본세) 납부기한까지 납부</div>
                <div className="font-semibold">{formatKRW(installment.firstPayment)}</div>
              </div>
              <div className="rounded bg-white dark:bg-gray-900 border p-2 text-center">
                <div className="text-xs text-muted-foreground mb-1">분할납부세액 (납부기한이 지난 날부터 3개월 이내)</div>
                <div className="font-semibold">{formatKRW(installment.secondPayment)}</div>
              </div>
            </div>
            <p className="text-xs text-blue-700 dark:text-blue-300">
              위 금액은 재산세 본세 기준입니다 — 함께 고지되는 지방교육세·재산세 도시지역분·소방분 지역자원시설세는 포함하지 않았습니다.
            </p>
            {installment.firstPayment + installment.secondPayment > PROPERTY_CONST.INSTALLMENT_SPLIT_UPPER_NON_HOUSE && (
              <p className="text-xs text-blue-700 dark:text-blue-300">
                납부할 세액이 500만원을 초과하므로 분할납부세액은 그 세액의 100분의 50 이하에서 정하며, 위 금액은 최대 금액입니다.
              </p>
            )}
          </>
        )}
      </section>
    );
  }
  return (
    <section className="rounded-md bg-blue-50 border border-blue-200 p-4 space-y-2 dark:bg-blue-950/40">
      <h4 className="text-sm font-semibold text-blue-800 dark:text-blue-200">
        분납 안내 ({PROPERTY.INSTALLMENT})
      </h4>
      <p className="text-xs text-blue-700 dark:text-blue-300">
        재산세 산출세액이 20만원을 초과하여 7월과 9월에 나누어 납부할 수 있습니다.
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
    </section>
  );
}
