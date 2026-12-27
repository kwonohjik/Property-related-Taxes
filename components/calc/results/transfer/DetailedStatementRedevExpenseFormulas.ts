/**
 * 재개발·재건축 분할 행의 필요경비 산식 + 취득가액과 짝을 이루는 추계·단서 문구.
 * `DetailedStatementRedevelopmentBuilders.ts`에서 분리(800줄 정책) — 원본이 `buildRedevExpenseFormula`를 재수출한다.
 */
import type { RedevelopmentResult } from "@/lib/tax-engine/types/transfer-redevelopment.types";
import { REDEVELOPMENT } from "@/lib/tax-engine/legal-codes/transfer-house";
import type { RedevBranch } from "./DetailedStatementRedevelopmentBuilders";

const fmt = (n: number) => n.toLocaleString("ko-KR");

/**
 * 사례 46에서 인가전·인가후 분의 **산식 칸**에 찍히는 0 — 3항목(양도가액·취득가액·필요경비)
 * × 2분할 = 6칸이다.
 *
 * 🔴 같은 이유로 내부 식별자를 쓰지 않는다 (2026-09-07 UI 리뷰 L7). 종전 문자열
 *    `"0 (receiveOnly — 신고 대상 아님)"`은 `PerAssetRow`의 `<FormulaText>`가 그대로
 *    인쇄해 사용자가 한 화면에서 코드 토큰을 6번 봤다. 산식 슬롯은 components/calc/CLAUDE.md가
 *    「한국어 풀어쓰기·법정 용어 우선」을 요구하는 자리다.
 */
export const RECEIVE_ONLY_ZERO_FORMULA = "0 (청산금 수령분만 신고 대상)";

/**
 * 원조합원 환산 — 「소득세법」 §97②2호 **단서**(자본적지출·양도비 등)를 고른 인가 전 분의 두 줄. 본문이거나 비교가 없으면 `undefined`.
 * 환산취득가액을 빼지 않아 취득가액이 0이다 — 환산 산식을 그대로 두면 「3억 × (8천만 ÷ 2억) = 0」 같은 거짓 등식이 된다.
 * 청산금 수령은 나목 비율로 안분된 값이라 원액과 비율을 함께 적는다. 계획서: docs/00-pm/redev-statement-basis-label.plan.md §5.2
 */
export function conversionProvisoFormulas(redev: RedevelopmentResult): { acquisition: string; expense: string } | undefined {
  const c = redev.conversionProvisoComparison;
  if (c?.chosen !== "direct" || redev.receiveOnlyMode === true || redev.successorMemberApplied === true) return undefined;
  const giftTax = redev.preApproval.carryoverGiftTaxExpense ?? 0;
  const applied = (redev.preApproval.expenses ?? 0) - giftTax;
  const direct = `자본적지출·양도비 등 ${fmt(c.directSide)}`;
  return {
    acquisition: `환산취득가액 차감 안 함 (소득세법 §97②2호 단서 — 환산취득가액 + 개산공제 ${fmt(c.estimatedSide)} < ${direct})`,
    expense:
      (applied === c.directSide
        ? `${direct} (소득세법 §97②2호 단서 — 환산취득가액 대신)`
        : `${direct} × (평가액 − 지급받은 청산금) ÷ (평가액) = ${fmt(applied)} (소득세법 §97②2호 단서 — 환산취득가액 대신 · 시행령 §166①2호 나목 안분)`) +
      (giftTax > 0 ? ` + 이월과세 증여세 상당액 ${fmt(giftTax)} (소득세법 §97의2①3호)` : ""),
  };
}

/**
 * 승계조합원 완공 APT 추계(감정가액·매매사례가액·환산) — 취득가액·필요경비 행 산식(계획서 redev-successor-apt-estimate Q-1 a).
 * 값은 엔진 echo(`successorMemberDetail`·인가후 분기)라 적힌 산식이 적힌 값을 만든다. 실거래가·추계 아님이면 `undefined`(종전 표시).
 */
