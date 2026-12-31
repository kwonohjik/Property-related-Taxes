/**
 * 조특법 §98의2①1호 장기보유특별공제 — **토지·건물 취득일이 다른 주택**의 파트별 계산 leaf.
 * 계획서: `docs/00-pm/unsold-98-2-lthd-split-parts.plan.md` (사용자 결정 2026-12-25 — Q-1 A · Q-2 배율 초과분 제외)
 *
 * ## 규칙 — 파트마다 `공제율 = max(일반 공제율, 그 파트 보유연수의 표2 보유기간별 공제율)`
 * - 보유기간은 자산마다 센다(소득세법 §95④). 종전에는 건물 보유연수의 공제율을 전체 양도차익에 곱해 토지 공제가 0이 되거나 과다했다.
 * - §98의2①은 §95② 「각 표 외의 부분 **본문**」(표1)만 배제하므로 단서(1세대1주택 표2 보유+거주) 대상이면 그 공제율과 비교한다.
 *   건물은 표2가 항상 크거나 같다. 토지는 주택보다 먼저 취득했으면 기본통칙 95-0…1로 표1이 되거나 건물 보유연수의 표2가 되어 §98의2가 클 수 있다.
 * - 표1은 같은 보유연수의 §98의2 공제율을 넘지 못한다(2009~ 모든 연혁) ⇒ 표2 대상이 아니면 언제나 §98의2 공제율이다.
 * - 배율 초과 부수토지(비사업용 토지)는 주택에 딸린 토지가 아니라 표1을 유지한다 — 겸용주택(`transfer-tax-mixed-use-unsold982.ts`)과 같다.
 */
import { lthdOfSamePieceParts } from "./lthd-same-piece";
import { isLthdTable2HoldingOnlyEra, table2HoldingRateAt } from "./data/lthd-table2-era";
import type { SplitGainResult, SplitPartResult } from "./types/transfer-split-gain.types";

type PartKey = "land" | "building";

export interface SplitUnsold982Part {
  key: PartKey;
  /** 이 파트에 §98의2①1호 공제율을 쓴다(아니면 일반 공제율 유지) */
  special: boolean;
  rate: number;
  /** §98의2①1호 공제율(적용 여부와 무관) */
  rate982: number;
  deduction: number;
}

export interface SplitUnsold982Plan {
  parts: SplitUnsold982Part[];
  /** 파트 공제액 합 + 배율 초과분(표1) */
  total: number;
  /** 배율 초과 부수토지분 표1 공제액 — 그 파트가 있을 때만 */
  excessLandDeduction?: number;
  /** 과세 양도차익이 음수인 파트가 있다 — 공제는 차익이 난 파트에만 곱한다(특례 미선택 분리취득과 같다) */
  lossPart?: true;
}

/** 파트 표지 — 공제율 문구(「보유 N년×4%」)를 표시 계층이 연혁 판정 없이 쓴다. */
export function unsold982PartEcho(transferDate: Date): NonNullable<SplitPartResult["unsold982Lthd"]> {
  return isLthdTable2HoldingOnlyEra(transferDate) ? { perYearPct: 8, capPct: 80 } : { perYearPct: 4, capPct: 40 };
}

/** 공제율은 보유분+거주분을 double로 더한 값이 섞인다 — 만분율 정수로 비교한다. */
export function exceedsRate(a: number, b: number): boolean {
  return Math.round(a * 10000) > Math.round(b * 10000);
}

export function planSplitUnsold982(sd: SplitGainResult, transferDate: Date, table2Subject: boolean): SplitUnsold982Plan {
  const selfOwns = sd.selfOwns ?? "both";
  const keys: PartKey[] = selfOwns === "both" ? ["land", "building"] : selfOwns === "land_only" ? ["land"] : ["building"];
  const rated = keys.map((key) => {
    const p = sd[key];
    const rate982 = table2HoldingRateAt(transferDate, p.holdingYears);
    const gain = p.taxableGainAfterProration ?? p.gain;
    // 표2 대상이면 공제액이 실제로 바뀌는 파트만 바꾼다 — 과세 양도차익이 없는 토지에 「§98의2 적용」을 적지 않는다.
    const special = !table2Subject || (gain > 0 && exceedsRate(rate982, p.longTermRate));
    return { key, special, rate982, rate: special ? rate982 : p.longTermRate, gain: Math.max(gain, 0), loss: gain < 0 };
  });
  const deductions = lthdOfSamePieceParts(rated.map((r) => ({ taxableGain: r.gain, rate: r.rate })));
  const nb = sd.nonBusinessLandPart;
  return {
    parts: rated.map(({ key, special, rate, rate982 }, i) => ({ key, special, rate, rate982, deduction: deductions[i] })),
    total: deductions.reduce((s, d) => s + d, 0) + (nb?.longTermDeduction ?? 0),
    ...(nb ? { excessLandDeduction: nb.longTermDeduction } : {}),
    ...(rated.some((r) => r.loss) ? { lossPart: true as const } : {}),
  };
}

/** 계획을 파트 echo에 적는다 — 신고서 토지·건물 열과 산식이 이 값을 읽는다. */
export function applySplitUnsold982(sd: SplitGainResult, plan: SplitUnsold982Plan, transferDate: Date): void {
  for (const part of plan.parts) {
    const p = sd[part.key];
    p.longTermDeduction = part.deduction;
    if (!part.special) {
      // 공제율은 그대로다 — 같은 율 파트끼리의 절사 잔액(1원)이 옮겨 갈 수 있어 보유분에 흡수한다.
      if (p.residenceDeductionAmount !== undefined) p.holdingDeductionAmount = part.deduction - p.residenceDeductionAmount;
      continue;
    }
    p.longTermRate = part.rate;
    p.holdingDeductionRate = part.rate;
    p.residenceDeductionRate = 0;
    p.holdingDeductionAmount = part.deduction;
    p.residenceDeductionAmount = 0;
    p.unsold982Lthd = unsold982PartEcho(transferDate);
    // 통칙 후보·거주기간 공제율은 이 파트 공제율에 쓰이지 않았다.
    delete p.appurtenantLthd;
    if (p.priorHouseholdResidenceEffect) p.priorHouseholdResidenceEffect = { ...p.priorHouseholdResidenceEffect, rate: false };
    if (p.holdingResidenceRateUsed !== undefined) p.holdingResidenceRateUsed = false;
  }
}
