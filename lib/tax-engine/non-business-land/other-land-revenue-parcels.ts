/**
 * 기타토지 판정의 수입금액비율 «필지별 계산»(영 §168의11② 후단) — `judgeRevenueStep`의 필지 분기.
 *
 * 사용자 결정(Q-A, 2026-12-15): 통과한 필지의 면적만 다목(수입금액비율) 사업용으로 인정 → 면적 합 비율로 `areaProportioning` → 미달 필지 면적은
 * 호별·나목(core의 나머지 경로)과 `pickWiderExclusion`으로 **넓은 쪽**을 합성한다(현행 다목 부분인정과 같은 구조 — 단순 합산 없음).
 *
 *   · 전부 인정  → 단일 계산의 통과와 같은 `buildPass`(core가 거기서 끝난다).
 *   · 일부 인정  → `trace.revenueParcels.partial`에 다목 부분 결과를 두고 core는 **나머지 경로를 그대로** 돈다. 끝의 `finishRevenueParcels`가 합성한다.
 *   · 전부 미달  → 아무것도 인정하지 않고 core가 나머지 경로를 돈다(단일 계산의 미달과 같다).
 * 필지별 판정 echo(`revenueParcelDetail`)는 어느 경로로 끝나든 최종 결과에 붙는다. 이 모드에서 `revenueTestDetail`은 비운다.
 *
 * 필지마다 `computeRevenueTest`(무변경)를 부르고, 12호 도소매 품목·당해 사업개시일(DM-01)은 단일 계산과 같은 규칙을 **필지마다** 적용한다 — 필지 1개 ≡ 단일 계산(E-EQ).
 */
import { sumAreas } from "../area-limit";
import { NBL } from "../legal-codes";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import { buildPass, markOwn } from "./other-land-helpers";
import type { OtherLandOwnTrace } from "./other-land-helpers";
import { judgeRevenueBusinessStart, pickWiderExclusion } from "./other-land-merge";
import { meetsPeriodCriteria } from "./period-criteria";
import { computeRevenueTest, REVENUE_BUSINESS_TYPE_LABEL } from "./revenue-test";
import { parcelAreaProportioning, parcelAreasMatch, revenueTestOfParcel, sumParcelAreas } from "./revenue-parcels";
import { REVENUE_PARCEL_PERIOD_EXCLUSIVE_MESSAGE, revenueParcelAreaSumMessage } from "./revenue-parcels-issue";
import { wholesaleItemIssue } from "./revenue-wholesale-item";
import type { RevenueStepCtx, RevenueStepResult } from "./other-land-revenue-history";
import type { CategoryJudgeResult, JudgmentStep, RevenueParcelInput, RevenueParcelResult, RevenueTestInput } from "./types";

type StartApplied = NonNullable<NonNullable<ReturnType<typeof judgeRevenueBusinessStart>>["applied"]>;

const pct = (v: number) => `${(v * 100).toFixed(2)}%`;

