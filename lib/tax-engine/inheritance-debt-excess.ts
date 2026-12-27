/**
 * 상속세 과세가액 — 공과금·채무 등(§14)이 상속재산의 가액을 넘는 금액의 처리 (상증법 §13①, 시기별).
 *
 * 법령(KoreanLaw MCP 2026-12-09 원문 재확인):
 *  - 1997.1.1.~1999.12.31. 시행본(법률 제5193호·제5582호) §13①: 「상속재산의 가액에 다음 각호에 규정하는
 *    재산가액을 가산한 금액에서 제14조의 규정에 의한 것을 차감한 금액」 — 가산 증여재산과 합친 뒤 빼므로
 *    상속재산을 넘는 채무 등도 가산 증여재산에서 빠진다.
 *  - 2000.1.1. 시행본(법률 제6048호) §13①: 「상속재산의 가액에서 제14조의 규정에 의한 것을 차감한 후 다음
 *    각호의 규정에 의한 재산가액을 가산한 금액」 — 부칙 제2조 「이 법 시행후 최초로 상속이 개시되거나 증여하는
 *    분부터 적용」. 국심2001전2251(2000.9.22. 개시) 「2000. 1. 1 이후 상속개시분부터는 본래의 상속재산이 아닌
 *    사전증여재산가액에서는 '공과금ㆍ장례비용ㆍ채무'를 공제하지 않음」, 국심2004구1464(2002.8.30. 개시)
 *    「그 초과액을 상속세과세가액에 가산한 증여재산가액에서 공제할 수 없음」 — 이 결정은 상속재산과 §15
 *    처분재산 산입액을 합한 금액을 채무 등과 대조했다(그래서 추정상속재산은 넘는 금액 판정 쪽에 둔다).
 *  - 2013.1.1. 시행본(법률 제11609호) 이후 §13① 후단: 「이 경우 제14조에 따른 금액이 상속재산의 가액을 초과하는
 *    경우 그 초과액은 없는 것으로 본다.」 — 부칙 제2조 「이 법 시행 후 상속이 개시되거나 증여받은 것부터 적용」.
 *
 * 비과세(·과세가액 불산입)는 종전처럼 넘는 금액 판정 전에 뺀다. 불산입(§16·§17)을 판정 전·후 어디에서 빼는지는
 * 문언만으로 정해지지 않는다(확인 필요 — 계산은 바꾸지 않고 결과가 갈리면 고지한다, debtExcessBasisNotice).
 *
 * 엔진(STEP 5)과 결과 도착 전 사이드바 추정(lib/stores/inheritance-summary.ts)이 이 헬퍼 하나를 쓴다.
 */

import { INH } from "./legal-codes";

/** 넘는 금액을 가산 증여재산에서 빼지 않는 시기 — 상속개시일 2000.1.1. 이후(법률 제6048호 부칙 제2조). 미입력은 현행. */
export function isDebtExcessDisregardedEra(deathDate: string | undefined): boolean {
  return !(deathDate && deathDate < "2000-01-01");
}

/** §13① 후단 명문이 있는 시기 — 상속개시일 2013.1.1. 이후(법률 제11609호 부칙 제2조). 그 전(2000~2012)은 계산 순서·국심 결정 근거. */
export function isDebtExcessStatutoryEra(deathDate: string | undefined): boolean {
  return !(deathDate && deathDate < "2013-01-01");
}

/**
 * 상속세 과세가액과 「없는 것으로 보는」 넘는 금액.
 *
 * @param netEstateBeforeGifts 상속재산 평가액 + 추정상속재산 − 비과세 등 − 공과금·채무·장례비 (음수 가능)
 * @param priorGiftAggregated §13 가산 증여재산가액
 * @returns debtExcessDisregarded — 2000.1.1. 이후 개시분에서 상속재산을 넘어 없는 것으로 본 금액(그 전 개시분은 0)
 */
export function computeInheritanceTaxableValue(
  netEstateBeforeGifts: number,
  priorGiftAggregated: number,
  deathDate: string | undefined,
): { taxableEstateValue: number; debtExcessDisregarded: number } {
  if (!isDebtExcessDisregardedEra(deathDate)) {
    return {
      taxableEstateValue: Math.max(0, netEstateBeforeGifts + priorGiftAggregated),
      debtExcessDisregarded: 0,
    };
  }
  return {
    taxableEstateValue: Math.max(0, netEstateBeforeGifts) + priorGiftAggregated,
    debtExcessDisregarded: Math.max(0, -netEstateBeforeGifts),
  };
}

/**
 * 채무 초과 판정 기준에 따라 과세가액이 달라지면 「확인 필요」 고지를 만든다 (계산은 바꾸지 않음 — 사용자 결정 2026-12-26).
 * 다른 기준 = 비과세·불산입 재산을 **빼기 전** 상속재산가액으로 초과를 판정하고, 그 뒤에 비과세·불산입을 뺀다.
 * 넘는 금액을 사전증여에서 빼지 않는 시기(2000.1.1. 이후)에만 갈린다.
 */
export function debtExcessBasisNotice(
  netEstateBeforeGifts: number,
  exemptAmount: number,
  priorGiftAggregated: number,
  deathDate: string | undefined,
): string | undefined {
  if (!isDebtExcessDisregardedEra(deathDate)) return undefined;
  const current = computeInheritanceTaxableValue(netEstateBeforeGifts, priorGiftAggregated, deathDate).taxableEstateValue;
  const excessBeforeExemption = Math.max(0, -(netEstateBeforeGifts + exemptAmount));
  const alternative = Math.max(0, netEstateBeforeGifts + excessBeforeExemption + priorGiftAggregated);
  if (alternative === current) return undefined;
  return (
    `채무 초과 판정(${INH.TAXABLE_VALUE}①): 비과세·과세가액 불산입 재산을 뺀 뒤의 금액을 넘는 공과금·장례비·채무를 없는 것으로 보아 ` +
    `과세가액을 ${current.toLocaleString("ko-KR")}원으로 계산했습니다. 그 재산을 빼기 전의 상속재산가액으로 판정하면 ` +
    `과세가액은 ${alternative.toLocaleString("ko-KR")}원입니다. 어느 기준인지 정한 자료를 확인하지 못했습니다(확인 필요).`
  );
}
