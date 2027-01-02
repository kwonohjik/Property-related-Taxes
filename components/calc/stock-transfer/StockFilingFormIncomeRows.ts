/**
 * 별지 제84호서식 — **양도차익·통산·양도소득금액 구간(18~19행)** 행 빌더.
 *
 * `StockFilingFormTableHelpers.ts`에서 옮겼다(800줄 정책 — `StockFilingFormAssetCostRows.ts`와 같은 구간 빌더).
 */

import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { RowDef } from "./StockFilingFormTableHelpers";
import type { FilingRowCtx } from "./StockFilingFormAssetCostRows";

type IncomeRowCtx = Pick<FilingRowCtx, "result" | "aggregate" | "val"> & {
  isMulti: boolean;
  /** 행 게이트가 보는 종목 — 다종목이면 전부 */
  filingItems: StockTransferResult[];
  /** 비과세 종목 열을 비운다 */
  taxable: <T>(fn: (item: StockTransferResult) => T) => (item: StockTransferResult) => T | null;
};

/** @returns 18-2행·18-3행을 넣었는가(행 수 가드가 쓴다) */
export function pushIncomeRows(rows: RowDef[], ctx: IncomeRowCtx): { hasExpiredLossRow: boolean; hasExemptColumn: boolean } {
  const { result, aggregate, val, isMulti, filingItems, taxable } = ctx;

  // ── [E] 양도차익·소득금액 (18~19) ─────────────────────────────

  // 18. 양도차익 — **통산 «전»**.
  //
  // 🔑 `item.transferIncome`을 쓰면 안 된다. 다자산 경로에서 그 값은
  //    `stock-transfer-aggregate.ts:429-431`이 **통산 후로 갈아끼운** 것이라, 이 행이
  //    자기 라벨의 산식(①−②−③)과 어긋나고 바로 아래 18-1행이 **이중 차감처럼** 읽힌다
  //    (`18행 + 18-1행 ≠ 19행`). 통산 «전» 값은 엔진이 `transferIncomeBeforeOffset`으로
  //    이미 내보낸다(`aggregate.ts:473-477` — 5개 return 을 한 자리에서 덮어 **조건 없이** 실린다).
  //
  // ⚠️ 합계 열도 **같은 축**이어야 한다. `agg.totalTransferIncome`은 통산 후 합계라
  //    차손이 전액 흡수되는 케이스에서만 우연히 일치하고, **잔여 차손이 소멸하는 케이스**
  //    (`unusedLoss > 0`)에서는 갈린다 — anchor V-1b 실측: 라벨 산식 −20,000,000 vs 현행 0.
  //
  // ⚠️ optional 필드라 `??` fallback 을 둔다 — 단건 경로(`aggregate` 없음)는 애초에 통산이
  //    없어 `transferIncome`이 곧 통산 전 값이다(anchor A-3 이 고정).
  const incomeBeforeOffset = (r: StockTransferResult) =>
    r.transferIncomeBeforeOffset ?? r.transferIncome;

  rows.push({
    label: "18. 양도차익",
    labelNote: "①−②−③",
    values: val(
      result.transferIncome,
      (agg) => agg.items.reduce((s, r) => s + incomeBeforeOffset(r), 0),
      (item) => incomeBeforeOffset(item),
    ),
    highlight: true,
  });

  // 18-1. 양도차손 통산 (§102② · 시행령 §167의2) — 다자산 모드에서 통산이 일어난 경우만.
  //   부동산 정본이 `calculationSteps`에 한 행으로 노출하는 것과 대칭이다
  //   (`transfer-tax-aggregate.ts` 「양도차손 통산 (§102② · 시행령 §167의2)」).
  //   잔여 차손은 **소멸**한다(양도소득에 결손금 이월 없음) — 그 사실을 라벨에 남긴다.
  //   ⚠️ 엔진 `lossOffset` 은 **§102① 호별**(주식 2호 / 기타자산 1호)로 나뉜다. 별지 제84호서식은
  //      이 자리에 행이 **하나**뿐이므로 두 호를 더해 싣는다 — 호별 분해는 결과 화면
  //      (`StockAggregateSummaryCard`)이 보여준다. 합산해도 「호를 넘어 통산했다」는 뜻이
  //      **아니다**(통산 자체는 엔진이 호별로만 했다).
  let hasExpiredLossRow = false;
  if (aggregate?.aggregated.lossOffset) {
    const lo = aggregate.aggregated.lossOffset;
    // 18-1 합계는 이제 **종목 열의 합**으로 낸다(흡수와 유출이 상쇄돼야 하므로) —
    // `lo.*.totalOffset`(흡수분만)은 더 이상 쓰이지 않는다.
    const unusedLoss = lo.stock.unusedLoss + lo.real_estate_and_other_asset.unusedLoss;
    /**
     * 종목 열 = 흡수는 **음수**(소득이 줄었다), 유출은 **양수**(차손이 나갔다).
     *
     * 🔴 종전에는 유출 쪽을 `null`로 비웠다. 그래서 열 방향은 맞는데
     *   (`24,600,000 − 6,000,000 = 18,600,000`) **가로 합계가 어긋났다**:
     *   `18행 62,000,000 + 18-1행 −20,000,000 = 42,000,000 ≠ 19행 62,000,000` (제보).
     *   유출을 양수로 실으면 합계 열이 0이 되어 `18 + 18-1 = 19`가 성립한다.
     *
     * ⚠️ 합계 열도 **종목 열의 합**으로 바꾼다. `-totalOffset`은 흡수분만 세므로 유출과
     *   상쇄되지 않는다.
     */
    const offsetCell = (item: StockTransferResult): number | null => {
      const absorbed =
        (item.lossOffsetFromSameGroup ?? 0) + (item.lossOffsetFromOtherGroup ?? 0);
      const given = item.lossOffsetGivenAway ?? 0;
      // 단기·장기가 섞인 종목은 차손을 내보내면서 다른 종목 차손을 흡수할 수 있다 — 순액을 싣는다
      return absorbed > 0 || given > 0 ? given - absorbed : null;
    };

    rows.push({
      label: "18-1. 양도차손 통산",
      labelNote: "§102②·영 §167의2",
      values: val(
        0,
        (agg) => agg.items.reduce((s, r) => s + (offsetCell(r) ?? 0), 0),
        offsetCell,
      ),
    });

    /**
     * 18-2. 통산되지 못한 차손 **소멸** — 「통산」이 아니므로 18-1과 가른다.
     *
     * 양도소득에는 결손금 이월이 없다. 소멸분까지 더해야 차손 종목의 19행이 0이 된다
     * (`−30,000,000 + 10,000,000 + 20,000,000 = 0`).
     *
     * ⚠️ **소멸이 없으면 행 자체를 만들지 않는다** — 0을 채우면 「소멸 0원」과 「소멸 자체가
     *   없음」이 구분되지 않는다(18-1의 기존 규약과 같다). 종전에는 이 사실이 18-1 라벨의
     *   문구로만 있었다.
     */
    if (unusedLoss > 0) {
      hasExpiredLossRow = true;
      rows.push({
        label: "18-2. 통산되지 못한 차손 소멸 (이월 불가)",
        values: val(
          0,
          (agg) => agg.items.reduce((s, r) => s + (r.lossOffsetExpired ?? 0), 0),
          (item) => item.lossOffsetExpired ?? null,
        ),
      });
    }
  }

  // 18-3. 비과세 종목 양도차익 — 다종목에서 비과세 종목이 섞였을 때만. 엔진 합계(19행)가 빼는 몫을 드러내
  //       18 + 18-1 + 18-2 + 18-3 = 19가 합계 열에서 성립하게 한다(종목 열은 그 종목의 18행을 상쇄).
  const hasExemptColumn = isMulti && filingItems.some((i) => i.isExempt);
  if (hasExemptColumn) {
    const exemptCell = (item: StockTransferResult) => (item.isExempt ? -incomeBeforeOffset(item) : null);
    rows.push({
      label: "18-3. 비과세 종목 양도차익(차손) 합산 제외분",
      labelNote: "차익은 빼고 차손은 되돌림",
      values: val(null, (agg) => agg.items.reduce((s, r) => s + (exemptCell(r) ?? 0), 0), exemptCell),
    });
  }

  // 19. 양도소득금액 (LTHD 미적용 — 주식은 동일)
  rows.push({
    label: "19. 양도소득금액",
    labelNote: "= 양도차익, 장특공제 없음",
    values: val(
      result.transferIncome,
      (agg) => agg.totalTransferIncome,
      taxable((item) => item.transferIncome),
    ),
    highlight: true,
    separatorAfter: true,
  });

  return { hasExpiredLossRow, hasExemptColumn };
}
