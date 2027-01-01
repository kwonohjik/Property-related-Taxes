/**
 * 증여세 이력 불러오기 — 사전증여 행 「기납부 증여세」로 옮길 「그 회차 증여세산출세액」 (RO2612 별건 1, 2026-12-10)
 *
 * 상증법 §28①(상속)·§58①(증여) 괄호 「증여 당시의 그 증여재산에 대한 증여세산출세액」 — 결정세액(finalTax: 신고세액공제·
 * 외국납부 등 차감 뒤)도, §57 할증 포함 세액도 아니다(상속증여세과-633, 2013.12.30. — 할증과세액은 공제 대상 아님).
 *
 * 산식(엔진 echo 산술 — 안분·추정 아님):
 *   기본 = max(0, computedTax − creditDetail.giftTaxCredit)
 *     · 단건 이력은 computedTax(⑦) 그대로(§58 공제 0).
 *     · 같은 증여자 2회차 이상은 「합산 산출세액 − 그 회차에 실제 적용된 §58 기납부세액공제」 — 재산세과-602(2011.12.20.)
 *       「납부세액공제를 한 후의 세액」 계열(법규재산2014-254·서면4팀-916·제도46014-11656 참고).
 *       ⚠️ §58② 한도가 걸린 이력은 법규재산2014-254·재산세과-421·449 「직전 증여당시 산출세액을 공제한 후」 계열과 값이
 *       갈린다 — 이 파일은 602 계열(실제 적용 공제)을 쓴다. 해석 계열 차이 — 확인 필요.
 *     · 경로별 computedTax 구성: 일반 경로(gift-tax.ts)는 합산배제 스트림 산출세액이 더해져 있고 2-스트림 경로
 *       (gift-tax-two-stream.ts)는 일반 스트림 ⑦만이다. 합산배제가 섞인 이력은 아래 1번으로 후보에서 빼므로 어느 경로든
 *       합산배제분을 따로 빼지 않는다(2-스트림 이력에서 두 번 빼는 실수 방지).
 *   부·모 혼합(상속 모드) = 합산 ⑦ × 이력 증여자 과세가액(순액) ÷ (그 가액 + 합산된 다른 부모 행 가액) — 원 미만 절사(BigInt).
 *     재산세과-1658(2008.7.15.) 회신: 「…공제할 모의 증여재산에 대한 증여세액은 부·모의 증여재산을 합산하여 계산한 증여세
 *     산출세액 중에서 모의 증여재산에 상당하는 세액을 말하는 것」, 요지 「부와 모의 합산한 증여세 산출세액을 증여재산가액으로
 *     안분함」. 재산세과-81(2013.3.18.) 요지: 「부의 증여분에 대한 증여세액공제는 부와 모의 증여재산을 합산하여 계산한
 *     증여세 산출세액을 증여재산가액으로 안분하여 계산함」(예시 34백만원 × 1억/2.5억 = 13,600,000원).
 *     ⚠️ 범위는 단층(그 이력 자신의 합산 ⑦ — 앞 회차까지)이다. 1658 사실관계는 부(1차) → 모(2차) → 부(3차) 3건을 합산 신고한 뒤
 *     모가 사망한 사안이고, 갑설은 「합산과세한 3건의 증여세산출세액을 부와 모의 각각의 증여세 과세가액의 비율로 안분」 — 피상속인
 *     증여보다 뒤의 다른 부모 회차 합산 ⑦을 쓴다. 그 뒤 회차 이력이 목록에 있으면(`isAggregatedByLaterOtherParent`) 값은 그대로
 *     두고 카드에 확인 필요 안내만 단다(안내·제외 중 어느 쪽인지 사용자 결정 대기).
 *     ⚠️ 비율 기준: 1658 갑설은 「증여세 과세가액」, 1658 요지·재산세과-81은 「증여재산가액」 — 해석 문언 차이, 확인 필요.
 *     이 파일은 분자 = 그 이력의 과세가액 중 이번 회차분(순액 aggregationValue — 사용자 결정 K2-2, 2026-12-11)·분모에 다른 부모
 *     행 giftAmount(이력 불러오기 행이면 같은 순액)를 쓴다. 나누는 합산 ⑦이 과세가액(채무 차감 후)을 합쳐 계산된 값이라서다.
 *     두 해석례 모두 채무 없는 사실관계로 보여 부담부증여를 직접 다룬 해석은 찾지 못했다(확인 필요). 감면 농지(엔진 §47② 합산
 *     가액 = priorAggregatedValue ㉯ 치환)가 있으면 행 가액과 합산 가액이 갈린다.
 *
 * 후보 제외(사용자 결정 1-2·메인 판단):
 *   1. 합산배제증여재산 echo(aggregationExcludedDetail)가 있는 이력 — 증여·상속 모드 모두.
 *   2. 일반 행을 만들고, 그 이력에서 §47② 합산된 앞 회차가 있는데 §58 공제 echo가 숫자가 아님 — 기본 산식을 구할 수 없다.
 *   3. 상속 모드 부·모 이력: 합산된 앞 회차에 같은 증여자 회차와 다른 부모 회차가 함께 있거나, 다른 부모 회차가 둘 이상이거나,
 *      그 앞 회차가 다시 앞 회차를 합산한 다층(엔진 R-6 drop-out·사망 안분 echo)이면 해석례 산식을 확인할 수 없다.
 * 합산된 앞 회차 판정은 엔진 `aggregatePriorGiftsForGift`를 그대로 쓴다(single source — 특례 행·기간·그룹·사망·1천만원 미달).
 *
 * 상속 모드 「그 회차 과세표준」(roundTaxBase — 사전증여 행 giftTaxBase, RO2612 별건 3 사용자 결정 3-1·3-3·3-4, 2026-12-10):
 *   상증법 §28② 한도 분자는 「가산한 증여재산의 과세표준」 — 그 증여재산 자체의 과세표준이지 이력의 합산 과세표준(⑤)이 아니다.
 *   서면인터넷방문상담4팀-916(2004.6.22.)은 2차 증여분만 상속재산에 가산하는 질의에 「…증여재산공제가 적용된 경우에는 가산한
 *   증여재산에서 그 증여재산공제액을 차감한 금액에 의하고, 증여재산공제가 적용되지 아니한 경우에는 가산한 증여재산의 가액에
 *   의하는 것」으로 회신했고, 조심2018서4769(2019.6.21.)도 그 회차에 실제 적용된 공제로 가산분 과세표준을 구했다.
 *   같은 값이 §19① 배우자공제 한도 E항·§24 3호·상증령 §3①1호 배부에도 그대로 간다(엔진은 행 giftTaxBase를 쓴다).
 *   산식(엔진 echo 산술 — 자동 안분 fallback 아님):
 *     · 합산된 앞 회차 없음 → result.taxBase
 *     · 있음 → result.taxBase − 앞 회차 몫. 앞 회차 몫 = 직전 행(matched[0]) giftTaxBase − (drop-out이면 탈락 행 giftTaxBase).
 *       ⚠️ 전제: 직전 행 giftTaxBase = 그 회차 신고서의 합산 과세표준(증여 모드 ⑧·⑫가 동일 그룹 비특례 행에 요구 —
 *       gift-required-inputs.ts). 자기 회차분만 넣고 저장한 이력이면 뺄셈 결과가 커진다(그 이력의 §58도 같은 전제).
 *     · drop-out도 같은 뺄셈(앞 회차가 당시 공제를 못 받았어도 그 회차 신고에서 늘어난 공제만 반영) — 상속 엔진 자동 도출
 *       (`derivePriorGiftTaxBase`·`freedDeductionTaxBase`)과 같은 값, 서면4팀-916과 같은 결론(상속세 §28②).
 *       법규과-2208(2026.8.25.)과는 다르다 — 그 사실관계(3·4차 가산)에서 이 뺄셈은 3차 7,340천 + 4차 58,509천 = 65,849천원(k1 probe 실측)으로
 *       2208이 채택하지 않은 갑설 값이다(실측). 증여 §58② 엔진 `resolveEffectivePriorAggregation`은 적용된 공제 차감
 *       (2208 을설)·미적용이면 금번 공제 안분(서일46014-10913, 사용자 결정 2026-12-31)이다 — 상속 쪽은 별도 조문(§28②)이라 그대로.
 *     · 상하한 min(행 가액 = 순액 aggregationValue, max(0, ·)) — 결정 J 3-1 문언(증여재산가액)에서 RO2612 남은 별건 2로 바뀜.
 *   제외(후보에서 빼고 사유 — 근거 없는 값을 만들지 않는다):
 *     · 직전 행(또는 drop-out 탈락 행) giftTaxBase가 숫자가 아닌 옛 이력 → result_missing.
 *     · 앞 회차 합산에 사망한 다른 증여자의 증여가 섞인 이력(엔진 priorRoundHadDeceasedExclusion) — 사용자 결정 3-3(부·모).
 *       엔진 플래그가 서는 조부모(B)·배우자(C) 그룹도 같은 사유로 뺀다(다른 증여자 문구) — 부·모로만 좁히면 직전 행 ⑤(사망분
 *       포함)를 그대로 빼 그 회차분이 근거 없이 작아진다(산술: 조부모 1억×3회차, ⑧ 통과 경로(10년 내 기사용 공제 5천만 입력)에서
 *       5천만원 — 서면4팀-916 기준 1억). 상속 결정세액은 §28② 한도 축소가 §24 3호 한도 증가보다 커서 순증가한다.
 *       메인 판단(2026-12-11): 그룹 B는 §47② 괄호(직계존속의 배우자 포함)로 A와 같은 구조, C는 엔진이 법상 동일인이 아닌
 *       사망한 전 배우자 증여를 앞 회차에 합산한 경우에만 생김 — 제외는 값을 만들지 않는 방향.
 *     · 합산된 앞 회차에 §71 감면 농지(과세부분 ㉯) 행이 있는 이력 — 직전 행 giftTaxBase는 전액 기준인데 이번 합산은 ㉯만
 *       더해 뺄셈이 맞지 않는다(Pre-Do 실측: 이력 5억·㉯ 1억 → 2억 회차가 0원) — 확인 필요.
 *   부담부증여 앞 회차(해소 — RO2612 남은 별건 2, 2026-12-11): 이력 불러오기 일반 행 giftAmount = 그 회차 과세가액 중 이번
 *     회차분(순액 — 상증법 §47①)이라 이번 합산 ⑤와 직전 행 giftTaxBase(⑤)가 같은 순액 기준이다(실측: 3억 2015 → 아파트 2억·
 *     채무 1억 2016 → 2억 2025 — 3차 행 150,000,000 = 서면4팀-916 기준, 수정 전 200,000,000). 고치기 전 방식(총액 합산)으로
 *     저장된 뒤 회차 이력은 후보에서 뺀다(`hasLegacyGrossPriorRound`, 사용자 결정 K2-1).
 *   증여 모드는 roundTaxBase를 만들지 않는다(§58② 분자는 직전 합산 ⑤ — gift-prior-aggregation.ts priorAddedTaxBase).
 */

