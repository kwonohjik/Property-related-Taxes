/** (8) 증자에 따른 이익의 증여 (§39) — 저가발행(①1호) / 고가발행(①2호) sub-case (시행령 §29②) */
import { GIFT } from "../legal-codes";
import { safeMultiply, safeMultiplyThenDivide } from "../tax-utils";
import { computeWeightedPerShare, applyListedPerShareBound, meetsRatioThreshold } from "./capital-helpers";
import { shareholderOfTaxedCorpExcluded } from "./taxpayer-gate";
import { jointLiabilityExemptForDeemedType } from "./taxpayer-gate";
import type { CalculationStep } from "../types/inheritance-gift.types";
import type { DeemedGiftResult, CapitalIncreaseInput } from "./types";
import { sameClauseAggregate } from "./same-clause-43-2";

/**
 * 「상증법」§43② 1년 합산 — 나목 3억 금액기준 판정용 합계와 산출근거 행(#19).
 * 합산이 없으면 행도 없다. 과세 금액은 바꾸지 않는다(`same-clause-43-2.ts` 머리 주석).
 */
function aggregate43(input: CapitalIncreaseInput, current: number): { total: number; row?: CalculationStep } {
  return sameClauseAggregate(input.giftDate, input.priorSameClauseGains, current);
}

/**
 * 「상증령」§29②2호·4호 금액기준 — 증여일 2004.1.1. 전은 **1억원**.
 * 2001.1.1. 시행본(MST 60434)·2003.10.1. 시행본(MST 60433) §29③2호·4호 「1억원 이상」 →
 * 대통령령 제18177호(2003.12.30. 공포·2004.1.1. 시행, MST 58826)부터 3억원. 그 부칙 §2
 * 「이 영 시행후 … 증여하는 분부터 적용」(2026-12-09 KoreanLaw 실독). 증여일 미입력은 현행(3억)으로 둔다.
 * 단건·cap-table 공용(시기 축 단일 소스).
 */
const THRESHOLD_3EOK_FROM = Date.UTC(2004, 0, 1);
export function capitalIncreaseAbsoluteThreshold(giftDate: Date | undefined): number {
  return giftDate != null && giftDate.getTime() < THRESHOLD_3EOK_FROM ? 100_000_000 : 300_000_000;
}
/**
 * 2001.1.1. 전 증여 차단 — ⑧(`gift-deemed-validate.ts`)·⑫(`gift-deemed-input.ts`) 공용 leaf(사용자 결정 2026-12-09).
 * 당시 「상증령」§29(대통령령 제17039호 전문개정 전, MST 60435 실독)는 저가 초과배정·실권주 재배정만 두고
 * 고가 증자 규정이 없었다 ⇒ 현행 산식으로 계산하면 당시 법에 없던 세금이 나온다.
 * 입력은 화면의 `YYYY-MM-DD` 문자열이거나 Zod가 만든 UTC 자정 Date다. 미입력은 막지 않는다(공통 필수 검사 몫).
 */
export const CI_PRE2001_BLOCK_MESSAGE =
  "증여일이 2001.1.1. 전인 증자는 계산하지 않습니다 — 당시 상증령 §29에는 고가 증자 규정이 없었고 저가도 과세 범위가 달라 현행 산식을 쓸 수 없습니다";
export function capitalIncreasePre2001Blocked(giftDate: Date | string | undefined): boolean {
  if (giftDate == null || giftDate === "") return false;
  if (typeof giftDate === "string") return /^\d{4}-\d{2}-\d{2}/.test(giftDate) && giftDate.slice(0, 10) < "2001-01-01";
  return giftDate.getTime() < S29_RESTRUCTURED_FROM;
}

/** 기준금액 미달 사유 — 3억은 종전 문구 그대로, 1억은 시기 근거를 붙인다 */
export function belowThresholdReason(threshold: number, ratioLabel: string): string {
  return threshold === 300_000_000
    ? `이익이 기준금액(${ratioLabel}·3억) 미만`
    : `이익이 기준금액(${ratioLabel}·1억) 미만 — 2004.1.1. 전 증여는 1억원 (${GIFT.CI_THRESHOLD_1EOK_PRE2004_ADDENDA})`;
}

