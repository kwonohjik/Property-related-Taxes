/**
 * 비과세 자산의 **표시용 양도차익·취득가액 역산** — 단일 소스.
 *
 * ## 왜 필요한가
 *
 * 전액 비과세 자산은 엔진 `transferGain`이 **0**이다(과세 대상이 없다). 화면이 그 필드를
 * 그대로 쓰면 「양도차익 0」이 되고, 취득가액을 「양도가액 − 양도차익 − 필요경비」로 역산하는
 * 표시부는 **취득가액 = 양도가액**이라는 값을 만들어낸다 — 사용자가 입력한 취득가액과 무관하다.
 *
 * 그래서 엔진은 `exemptGrossGain` echo를 싣는다. 정본 규칙은 신고서 양식에 이미 있었다:
 *   `result.isExempt ? (result.exemptGrossGain ?? 0) : result.transferGain`
 *
 * 그런데 같은 규칙이 **네 곳에 필요한데 두 곳에만** 있었다(결과탭 코드리뷰 #011 #012 #020
 * #084 #094 #102). 같은 화면의 신고서와 상세명세서가 취득가액·양도차익을 **다르게** 표시했다.
 * ⇒ 여기 한 곳에 두고 전부 이것을 부른다(memory `feedback_ui_engine_dual_truth_avoidance`).
 */
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { redevBranchTotals } from "./redev-acquisition-inverse";

type RedevDetailLike = NonNullable<TransferTaxResult["redevelopmentDetail"]>;

/**
 * 표시에 쓰는 「전체 양도차익」 — 비과세면 gross echo, 아니면 과세 차익.
 *
 * 🔴 재개발(§166)은 세 번째 축이다. 12억 안분이 걸리면 `transferGain`이 **안분 후 과세대상**이라
 *   (`transfer-tax-redevelopment.ts` — 분기별 `gain`을 합산) 「전체 양도차익」 자리에 그것을 쓰면
 *   신고서 양식(분기별 `gainBeforeAllocation` 합)과 어긋난다. 실측 2,100,000,000 vs 770,000,000.
 *   ⇒ 분기 합 leaf(`redevBranchTotals`)를 쓴다 — 안분이 없으면 두 값이 같아 무영향이다.
 */
export function effectiveGrossGain(r: {
  isExempt?: boolean;
  exemptGrossGain?: number;
  transferGain: number;
  redevelopmentDetail?: RedevDetailLike;
}): number {
  // §166은 비과세보다 먼저 본다 — §166 결과는 `exemptGrossGain`을 싣지 않고, 전액 비과세면 분기 차익이 0으로 마스킹된다.
  //   마스킹 전 값은 leaf(`redevBranchGrossGain`)가 읽는다. 종전 순서는 전액 비과세 §166 자산의 전체 양도차익을 0으로 보였다.
  if (r.redevelopmentDetail) return redevBranchTotals(r.redevelopmentDetail).gain;
  if (r.isExempt) return r.exemptGrossGain ?? 0;
  return r.transferGain;
}

/**
 * 취득가액 역산 — 「양도가액 − 양도차익 − 필요경비」 (+ 취득가액 칸으로 옮겨 얹은 자본적지출).
 *
 * `capEx`에는 **원시 자본적지출이 아니라** `capExInAcquisitionColumn` 결과를 넘긴다 —
 * 실가 모드는 0이다(자본적지출은 필요경비 칸에 머문다).
 */
export function inverseAcquisitionForDisplay(a: {
  transferPrice: number;
  grossGain: number;
  expenses: number;
  capEx: number;
}): number {
  return a.transferPrice - a.grossGain - a.expenses + a.capEx;
}