import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { getDonorGroup } from "@/lib/tax-engine/gift-prior-aggregation";
import { priorAggregatedValue } from "@/lib/tax-engine/gift-prior-aggregation";
import type { PriorAggregationResult } from "@/lib/tax-engine/gift-prior-aggregation";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { currentPriorRows } from "@/lib/calc/gift-donee-minor";
import { resolveEffectivePriorAggregation } from "@/lib/tax-engine/gift-prior-effective";
import { giftPriorSameDateValueIssue } from "@/lib/calc/gift-prior-same-date-rule";

/** 사용자 결정 1-2 */
export const AGGREGATION_EXCLUDED_HISTORY_MESSAGE =
  "합산배제 증여재산이 포함된 이력 — 합산배제 증여재산 부분은 넣지 말고, 그 부분을 뺀 나머지만 직접 입력하세요";
/** 뒤 회차가 합산하지 않은 앞 회차 세액을 빼놓고 계산한 저장분(2026-12-27 수정 전) */
export const SEPARATE_ROUND_STALE_MESSAGE =
  "앞 회차의 1천만원 미만 증여가 그 뒤 회차에 합산됐는지에 따라 납부세액공제가 달라집니다 — 그 이력을 다시 계산해 저장한 뒤 불러오세요";
/** 메인 판단 — 부·모 혼합 다층 */
export const MIXED_PARENT_ROUNDS_HISTORY_MESSAGE =
  "여러 회차·다른 부모 증여가 함께 합산된 이력 — 피상속인 증여분 산출세액을 직접 입력하세요";
