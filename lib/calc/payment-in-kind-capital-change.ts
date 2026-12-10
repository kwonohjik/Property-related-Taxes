/**
 * 물납 수납가액 증자·감자 입력(상증령 §75①1호 · 상증칙 §20의2) — 폼 문자열 → 엔진 입력, 입력 오류.
 * 검증(⑧ InheritanceTaxFormErrors)과 결과 블록(PaymentInKindAcceptanceBlock)이 같은 기준을 쓰도록 한 곳에 둔다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { parseDecimal } from "@/lib/calc/number-parse";
import type {
  CapitalChangeEvent,
  CapitalChangeKind,
} from "@/lib/tax-engine/types/inheritance-payment-in-kind.types";

export interface CapitalChangeFormRow {
  kind: CapitalChangeKind;
  ratio: string;
  amount: string;
  excluded: boolean;
}

export const isIssueKind = (k: CapitalChangeKind) => k === "free_issue" || k === "paid_issue";
export const isPaidKind = (k: CapitalChangeKind) => k === "paid_issue" || k === "paid_reduction";

export function toCapitalChangeEvents(rows: CapitalChangeFormRow[]): CapitalChangeEvent[] {
  return rows.map((r) => ({
    kind: r.kind,
    ratio: parseDecimal(r.ratio),
    perShareAmount: isPaidKind(r.kind) ? parseAmount(r.amount) : 0,
    excluded: isIssueKind(r.kind) && r.excluded,
  }));
}

/** 증자·감자 입력 오류 — 없으면 빈 배열 */
export function capitalChangeIssues(rows: CapitalChangeFormRow[], currentShares: string): string[] {
  const issues: string[] = [];
  if (rows.length === 0) {
    issues.push("증자·감자를 1건 이상 추가하세요(없으면 「증자·감자 있음」을 끄세요).");
  }
  rows.forEach((r, i) => {
    const n = `증자·감자 ${i + 1}번째`;
    const ratio = parseDecimal(r.ratio);
    if (!(ratio > 0)) {
      issues.push(`${n}: ${isIssueKind(r.kind) ? "구주식 1주당 신주배정수" : "구주식 1주당 감자주식수"}를 0보다 크게 입력하세요.`);
    } else if (!isIssueKind(r.kind) && ratio >= 1) {
      issues.push(`${n}: 구주식 1주당 감자주식수는 1보다 작아야 합니다.`);
    }
    if (isPaidKind(r.kind) && !(parseAmount(r.amount) > 0)) {
      issues.push(`${n}: ${r.kind === "paid_issue" ? "신주 1주당 주금납입액" : "1주당 지급금액"}을 입력하세요.`);
    }
  });
  if (!(parseAmount(currentShares) > 0)) {
    issues.push("증자·감자 후 물납 신청 시점 보유 주식 수를 입력하세요.");
  }
  return issues;
}