/**
 * 「상증령」§29② 본문 단서 — 증자 전·후 1주당 가액이 **모두** 영 이하이면 이익이 없는 것으로 본다.
 * 「증자 후」는 상장 단서(Min/Max)까지 적용한 뒤의 값이다 — 그것이 각 호가 이익 계산에 쓰는 가액이다.
 * 값은 대개 이미 0이지만(인수가도 0이어야 증자 후가 0) 사유가 「기준금액 미만」 등으로 뜨던 것을
 * 근거 조문으로 바로잡는다. 전환주식(§29②6호)의 두 시점 계산도 이 함수를 거친다.
 */
function nonPositiveProviso(preIssuePrice: number, perShareAfter: number): boolean {
  return preIssuePrice <= 0 && perShareAfter <= 0;
}
const NON_POSITIVE_REASON = `「상증령」§29② 단서 — 증자 전·후 1주당 가액이 모두 영 이하 — 이익 없음 (${GIFT.CI_NON_POSITIVE_PROVISO})`;

const SUBTYPE_NOTE: Record<NonNullable<CapitalIncreaseInput["subType"]>, string> = {
  forfeited_realloc: "실권주 재배정",
  third_party: "제3자 직접배정",
  excess: "초과배정",
  no_realloc: "실권주 미배정·특수관계인 인수",
};

/**
 * 「상증법」§39① 괄호 — **주권상장법인이 자본시장법 §9⑦ 모집방법으로 배정하는 경우는 제외**한다.
 * 「이하 이 항에서 같다」이므로 **§39① 전체**(1호 가·나·다·라 + 2호)에 걸린다.
 *
 * ⚠️ **이중부정**: 그 모집이 「상증령」§29③이 가리키는 자본시장법 **시행령 §11③ 간주모집**
 *    (50인 미만이지만 전매기준 해당으로 모집 의제)에 불과하면 **제외가 취소**되어 과세한다.
 *    형식적 간주모집을 통한 회피를 막는 구조다.
 *
 * ⚠️ **「주권상장법인이」는 AND 조건이다** — 법문의 주어가 주권상장법인이므로, 비상장법인이
 *    모집방법으로 배정하더라도 제외되지 않는다. 이 검사를 빠뜨리면 **과소과세**다(PO-9가 고정).
 */
/**
 * 「상증령」§29③ 시행일 — **〈신설 2016.2.5〉**(본문 실측).
 *
 * 그 전에는 §39①1호 가목 괄호의 「대통령령으로 정하는 경우」가 **공집합**이라
 * 간주모집이어도 제외가 유지된다(비과세). 두 선행 구간의 결론이 같으므로 컷오프 하나로 덮인다:
 *   · 2015-12-31 이전 — 괄호 단서 자체가 없음(대법원 2013두15798: 「모집방법」에 간주모집 포함)
 *   · 2016-01-01 ~ 2016-02-04 — 괄호는 있으나 위임받은 §29③ 부존재
 */
const DEEMED_OFFERING_CANCELS_FROM = Date.UTC(2016, 1, 5);

/**
 * 간주모집이어도 §29③ 신설 전이라 **제외가 유지되는가** — 단건·cap-table 공용(시기 축 단일 소스).
 * 미입력 = 시기 판정 불가 ⇒ 종전 동작(취소 = 과세) 유지. 필수화는 ⑧이 UI 경로에서 이미 하고 있다.
 */
export function deemedOfferingKeepsExclusion(giftDate: Date | undefined): boolean {
  return giftDate != null && giftDate.getTime() < DEEMED_OFFERING_CANCELS_FROM;
}

/** 간주모집이라 제외가 **취소되는가** — 증여일이 §29③ 시행일 이후일 때만 취소된다. */
function deemedOfferingCancelsExclusion(input: CapitalIncreaseInput): boolean {
  if (input.allocationMethod !== "deemed_public_offering" || input.isListed !== true) return false;
  return !deemedOfferingKeepsExclusion(input.giftDate);
}