/** 같은 날 행의 ⑤·⑦이 서로 달라 그 회차 값을 정할 수 없는 이력 */
export const SAME_DATE_VALUES_HISTORY_MESSAGE =
  "같은 날 사전증여 행의 과세표준·산출세액이 서로 다른 이력 — 직접 입력하거나 그 이력을 고쳐 다시 저장한 뒤 불러오세요";
/** 상속 모드 — 같은 날 다른 부모 증여가 함께 든 옛 저장분(합산 가액이 두 가액 합이 아니거나 공제 echo 없음) */
export const SAME_DATE_OTHER_PARENT_HISTORY_MESSAGE =
  "같은 날 다른 증여가 함께 든 이력 — 피상속인 증여분 과세표준과 산출세액을 직접 입력하세요(옛 저장분은 다시 계산해 저장)";
/** 같은 사유, 증여재산공제만으로 과세표준이 나오지 않아 안분할 수 없는 이력 — 다시 저장해도 같으므로 직접 입력만 안내 */
export const SAME_DATE_OTHER_DEDUCTION_HISTORY_MESSAGE =
  "같은 날 다른 증여가 함께 들고 증여재산공제 말고 다른 공제(혼인·출산·감정평가수수료 등)나 과세최저한이 적용된 이력 — " +
  "피상속인 증여분 과세표준과 산출세액을 직접 입력하세요";
