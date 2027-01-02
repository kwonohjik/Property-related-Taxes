/**
 * 다종목 합산 — **§102② 양도차손 통산** (영 §167의2①)
 *
 * §92②2호 「양도소득금액」 단계라 기본공제(§103)보다 **먼저** 온다. 이 파일은 STEP 1
 * (종목별 순수 소득금액 파악)과 STEP 1.5(통산)를 함께 들고 있다 — 통산의 입력이
 * STEP 1 의 `rawItems` 라 둘을 가르면 중간 산물만 오가게 된다.
 *
 * [800줄 정책] `stock-transfer-aggregate.ts`(777줄)에서 추출. 반환값은 호출부가
 * **구조분해로 받아** 하류 참조가 하나도 바뀌지 않는다([[feedback_800line_split_playbook]]).
 */

import type { StockLossOffsetPart, StockTransferResult } from "./types/stock-transfer.types";
import {
  smeFlag,
  type AggregateStockItemInput,
} from "./foreign-stock-aggregate-adapter";
import { offsetLossesCore } from "@/lib/tax-engine/loss-offset-core";
import { resolveStockRateKey } from "./stock-transfer-rate-calc";
import { resolveMajorStockFlatRate } from "./stock-major-rate-era";
import { holdingGroupGains, isShortTermRateSplit } from "./lot-allocation-tax";
import { splitIncomeByHolding, type HoldingGroup } from "./lot-deduction-units";
import { BASIC_DEDUCTION_LIMIT } from "./stock-transfer-aggregate-deduction";
import type { CalcOneFn } from "./stock-transfer-aggregate-each-item";

/** 통산 단위 — 종목 하나, 단기·장기가 섞인 매수 건 종목은 세율군마다 하나 */
interface OffsetRecord {
  item: number;
  holding?: HoldingGroup;
  income: number;
  rateKey: string;
  exempt: boolean;
}

