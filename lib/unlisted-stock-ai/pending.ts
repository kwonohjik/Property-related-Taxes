/**
 * 매핑이 정하지 못하고 남긴 자리 — 질문(J-n) 또는 금액 확인. 답을 받아 칸을 채우는 것은 PR-3c(`apply`).
 * 「모름」 선택지는 없다(D-11) — 남은 자리가 하나라도 있으면 종목을 만들지 않는다.
 */
import type { FyAmountField } from "./mapping-dictionary";

export type PendingCode =
  /** 제15호 미분류 행의 성격(⑩~⑰ 또는 차감 대상 아님) */
  | "J-4"
  /** ⑳ 감가상각 시인부족액·추인액 · ⑥㉑ 외화환산손익 (연도별) */
  | "J-9"
  /** 법인세 경정·수정신고 (연도별 — ⑧·⑨) */
  | "J-10"
  /** 검산·인쇄 오기 — 값 선택 */
  | "J-12"
  /** 처분이 기타사외유출이 아닌 기업업무추진비 행 */
  | "J-13"
  /** 제3호 07(이월결손금) ≠ 0인 연도의 법인세액 */
  | "J-14"
  /** 외국법인세액 (연도별) */
  | "J-15"
  /** 문서에 금액이 없어 직접 넣어야 하는 칸 */
  | "missing_amount";

export type PendingItem = {
  /** 연도·문서·행까지 포함한 고정 키 — 답을 다시 붙일 때 쓴다 */
  id: string;
  code: PendingCode;
  fiscalYearEnd?: string;
  docKey?: string;
  /** 제15호 행 번호(0부터) */
  rowIndex?: number;
  account?: string;
  disposition?: string;
  /** 문서에 적힌 금액(인쇄 오기면 null) */
  amount?: number | null;
  quote?: string;
  /** 대상 칸 — 정해져 있거나 사전이 제안하는 칸 */
  field?: FyAmountField;
};