/**
 * 신고서 「취득가액」 칸으로 옮겨 얹는 자본적지출 — **실가 모드에서는 0**이다.
 *
 * ## 축 (계획서 `docs/00-pm/transfer-depreciation-and-capex-display.plan.md` §3.1)
 *
 * 「소득세법」 §97①은 필요경비를 1호 취득가액 · **2호 자본적지출액** · 3호 양도비로 가른다.
 * 서식(시행규칙 별지 제84호서식 부표3)도 자본적지출(⑥)을 「기타 필요경비」(⑬ → 부표1 ⑭)에 넣는다.
 * 종전에는 「신고서 양식 표시 관행」이라며 취득가액 칸에 합산하고 필요경비 칸에는 양도비만 적었다 —
 * 사용자 제보 2026-10-02(취득 28,500,000 · 자본적지출 1,000,000 · 양도비 700,000 →
 * 취득가액 29,500,000 · 필요경비 700,000).
 *
 * ## 예외 둘 — 종전 표시(취득가액 칸 = 자본적지출 포함)를 유지한다
 *
 * · **§97②2호 단서(swap)** — 엔진이 취득가액을 차감하지 않고(0) 필요경비 전체를 나목으로 삼는 축이라
 *   PR #1636이 「취득가액 칸 = 나목」으로 고정했다(사용자 확인 화면). 전용 anchor
 *   `swap-97-2-display-identity.anchor.test.ts`가 지킨다.
 * · **이월과세 시나리오 A** — 취득가액 칸에는 **수증자(본인)의 선언 자본적지출만** 증여자 취득가액에 얹는다(`capex-actual-mode-display.anchor.test.ts` A0-5).
 *   증여자 자본적지출(§97의2①2호)·본인 양도비·증여세 상당액은 **필요경비 칸**에 머문다 — 비교과세 카드의 「당초 증여자 자본적지출」 행과 같은 분류이고,
 *   명세서 필요경비 산식이 「증여자 자본적지출 N」을 따로 적는다(`carryover-a-donor-capex-display.anchor.test.ts`). 종전 주석은 증여자 자본적지출도
 *   취득가액 칸에 적는다고 했으나 구현된 적이 없다(`capitalExpenditureForDisplay`는 본인 입력 `capitalExpenditure`뿐). 이번 전환 범위 밖이라 종전 표시를 유지한다.
 *
 *   🔴 RO2612 r2-transfer-new-01 — 단, 증여자 취득가액이 **환산**이고 §97②2호 **본문(개산공제)** 이 확정된 경우는 0이다.
 *   본문은 필요경비 = 환산취득가액 + 개산공제라 엔진이 본인 자본적지출을 차감하지 않는다(엔진 echo `scenarioA.necessaryExpenseIsLumpDeduction`).
 *   옮기면 취득가액 칸이 부풀고 필요경비 칸이 그만큼 줄어 「개산공제 0 = 기준시가 × 3%」가 찍혔다.
 *
 * ⚠️ 판정은 **이 함수 하나**에서 한다 — 신고서(단건·다건)·명세서 합계·자산별·산식이 각자 판정하면
 *   칸마다 갈라져 항등식(양도가액 − 취득가액 − 필요경비 = 양도차익)이 깨진다.
 */
export function capExInAcquisitionColumn(d: {
  capitalExpenditureForDisplay?: number;
  swapApplied?: boolean;
  carryoverScenarioA?: boolean;
  /** 이월과세 A의 본문 필요경비가 개산공제로 확정됐는가(엔진 echo) — 그러면 본인 자본적지출은 차감되지 않았다 */
  carryoverLumpDeduction?: boolean;
}): number {
  const carryoverCapExDeducted = d.carryoverScenarioA === true && d.carryoverLumpDeduction !== true;
  return d.swapApplied || carryoverCapExDeducted ? (d.capitalExpenditureForDisplay ?? 0) : 0;
}

/** 단건 결과 → 취득가액 칸으로 옮겨 얹는 자본적지출. */
export function capExInAcquisitionColumnOfResult(r: TransferTaxResult): number {
  return capExInAcquisitionColumn({
    capitalExpenditureForDisplay: r.capitalExpenditureForDisplay,
    swapApplied: r.swapApplied,
    carryoverScenarioA: r.carryoverTaxationDetail?.adoptedScenario === "A",
    carryoverLumpDeduction: r.carryoverTaxationDetail?.scenarioA?.necessaryExpenseIsLumpDeduction === true,
  });
}

/** 자산별(breakdown) → 취득가액 칸으로 옮겨 얹는 자본적지출. */
export function capExInAcquisitionColumnOfProperty(p: PerPropertyBreakdown): number {
  return capExInAcquisitionColumn({
    capitalExpenditureForDisplay: p.capitalExpenditureForDisplay,
    swapApplied: p.filingDisplay?.swapApplied,
    carryoverScenarioA: p.carryoverTaxationDetail?.adoptedScenario === "A",
    carryoverLumpDeduction: p.carryoverTaxationDetail?.scenarioA?.necessaryExpenseIsLumpDeduction === true,
  });
}

/**
 * 자산별(breakdown) → 필요경비 칸에서 **취득가액 칸으로 옮겨 적는 취득 부대비용**(표시 전용 — 세액 불변).
 *
 * 「소득세법 시행령」 §163①1호(→ §89①1호): 매입 자산의 취득가액 = 매입가액 + 취득세ㆍ등록면허세 기타 부대비용.
 * 신고서 부표1 ⑫ 취득가액은 부표3 ⑤(매입가액·취득세·등록세·부대비용 계), ⑭ 기타필요경비는 부표3 ⑬(자본적지출·양도비)이다.
 * 엔진 echo(`acquisitionIncidentalCost` — 일반건물 증축 일괄 카드)가 있을 때만 양수다. 옛 결과는 0(종전 표시).
 */
export function incidentalCostInAcquisitionColumnOfProperty(p: PerPropertyBreakdown): number {
  const inc = p.acquisitionIncidentalCost ?? 0;
  if (inc <= 0 || p.filingDisplay?.swapApplied) return 0;
  return Math.min(inc, Math.max(0, p.necessaryExpense - capExInAcquisitionColumnOfProperty(p)));
}

/** 취득가액 칸으로 옮겨 얹는 금액 합 — 예외 축 자본적지출 + 취득 부대비용. 신고서 표·명세서 값 칸이 같은 leaf를 쓴다. */
export function acquisitionColumnShiftOfProperty(p: PerPropertyBreakdown): number {
  return capExInAcquisitionColumnOfProperty(p) + incidentalCostInAcquisitionColumnOfProperty(p);
}

