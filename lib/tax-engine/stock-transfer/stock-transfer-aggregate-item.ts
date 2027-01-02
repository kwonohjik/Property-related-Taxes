/**
 * 다종목 합산 — 종목 1건 처리 (§103② 배분 순서대로 호출된다)
 *
 * `stock-transfer-aggregate.ts`에서 옮겼다(800줄 정책 — 순수 이동).
 * 기본공제는 호출자가 매도 건 순서로 미리 정해 넘긴다(`planBasicDeduction`).
 */

import type { StockTransferResult } from "./types/stock-transfer.types";
import { floorTen } from "./stock-transfer-helpers";
import { applyStockTaxRate } from "./stock-transfer-rate-calc";
import { finalizeStockTax } from "./stock-transfer-finalize";
import { resolveSplitRateResult, syncMixedRateNote, syncShortTermRule } from "./lot-allocation-tax";
import { BASIC_DEDUCTION_LIMIT, type planBasicDeduction } from "./stock-transfer-aggregate-deduction";
import { processOtherAssetItem } from "./stock-transfer-aggregate-other-asset";
import type { runStockLossOffset } from "./stock-transfer-aggregate-loss-offset";
import {
  isForeignStockItem,
  smeFlag,
  type AggregateStockItemInput,
} from "./foreign-stock-aggregate-adapter";

type LossOffsetRun = ReturnType<typeof runStockLossOffset>;

