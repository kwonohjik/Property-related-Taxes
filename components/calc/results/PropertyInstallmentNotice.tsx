/**
 * 재산세 분납 안내 카드 (PropertyTaxResultView에서 분리 — RO2612 view-acq-prop-comp-07)
 *
 * - 주택: 지방세법 §115①3호 — 산출세액 20만원 초과 시 7월·9월에 1/2씩 부과·징수.
 *   각 기분 재산세액(도시지역분 포함)이 그 연도 기준액을 넘으면(`housingSplitNotice` echo) §118 분할납부 안내를 덧붙인다 — 금액은 싣지 않는다.
 * - 비주택(토지·건축물 등): 지방세법 §118 분할납부 — 재산세액(본세 + §112 도시지역분)이 과세연도별 기준액을 초과, 납부기한이 지난 날부터
 *   기간 이내. 분할납부세액은 시행령 §116①. 기준액·구간·기간은 엔진 echo(`splitThreshold`·`splitUpper`·`splitPeriodText`)를 그대로 쓴다.
 *   엔진이 도시지역분 포함 기준으로 산정한 경우(`splitAmountRule` = "decree_116_1_incl_urban", RO2612 prop-118-installment)에만 금액을 싣는다.
 *   종전 "decree_116_1"(본세 기준)·echo 없는 비주택 이력은 금액이 새 기준과 달라 기준 문구만 그린다.
 *   echo(`splitThreshold` 등)가 없는 옛 이력은 결과의 과세연도(`targetDate`)로 엔진 연혁 헬퍼(`resolveInstallmentSplitEra`)에서 기준 문구만 채운다(금액은 싣지 않음).
 * - 운영 예규 법118-1은 2019.6.1. 시행 제정본부터 있다 — 그 전 과세연도 결과는 예규 대신 지방세법 §112①을 근거로 표기한다.
 * - `basis`가 없는 옛 이력은 종전(주택) 문구로 그린다.
 * - 같은 시·군·구 합산 안내(운영예규 법118-1 1.① 「"동일 시ㆍ군ㆍ구"별로 납세자가 납부할 재산세의 세액」): 이 물건만으로는 기준액 이하인
 *   비주택(`hasNonHousingBelowThresholdNotice` — 엔진 echo가 있을 때만, 옛 이력은 안내 없음)은 금액 그리드 없는 카드 한 장,
 *   각 기분 재산세액이 기준액 이하인 §115 주택은 그 카드 안 한 줄(연 재산세액이 기준액을 넘으면 판정 단위에 따라 결론이 갈림을 밝힌다).
 *   합산 단위(납기별 고지서 기준인지)는 법령·예규에 명문이 없어 「확인 필요」. 화면·인쇄만(PDF 미출력).
 */
import type { InstallmentInfo } from "@/lib/tax-engine/types/property.types";
import { PROPERTY } from "@/lib/tax-engine/legal-codes";
import { PROPERTY_CONST } from "@/lib/tax-engine/legal-codes";
import { resolveInstallmentSplitEra } from "@/lib/tax-engine/property-tax-surtax";
import { ToneCard } from "@/components/calc/shared/ToneCard";

function formatKRW(amount: number): string {
  return amount.toLocaleString("ko-KR");
}

/** 기준액 echo → 법문 표기(「250만원」·「500만원」·「1천만원」) — echo 없는 옛 이력은 숫자를 싣지 않는다 */
function formatManWon(amount: number | undefined, fallback: string): string {
  if (amount === undefined) return fallback;
  return amount % 10_000_000 === 0 ? `${amount / 10_000_000}천만원` : `${(amount / 10_000).toLocaleString("ko-KR")}만원`;
}

/** 결과 `targetDate`(YYYY-MM-DD) → 과세연도. 읽지 못하면 undefined */
function parseTaxYear(targetDate: string | undefined): number | undefined {
  const year = Number.parseInt((targetDate ?? "").slice(0, 4), 10);
  return Number.isNaN(year) ? undefined : year;
}

/**
 * 이 물건만으로는 §118 기준액 이하인 비주택 — 같은 시·군·구 합산 안내 카드를 그릴지.
 * 엔진 echo(`splitThreshold`·`splitBase`)가 있을 때만(옛 이력의 firstPayment는 본세만일 수 있어 안내하지 않는다).
 * 결과 화면의 렌더 가드·인쇄 항목 가드가 이 술어를 함께 쓴다.
 */
export function hasNonHousingBelowThresholdNotice(installment: InstallmentInfo): boolean {
  return (
    installment.basis === "non_housing" &&
    !installment.eligible &&
    installment.splitThreshold !== undefined &&
    (installment.splitBase ?? 0) > 0
  );
}

const CO_OWNED_NOTE = "공유재산이면 이 금액은 물건 전체 기준입니다 — 공유자별 재산세액은 「공유 지분별 세액 안분」 표를 참고하세요.";
const AGGREGATION_UNIT_NOTE = "합산 단위(납기별 고지서 기준인지)는 관할 시·군·구 확인 필요.";