/** 메인 판단 — echo 누락 */
export const ROUND_TAX_ECHO_MISSING_MESSAGE =
  "앞 회차 기납부세액공제 계산 결과가 없어 그 회차 산출세액을 구할 수 없습니다 — 그 이력을 다시 계산해 저장한 뒤 불러오세요";
/** 메인 판단(RO2612 별건 3) — 상속 모드 그 회차 과세표준을 구할 직전 행 과세표준 echo 누락 */
export const ROUND_TAX_BASE_ECHO_MISSING_MESSAGE =
  "앞 회차 과세표준 계산 결과가 없어 그 회차 과세표준을 구할 수 없습니다 — 그 이력을 다시 계산해 저장한 뒤 불러오세요";
/** 사용자 결정 3-3 — 상속 모드, 앞 회차 합산에 사망한 다른 부모의 증여가 섞인 다층 이력 */
export const DECEASED_PRIOR_ROUND_HISTORY_MESSAGE =
  "앞 회차 합산에 사망한 다른 부모의 증여가 섞인 이력 — 그 회차 과세표준과 산출세액을 직접 입력하세요";
/** 같은 사유, 증여자가 부·모가 아닌 그룹(조부모·배우자 — 엔진 사망 합산 제외 대상) */
export const DECEASED_PRIOR_ROUND_OTHER_DONOR_MESSAGE =
  "앞 회차 합산에 사망한 다른 증여자의 증여가 섞인 이력 — 그 회차 과세표준과 산출세액을 직접 입력하세요";
/** 상속 모드 — 합산된 앞 회차에 §71 감면 농지(과세부분) 행이 있어 그 회차 과세표준을 뺄셈으로 구할 수 없다 */
export const FARMLAND_PRIOR_ROUND_HISTORY_MESSAGE =
  "앞 회차 합산에 감면 농지(과세부분만 합산) 증여가 있는 이력 — 그 회차 과세표준과 산출세액을 직접 입력하세요";
/** 리뷰 반영 — 뒤의 다른 부모 회차가 이 회차를 합산했다(재산세과-1658 사실관계, 카드 안내) */
export const LATER_PARENT_MIX_NOTICE =
  "뒤 회차에서 다른 부모 증여와 합산된 이력입니다 — 그 합산 산출세액 중 이 회차 증여분 상당액을 직접 입력하세요 — 확인 필요";
/** 메인 판단 — 조부·조모는 관계 값이 하나라 구별할 수 없다(카드 안내) */
export const GRANDPARENT_MIX_NOTICE =
  "다른 조부모 증여가 합산됐으면 비율로 나눠 직접 입력하세요 — 확인 필요";

/** 직전 회차 행 · drop-out으로 다시 뺀 행 · 상한(행 가액)에 잘려 나간 과세표준 */
export interface PriorRoundBasis {
  row: PriorGift;
  droppedRow?: PriorGift;
  capExcess: number;
}

export type RoundTaxOutcome =
  | {
      kind: "ok";
      roundComputedTax: number;
      /** 증여 모드 — 그 회차에 실제 적용된 §58 납부세액공제(creditDetail.giftTaxCredit, 합산 회차 없으면 0) — 사전증여 행 roundPriorTaxCredit */
      roundPriorTaxCredit?: number;
      grandparentMixNotice: boolean;
      parentMixApportioned?: boolean;
      /** 상속 모드 일반 행만 — 그 회차 과세표준(위 헤더). 증여 모드·일반 행 없는 이력은 비운다 */
      roundTaxBase?: number;
      /** 상속 모드 — roundTaxBase를 구할 때 합산 ⑤에서 뺀 회차(그 이력들의 감정평가수수료를 찾는 데 쓴다) */
      priorRound?: PriorRoundBasis;
    }
  | {
      kind: "excluded";
      reason: "aggregation_excluded" | "mixed_parent_rounds" | "result_missing" | "round_tax_base_unresolved";
      message: string;
    };

