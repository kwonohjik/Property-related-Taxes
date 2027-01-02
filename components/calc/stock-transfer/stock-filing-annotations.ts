/**
 * 주식 신고서 항목 주석 — 신고서 양식에서 뺀 항목명 괄호(조문·산식·설명)와 표 아래 안내를 「항목 — 주석」 줄로 모은다.
 *
 * 신고서 양식에는 항목명과 금액만 둔다(2026-12-18 사용자 요청 · 계획서 `filing-form-annotation-cleanup.plan.md` P3).
 * 결과 화면 「핵심 결과」 카드가 「신고서 항목 주석」으로 싣는다(`StockFilingAnnotations`).
 */
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { buildRows, deriveColumns, type StockAggregateMeta } from "./StockFilingFormTableHelpers";

/**
 * 국외전출세 2호·혼합의 지방소득세 주석 — 「신고서 항목 주석」 두 경로(25행 표 · 세율구분별 표)가 같은 문장을 쓴다.
 * 경정 세액공제(`credit`)가 있으면 지방세법 §103의2 순서(지방 산출세액 − 공제)로 적는다. 금액은 엔진 echo다.
 */
export function exitForeignLocalTaxNote(tax: {
  localIncomeTax: number;
  alternative: number;
  beforeCredit?: number;
  credit?: number;
}): string {
  const n = (v: number) => v.toLocaleString("ko-KR");
  const head = "지방소득세: 국외주식(§118의11 2호) 과세분은 지방세법 §103의3⑧ 표를 과세표준에 직독";
  const tail = `${n(tax.alternative)}이며, 표가 호 구분 없는 단일표라 두 값이 다를 수 있어 확인 필요.`;
  if (tax.credit !== undefined && tax.credit > 0 && tax.beforeCredit !== undefined) {
    return `${head}합니다. 지방 산출세액 ${n(tax.beforeCredit)}에서 경정 공제의 10% ${n(tax.credit)}(지방세특례제한법 §167의2①)를 뺀 값(${n(tax.localIncomeTax)}), 10원 미만 절사. 참고값 — (산출세액 − 경정 공제) × 10%는 ${tail}`;
  }
  return `${head}한 값(${n(tax.localIncomeTax)}), 10원 미만 절사. 참고값 — 산출세액 × 10%는 ${tail}`;
}

export function stockFilingAnnotationLines(result: StockTransferResult, aggregate?: StockAggregateMeta): string[] {
  const { columns } = deriveColumns(result, aggregate);
  const rows = buildRows(result, columns, aggregate);
  const lines = rows.flatMap((r) => (r.labelNote ? [`${r.label.trim()} — ${r.labelNote}`] : []));
  lines.push("금액 단위: 원. 본세·가산세 10원 미만 절사 (국고금 관리법 §47①).");
  const exit = result.exitDetail;
  if (exit?.localIncomeTaxAlternative !== undefined) {
    lines.push(
      exitForeignLocalTaxNote({
        localIncomeTax: result.localIncomeTax,
        alternative: exit.localIncomeTaxAlternative,
        beforeCredit: exit.localIncomeTaxBeforeCredit,
        credit: exit.localIncomeTaxCredit,
      }),
    );
  }
  lines.push("신고서 양식 표는 참고용입니다. 실제 신고는 양도소득세 과세표준 신고서(별지 제84호 서식)를 사용하세요.");
  return lines;
}
