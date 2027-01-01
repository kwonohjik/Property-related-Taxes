/**
 * 일반건물(실가) 라우트 — **부담부증여 × 배우자등 이월과세(§97의2)** 진입점 (F27, 2026-08-23)
 *
 * `general-building-route-actual.ts` 800줄 정책 분리. 카드 조립(그쪽)과 **시나리오 비교**(이쪽)는
 * 층이 다르다 — 이쪽은 그쪽을 **두 번 호출**해 신고단위 결정세액을 비교한다.
 */
import { addYears } from "@/lib/tax-engine/utc-date";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import { judgeCarryoverEligibility } from "@/lib/tax-engine/transfer-tax-carryover-eligibility";
import {
  assertCarryoverDonorBasis,
  applyCarryoverDonorBasis,
  carryoverHoldingStartsA,
  carryoverPartsOf,
  toTransferorBasisInfo,
  withCarryoverDonorCapex,
} from "@/lib/tax-engine/transfer-tax-carryover-burdened-gift";
import { carryoverDonorCapex } from "@/lib/tax-engine/transfer-tax-carryover";
import { bgCapexUnapplied } from "@/lib/tax-engine/burdened-gift-totals";
import { donorBuiltNotAppliedEcho } from "@/lib/tax-engine/transfer-tax-carryover-donor-penalty";
import { donorBuiltPenaltyNotice } from "@/lib/tax-engine/transfer-tax-carryover-donor-display";
import { calculateBuildingPenalty } from "@/lib/tax-engine/transfer-tax-building-penalty";
import { assertGbBgDonorBuiltInput } from "@/lib/tax-engine/general-building-bg-penalty-signal";
import { TaxCalculationError, TaxErrorCode } from "@/lib/tax-engine/tax-errors";
import type { DonorBuiltInput, DonorBuiltPenaltyEcho } from "@/lib/tax-engine/types/transfer-carryover.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import type { GbBgCarryoverScenarioSummary } from "@/lib/tax-engine/types/transfer-aggregate.types";
import {
  runActualGeneralBuildingOnce,
  type GeneralBuildingActualPricePayload,
} from "./general-building-route-actual";
import type {
  GeneralBuildingRouteResult,
  GbAssetLevelInputs,
} from "./general-building-route-cards";

const ymd = (d: Date): string => d.toISOString().slice(0, 10);

/** 한 시나리오의 카드 요약(PR-4) — 결과 화면 [A]/[B] 비교 카드가 읽는다. 기산일은 그 호출에 넘긴 카드 취득일 그대로다(`landCardDate`·`buildingCardDate`). */
const scenarioSummary = (r: GeneralBuildingRouteResult, landStart: Date, buildingStart: Date): GbBgCarryoverScenarioSummary => ({
  parts: r.aggregated.properties.map((p) => ({ propertyId: p.propertyId, propertyLabel: p.propertyLabel, acquisitionPrice: p.acquisitionPrice, transferGain: p.transferGain })),
  landHoldingStartDate: ymd(landStart),
  buildingHoldingStartDate: ymd(buildingStart),
});

/**
 * 당초 증여자 신축·증축 §114조의2 가산세의 **결과 echo + 고지**를 채택 결과에 싣는다(PR-5c). 가산세 금액은 A 호출의 건물 카드가 이미 냈다 — 여기서는 새로 계산하지 않고 읽기만 한다.
 * 사유 판별은 단건(`withBgDonorBuiltPenalty`)과 같다: B 채택 → scenario_b · 이월과세 배제 → carryover_excluded · A 채택인데 가산세 0 → 게이트(5년·시행일·증축 85㎡)가 닫혔으면
 * outside_penalty_window, 열려 있는데 0 이면 zero_base(기준액 0 · 담보평가 승 등으로 환산취득가액이 쓰이지 않은 경우).
 */
function attachDonorBuiltEcho(
  chosen: GeneralBuildingRouteResult,
  echo: DonorBuiltPenaltyEcho,
): GeneralBuildingRouteResult {
  chosen.aggregated.donorBuiltPenalty = echo;
  const notice = donorBuiltPenaltyNotice(echo);
  if (notice) chosen.aggregated.warnings.push(notice);
  return chosen;
}