export function successorEstimateFormulas(redev: RedevelopmentResult): { acquisition: string; expense: string } | undefined {
  const d = redev.successorMemberDetail;
  const bge = d?.burdenedGiftExpense;
  if (redev.successorMemberApplied === true && bge?.method) return successorBurdenedGiftFormulas(redev, bge);
  const method = d?.acquisitionMethod;
  if (redev.successorMemberApplied !== true || !d || !method || method === "actual") return undefined;
  const branch = redev.postApprovalExistingHouse;
  const std = d.standardPriceAtAcquisition ?? 0;
  const lump = `개산공제 = 사용승인일 당시 기준시가 ${fmt(std)} × 개산공제율 = ${fmt(d.estimatedDeduction ?? 0)} (소득세법 시행령 §163⑥ — 승계조합원 신축주택 취득일은 사용승인일 · §162①4호)`;
  if (d.necessaryExpenseSwap?.chosen === "direct") {
    const s = d.necessaryExpenseSwap;
    return {
      acquisition: `환산취득가액 차감 안 함 (소득세법 §97②2호 단서 — 환산취득가액 + 개산공제 ${fmt(s.estimatedSide)} < 자본적지출·양도비 등 ${fmt(s.directSide)})`,
      expense: `자본적지출·양도비 등 ${fmt(branch.expenses ?? 0)} (소득세법 §97②2호 단서 — 환산취득가액 대신)`,
    };
  }
  const acquisition =
    method === "converted"
      ? `환산취득가액 = 양도가액 ${fmt(branch.apportionedTransfer)} × (사용승인일 당시 기준시가 ${fmt(std)}를 양도 당시 기준시가로 나눈 비율) = ${fmt(branch.apportionedAcquisition)} (소득세법 시행령 §176의2②2호, 1원 미만 절사)`
      : `${method === "appraisal" ? "감정가액" : "매매사례가액"} = ${fmt(branch.apportionedAcquisition)} (소득세법 시행령 §176의2③${method === "appraisal" ? "2" : "1"}호 — 사용승인일 전후 3개월 이내)`;
  return { acquisition, expense: lump };
}

/** 부담부증여 승계조합원 — 취득가액·개산공제·단서는 `burdenedGiftExpense` echo(§159 채무비율 안분)가 정본이다. */
function successorBurdenedGiftFormulas(
  redev: RedevelopmentResult,
  bge: NonNullable<NonNullable<RedevelopmentResult["successorMemberDetail"]>["burdenedGiftExpense"]>,
): { acquisition: string; expense: string } {
  const branch = redev.postApprovalExistingHouse;
  if (bge.swap?.chosen === "direct") {
    return {
      acquisition: `환산취득가액 차감 안 함 (소득세법 §97②2호 단서 — 환산취득가액 + 개산공제 ${fmt(bge.swap.estimatedSide)} < 자본적지출·양도비 등 ${fmt(bge.swap.directSide)})`,
      expense: `자본적지출·양도비 등 ${fmt(branch.expenses ?? 0)} (소득세법 §97②2호 단서 — 환산취득가액 대신)`,
    };
  }
  const acquisition = bge.method === "standard_price"
    ? `취득시 기준시가 × 채무비율 = ${fmt(branch.apportionedAcquisition)} (소득세법 시행령 §159①1호 괄호 — 부담부증여 기준시가 평가)`
    : `환산취득가액 × 채무비율 = ${fmt(branch.apportionedAcquisition)} (소득세법 시행령 §159①1호 · §176의2②2호)`;
  return { acquisition, expense: `개산공제 ${fmt(branch.expenses ?? 0)} (소득세법 시행령 §163⑥ — 부담부증여 취득시 기준시가 × 채무비율)` };
}

/** 청산금 분에 실린 개산공제 몫 — 수령 구조는 개산공제를 청산금 비율로 나눈다. */
const settlementLumpShare = (redev: RedevelopmentResult) =>
  (redev.estimatedLumpDeduction ?? 0) > 0 && (redev.settlementSeparateConsideration ?? 0) > 0;

