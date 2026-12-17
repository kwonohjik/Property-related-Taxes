/**
 * 제15호(소득금액조정합계표) 과목 → 별지 부표3 제6쪽 칸 사전 — 계획 §3.5 「기계 매핑」 · 설계 §7.6.
 *
 * - 키는 **(측, 과목)**이다. 같은 「업무용승용차」라도 손금산입 측은 ⑤(이월 손금산입 — §27의2③④), 손금불산입 측은 ⑱이다.
 * - 사전에 걸리지 않은 행은 질문(J-4)으로 올린다 — 단 **문서로 답이 정해지는 행은 묻지 않는다(D-18)**:
 *   손금산입·익금불산입 측 행(⑩~⑰은 「손금에 산입되지 아니한 금액」을 빼는 칸 — 상증령 §56④2호) ·
 *   손금불산입 측 유보 행 중 일시적 차이 과목(충당금·감가상각·미수수익·미확정비용·선급비용·퇴직급여·재고평가·대손).
 *   사전에 없는 과목·유보가 아닌 처분은 계속 묻는다(조용히 빠지는 행 방지 — 계획 5회차).
 * - 「법인세등」은 어느 칸에도 넣지 않는다(⑧·⑨와 이중 차감).
 */
import type { FiscalYearAdjustment } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

export type FyAmountField = Exclude<keyof FiscalYearAdjustment, "fiscalYearLabel" | "fiscalYearEndDate" | "fiscalYearStartDate">;

export type Form15Side = "addback" | "deduction";

export type Form15Rule =
  /** 칸에 바로 넣는다 */
  | { side: Form15Side; pattern: RegExp; mode: "auto"; target: FyAmountField }
  /** 처분이 기타사외유출이면 바로, 그 밖의 처분이면 J-13(⑯ — 법인세령 §106①3호나) */
  | { side: Form15Side; pattern: RegExp; mode: "auto_if_other_outflow"; target: FyAmountField }
  /** 어느 칸에도 넣지 않는다 */
  | { side: Form15Side; pattern: RegExp; mode: "exclude" }
  /** J-4로 묻되 후보 칸을 보여 준다(⑭ §26 과다경비 등 — 확정은 답) */
  | { side: Form15Side; pattern: RegExp; mode: "j4_suggest"; target: FyAmountField };

/** 과목 비교 전 공백을 지운다(「업무용 승용차」 = 「업무용승용차」) */
export const normalizeAccount = (s: string) => s.replace(/\s+/g, "");

/** 위에서부터 처음 맞는 규칙을 쓴다 — 순서가 의미를 가진다 */
export const FORM15_RULES: readonly Form15Rule[] = [
  { side: "addback", pattern: /^법인세(등|비용)?$/, mode: "exclude" },
  // ② 법인세법 §18 4호 · 국세기본법 §52 법정 명칭
  { side: "deduction", pattern: /환급금이자|국세환급가산금|지방세환급가산금/, mode: "auto", target: "addRefundInterest" },
  { side: "deduction", pattern: /수입배당금/, mode: "auto", target: "addLossFromDividend" },
  { side: "deduction", pattern: /업무용승용차/, mode: "auto", target: "addCarriedCarPayment" },
  { side: "addback", pattern: /업무용승용차/, mode: "auto", target: "subNonBusinessCarExpenses" },
  { side: "addback", pattern: /비지정기부금/, mode: "auto", target: "subDonationExcess" },
  { side: "addback", pattern: /기업업무추진비|접대비/, mode: "auto_if_other_outflow", target: "subEntertainmentExcess" },
  // ⑲ 법인세법 §28①1~4호·②
  { side: "addback", pattern: /지급이자|채권자불분명|비실명|건설자금이자/, mode: "auto", target: "subInterestPayment" },
  // ⑭ 법인세법 §26 1~5호 — 확정은 J-4
  { side: "addback", pattern: /임원.*(상여|퇴직)|한도초과.*(상여|퇴직)|과다|공동경비|복리후생/, mode: "j4_suggest", target: "subExcessiveExpenses" },
];

export function matchForm15Rule(side: Form15Side, account: string): Form15Rule | undefined {
  const a = normalizeAccount(account);
  return FORM15_RULES.find((r) => r.side === side && r.pattern.test(a));
}

export const isOtherOutflow = (disposition: string) => normalizeAccount(disposition) === "기타사외유출";

/** 일시적 차이(유보) 과목 — 손금불산입 측이라도 처분이 유보면 ⑩~⑰ 대상이 아니다(D-18) */
const TEMP_DIFF_ACCOUNT = /충당(금|부채)|감가상각|미수수익|미확정비용|선급비용|퇴직(급여|연금)|재고자산평가|대손/;
const isRetained = (disposition: string) => /유보/.test(normalizeAccount(disposition));

/** 사전에 없는 제15호 행을 J-4로 물어야 하는가(D-18) */
export function needsJ4(side: Form15Side, account: string, disposition: string): boolean {
  if (side === "deduction") return false;
  return !(isRetained(disposition) && TEMP_DIFF_ACCOUNT.test(normalizeAccount(account)));
}

/** 손금산입 측 감가상각 행 — J-9 (b) 「§32① 추인액」 참고 금액 */
export const isDepreciationReversal = (side: Form15Side, account: string) => side === "deduction" && /감가상각/.test(normalizeAccount(account));