/**
 * #37·#94 — 적용 법령 기준일. §39①은 증여일을 「대통령령으로 정하는 날」로 **전부 위임**하고
 * 「상증령」§29①이 갈래를 정한다(권리락일 / 전환한 날 / 납입일) ⇒ §29①에 따라 입력된 증여일을 echo한다.
 * §39·§29는 **2017.2.7. 이후 개정되지 않았다**(applicable_law 2017.01.02·2017.02.08 「현행과 동일」 실측).
 * 그 전 증여일에만 「현행 산식으로 계산했다」고 고지한다 — 옛 조문 내용은 이 엔진이 판정하지 않는다.
 */
const S39_UNCHANGED_SINCE = Date.UTC(2017, 1, 7);

export function capitalIncreaseLawDateEcho(giftDate: Date | undefined): { appliedLawDate?: string; eraNotice?: string } {
  if (giftDate == null || isNaN(giftDate.getTime())) return {};
  const appliedLawDate = giftDate.toISOString().slice(0, 10);
  if (giftDate.getTime() >= S39_UNCHANGED_SINCE) return { appliedLawDate };
  const base =
    "증여일이 2017.2.7. 전입니다 — 상증법 §39·상증령 §29는 그 뒤로 개정되지 않았지만 이 계산은 현행 산식으로 했습니다. 이 증여일에 시행되던 조문을 확인하십시오.";
  return { appliedLawDate, eraNotice: base + preThresholdEraNote(giftDate) };
}

/**
 * 2004.1.1. 전 — 금액기준만 당시 1억원으로 판정했음을 밝힌다(`capitalIncreaseAbsoluteThreshold`).
 * 2001.1.1. 전 — 당시 §29(대통령령 제17039호 전문개정 전, MST 60435 실독)는 저가 초과배정·실권주 재배정만 두고
 * 고가 증자 규정이 없었다 ⇒ 현행 산식 결과를 그대로 쓰면 안 된다는 점을 따로 적는다.
 */
const S29_RESTRUCTURED_FROM = Date.UTC(2001, 0, 1);
function preThresholdEraNote(giftDate: Date): string {
  if (capitalIncreaseAbsoluteThreshold(giftDate) === 300_000_000) return "";
  const amount = ` 기준금액(30% 요건과 함께 보는 금액)은 당시 1억원으로 판정했습니다 (${GIFT.CI_THRESHOLD_1EOK_PRE2004_ADDENDA}).`;
  return giftDate.getTime() < S29_RESTRUCTURED_FROM
    ? amount + " 2001.1.1. 전 증여는 당시 상증령 §29에 고가 증자 규정이 없었고 저가도 과세 범위가 달랐습니다 — 이 계산 결과를 그대로 쓰지 마십시오."
    : amount;
}

/**
 * ⚠️ **나목(실권주 미배정)에는 걸리지 않는다.** 제외 괄호는 「**배정**(…으로 배정하는 경우는
 *    제외한다)」으로 배정이라는 **구성요건 동사에 삽입**돼 있는데, 나목은 「해당 법인이
 *    **실권주를 배정하지 아니한** 경우」라 제외가 걸릴 배정 자체가 없다.
 *    두 독법 어느 쪽으로 읽어도 「나목 + 공모 = 0원」은 나오지 않는다:
 *      ① 구조 독법 — 배정이 없으니 괄호가 걸릴 자리가 없다 ⇒ 나목 그대로 과세
 *      ② 문언 대입 독법 — 「(공모배정을 제외한) 배정을 하지 아니한 경우」로 읽으면
 *         공모로 배정한 사안은 오히려 **나목 요건을 충족**한다 ⇒ 과세
 *    (anchor PO-S39-NOREALLOC-LOW·HIGH — 각 300,000,000 · 500,000,000이 0이 되던 것)
 */
export function publicOfferingExcluded(input: CapitalIncreaseInput): boolean {
  if (input.isListed !== true) return false;
  if ((input.subType ?? "forfeited_realloc") === "no_realloc") return false;
  if (input.allocationMethod === "public_offering") return true;
  // 간주모집도 §29③ 시행 전이면 「모집방법 배정」으로 제외된다.
  return input.allocationMethod === "deemed_public_offering" && !deemedOfferingCancelsExclusion(input);
}

