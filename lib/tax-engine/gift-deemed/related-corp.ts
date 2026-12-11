/**
 * §45의3 특수관계법인과의 거래를 통한 이익의 증여 의제 (일감몰아주기).
 * 시행령 §34의3. 교재 사례4(중소) 재현: 갑 20,520,000 + 을 16,200,000 = 36,720,000원.
 *
 * ★3개 비율 분리 (혼동 금지 — 중소만 우연히 거래50·보유10으로 같음):
 *   정상거래비율(상증령 §34의3⑦ 과세요건) / 한계보유비율(상증령 §34의3⑨ 수증자) /
 *   계산식 차감비율(상증법 §45의3①2호 · 상증령 §34의3⑬).
 *   ※ 인용은 법령명과 법/령 단계를 함께 적는다 — 항 번호만 쓰면 법과 시행령이 섞인다.
 */
import type { CalculationStep } from "../types/inheritance-gift.types";
import { GIFT } from "../legal-codes/inheritance-gift";
import { safeMultiplyThenDivide } from "../tax-utils";
import type { RelatedCorpInput, DeemedGiftResult, RcRecipientBreakdown } from "./types";
import {
  computeIndirectRatio,
  partitionSec13Paths,
  computeSec15Clause1,
  computeSec15Clause2,
  computeCommonExclusion,
  toDecimal,
  type Frac,
} from "./related-corp-helpers";
import { classifySec18 } from "./related-corp-ownership-graph";
import { enumerateOwnershipPaths } from "./related-corp-ownership-graph";
import { fracMaxZeroSubBig } from "./related-corp-ownership-graph";
import { fracMinBig } from "./related-corp-ownership-graph";
import { applyTwoFractionsBig } from "./related-corp-ownership-graph";
import { holdingInBeneficiary } from "./related-corp-ownership-graph";
import { splitOversBig } from "./related-corp-ownership-graph";
import { sumFracsBig } from "./related-corp-ownership-graph";
import { sumPathRatios } from "./related-corp-ownership-graph";
import { toBig } from "./related-corp-ownership-graph";
import { toNumberFrac } from "./related-corp-ownership-graph";
import type { FracBig } from "./related-corp-ownership-graph";
import { evalSec14n2 } from "./related-corp-sec14";
import { evalSec14n4 } from "./related-corp-sec14";
import { toNotApplied } from "./related-corp-sec14";
import { isSec18Partner } from "./related-corp-sec14";
import { sec14NotAppliedText } from "./related-corp-sec14";
import type { Sec14Ctx } from "./related-corp-sec14";
import { buildSec18Classification } from "./related-corp-sec14-notices";
import { buildSec14Notices } from "./related-corp-sec14-notices";
import { newSec14Collector } from "./related-corp-sec14-notices";
import { resolveRcEraExclusion, resolveRcEraNotice, resolveRcSec14n4Era } from "./related-corp-era";
import type { Sec14Item } from "./related-corp-sec14-types";

type Size = "small" | "medium" | "large";

/** §34의3⑦ 정상거래비율 (과세요건 판정) — 분자(분모 100) */
const NORMAL_TRADE_RATIO: Record<Size, number> = { small: 50, medium: 40, large: 30 };

/** §34의3⑨ 한계보유비율 (수증자 판정) — 분자(분모 100) */
const MARGINAL_OWNERSHIP_RATIO: Record<Size, number> = { small: 10, medium: 10, large: 3 };

/**
 * §45의3①2호 계산식 거래비율차감 (legal_research 박스 verbatim 검증 — get_law_text 미렌더 우회).
 * 가목(중소)="정상거래비율을 초과"(§⑦ 50%) / 나목(중견)="정상거래비율의 100분의50을 초과"(40×50%=20%) / 다목(일반)="100분의5를 초과"(고정 5%).
 */
const TRADE_RATIO_DEDUCTION: Record<Size, number> = { small: 50, medium: 20, large: 5 };

/**
 * §45의3①2호 계산식 보유비율차감 (legal_research 박스 verbatim 검증).
 * 가목(중소)="한계보유비율을 초과"(§⑨ 10%) / 나목(중견)="한계보유비율의 100분의50을 초과"(10×50%=5%) / 다목(일반)="주식보유비율"(차감 없음, 0).
 */
const OWNERSHIP_RATIO_DEDUCTION: Record<Size, number> = { small: 10, medium: 5, large: 0 };

/**
 * §45의3①1호나목2) — 중소·중견이 **아닌** 법인의 추가 과세요건 임계.
 * 상증령 §34의3(1천억원 규정 항) 본문 verbatim:
 *   「법 제45조의3제1항제1호나목2)에서 "대통령령으로 정하는 금액"이란 1천억원을 말한다.」
 *
 * ⚠️ 같은 항 **단서**(사업부문별로 회계를 구분한 경우 「1천억원 × 사업부문별 매출액 ÷ 전체
 *    매출액」으로 안분)는 법 §45의3① 각 호 외 부분 **후단**(사업부문별 계산)에 걸리는데,
 *    그 축이 이 엔진에 없다 — 단서를 흉내 내면 근거 없이 임계를 낮추게 되므로 본문만 쓴다.
 */