export function judgeByParcels(c: RevenueStepCtx, rt: RevenueTestInput, parcels: readonly RevenueParcelInput[]): RevenueStepResult {
  const { input, rules, steps, appliedLaws, warnings, trace, fullPeriod, pjDate, totalOwnershipDays } = c;
  // 영위 기간(과세기간별 판정)과는 함께 쓸 수 없다 — 필지×연도 표는 v1 범위 밖이다(⑧ 차단 · ⑫ 거울 · ④ 단일 술어가 먼저 막지만 엔진도 막는다).
  if (input.revenueHistory) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, REVENUE_PARCEL_PERIOD_EXCLUSIVE_MESSAGE);
  if (!parcelAreasMatch(parcels, input.landArea)) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, revenueParcelAreaSumMessage(sumParcelAreas(parcels), input.landArea));
  const wholesale = wholesaleItemIssue(rt);
  if (wholesale?.kind === "missing") throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, wholesale.message);

  const label = REVENUE_BUSINESS_TYPE_LABEL[rt.businessType];
  const startSteps = new Map<string, JudgmentStep>();
  let startNotice: string | undefined;
  let ownFull = false;
  let ownStart: StartApplied | undefined;
  let allAppliedR: StartApplied["r"] | undefined;
  let anyUnapplied = false;
  let startFailedReason: string | undefined;

  const detail: RevenueParcelResult[] = parcels.map((p) => {
    const t = computeRevenueTest(revenueTestOfParcel(rt, p));
    let recognized = false;
    let notRecognizedReason: string | undefined;
    let businessStartJudged: RevenueParcelResult["businessStartJudged"];
    if (t.pass && wholesale !== undefined) {
      notRecognizedReason = "도소매업 품목이 12호로 인정되지 않아 사업용으로 보지 않음";
    } else if (t.pass) {
      // 단일 계산과 같은 DM-01 — 당해 사업개시일이 있고 직전 비율②가 미통과이면 사업 구간을 [개시일, 양도일]로 보아 기간기준을 본다.
      const sj = judgeRevenueBusinessStart(input, t, rules);
      if (sj && !startSteps.has(sj.step.detail)) startSteps.set(sj.step.detail, sj.step);
      const a = sj?.applied;
      if (!a) {
        recognized = true;
        anyUnapplied = true;
        ownFull = true;
      } else {
        startNotice = a.notice;
        ownStart = a;
        businessStartJudged = a.revenue.businessStartJudged;
        if (a.r.meets) {
          recognized = true;
          allAppliedR = a.r;
        } else {
          notRecognizedReason = `당해 사업개시일 이후 기간으로는 기간기준 미충족 — ${a.r.detail}`;
          startFailedReason = `수입금액비율은 충족하나 당해 사업개시일 이후 기간으로는 기간기준 미충족 — ${a.r.detail}`;
        }
      }
    }
    return {
      id: p.id,
      landArea: p.landArea,
      currentRevenue: p.currentRevenue,
      currentLandValue: p.currentLandValue,
      ...(p.priorRevenue !== undefined ? { priorRevenue: p.priorRevenue } : {}),
      ...(p.priorLandValue !== undefined ? { priorLandValue: p.priorLandValue } : {}),
      ratioCurrent: t.ratioCurrent,
      ...(t.ratioCombined !== undefined ? { ratioCombined: t.ratioCombined } : {}),
      actualRatio: t.actualRatio,
      threshold: t.threshold,
      pass: t.pass,
      businessArea: recognized ? p.landArea : 0,
      nonBusinessArea: recognized ? 0 : p.landArea,
      ...(notRecognizedReason ? { notRecognizedReason } : {}),
      ...(businessStartJudged ? { businessStartJudged } : {}),
    };
  });

  const recognizedCount = detail.filter((d) => d.businessArea > 0).length;
  const businessArea = sumAreas(...detail.map((d) => d.businessArea));
  steps.push({
    id: "other_revenue_test",
    label: "§168의11② 수입금액비율 (필지별)",
    status: recognizedCount === detail.length ? "PASS" : "FAIL",
    detail:
      `필지 ${detail.length}건 중 사업용 인정 ${recognizedCount}건(기준 ${pct(detail[0].threshold)}) — ` +
      detail.map((d) => `${d.id} ${d.landArea}㎡ ${pct(d.actualRatio)} ${d.businessArea > 0 ? "통과" : d.pass ? "통과·불인정" : "미달"}`).join(" · "),
    legalBasis: NBL.REVENUE_PARCEL,
  });
  if (wholesale?.kind === "not_in_market") {
    steps.push({ id: "other_revenue_wholesale_item", label: "§168의11①12호 도소매업 품목 (규칙 §83조의4⑭)", status: "FAIL", detail: wholesale.message, legalBasis: NBL.OTHER_LAND_WHOLESALE_ITEMS });
  }
  for (const s of startSteps.values()) steps.push(s);

  // 다목 자체 사업기간 기록(상태 이력용) — 단일 계산과 같다: 개시일 없이 인정 = 전 기간 · 개시일 적용 = [개시일, 양도일)
  if (ownFull) markOwn(trace, fullPeriod);
  if (ownStart) markOwn(trace, ownStart.periods);
  if (startNotice) warnings.push(startNotice);
  trace.revenueParcels = { detail };

  appliedLaws.push(NBL.REVENUE_PARCEL);
  if (recognizedCount === 0) return startFailedReason ? { revenueStartFailedReason: startFailedReason } : {};
  appliedLaws.push(NBL.REVENUE_TEST);

  const fullR = meetsPeriodCriteria(fullPeriod, input.acquisitionDate, pjDate, "other_land", rules, input.gracePeriods);
  if (recognizedCount === detail.length) {
    const r = !anyUnapplied && allAppliedR ? allAppliedR : fullR;
    return { result: buildPass(`수입금액비율 충족 (${label}) — 필지 ${detail.length}건 전부`, steps, appliedLaws, warnings, { r, totalOwnershipDays }) };
  }

  const areaProportioning = parcelAreaProportioning(input.landArea, businessArea);
  const partial: CategoryJudgeResult = {
    isBusiness: false,
    reason: `수입금액비율 필지별 계산 — 충족 필지 ${businessArea}㎡만 사업용·미달 필지 ${areaProportioning.nonBusinessArea}㎡ 비사업용 (${NBL.REVENUE_PARCEL})`,
    steps,
    appliedLaws,
    areaProportioning,
    totalOwnershipDays,
    effectiveBusinessDays: fullR.effectiveBusinessDays,
    gracePeriodDays: fullR.gracePeriodDays,
    businessUseRatio: 1 - areaProportioning.nonBusinessRatio,
    criteria: fullR.criteria,
    warnings,
  };
  trace.revenueParcels.partial = partial;
  return {};
}

/**
 * core의 마지막에서 불린다 — 필지별 판정 echo를 붙이고, 일부 인정이면 나머지 경로(호별·나목 등)의 결과와 **넓은 쪽**으로 합성한다(`pickWiderExclusion`).
 * `trace.revenueParcels`가 없으면(필지별 계산을 타지 않았다) `rest`를 **그대로** 돌려준다(OFF 바이트 동일).
 */
export function finishRevenueParcels(rest: CategoryJudgeResult, trace: OtherLandOwnTrace, landArea: number): CategoryJudgeResult {
  const rp = trace.revenueParcels;
  if (!rp) return rest;
  const merged = rp.partial ? pickWiderExclusion(rp.partial, rest, landArea, rp.partial.steps, rp.partial.warnings ?? []) : rest;
  return { ...merged, revenueParcelDetail: rp.detail };
}
