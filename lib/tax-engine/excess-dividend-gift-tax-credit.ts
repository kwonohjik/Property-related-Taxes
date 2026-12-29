/**
 * 구 「상증법」§41의2② (2020.12.22. 개정 전) — 「초과배당금액에 대하여 증여세를 부과할 때 해당 초과배당금액에
 * 대한 소득세 상당액은 제56조 및 제57조에 따른 증여세산출세액에서 공제한다」(2018.1.1. 이후 증여분.
 * 그 전 시행본은 「제56조에 따른 증여세산출세액」만 — `excessDividendCreditableTax`).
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

/** 구 §41의2②에 §57이 들어온 시행일 — 법률 제15224호 부칙 §1·§2 (시행 이후 증여받는 경우부터) */
export const EXCESS_DIVIDEND_SURCHARGE_CREDIT_FROM = "2018-01-01";

/**
 * 구 §41의2② 소득세 상당액을 공제할 수 있는 세액. 2017.12.31. 이전 증여분은 「제56조에 따른 증여세산출세액」에서만
 * 공제하므로 §57 세대생략 할증액은 남는다. ③의 비교 증여세액에는 쓰지 않는다(할증 포함).
 * §59 외국납부세액공제도 같은 §56 산출세액에서 빠지므로, 할증이 있으면 §59와 합쳐 §56 산출세액(§58 후)까지다.
 */
export function excessDividendCreditableTax(args: {
  giftDate: string;
  /** 합산 산출세액(§56·§57) − §58 기납부세액공제 */
  taxAfterPriorCredit: number;
  /** 이번 회차의 §57 할증세액 */
  surcharge: number;
  /** 실제로 공제한 §59 외국납부세액 (증여의제 화면은 입력이 없어 생략) */
  foreignTaxCredit?: number;
}): number {
  // 할증이 없으면 §56만의 한도가 곧 전체 세액 — 합계 절단은 호출측의 남은 세액 한도가 한다.
  return args.giftDate.slice(0, 10) < EXCESS_DIVIDEND_SURCHARGE_CREDIT_FROM && args.surcharge > 0
    ? Math.max(0, args.taxAfterPriorCredit - args.surcharge - (args.foreignTaxCredit ?? 0))
    : args.taxAfterPriorCredit;
}

/**
 * 2017.12.31. 이전 증여분의 §57 할증 안내. 계산은 개정 전 문언대로 둔다(할증 부과 · §56까지만 공제 · ③ 비교는 할증 포함).
 * 「2018 개정세법 해설」은 법률 제15224호 개정을 「초과배당에 대한 세대생략 할증과세 적용 명확화」라 하면서
 * 2018.1.1. 이후 증여받는 분부터 적용한다고 적는다(종전란에는 할증이 없다).
 */
export const EXCESS_DIVIDEND_PRE2018_SURCHARGE_CHECK =
  "확인 필요 — 2017.12.31. 이전 배당의 세대생략 할증(§57)은 개정 전 문언대로 부과했고, 상증법 §41의2③의 비교 증여세액에도 넣었습니다. 2018 개정세법 해설은 2017.12.19. 개정을 ‘초과배당에 대한 세대생략 할증과세 적용 명확화’라 하면서 2018.1.1. 이후 증여받는 분부터 적용한다고 적고 있어, 개정 전 증여분은 해석에 따라 세액이 달라질 수 있습니다. 신고 전에 확인하십시오.";

export function needsPre2018SurchargeCheck(giftDate: string, surcharge: number): boolean {
  return surcharge > 0 && giftDate.slice(0, 10) < EXCESS_DIVIDEND_SURCHARGE_CREDIT_FROM;
}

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
  /** giftTaxAmount에 들어 있는 §57 할증세액 — 2017.12.31. 이전은 공제 대상에서 뺀다 */
  generationSkipSurcharge: number;
  /** 먼저 공제한 §59 외국납부세액 — 2017.12.31. 이전은 §56 산출세액 한도에서 함께 뺀다 */
  foreignTaxCredit: number;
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
  if (args.giftTaxAmount >= carry.amount) {
    const creditable = excessDividendCreditableTax({
      giftDate: args.giftDate,
      taxAfterPriorCredit: args.giftTaxAmount,
      surcharge: args.generationSkipSurcharge,
      foreignTaxCredit: args.foreignTaxCredit,
    });
    const check = needsPre2018SurchargeCheck(args.giftDate, args.generationSkipSurcharge)
      ? `${EXCESS_DIVIDEND_PRE2018_SURCHARGE_CHECK} 이번 계산의 세대생략 할증액은 ${args.generationSkipSurcharge.toLocaleString("ko-KR")}원입니다.`
      : undefined;
    if (creditable >= carry.amount) return { amount: carry.amount, ...(check && { warning: check }) };
    const room =
      args.foreignTaxCredit > 0
        ? `§56 산출세액(기납부세액공제 후)에서 외국납부세액공제 ${args.foreignTaxCredit.toLocaleString("ko-KR")}원을 뺀 ${creditable.toLocaleString("ko-KR")}원`
        : `§56 산출세액(기납부세액공제 후) ${creditable.toLocaleString("ko-KR")}원`;
    const limited = `2017.12.31. 이전 증여분이라 초과배당 소득세 상당액을 ${room}까지만 공제했습니다. 세대생략 할증액은 공제하지 않습니다 (2017.12.19. 개정 전 상증법 §41의2②${args.foreignTaxCredit > 0 ? "·§59" : ""}).`;
    return { amount: creditable, warning: check ? `${limited} ${check}` : limited };
  }

  // 구 §41의2③ — 증여세액이 소득세 상당액보다 적으면 제1항 자체를 적용하지 않는다
  const reason = "증여세액(산출세액 − 기납부세액공제)이 소득세 상당액보다 적어 이 초과배당은 과세 대상이 아닙니다 (2020.12.22. 개정 전 상증법 §41의2③)";
  if (args.items.length > 1) return skip(`${reason}. 이 항목을 삭제하고 다시 계산하십시오.`);
  return {
    amount: args.giftTaxAmount,
    warning: `${reason}. 납부세액은 0원이며, 10년 이내 증여재산 합산(§47②) 대상에도 넣지 않습니다.`,
  };
}
