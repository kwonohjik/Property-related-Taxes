"use client";

/**
 * §97의2① 이월과세 — 시나리오 A/B 비교 카드
 *
 * 「왜 이 세액인가」를 결과 계층이 스스로 설명하게 한다. 시나리오 B가 채택되면 엔진 입력의
 * `acquisitionCause`가 `"purchase"`로 되돌아가기 때문에, 이 카드가 없으면 **비교가 있었다는
 * 사실 자체가 결과에서 사라진다**.
 *
 * ⚠️ 나란히 놓는 두 세액은 **이 종목의 세액이 아니라 전체(그룹 합산) 결정세액**이다.
 * 소득세법 §97의2②3호가 견주는 대상이 「양도소득 **결정세액**」(§92 계산순서를 거친
 * 과세기간 단위 개념)이기 때문이다 — 종목 세액을 보여 주면 사용자가 차액을 검산할 수 없다.
 *
 * ## variant (계획서 foreign-stock-carryover-97-2 Q-11)
 * - `domestic`(기본) — 종전 출력 **불변**.
 * - `foreign` — 국외주식(§94①3호다목). §104②가 12호를 열거하지 않아 이월과세는 **필요경비만** 바꾼다 —
 *   「세율 보유기간도 증여자 취득일부터」 문장을 쓰지 않고, 취득가액은 1주당이 아니라 **원화 환산 총액**
 *   (증여자 취득일 환율)으로 보인다. 숫자 끝 「원」 표기를 쓰지 않는다(국외 결과 카드 규칙).
 * - `facility` — 회원권(§94①4호 나목). 보유기간별 세율이 없어 「세율 보유기간」 문장을 쓰지 않고, 1건 총액으로 보인다.
 */

