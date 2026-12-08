/**
 * 공익법인등 사후관리 **가산세** — 「상속세 및 증여세법」 §48②5호·7호 → §78⑨
 *
 * ## 법령 (2026-08-10 실측 · 법 MST 276123 · 령 MST 283637)
 *
 * **법 §48② 각 호 외의 부분 본문** — 세목이 여기서 갈린다:
 * > "…다음 제1호부터 제4호까지, 제6호 및 제8호의 어느 하나에 해당하는 경우에는 … **증여받은
 * >  것으로 보아 즉시 증여세를 부과**하고, **제5호 및 제7호**에 해당하는 경우에는 **제78조제9항에
 * >  따른 가산세**를 부과한다."
 *
 * **법 §78⑨**:
 * > "세무서장등은 공익법인등이 다음 각 호의 어느 하나에 해당하는 경우에는 각 호의 구분에 따른
 * >  금액의 **100분의 10**(제48조제2항제7호**가목**의 공익법인등이 이 항 **제3호**에 해당하는
 * >  경우에는 같은 호에 따른 금액의 **100분의 200**)에 상당하는 금액을 … 그 공익법인등이 납부할
 * >  세액에 가산하여 부과한다. 이 경우 **제1호와 제3호에 동시에 해당하는 경우에는 더 큰 금액으로
 * >  한다**."
 * >  1. …운용소득을 …기준금액에 미달하여 사용한 경우: 운용소득 중 사용하지 아니한 금액
 * >  2. …매각대금을 …기준금액에 미달하여 사용한 경우: 매각대금 중 사용하지 아니한 금액
 * >  3. 제48조제2항제7호에 해당하는 경우: 기준금액에서 직접 공익목적사업에 사용한 금액을 차감한 금액
 *
 * **상증령 §80⑬⑭** — 1호 기준금액 = §38⑤ 사용기준금액 / 2호 기준금액 = §38⑦ 사용기준 상당액
 * **상증령 §38⑤** — 운용소득의 100분의 80(2022.1.1. 전 개시 사업연도 70) — `./public-interest-penalty-operating`
 * **상증령 §38⑦** — 과세기간·사업연도 종료일부터 **1년 이내 30%**, **2년 이내 60%**
 * **법 §48②7호** — 기준금액 = 「출연받은 재산의 가액」(상증령 §38⑱) × **1%**
 * **상증령 §38⑲** — 사용실적은 5년 평균으로도 계산(개시 후 5년 경과 · 2024.1.1. 이후 개시 사업연도).
 *   별지 제31호서식 부표4 작성방법: 해당 사업연도 사용액과 평균 중 **큰 금액**. 기준금액은 평균하지 않는다
 *   가목 200%는 2024.1.1. 이후 부과사유 발생분(법률 제19932호 부칙 §4) — 그 전은 구분 없이 10%
 *   (§16②2호가목 공익법인등이 발행주식총수등의 **10% 초과** 보유 시 **3%**)
 *
 * **상증령 §38⑨** — 불법행위·분실·도난으로 사용할 수 없게 된 금액은 세 호의 기준 가액에서 먼저 뺀다
 * (`./public-interest-loss-exclusion`). 2호는 1년·2년(누계) 판정에서 뺄 금액을 따로 받는다
 *
 * ## 🔑 가산세 base는 「미달사용액」이다
 *
 * §78⑨1·2호의 문언(「운용소득/매각대금 **중** 사용하지 아니한 금액」)만 보면 전액 대비
 * 미사용액으로도 읽힌다. 그러나 **국세청 집행기준 48-38-7**이 표로 못박는다:
 *
 * | 매각대금 사용기간 | 최소사용실적 | 미달시 추징방법 |
 * |---|---|---|
 * | 1년 이내 | 30% | 가산세 부과(**미달사용액**의 10%) |
 * | 2년 이내 | 60% | 가산세 부과(**미달사용액**의 10%) |
 * | 3년 이내 | 90% | **증여세** 추징(미달사용액) |
 *
 * 집행기준 48-40-1 ⑨도 「**미달사용금액**에 대한 가산세 추징」이라 쓴다. 전액 기준이면
 * 세액이 몇 배가 되므로 이 base를 anchor(PN-1·PN-2)로 고정했다.
 *
 * ## ⚠️ 3년 90%는 이 엔진이 아니다
 *
 * 같은 매각대금이라도 **3년 90% 미달은 §48②4호 증여세**다
 * (`./public-interest-post-mgmt` → `calcPublicInterestSaleProceeds`). 여기는 1년 30%·
 * 2년 60% **가산세**만 다룬다.
 *
 * ## ⚠️ 증여세 규정을 끌어오지 않는다
 *
 * §55② 과세최저한(50만원)·§56 누진세율은 **증여세** 규정이다. 가산세는 정률(10%·200%)이라
 * 소액이어도 그대로 부과된다(PN-6).
 */

