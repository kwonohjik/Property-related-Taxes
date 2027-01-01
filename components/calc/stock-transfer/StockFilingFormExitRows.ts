/**
 * 별지 제84호서식 — **국외전출세 전용 행** 빌더 (25-E1~E4 공제·가산세 · 31-E1~E3 납부유예)
 *
 * `StockFilingFormTableHelpers.ts`가 800줄 정책을 넘겨 분리했다. 이음매는 **국외전출세 전용**이다 —
 * 국외전출세는 다종목이 될 수 없어(§118의10④ 별도 그룹) 단건 값만 쓴다.
 * 반환값은 실제로 넣은 행 수다(행 수 가드가 쓴다).
 */

import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { RowDef } from "./StockFilingFormTableHelpers";

/**
 * ── 국외전출세 전용 공제·가산세 (25-E1~25-E4 · 조건부) ─────────────
 *
 * 국내 양도에 **대응 항목이 없어** 본행에 실을 수 없는 것들이다. 이 행들이 없으면
 * 25행 산출세액과 29행 결정세액이 어긋나 **서식이 자기모순**이 된다
 * (엔진: 결정세액 = 산출세액 − 조정공제 − §118의13 − §118의14 + §118의15④ 가산세).
 *
 * ⚠️ 값이 있을 때만 행을 만든다 — 0을 채우면 「공제 0원」과 「공제 자체가 없음」이
 *   구분되지 않는다(18-1·18-2 행의 기존 규약과 같다).
 */
export function pushExitCreditRows(
  rows: RowDef[],
  result: StockTransferResult,
  val: (v: number | string) => Record<string, number | string | null>,
): number {
  if (!result.exitDetail) return 0;
  const d = result.exitDetail;
  let n = 0;

  // 항목명만 — 근거 조문은 `labelNote`(신고서 항목 주석)로(2026-12-18 · 신고서 양식은 항목명·금액만)
  const pushExitRow = (label: string, labelNote: string, v: number | undefined) => {
    if (v === undefined || v <= 0) return;
    rows.push({ label, labelNote, values: val(v), indent: true });
    n += 1;
  };

  // §118의12① 조정공제 — 실양도가가 출국일 시가보다 낮을 때 그 차액분 세액을 뺀다.
  pushExitRow("25-E1. 조정공제", "§118의12①", d.adjustmentDeduction);
  // §118의13① 외국납부세액공제 — 실제 양도국에 낸 세액.
  pushExitRow("25-E2. 외국납부세액공제", "§118의13①", d.foreignTaxCreditApplied);
  // §118의14① 비거주자의 국내원천소득 세액공제.
  pushExitRow("25-E3. 비거주자 국내원천소득 세액공제", "§118의14①", d.domesticTaxCreditApplied);
  // §118의15④ — 「… 100분의 2에 상당하는 금액을 **산출세액에 더한다**」. 공제가 아니라 가산이다.
  pushExitRow("25-E4. 보유현황 미신고 가산세", "§118의15④ — 액면금액 2%", d.holdingsReportPenalty);
  return n;
}

/**
 * ── 30행 지방소득세 — 국외전출세 전용 `labelNote` ──────────────
 *
 * 2호(국외주식)는 §103의3⑧ 표 직독, 1호는 산출세액의 10%다. 경정 공제(조정·외국납부·비거주자)가 있으면
 * 지방세법 §103의2 순서(지방 산출세액 − 공제액의 10%)로 적는다. 해당 없으면 `undefined` — 공용 문구를 쓴다.
 */
export function exitLocalTaxLabelNote(result: StockTransferResult): string | undefined {
  const d = result.exitDetail;
  if (!d) return undefined;
  if (d.localIncomeTaxAlternative !== undefined) {
    return (d.localIncomeTaxCredit ?? 0) > 0
      ? "지방세법 §103의3 — 과세표준에 지방세법 §103의3⑧ 표 적용 − 조정·외국납부·비거주자 공제 × 10% (지방세특례제한법 §167의2①), 10원 절사"
      : "지방세법 §103의3 — 과세표준에 지방세법 §103의3⑧ 표 적용, 10원 절사";
  }
  const credited =
    (d.adjustmentDeduction ?? 0) + (d.foreignTaxCreditApplied ?? 0) + (d.domesticTaxCreditApplied ?? 0) > 0;
  return credited ? "지방세법 §103의3 — 산출세액 × 10% − 조정·외국납부·비거주자 공제 × 10%, 10원 절사" : undefined;
}

/**
 * ── §118의16 납부유예 (31-E1~E3 · 조건부) ─────────────────────
 *
 * 🔑 납부유예는 **세액을 줄이지 않는다** — 출국일부터 실제 양도까지 납부 **시기**를 미루는
 *   것이다(§118의16①). 그래서 31행 총 납부세액 **뒤**에 오고 그 값을 건드리지 않는다.
 *   위 25-E1~E4(공제·가산세)와 성격이 다르므로 자리도 가른다.
 *
 * ⚠️ 값이 있을 때만 행을 만든다 — 0을 채우면 「유예 0원」과 「유예 신청 자체가 없음」이
 *   구분되지 않는다(25-E 계열과 같은 규약).
 */
export function pushExitDeferralRows(
  rows: RowDef[],
  result: StockTransferResult,
  val: (v: number | string) => Record<string, number | string | null>,
): number {
  if (!result.exitDetail) return 0;
  const d = result.exitDetail;
  if (d.deferredTaxAmount <= 0) return 0;
  let n = 0;

  rows.push({
    label: "31-E1. 납부유예 신청 세액",
    labelNote: "§118의16① — 세액 감면이 아니라 납부 시기 유예",
    values: val(d.deferredTaxAmount),
    indent: true,
  });
  n += 1;

  // §118의16② 「5년(국외유학 등 대통령령으로 정하는 사유 … 10년)」
  rows.push({
    label: "31-E2. 납부유예 기간",
    labelNote: "§118의16② — 실제 양도 시 §118의16③",
    values: val(`${d.deferralYears}년`),
    indent: true,
  });
  n += 1;

  // §118의16④ 「… 납부유예를 받은 기간에 대한 이자상당액을 가산하여 납부하여야 한다」
  if (d.deferralInterest !== undefined && d.deferralInterest > 0) {
    rows.push({
      label: "31-E3. 납부유예 이자상당액",
      labelNote: "§118의16④ — 납부 시 가산",
      values: val(d.deferralInterest),
      indent: true,
    });
    n += 1;
  }
  return n;
}