import type { CarryoverUnitDetail, StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { ForeignCarryoverDetail } from "@/lib/tax-engine/stock-transfer/types/foreign-stock.types";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { fmtRate } from "@/components/calc/foreign/fx-formula";
import { afterOneYearSalesText } from "@/lib/tax-engine/stock-transfer/stock-transfer-carryover-echo";
import { STOCK_FACILITY_RIGHT } from "@/lib/tax-engine/legal-codes/stock-facility-right";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { LawArticleModal } from "@/components/ui/law-article-modal";

export type CarryoverCardVariant = "domestic" | "foreign" | "facility";

/** 대상 자산이 아니어서 배제한 사유 코드 → 문구. 이 사유는 두 세액을 견주지 않았다 */
const EXCLUSION_REASON_TEXT: Record<
  NonNullable<NonNullable<StockTransferResult["carryoverDetail"]>["exclusionReason"]>,
  string
> = {
  not_eligible_asset: "§94② 제4호(기타자산) 주식은 §97의2① 대상 자산이 아닙니다",
};

const wonSuffix = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const plain = (n: number) => n.toLocaleString("ko-KR");

/** 금액 셀 — 천·백만 콤마 세로 정렬(금액 칼럼 규칙) */
function Amount({
  value,
  strong,
  fmt,
}: {
  value: number;
  strong?: boolean;
  fmt: (n: number) => string;
}) {
  return (
    <td
      className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
        strong ? "font-semibold" : ""
      }`}
    >
      {fmt(value)}
    </td>
  );
}

/** JSON 왕복 뒤에는 문자열이다 — Date·ISO 문자열 모두 받는다 */
const ymd = (d: Date | string | undefined) =>
  d === undefined ? undefined : d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);

type Figures = NonNullable<NonNullable<StockTransferResult["carryoverDetail"]>["figures"]>;

const ratesText = (rates: number[]) =>
  rates.length === 0 ? "—" : rates.map((r) => `${Number((r * 100).toFixed(1))}%`).join(" · ");

/** 적용 / 미적용 비교표 — 종목 1건 또는 증여 건 1건 */
function ComparisonTable({
  applied,
  fmt,
  priceRow,
  donorCapex,
  giftTax,
  otherGiftTax = 0,
  figures,
  appliedTotalTax,
  excludedTotalTax,
}: {
  applied: boolean;
  fmt: (n: number) => string;
  priceRow: { label: string; note?: string; applied: number; excluded: number } | false | undefined;
  /** 적용했을 때 필요경비에 드는 금액 — 배제돼도 적용 열의 세액을 설명한다 */
  donorCapex: number;
  giftTax: number;
  /** 이 건을 적용해 다른 증여 건의 산입액이 바뀐 금액(이동평균) */
  otherGiftTax?: number;
  figures?: Figures;
  appliedTotalTax: number;
  excludedTotalTax: number;
}) {
  const diff = appliedTotalTax - excludedTotalTax;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-violet-200 text-violet-700 dark:text-violet-300">
              <th className="px-3 py-2 text-left font-semibold">구분</th>
              <th className="px-3 py-2 text-right font-semibold">적용(①){applied && " ← 채택"}</th>
              <th className="px-3 py-2 text-right font-semibold">미적용{!applied && " ← 채택"}</th>
            </tr>
          </thead>
          <tbody className="text-slate-700 dark:text-slate-300">
            {priceRow && (
              <tr className="border-b border-violet-100">
                <td className="px-3 py-2">
                  {priceRow.label}
                  {priceRow.note && (
                    <span className="block text-caption text-violet-700 dark:text-violet-400">{priceRow.note}</span>
                  )}
                </td>
                <Amount value={priceRow.applied} fmt={fmt} />
                <Amount value={priceRow.excluded} fmt={fmt} />
              </tr>
            )}
            {donorCapex > 0 && (
              <tr className="border-b border-violet-100">
                <td className="px-3 py-2">증여자 자본적지출 산입 (①2호)</td>
                <Amount value={donorCapex} fmt={fmt} />
                <Amount value={0} fmt={fmt} />
              </tr>
            )}
            {giftTax > 0 && (
              <tr className="border-b border-violet-100">
                <td className="px-3 py-2">증여세 상당액 산입 (①3호)</td>
                <Amount value={giftTax} fmt={fmt} />
                <Amount value={0} fmt={fmt} />
              </tr>
            )}
            {otherGiftTax !== 0 && (
              <tr className="border-b border-violet-100">
                <td className="px-3 py-2">
                  {otherGiftTax < 0
                    ? "다른 증여 건의 증여세 상당액 한도가 줄어듦 (①3호)"
                    : "다른 증여 건의 한도가 늘어 더 산입한 증여세 상당액 (①3호)"}
                </td>
                <Amount value={otherGiftTax} fmt={fmt} />
                <Amount value={0} fmt={fmt} />
              </tr>
            )}
            {figures && (
              <tr className="border-b border-violet-100" data-testid="carryover-rate-row">
                <td className="px-3 py-2">적용세율</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {ratesText(figures.applied.rates)}
                </td>
                <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {ratesText(figures.excluded.rates)}
                </td>
              </tr>
            )}
            <tr className="bg-violet-100/60 dark:bg-violet-900/40">
              <td className="px-3 py-2 font-semibold">
                전체 결정세액 <span className="font-normal">(비교 기준)</span>
              </td>
              <Amount value={appliedTotalTax} strong={applied} fmt={fmt} />
              <Amount value={excludedTotalTax} strong={!applied} fmt={fmt} />
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-caption text-violet-700 dark:text-violet-300">
        {diff === 0
          ? "두 결정세액이 같습니다 — §97의2②3호는 「적은 경우」에만 배제하므로 적용을 유지합니다."
          : diff > 0
            ? `적용 시 결정세액이 ${fmt(diff)} 많아 배제 사유(§97의2②3호)에 해당하지 않습니다.`
            : `적용 시 결정세액이 ${fmt(-diff)} 적어 §97의2②3호로 배제했습니다.`}
      </p>
    </>
  );
}

/**
 * 건별 표의 증여세 상당액 — 그 건의 산입액과, 평균단가가 바뀌어 다른 건의 산입액이 움직인 금액을 가른다.
 * 한도 값이 없는 옛 저장 결과는 둘을 가를 수 없어 종전 값(켰을 때와 껐을 때의 차이)을 그대로 쓴다.
 */
function unitGiftTax(u: CarryoverUnitDetail, units: CarryoverUnitDetail[]) {
  const total = u.figures.applied.giftTax;
  if (!units.some((x) => x.giftTaxCap)) return { giftTax: Math.max(0, total), otherGiftTax: Math.min(0, total) };
  const giftTax = u.giftTaxCap?.included ?? 0;
  return { giftTax, otherGiftTax: total - giftTax };
}

/** 공통 필요경비를 나눈 기준 — 「확인 필요」 문구 */
const APPORTION_BASIS_TEXT = {
  sale: "양도가액 비율로 나눴습니다",
  shares: "양도 주식수 비율로 나눴습니다",
  shares_and_sale: "의제취득일 전 매수 건의 몫은 양도 주식수 비율로, 증여 건의 몫은 양도가액 비율로 나눴습니다",
} as const;

/** 증여 건 하나의 증여세 상당액 한도 산식 — 한도에 걸렸거나 나누는 기준이 결과를 바꿀 수 있을 때만 */
function GiftTaxCapFormula({ unit }: { unit: CarryoverUnitDetail }) {
  const c = unit.giftTaxCap;
  if (!c || (c.apportioned <= c.cap && !c.apportionUnconfirmed)) return null;
  const applied = unit.outcome === "applied";
  const rest = c.saleAmount - c.acquisitionAmount - c.donorCapex - c.commonExpense;
  const formula =
    `증여세 상당액 한도 = 양도가액 ${plain(c.saleAmount)}` +
    ` − ${c.averageCost ? "취득가액(이동평균 단가)" : "취득가액"} ${plain(c.acquisitionAmount)}` +
    (c.donorCapex > 0 ? ` − 증여자 자본적지출 ${plain(c.donorCapex)}` : "") +
    (c.commonExpense > 0 ? ` − 나눈 공통 필요경비 ${plain(c.commonExpense)}` : "") +
    ` = ${plain(rest)}` +
    (rest < 0 ? " (0보다 작으므로 한도는 0)" : "");
  return (
    <div className="space-y-0.5 text-caption text-violet-700 dark:text-violet-300" data-testid="carryover-gift-tax-cap">
      <p className="font-mono tabular-nums">
        <FormulaText value={formula} />
      </p>
      <p>
        {c.cap === 0
          ? applied
            ? "양도차익이 없어 증여세 상당액을 필요경비에 넣지 않았습니다."
            : "이월과세를 적용해도 양도차익이 없어 증여세 상당액을 필요경비에 넣지 않습니다."
          : applied
            ? `증여 건의 증여세 상당액 ${wonSuffix(c.apportioned)} 중 ${wonSuffix(c.included)}을 필요경비에 넣었습니다.`
            : `이월과세를 적용하면 증여 건의 증여세 상당액 ${wonSuffix(c.apportioned)} 중 ${wonSuffix(c.included)}을 필요경비에 넣습니다.`}
      </p>
    </div>
  );
}

export function StockCarryoverComparisonCard({
  detail,
  variant = "domestic",
  foreignCarryover,
  itemLabel,
  comparisonPerformed,
  hideGiftTaxCapNote = false,
}: {
  detail: NonNullable<StockTransferResult["carryoverDetail"]>;
  /** `foreign` — 국외주식 변형(위 머리말) */
  variant?: CarryoverCardVariant;
  /** 국외 전용 echo — 취득가액 원화 환산 A/B · 증여자 취득일 환율 */
  foreignCarryover?: ForeignCarryoverDetail;
  /** 다건 결과에서 어느 종목의 카드인지 (예: 「종목 2 (§94①3 다목 …)」) */
  itemLabel?: string;
  /**
   * 비교를 **실제로 수행했는지**. 엔진은 게이트에서 탈락한 선언 종목도 `outcome:"excluded"` + 두 세액 0으로
   * 보낸다 — 0원 비교표를 그리지 않으려면 호출부가 `carryoverComparison` 유무로 알려야 한다.
   * 미지정이면 두 세액 중 하나라도 0보다 큰지로 판정한다(국내 종전 규칙).
   */
  comparisonPerformed?: boolean;
  /** 공통 필요경비 카드(`StockCommonExpenseSplitCard`)가 한도의 「확인 필요」까지 함께 알린다 */
  hideGiftTaxCapNote?: boolean;
}) {
  const foreign = variant === "foreign";
  const facility = variant === "facility";
  const fmt = foreign || facility ? plain : wonSuffix;
  const applied = detail.outcome === "applied";
  const ineligibleText = detail.exclusionReason && EXCLUSION_REASON_TEXT[detail.exclusionReason];
  const hasComparison =
    !ineligibleText && (comparisonPerformed ?? (detail.appliedTotalTax > 0 || detail.excludedTotalTax > 0));
  /** 증여 건이 둘 이상이면 건마다 적용 여부가 다르다 — 표도 건마다 그린다 */
  const multiUnits = !ineligibleText && detail.units && detail.units.length >= 2 ? detail.units : undefined;
  // 옛 결과에는 이 값이 없다 — 명시적으로 거짓일 때만 「승계」 문장을 바꾼다
  const notInherited = applied && detail.priceInherited === false;
  // 취득시점 장부분실이면 취득가액이 평가액이 아니라 환산취득가액이다
  const estimated = detail.acquisitionEstimated === true;
  const fc = foreignCarryover;
  const donorDate = ymd(fc?.donorAcquisitionDate);
  // 정해진 쪽이 혼합이면 공통 필요경비 카드가 알린다 — 여기서는 견주기만 한 세액이 혼합인 경우를 알린다
  const comparedBasis = hideGiftTaxCapNote
    ? undefined
    : [detail.figures, ...(detail.units ?? []).map((u) => u.figures)].find((f) => f?.commonExpenseBasis)?.commonExpenseBasis;
  const unconfirmedCap = detail.units?.find((u) => u.giftTaxCap?.apportionUnconfirmed)?.giftTaxCap;

  return (
    <ToneCard
      tone="violet"
      title={`${itemLabel ? `${itemLabel} · ` : ""}§97의2① 이월과세 — 적용 / 미적용 비교`}
      titleExtra={
        <LawArticleModal
          legalBasis="소득세법 제97조의2"
          label="§97의2"
          className="px-2 py-0.5 rounded-full border text-micro bg-violet-100 text-violet-700 border-violet-200 font-medium"
        />
      }
      bodyClassName="space-y-3"
    >
      <p className="text-xs text-violet-800 dark:text-violet-200">
        {ineligibleText ? (
          <strong>{ineligibleText}</strong>
        ) : multiUnits ? (
          <>
            <strong>
              증여 건 {multiUnits.length}건 중 {multiUnits.filter((u) => u.outcome === "applied").length}건에 이월과세를
              적용했습니다.
            </strong>{" "}
            적용한 건은 세율 보유기간을 증여자 취득일부터 계산하고(§104②2호), 적용하지 않은 건은 증여받은 날의 평가액과
            증여받은 날로 계산합니다.
          </>
        ) : notInherited ? (
          <>
            <strong>이월과세를 적용</strong>했습니다. 증여자 취득가액이 입력되지 않아 취득가액은{" "}
            {estimated ? "환산취득가액" : "증여받은 날의 평가액"}으로 계산했{facility ? "습니다." : "고, 세율 보유기간은 증여자 취득일부터 계산합니다(§104②2호)."}
          </>
        ) : foreign ? (
          applied ? (
            <>
              <strong>이월과세를 적용</strong>했습니다. 취득가액을 증여자가 취득할 당시의 금액(증여자 취득일
              기준환율로 환산)으로 승계하고, 증여자 자본적지출과 증여세 상당액을 필요경비에 산입합니다.
            </>
          ) : hasComparison ? (
            <>
              <strong>이월과세를 적용하지 않았습니다.</strong> 적용했을 때의 결정세액이 더 적어 §97의2②3호로
              배제되었습니다. 취득가액은 증여받은 날의 평가액입니다.
            </>
          ) : (
            <>
              <strong>이월과세를 적용하지 않았습니다.</strong> §97의2① 요건(증여받은 날과 양도일의 기간·증여자와의
              관계·입력 값 등)을 충족하지 않아 적용 여부를 비교하지 않았습니다. 취득가액은 증여받은 날의
              평가액입니다.
            </>
          )
        ) : facility ? (
          applied ? (
            <>
              <strong>이월과세를 적용</strong>했습니다. 취득가액을 증여자가 취득할 당시의 금액으로 계산합니다.
            </>
          ) : (
            <>
              <strong>이월과세를 적용하지 않았습니다.</strong> 적용했을 때의 결정세액이 더 적어 §97의2②3호로
              배제되었습니다. 취득가액은 증여받은 날의 평가액입니다.
            </>
          )
        ) : applied ? (
          <>
            <strong>이월과세를 적용</strong>했습니다. 취득가액을 증여자가 취득할 당시의 금액으로
            승계하고, 세율 보유기간도 증여자 취득일부터 계산합니다(§104②2호).
          </>
        ) : (
          <>
            <strong>이월과세를 적용하지 않았습니다.</strong> 적용했을 때의 결정세액이 더 적어
            §97의2②3호로 배제되었거나, §97의2① 요건을 충족하지 않습니다. 취득가액은{" "}
            {estimated ? "환산취득가액" : "증여 당시 평가액"}이고 세율 보유기간도 증여받은 날부터 계산합니다.
          </>
        )}
      </p>
      {detail.afterOneYearSales && (
        <p className="text-xs text-violet-800 dark:text-violet-200" data-testid="carryover-after-one-year">
          {afterOneYearSalesText(detail.afterOneYearSales)}
        </p>
      )}

      {hasComparison && !multiUnits && (
        <ComparisonTable
          applied={applied}
          fmt={fmt}
          appliedTotalTax={detail.appliedTotalTax}
          excludedTotalTax={detail.excludedTotalTax}
          // 옛 결과에는 비교값이 없다 — 그때는 채택한 계산에 든 금액만 안다
          donorCapex={detail.figures ? detail.figures.applied.donorCapex : detail.donorCapexIncluded}
          giftTax={detail.figures ? detail.figures.applied.giftTax : detail.giftTaxIncluded}
          figures={detail.figures}
          priceRow={
            foreign
              ? fc?.donorAcquisitionPriceKrw !== undefined &&
                fc.giftDateAcquisitionPriceKrw !== undefined && {
                  label: "취득가액 (원화 환산)",
                  note:
                    donorDate && fc.donorExchangeRate !== undefined
                      ? `적용: 증여자 취득일 ${donorDate} 기준환율 ${fmtRate(fc.donorExchangeRate)}${
                          fc.donorAcquisitionCurrencyCode ? ` (${fc.donorAcquisitionCurrencyCode})` : ""
                        }`
                      : undefined,
                  applied: fc.donorAcquisitionPriceKrw,
                  excluded: fc.giftDateAcquisitionPriceKrw,
                }
              : detail.donorAcquisitionPricePerShare !== undefined &&
                detail.giftDateValuationPerShare !== undefined && {
                  label: facility ? "취득가액" : "1주당 취득가액",
                  note:
                    !facility && detail.donorAcquisitionMethod === "sale_case"
                      ? "적용: 증여자 취득일 전후 3개월 매매사례가액 (시행령 §176의2③1호)"
                      : undefined,
                  applied: detail.donorAcquisitionPricePerShare,
                  excluded: detail.giftDateValuationPerShare,
                }
          }
        />
      )}
      {!multiUnits && detail.units?.map((u) => <GiftTaxCapFormula key={u.lotIndex} unit={u} />)}

      {multiUnits?.map((u) => (
        <section key={u.lotIndex} className="space-y-1" data-testid="carryover-unit">
          <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">
            매수 건 #{u.lotIndex + 1} — {ymd(u.giftDate)} 증여 {plain(u.shareCount)}주
            {u.capitalAdjusted && "(자본조정 뒤 기준)"}
            {u.soldShares < u.shareCount && ` (이번 양도 ${plain(u.soldShares)}주)`}
          </p>
          <ComparisonTable
            applied={u.outcome === "applied"}
            fmt={fmt}
            appliedTotalTax={u.appliedTotalTax}
            excludedTotalTax={u.excludedTotalTax}
            donorCapex={u.figures.applied.donorCapex}
            {...unitGiftTax(u, multiUnits)}
            figures={u.figures}
            priceRow={{
              label: "1주당 취득가액",
              note: u.priceInherited ? undefined : "증여자 취득가액이 입력되지 않아 적용해도 증여받은 날의 평가액입니다",
              applied: u.donorAcquisitionPricePerShare ?? u.giftDateValuationPerShare,
              excluded: u.giftDateValuationPerShare,
            }}
          />
          <GiftTaxCapFormula unit={u} />
        </section>
      ))}

      {/* 국내는 종전대로 항상 표시(출력 불변). 국외는 비교표가 있을 때만 — 0원 비교를 설명하는 문장이 되지 않게 */}
      {!ineligibleText && (!foreign || hasComparison) && (
        <p className="text-caption text-slate-600 dark:text-slate-400">
          {multiUnits ? (
            <>
              ※ 표마다 두 세액은 그 증여 건만 적용·미적용으로 바꾼 <strong>같은 과세기간 전체의 결정세액</strong>
              입니다 — §97의2②3호가 「양도소득 결정세액」을 견주기 때문입니다.
            </>
          ) : foreign ? (
            <>
              ※ 위 두 세액은 이 종목의 이월과세만 적용·미적용으로 바꾼 <strong>전체 결정세액</strong>입니다 —
              §97의2②3호가 「양도소득 결정세액」을 견주기 때문입니다.
            </>
          ) : (
            <>
              ※ 위 두 세액은 이 종목만의 세액이 아니라 <strong>같은 과세기간 전체의 결정세액</strong>
              입니다 — §97의2②3호가 「양도소득 결정세액」을 견주기 때문입니다.
            </>
          )}
        </p>
      )}
      {!ineligibleText && (detail.filingUnitCount ?? 0) >= 2 && (
        <p className="text-caption text-slate-600 dark:text-slate-400" data-testid="carryover-multi-unit-note">
          확인 필요: 이월과세를 비교할 증여 건이 둘 이상입니다. 증여 건마다 적용 여부를 정하고, 세액은 신고 전체의
          결정세액으로 비교했습니다(소득세법 §97의2②3호). 증여 건이 여럿일 때 비교하는 순서를 정한 법령이나 해석례는
          확인하지 못했습니다.
        </p>
      )}
      {unconfirmedCap && !hideGiftTaxCapNote && (
        <p className="text-caption text-slate-600 dark:text-slate-400" data-testid="carryover-gift-tax-cap-note">
          확인 필요: 증여세 상당액의 한도를 증여 건마다 구하면서, 종목 전체의 양도비 등 필요경비를{" "}
          {APPORTION_BASIS_TEXT[unconfirmedCap.apportionBasis ?? "sale"]}({STOCK_FACILITY_RIGHT.CARRYOVER_GIFT_TAX}). 나누는 기준을 정한 법령이나 해석례는 확인하지
          못했습니다.
        </p>
      )}
      {comparedBasis && (
        <p className="text-caption text-slate-600 dark:text-slate-400" data-testid="carryover-common-expense-note">
          확인 필요: 비교한 세액 가운데 종목 전체의 양도비 등 필요경비를{" "}
          {comparedBasis === "shares_and_sale"
            ? "양도 주식수 비율(의제취득일 전 매수 건의 몫)과 양도가액 비율로"
            : "양도가액 비율로"}{" "}
          1년 미만 보유분과 1년 이상 보유분에 나눠 구한 것이 있습니다. 나누는 기준에 따라 이월과세 적용 여부가 달라질 수
          있습니다. 나누는 기준을 정한 법령이나 해석례는 확인하지 못했습니다.
        </p>
      )}
    </ToneCard>
  );
}