import { applyRateFraction } from "../tax-utils";
import { EXEMPTION } from "../legal-codes";
import { calcOperatingIncomeClause, isRealIsoDate } from "./public-interest-penalty-operating";
import {
  LOSS_EXCLUSION_HINT_WARNING,
  LOSS_EXCLUSION_WARNING,
  SALE_EXCLUSION_ORDER_ERROR,
  applyLossExclusion,
  lossExclusionStep,
} from "./public-interest-loss-exclusion";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import type {
  PenaltyClauseResult,
  PublicInterestPenaltyInput,
  PublicInterestPenaltyResult,
  PublicInterestStep,
} from "../types/public-interest-post-mgmt.types";

/** §78⑨ 본문 — 기본 가산세율 10%. */
const PENALTY_RATE_DEFAULT = 10;
/** §78⑨ 괄호 — §48②7호가목 공익법인등이 3호에 해당하는 경우 200%. */
const PENALTY_RATE_CLAUSE_GA = 200;

/** 상증령 §38⑦ — 매각대금 1년·2년 사용기준 비율. */
const SALE_USE_PERCENT_1Y = 30;
const SALE_USE_PERCENT_2Y = 60;

/** 법률 제19932호(2023.12.31.) 시행일 — 이 날 전에 부과사유가 발생하면 종전 규정(부칙 §4) */
const CLAUSE3_REVISION_FROM = "2024-01-01";
/** 종전 §48②7호가 전체 공익법인에 적용되기 시작한 사업연도(법률 제17654호 부칙 §3). 그 전은 구 성실공익법인 규정 */
const CLAUSE3_MIN_START = "2021-01-01";
/** §38⑲ 사용실적 5년 평균 — 대통령령 제34267호 부칙 §3 */
const CLAUSE3_AVERAGE_MIN_START = "2024-01-01";
const CLAUSE3_AVERAGE_PRIOR_YEARS = 4;

export function isClause3AverageAvailable(fiscalYearStart: string): boolean {
  return isRealIsoDate(fiscalYearStart) && fiscalYearStart >= CLAUSE3_AVERAGE_MIN_START;
}

/** 부과사유 발생일(사업연도 종료일)에 2023.12.31. 개정 규정이 적용되는가 — 화면도 이 함수를 쓴다 */
export function isClause3Revised(fiscalYearEnd: string): boolean {
  return fiscalYearEnd >= CLAUSE3_REVISION_FROM;
}

/** 3호 사업연도 입력 오류 — 없으면 null. 화면 검증과 엔진이 함께 쓴다 */
export function clause3PeriodError(start: string, end: string): string | null {
  if (!isRealIsoDate(start)) return "의무지출 사업연도 개시일을 입력하세요";
  if (!isRealIsoDate(end)) return "의무지출 사업연도 종료일을 입력하세요";
  if (start < CLAUSE3_MIN_START) return "2021.1.1. 전에 개시한 사업연도의 의무지출은 계산하지 않습니다";
  if (end <= start) return "의무지출 사업연도 종료일은 개시일보다 뒤여야 합니다";
  return null;
}

const nonNegative = (n: number) => Math.max(0, Math.floor(n));

/** 미달사용액에 가산세율을 적용한다. 세법은 floor. */
function penaltyOf(shortfall: number, ratePercent: number): number {
  return applyRateFraction(shortfall, ratePercent, 100);
}

/** 기준금액 − 사용액 → 미달사용액 → 가산세. 세 호가 공유하는 형태. */
function clauseResult(threshold: number, used: number, ratePercent: number): PenaltyClauseResult {
  const shortfall = Math.max(0, threshold - used);
  return { threshold, used, shortfall, penalty: penaltyOf(shortfall, ratePercent) };
}

