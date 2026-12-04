/**
 * 공익법인등 사후관리 **증여세** 추징 공통 — 과세표준·산출세액 확정.
 *
 * §48②의 증여세 사유(1호·3호·4호·6호)는 과세가액 산정 방식이 제각각이지만, 거기서
 * 과세표준·산출세액을 얻는 절차는 동일하다:
 *
 * · **§53 증여재산공제는 적용되지 않는다** — 「거주자가 배우자·직계존비속·기타친족으로부터
 *   증여받은 경우」의 인적공제라 공익법인등에는 걸리지 않는다. ⇒ 과세가액 = 과세표준.
 * · **§55② 과세최저한** — 「과세표준이 50만원 미만이면 증여세를 부과하지 아니한다」.
 *   본류 증여세와 같은 헬퍼(`giftTaxBaseMinimum`)를 쓴다 — 2003.12.31.까지 증여분은 20만원.
 *   공익법인 추징은 「그 사유가 발생한 날에 증여받은 것으로 보아」(§48②)이므로
 *   **사유 발생일**이 증여일이다(서울고법 2017누66802 — 증여 의제 시점).
 * · **§56 누진세율**을 그대로 적용한다(marginal 재계산 아님 — §48②는 「증여받은 것으로 보아」).
 *
 * ⚠️ **가산세(§48②5·7호 → §78⑨)에는 이 규칙을 쓰지 않는다.** 가산세는 정률(10%·200%)이라
 * 과세최저한도 누진세율도 걸리지 않는다 — `./public-interest-penalty` 참조.
 */

import { calcInheritanceGiftTax, findApplicableBracket } from "../inheritance-gift-common";
import { giftTaxBaseMinimum } from "../gift-tax-helpers";
import { TAX_BASE_MIN } from "../gift-tax-helpers";

export interface MinimumTaxBaseResult {
  taxBase: number;
  giftTax: number;
  rate: number;
  deduction: number;
  belowMinimumTaxBase: boolean;
  /** 적용한 §55② 과세최저한 (원) — 사유 발생일별 20만원·50만원. */
  minimum: number;
}

/**
 * §55② 적용 — 과세표준과 산출세액을 함께 확정한다.
 *
 * @param eventDate 과세사유 발생일(ISO) — 증여로 보는 날. 입력에 날짜 칸이 없는 계산기는
 *   `null`을 넘기고 현행 50만원을 쓴다.
 */
export function applyMinimumTaxBase(
  clawbackBase: number,
  eventDate: string | null,
): MinimumTaxBaseResult {
  const minimum = eventDate ? giftTaxBaseMinimum(eventDate) : TAX_BASE_MIN;
  const below = clawbackBase > 0 && clawbackBase < minimum;
  const taxBase = below ? 0 : clawbackBase;
  const { rate, deduction } = findApplicableBracket(taxBase);
  return {
    taxBase,
    giftTax: calcInheritanceGiftTax(taxBase),
    rate,
    deduction,
    belowMinimumTaxBase: below,
    minimum,
  };
}
