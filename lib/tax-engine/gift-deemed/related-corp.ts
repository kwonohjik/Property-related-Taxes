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
  computeCommonExclusion,
  toDecimal,
  type Frac,
} from "./related-corp-helpers";
import { classifySec18 } from "./related-corp-ownership-graph";
import { enumerateOwnershipPaths } from "./related-corp-ownership-graph";
import { sumPathRatios } from "./related-corp-ownership-graph";
import { buildRecipientRow } from "./related-corp-relations";
import { buildRcFormEcho } from "./related-corp-form";
import type { RcRulingResolved } from "./related-corp-form-schedules";
import type { RelationCtx } from "./related-corp-relations";
import type { Sec14Ctx } from "./related-corp-sec14";
import { buildSec18Classification } from "./related-corp-sec14-notices";
import { buildSec14Notices } from "./related-corp-sec14-notices";
import { newSec14Collector } from "./related-corp-sec14-notices";
import { resolveRcForeignExclusion } from "./related-corp-foreign";
import { resolveRcEraExclusion, resolveRcEraNotice, resolveRcSec14n4Era } from "./related-corp-era";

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
export const RULING_TIE_MESSAGE =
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
  // 외국법인·외국인투자기업이라는 사실 선언(영 §34의3① 본문) — era 차단 다음, 요건 판정 전에 «수혜법인 제외»로 끝낸다
  const foreignExcluded = resolveRcForeignExclusion(input);
  if (foreignExcluded) return foreignExcluded;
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
  const rulingResolved = ((): RcRulingResolved => {
    if (!topDirect) return { name: "지배주주", route: "none" };
    if (!topDirect.isCorporate) {
      // 1호 — 최고 직접보유자가 개인이면 그 개인이다.
      const tiedTop = shareholders.filter(
        (s) => toDecimal(s.directRatio) === toDecimal(topDirect.directRatio),
      );
      if (tiedTop.length > 1) return { name: RULING_TIE_MESSAGE, route: "tie" };
      return { name: topDirect.name.trim() || "지배주주", key: topDirect.id, route: "clause1" };
    }
    // 2호 — 최고 직접보유자가 법인이면 직접+간접 합계가 가장 높은 «개인»이다.
    const top = rulingRanked[0];
    if (!top) return { name: "지배주주", route: "none" };
    if (rulingRanked.filter((r) => r.decimal === top.decimal).length > 1)
      return { name: RULING_TIE_MESSAGE, route: "tie" };
    return { name: top.name.trim() || "지배주주", key: top.id, route: "clause2" };
  })();
  const rulingShareholder = rulingResolved.name;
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
  //  수증자 술어의 결과는 서식 부표1 다 ㉓ 「수증자 해당 여부」로도 싣는다(`doneeById` — 같은 판정을 한 번만 한다).
  const doneeById = new Map<string, boolean>();
  const recipients = individuals
    .filter((s) => s.relation === "self" || s.relation === "relative")
    .filter((s) => {
      const ind = sumPathRatios(recipientPathsById.get(s.id) ?? []);
      // 직접 + 간접 > 한계: (d.n/d.d + i.n/i.d) > marginal/100
      const totalNumer = BigInt(s.directRatio.numer) * ind.denom + ind.numer * BigInt(s.directRatio.denom);
      const totalDenom = BigInt(s.directRatio.denom) * ind.denom;
      const isDonee = totalNumer * BigInt(RATIO_DENOM) > totalDenom * BigInt(marginal);
      doneeById.set(s.id, isDonee);
      return isDonee;
    });

  // ── 단계5 공통: 세후영업이익 앞부분 (수혜법인 단위) ──
  // capRatio = min(preTaxAdj/taxableIncome, 1). preTaxAdj ≥ taxableIncome → 1 (전액 차감).
  const capApplied = preTaxAdjOperatingIncome >= taxableIncome;
  const taxDeduct = capApplied
    ? corporateTaxNet
    : safeMultiplyThenDivide(corporateTaxNet, preTaxAdjOperatingIncome, taxableIncome);
  const baseAfterTax = preTaxAdjOperatingIncome - taxDeduct;

  const rows: RcRecipientBreakdown[] = [];
  const collector = newSec14Collector();
  const sec14Ctx: Sec14Ctx = {
    nodes: intermediaryCorps,
    shareholders,
    rulingGroupIds,
    cls,
    ...(input.fiscalYearEndDate ? { fiscalYearEndDate: input.fiscalYearEndDate } : {}),
  };
  const relationCtx: RelationCtx = {
    totalSales,
    relatedSales,
    commonExclusion,
    baseAfterTax,
    tradeDeduction: TRADE_RATIO_DEDUCTION[enterpriseSize],
    ownershipDeduction: { numer: OWNERSHIP_RATIO_DEDUCTION[enterpriseSize], denom: RATIO_DENOM },
    distributableProfit,
    shareholders,
    nodes: intermediaryCorps,
    salesPartners,
    sec14Ctx,
    collector,
  };

  //  수증자마다 «출자관계별»(직접 1 + 간접 경로 1개씩)로 ⑭ 추가 과세제외 → 과세매출비율·거래비율 → 이익(floor)을 따로 계산하고
  //  합산한다(영 §34의3⑬·⑭, 법 §45의3②). 계산 본체는 `related-corp-relations.ts`.
  for (const r of recipients) rows.push(buildRecipientRow(r, recipientPathsById.get(r.id) ?? [], relationCtx));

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
    ...(deemedGiftValue > 0 && rows.length > 0 ? {
          relatedCorpForm: buildRcFormEcho(input, relatedSales, {
            shareholders,
            nodes: intermediaryCorps,
            doneeById,
            recipientPathsById,
            ruling: rulingResolved,
          }),
        } : {}),
    ...echo,
  };
}