const LARGE_RELATED_SALES_THRESHOLD = 100_000_000_000;

const RATIO_DENOM = 100;

/**
 * 지배주주 후보가 둘 이상일 때의 표시 문구 — 영 §34의3① 후단이 상증칙 §10의7로 위임한 **판정 순서**를
 * 그대로 싣는다(①본인+친족 보유비율 합 → ②특수관계법인 매출액 → ③최근 대표이사). 이 엔진은 후보별
 * 친족 묶음·대표이사 이력을 입력받지 않아 순서를 적용하지 않는다. 지배주주 표시는 세액에 쓰이지 않는다
 * (세액 경로 `rulingGroupIds`는 입력한 관계로 정한다).
 */
const RULING_TIE_MESSAGE =
  `동점 — 판정 불가 (${GIFT.RELATED_CORP_RULING_RULE} 순서: ①본인+친족 주식보유비율 합 → ` +
  "②특수관계법인 매출액 → ③최근 대표이사)";

/**
 * 과세요건 미충족 사유 — **어느 갈래가 왜 막혔는지**까지 적는다.
 *
 * 종전에는 규모와 무관하게 「특수관계법인거래비율이 정상거래비율 이하」 하나였다.
 * 일반기업은 나목2)라는 **두 번째 갈래**가 있으므로, 그 문구는 25%처럼 나목2) 밴드에
 * 들어간 사안에도 「요건 미충족」을 단정해 **거짓 안전 신호**가 된다.
 */
function buildExclusionReason(size: Size, twoThirdsMet: boolean, relatedNet: number): string {
  if (size !== "large") {
    return "특수관계법인거래비율이 정상거래비율 이하 — 과세요건 미충족 (상증법 §45의3①1호가목)";
  }
  if (!twoThirdsMet) {
    return "특수관계법인거래비율이 정상거래비율의 3분의 2 이하 — 나목1)·2) 모두 미해당 (상증법 §45의3①1호나목)";
  }
  return (
    "특수관계법인거래비율은 정상거래비율의 3분의 2를 초과하나, 특수관계법인에 대한 매출액" +
    `(과세제외매출 차감 후 ${relatedNet.toLocaleString("ko-KR")}원)이 1천억원 이하 — ` +
    "과세요건 미충족 (상증법 §45의3①1호나목2) · 상증령 §34의3)"
  );
}

