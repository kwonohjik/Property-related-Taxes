/**
 * 판정 메뉴 ⑧ 오류 → 입력칸 이동 (리뷰 I-11). 이동 자체는 계산기와 같은 `jumpToIssueField`다.
 *
 * 명부 행 안의 칸(`houses.N.x`·`presaleRights.N.x`)은 편집기 안에 있어 화면에 없다 — 그 행으로, 행도 없으면 명부로 보낸다.
 */
import { jumpToIssueField } from "@/components/calc/transfer/validation-jump";
import type { ValidationIssue } from "@/lib/calc/transfer-tax-validate";

const ALIAS: Record<string, string> = {
  unavoidableOutsideCapitalSpecial: "houses",
  rentalHousingException: "rentalHousingException.scenario",
};

export function judgmentErrorAnchors(field: string): string[] {
  const row = /^(houses|presaleRights)\.(\d+)/.exec(field);
  return [ALIAS[field] ?? field, ...(row ? [row[0], row[1]] : [])];
}

export function jumpToJudgmentError(issue: ValidationIssue): void {
  if (!issue.field) return;
  for (const field of judgmentErrorAnchors(issue.field)) {
    if (jumpToIssueField({ ...issue, field: field as ValidationIssue["field"] })) return;
  }
}
