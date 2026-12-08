/**
 * 상속세 기본 입력 모드(협의분할 OFF)의 장례비·「공과금+채무」 엔진 입력값 — 단일 소스.
 *
 * 폼 ④ 변환(`InheritanceTaxForm.buildInput`)과 부표3 빌더(`buildBuppyo3Data` legacy 인자 — 화면·PDF)가
 * 같은 값을 쓰도록 둔다. 협의분할 행(debtItems)이 하나라도 있으면 엔진은 이 값을 쓰지 않는다(undefined).
 */
import type { DebtItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { parseAmount } from "@/lib/calc/number-parse";

/** 엔진 legacy 경로(inheritance-tax-estate-steps STEP 3 else 분기) 입력과 같은 모양 */
export interface LegacyFuneralDebtInput {
  funeralExpense: number;
  /** §9②2호 봉안시설·자연장지 금액 — 빈칸이면 undefined(엔진은 funeralIncludesBongan 구 로직) */
  funeralBonganExpense?: number;
  funeralIncludesBongan: boolean;
  /** 공과금+채무 합계(미분류) */
  debts: number;
}

export function buildLegacyFuneralDebtInput(form: {
  debtItems?: DebtItem[];
  funeralExpense: string;
  funeralBonganExpense: string;
  funeralIncludesBongan: boolean;
  debts: string;
}): LegacyFuneralDebtInput | undefined {
  if (form.debtItems !== undefined && form.debtItems.length > 0) return undefined;
  return {
    funeralExpense: parseAmount(form.funeralExpense),
    funeralBonganExpense:
      form.funeralBonganExpense === "" ? undefined : parseAmount(form.funeralBonganExpense) || undefined,
    funeralIncludesBongan: form.funeralIncludesBongan,
    debts: parseAmount(form.debts),
  };
}