export function createAggregateItemProcessor(ctx: {
  inputs: AggregateStockItemInput[];
  rawItems: LossOffsetRun["rawItems"];
  offsetIncome: LossOffsetRun["offsetIncome"];
  lossOffsetEcho: LossOffsetRun["lossOffsetEcho"];
  offsetParts: LossOffsetRun["offsetParts"];
  deductionPlan: ReturnType<typeof planBasicDeduction>;
  /** 아래 두 배열은 처리하면서 채운다 */
  majorProgressiveBases: number[];
  rawCalculatedTaxes: number[];
}): (i: number) => StockTransferResult {
  const {
    inputs,
    rawItems,
    offsetIncome,
    lossOffsetEcho,
    offsetParts,
    deductionPlan,
    majorProgressiveBases,
    rawCalculatedTaxes,
  } = ctx;

  return (i: number): StockTransferResult => {
    const input = inputs[i];
    const r = rawItems[i];
    if (r.isExempt) return r;

    // 통산 후 양도소득금액 — **두 그룹 모두** STEP 1.5의 그룹별 코어를 거친 값이다.
    const income = offsetIncome[i];

    if (r.basicDeductionGroup === "stock") {
      // 이 종목에서 실제 적용할 기본공제
      const deductThis = deductionPlan[i].total;

      // 2026-07-29 정정(#591 감사 R7 — **세액 변경**): 종전에는 `deductThis > 0`이면 무조건
      // 엔진 전량 재계산으로 보냈는데, 순수 엔진 `calcBasicDeduction`은 주식 그룹에 **항상**
      // `min(income, 2,500,000)`을 적용한다. 그래서 앞 종목이 한도를 일부만 쓴 경우
      // 뒤 종목이 **250만원 전액을 다시 공제**받아 그룹 한도(§103①2호)를 넘겼다.
      //   실측: 종목A가 1,000,000 사용 → 종목B가 잔여 1,500,000이 아니라 2,500,000 공제
      //        → 그룹 합계 3,500,000 (한도 초과) → 과세표준·산출세액 과소.
      //
      // 0/전액 두 갈래를 없애고 **항상 정확한 잔여액(deductThis)으로 패치**한다.
      // (전액 케이스는 deductThis == min(income, 250만)이라 종전 엔진 경로와 결과가 같다.)
      const taxBaseAfterDeduction = Math.floor(Math.max(0, income - deductThis));
      //
      // 🔴 2026-08-28 정정(리뷰 #5 — **세액 변경**) — 종전에는 무조건 `applyStockTaxRate`를 불러
      //   **split(lot) 축을 통째로 버렸다**. `calcSplitModeTax`의 호출부가 단건 엔진 한 곳뿐이라
      //   (전수 grep) lot 단기·장기가 섞인 종목이 다종목 신고에서는 폼 전역 취득일 하나로
      //   판정됐다 — 그때 `r.isShortTermHolding`은 `input.acquisitionDate` 기반이었다(지금은 매칭된 매수 건 기준).
      //   ⇒ **종목을 하나 더 신고했다는 이유만으로 세액이 달라졌다**
      //     (실측: 단건 204,312,500 vs 다종목 184,375,000 = 19,937,500 과소.
      //      역방향은 lot 전량 장기 + 폼 전역 단기에서 52,881,250 과대).
      //   `lotMatchingDetail`과 「단기·장기 세율 상이」 warning 은 그대로 남아 있어
      //   화면은 혼합인데 세액만 단일이었다.
      //
      // 법령: 소득세법 §104①11호 가목 1)(중소기업 외 대주주 1년 미만 30%)·가목 2)(20/25% 누진).
      //   §103②은 기본공제 배분 규정일 뿐 세율 구조를 바꿀 근거가 아니다.
      //
      // ⚠️ 비과세 종목은 위에서 조기 반환하므로 여기 `r.isExempt`는 항상 false 다.
      const parts = offsetParts[i];
      const split = r.lotMatchingDetail
        ? resolveSplitRateResult(taxBaseAfterDeduction, r.lotMatchingDetail, r.taxCategory, smeFlag(input), {
            transferDate: input.transferDate,
            clause1Settlement: r.preDeemedLotsDetail?.clause1?.settlement,
            // 종목 간 통산에 참여한 혼합 종목만 통산 후 군별 금액을 쓴다
            partsAfterOffset: parts && { short: parts[0].incomeAfter, long: parts[1].incomeAfter },
            basicDeduction: deductThis,
            shortDeduction: deductionPlan[i].short,
          })
        : undefined;
      const rateResult =
        split?.rate ??
        applyStockTaxRate(
          taxBaseAfterDeduction,
          r.taxCategory,
          smeFlag(input),
          r.isShortTermHolding,
          input.transferDate,
          r.isExempt, // 비과세 분기 산식 echo
        );
      const newCalculatedTax = floorTen(rateResult.calculatedTax);
      majorProgressiveBases[i] = rateResult.majorProgressiveBase ?? 0;
      rawCalculatedTaxes[i] = rateResult.calculatedTax;

      // 🔑 **국외주식은 여기서 `finalizeStockTax`를 타지 않는다.** 다만 이유가 종전 주석과
      //   다르다 — 「국외는 가산세가 없어서」가 **아니다**.
      //
      //   ⚠️ 종전 주석은 「`ForeignStockInput`에 신고축 필드가 없고 단건 엔진도 가산세를
      //      계산하지 않으므로 0을 유지해 단건과 일치시킨다」였다. **둘 다 지금은 거짓이다**:
      //      `ForeignStockInput`은 `filingViolation`·`isFraudulent` 등을 갖고,
      //      `calculateForeignStockTax`(`foreign-stock.ts` STEP 11.5)는 가산세를 계산한다.
      //
      //   지금 0인 진짜 이유는 **가산세가 신고 1건 단위 1회**이기 때문이다(국세기본법
      //   §47조의2~4는 「과세표준 신고」 단위로 걸린다). 종목별로 매기면 신고 단위 base 를
      //   만들 수 없으므로, 국내 종목도 마지막에 `stripItemPenalties`가 0으로 걷어낸다.
      //   실제 가산세는 `computeFilingUnitPenalty(determinedTotal, …)`가 합계에 1회 매기며,
      //   그 base 에는 **국외 소득분도 들어간다**(anchor PU-1·FP-2-2).
      //   외국납부세액공제는 C를 알아야 하므로 STEP 3.5에서 일괄 반영한다.
      if (isForeignStockItem(input)) {
        return {
          ...r,
          transferIncome: income,
          basicDeduction: deductThis,
          taxBase: taxBaseAfterDeduction,
          appliedRate: rateResult.appliedRate,
          progressiveDeduction: rateResult.progressiveDeduction,
          calculatedTax: newCalculatedTax,
          underReportPenalty: 0,
          latePaymentPenalty: 0,
          electronicFilingCredit: 0,
          // STEP 3.5에서 외국납부세액공제를 반영해 다시 쓴다.
          finalTax: newCalculatedTax,
          localIncomeTax: floorTen(newCalculatedTax * 0.1),
          ...lossOffsetEcho(i),
        };
      }

      const newFinalize = finalizeStockTax(newCalculatedTax, input);
      return {
        ...r,
        // 통산 후 값으로 갈아끼운다 — 그래야 `taxBase = transferIncome − basicDeduction`
        // 항등식이 유지된다(표시 산식과 세액이 어긋나면 안 된다).
        transferIncome: income,
        basicDeduction: deductThis,
        taxBase: taxBaseAfterDeduction,
        appliedRate: rateResult.appliedRate,
        progressiveDeduction: rateResult.progressiveDeduction,
        // 값이 없어도 적는다 — 통산으로 한쪽이 사라지면 `...r`의 단독 계산 값이 남는다
        mixedRateDetail: rateResult.mixedRateDetail,
        warnings: syncMixedRateNote(r.warnings, split?.mixedNote),
        appliedRules: syncShortTermRule(r.appliedRules, rateResult),
        // 통산·공제 뒤 과세표준이 0이면 종목 단독 계산의 값(같은 양도일 축)을 둔다
        majorFlatRate: taxBaseAfterDeduction > 0 ? rateResult.majorFlatRate : r.majorFlatRate,
        calculatedTax: newCalculatedTax,
        underReportPenalty: newFinalize.underReportPenalty,
        latePaymentPenalty: newFinalize.latePaymentPenalty,
        electronicFilingCredit: newFinalize.electronicFilingCredit,
        determinedTax: newFinalize.determinedTax,
        finalTax: newFinalize.finalTax,
        localIncomeTax: newFinalize.localIncomeTax,
        ...lossOffsetEcho(i),
      };
    } else {
      // 기타자산 그룹(§103①1호).
      // 국외주식은 `basicDeductionGroup`이 항상 "stock"이라 이 갈래에 오지 않는다 — 도달하면
      // 어댑터가 그룹을 잘못 준 것이므로 조용히 국내 엔진으로 넘기지 않고 그대로 돌려준다.
      if (isForeignStockItem(input)) return r;

      // 🔴 2026-09-12 — **패치 규약으로 전환**(주식 분기와 대칭).
      //    종전에는 입력에서 엔진을 통째로 다시 돌려 §102② 통산 후 소득을 주입할 자리가
      //    없었고, 그래서 기타자산 그룹은 차손이 있어도 세액이 한 푼도 줄지 않았다.
      //    산식·§104⑤ echo 재계산의 **이유와 위험**은 분리 파일 헤더에 있다(800줄 정책).
      // 기소진액을 「한도 − 이 종목 몫」으로 넘기면 남은 한도가 곧 이 종목 몫이다
      const outcome = processOtherAssetItem(input, r, income, BASIC_DEDUCTION_LIMIT - deductionPlan[i].total);
      return { ...outcome.result, ...lossOffsetEcho(i) };
    }
  };
}