export function calcRelatedCorpGift(input: RelatedCorpInput): DeemedGiftResult {
  const {
    enterpriseSize,
    totalSales,
    preTaxAdjOperatingIncome,
    taxableIncome,
    corporateTaxNet,
    distributableProfit = 0,
    shareholders,
    intermediaryCorps,
    salesPartners,
  } = input;

  // ── 단계0: 행위시법 — 증여시기(§45의3③ 「사업연도 종료일」)에 시행 중이던 법령 ──
  //  구법(~2017-12-31)은 계산식이 **단일식**이고 중견의 정상거래비율도 달랐다. 현행 3분기
  //  산식으로 계산하면 과세요건조차 미충족인 건에 세금이 생긴다(실측 37,500,000원) —
  //  「법 근거 없이 불리하게 적용하지 않는다」는 정책상 계산하지 않고 차단한다.
  const eraExclusion = resolveRcEraExclusion(input.fiscalYearEndDate);
  if (eraExclusion) {
    return {
      type: "related_corp",
      applied: false,
      deemedGiftValue: 0,
      breakdown: [],
      exclusionReason: eraExclusion,
      legalBasis: GIFT.RELATED_CORP,
      aggregationExcluded: true,
      aggExclClass: "deemed_profit",
      recipientBreakdown: [],
      baseAfterTaxProfit: 0,
      // 결과뷰가 「과세요건 미충족」 표를 그리지 않도록 **명시**한다 — 이 차단은 요건 판정이
      // 아니라 적용 법령의 문제다. `taxRequirementMet === undefined` 같은 대리 지표로
      // 추론하면 다른 이유로 그 필드가 비는 날 조용히 어긋난다.
      eraBlocked: true,
      ...(input.fiscalYearEndDate ? { appliedLawDate: input.fiscalYearEndDate } : {}),
    };
  }
  const n4Era = resolveRcSec14n4Era(input.fiscalYearEndDate);
  // ⑭4호 시기 밴드 고지는 4호를 입력한 경우에만 붙는다(상시 고지는 노이즈)
  const eraNotice =
    [resolveRcEraNotice(input.fiscalYearEndDate), salesPartners.some((p) => p.sec14n4) ? n4Era.notice : undefined]
      .filter((x): x is string => !!x)
      .join(" ") || undefined;

  const individuals = shareholders.filter((s) => !s.isCorporate);

  // ── 단계1: 지배주주 판정 (상증령 §34의3①) ──
  //
  //  조문은 **1호와 2호를 분기**한다. 종전 코드는 2호의 알고리즘(직접+간접 최대)을 규모·유형과
  //  무관하게 **무조건** 적용해, 최고 직접보유자가 개인인 사안에서 엉뚱한 사람을 지목했다.
  //    1호 「… 최대주주등 중에서 그 법인에 대한 **직접보유비율이 가장 높은 자가 개인**인 경우에는
  //         **그 개인**」
  //    2호 「… 직접보유비율이 가장 높은 자가 **법인**인 경우에는 그 법인에 대한 직접보유비율과
  //         간접보유비율을 모두 합하여 계산한 비율이 가장 높은 개인」
  //  실측 반례: 갑(직접 40%) / 을(직접 20% + B법인 경유 간접 30% = 50%) / 소액주주 10%.
  //    1호 ⇒ 최고 직접보유자가 개인 「갑」이므로 **갑**. 종전 엔진 ⇒ 합계가 큰 **「을」**.
  //
  //  ⚠️ 모집단은 「해당 법인의 **최대주주등**」(법 §19② 그룹)이다 — 지배주주와의 관계가
  //     `other`인 개인도 포함될 수 있으므로 relation으로 걸러서는 안 된다.
  //  ⚠️ 이 값은 **표시 전용**이다(세액 경로인 `rulingGroupIds`는 relation으로 정한다).
  const topDirect = [...shareholders].sort(
    (a, b) => toDecimal(b.directRatio) - toDecimal(a.directRatio),
  )[0];
  const rulingRanked = individuals
    .map((s) => ({
      id: s.id,
      name: s.name,
      decimal:
        toDecimal(s.directRatio) +
        toDecimal(computeIndirectRatio(s.id, intermediaryCorps, "ruling")),
    }))
    .sort((a, b) => b.decimal - a.decimal);
  //  동점이면 조문은 「경영에 관한 사실상의 영향력이 더 큰 자로서 **재정경제부령으로 정하는
  //  자**」(상증칙 §10의7의 순서)로 넘긴다 — 그 축이 이 엔진에 없으므로 **임의로 1순위를
  //  고르지 않고** 판정 불가를 표시한다. 조용히 한 명을 고르면 근거 없는 단정이 된다.
  const rulingShareholder = ((): string => {
    if (!topDirect) return "지배주주";
    if (!topDirect.isCorporate) {
      // 1호 — 최고 직접보유자가 개인이면 그 개인이다.
      const tiedTop = shareholders.filter(
        (s) => toDecimal(s.directRatio) === toDecimal(topDirect.directRatio),
      );
      if (tiedTop.length > 1) return RULING_TIE_MESSAGE;
      return topDirect.name.trim() || "지배주주";
    }
    // 2호 — 최고 직접보유자가 법인이면 직접+간접 합계가 가장 높은 «개인»이다.
    const top = rulingRanked[0];
    if (!top) return "지배주주";
    if (rulingRanked.filter((r) => r.decimal === top.decimal).length > 1)
      return RULING_TIE_MESSAGE;
    return top.name.trim() || "지배주주";
  })();
  // 지배주주등 = 지배주주 후보(self) + 친족(relative)
  const rulingGroupIds = individuals
    .filter((s) => s.relation === "self" || s.relation === "relative")
    .map((s) => s.id);

  // ── 단계2·3: 특수관계법인·거래비율·과세요건 (수혜법인 단위 1회) ──
  const relatedSales = salesPartners
    .filter((p) => p.isRelated)
    .reduce((a, p) => a + p.salesAmount, 0);
  const commonExclusion = computeCommonExclusion(salesPartners);
  const tradeRatioNumer = relatedSales - commonExclusion;
  const tradeRatioDenom = totalSales - commonExclusion;
  const normalTrade = NORMAL_TRADE_RATIO[enterpriseSize];
  const marginal = MARGINAL_OWNERSHIP_RATIO[enterpriseSize];
  const marginalFrac: Frac = { numer: marginal, denom: RATIO_DENOM };
  // §45의3①1호**가목**(중소·중견) = 같은 호 **나목1)**「가목에 따른 사유」(일반) — 전 규모 공통.
  //   거래비율 > 정상거래비율: numer/denom > threshold/100 → numer×100 > denom×threshold
  const clauseAMet = tradeRatioNumer * RATIO_DENOM > tradeRatioDenom * normalTrade;

  // §45의3①1호**나목2)** — 중소·중견이 아닌 법인에만 있는 **택일** 요건.
  //   「특수관계법인거래비율이 정상거래비율의 3분의 2를 초과하는 경우로서 특수관계법인에 대한
  //    매출액이 … 대통령령으로 정하는 금액을 초과하는 경우」.
  //   둘 다 조문상 «초과»라 경계값(정확히 3분의 2 · 정확히 1천억원)은 **미해당**이다.
  //
  //   ⚠️ 1천억원과 견줄 「특수관계법인에 대한 매출액」은 법 §45의3④가 「제1항에 따른 매출액에서
  //      … 대통령령으로 정하는 매출액은 제외한다」고 정한 뒤의 금액이다 — 거래비율 분자와
  //      **같은 기준선**(`tradeRatioNumer` = 특수관계매출 − 과세제외매출)을 쓴다.
  //   ⚠️ BigInt — 대기업 매출 규모에서 `denom × normalTrade × 2`가 2^53을 넘는다
  //      (실측: 총매출 300조·비특수관계 225조 → 225e12 × 30 × 2 = 1.35e16 > 9.0e15).
  const twoThirdsMet =
    BigInt(tradeRatioNumer) * 300n > BigInt(tradeRatioDenom) * BigInt(normalTrade) * 2n;
  const clauseB2Met =
    enterpriseSize === "large" && twoThirdsMet && tradeRatioNumer > LARGE_RELATED_SALES_THRESHOLD;

  const taxRequirementMet = clauseAMet || clauseB2Met;
  const taxRequirementClause = clauseAMet
    ? enterpriseSize === "large"
      ? "상증법 §45의3①1호나목1)"
      : "상증법 §45의3①1호가목"
    : clauseB2Met
      ? "상증법 §45의3①1호나목2)"
      : undefined;

  const echo = {
    // §45의3③ — 증여시기는 「수혜법인의 해당 사업연도 종료일」이다(거래일·신고일이 아니다).
    //   저장소 4개 엔진이 쓰는 `appliedLawDate` 관례를 증여의제에도 맞춘다.
    ...(input.fiscalYearEndDate ? { appliedLawDate: input.fiscalYearEndDate } : {}),
    rulingShareholder,
    tradeRatio: { numer: tradeRatioNumer, denom: tradeRatioDenom },
    relatedSales,
    taxableExcludedSales: commonExclusion,
    tradeRatioNumer,
    tradeRatioDenom,
    taxRequirementMet,
    ...(taxRequirementClause ? { taxRequirementClause } : {}),
    normalTradeRatio: { numer: normalTrade, denom: RATIO_DENOM } as Frac,
    marginalOwnershipRatio: marginalFrac,
    ...(eraNotice ? { eraNotice } : {}),
  };

  if (!taxRequirementMet) {
    return {
      type: "related_corp",
      applied: false,
      deemedGiftValue: 0,
      breakdown: [
        { label: "특수관계법인 매출 합계", amount: relatedSales, lawRef: GIFT.RELATED_CORP },
        { label: "과세제외매출액(§⑩)", amount: commonExclusion },
      ],
      exclusionReason: buildExclusionReason(enterpriseSize, twoThirdsMet, tradeRatioNumer),
      legalBasis: GIFT.RELATED_CORP,
      // §47① 합산배제증여재산(§45의3). §55①2호 — 증여의제이익 그대로 과세표준(3천만 공제 없음). (H-40·G-4)
      aggregationExcluded: true,
      aggExclClass: "deemed_profit",
      recipientBreakdown: [],
      baseAfterTaxProfit: 0,
      ...echo,
    };
  }

  // ── 단계4: 수증자 판정 (recipient 모드 — §⑱ 간접출자법인 경유만) ──
  //  영 §34의3⑧ 「직접보유비율과 간접보유비율(제18항 각 호의 어느 하나에 해당하는 간접출자법인을 통하여 …)을 합하여 계산한
  //  비율이 한계보유비율을 초과하는 자」. 간접보유비율은 소유 그래프의 경로 곱의 합(BigInt)이다.
  const cls = classifySec18(intermediaryCorps, rulingGroupIds);
  const recipientPathsById = new Map(
    individuals
      .filter((s) => s.relation === "self" || s.relation === "relative")
      .map((s) => [s.id, enumerateOwnershipPaths(s.id, intermediaryCorps, "recipient", rulingGroupIds)] as const),
  );
  const recipients = individuals
    .filter((s) => s.relation === "self" || s.relation === "relative")
    .filter((s) => {
      const ind = sumPathRatios(recipientPathsById.get(s.id) ?? []);
      // 직접 + 간접 > 한계: (d.n/d.d + i.n/i.d) > marginal/100
      const totalNumer = BigInt(s.directRatio.numer) * ind.denom + ind.numer * BigInt(s.directRatio.denom);
      const totalDenom = BigInt(s.directRatio.denom) * ind.denom;
      return totalNumer * BigInt(RATIO_DENOM) > totalDenom * BigInt(marginal);
    });

  // ── 단계5 공통: 세후영업이익 앞부분 (수혜법인 단위) ──
  // capRatio = min(preTaxAdj/taxableIncome, 1). preTaxAdj ≥ taxableIncome → 1 (전액 차감).
  const capApplied = preTaxAdjOperatingIncome >= taxableIncome;
  const taxDeduct = capApplied
    ? corporateTaxNet
    : safeMultiplyThenDivide(corporateTaxNet, preTaxAdjOperatingIncome, taxableIncome);
  const baseAfterTax = preTaxAdjOperatingIncome - taxDeduct;

  const tradeDeduction = TRADE_RATIO_DEDUCTION[enterpriseSize];
  const rows: RcRecipientBreakdown[] = [];
  const collector = newSec14Collector();
  const sec14Ctx: Sec14Ctx = {
    nodes: intermediaryCorps,
    shareholders,
    rulingGroupIds,
    cls,
    ...(input.fiscalYearEndDate ? { fiscalYearEndDate: input.fiscalYearEndDate } : {}),
  };

  for (const r of recipients) {
    // ── §⑭ 출자관계별 추가 과세제외 ──────────────────────────────────────────
    //  대상은 「제10항 각 호의 어느 하나에 해당하지 **아니하는**」 매출처뿐이다(⑭ 본문).
    //  ⑭ 후단 「동시에 해당하는 경우에는 더 큰 금액으로 한다」는 **같은 거래가 여러 호에
    //  동시 해당할 때**의 규칙이므로 매출처 단위 `Math.max`, 매출처 사이는 합산이다
    //  (⑩ 쪽 `computeCommonExclusion`이 같은 구조를 쓴다).
    //  1호(전액)·3호(수증자 보유비율)·**2호·4호**(지주회사·간접출자법인 경유)를 매출처 단위로 max, 매출처 사이는 합산.
    //  2호·4호는 A안(사용자 결정)으로 이 수증자의 **모든 출자관계**에 넣는다 — `related-corp-sec14.ts` 헤더.
    let additionalExclusion = 0;
    const sec14Items: Sec14Item[] = [];
    const rulingPaths = salesPartners.some((p) => p.sec14n2)
      ? enumerateOwnershipPaths(r.id, intermediaryCorps, "ruling")
      : [];
    const recipientPaths = recipientPathsById.get(r.id) ?? [];
    for (const p of salesPartners) {
      if (!p.isRelated || (p.exclusionTypes?.length ?? 0) > 0) continue;
      // ⑭1호 — 「수혜법인이 제18항에 따른 간접출자법인인 특수관계법인과 거래한 매출액」 «전액»
      const sec14n1 = isSec18Partner(p, intermediaryCorps, cls) ? p.salesAmount : 0;
      // ⑭3호 — 「… 매출액에 지배주주등의 그 특수관계법인에 대한 주식보유비율을 곱한 금액」
      const stake = p.rulingShareholderStakes?.find((x) => x.shareholderId === r.id);
      const sec14n3 = stake
        ? safeMultiplyThenDivide(p.salesAmount, stake.ratio.numer, stake.ratio.denom)
        : 0;
      // ⑭2호·4호 — 판정 불성립이면 금액 0 + 사유를 모은다(고지)
      const e2 = p.sec14n2 ? evalSec14n2(p, sec14Ctx, rulingPaths) : undefined;
      const e4 = p.sec14n4 ? evalSec14n4(p, sec14Ctx, recipientPaths) : undefined;
      for (const [clause, ev] of [[2, e2], [4, e4]] as const) {
        if (!ev) continue;
        if (ev.applied) collector.anyApplied = true;
        else if (ev.reason === "unconfirmed") collector.unconfirmed.add(`${p.id}|${clause}`);
        else {
          const na = toNotApplied(p.name.trim() || "(이름 없음)", clause, ev, r.name.trim() || "지배주주등");
          collector.notApplied.set(`${p.id}|${clause}|${ev.reason}|${na.recipientName}`, na);
        }
      }
      const sec14n2 = e2?.applied ? e2.amount : 0;
      const sec14n4 = e4?.applied ? e4.amount : 0;
      const best = Math.max(sec14n1, sec14n3, sec14n2, sec14n4);
      additionalExclusion += best;
      const candidates: Sec14Item["candidates"] = [];
      if (p.intermediaryCorpShareholderId)
        candidates.push({ clause: 1, amount: sec14n1, ...(sec14n1 === 0 ? { notApplied: "상증령 §34의3⑱에 따른 간접출자법인(1호·2호·3호)에 해당하지 않습니다" } : {}) });
      if (stake) candidates.push({ clause: 3, amount: sec14n3, stake: stake.ratio });
      for (const [clause, ev] of [[2, e2], [4, e4]] as const) {
        if (!ev) continue;
        candidates.push(
          ev.applied
            ? { clause, amount: ev.amount, viaCorpName: ev.viaName, stake: ev.stake }
            : { clause, amount: 0, ...(ev.viaName ? { viaCorpName: ev.viaName } : {}), notApplied: sec14NotAppliedText(clause, ev) },
        );
      }
      if (candidates.length > 0) {
        const win = best > 0 ? candidates.find((c) => c.amount === best && !c.notApplied) : undefined;
        sec14Items.push({
          partnerName: p.name.trim() || "(이름 없음)",
          salesAmount: p.salesAmount,
          ...(win ? { appliedClause: win.clause } : {}),
          appliedAmount: best,
          candidates,
        });
      }
    }
    const totalExclusion = commonExclusion + additionalExclusion;

    // 단계5: 세후영업이익(수증자별) = baseAfterTax × (총매출 − 과세제외) / 총매출
    const pretaxProfit = safeMultiplyThenDivide(baseAfterTax, totalSales - totalExclusion, totalSales);

    // 단계6: 거래비율 − 거래비율차감 (수증자별 과세제외 반영)
    const recTradeNumer = relatedSales - totalExclusion;
    const recTradeDenom = totalSales - totalExclusion;
    const tradeOverNumerBig =
      BigInt(recTradeNumer) * BigInt(RATIO_DENOM) - BigInt(recTradeDenom) * BigInt(tradeDeduction);
    const tradeOver: Frac = {
      numer: Number(tradeOverNumerBig > 0n ? tradeOverNumerBig : 0n),
      denom: recTradeDenom * RATIO_DENOM,
    };

    // ── 단계7: 보유비율 − 보유비율차감 (한계 간접 우선차감, 음수 방지) ──────────
    //  §⑬ 전단 — 증여의제이익은 「출자관계(**간접보유비율이 1천분의 1 미만인 경우의 해당
    //  출자관계는 제외**)별로 각각 구분하여 계산한 금액을 모두 합하여」 계산한다.
    //
    //  ⚠️ 이 제외는 **이익 계산에만** 건다. 위 `recipients` 필터(§⑧ 수증자 판정 —
    //     직접+간접이 한계보유비율 초과)에는 같은 카브아웃이 없으므로 그쪽은 합산값을
    //     그대로 쓴다. 두 축을 섞으면 법령상 수증자인 사람이 대상에서 빠진다.
    //
    //  ⚠️ 미소 관계를 살려 두면 «세액이 두 방향으로» 틀렸다 —
    //     일반기업은 `OWNERSHIP_RATIO_DEDUCTION.large = 0`이라 그 간접분이 곧바로 이익이 되고,
    //     중소·중견은 미소 관계가 한계보유비율 차감분 일부를 «흡수»해 직접초과가 커진다.
    const { kept: sec13Kept, excluded: sec13Excluded } = partitionSec13Paths(recipientPaths);
    const ind: FracBig = sumPathRatios(sec13Kept);
    const ownershipDeduction: Frac = { numer: OWNERSHIP_RATIO_DEDUCTION[enterpriseSize], denom: RATIO_DENOM };
    const dedBig = toBig(ownershipDeduction);
    const indirectDeduct = fracMinBig(ind, dedBig); // 간접에서 먼저 차감
    const remaining = fracMaxZeroSubBig(dedBig, indirectDeduct); // 잔여 차감분
    const indirectOver = fracMaxZeroSubBig(ind, dedBig);
    const directOver = fracMaxZeroSubBig(toBig(r.directRatio), remaining);

    // 단계8: 직접/간접 출자관계별 증여의제이익 (floor 1회)
    const directGain = applyTwoFractionsBig(pretaxProfit, tradeOver, directOver);
    const indirectGain = indirectOver.numer > 0n ? applyTwoFractionsBig(pretaxProfit, tradeOver, indirectOver) : 0;

    // ── 단계9: §⑮ 배당공제 ────────────────────────────────────────────────
    //  「… 수혜법인 또는 간접출자법인으로부터 배당받은 소득이 있는 경우에는 다음 각 호의
    //    구분에 따른 금액을 **해당 출자관계의** 증여의제이익에서 공제한다. 다만, 공제 후의
    //    금액이 음수인 경우에는 영으로 본다.」
    //
    //  ⚠️ 「해당 출자관계의」가 이 조문의 핵심이다 — 1호는 **직접** 출자관계의 이익에서,
    //     2호는 **그 간접출자법인을 경유한** 출자관계의 이익에서만 뺀다. 종전 코드는
    //     `Math.max(0, directGain - dividendDeduction) + Math.max(0, indirectGain)`으로
    //     공제 슬롯이 **직접 쪽에 하나뿐**이었다 — 2호는 값이 0인 게 아니라 **자리가 없었다**.
    //  단서 「공제 후의 금액이 음수인 경우에는 영으로 본다」 — 초과분은 **버려지지** 다른
    //  출자관계로 넘어가지 않는다. 기록값도 실제 차감액으로 맞춘다(표시↔차감 일관성):
    //  산식값 그대로 두면 화면에 「−200억 / 소계 0」처럼 서로 맞지 않는 두 수가 나란히 찍힌다.
    //  🔴 **영업손실(세후영업이익 < 0) 경로** — 여기서 0으로 먼저 자른다.
    //     §45의3①2호의 계산식은 「세후영업이익 × 초과거래비율 × 초과보유비율」이라 세후영업이익이
    //     음수면 곱도 음수가 되는데, **증여재산가액이 음수일 수는 없다**.
    //     ⚠️ W11에서 바깥 `max(0, …)`을 「죽은 코드」라며 뺐는데, 그 증명(`directGain − sec15n1 ≥ 0`)은
    //        **`directGain ≥ 0`일 때만** 성립했다. 영업손실이면 `computeSec15Clause1`이 0을 돌려주고
    //        `Math.min(0, 음수)`가 **음수를 고른다** — 실측: 배당공제 열에 −1,500,000,000,
    //        간접보유가 있으면 증여의제이익 합계가 **−900,000,000**이 됐다(RC-6-i가 경고한 지점).
    //     ⇒ 클램프를 「공제 후」가 아니라 **「공제 전 base」**에 둔다. 그러면 아래 두 `Math.min`의
    //        전제(base ≥ 0)가 실제로 성립해, 관문이 하나라는 성질도 유지된다.
    const directBase = Math.max(0, directGain);
    const indirectBase = Math.max(0, indirectGain);

    const sec15n1 = Math.min(
      computeSec15Clause1(r.dividendFromBeneficiary ?? 0, directBase, distributableProfit, r.directRatio),
      directBase,
    );

    //  2호는 경유 법인마다 분모가 다르므로 출자관계별로 계산하고, 음수 방지 클램프도
    //  **관계별로** 건다(조문 단서가 「해당 출자관계의 증여의제이익」을 대상으로 한다).
    //  다층에서는 「간접출자법인」 = 수증자가 **직접 보유한 법인**(분모의 「지배주주등의 간접출자법인에 대한 직접보유비율」이
    //  그 법인에만 정의된다)이고, 「해당 출자관계」 = 그 법인을 시작으로 하는 경로들의 묶음이다(계획서 V-14 — 깊이-1은
    //  경로 1개라 종전과 같다). 「간접출자법인의 수혜법인에 대한 주식보유비율」은 그 법인의 직·간접 경로합이다.
    let sec15n2 = 0;
    if (sec13Kept.length > 0) {
      const { overs } = splitOversBig(sec13Kept, dedBig);
      const byFirstHop = new Map<number, FracBig[]>();
      for (const { path, over } of overs) {
        if (over.numer <= 0n) continue;
        const hop = path.firstHopIndex ?? 0;
        byFirstHop.set(hop, [...(byFirstHop.get(hop) ?? []), over]);
      }
      for (const [hop, hopOvers] of byFirstHop) {
        // 구 구현과 같은 «첫 일치 행» 해소(중복 행 입력의 기존 동작 보존)
        const corpIdx = intermediaryCorps.findIndex((c) => c.corpShareholderId === intermediaryCorps[hop].corpShareholderId);
        const corp = intermediaryCorps[corpIdx];
        const owner = corp.owners.find((o) => o.individualId === r.id);
        if (!owner?.dividendIncome) continue;
        const pathGain = Math.max(0, applyTwoFractionsBig(pretaxProfit, tradeOver, sumFracsBig(hopOvers)));
        const deduction = computeSec15Clause2(
          owner.dividendIncome,
          pathGain,
          corp.distributableProfit ?? 0,
          distributableProfit,
          holdingInBeneficiary(corpIdx, intermediaryCorps),
          owner.ratio,
        );
        sec15n2 += Math.min(deduction, pathGain);
      }
    }

    const dividendDeduction = sec15n1 + sec15n2;
    //  §⑮ 단서의 「음수면 0」은 **공제액을 그 출자관계의 이익까지로 자르는 것**과 같다(위 두 곳의
    //  `Math.min`). 그 위에 또 `max(0, …)`을 걸면 관문이 둘이 되어 한쪽을 지워도 테스트가
    //  빨개지지 않는다 — 공제 축의 관문은 `Math.min` 하나다.
    //  **영업손실 축의 관문은 별개**로 위의 `directBase`·`indirectBase`가 진다(두 축을 섞지 말 것).
    //
    //  간접 쪽이 안전한 이유(처음에 반대로 적었다가 뮤테이션에서 잡혔다):
    //    `sec15n2`는 관계별 `floor`의 **합**이고 `indirectGain`은 합산 후 **1회** floor인데,
    //    `floor(a) + floor(b) ≤ floor(a + b)` 이므로 합이 총액을 **넘을 수 없다**.
    //    (「최대 (관계수−1)원 더 클 수 있다」는 방향이 뒤집힌 서술이었다. 부등호는 반대다.)
    //  이 부등식은 anchor [S15-10]이 2경유 과다공제 사안으로 고정한다.
    const subtotal = (directBase - sec15n1) + (indirectBase - sec15n2);

    rows.push({
      recipientName: r.name.trim() || "지배주주등",
      directGain,
      indirectGain,
      subtotal,
      pretaxProfit,
      tradeRatioOver: tradeOver,
      directRatioRaw: r.directRatio,
      indirectRatioRaw: toNumberFrac(ind),
      directOwnershipOver: toNumberFrac(directOver),
      indirectOwnershipOver: toNumberFrac(indirectOver),
      additionalExclusion,
      totalExclusion,
      dividendDeduction,
      ...(sec13Excluded.length > 0 ? { sec13ExcludedCount: sec13Excluded.length } : {}),
      ...(sec14Items.length > 0 ? { sec14Items } : {}),
    });
  }

  const deemedGiftValue = rows.reduce((a, b) => a + b.subtotal, 0);

  //  ⑱ 간접출자법인 분류(1·2·3호)는 이제 판정한다 — 옛 «2·3호 미판정» 고지(`sec18ScopeNotice`)는 더 이상 만들지 않는다.
  //  어느 법인이 간접보유비율에서 빠졌는지는 `sec18Classification` echo가 보여 준다.
  const sec14Notices = buildSec14Notices(collector, intermediaryCorps, salesPartners, cls);
  const sec18Classification =
    intermediaryCorps.length > 0 ? buildSec18Classification(intermediaryCorps, shareholders, cls) : undefined;

  const breakdown: CalculationStep[] = [
    { label: "특수관계법인 매출 합계", amount: relatedSales, lawRef: GIFT.RELATED_CORP },
    { label: "과세제외매출액(§⑩)", amount: commonExclusion },
    { label: "세후영업이익(공통)", amount: baseAfterTax, note: "§34의3⑫ 과세매출비율 적용 전" },
    {
      label: "증여의제이익 합계",
      amount: deemedGiftValue,
      lawRef: GIFT.RELATED_CORP,
      // 🔴 종전 「§45의3②⑲」는 **존재하지 않는 항**이다 — 법 §45의3은 ①~⑤가 전부이고,
      //    「특수관계법인이 둘 이상이어도 하나의 법인으로부터 받은 것으로 본다」는
      //    **시행령** §34의3⑲이며 그것은 «증여자 특정»이지 출자관계 합산의 근거가 아니다.
      //    합산 근거는 법 §45의3②(직접+간접 각각 계산 후 합산)과 영 §34의3⑬이다.
      //    이 문자열은 `DeemedGiftResultView`가 사용자에게 그대로 렌더한다.
      note: "수증자별 직접+간접 출자관계 합산 (상증법 §45의3② · 상증령 §34의3⑬)",
    },
  ];

  return {
    type: "related_corp",
    applied: deemedGiftValue > 0,
    deemedGiftValue,
    breakdown,
    // 🔴 RC-5-d: 과세요건은 **충족**인데 증여의제이익이 0이 되는 경로가 있다(출자관계별
    //    과세제외·차감비율·§⑮ 공제). 종전에는 이 분기에 `exclusionReason`이 없어
    //    `!applied && exclusionReason` 가드가 배너를 띄우지 못했고, `applied` 전용 CTA도
    //    함께 사라져 **왜 0인지 설명하는 문구가 화면에 한 줄도 없었다**.
    ...(deemedGiftValue === 0
      ? {
          exclusionReason:
            rows.length === 0
              ? "지배주주와 그 친족 중 직접·간접보유비율 합계가 한계보유비율을 초과하는 사람이 없습니다 — 증여의제이익 0 (상증령 §34의3⑧⑨)"
              : // 영업손실은 원인이 전혀 다르다 — 「과세제외매출·차감비율 때문」이라고 적으면
                //   진짜 원인을 가린다(SC-N에서 고친 「1억원 미만」과 같은 실패 형태다).
                baseAfterTax <= 0
                ? `수혜법인의 세후영업이익이 ${baseAfterTax.toLocaleString("ko-KR")}원(영업손실)입니다 — ` +
                  "상증법 §45의3①2호의 계산식은 세후영업이익에 비율을 곱하므로 증여의제이익이 0입니다"
                : "과세요건은 충족하나, 출자관계별 과세제외매출·차감비율" +
                  (rows.some((r) => r.dividendDeduction > 0) ? "·배당공제(§34의3⑮)" : "") +
                  "을 반영한 결과 증여의제이익이 0입니다 (상증법 §45의3①2호) — 수증자별 내역에서 각 항목을 확인하세요",
        }
      : {}),
    legalBasis: GIFT.RELATED_CORP,
    // §47① 합산배제증여재산(§45의3). §55①2호 — 증여의제이익 그대로 과세표준(3천만 공제 없음). (H-40·G-4)
    aggregationExcluded: true,
    aggExclClass: "deemed_profit",
    ...sec14Notices,
    ...(sec18Classification ? { sec18Classification } : {}),
    recipientBreakdown: rows,
    baseAfterTaxProfit: baseAfterTax,
    ...echo,
  };
}