/** 간주모집이라 제외가 취소된 경우에만 붙이는 근거 note (감사 추적성 — 세액은 normal과 같다) */
function deemedPublicOfferingNote(input: CapitalIncreaseInput): string | undefined {
  return deemedOfferingCancelsExclusion(input)
    ? `유가증권 모집방법 배정이나 간주모집이라 제외 취소 (${GIFT.CI_DEEMED_PUBLIC_OFFERING})`
    : undefined;
}

/**
 * 「상증법」§2 9호·§4의2①·③ — 수증자가 **영리법인**이면 증여세 납세의무자가 아니다.
 *
 * ⚠️ **이익 자체를 부정하는 것이 아니다.** 그 금액은 「법인세법 시행령」§89⑥이 §39·§29②를
 *    준용해 계산하는 **익금**으로 그대로 쓰인다 ⇒ 산출근거(breakdown)는 남기고 과세분만 0으로 둔다.
 * ⚠️ 「영리법인이면 항상 0」이 아니다 — §4의2②(명의신탁 §45의2)·§4의2④ 단서(§45의3~§45의5)는
 *    예외다. 그 조문들은 각자의 엔진이 다루고, 이 축은 **§39 경로에 한정**한다.
 */
/**
 * 제외 경로 공통 결과 — 산식 행은 남겨 「왜 0인지」가 보이게 하되 **결론 행의 라벨을 바꾼다**.
 *
 * 종전에는 제외 전 배열을 그대로 들고 `deemedGiftValue`만 0으로 뒀다. 그 결과 화면에
 * 헤드라인 「증여재산가액 0원」과 펼침 표 「증여재산가액 450,000,000」이 **동시에** 떴다.
 *
 * 「상증법」§39① 각 호 외의 부분은 「그 이익에 상당하는 금액을 … **증여재산가액**으로 한다」이고,
 * 같은 법 §31①이 「증여재산의 가액(이하 "증여재산가액"이라 한다)」으로 **과세대상 가액**에 한정해
 * 정의한다 ⇒ 제외되면 그 이름이 성립하지 않는다.
 *
 * ⚠️ **금액은 0으로 만들지 않는다.** 영리법인 경로에서 그 금액은 「법인세법 시행령」 제89조제6항이
 *    §39·§29②를 준용해 계산하는 **익금**으로 그대로 쓰이고, 공모 경로에서도 「왜 0인지」를
 *    사후에 재현하려면 산출값이 있어야 한다. 대신 `thresholdEcho.gain`에도 살려 둔다.
 * ⚠️ **기준금액 미달(§29②2·4호)로 0인 경로는 여기 오지 않는다** — 그쪽은 요건 불성립이 아니라
 *    계산 결과가 0이라 라벨이 이미 맞고, 그 행의 금액도 0이다.
 */
function excludedResult(
  breakdown: CalculationStep[],
  exclusionReason: string,
  conclusionLabel: string,
): DeemedGiftResult {
  const rows = [...breakdown];
  let gain = 0;
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (rows[i].label !== "증여재산가액") continue;
    gain = rows[i].amount;
    rows[i] = { ...rows[i], label: conclusionLabel };
    break;
  }
  return {
    type: "capital_increase",
    applied: false,
    deemedGiftValue: 0,
    breakdown: rows,
    exclusionReason,
    legalBasis: GIFT.CAPITAL_INCREASE,
    thresholdEcho: { gain },
  };
}

function forProfitCorpExcludedResult(breakdown: CalculationStep[]): DeemedGiftResult {
  return excludedResult(
    breakdown,
    `영리법인 수증자 — 증여세 납세의무자가 아님 (${GIFT.FOR_PROFIT_CORP_NOT_TAXPAYER})`,
    "제외 전 산출 이익 (「법인세법 시행령」 제89조제6항 준용 익금 — 증여세 미과세)",
  );
}

/**
 * 「상증법」§4의2④ — 법인세가 부과된 영리법인의 주주등에게는 증여세를 부과하지 않는다.
 * 금액은 보존한다 — 그 이익은 발행법인 단계에서 **법인세 익금으로 이미 과세**된 것이라
 * 허수가 아니다(§31①이 「증여재산가액」을 과세대상 가액에 한정 정의하므로 라벨만 바뀐다).
 */
