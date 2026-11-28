/**
 * 국외주식 분할 수령 장기할부조건 판정 — ⑤ 화면 안내 · ⑧ validate · ⑫ Zod 공용 입구.
 *
 * 판정 자체는 엔진 leaf `judgeLongTermInstallment`(소칙 §78③)이 한다 — 여기는 폼 문자열·API 본문(문자열 또는 Date)을
 * 날짜로 바꿔 넘기기만 한다(판정 로직 복제 금지 — single-source-engine-helper).
 *
 * 날짜를 읽을 수 없으면(양도일 미입력 · 어느 행의 날짜가 비었거나 잘못됨) `null` — 판정 불가.
 * 판정 불가는 «장기할부조건 아님»과 **같게** 다룬다(⑧⑫ 모두 행별 환율을 요구) — 날짜 오류는 그 칸의 필수 검증이 따로 막는다.
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import {
  judgeLongTermInstallment,
  type LongTermInstallmentJudgment,
} from "@/lib/tax-engine/stock-transfer/foreign-stock-installment";

export function foreignInstallmentJudgment(
  transferDate: unknown,
  rows: ReadonlyArray<{ receiptDate: unknown; isDownPayment?: boolean }> | undefined,
): LongTermInstallmentJudgment | null {
  const t = toOptionalDate(transferDate);
  if (!t || !rows || rows.length === 0) return null;
  const receipts: { receiptDate: Date; isDownPayment?: boolean }[] = [];
  for (const r of rows) {
    const d = toOptionalDate(r.receiptDate);
    if (!d) return null;
    receipts.push({ receiptDate: d, isDownPayment: r.isDownPayment === true });
  }
  return judgeLongTermInstallment({ transferDate: t, receipts });
}