/**
 * @param makesGeneralRow 이 이력이 일반(특례 아닌) 사전증여 행을 만드는가 — 증여재산가액 > 0이고 일반 부분이 합산기간 안
 * @param aggregationValue 그 회차 과세가액 중 이번 회차분(순액 — 일반 행 giftAmount, `readAggregationValue`). 상속 모드는 증여자가 대신 낸
 *   증여세를 더한 값 — 이력의 ⑤·⑦이 그 금액까지 과세한 값이라 과세표준 상한과 부·모 안분 분자를 맞춘다(세액공제 리뷰 N-30)
 * @param priorRowDonorPaidTax 상속 모드 — 앞 회차 행의 과세표준에는 들어 있고 행 가액(순액)에는 없는 대납 세액. 행 가액이 순액인 행
 *   (직접 입력 — 이력 불러오기는 대납액을 더해 옮긴다)은 이 이력의 합산 ⑤에도 대납액이 없으므로 앞 회차 몫에서 뺀다
 */
export function resolveRoundComputedTax(
  input: Record<string, unknown>,
  result: Record<string, unknown>,
  mode: "gift" | "inheritance",
  makesGeneralRow: boolean,
  aggregationValue: number,
  priorRowDonorPaidTax: (row: PriorGift) => number = () => 0,
): RoundTaxOutcome {
  if (result.aggregationExcludedDetail != null) {
    return { kind: "excluded", reason: "aggregation_excluded", message: AGGREGATION_EXCLUDED_HISTORY_MESSAGE };
  }
  const computedTax = result.computedTax as number;
  if (!makesGeneralRow) return { kind: "ok", roundComputedTax: Math.max(0, computedTax), grandparentMixNotice: false };

  const donor = input.donor as GiftDonorRelation;
  const priorRows = historyPriorRows(input);
  const agg = aggregatePriorGiftsForGift(priorRows, input.giftDate as string, donor);
  const matched = agg.matchedPriorGifts;

  // 앞 증여를 가산하지 않은 이력(§47② 단서 등)은 그 행 값을 쓰지 않았다
  const usesPriorValues = mode === "inheritance" && !result.priorGiftsNotAggregated;
  if (usesPriorValues && giftPriorSameDateValueIssue(input.giftDate as string, donor, priorRows, agg)) {
    return { kind: "excluded", reason: "round_tax_base_unresolved", message: SAME_DATE_VALUES_HISTORY_MESSAGE };
  }
  if (isStaleSeparateRoundCredit(agg, result)) {
    return { kind: "excluded", reason: "result_missing", message: SEPARATE_ROUND_STALE_MESSAGE };
  }
  const credit = (result.creditDetail as { giftTaxCredit?: unknown } | undefined)?.giftTaxCredit;
  if (matched.length > 0 && typeof credit !== "number") {
    return { kind: "excluded", reason: "result_missing", message: ROUND_TAX_ECHO_MISSING_MESSAGE };
  }
  const basic = Math.max(0, computedTax - (typeof credit === "number" ? credit : 0));
  if (mode === "gift") {
    return { kind: "ok", roundComputedTax: basic, roundPriorTaxCredit: typeof credit === "number" ? credit : 0, grandparentMixNotice: false };
  }
  if (matched.length === 0) {
    return { kind: "ok", roundComputedTax: basic, grandparentMixNotice: false, roundTaxBase: clampRoundTaxBase(result, aggregationValue, 0) };
  }

  const group = getDonorGroup(donor);
  const otherParent = group === "A" ? matched.filter((p) => p.donor !== donor) : [];
  if (
    otherParent.length > 0 &&
    (otherParent.length > 1 ||
      otherParent.length !== matched.length ||
      agg.priorRoundHadDropout ||
      agg.priorRoundHadDeceasedExclusion)
  ) {
    return { kind: "excluded", reason: "mixed_parent_rounds", message: MIXED_PARENT_ROUNDS_HISTORY_MESSAGE };
  }
  // 사용자 결정 3-3 — 같은 증여자 앞 회차가 사망한 다른 증여자분을 품은 다층(otherParent 0건이라 위 분기에 안 걸림)
  // 최근 회차가 만료면 비율 표지(deceasedShareRoundDates)가 없지만 탈락 ⑤에 사망자 몫이 있는 것은 같다. ⑤가 0이면 뺄 몫이 없다
  const deceasedInDroppedBase =
    (agg.droppedRoundNotInLatest?.deceased ?? 0) > 0 && (agg.droppedSubPrior?.giftTaxBase ?? 0) > 0;
  if (agg.priorRoundHadDeceasedExclusion || agg.deceasedShareRoundDates || deceasedInDroppedBase) {
    const message = group === "A" ? DECEASED_PRIOR_ROUND_HISTORY_MESSAGE : DECEASED_PRIOR_ROUND_OTHER_DONOR_MESSAGE;
    return { kind: "excluded", reason: "round_tax_base_unresolved", message };
  }
  const computed = inheritanceRoundTaxBase(agg, result, aggregationValue, priorRowDonorPaidTax);
  if (computed === "echo_missing") {
    return { kind: "excluded", reason: "result_missing", message: ROUND_TAX_BASE_ECHO_MISSING_MESSAGE };
  }
  if (computed === "farmland") {
    return { kind: "excluded", reason: "round_tax_base_unresolved", message: FARMLAND_PRIOR_ROUND_HISTORY_MESSAGE };
  }
  const roundTaxBase = computed.taxBase;
  // 다른 부모의 같은 날 증여 = 동시 증여 — 증여재산공제를 과세가액으로 안분한다(상증령 §46①2호)
  const sameDayParent = otherParent.some((p) => p.giftDate === input.giftDate);
  const sameDayTaxBase = sameDayParent ? apportionedSameDayTaxBase(result, aggregationValue, otherParent[0].giftAmount) : undefined;
  if (typeof sameDayTaxBase === "string") {
    const message = sameDayTaxBase === "stale" ? SAME_DATE_OTHER_PARENT_HISTORY_MESSAGE : SAME_DATE_OTHER_DEDUCTION_HISTORY_MESSAGE;
    return { kind: "excluded", reason: "round_tax_base_unresolved", message };
  }

  const priorRound: PriorRoundBasis = {
    row: matched[0],
    ...(agg.priorRoundHadDropout && agg.droppedSubPrior ? { droppedRow: agg.droppedSubPrior } : {}),
    capExcess: computed.capExcess,
  };
  if (group === "B") return { kind: "ok", roundComputedTax: basic, grandparentMixNotice: true, roundTaxBase, priorRound };
  if (otherParent.length === 0) return { kind: "ok", roundComputedTax: basic, grandparentMixNotice: false, roundTaxBase, priorRound };
  // 사용자 결정 K2-2 — 분자도 그 회차 과세가액(순액). 분모의 다른 부모 행 giftAmount도 이력 불러오기 뒤 순액이다.
  const ownValue = aggregationValue;
  const denominator = ownValue + otherParent[0].giftAmount;
  const share = denominator > 0 ? Number((BigInt(computedTax) * BigInt(ownValue)) / BigInt(denominator)) : 0;
  return {
    kind: "ok",
    roundComputedTax: Math.max(0, share),
    grandparentMixNotice: false,
    parentMixApportioned: true,
    roundTaxBase: sameDayTaxBase ?? roundTaxBase,
    // 같은 날 안분(sameDayTaxBase)은 직전 ⑤를 빼지 않는다
    ...(sameDayTaxBase === undefined ? { priorRound } : {}),
  };
}