function shareholderOfTaxedCorpExcludedResult(breakdown: CalculationStep[]): DeemedGiftResult {
  return excludedResult(
    breakdown,
    `법인세가 부과된 영리법인의 주주등 — 증여세 미부과 (${GIFT.SHAREHOLDER_OF_TAXED_CORP_EXEMPTION})`,
    "제외 전 산출 이익 (「상증법」§4의2④ — 주주등 증여세 미과세)",
  );
}

/** §39① 적용 제외 결과 — 산식 행은 남겨 「왜 0인지」가 보이게 한다 */
function publicOfferingExcludedResult(breakdown: CalculationStep[]): DeemedGiftResult {
  return excludedResult(
    breakdown,
    `주권상장법인의 유가증권 모집방법 배정 — §39① 적용 제외 (${GIFT.CI_PUBLIC_OFFERING_EXCLUSION})`,
    "제외 전 산출 이익 (§39① 적용 제외 — 미과세)",
  );
}

export function calcCapitalIncreaseGift(input: CapitalIncreaseInput): DeemedGiftResult {
  const result = (input.direction ?? "low") === "high" ? increaseHigh(input) : increaseLow(input);
  // 「상증법」§4의2⑥ 단서 — 배제 열거의 「제35조부터 제39조까지」에 §39가 들어 있다.
  //   계산 분기와 무관한 **상수 표지**라 진입점에서 한 번만 붙인다(배제 경로도 함께 덮는다).
  return {
    ...result,
    donorJointLiabilityExempt: jointLiabilityExemptForDeemedType("capital_increase"),
    // #37·#94 — 배제 경로도 덮도록 진입점에서 한 번만 붙인다(위 ⑥ 표지와 같은 이유)
    ...capitalIncreaseLawDateEcho(input.giftDate),
  };
}

/**
 * 「상증령」§29②2호 **다목** — 실권주 총수 × 증자후 신주인수자의 지분비율 ×
 * (신주인수자의 특수관계인의 실권주수 ÷ 실권주 총수).
 *
 * 실권주 총수가 약분되므로 **지분비율 × 특수관계인 실권주수**로 계산한다 — 법문 그대로
 * 세 항을 차례로 곱하면 중간 절사가 두 번 일어나 1원 단위가 어긋난다.
 * 두 인자가 **모두** 있을 때만 적용하고, 없으면 종전 동작(원시 실권주수)을 유지한다
 * (계획서 `gift-capital-increase-section39.plan.md:171`의 하위호환 방침).
 */
function danmokShares(input: CapitalIncreaseInput, fallback: number): number {
  const related = input.relatedAcquiredShares;
  const ratio = input.postIssueSubscriberRatio;
  if (related == null || ratio == null || ratio.denom <= 0) return fallback;
  return safeMultiplyThenDivide(related, ratio.numer, ratio.denom);
}