/** 집계 breakdown(자산별)도 같은 규칙을 탄다. */
export function effectiveGrossGainOfProperty(p: {
  isExempt?: boolean;
  exemptGrossGain?: number;
  transferGain: number;
  redevelopmentDetail?: RedevDetailLike;
}): number {
  return effectiveGrossGain(p);
}

/**
 * 자산별 **과세대상 양도차익** — 12억 초과 고가주택 안분 후의 값.
 *
 * 엔진 breakdown은 안분 결과를 `income`(양도소득금액)으로만 남기므로 표시부가 역산한다:
 *   과세대상 = income + 장특공제 (차손이면 장특공제 0이라 income 그대로)
 *   엔진 자산 기록이 `income = 과세 양도차익 − 장특공제`로 만든다(`transfer-tax-aggregate-asset-records.ts`).
 *
 * 🔴 R-c10-02 — 종전에는 「차손이면 gross = 과세대상」(#3337)이라 gross ≤ 0이면 gross를 돌려주고, 차익이면 `min(gross, …)`로 눌렀다.
 *   엔진(a1bd2c352)은 자산 전체가 차손이어도 과세분을 따로 정한다 — 고가주택은 기준금액 초과분만(조심2016부0323),
 *   비과세 건물 차손 + 배율 초과 부수토지 이익은 과세분이 양수이고 자산 전체 차익보다 클 수 있다(비과세분 차손은 통산하지 않는다).
 *   실측: 15억 · 취득 16억 → −100,000,000 표시(엔진 −20,000,000) · 건물 차손 + 배율 초과분 → −240,000,000 표시(엔진 280,000,000).
 *
 * 🔴 다건 자산별 신고서 어댑터는 이 역산을 하지 않고 `Math.max(0, b.transferGain)`을 썼다.
 *   12억 초과 고가주택에서 **과세대상·양도소득금액이 안분 전 값으로 부풀었다**(#019).
 *   같은 화면의 합산 서식(`FilingFormTableAggregateHelpers.ts:171-176`)은 정확히 역산하고
 *   있어 두 표가 어긋났다.
 */
export function assetTaxableGain(p: {
  isExempt?: boolean;
  exemptGrossGain?: number;
  transferGain: number;
  redevelopmentDetail?: RedevDetailLike;
  income: number;
  longTermHoldingDeduction: number;
}): number {
  if (p.isExempt) return 0;
  return p.income < 0 ? p.income : p.income + p.longTermHoldingDeduction;
}

/**
 * 자산별 비과세 양도차익 = gross − 과세대상.
 *
 * 비과세 자산의 양도차손은 gross가 음수이고 과세대상은 0이라 **비과세 양도차익도 음수**다 — 0으로 누르면 「gross = 비과세 + 과세대상」이 깨져
 * 합산 신고서·요약 카드·PDF가 어긋난다(엔진이 비과세 gross의 0 바닥을 걷은 뒤 — 계획서 `docs/00-pm/exempt-loss-gross-gain-display.plan.md` Q-1 a).
 * 부분 비과세 자산도 0 바닥이 없다(R-c10-02) — 고가주택 차손은 비과세분 차손이 음수이고(15억 · 취득 16억 → −80,000,000),
 * 비과세 건물 차손 + 배율 초과분 이익은 과세분이 gross보다 커서 음수다(−520,000,000). 일반 자산은 과세대상 = gross라 0이다.
 */
export function assetExemptGain(p: Parameters<typeof assetTaxableGain>[0]): number {
  return effectiveGrossGain(p) - assetTaxableGain(p);
}

/**
 * 다건 합산 표시용 — 자산별 gross / 비과세 / 과세대상 양도차익의 합.
 * 다건 요약 카드·PDF 합산 표는 §155⑳ 부분과세 자산을 단건 규약으로 적는 `sumFilingStageGains`(`DetailedStatementRhPartialFormulas`)를 쓴다(R-c06-04).
 *
 * `result.totalTransferGain`(= 자산별 `transferGain` 합)은 12억 초과 고가주택·§155⑳에서 **안분 전** 값이라
 * 「양도차익 − 비과세 = 과세대상」「과세대상 − 장특 = 양도소득금액」 행 검산이 깨진다(G2-6).
 * 합산 신고서·자산별 아코디언·자산별 PDF 표가 쓰는 정본 leaf(`assetTaxableGain`·`assetExemptGain`)의 합을 쓴다.
 */
export function sumAssetGains(
  properties: ReadonlyArray<Parameters<typeof assetTaxableGain>[0]>,
): { gross: number; exempt: number; taxable: number } {
  let gross = 0;
  let exempt = 0;
  let taxable = 0;
  for (const p of properties) {
    gross += effectiveGrossGain(p);
    exempt += assetExemptGain(p);
    taxable += assetTaxableGain(p);
  }
  return { gross, exempt, taxable };
}
