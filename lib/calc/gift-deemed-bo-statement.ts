/**
 * §45의4 손익 명세(별지 제10호의4서식 부표4 · 부표3 ⑥⑦·⑬⑭) — 폼 문자열 → 엔진 입력, 화면 검증(⑧).
 * 엔진이 이익을 계산하는 식은 `boEffectiveProfitFields`(lib/tax-engine/gift-deemed/business-opportunity-calc.ts) 하나다.
 */
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import type { BoProfitStatement } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";
import type { BoStatementForm } from "@/components/calc/deemed-gift/deemed-form-phase3";

type Mode = "division" | "sales_ratio";
// 옛 저장 정산 행에는 명세가 없다 — 빈칸으로 읽는다
const NONE: BoStatementForm = { totalCost: "", totalSga: "", divisionCost: "", divisionSga: "", adjPlus: "", adjMinus: "" };

export function buildBoStatement(mode: Mode, totalSales: string, divisionSales: string, st: BoStatementForm | undefined): BoProfitStatement {
  const s = st ?? NONE;
  return {
    totalSales: parseAmount(totalSales),
    totalCostOfSales: parseAmount(s.totalCost),
    totalSga: parseAmount(s.totalSga),
    divisionSales: parseAmount(divisionSales),
    ...(mode === "division" ? { divisionCostOfSales: parseAmount(s.divisionCost), divisionSga: parseAmount(s.divisionSga) } : {}),
    adjustmentPlus: parseAmount(s.adjPlus),
    adjustmentMinus: parseAmount(s.adjMinus),
  };
}

/** ⑧ — 빈칸은 막는다(0이면 0을 넣는다). `row`는 정산 행 안내 접두어(「정산 사업연도 1행의 」) */
export function boStatementFormError(mode: Mode, totalSales: string, divisionSales: string, st: BoStatementForm | undefined, row = ""): string | null {
  const s = st ?? NONE;
  const blank = (v: string) => v.trim() === "";
  if (parseAmount(totalSales) <= 0) return `${row}총매출액을 입력하세요`;
  if (blank(s.totalCost)) return `${row}총매출원가를 입력하세요 (없으면 0)`;
  if (blank(s.totalSga)) return `${row}판매관리비를 입력하세요 (없으면 0)`;
  if (blank(divisionSales)) return `${row}사업기회를 제공받은 부문의 매출액을 입력하세요`;
  if (parseAmount(divisionSales) > parseAmount(totalSales)) return `${row}부문 매출액이 총매출액보다 클 수 없습니다`;
  if (mode === "division") {
    if (blank(s.divisionCost)) return `${row}부문 매출원가를 입력하세요 (없으면 0)`;
    if (blank(s.divisionSga)) return `${row}부문 판매관리비를 입력하세요 (없으면 0)`;
  } else if (parseAmount(divisionSales) <= 0 && row === "") return "사업기회를 제공받은 부문의 매출액을 입력하세요";
  if (blank(s.adjPlus) || blank(s.adjMinus)) return `${row}세무조정 가산·차감액을 입력하세요 (없으면 0)`;
  return null;
}