/** ①1호 저가발행 — 가/다/라목(기준금액 없음, §29②1) · 나목(기준 30%·3억, §29②2) */
function increaseLow(input: CapitalIncreaseInput): DeemedGiftResult {
  const { preIssuePrice, preIssueShares, newSharePrice, issuedShares, forfeitedShares } = input;
  const subType = input.subType ?? "forfeited_realloc";
  // 증자 후 1주당 가액 = [(증자전평가×증자전주식수)+(인수가×증자주식수)] ÷ (증자전+증자주식수)
  // §29②2호 가목 — **나목만** 그 수량이 「증자전의 지분비율대로 균등하게 증자하는 경우의
  //   증가주식수」다. 1호 가목(가·다·라목)은 「증자에 의하여 증가한 주식수」(실제)이므로
  //   여기서 갈라야 한다. 미입력은 실제 수량으로 되돌아간다(하위호환).
  const equalIssue = input.equalIssueShares;
  const perShareBasisShares =
    subType === "no_realloc" && equalIssue != null && equalIssue > 0 ? equalIssue : issuedShares;
  const theoretical = computeWeightedPerShare(preIssuePrice, preIssueShares, newSharePrice, perShareBasisShares);
  // §29②1가 단서 — 주권상장법인등은 증자후 평가가 산식값보다 **적으면** 그 평가액(Min)
  const perShareAfter = applyListedPerShareBound(theoretical, input, "min");
  // 다목 인수인 경유 — 차감항만 인수인에게 지급한 가액(㉯는 위에서 발행가로 계산했다 · 타입 JSDoc)
  const underwriterPrice = subType === "third_party" ? input.underwriterAcquisitionPrice : undefined;
  const perShareGain = perShareAfter - (underwriterPrice ?? newSharePrice); // 저가: 평가 > 인수가
  // 나목만 §29②2호 다목으로 가중한다. 가·다·라목(§29②1호 다목)은 「배정받은 실권주수 또는
  // 신주수」가 그대로 곱셈 인자라 원시 주식수가 맞다 — 같은 「다목」이지만 다른 호의 정의다.
  const attributedShares = subType === "no_realloc" ? danmokShares(input, forfeitedShares) : forfeitedShares;
  const base = perShareGain > 0 ? safeMultiply(perShareGain, attributedShares) : 0;

  let applied: boolean;
  let exclusionReason: string | undefined;
  let agg43Row: CalculationStep | undefined;
  let gateBlockedGain: number | undefined;
  if (subType === "no_realloc") {
    // §29②2: 차액 ≥ 증자후가 100분의 30 또는 「그 가액에 **다목의 규정에 의한 실권주수**를
    //         곱하여 계산한 가액」 ≥ 3억 ⇒ 3억 arm은 **가중 후** base로 판정한다.
    //         임계는 절사하지 않는다(`meetsRatioThreshold` — 절사는 과다과세 방향으로만 작동).
    // §43② — 3억 arm만 1년 이내 같은 호(1호) 선행 이익을 더해 판정한다. 비율 arm은 건별(#19).
    const ratioMet = meetsRatioThreshold(perShareGain, perShareAfter);
    const agg = aggregate43(input, base);
    agg43Row = agg.row;
    const threshold = capitalIncreaseAbsoluteThreshold(input.giftDate);
    applied = base > 0 && (ratioMet || agg.total >= threshold);
    exclusionReason = applied ? undefined : belowThresholdReason(threshold, "증자후가 30%");
    if (!applied && base > 0) gateBlockedGain = base;
  } else {
    // §29②1 가·다·라목: 기준금액 없음
    applied = base > 0;
    exclusionReason = applied ? undefined : "증자 후 1주가가 인수가 이하 — 이익 없음";
  }
  if (nonPositiveProviso(preIssuePrice, perShareAfter)) {
    applied = false;
    exclusionReason = NON_POSITIVE_REASON;
    gateBlockedGain = undefined;
  }
  const value = applied ? base : 0;

  // §39②: 이익을 증여한 소액주주 2명 이상 → 1인 의제 (저가발행 ①1호 한정, 집계 이익 불변)
  const imputation = input.smallShareholderImputation === true;
  const imputationNote = imputation ? " · §39② 소액주주 1인 의제" : "";

  const breakdown: CalculationStep[] = [
    ...(perShareAfter !== theoretical ? [{ label: "증자 후 1주당 가액 (산식 이론값)", amount: theoretical }] : []),
    { label: "증자 후 1주당 가액", amount: perShareAfter, lawRef: GIFT.CAPITAL_INCREASE,
      note: perShareAfter !== theoretical ? `주권상장법인 평가액 적용 (${GIFT.CONTRIBUTION_LISTED_LOW})` : undefined },
    { label: "신주 1주당 인수가액", amount: newSharePrice },
    ...(underwriterPrice != null
      ? [{ label: "인수인으로부터 취득한 1주당 가액", amount: underwriterPrice,
          note: "「상증법」§39①1호 다목 괄호 · 「상증령」§29④ — 차감은 이 가액, 증자 후 1주당 가액은 발행가 기준" }]
      : []),
    { label: "1주당 이익", amount: perShareGain },
    { label: "이익 귀속 주식수", amount: attributedShares,
      note: attributedShares !== forfeitedShares
        ? `§29②2호 다목 가중 — 실권주 ${forfeitedShares}주 × 증자후 지분비율`
        : undefined },
    { label: "증여재산가액", amount: value, lawRef: GIFT.CAPITAL_INCREASE, note: `§39①1호 저가발행 — ${SUBTYPE_NOTE[subType]}${imputationNote}` },
    ...(agg43Row ? [agg43Row] : []),
    ...(deemedPublicOfferingNote(input) ? [{ label: "배정 방법", amount: 0, note: deemedPublicOfferingNote(input) }] : []),
  ];
  // §39① 괄호 — 주권상장법인 모집방법 배정은 「배정」에서 제외되어 과세 요건 자체가 성립하지 않는다
  if (publicOfferingExcluded(input)) return publicOfferingExcludedResult(breakdown);
  // §4의2①·③ — 수증자가 영리법인이면 납세의무자가 아니다(산출근거는 남긴다)
  if (input.doneeIsForProfitCorp === true) return forProfitCorpExcludedResult(breakdown);
  // §4의2④ — 발행법인 수증이익에 법인세가 부과됐고 수증자가 그 법인의 주주등이면 미부과
  if (shareholderOfTaxedCorpExcluded(input)) return shareholderOfTaxedCorpExcludedResult(breakdown);
  return {
    type: "capital_increase",
    applied,
    deemedGiftValue: value,
    breakdown,
    exclusionReason,
    legalBasis: GIFT.CAPITAL_INCREASE,
    thresholdEcho: {
      gain: value,
      smallShareholderImputation: imputation,
      ...(gateBlockedGain != null ? { gateBlockedGain } : {}),
    },
  };
}