/**
 * 같은 날 부·모 증여의 피상속인분 과세표준 = 본인 가액 − floor(§53 공제 × 본인 / 합계). 저장된 결과의 합계가 두 가액 합이
 * 아니거나 공제 echo가 없으면 "stale"(같은 날 행을 뺀 옛 저장분), 과세표준이 합계 − §53 공제가 아니면 "other_deductions".
 */
function apportionedSameDayTaxBase(
  result: Record<string, unknown>,
  own: number,
  other: number,
): number | "stale" | "other_deductions" {
  const deduction = (result.deductionDetail as { relationDeduction?: unknown } | undefined)?.relationDeduction;
  const total = own + other;
  if (typeof deduction !== "number" || total <= 0 || result.aggregatedGiftValue !== total) return "stale";
  if (result.taxBase !== total - deduction) return "other_deductions";
  return Math.max(0, own - Number((BigInt(deduction) * BigInt(own)) / BigInt(total)));
}

/**
 * 앞 회차 가운데 뒤 회차가 1천만원 미달로 합산하지 않은 회차가 있는데(엔진 `separateRounds`), 저장된 결과가 그 세액을 빼놓고 계산한
 * 이력인가(2026-12-27 수정 전 저장분) — 저장된 ⑭가 지금 엔진 ⑭와 다르면 그 회차 납부세액공제·산출세액을 옮길 수 없다. 합산 여부를
 * 정할 과세가액·납부세액공제가 비어 ⑭가 확정되지 않는 이력도 같다. 뺄셈·602 합계에서 사망 증여자분을 나누기 전에 저장한
 * 이력도 같은 방식으로 거른다. 그 밖의 탈락·사망 보정만 있는 이력은 대상이 아니다.
 */