export function PropertyInstallmentNotice({
  installment,
  targetDate,
  coOwned = false,
}: {
  installment: InstallmentInfo;
  targetDate?: string;
  /** 공유 지분 안분 결과가 있는 결과 — 안내 금액이 물건 전체 기준임을 덧붙인다(지방세법 §107①1호 지분권자별 납세의무) */
  coOwned?: boolean;
}) {
  const taxYear = parseTaxYear(targetDate);
  // echo 없는 옛 이력 — 과세연도 연혁 헬퍼로 기준 문구만 채운다(금액은 새 기준과 다를 수 있어 싣지 않음)
  const legacyEra = installment.splitThreshold === undefined && taxYear !== undefined ? resolveInstallmentSplitEra(taxYear) : undefined;
  const eraUnverified = installment.splitThreshold === undefined && taxYear !== undefined && legacyEra === undefined;
  const threshold = formatManWon(installment.splitThreshold ?? legacyEra?.threshold, "기준액");
  const upper = formatManWon(installment.splitUpper ?? legacyEra?.splitUpper, "구간 경계액");
  const period = installment.splitPeriodText ?? legacyEra?.periodText ?? "분할납부기간";
  // 법118-1(2019.6.1. 제정) 시행 전 과세연도는 예규를 인용하지 않는다 — 도시지역분 포함의 근거는 §112①
  const rulingApplies = taxYear === undefined || taxYear >= PROPERTY_CONST.INSTALLMENT_RULING_FROM_YEAR;
  const urbanBasisCite = rulingApplies ? `${PROPERTY.INSTALLMENT_SPLIT_RULING} 1.①` : `${PROPERTY.URBAN_AREA_TAX}①`;
  const educationTaxCite = rulingApplies ? `(${PROPERTY.INSTALLMENT_SPLIT_RULING} 1.②)` : "";

  // 2019.6.1. 예규 제정 전 과세연도 — 같은 시·군·구 합산 판단 근거 미확인
  const aggregationEraNote = rulingApplies
    ? ""
    : ` ${PROPERTY.INSTALLMENT_SPLIT_RULING}(2019.6.1. 시행) 전 과세연도의 같은 시·군·구 합산 판단 근거는 확인 필요.`;

  if (hasNonHousingBelowThresholdNotice(installment)) {
    // 비대상 전용 — 분할 금액·구간 문구·종전 기준 문구로 새지 않도록 eligible 카드와 분리된 return
    return (
      <ToneCard tone="sky" title={`분할납부 안내 (${PROPERTY.INSTALLMENT_SPLIT})`}>
        <p className="text-xs">
          이 물건의 재산세액(도시지역분 포함) {formatKRW(installment.splitBase ?? 0)}원은 {threshold} 이하라 이 물건만으로는 분할납부 대상이 아닙니다.
          {coOwned ? ` ${CO_OWNED_NOTE}` : ""}
        </p>
        <p className="text-xs">
          같은 시·군·구 안의 다른 재산세 물건과 합산해 납세자가 납부할 재산세의 세액(도시지역분 포함, {urbanBasisCite})이 {threshold}을 초과하면 납부할 세액의 일부를 납부기한이 지난 날부터 {period} 이내에 분할납부할 수 있습니다. {AGGREGATION_UNIT_NOTE}
          {aggregationEraNote}
        </p>
      </ToneCard>
    );
  }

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
              {installment.splitBase !== undefined ? `(${formatKRW(installment.splitBase)}원)` : ""} 기준입니다 ({urbanBasisCite}).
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
        {eraUnverified && (
          <p className="text-xs">과세연도({taxYear}년) 기준은 확인하지 못했습니다 — 과세연도 기준 확인 필요.</p>
        )}
        <p className="text-xs">
          지방교육세도 함께 분납 처리됩니다{educationTaxCite} — 지방교육세 분할 금액은 관할 시·군·구 확인 필요.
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
            지방교육세도 함께 분납 처리됩니다{educationTaxCite} — 지방교육세 분할 금액은 관할 시·군·구 확인 필요. 같은 시·군·구 안의 다른 재산세 물건과 합산해 판정합니다 — 이 결과는 이 물건만 기준입니다.
          </p>
          {installment.fireServiceSplitNotice && (
            <p className="text-xs">
              소방분 지역자원시설세는 재산세를 분할납부하는 경우에 한해 분할납부가 준용됩니다({PROPERTY.INSTALLMENT_SPLIT_FIRE_SERVICE}) — 소방분 분할 금액은 관할 시·군·구 확인 필요.
            </p>
          )}
        </>
      )}
      {!installment.housingSplitNotice && installment.splitThreshold !== undefined && installment.splitBase !== undefined && (
        <p className="text-xs">
          {installment.splitBase > installment.splitThreshold
            ? `이 물건의 연 재산세액(도시지역분 포함) ${formatKRW(installment.splitBase)}원은 ${threshold}을 넘지만 각 기분(7월분·9월분) 재산세액은 ${threshold} 이하입니다 — 연세액으로 판정하면 이 물건만으로도, 기분별로 판정하면 같은 시·군·구 안의 다른 재산세 물건과 합산해 ${threshold}을 초과할 때`
            : `이 물건의 연 재산세액(도시지역분 포함) ${formatKRW(installment.splitBase)}원은 ${threshold} 이하라 이 물건만으로는 분할납부 대상이 아닙니다 — 같은 시·군·구 안의 다른 재산세 물건과 합산한 재산세액이 ${threshold}을 초과하면`}{" "}
          납부기한이 지난 날부터 {period} 이내에 분할납부할 수 있습니다({PROPERTY.INSTALLMENT_SPLIT}). 판정 단위(기분별·연세액)와 {AGGREGATION_UNIT_NOTE}
          {coOwned ? ` ${CO_OWNED_NOTE}` : ""}
          {aggregationEraNote}
        </p>
      )}
    </ToneCard>
  );
}
