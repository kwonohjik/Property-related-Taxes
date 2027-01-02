"use client";

/**
 * 다종목 합산신고 — 종목별 요약 + 합계
 *
 * 계획서: docs/02-design/features/foreign-stock-118-6-limit-bc-apportionment.plan.md (Phase 6)
 *
 * 단건 결과 카드는 「이 종목」만 보여주므로, 여러 종목을 합산했을 때 **왜 그 세액이 나왔는지**를
 * 설명하지 못한다. 특히 다음 세 가지는 종목 하나만 봐서는 알 수 없다:
 *
 * · **§103①2호** 기본공제 250만원이 어느 종목에 갔는가 (먼저 양도한 자산부터 — §103②)
 * · **§102②** 양도차손이 얼마나 통산됐는가
 * · **§118의6①1호** 국외 종목의 공제한도가 `A × B / C`로 어떻게 갈렸는가
 */

import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { StockTransferAggregateResult } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import { sumBasicDeductionByGroup } from "@/lib/tax-engine/stock-transfer/stock-basic-deduction-total";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { holdingMixOf } from "@/components/calc/stock-transfer/StockFilingFormLabels";
import { otherAssetTaxAdjustment } from "@/components/calc/stock-transfer/StockFilingFormRateRows";
import { StockLateFilingLines } from "@/components/calc/results/StockLateFilingLines";
import { StockManualPenaltyBadge } from "@/components/calc/results/StockManualPenaltyLines";
import { StockManualFilingAutoLines } from "@/components/calc/results/StockManualPenaltyLines";
import { StockManualLateAutoLines } from "@/components/calc/results/StockManualPenaltyLines";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/**
 * §102① 호별 통산 그룹 — 표시 순서·라벨 단일 소스.
 *
 * 키는 엔진 `lossOffset`(= `basicDeductionGroup` union 유도)과 같다. 그룹이 늘면
 * 엔진 타입이 먼저 빨개지고, 여기 라벨을 안 추가하면 그 호가 **조용히 화면에서 빠진다** —
 * 그래서 `satisfies`로 키 커버리지를 컴파일러에 맡긴다.
 */
const LOSS_OFFSET_GROUPS = [
  { key: "stock", label: "주식 (§102①2호)" },
  { key: "real_estate_and_other_asset", label: "기타자산 (§102①1호)" },
] as const satisfies ReadonlyArray<{
  key: keyof NonNullable<StockTransferAggregateResult["lossOffset"]>;
  label: string;
}>;

/**
 * 종목의 통산 줄. 단기·장기가 섞인 종목(`lossOffsetParts`)은 세율군별로 적는다 —
 * 그 안에는 종목 안 통산도 들어 있어 합이 종목 합계와 다를 수 있으므로 더해서 쓰지 않는다.
 */
function offsetLines(r: StockTransferAggregateResult["items"][number]): string[] {
  const rows = r.lossOffsetParts
    ? r.lossOffsetParts.map((p) => ({
        prefix: p.holding === "short" ? "단기분 " : "장기분 ",
        same: p.fromSameGroup,
        other: p.fromOtherGroup,
      }))
    : [{ prefix: "", same: r.lossOffsetFromSameGroup ?? 0, other: r.lossOffsetFromOtherGroup ?? 0 }];
  return rows.flatMap((row) => [
    ...(row.same > 0 ? [`${row.prefix}동일그룹 ${won(-row.same)}`] : []),
    ...(row.other > 0 ? [`${row.prefix}타군안분 ${won(-row.other)}`] : []),
  ]);
}