/**
 * A 채택 echo — 가산세 금액은 A 호출의 **건물 카드 결과**(`bld`)가 이미 냈다. 단건 F27과 연간 합산 펼침(`bundled-gb-carryover-units.ts`)이 같이 쓴다.
 */
export function donorBuiltAppliedEcho(
  db: DonorBuiltInput,
  bld: { penaltyTax?: number; penaltyBase?: number } | undefined,
  transferDate: Date,
  method: "estimated" | "appraisal",
): DonorBuiltPenaltyEcho {
  const fifth = ymd(addYears(db.constructionDate, 5));
  const penalty = bld?.penaltyTax ?? 0;
  if (penalty > 0)
    return {
      applied: true,
      buildingType: db.buildingType,
      constructionDate: ymd(db.constructionDate),
      fifthAnniversary: fifth,
      base: bld?.penaltyBase ?? 0,
      penalty,
      burdenedGift: { method },
    };
  const gateOpen =
    calculateBuildingPenalty(
      { isSelfBuilt: true, penaltyDonorBuilt: true, acquisitionMethod: method, transferDate, constructionDate: db.constructionDate, buildingType: db.buildingType, extensionFloorArea: db.extensionFloorArea } as TransferTaxInput,
      1,
    ) !== null;
  return donorBuiltNotAppliedEcho(db, gateOpen ? "zero_base" : "outside_penalty_window", { fifthAnniversary: fifth });
}

/**
 * 일반건물(실가) × **부담부증여 × 배우자등 이월과세** — 「소득세법」 §97의2 배선 (F27, 2026-08-23)
 *
 * ## 종전 결함
 *
 * `assetKind === "general_building"`은 `route.ts`가 이 경로로 분기해 §159 안분
 * (`buildBurdenedGiftBreakdown`)을 **직접** 부르는데, `info`를 원본 그대로 넘겨
 * §97의2①1호 취득가액 치환도 ①3호 증여세 산입도 하지 않았다. 그 치환은
 * `applyCarryoverDonorBasis`에서만 일어나고 그 함수는 **단건 엔진 STEP 0.475에서만**
 * 호출되기 때문이다.
 *
 * 반면 ⑧(`transfer-tax-validate-bg.ts`)은 일반건물에서도 「당초 증여자」 취득 당시
 * 기준시가 두 칸을 **필수로 요구**하고 ⑤가 그 칸을 렌더한다 ⇒ **입력을 강제하면서 반영하지
 * 않는** 상태였다. 실측: `bgCoDonor` 토지 15억·건물 2억 → **1원·1원**으로 바꿔도 결정세액
 * 97,468,157 · 양도차익 311,020,394 · LTHD 0이 **전 필드 동일**(Δ 0). 같은 수치를 단건
 * 경로에 넣으면 Δ = **+17,913,684**였다.
 *
 * ## 왜 결합이 성립하는가 (조문)
 *
 * · 법 §88조1호 각 목 외의 부분 **후단** — 부담부증여 채무액 부분은 「양도로 보며」.
 * · 영 §159①1호 — 「양도로 보는 부분에 대한 양도차익을 계산할 때 그 취득가액 및 양도가액은」
 *   1호 취득가액 = A × B / C, **A = 「법 제97조제1항제1호에 따른 가액」**.
 * · §97의2①1호는 **바로 그 「제97조제1항제1호에 따른 금액」**을 당초 증여자 취득 당시 값으로
 *   치환한다 ⇒ 두 조문이 **같은 슬롯**을 가리키므로 결합이 문언상 성립한다.
 * · §97의2②의 적용배제는 **3개 호뿐**(수용·§89①3호·세액비교)이며 부담부증여를 배제하는
 *   문언이 **없다**(요건 조항 본문·괄호까지 읽어 확인).
 *
 * ## ②3호 비교는 **신고단위 결정세액**으로 한다
 *
 * 「제1항을 적용하여 계산한 양도소득 **결정세액**이 제1항을 적용하지 아니하고 계산한 양도소득
 * 결정세액보다 적은 경우」 — 일반건물은 카드 여러 장이 하나의 신고를 이루므로 카드별로 비교할
 * 수 없다. 그래서 **aggregate 전체를 두 번** 돌려 신고단위 결정세액을 비교한다
 * (N-1에서 확정한 §92③2호 규약 승계).
 *
 * ## 🔑 K-18을 건드리지 않는다
 *
 * `gb-carryover-api-validate.predo.anchor.test.ts`(K-18)가 부담부증여에서
 * `landCarryoverTaxation` **부재**를 고정한다. 그 근거는 「§159와 §97의2가 각각 취득가액을
 * 만드는 중복 배선 회피」이지 「일반건물에 §97의2 미적용」이 아니다 —
 * 여기처럼 **§159 분기 안에서** 처리하면 두 줄기가 겹치지 않는다.
 */
