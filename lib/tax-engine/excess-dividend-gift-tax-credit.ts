/**
 * 구 「상증법」§41의2② (2020.12.22. 개정 전) — 「초과배당금액에 대하여 증여세를 부과할 때 해당 초과배당금액에
 * 대한 소득세 상당액은 제56조 및 제57조에 따른 증여세산출세액에서 공제한다」.
 * 증여의제 화면이 이관한 소득세 상당액을 증여세 본엔진의 산출세액에 적용할지 판정한다.
 *
 * 다른 증여재산이 함께 있어도 그대로 공제한다 — 이관분은 증여의제 화면에서 §41의2③(증여세액 ≥ 소득세 상당액)을
 * 통과한 값이고, 같은 공제라면 누진 구조상 다른 재산분 세액까지 지우지 않는다.
 *
 * gift-tax.ts가 쓰는 leaf 모듈 — gift-deemed/ 를 import하지 않는다(순환 방지).
 */
import type { EstateItem } from "./types/inheritance-gift.types";

/** 현행(과세표준차감) 시행일 — 이 날 전 증여분은 종전 규정(법률 제17654호 부칙 §6) */
export const EXCESS_DIVIDEND_CURRENT_METHOD_FROM = "2021-01-01";

/** 증여의제 화면이 이관하는 소득세 상당액 + staleness 근거 */
export interface ExcessDividendIncomeTaxCarry {
  amount: number;
  basis: {
    /** 이관 당시 증여재산가액(= 이 항목의 평가액) */
    deemedGiftValue: number;
  };
}

export function resolveExcessDividendIncomeTaxCredit(args: {
  items: EstateItem[];
  giftDate: string;
  /** 구 §41의2③의 증여세액 = 합산 산출세액(§56·§57) − §58 기납부세액공제 */
  giftTaxAmount: number;
}): { amount: number; warning?: string } {
  const carried = args.items.filter((i) => i.excessDividendIncomeTaxCredit);
  if (carried.length === 0) return { amount: 0 };
  const skip = (why: string) => ({
    amount: 0,
    warning: `초과배당 소득세 상당액을 공제하지 않았습니다 — ${why}`,
  });
  if (carried.length > 1) return skip("초과배당 이관 항목이 둘 이상입니다. 건별로 신고하십시오.");
  const item = carried[0]!;
  const carry = item.excessDividendIncomeTaxCredit!;
  if (args.giftDate >= EXCESS_DIVIDEND_CURRENT_METHOD_FROM)
    return skip("증여일이 2021.1.1. 이후라 산출세액 공제 방식이 아닙니다. 증여의제 화면에서 다시 계산하십시오.");
  if (item.marketValue !== carry.basis.deemedGiftValue)
    return skip("증여재산가액이 증여의제 화면과 달라졌습니다. 증여의제 화면에서 다시 계산하십시오.");
  if (args.giftTaxAmount >= carry.amount) return { amount: carry.amount };

  // 구 §41의2③ — 증여세액이 소득세 상당액보다 적으면 제1항 자체를 적용하지 않는다
  const reason = "증여세액(산출세액 − 기납부세액공제)이 소득세 상당액보다 적어 이 초과배당은 과세 대상이 아닙니다 (2020.12.22. 개정 전 상증법 §41의2③)";
  if (args.items.length > 1) return skip(`${reason}. 이 항목을 삭제하고 다시 계산하십시오.`);
  return {
    amount: args.giftTaxAmount,
    warning: `${reason}. 납부세액은 0원이며, 10년 이내 증여재산 합산(§47②) 대상에도 넣지 않습니다.`,
  };
}