export function StockAggregateSummaryCard({
  aggregate,
  names,
}: {
  aggregate: StockTransferAggregateResult;
  /** 종목명 — items와 같은 순서 */
  names: string[];
}) {
  const foreignItems = aggregate.items
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.foreignDetail?.foreignTaxCreditLimit !== undefined);

  /**
   * 한도를 넘겨 공제받지 못한 외국납부세액이 있는가.
   *
   * §118의6에는 §57②(종합소득·퇴직소득)과 같은 **이월공제 규정이 없다** — 초과분은 그대로
   * 소멸한다. 금액만 보이면 「내년에 쓰겠지」로 읽히므로 초과가 실제로 있을 때 말해 준다.
   */
  const hasUnclaimedForeignTax = foreignItems.some(
    ({ r }) =>
      (r.foreignDetail!.foreignTaxPaidKrw ?? 0) > (r.foreignDetail!.foreignTaxCreditApplied ?? 0),
  );

  /**
   * 세액공제 대상이 아닌데 **C(분모)에는 들어간** 국외 종목 — 배분된 한도를 아무도 쓰지 못한다.
   *
   * 「해당 과세기간의 국외자산」이면 외국납부세액 유무와 무관하게 C에 들어간다(§118의6①1호).
   * 그래서 외국세를 내지 않은 종목도 A의 일부를 가져가고, 그 몫은 그대로 사라진다.
   *
   * ⚠️ 2026-09-01 **택일이 과세기간 단위로 확정**되어(계획서 §4.2) 1호·2호가 한 신고에 섞이는
   *    일은 더 이상 없다. 전부 2호면 `foreignItems`가 비어 카드 자체가 안 나오므로, 이 안내가
   *    걸리는 경우는 **외국납부세액이 없는 국외 종목**뿐이다.
   */
  const foreignUnusedItems = aggregate.items
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => (r.foreignDetail?.unusedForeignTaxCreditLimit ?? 0) > 0);

  const hasUnusedForeignLimit = foreignItems.length > 0 && foreignUnusedItems.length > 0;

  const otherAssetCmp = aggregate.otherAssetComparativeTax;
  const otherAssetAdj = otherAssetTaxAdjustment(aggregate);

  return (
    <div className="space-y-4">
      <ToneCard tone="sky" title={`다종목 합산 (${aggregate.items.length}건)`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="py-1.5 text-left font-medium">종목</th>
                <th className="py-1.5 text-right font-medium">양도소득금액</th>
                <th className="py-1.5 text-right font-medium">기본공제</th>
                <th className="py-1.5 text-right font-medium">과세표준</th>
                <th className="py-1.5 text-right font-medium">세율</th>
                <th className="py-1.5 text-right font-medium">산출세액</th>
              </tr>
            </thead>
            <tbody>
              {aggregate.items.map((r, i) => (
                <tr key={i} className="border-b last:border-0">
                  {/* 차손 통산 행이 붙으면 셀 높이가 달라진다 — 전 셀 `align-top`으로 첫 줄을 맞춘다. */}
                  <td className="py-1.5 pr-2 align-top">
                    {r.foreignDetail && (
                      <span className="mr-1.5 rounded bg-sky-100 px-1.5 py-0.5 text-micro font-semibold text-sky-700">
                        해외
                      </span>
                    )}
                    {names[i] || `종목 ${i + 1}`}
                  </td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {won(r.transferIncome)}
                    {/*
                      🔑 **통산 후** 값이라 그 자체로는 왜 줄었는지 말하지 못한다.
                      흡수한 차손을 영 §167의2① 호별로 바로 아래에 붙인다
                      (부동산 정본 `MultiTransferPropertyBreakdown` 「동일그룹」·「타군안분」과 같은 라벨).
                      값이 0이면 행을 만들지 않는다 — `undefined`(통산 없음)와 구분할 필요가 없는
                      「0원 흡수」 행은 표만 늘린다.
                    */}
                    {offsetLines(r).map((line) => (
                      <div key={line} className="text-caption text-amber-700 dark:text-amber-300">
                        {line}
                      </div>
                    ))}
                  </td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap align-top">
                    {won(r.basicDeduction)}
                  </td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap align-top">
                    {won(r.taxBase)}
                  </td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap align-top">
                    {/* 단기·장기 세율이 섞인 종목은 엔진이 세율을 0으로 싣는다 */}
                    {holdingMixOf(r).twoRates
                      ? "혼합"
                      : `${(r.appliedRate * 100).toFixed(r.appliedRate * 100 % 1 === 0 ? 0 : 1)}%`}
                  </td>
                  <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap align-top">
                    {won(r.calculatedTax)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 font-semibold">
                <td className="py-1.5">합계</td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {won(aggregate.totalTransferIncome)}
                </td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {won(sumBasicDeductionByGroup(aggregate.basicDeductionByGroup))}
                </td>
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {won(aggregate.totalTaxBase)}
                </td>
                <td />
                <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {won(aggregate.totalCalculatedTax)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <p className="text-caption text-muted-foreground">
          기본공제 250만원은 <strong>그룹마다 연 1회</strong>씩 따로 붙습니다 — 주식 그룹(소득세법 §103①2호)과
          부동산·기타자산 그룹(§103①1호)이 별개이므로, 기타자산(§94①4)이 섞이면 합계가 500만원이 될 수 있습니다.
          각 그룹 안에서는 해당 과세기간에{" "}
          <strong>먼저 양도한 자산의 양도소득금액에서부터</strong> 순서대로 공제됩니다(§103②).
          같은 날 양도한 종목끼리는 신고 세액이 가장 낮아지는 순서로 공제합니다(재일46014-1685 준용).
        </p>
      </ToneCard>

      {/*
        대주주 §104①11호 가목 2) «3억원» 구간 합산 — 종목 행은 종목 **단독** 산출이라 합계와 어긋난다.
        합계 행(`totalCalculatedTax`)이 보정을 포함하므로, 어긋난 이유와 금액을 따로 보여 준다.
        보정이 없으면(`undefined`) 아무것도 그리지 않는다.
      */}
      {aggregate.majorProgressiveGroupTax && (
        <ToneCard tone="amber" title="대주주 «3억원» 구간 합산 (소득세법 §104①11호 가목 2))">
          <p className="text-sm">
            위 표의 종목별 산출세액은 종목마다 3억원 구간을 따로 적용한 <strong>단독 계산</strong>입니다.
            같은 과세기간에 대주주 종목(가목 2))이 {aggregate.majorProgressiveGroupTax.itemCount}건이므로
            과세표준 합계{" "}
            <span className="font-mono tabular-nums">
              {won(aggregate.majorProgressiveGroupTax.aggregatedTaxBase)}
            </span>
            에 구간을 한 번 적용한 대주주 군 산출세액(종목 안 단기분 30% 세액 포함){" "}
            <span className="font-mono tabular-nums">
              {won(aggregate.majorProgressiveGroupTax.aggregatedTax)}
            </span>
            과 종목 행의 합{" "}
            <span className="font-mono tabular-nums">
              {won(aggregate.majorProgressiveGroupTax.itemSumTax)}
            </span>
            의 차이{" "}
            <strong className="font-mono tabular-nums">
              {won(aggregate.majorProgressiveGroupTax.adjustment)}
            </strong>
            가 합계 산출세액에 더해졌습니다. 종목에는 나누지 않습니다.
          </p>
          <p className="text-caption text-muted-foreground">
            근거: 소득세법 §104① 본문(해당 과세기간의 양도소득과세표준에 세율 적용) · §102①2호(주식은 하나의
            소득) · 별지 제84호서식 작성방법 4번(세율이 같은 자산을 합산).
          </p>
        </ToneCard>
      )}

      {/* 기타자산 2건 이상 — 종목 행은 단독 산출이라 합계와 어긋난다. 차이가 없으면 그리지 않는다 */}
      {otherAssetCmp && otherAssetAdj && (
        <ToneCard tone="amber" title="기타자산 합산 산출세액 (소득세법 §104⑤)">
          <p className="text-sm">
            같은 과세기간에 양도한 기타자산 {otherAssetCmp.itemCount}건은 과세표준을 합산해 산출세액을 다시 계산하고, 아래
            1호와 2호 중 큰 금액을 적용합니다. 위 표의 종목별 산출세액은 종목마다 따로 계산한 금액이고, 차이는 종목에
            나누지 않습니다.
          </p>
          <div className="space-y-0.5 text-sm tabular-nums">
            <p>
              <FormulaText
                value={`1호 — 과세표준 합계 ${won(otherAssetCmp.aggregatedTaxBase)} × 기본세율 = ${won(otherAssetCmp.clause1Tax)}`}
              />
            </p>
            <p>
              <FormulaText value={`2호 — 소득세법 §104① 각 호별로 합산한 산출세액의 합 = ${won(otherAssetCmp.clause2Tax)}`} />
            </p>
            <p className="font-semibold">
              <FormulaText
                value={`적용 금액(${
                  otherAssetCmp.clause1Tax === otherAssetCmp.clause2Tax
                    ? "1호와 2호가 같음"
                    : otherAssetCmp.applied === "clause1" ? "1호" : "2호"
                }) ${won(otherAssetCmp.aggregatedTax)} − 종목별 산출세액의 합 ${won(otherAssetAdj.itemSumTax)} = 차이 ${won(otherAssetAdj.adjustment)}`}
              />
            </p>
          </div>
          {(aggregate.totalClause168_2Deducted ?? 0) > 0 && (
            <p className="text-caption text-muted-foreground">
              모두 소득세법 시행령 §168②로 대주주 납부세액{" "}
              <span className="font-mono tabular-nums">{won(aggregate.totalClause168_2Deducted ?? 0)}</span>을 빼기 전
              금액입니다. 위 표의 산출세액은 뺀 뒤 금액입니다.
            </p>
          )}
        </ToneCard>
      )}

      {aggregate.lossOffset && (
        <ToneCard tone="amber" title="양도차손 통산 (소득세법 §102②)">
          {/*
            §102②는 「제1항 **각 호별로**」 공제한다 — 호가 다르면 통산하지 못한다(§102① 후단).
            그래서 합계 한 줄이 아니라 **호별로** 보여준다. 통산도 소멸도 없는 호는 생략한다.
          */}
          {LOSS_OFFSET_GROUPS.map(({ key, label }) => {
            const g = aggregate.lossOffset![key];
            if (g.totalOffset <= 0 && g.unusedLoss <= 0) return null;
            return (
              <p key={key} className="text-sm">
                <span className="text-muted-foreground">{label}</span>{" "}
                통산액{" "}
                <span className="font-mono tabular-nums font-semibold">{won(g.totalOffset)}</span>
                {g.unusedLoss > 0 && (
                  <>
                    {" · "}공제되지 못하고 소멸한 차손{" "}
                    <span className="font-mono tabular-nums font-semibold">{won(g.unusedLoss)}</span>
                  </>
                )}
              </p>
            );
          })}
          <p className="text-caption text-muted-foreground">
            양도차손은 같은 호의 다른 자산 양도소득금액에서 공제하며(§102②), 남은 차손은 다음 과세기간으로
            이월되지 않습니다(§102① 후단). 주식(§94①3호)과 기타자산(§94①4호)은 서로 다른 호라 통산하지
            못합니다.
          </p>
        </ToneCard>
      )}

      {foreignItems.length > 0 && (
        <ToneCard tone="violet" title="외국납부세액 공제한도 (소득세법 §118의6①1호)">
          <p className="text-xs text-muted-foreground">
            공제한도 = 국외주식 산출세액 합계 × <Frac top="해당 종목 양도소득금액" bottom="국외주식 양도소득금액 합계" />
          </p>
          <ul className="space-y-1.5">
            {foreignItems.map(({ r, i }) => (
              <li key={i} className="space-y-0.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span>{names[i] || `종목 ${i + 1}`}</span>
                  <span className="font-mono tabular-nums">
                    한도 {won(r.foreignDetail!.foreignTaxCreditLimit ?? 0)}
                    {" · "}공제 {won(r.foreignDetail!.foreignTaxCreditApplied ?? 0)}
                    {" / "}납부 {won(r.foreignDetail!.foreignTaxPaidKrw ?? 0)}
                  </span>
                </div>
                {/*
                  통산 후 양도소득금액이 0이면 산식의 분자 B가 0이라 한도도 0이 된다.
                  금액만 0으로 보이면 계산 오류로 읽히므로 **사유를 적는다**.
                */}
                {r.transferIncome <= 0 && (
                  <p className="text-caption text-muted-foreground">
                    이 종목은 양도차손 통산 후 양도소득금액이 0이므로 산식의 분자가 0이 되어{" "}
                    <strong>공제한도가 0</strong>입니다.
                  </p>
                )}
              </li>
            ))}
          </ul>
          {hasUnusedForeignLimit && (
            <div className="space-y-1 border-t pt-2">
              {foreignUnusedItems.map(({ r, i }) => (
                <p key={i} className="text-caption text-muted-foreground">
                  <strong>{names[i] || `종목 ${i + 1}`}</strong>은 외국납부세액이 없어 세액공제
                  대상이 아닙니다. 다만 그 종목의 양도소득금액도 산식의 분모에 들어가므로, 배분된
                  한도 {won(r.foreignDetail!.unusedForeignTaxCreditLimit ?? 0)}은 공제에 쓰이지
                  않습니다.
                </p>
              ))}
            </div>
          )}
          {hasUnclaimedForeignTax && (
            <p className="text-caption text-muted-foreground">
              공제한도를 넘는 외국납부세액은 <strong>다음 과세기간으로 이월되지 않습니다</strong> —
              소득세법 §118의6에는 §57②(종합소득·퇴직소득)과 같은 이월공제 규정이 없습니다.
              §118의6①은 세액공제(1호) 대신 필요경비 산입(2호)을 선택할 수 있도록 정하고 있습니다.
            </p>
          )}
        </ToneCard>
      )}

      <ToneCard tone="emerald" title="합계 납부세액">
        <dl className="space-y-1 text-sm">
          {/*
            가산세는 **신고 1건 단위 1회**다(국세기본법 §47조의2·§47조의3·§47조의4).
            결정세액에 이미 포함돼 있지만 내역을 보이지 않으면 「왜 이 금액인가」를 알 수 없다.
          */}
          {/* 직접 입력(Q-12) — 적용 0이어도 행이 남고, 자동 계산 산식은 「자동 계산한 금액」 아래에만 둔다 */}
          {aggregate.manualPenalty?.filing && (
            <div data-testid="stock-penalty-manual-filing" className="flex justify-between">
              <dt>
                신고불성실 가산세
                <StockManualPenaltyBadge />
                <StockManualFilingAutoLines
                  filing={aggregate.manualPenalty.filing}
                  className="text-xs text-muted-foreground"
                />
              </dt>
              <dd className="font-mono tabular-nums">{won(aggregate.totalUnderReportPenalty)}</dd>
            </div>
          )}
          {!aggregate.manualPenalty?.filing &&
            (aggregate.totalUnderReportPenalty > 0 || aggregate.lateFilingNotice) && (
            <div className="flex justify-between">
              {/**
               * 🔴 G-46: **기준금액·세율·조문**을 함께 보인다.
               *
               * 종목별 결과는 신고 단위 산정이라 0으로 눌러 두므로 상세 카드
               * (`StockTransferPenaltySection`)가 조기반환해 렌더되지 않는다. 그래서 종전
               * 다종목 신고에는 **금액 한 줄뿐**이었다 — 기준금액에서 당초 신고세액이 빠졌다는
               * 사실도, 어느 세율·조문이 적용됐는지도 화면에서 확인할 수 없었다.
               * base 를 보이는 이유가 「산출세액 × 세율」 오해를 막는 것인데(§47조의3①의 base 는
               * 「과소신고납부세액등」이다) 그 이유가 다종목에서만 사라져 있었다.
               */}
              <dt>
                신고불성실 가산세
                {aggregate.fraudSplit ? (
                  <span className="block text-xs text-muted-foreground">
                    가목 {won(aggregate.fraudSplit.fraudBase)} ×{" "}
                    {Math.round(aggregate.fraudSplit.fraudRate * 100)}% + 나목{" "}
                    {won(aggregate.fraudSplit.normalBase)} ×{" "}
                    {Math.round(aggregate.fraudSplit.normalRate * 100)}%
                    {aggregate.penaltyRuleRef ? ` (${aggregate.penaltyRuleRef})` : ""}
                  </span>
                ) : (
                  aggregate.penaltyBase !== undefined && (
                    <span className="block text-xs text-muted-foreground">
                      기준금액 {won(aggregate.penaltyBase)}
                      {aggregate.penaltyRuleRef ? ` (${aggregate.penaltyRuleRef})` : ""}
                    </span>
                  )
                )}
                <StockLateFilingLines echo={aggregate} showGross className="text-xs text-muted-foreground" />
                {/* V-18 — 2015.7.1. 전 양도분: 종전 가산세 규정과 다를 수 있다는 시기 고지(세액 불변) */}
                {aggregate.penaltyEraNotice && (
                  <span
                    data-testid="stock-penalty-era-notice"
                    className="block text-xs text-muted-foreground"
                  >
                    {aggregate.penaltyEraNotice}
                  </span>
                )}
              </dt>
              <dd className="font-mono tabular-nums">{won(aggregate.totalUnderReportPenalty)}</dd>
            </div>
          )}
          {aggregate.manualPenalty?.late && (
            <div data-testid="stock-penalty-manual-late" className="flex justify-between">
              <dt>
                납부지연 가산세
                <StockManualPenaltyBadge />
                <StockManualLateAutoLines late={aggregate.manualPenalty.late} className="text-xs text-muted-foreground" />
              </dt>
              <dd className="font-mono tabular-nums">{won(aggregate.totalLatePaymentPenalty)}</dd>
            </div>
          )}
          {!aggregate.manualPenalty?.late &&
            (aggregate.totalLatePaymentPenalty > 0 || aggregate.latePaymentPeriodNotice) && (
            <div className="flex justify-between">
              <dt>
                납부지연 가산세
                {aggregate.latePaymentPeriodNotice && (
                  <span
                    data-testid="stock-late-payment-period-notice"
                    className="block text-xs text-muted-foreground"
                  >
                    {aggregate.latePaymentPeriodNotice}
                  </span>
                )}
              </dt>
              <dd className="font-mono tabular-nums">{won(aggregate.totalLatePaymentPenalty)}</dd>
            </div>
          )}
          {/* 신고 단위 1회라 종목 상세 카드에는 나오지 않는다 */}
          {aggregate.electronicFilingCredit > 0 && (
            <div data-testid="stock-aggregate-electronic-credit" className="flex justify-between">
              <dt>전자신고 세액공제 (조세특례제한법 §104의8①)</dt>
              <dd className="font-mono tabular-nums">−{won(aggregate.electronicFilingCredit)}</dd>
            </div>
          )}
          {/* V-21 — 전자신고를 선택했으나 공제 대상이 아닌 신고(확정·수정신고 · 2021-02-17 전 양도): 공제 0원이 된 사실을 알린다 */}
          {aggregate.electronicFilingCreditNotice && (
            <div>
              <dd
                data-testid="stock-electronic-credit-notice"
                className="text-xs text-muted-foreground"
              >
                {aggregate.electronicFilingCreditNotice}
              </dd>
            </div>
          )}
          {/* V-14 — 수정신고는 추가납부세액·가산세 감면을 계산하지 않는다는 고지(세액 불변) */}
          {aggregate.revisedFilingNotice && (
            <div>
              <dd
                data-testid="stock-revised-filing-result-notice"
                className="text-xs text-muted-foreground"
              >
                {aggregate.revisedFilingNotice}
              </dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt>양도소득세 결정세액</dt>
            <dd data-testid="stock-aggregate-total-final-tax" className="font-mono tabular-nums font-semibold">{won(aggregate.totalFinalTax)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>지방소득세</dt>
            <dd className="font-mono tabular-nums">{won(aggregate.totalLocalIncomeTax)}</dd>
          </div>
          <div className="flex justify-between border-t pt-1 text-base font-semibold">
            <dt>합계</dt>
            {/* 이력 카드 「납부세액」과 같은 값(지방소득세 포함 · history-restore-04) — stock-multi-history-record.spec.ts가 대조한다 */}
            <dd data-testid="stock-aggregate-total-payable" className="font-mono tabular-nums">
              {won(aggregate.totalFinalTax + aggregate.totalLocalIncomeTax)}
            </dd>
          </div>

          {/**
            * §111③ 확정신고 기납부세액 정산.
            *
            * 결정세액은 바뀌지 않는다 — 이 블록이 답하는 것은 「**이번에** 얼마를 내는가」다.
            * 국세·지방을 각각 보이고 환급이면 환급으로 적는다(한쪽만 보이면 지방 환급액이
            * 화면에서 사라진다 — 부동산 정본이 같은 이유로 `settlementLocalRefund`를 싣는다).
            */}
          {aggregate.settlement && (
            <div
              data-testid="stock-aggregate-settlement"
              className="mt-2 space-y-1 border-t pt-2"
            >
              <div className="flex justify-between">
                <dt>예정신고 기납부세액 (국세)</dt>
                <dd className="font-mono tabular-nums">
                  −{won(aggregate.settlement.preliminaryPaidTax)}
                </dd>
              </div>
              {aggregate.settlement.preliminaryPaidLocalTax > 0 && (
                <div className="flex justify-between">
                  <dt>예정신고 기납부 지방소득세</dt>
                  <dd className="font-mono tabular-nums">
                    −{won(aggregate.settlement.preliminaryPaidLocalTax)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between text-base font-semibold">
                <dt>
                  {aggregate.settlement.settlementRefund > 0 ||
                  aggregate.settlement.settlementLocalRefund > 0
                    ? "이번에 납부할 세액 / 환급"
                    : "이번에 납부할 세액"}
                </dt>
                <dd
                  data-testid="stock-aggregate-settlement-due"
                  className="font-mono tabular-nums"
                >
                  {won(aggregate.settlement.settlementTotalDue)}
                </dd>
              </div>
              {(aggregate.settlement.settlementRefund > 0 ||
                aggregate.settlement.settlementLocalRefund > 0) && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <dt>환급 예상액</dt>
                  <dd className="font-mono tabular-nums">
                    {won(
                      aggregate.settlement.settlementRefund +
                        aggregate.settlement.settlementLocalRefund,
                    )}
                  </dd>
                </div>
              )}
            </div>
          )}
        </dl>
        {aggregate.settlement && (
          <p className="text-caption text-muted-foreground">
            확정신고납부 시 예정신고 산출세액을 <strong>공제하여 납부</strong>합니다
            (소득세법 §111③). 결정세액 자체는 달라지지 않습니다.
          </p>
        )}
        {(aggregate.totalUnderReportPenalty > 0 || aggregate.totalLatePaymentPenalty > 0) && (
          <p className="text-caption text-muted-foreground">
            가산세는 종목마다 매기지 않고 <strong>신고 1건 단위</strong>로 한 번 산정합니다
            (국세기본법 §47조의2·§47조의3·§47조의4).
          </p>
        )}
      </ToneCard>

      {/*
        증권거래세는 **양도소득세와 별개 세목**이라 위 합계에 더하지 않는다.
        엔진은 종목별 값을 합산해 `totalSecuritiesTransactionTax` 로 실어 보내는데
        종전에는 **UI 참조가 0건**이라 화면에 나온 적이 없었다(계산은 맞는데 표시 누락).
      */}
      {aggregate.totalSecuritiesTransactionTax.totalTax > 0 && (
        <ToneCard tone="slate" title="증권거래세 합계 (정보성)">
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between">
              <dt>증권거래세분</dt>
              <dd className="font-mono tabular-nums">
                {won(aggregate.totalSecuritiesTransactionTax.securitiesTransactionTax)}
              </dd>
            </div>
            {aggregate.totalSecuritiesTransactionTax.agriculturalTax > 0 && (
              <div className="flex justify-between">
                <dt>농어촌특별세</dt>
                <dd className="font-mono tabular-nums">
                  {won(aggregate.totalSecuritiesTransactionTax.agriculturalTax)}
                </dd>
              </div>
            )}
            <div className="flex justify-between border-t pt-1 font-semibold">
              <dt>합계</dt>
              <dd className="font-mono tabular-nums">
                {won(aggregate.totalSecuritiesTransactionTax.totalTax)}
              </dd>
            </div>
          </dl>
          <p className="text-caption text-muted-foreground">
            증권거래세는 양도소득세와 <strong>별도로 납부</strong>하는 세목입니다 — 위 납부세액
            합계에 포함되지 않습니다.
          </p>
        </ToneCard>
      )}
    </div>
  );
}