function isStaleSeparateRoundCredit(agg: PriorAggregationResult, result: Record<string, unknown>): boolean {
  if (result.priorGiftsNotAggregated) return false;
  if (agg.undecidedRoundDates || agg.separateRoundCreditMissing) return true;
  if (!agg.separateRounds && !agg.deceasedShareRoundDates && !agg.deceasedOmittedRoundDates) return false;
  // ⑭가 0이면 결과에 §58 내역을 싣지 않는다(`buildPriorGiftCredit58`) — 없으면 0으로 저장한 것이다
  const stored = (result.priorGiftCreditDetail as { priorComputedTax?: unknown } | null | undefined)?.priorComputedTax ?? 0;
  // 지금 엔진의 ⑭ — 과세표준·금번 가액은 ⑭에 영향이 없다
  return stored !== resolveEffectivePriorAggregation(agg, 0, 0).totalComputedTax;
}

/** 상속 모드 그 회차 과세표준 — 산식·제외는 파일 헤더. 합산된 앞 회차가 1건 이상일 때만 부른다 */
function inheritanceRoundTaxBase(
  agg: PriorAggregationResult,
  result: Record<string, unknown>,
  aggregationValue: number,
  priorRowDonorPaidTax: (row: PriorGift) => number,
): { taxBase: number; capExcess: number } | "echo_missing" | "farmland" {
  const prev = agg.matchedPriorGifts[0];
  const dropped = agg.priorRoundHadDropout ? agg.droppedSubPrior : undefined;
  if (typeof prev.giftTaxBase !== "number" || (dropped && typeof dropped.giftTaxBase !== "number")) return "echo_missing";
  const rows = dropped ? [...agg.matchedPriorGifts, dropped] : agg.matchedPriorGifts;
  // 전액 감면 농지(㉯ 0) 행은 합산 목록에서 빠지지만 그 회차 이력은 종전과 같이 직접 입력을 요청한다
  if (agg.fullyReducedFarmlandPriorGifts.length > 0 || rows.some((p) => priorAggregatedValue(p) !== p.giftAmount)) return "farmland";

  // 사용자 재결정(2026-12-10): drop-out에서 앞 회차가 당시 공제를 못 받은 경우도 뺄셈 — 상속 엔진 자동 도출(derivePriorGiftTaxBase)과
  // 같은 값(직접 입력과 이력 불러오기 결과 일치) · 서면4팀-916(공제 미적용=가액 그대로)과 같다. 법규과-2208 을설과는 다름(파일 헤더).
  // 증여 §58② 엔진(resolveEffectivePriorAggregation)은 서일46014-10913·2208식 — 상속 §28②는 별도 조문이라 바꾸지 않는다(메인 판단 2026-12-11).
  // 뒤 회차가 1천만원 미달로 합산하지 않은 앞 회차 과세표준은 뒤 회차 ⑤에 없다 — 가산 회차는 더하고 탈락 회차는 뺀다
  const separateBase = (agg.separateRounds?.added.taxBase ?? 0) - (agg.separateRounds?.dropped.taxBase ?? 0);
  const baseOf = (row: PriorGift) => Math.max(0, (row.giftTaxBase ?? 0) - priorRowDonorPaidTax(row));
  // 탈락 ⑤에 든 직전 회차 합산기간 밖 증여는 직전 ⑤에 없다(겹쳐 쌓이지 않는 합산)
  const droppedInPrev = dropped ? Math.max(0, baseOf(dropped) - (agg.droppedRoundNotInLatest?.outsideWindow ?? 0)) : 0;
  const priorShare = baseOf(prev) + separateBase - droppedInPrev;
  const taxBase = clampRoundTaxBase(result, aggregationValue, priorShare);
  return { taxBase, capExcess: Math.max(0, (result.taxBase as number) - priorShare - aggregationValue) };
}