/** 필요경비(개산공제 §163⑥) 분할별 산식 */
export function buildRedevExpenseFormula(
  branch: RedevBranch,
  redev: RedevelopmentResult,
  /** 입주권(§166①)의 청산금 칸은 인가후 분 필요경비다 — 「청산금 분」으로 적지 않는다. 미전달이면 종전 표시. */
  subject?: "apt" | "right",
): string {
  // 사례 46 receiveOnly — 필요경비 등을 청산금 비율로 안분한 값 (집행기준 100-166-10)
  if (redev.receiveOnlyMode === true) {
    if (branch === "settlement") {
      const proviso = redev.receiveOnlyProvisoComparison;
      if (proviso?.chosen === "direct") {
        return `자본적지출·양도비 등 ${fmt(proviso.directSide)}을 권리가액 대비 청산금 비율로 안분 = ${fmt(redev.settlement.expenses ?? 0)} (${REDEVELOPMENT.REDEV_RECEIVE_ONLY_CONVERSION_PROVISO} · ${REDEVELOPMENT.REDEV_RECEIVE_ONLY_GAIN_GUIDELINE})`;
      }
      return `필요경비 등을 권리가액 대비 청산금 비율로 안분 = ${fmt(redev.settlement.expenses ?? 0)} (${REDEVELOPMENT.REDEV_RECEIVE_ONLY_GAIN_GUIDELINE})`;
    }
    return RECEIVE_ONLY_ZERO_FORMULA;
  }

  /**
   * 🔴 **분할 행은 엔진의 `branch.expenses`를 그대로 쓴다** (2026-09-07 UI 리뷰).
   *
   * 합계는 이미 `redevBranchTotals(redev).expenses`(세 분기 합)로 고쳐져 있었는데 분할 행만
   * 「인가전 = `estimatedLumpDeduction`, 나머지 = 0」으로 남아 **합계와 분할이 어긋났다**.
   * 엔진은 인가전에 `preApprovalNecessaryExpense(개산공제, 인가전필요경비)`(수령 분기는 §166①2호
   * 나목 비율로 안분), 인가후 기존건물분에 `postApprovalExpenseShare.existingHouse`,
   * 청산금 분에 `postApprovalExpenseShare.settlement + settlementPreExpenseShare`를 담는다
   * (`redevelopment.ts:667·694·740`).
   */
  const amount = redev[branch].expenses ?? 0;

  if (branch === "preApproval") {
    const proviso = conversionProvisoFormulas(redev);
    if (proviso) return proviso.expense;
    const lump = redev.estimatedLumpDeduction ?? 0;
    // 이월과세 증여세 상당액(「소득세법」 §97의2①3호)은 택일 밖의 독립 항이라 엔진이 인가 전 분 필요경비에 더해 싣는다 — 합계에 든 몫을 밝힌다.
    const giftTax = redev.preApproval.carryoverGiftTaxExpense ?? 0;
    const giftNote = giftTax > 0 ? ` (이월과세 증여세 상당액 ${fmt(giftTax)} 포함 — 소득세법 §97의2①3호)` : "";
    const bgStdRate = redev.valuationMeta?.burdenedGiftStdLumpRate;
    if (lump > 0 && bgStdRate !== undefined) {
      // 부담부증여 기준시가 모드 — base·율은 엔진 echo라 적힌 산식이 적힌 값을 만든다.
      const base = redev.valuationMeta?.lumpDeductionBase ?? 0;
      const ratePct = String(Math.round(bgStdRate * 10000) / 100);
      const lumpFormula = `개산공제 = 취득시 기준시가 × 채무비율 ${fmt(base)} × ${ratePct}% = ${fmt(lump)} (소득세법 시행령 제163조 제6항 — 부담부증여 기준시가 평가라 인가 전 실비 대신 개산공제)`;
      return amount === lump
        ? lumpFormula
        : `${lumpFormula} → 인가전 분 필요경비 합계 ${fmt(amount)} (청산금 수령 분기는 §166①2호 나목 비율로 안분된 값)${giftNote}`;
    }
    if (lump > 0 && redev.valuationMeta && redev.valuationMeta.numerator !== undefined) {
      // base는 엔진 echo(지분 기준시가) 우선 — numerator는 물건 전체(100%) 값이다.
      const P_A = redev.valuationMeta.lumpDeductionBase ?? redev.valuationMeta.numerator;
      // 토지만 제공한 환산은 개별공시지가(§163⑥1호), 주택은 주택 기준시가(2호 가목) — 종전 인용 「§164④ 라목」은 없는 조문이다 (R-c05-05).
      const land = redev.valuationMeta.lumpBaseIsLandPrice === true;
      // 율은 미등기(§163⑥ 각 호 괄호 — 3/1000)로 갈리는데 결과에 플래그가 없다 — 엔진의 두 값(base·개산공제)에서 역산한다(`RedevelopmentDetailCard`와 같은 방식).
      const ratePct = Number(((lump / P_A) * 100).toFixed(2));
      const lumpFormula = `개산공제 = 취득 당시 ${land ? "개별공시지가" : "주택 기준시가"} ${fmt(P_A)} × ${ratePct}% = ${fmt(lump)} (${land ? REDEVELOPMENT.LUMP_DEDUCTION_LAND : REDEVELOPMENT.LUMP_DEDUCTION_HOUSE}, 1원 미만 절사)`;
      // 개산공제 외 성분(인가전 필요경비·수령 분기 안분)이 있으면 **합계를 함께** 밝힌다.
      return amount === lump
        ? lumpFormula
        : `${lumpFormula} → 인가전 분 필요경비 합계 ${fmt(amount)} (인가전 필요경비 포함 · 청산금 수령 분기는 §166①2호 나목 비율로 안분된 값)${giftNote}`;
    }
    return amount > 0
      ? `인가전 분 필요경비 ${fmt(amount)} (실가 모드 — 개산공제 미적용)${giftNote}`
      : "필요경비 없음 (실가 모드)";
  }
  // 승계조합원 추계 — 인가후 분이 곧 신축주택 전체이고 필요경비는 개산공제(또는 §97②2호 단서의 자본적지출·양도비 등)다.
  if (branch === "postApprovalExistingHouse") {
    const est = successorEstimateFormulas(redev);
    if (est) return est.expense;
  }
  if (branch === "settlement" && amount > 0 && settlementLumpShare(redev))
    return `청산금 분 개산공제 ${fmt(amount)} (개산공제를 청산금 비율로 안분 — 소득세법 시행령 §163⑥ · §166①2호)`;
  // 인가후·청산금 분에는 개산공제(§163⑥)가 없다 — 다만 그 분할 몫의 필요경비는 있을 수 있다.
  return amount > 0
    ? `${branch === "settlement" ? (subject === "right" ? "인가후" : "청산금 분") : "인가후 기존건물분"} 필요경비 ${fmt(amount)} (개산공제 미적용)`
    : "해당 분할에는 개산공제 미적용";
}