function clause3FiveYearAverage(
  fiscalYearStart: string,
  currentUsed: number,
  priorUsed: number[],
): NonNullable<NonNullable<PublicInterestPenaltyResult["mandatoryDistribution"]>["fiveYear"]> {
  if (!isClause3AverageAvailable(fiscalYearStart))
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_DATE,
      "3호 사용실적의 5년 평균은 2024.1.1. 이후 개시하는 사업연도부터 적용합니다 (대통령령 제34267호 부칙 §3)",
    );
  if (priorUsed.length !== CLAUSE3_AVERAGE_PRIOR_YEARS)
    throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, "5년 평균은 직전 4개 사업연도의 사용액이 모두 필요합니다");
  const prior = priorUsed.map(nonNegative);
  const average = Math.floor(prior.reduce((sum, v) => sum + v, currentUsed) / (CLAUSE3_AVERAGE_PRIOR_YEARS + 1));
  return { currentUsed, priorUsed: prior, average };
}

export function calcPublicInterestPenalty(
  input: PublicInterestPenaltyInput,
): PublicInterestPenaltyResult {
  const steps: PublicInterestStep[] = [];
  const warnings: string[] = [];

  // ── §78⑨1호 — 운용소득 (상증령 §38⑤⑥·§80⑬) ────────────────────────────────
  let operatingIncome: PublicInterestPenaltyResult["operatingIncome"];
  if (input.operatingIncome) {
    const clause = calcOperatingIncomeClause(input.operatingIncome);
    operatingIncome = clause.result;
    steps.push(...clause.steps);
    warnings.push(...clause.warnings);
  }

  // ── §78⑨2호 — 매각대금 (상증령 §38⑦·§80⑭) ─────────────────────────────────
  let saleProceeds: PublicInterestPenaltyResult["saleProceeds"];
  if (input.saleProceeds) {
    const proceeds = nonNegative(input.saleProceeds.proceeds);
    const excluded = input.saleProceeds.excluded;
    const ex1 = applyLossExclusion(proceeds, excluded?.within1y, "매각대금");
    const ex2 = applyLossExclusion(proceeds, excluded?.within2y, "매각대금");
    if (ex2.excluded < ex1.excluded) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, SALE_EXCLUSION_ORDER_ERROR);
    if (ex1.excluded > 0) steps.push(lossExclusionStep("2호 1년 판정 매각대금", proceeds, ex1.excluded));
    if (ex2.excluded > 0) steps.push(lossExclusionStep("2호 2년 판정 매각대금", proceeds, ex2.excluded));
    const threshold1y = applyRateFraction(ex1.net, SALE_USE_PERCENT_1Y, 100);
    const threshold2y = applyRateFraction(ex2.net, SALE_USE_PERCENT_2Y, 100);
    const y1 = clauseResult(
      threshold1y,
      nonNegative(input.saleProceeds.usedWithin1y),
      PENALTY_RATE_DEFAULT,
    );
    const y2 = clauseResult(
      threshold2y,
      nonNegative(input.saleProceeds.usedWithin2y),
      PENALTY_RATE_DEFAULT,
    );
    saleProceeds = {
      threshold1y,
      used1y: y1.used,
      shortfall1y: y1.shortfall,
      penalty1y: y1.penalty,
      threshold2y,
      used2y: y2.used,
      shortfall2y: y2.shortfall,
      penalty2y: y2.penalty,
      penalty: y1.penalty + y2.penalty,
      excluded1y: ex1.excluded,
      excluded2y: ex2.excluded,
    };
    steps.push({
      label: "2호 매각대금 1년 이내",
      formula:
        `기준 ${ex1.net.toLocaleString("ko-KR")} × ${SALE_USE_PERCENT_1Y}% = ${threshold1y.toLocaleString("ko-KR")}` +
        ` − 사용실적 ${y1.used.toLocaleString("ko-KR")} → 미달 ${y1.shortfall.toLocaleString("ko-KR")} × ${PENALTY_RATE_DEFAULT}%`,
      amount: y1.penalty,
      legalBasis: "상증령 §38⑦ · 상증법 §78⑨2호",
    });
    steps.push({
      label: "2호 매각대금 2년 이내",
      formula:
        `기준 ${ex2.net.toLocaleString("ko-KR")} × ${SALE_USE_PERCENT_2Y}% = ${threshold2y.toLocaleString("ko-KR")}` +
        ` − 사용실적(누계) ${y2.used.toLocaleString("ko-KR")} → 미달 ${y2.shortfall.toLocaleString("ko-KR")} × ${PENALTY_RATE_DEFAULT}%`,
      amount: y2.penalty,
      legalBasis: "상증령 §38⑦ · 상증법 §78⑨2호",
    });
    warnings.push(
      "1년차·2년차 가산세는 **부과 시기가 다릅니다** — 각각 해당 사업연도에 별도로 판정·부과됩니다. 합계는 두 시점 모두 미달한 경우의 금액입니다.",
    );
    warnings.push(
      "같은 매각대금이라도 **3년 이내 90% 미달은 §48②4호 증여세**입니다(가산세가 아닙니다) — 「매각대금 (§48②4호)」 계산기를 이용하세요.",
    );
  }

  // ── §78⑨3호 — 의무지출 (법 §48②7호 · 상증령 §38⑱⑲) ────────────────────────
  let mandatoryDistribution: PublicInterestPenaltyResult["mandatoryDistribution"];
  if (input.mandatoryDistribution) {
    const md = input.mandatoryDistribution;
    const periodError = clause3PeriodError(md.fiscalYearStart, md.fiscalYearEnd);
    if (periodError) throw new TaxCalculationError(TaxErrorCode.INVALID_DATE, periodError);
    const revised = isClause3Revised(md.fiscalYearEnd);
    const gaRate = revised && md.isClauseGaCorp;
    const assetBase = nonNegative(md.assetBase);
    const rateNumer = md.exceedsTenPercentHolding ? 3 : 1;
    const exclusion = applyLossExclusion(assetBase, md.excludedAmount, "출연받은 재산의 가액");
    const threshold = applyRateFraction(exclusion.net, rateNumer, 100);
    const penaltyRatePercent = gaRate ? PENALTY_RATE_CLAUSE_GA : PENALTY_RATE_DEFAULT;
    const currentUsed = nonNegative(md.usedAmount);
    const average = md.priorUsedForAverage
      ? clause3FiveYearAverage(md.fiscalYearStart, currentUsed, md.priorUsedForAverage)
      : undefined;
    // 평균은 「할 수 있다」 — 서식 작성방법대로 해당 사업연도 사용액과 평균 중 큰 금액이 사용실적이다
    const base = clauseResult(threshold, average ? Math.max(currentUsed, average.average) : currentUsed, penaltyRatePercent);
    mandatoryDistribution = { ...base, rateNumer, penaltyRatePercent, excluded: exclusion.excluded, fiveYear: average };
    if (exclusion.excluded > 0) steps.push(lossExclusionStep("3호 출연받은 재산의 가액", assetBase, exclusion.excluded));
    steps.push({
      label: "3호 의무지출 기준금액",
      formula:
        `출연받은 재산의 가액 ${exclusion.net.toLocaleString("ko-KR")}${exclusion.excluded > 0 ? "(§38⑨ 차감 후)" : ""} × ${rateNumer}%` +
        (md.exceedsTenPercentHolding ? " (발행주식총수등 10% 초과 보유)" : ""),
      amount: threshold,
      legalBasis: "상증법 §48②7호 · 상증령 §38⑱",
    });
    if (average) {
      steps.push({
        label: "3호 5년 평균 사용실적",
        formula:
          `5개 사업연도 사용액 합계 ${average.priorUsed.reduce((sum, v) => sum + v, currentUsed).toLocaleString("ko-KR")}` +
          ` ÷ 5 = 평균 ${average.average.toLocaleString("ko-KR")}` +
          ` → 해당 사업연도 ${currentUsed.toLocaleString("ko-KR")}, 둘 중 큰 금액 ${base.used.toLocaleString("ko-KR")}`,
        amount: base.used,
        legalBasis: EXEMPTION.PUBLIC_INTEREST_MANDATORY_AVERAGE,
      });
    }
    steps.push({
      label: "3호 가산세",
      formula:
        `(기준금액 ${threshold.toLocaleString("ko-KR")} − 사용액 ${base.used.toLocaleString("ko-KR")})` +
        ` × ${penaltyRatePercent}%` +
        (gaRate ? " (§48②7호 가목 공익법인등)" : "") +
        (revised ? "" : " (2024.1.1. 전 부과사유 — 종전 규정)"),
      amount: base.penalty,
      legalBasis: "상증법 §78⑨3호",
    });
    if (gaRate) {
      warnings.push(
        "§48②7호 가목 공익법인등이라 3호 가산세율이 200%입니다(나목 10%의 20배). 1호·2호 가산세율은 그대로 10%입니다.",
      );
      if (md.fiscalYearStart < CLAUSE3_REVISION_FROM)
        warnings.push(
          "2023년에 개시해 2024년에 끝나는 사업연도는 부과사유가 종료일에 발생한 것으로 보아 개정 규정(200%)을 적용했습니다 — 이 경우를 직접 다룬 해석은 확인하지 못했습니다.",
        );
    } else if (md.isClauseGaCorp) {
      warnings.push(
        "2024.1.1. 전에 가산세 부과사유가 발생해 종전 규정(10%)을 적용했습니다 — 가목 200%는 2023.12.31. 개정분입니다(법률 제19932호 부칙 §4).",
      );
    }
  }

  // ── §78⑨ 후단 — 1호와 3호는 **더 큰 금액**, 2호는 합산 ───────────────────────
  // 「해당하는 경우」이므로 가산세가 0인 호는 택일 대상이 아니다.
  const p1 = operatingIncome && operatingIncome.penalty > 0 ? operatingIncome.penalty : 0;
  const p3 = mandatoryDistribution && mandatoryDistribution.penalty > 0
    ? mandatoryDistribution.penalty
    : 0;

  let clause1And3Applied: PublicInterestPenaltyResult["clause1And3Applied"] = "none";
  if (p1 > 0 || p3 > 0) {
    clause1And3Applied = p3 >= p1 ? "clause3" : "clause1";
  }
  const clause1And3Penalty = Math.max(p1, p3);

  if (p1 > 0 && p3 > 0) {
    steps.push({
      label: "1호·3호 택일",
      formula:
        `1호 ${p1.toLocaleString("ko-KR")} vs 3호 ${p3.toLocaleString("ko-KR")} → 더 큰 금액` +
        ` (${clause1And3Applied === "clause3" ? "3호" : "1호"} 채택)`,
      amount: clause1And3Penalty,
      legalBasis: "상증법 §78⑨ 후단",
    });
    warnings.push(
      "1호(운용소득)와 3호(의무지출)에 **동시에 해당**해 §78⑨ 후단에 따라 **더 큰 금액**만 부과했습니다(합산하지 않습니다).",
    );
  }

  if (clause1And3Applied === "clause3" && p1 > 0) {
    warnings.push(
      "1호·3호 택일에서 3호가 채택됐습니다. 다음 사업연도 이월액은 신고서식(1호 미달액의 10% 차감) 기준으로 계산했으며, 택일 때의 이월액을 직접 다룬 해석은 확인하지 못했습니다.",
    );
  }

  const totalPenalty = clause1And3Penalty + (saleProceeds?.penalty ?? 0);

  steps.push({
    label: "가산세 합계",
    formula:
      `1호·3호 택일 ${clause1And3Penalty.toLocaleString("ko-KR")} + 2호 ${(saleProceeds?.penalty ?? 0).toLocaleString("ko-KR")}`,
    amount: totalPenalty,
    legalBasis: "상증법 §78⑨",
  });

  const excludedTotal =
    (operatingIncome ? (operatingIncome.fiveYear?.rows ?? [operatingIncome]).reduce((sum, r) => sum + r.excluded, 0) : 0) +
    (saleProceeds ? saleProceeds.excluded2y : 0) +
    (mandatoryDistribution?.excluded ?? 0);
  if (excludedTotal > 0) warnings.push(LOSS_EXCLUSION_WARNING);
  else if (totalPenalty > 0) warnings.push(LOSS_EXCLUSION_HINT_WARNING);

  warnings.push(
    "§55② 과세최저한(50만원)·§56 누진세율은 **증여세** 규정이라 가산세에는 적용되지 않습니다 — 소액이어도 정률로 부과됩니다.",
  );
  warnings.push(
    "영농(§18의3)·가업(§18의2) 사후관리와 달리 **이자상당액 가산 규정이 없습니다**. 이 계산에도 가산하지 않았습니다.",
  );

  return {
    operatingIncome,
    saleProceeds,
    mandatoryDistribution,
    clause1And3Applied,
    clause1And3Penalty,
    totalPenalty,
    steps,
    warnings,
  };
}
