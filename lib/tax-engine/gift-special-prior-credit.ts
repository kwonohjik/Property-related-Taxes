/**
 * 증여세 과세특례(창업자금 조특법 §30의5 · 가업승계 §30의6) — 종전 특례분 기납부세액 공제(상증법 §58)와 ② 한도
 *
 * 조특법 §30의5⑬(가업승계는 §30의6⑤ 준용)이 「이 조에서 달리 정하지 아니한 것은 「상속세 및 증여세법」에 따른다」고 하고,
 * 특례 조문이 짚어 배제한 상증법 조항(§53·§53의2·§56 — ①, §28② — ⑩, §47② 일부·§69② — ⑪)에 §58은 없다. 그래서
 * 종전 특례분에 낸 세액은 §58①로 공제하되, §58② 한도(산출세액 × 가산한 증여재산의 과세표준 ÷ 합산 과세표준)를 넘지 못한다.
 * 사전-2024-법규재산-0526 질의2: 「합산하여 산출세액을 산출한 후 「상속세 및 증여세법」제58조에 따른 납부세액공제를 적용」.
 * 한도 적용은 사용자 결정(2026-12-21) — 상속 쪽은 §30의5⑩이 §28② 한도를 명문으로 배제해 한도가 없다.
 * §58① 단서: 부과제척기간 만료로 부과되지 아니한 회차(PriorGift.giftTaxTimeBarred)의 세액은 낸 세액 합계에서 뺀다 — 한도 분자(가산한 증여재산)는 그대로.
 *
 * 가산한 증여재산의 과세표준 = 종전 특례 증여가액 합계 − 가장 최근 종전 회차 증여일 구간의 특례 공제(5억·10억).
 *   일반 증여 §58② 한도의 분자(직전 합산 회차 ⑤ — gift-tax.ts)와 같은 축이다. 종전 신고의 재해손실공제·감정평가수수료는
 *   특례 행에 입력란이 없어 빼지 않는다(gift-family-business-cross-era-tax.ts 누적 과세표준과 같은 정의).
 * 한도는 같은 헬퍼(`giftPriorTaxCreditLimit` — floor)로 낸다. 한도가 실제로 걸리는 것은 종전 몫의 평균세율이 합산 평균세율보다
 * 높을 때다 — 가업승계 연도 걸친 합산(종전 몫이 그 구간 문턱을 넘어 20%를 쓴 경우)이 대표이고, 같은 세율 구간이면
 * 절사 끝수로 1원 차이가 날 수 있다.
 *
 * Pure function — DB 호출 없음.
 */

import { GIFT } from "./legal-codes";
import { giftPriorTaxCreditLimit } from "./inheritance-gift-credit-value-ratio";
import type { CalculationStep } from "./types/inheritance-gift.types";
import type { PriorGift } from "./types/inheritance-prior-gift.types";

export interface SpecialPriorTaxCredit {
  /** 종전 특례 회차에 낸 세액 합계(Σ priorSpecialTaxPaid) */
  paid: number;
  /** 실제로 뺀 공제액 = min(paid, limit) */
  credit: number;
  /** §58② 한도 — 낸 세액이 없으면 undefined */
  limit?: number;
  /** 가산한 증여재산의 과세표준(종전 특례분) — 낸 세액이 없으면 undefined */
  addedTaxBase?: number;
}

/**
 * 종전 특례분 기납부세액 공제 — 한도 계산 + breakdown 줄. `deductionAt`은 그 증여일 구간의 특례 공제(창업 5억·가업 5억/10억).
 * `kindLabel`은 breakdown 문구(「창업자금」·「가업승계」).
 */
export function specialPriorTaxCredit(
  priors: ReadonlyArray<PriorGift>,
  grossSpecialTax: number,
  taxBase: number,
  giftDate: string,
  deductionAt: (giftDate: string) => number,
  kindLabel: string,
  breakdown: CalculationStep[],
): SpecialPriorTaxCredit {
  // §58① 단서 — 부과제척기간 만료로 부과되지 아니한 회차(giftTaxTimeBarred)의 세액은 공제하지 않는다(합산은 그대로)
  const barredPaid = priors.filter((p) => p.giftTaxTimeBarred === true).reduce((s, p) => s + (p.priorSpecialTaxPaid ?? 0), 0);
  if (barredPaid > 0) {
    breakdown.push({
      label: `과거 ${kindLabel} 특례 — 부과제척기간 만료 회차 세액 공제 제외 (${GIFT.PRIOR_TAX_CREDIT_PROVISO})`,
      amount: 0,
      lawRef: GIFT.PRIOR_TAX_CREDIT_PROVISO,
      note: `만료 회차에 입력한 세액 ${barredPaid.toLocaleString("ko-KR")}원은 빼지 않습니다 — 합산은 그대로`,
    });
  }
  const paid = Math.max(
    0,
    priors.filter((p) => p.giftTaxTimeBarred !== true).reduce((s, p) => s + (p.priorSpecialTaxPaid ?? 0), 0),
  );
  if (paid === 0) return { paid: 0, credit: 0 };

  const latestPriorDate = priors.reduce((d, p) => (p.giftDate > d ? p.giftDate : d), "");
  const priorValue = priors.reduce((s, p) => s + p.giftAmount, 0);
  const addedTaxBase = Math.max(0, priorValue - deductionAt(latestPriorDate));
  const { limit } = giftPriorTaxCreditLimit({
    giftDate,
    computedTax: grossSpecialTax,
    priorAddedTaxBase: addedTaxBase,
    aggregatedTaxBase: taxBase,
  });
  const credit = Math.min(paid, limit);
  const won = (n: number) => n.toLocaleString("ko-KR");

  breakdown.push({
    label: `과거 ${kindLabel} 특례세액 기납부 차감 (${GIFT.PRIOR_TAX_CREDIT})`,
    amount: -credit,
    lawRef: GIFT.PRIOR_TAX_CREDIT,
    note:
      `기납부 합계 ${won(paid)}원 · 한도(${GIFT.PRIOR_TAX_CREDIT_LIMIT_FORMULA}) = 산출세액 ${won(grossSpecialTax)} × ` +
      `(종전 특례분 과세표준 ${won(addedTaxBase)}) ÷ (과세표준 ${won(taxBase)}) = ${won(limit)}원` +
      (credit < paid ? ` — 한도까지만 공제` : ""),
  });
  return { paid, credit, limit, addedTaxBase };
}