export function calculateGeneralBuildingActualTransfer(
  payload: GeneralBuildingActualPricePayload,
  taxYear: number,
  annualBasicDeductionUsed: number | undefined,
  priorReductionUsage: unknown[],
  rates: TaxRatesMap,
  assetLevel?: GbAssetLevelInputs,
): GeneralBuildingRouteResult {
  const run = (p: GeneralBuildingActualPricePayload) =>
    runActualGeneralBuildingOnce(p, taxYear, annualBasicDeductionUsed, priorReductionUsage, rates, assetLevel);

  const ct = assetLevel?.carryoverTaxation;
  const info = payload.burdenedGiftInfo;
  // 당초 증여자 신축·증축(§114조의2, PR-5c) — 이 경로(단건 F27)만 받는다. ⑫(`refineBgDonorBuilt`)가 입구에서 먼저 막고, 이쪽은 직접 호출 방어선이다.
  const donorBuilt = info?.carryoverDonorBasis?.donorBuilt;
  if (donorBuilt && !ct)
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "당초 증여자 신축·증축 가산세(소득세법 §114조의2)는 이월과세(carryoverTaxation) 입력과 함께 보내야 합니다.",
      { field: "burdenedGiftInfo.carryoverDonorBasis.donorBuilt" },
    );
  // 부담부증여 × 이월과세 조합이 아니면 종전 그대로 (회귀 0).
  if (!ct || !info) return run(payload);

  // §97의2①괄호·②1·2호·③ — **단건 엔진과 같은 leaf**로 판정한다(복사 금지).
  const eligibility = judgeCarryoverEligibility(ct, payload.transferDate);
  if (!eligibility.isEligible) {
    const excluded = run(payload);
    // 이월과세 배제(②1·2호·③) — 증여자 신축분 가산세는 없다(R2). 입력을 받고도 말이 없으면 침묵 소실이라 중립 안내를 싣는다.
    return donorBuilt ? attachDonorBuiltEcho(excluded, donorBuiltNotAppliedEcho(donorBuilt, "carryover_excluded")) : excluded;
  }

  /**
   * 「당초 증여자」 값 필수 — **fail-fast**. 없으면 시나리오 A = B가 되어 §97의2가 조용히
   * 무력화되고 사용자는 「검토했고 불리해서 미적용」이라는 근거 없는 판정을 받는다.
   * (⑧이 앞에서 알려주므로 정상 경로에서는 여기 닿지 않는다.)
   */
  assertCarryoverDonorBasis(info, ct);
  // 당초 증여자 신축·증축은 건물을 증여받았을 때만 성립한다 — 토지만 증여받았으면 건물은 양도인 것이다(⑫ `refineBgDonorBuilt`의 직접 호출 방어선).
  if (donorBuilt && !carryoverPartsOf(info).building)
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "당초 증여자 신축·증축 가산세(소득세법 §114조의2)는 건물을 증여받았을 때만 보낼 수 있습니다 — 토지만 이월과세입니다.",
      { field: "burdenedGiftInfo.carryoverDonorBasis.donorBuilt" },
    );
  if (donorBuilt) assertGbBgDonorBuiltInput(info, ct, donorBuilt, payload.buildingAcquisitionCause === "newConstruction", payload.transferDate);

  // B = 양도인(증여받은 사람) 기준 — K-6/K-7은 증여일 평가액(`actual*`)을 실지거래가액으로 읽는다(소령 §163⑨). 단건 `buildInputB`와 같은 leaf.
  // 종전에는 `info`를 그대로 넘겨 당초 증여자 방식(감정·매매사례)의 양도인 칸을 찾다가 400이었다(계획서 `gb-bg-carryover-presumed-scenario-b.plan.md`).
  const resultB = run({ ...payload, burdenedGiftInfo: toTransferorBasisInfo(info) });
  const startB = { land: payload.landAcquisitionDate ?? payload.acquisitionDate, building: payload.buildingAcquisitionDate ?? payload.acquisitionDate };
  const startA = carryoverHoldingStartsA(info, ct.donorAcquisitionDate, startB);
  // §97의2①2호 — 당초 증여자 자본적지출은 A 필요경비에만 더한다(단건 엔진 Step 3과 같은 leaf · 2024.1.1. 전 양도 0).
  const donorCapex = carryoverDonorCapex(ct, payload.transferDate);
  const capexA = withCarryoverDonorCapex(payload, payload.actualExpenses, donorCapex);
  const resultA = run({
    ...capexA.gbv,
    actualExpenses: capexA.legacyExpenses,
    // 당초 증여자 신축·증축 신호는 **A 호출에만** 싣는다(R2) — B 는 수증자 기준(증여 당시 평가액)이라 가산세 대상이 아니다. 카드 조립이 이 필드만 읽는다.
    ...(donorBuilt ? { donorBuiltPenalty: donorBuilt } : {}),
    // ①1호 취득가액 치환 + ①3호 증여세 상당액 — §159 안분 단계가 소비한다.
    burdenedGiftInfo: applyCarryoverDonorBasis(info, ct.giftTaxAmount, donorCapex),
    /**
     * §95④ 단서 — 보유기간을 **당초 증여자가 해당 자산을 취득한 날**부터 기산한다.
     * 증여받은 파트 축만 옮긴다(`carryoverHoldingStartsA`). 자산 단위 `acquisitionDate`는 M-1a 이후 건물 축이라 건물 기산일을 따른다 —
     * 세 축이 각각 카드의 보유기간·LTHD·§104② 단기 판정을 만든다.
     */
    acquisitionDate: startA.building,
    landAcquisitionDate: startA.land,
    buildingAcquisitionDate: startA.building,
  });

  // §97의2②3호 — A가 B보다 **적으면** ①을 적용하지 않는다.
  const adopted: "A" | "B" =
    resultA.aggregated.determinedTax >= resultB.aggregated.determinedTax ? "A" : "B";
  const chosen = adopted === "A" ? resultA : resultB;

  chosen.aggregated.burdenedGiftCarryoverDetail = {
    isEligible: true,
    applicablePeriodYears: eligibility.applicablePeriodYears,
    adoptedScenario: adopted,
    determinedTaxA: resultA.aggregated.determinedTax,
    determinedTaxB: resultB.aggregated.determinedTax,
    donorAcquisitionDate: ct.donorAcquisitionDate,
    giftTaxAmount: ct.giftTaxAmount,
    scenarioA: scenarioSummary(resultA, startA.land, startA.building),
    scenarioB: scenarioSummary(resultB, startB.land, startB.building),
    carryoverParts: carryoverPartsOf(info),
    ...(donorCapex > 0 ? { donorCapexAddedToExpense: donorCapex } : {}),
    ...(donorCapex > 0 && resultA.transferBurdenedGiftBreakdown && bgCapexUnapplied(resultA.transferBurdenedGiftBreakdown)
      ? { donorCapexUnapplied: true }
      : {}),
  };
  if (donorBuilt)
    attachDonorBuiltEcho(chosen, adopted === "B" ? donorBuiltNotAppliedEcho(donorBuilt, "scenario_b") : donorBuiltAppliedEcho(donorBuilt, resultA.aggregated.properties.find((p) => p.propertyId === "building"), payload.transferDate, info.acquisitionMethod === "appraisal" ? "appraisal" : "estimated"));
  return chosen;
}