/** ①2호 고가발행 — 가목(기준금액 없음, §29②3) · 나목(비율·기준 30%·3억, §29②4) · 다·라목(비율, §29②5) */
function increaseHigh(input: CapitalIncreaseInput): DeemedGiftResult {
  const { preIssuePrice, preIssueShares, newSharePrice, issuedShares, forfeitedShares } = input;
  const subType = input.subType ?? "forfeited_realloc";
  const theoretical = computeWeightedPerShare(preIssuePrice, preIssueShares, newSharePrice, issuedShares);
  // §29②3나 단서 — 주권상장법인등은 증자후 평가가 산식값보다 **크면** 그 평가액(Max)
  const perShareAfter = applyListedPerShareBound(theoretical, input, "max");
  const perShareGain = newSharePrice - perShareAfter; // 고가: 인수가 > 평가
  const base = perShareGain > 0 ? safeMultiply(perShareGain, forfeitedShares) : 0;

  let value: number;
  let applied: boolean;
  let exclusionReason: string | undefined;
  let agg43Row: CalculationStep | undefined;
  let gateBlockedGain: number | undefined;
  // 5-B — 「상증령」§29②3·4·5호의 비율 가중을 **화면에 드러낸다**. 종전 breakdown은
  //   「1주당 차액 → 이익 귀속 주식수 → 증여재산가액」이라 산술이 맞지 않았다
  //   (8,334 × 30,000 = 250,020,000인데 결론은 75,006,000). 그 사이 단계가 가중이다.
  let weightNote: string | undefined;
  if (subType === "forfeited_realloc") {
    // §29②3호: 기준금액 없음. 다목 = 신주인수를 포기한 주주의 실권주수 ×
    //          (포기 주주의 특수관계인이 인수한 실권주수 ÷ 실권주 총수).
    //          `forfeitedShares`가 첫 항이고 두 인자가 비율을 이룬다. 미입력 = 가중 1.0(종전).
    const numer = input.relatedAcquiredShares;
    const denom = input.ratioDenomShares;
    const weighted =
      numer != null && denom != null && denom > 0
        ? safeMultiplyThenDivide(base, numer, denom)
        : base;
    if (weighted !== base && numer != null && denom != null)
      weightNote = `§29②3호 다목 — 특수관계인이 인수한 실권주수 ${numer.toLocaleString("ko-KR")} ÷ 실권주 총수 ${denom.toLocaleString("ko-KR")}`;
    applied = weighted > 0;
    value = applied ? weighted : 0;
    exclusionReason = applied ? undefined : "인수가가 증자후가 이하 — 이익 없음";
  } else {
    // §29②4(나목)·§29②5(다·라목): 특수관계인 비율 가중
    const numer = input.relatedAcquiredShares ?? 0;
    const denom = input.ratioDenomShares ?? 0;
    const weighted = denom > 0 ? safeMultiplyThenDivide(base, numer, denom) : 0;
    if (weighted !== base)
      weightNote =
        subType === "no_realloc"
          ? `§29②4호 — 특수관계인이 인수한 신주수 ${numer.toLocaleString("ko-KR")} ÷ 균등증자 가정 증자 주식총수 ${denom.toLocaleString("ko-KR")}`
          : `§29②5호 — 특수관계인이 인수한 신주수 ${numer.toLocaleString("ko-KR")} ÷ 주주 아닌 자 배정·초과인수 총수 ${denom.toLocaleString("ko-KR")}`;
    if (subType === "no_realloc") {
      // §29②4: 가중이익 ≥ 3억 또는 차액 ≥ 증자후가 100분의 30
      // §43② — 3억 arm만 1년 이내 같은 호(2호) 선행 이익을 더해 판정한다. 비율 arm은 건별(#19).
      const ratioMet = meetsRatioThreshold(perShareGain, perShareAfter);
      const agg = aggregate43(input, weighted);
      agg43Row = agg.row;
      const threshold = capitalIncreaseAbsoluteThreshold(input.giftDate);
      applied = weighted > 0 && (ratioMet || agg.total >= threshold);
      exclusionReason = applied ? undefined : belowThresholdReason(threshold, "증자후가 30%");
      if (!applied && weighted > 0) gateBlockedGain = weighted;
    } else {
      // §29②5 다·라목: 기준금액 없음
      applied = weighted > 0;
      exclusionReason = applied ? undefined : "특수관계인 인수 이익 없음";
    }
    value = applied ? weighted : 0;
  }
  if (nonPositiveProviso(preIssuePrice, perShareAfter)) {
    applied = false;
    value = 0;
    exclusionReason = NON_POSITIVE_REASON;
    gateBlockedGain = undefined;
  }

  const breakdown: CalculationStep[] = [
    { label: "신주 1주당 인수가액", amount: newSharePrice, lawRef: GIFT.CAPITAL_INCREASE },
    ...(perShareAfter !== theoretical ? [{ label: "증자 후 1주당 가액 (산식 이론값)", amount: theoretical }] : []),
    { label: "증자 후 1주당 가액", amount: perShareAfter,
      note: perShareAfter !== theoretical ? `주권상장법인 평가액 적용 (${GIFT.CONTRIBUTION_LISTED_HIGH})` : undefined },
    { label: "1주당 차액", amount: perShareGain },
    { label: "이익 귀속 주식수", amount: forfeitedShares },
    ...(weightNote ? [{ label: "비율 가중 전 이익", amount: base, note: weightNote }] : []),
    { label: "증여재산가액", amount: value, lawRef: GIFT.CAPITAL_INCREASE, note: `§39①2호 고가발행 — ${SUBTYPE_NOTE[subType]}` },
    ...(agg43Row ? [agg43Row] : []),
    ...(deemedPublicOfferingNote(input) ? [{ label: "배정 방법", amount: 0, note: deemedPublicOfferingNote(input) }] : []),
  ];
  // §39① 괄호는 「이하 이 항에서 같다」로 **2호(고가)에도** 걸린다
  if (publicOfferingExcluded(input)) return publicOfferingExcludedResult(breakdown);
  // §4의2①·③ — 수증자(고가에서는 신주 인수를 포기한 자)가 영리법인이면 납세의무자가 아니다
  if (input.doneeIsForProfitCorp === true) return forProfitCorpExcludedResult(breakdown);
  // §4의2④ — 발행법인 수증이익에 법인세가 부과됐고 수증자가 그 법인의 주주등이면 미부과
  if (shareholderOfTaxedCorpExcluded(input)) return shareholderOfTaxedCorpExcludedResult(breakdown);
  return {
    type: "capital_increase",
    applied,
    deemedGiftValue: value,
    breakdown,
    exclusionReason,
    legalBasis: GIFT.CAPITAL_INCREASE,
    thresholdEcho: { gain: value, ...(gateBlockedGain != null ? { gateBlockedGain } : {}) },
  };
}