export function runStockLossOffset(inputs: AggregateStockItemInput[], calcOne: CalcOneFn) {
  // STEP 1: 각 종목 기본공제 최대 소진으로 단건 계산 (순수 소득금액 파악)
  const rawItems = inputs.map((input) =>
    // 부동산 그룹은 이미 소진됨으로 처리 → 실질적 기본공제 0 (국외주식엔 해당 축이 없다)
    calcOne(input, { realEstateGroupBasicDeductionUsed: BASIC_DEDUCTION_LIMIT }),
  );

  // STEP 1.5: §102② 양도차손 통산 (영 §167의2①) — **§92②2호 「양도소득금액」 단계**라
  //           기본공제(§103)보다 **먼저** 온다.
  //
  // 🔑 통산은 **§102① 각 호별로만** 한다. 주식(2호)과 기타자산(1호)은 서로 통산하지 못하므로
  //    코어를 **그룹마다 따로** 돌린다. 하나로 합쳐 돌리면 영 §167의2①2호의 「다른 세율 pro-rata」가
  //    호 경계를 넘어버린다(§102①후단 「다른 호의 소득금액과 합산하지 아니한다」 위반).
  //
  // 🔑 **두 그룹을 각각 돌린다** (2026-09-12 — 종전에는 주식 그룹만 돌렸다).
  //    기타자산(§94①4호)은 §102①**1호** 그룹이고 주식(§94①3호)은 **2호** 그룹이다.
  //    §102②의 경계는 「각 호별로」 **하나뿐**이고 건수·자산종류에 관한 추가 조건이 없으므로,
  //    같은 호 안의 기타자산끼리도 통산은 **명문상 강제**다.
  //
  //    종전에 기타자산이 빠져 있던 것은 아래 `processItem`의 기타자산 분기가
  //    `calculateStockTransferTaxInternal`을 입력에서 다시 돌리는 구조라 통산 소득을 주입할
  //    자리가 없었기 때문이다. 그 분기를 주식과 **같은 패치 규약**으로 바꿔 함께 해소했다.
  //    ⚠️ **둘 중 하나만 고치면 아무것도 바뀌지 않는다** — 실측으로 확인했다(계획서 §3 M1).
  //
  //    범위 밖으로 남는 것: **부동산 ↔ 기타자산 크로스 통산**. 둘 다 §102①1호지만 엔진이
  //    분리돼 경로가 없다(`cross-engine-104-5-real-estate-other-asset.plan.md` §8).
  //
  // 계획서: docs/00-pm/stock-multi-asset-filing-loss-offset.plan.md §2 G-2 · §4.2
  const groupIdx = (g: StockTransferResult["basicDeductionGroup"]): number[] =>
    rawItems.map((r, i) => ({ r, i })).filter((x) => x.r.basicDeductionGroup === g).map((x) => x.i);

  /**
   * 「같은 세율을 적용받는 자산」(영 §167의2①1호) 축은 **호출자가 정한다**.
   * `resolveStockRateKey`가 주식 4축 + 기타자산 2축(§104①1호 `other_asset_progressive` /
   * §104①9호 `other_asset_progressive_nbl`)을 모두 준다 — 기타자산 2축은 §104⑤ 버킷
   * (`"104-1-1"` / `"104-1-9"`)과 **1:1**이다.
   *
   * 🔑 「같은 세율」은 **세율 «표»** 축이지 과세표준별 marginal rate가 아니다 — 부동산 정본
   * `RateGroup`이 `"progressive"`(6~45% 누진)를 한 그룹으로 두는 것과 같은 규약이다.
   */
  /**
   * 종목별 세율축 — **여기가 단일 소스**다.
   *
   * 🔑 크로스 통산(부동산 ↔ 기타자산)도 이 값을 읽는다. 호출부가 `resolveStockRateKey`를
   *   다시 부르면 인자 셋(taxCategory·중소기업·단기보유)이 어긋날 때 **조용히 다른 축**이
   *   된다 — 그래서 배열로 한 번만 만들어 내보낸다.
   *   계획서 `docs/00-pm/cross-engine-102-2-loss-offset.plan.md` §4.3 축 1-b.
   */
  // 대주주 연혁 단일세율(ST-10)은 결과 echo 가 아니라 입력의 양도일로 고른다 — 차손 종목(과세표준 0)도 같은 축이어야 한다
  const rateKeyOf = (i: number, isShortTerm: boolean): string => {
    const category = rawItems[i].taxCategory;
    const sme = smeFlag(inputs[i]);
    const flat = resolveMajorStockFlatRate(inputs[i].transferDate, sme, isShortTerm)?.rate;
    return resolveStockRateKey(category, sme, isShortTerm, flat);
  };
  const rateKeys: string[] = rawItems.map((r, i) => rateKeyOf(i, r.isShortTermHolding));

  /** 통산 record — 세율이 보유기간으로 갈리는 매수 건 종목은 (종목, 세율군)으로 펼친다 */
  const recordsOf = (i: number): OffsetRecord[] => {
    const r = rawItems[i];
    const base = { item: i, income: r.transferIncome, rateKey: rateKeys[i], exempt: r.isExempt };
    const sme = smeFlag(inputs[i]);
    if (r.isExempt || r.lotHoldingMix !== "mixed" || !r.lotMatchingDetail || !isShortTermRateSplit(r.taxCategory, sme)) {
      return [base];
    }
    const { shortGain, totalGain } = holdingGroupGains(
      r.lotMatchingDetail,
      r.preDeemedLotsDetail?.clause1?.settlement,
    );
    const income = splitIncomeByHolding(r.transferIncome, shortGain, totalGain);
    return (["short", "long"] as const).map((holding) => ({
      ...base,
      holding,
      income: income[holding],
      rateKey: rateKeyOf(i, holding === "short"),
    }));
  };

  /** 통산 후 양도소득금액 — 그룹별 코어 결과를 종목으로 다시 묶는다. */
  const offsetIncome: number[] = rawItems.map((r) => r.transferIncome);
  /**
   * 종목별 **흡수한 차손** — 영 §167의2①1호(같은 세율군) / 2호(다른 세율군 안분).
   *
   * 코어는 이 둘을 늘 계산하는데 종전에는 **총액만 쓰고 버렸다**. 그러면 결과 화면이
   * 「내 3번 종목이 얼마를 흡수했는가」를 설명하지 못한다 — 부동산 정본은 자산별로 보여준다
   * (`PerPropertyBreakdown.lossOffsetFromSameGroup` / `…FromOtherGroup`).
   *
   * ⚠️ **통산이 실제로 일어난 종목에만 싣는다**(`undefined` 유지). 0을 채우면 결과 화면이
   *   「0원 흡수」 행을 만들어 「통산 자체가 없음」과 구분되지 않는다.
   *
   * 🔑 **종목이 다른 행만** 센다 — 종목 안 통산은 양도소득금액에 이미 반영돼 있다.
   */
  const offsetFromSame: (number | undefined)[] = rawItems.map(() => undefined);
  const offsetFromOther: (number | undefined)[] = rawItems.map(() => undefined);
  /**
   * 차손을 **내보낸** 쪽 — 흡수의 반대편이다. 혼합 종목은 순이익이어도 내보낼 수 있다.
   *
   * 🔑 종전에는 흡수(`fromSame`/`fromOther`)만 echo 했다. 그러면 신고서 18-1행이 흡수한
   *   종목에만 값을 싣고 차손 종목은 비어, **가로 합계가 맞지 않는다**
   *   (`18행 62,000,000 + 18-1행 −20,000,000 ≠ 19행 62,000,000` — 제보).
   *
   * ⚠️ 화면에서 역산하지 못한다 — 소멸분의 **종목별 귀속**을 코어만 알기 때문이다
   *   ([[feedback_aggregate_display_rederives_engine_value]]). 그래서 엔진이 내보낸다.
   */
  const offsetGivenAway: (number | undefined)[] = rawItems.map(() => undefined);
  /** 통산되지 못하고 **소멸**한 차손 (양도소득에 결손금 이월 없음) */
  const offsetExpired: (number | undefined)[] = rawItems.map(() => undefined);
  /** 종목 간 통산에 참여한 혼합 종목의 세율군별 결과 — 세액과 화면이 읽는다 */
  const offsetParts: (StockLossOffsetPart[] | undefined)[] = rawItems.map(() => undefined);

  const runOffset = (idx: number[]) => {
    const records = idx.flatMap(recordsOf);
    const core = offsetLossesCore(records);
    /** ⚠️ `core.rows` 의 from/to 는 **record 인덱스**다 */
    const cross = core.rows.filter((row) => records[row.from].item !== records[row.to].item);
    const total = (rows: typeof cross) => rows.reduce((s, row) => s + row.amount, 0);

    idx.forEach((i) => {
      const own = records.map((rec, k) => ({ rec, k })).filter((x) => x.rec.item === i);
      offsetIncome[i] = own.reduce((s, x) => s + core.incomeAfterOffset[x.k], 0);
      if (cross.length === 0) return;

      const received = cross.filter((row) => records[row.to].item === i);
      const given = total(cross.filter((row) => records[row.from].item === i));
      offsetFromSame[i] = total(received.filter((row) => row.scope === "same_group"));
      offsetFromOther[i] = total(received.filter((row) => row.scope === "other_group"));

      const income = rawItems[i].transferIncome;
      if (income < 0 || given > 0) offsetGivenAway[i] = given;
      const expired = offsetIncome[i] - income + total(received) - given;
      if (expired > 0) offsetExpired[i] = expired;

      if (own.length < 2 || (received.length === 0 && given === 0)) return;
      offsetParts[i] = own.map(({ rec, k }) => {
        const out = total(core.rows.filter((row) => row.from === k));
        return {
          holding: rec.holding!,
          incomeBefore: rec.income,
          fromSameGroup: core.fromSame[k],
          fromOtherGroup: core.fromOther[k],
          givenAway: out,
          expired: Math.max(0, -rec.income - out),
          incomeAfter: core.incomeAfterOffset[k],
        };
      });
    });
    return { totalOffset: total(cross), unusedLoss: core.unusedLoss };
  };

  const stockIdx = groupIdx("stock");
  const otherAssetIdx = groupIdx("real_estate_and_other_asset");
  const stockOffset = runOffset(stockIdx);
  const otherAssetOffset = runOffset(otherAssetIdx);

  /** 종목별 흡수액 echo — 통산이 없던 그룹이면 아무것도 싣지 않는다. */
  const lossOffsetEcho = (i: number) =>
    offsetFromSame[i] === undefined
      ? {}
      : {
          lossOffsetFromSameGroup: offsetFromSame[i],
          lossOffsetFromOtherGroup: offsetFromOther[i],
          // 내보낸 종목에만 실린다(흡수만 한 이익 종목은 `undefined` 유지 — 「0원 유출」 행을 만들지 않는다)
          lossOffsetGivenAway: offsetGivenAway[i],
          lossOffsetExpired: offsetExpired[i],
          ...(offsetParts[i] ? { lossOffsetParts: offsetParts[i] } : {}),
        };

  return {
    rawItems,
    stockIdx,
    stockOffset,
    otherAssetOffset,
    offsetIncome,
    lossOffsetEcho,
    offsetParts,
    rateKeys,
  };
}