/**
 * min(행 가액, max(0, 합산 과세표준 − 앞 회차 몫)) — 엔진 freedDeductionTaxBase와 같은 상하한.
 * 상한 = 행 giftAmount와 같은 순액(aggregationValue, RO2612 남은 별건 2) — 결정 J 3-1 문언 「증여재산가액」(총액)에서 바뀌었다.
 * 총액이면 불러온 행이 ⑧·⑫ 「과세표준 > 증여재산가액」(prior-gift-tax-base-rule.ts)에 걸린다(UI 통과 ↔ 차단 모순).
 */
function clampRoundTaxBase(result: Record<string, unknown>, aggregationValue: number, priorShare: number): number {
  return Math.min(aggregationValue, Math.max(0, (result.taxBase as number) - priorShare));
}

/** 이력 입력의 앞 회차 행(증여일 있는 행) — 엔진 `aggregatePriorGiftsForGift`에 그대로 넘긴다 */
export function innerPriorRows(input: Record<string, unknown>): PriorGift[] {
  return (Array.isArray(input.priorGifts) ? input.priorGifts : []).filter(
    (p): p is PriorGift => typeof p === "object" && p !== null && typeof (p as PriorGift).giftDate === "string",
  );
}

/** 이력 계산이 §47② 합산에 쓴 행 — 그 이력의 증여가 §71 감면 농지였으면 앞 농지 전액 합산(엔진 `calcGiftTax`와 같은 함수) */
export function historyPriorRows(input: Record<string, unknown>): PriorGift[] {
  return currentPriorRows({
    priorGifts: innerPriorRows(input),
    giftItems: input.giftItems,
    giftDate: input.giftDate as string,
    doneeResidentNumber: input.doneeResidentNumber as string | undefined,
    isMinorDonee: input.isMinorDonee === true,
  });
}

/**
 * 상속 모드 — 이 부·모 이력 회차를 뒤의 다른 부모 증여 이력이 §47② 합산했는가(재산세과-1658 사실관계 — 위 헤더).
 * 뒤 회차 이력 입력의 앞 회차 행 가운데 엔진 `aggregatePriorGiftsForGift`가 합산한 행이 이 이력(sourceCalculationId, 또는
 * 증여자·증여일·행 가액 일치)인지 본다. 목록에 그 뒤 회차 이력이 없으면 알 수 없다(false).
 * 행 가액은 순액 + 대납액(이력 불러오기 현행) · 순액(2026-12-31 전) · 총액(RO2612 남은 별건 2 전) — 모두 맞춘다.
 */
export function isAggregatedByLaterOtherParent(
  record: { id: string; inputData?: unknown },
  records: ReadonlyArray<{ id: string; taxType: string; inputData?: unknown; resultData?: unknown }>,
  grossGiftValue: number,
  aggregationValue: number,
  donorPaidTax = 0,
): boolean {
  const input = record.inputData as Record<string, unknown>;
  const donor = input.donor as GiftDonorRelation;
  const giftDate = input.giftDate as string;
  if (getDonorGroup(donor) !== "A") return false;
  return records.some((other) => {
    const o = other.inputData as Record<string, unknown> | undefined;
    const oDonor = o?.donor as GiftDonorRelation | undefined;
    if (other.taxType !== "gift" || other.id === record.id || !o || !oDonor || oDonor === donor) return false;
    if (getDonorGroup(oDonor) !== "A" || typeof o.giftDate !== "string") return false;
    // 합산할 재산이 없어 엔진이 앞 증여를 가산하지 않은 이력(§47② 단서 등)
    const raw = other.resultData as { priorGiftsNotAggregated?: boolean; result?: { priorGiftsNotAggregated?: boolean } } | undefined;
    if ((raw?.result ?? raw)?.priorGiftsNotAggregated) return false;
    return aggregatePriorGiftsForGift(historyPriorRows(o), o.giftDate, oDonor).matchedPriorGifts.some(
      (p) =>
        p.sourceCalculationId === record.id ||
        (p.donor === donor &&
          p.giftDate === giftDate &&
          (p.giftAmount === aggregationValue + donorPaidTax || p.giftAmount === aggregationValue || p.giftAmount === grossGiftValue)),
    );
  });
}
