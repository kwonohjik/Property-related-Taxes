/**
 * 계산명세서 32항목 — **후반 단계**(4단계 다건합산 ~ 7단계 부가세·지방세 + 재개발 overrides)
 * (800줄 분리, 2026-09-11)
 *
 * `DetailedStatementHelpers.ts` 가 856줄로 정책(트리거 800 · 착지 ≤700)을 넘겨 분리했다.
 * `buildStatementItems` 는 713줄짜리 **단일 함수**라 함수 이동이 불가능했다 —
 * 플레이북의 **「거대 단일 함수는 구조분해」** 를 적용해 단계 경계마다 입출력을 실측했다.
 *
 * ⚠️ 처음엔 「내부 구분선이 0개라 자연 이음매가 없다」고 판정했는데 **틀렸다** —
 *    스캔 정규식이 `^  // ─{5,}` 로 좁아 `// ── 4단계: …` 형태를 놓쳤다. 실제로는 단계
 *    마커가 **7개** 있었다([[feedback_regex_charclass_undercounts_population]]).
 *
 * 이 꼬리 구간은 **in 5 · out 0** 이다 — 뒤에 아무것도 없어 반환값이 필요 없고 `items`(Map)에
 * append 만 한다. 호출부는 한 줄이 되고 **하류 참조가 하나도 바뀌지 않는다**.
 *
 * ⚠️ 경계는 **함수의 닫는 `}` 직전**이다 — 다음 함수의 JSDoc 까지 가져가면 tsc 가 잡는다
 *    (플레이북 「JSDoc 역탐색 금지」의 반대 방향 함정).
 */

import { TRANSFER } from "@/lib/tax-engine/legal-codes/transfer";
import { PENALTY } from "@/lib/tax-engine/legal-codes/common";
import { donorBuiltPenaltyView, resultDonorBuiltEcho } from "@/lib/tax-engine/transfer-tax-carryover-donor-display";
import { resultSelfBuiltEchoes, selfBuiltPenaltyView } from "@/lib/tax-engine/transfer-tax-self-built-display";
import { reductionTypeLabelOf } from "@/lib/tax-engine/transfer-reduction-type-labels";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { AggregateMeta } from "./FilingFormTableHelpers";
import { closedFormReproduces, comparativeTaxView, describeComparativeTax } from "./comparative-tax-display";
import {
  buildCalculatedTaxFormula,
  buildDeterminedTaxFormula,
  buildPenaltyFormula,
  setAggregateProcedureItems,
  buildSurtaxAndLocalTaxItems,
} from "./DetailedStatementFormulaBuilders";
import { applyRedevelopmentOverrides } from "./DetailedStatementRedevOverrides";
import { redevValuedBasisText } from "./inherited-acq-text";
import { redevLabelContext } from "./DetailedStatementRedevOverrides";
import { TRANSFER_REDUCTION_ARTICLE } from "@/lib/tax-engine/legal-codes/transfer";
import { findStepByLabel, buildPerAssetWithFormula } from "./DetailedStatementLeaf";
import type { StatementItem } from "./DetailedStatementConfig";
import type { SplitGainResult } from "@/lib/tax-engine/types/transfer-split-gain.types";
import { splitCarryoverNotices, splitCarryoverView } from "@/lib/tax-engine/transfer-tax-split-carryover-display";
import { splitHouseBasisRateNote } from "@/lib/tax-engine/transfer-tax-split-display";
import { splitCarryoverDateText, splitCarryoverRateDateText, splitCauseDateText, splitRateHoldingNote } from "./split-acq-text";
import { localTaxablePenaltyOf } from "@/components/calc/results/transfer/local-income-tax-display";
import { assetOfProperty } from "./sale-split-unentered-notice";
import { isGbPartCard } from "./gb-part-card";

/** 엔진 재개발 장특 특례 단계 라벨 앞부분(적용된 경우만) — `lib/tax-engine/transfer-tax-redevelopment-steps.ts`. */
const REDEV_RENTAL_SPECIAL_APPLIED_97_3 = "장기보유특별공제 특례 — 장기일반민간임대주택";
const REDEV_RENTAL_SPECIAL_APPLIED_97_4 = "장기보유특별공제 특례 — 장기임대주택 추가공제율";

/** 후반 단계 — `items` 에 **append 만** 한다(반환 없음 · out 0 실측). */
export function appendLateStageItems(
  items: Map<string, StatementItem>,
  ctx: {
    result: TransferTaxResult;
    isAggregate: boolean;
    primary: AssetForm | undefined;
    properties: PerPropertyBreakdown[];
    totalTransferPrice: number;
    formData: TransferFormData | undefined;
    asset: AssetForm | undefined;
    aggregate: AggregateMeta | undefined;
  },
) {
  const { result, isAggregate, primary, properties, totalTransferPrice, formData, aggregate } = ctx;
  // 산출세액·결정세액은 참고값이다 — 일반건물 파트 행은 합계와 맞지 않아 신고서 표처럼 싣지 않는다. 감면세액·가산세는 합계를 나눈 값이라 남긴다.
  const refTaxProperties = properties.filter(
    (p) => !isGbPartCard(p.propertyId, assetOfProperty(p.propertyId, formData, aggregate?.propertyFormMap) ?? primary),
  );
  // ── 4단계: 다건 합산 절차 (다건 모드 전용) ─────────────────────────
  // 단건 모드에서는 result.steps에 해당 step이 없으므로 Map.set 자체를 건너뜀
  // → STATEMENT_GROUPS의 'aggregate' 그룹이 빈 itemKeys로 자동 미렌더.
  // 빌더는 sibling 모듈로 분리 (800줄 정책 준수).
  if (isAggregate) {
    setAggregateProcedureItems(items, result);
  }

  // ── 5단계: 세액 산정 ────────────────────────────────────────
  const taxBaseStep = findStepByLabel(result.steps, "과세표준");
  items.set("taxBase", {
    label: "과세표준",
    value: result.taxBase,
    formula: taxBaseStep?.formula ?? "양도소득금액 − 기본공제",
    legalBasis: taxBaseStep?.legalBasis ?? "소득세법 §92",
    summaryOnly: true,
  });

  const calcStep = findStepByLabel(result.steps, "산출세액");
  /**
   * 🔴 **닫힌 산식이 표시된 값을 재현하는지 먼저 확인한다.**
   *
   * 종전 가드는 `appliedRate === 0`(= 세율군 2개 이상)만 봤다. 그것은 「단일 세율이 없다」의
   * **대리 지표**였고, **세율군이 하나여도 그 안에서 적용 호가 갈리면**(§104⑤2호 본문)
   * 산출세액은 버킷별 합계라 대리가 성립하지 않는다. 그때 어댑터가 싣는 값은
   *   `appliedRate` = 표시용 **최고**세율 · `progressiveDeduction` = **0**
   *     (「호마다 누진공제가 달라 그룹 단위로 합산 표시할 수 없다」 — 집계 엔진의 의도된 규약)
   * 이라 `과세표준 × 최고세율 − 0`은 **구조적으로 거짓**이다.
   *
   * 실측(사용자 제보 2026-09-16): 과세표준 399,400,000 · 산출세액 133,820,000인데 산식은
   * 「과세표준 × 세율(38%) − 누진공제 0」(= 151,772,000)로 찍혔다 — **17,952,000 어긋난 등식**.
   *
   * ⇒ 대리 지표 대신 **주장하는 항등식 자체**를 검산한다. 재현하지 못하면 그 산식을 쓰지 않는다.
   */
  const closedFormHolds = closedFormReproduces(result.taxBase, result.appliedRate, result.progressiveDeduction, result.calculatedTax);
  const closedFormText = `과세표준 × 세율(${formatRatePct(result.appliedRate)}) − 누진공제 ${result.progressiveDeduction.toLocaleString("ko-KR")}`;
  const comparative = isAggregate && aggregate ? comparativeTaxView(aggregate.aggregated) : null;
  items.set("calculatedTax", {
    label: "산출세액",
    value: result.calculatedTax,
    formula:
      calcStep?.formula ??
      (comparative
        ? // 비교과세가 적용된 합산 — A·B 두 금액과 결정 사유를 **항상** 적는다. 닫힌 산식이 값을 재현하면
          // (단일 호 군) 그 산식을 앞에 두고, 재현하지 못하면 비교 문구가 근거 전부다.
          closedFormHolds
          ? `${closedFormText} — ${describeComparativeTax(comparative)}`
          : describeComparativeTax(comparative)
        : isAggregate && !closedFormHolds
          ? describeAggregateCalculatedTax(result, aggregate)
          : closedFormText),
    legalBasis: calcStep?.legalBasis ?? "소득세법 §104·§55",
    // D1-3 — 토지·건물 취득원인이 다르면 파트별 원인·세율 기산일(§104②) 한 줄(명세서는 일자 그룹을 렌더하지 않는다 — 세율이 있는 이 행에 단다).
    // 파트 이월과세(P2 C)는 파트별 장기보유특별공제 기산일(적용: 증여자 취득일)·세율 기산일이 계산에 쓰인 근거라 같은 행에 밝힌다 — 일자 그룹은 렌더하지 않는다.
    note: [result.shortTermNote, splitCauseDateText(result.splitDetail), splitRateHoldingNote(result.splitDetail), result.splitDetail && splitHouseBasisRateNote(result.splitDetail), splitCarryoverNote(result.splitDetail), splitCarryoverNoticeNote(result.splitDetail)].filter(Boolean).join(" · ") || undefined,
    perAsset: isAggregate
      ? buildPerAssetWithFormula(
          refTaxProperties,
          (p) => p.refCalculatedTax,
          buildCalculatedTaxFormula,
        )
      : undefined,
  });

  const reductionStep = findStepByLabel(result.steps, "감면세액");
  items.set("reductionTax", {
    label: "감면세액",
    value: result.reductionAmount,
    formula:
      reductionStep?.formula ??
      "감면 적용 양도소득금액 비율 × 산출세액 (조특법 §127⑦ 중복배제)",
    legalBasis: reductionStep?.legalBasis ?? "조세특례제한법 §127⑦",
    perAsset: isAggregate
      ? buildPerAssetWithFormula(
          properties,
          (p) => p.reductionAggregated,
          (p) => p.reductionAggregated > 0
            ? `합산 재계산 후 ${reductionTypeLabelOf(p.reductionType)} 배분 = ${p.reductionAggregated.toLocaleString("ko-KR")}`
            : "감면 없음",
        )
      : undefined,
  });

  const determinedStep = findStepByLabel(result.steps, "결정세액");
  items.set("determinedTax", {
    label: "결정세액",
    value: result.determinedTax,
    formula: determinedStep?.formula ?? "산출세액 − 감면세액 (원 미만 절사)",
    // §116은 「양도소득세의 **징수**」다 — 계산 근거가 아니다. 결정세액의 정본은 §92③2호
    // 「산출세액에서 §90에 따라 감면되는 세액이 있을 때에는 이를 공제하여 계산」(결과탭 코드리뷰 #028).
    legalBasis: determinedStep?.legalBasis ?? TRANSFER.FINAL_TAX,
    perAsset: isAggregate
      ? buildPerAssetWithFormula(
          refTaxProperties,
          (p) => p.refDeterminedTax,
          buildDeterminedTaxFormula,
        )
      : undefined,
  });

  // ── 6단계: 가산세·총결정세액 ────────────────────────────────
  const totalPenalty =
    result.penaltyTax + (result.penaltyDetail?.totalPenalty ?? 0);
  /**
   * 가산세 귀속은 **슬롯이 아니라 축**으로 가른다.
   *
   * 종전에는 `result.penaltyTax > 0`을 「§114조의2가 있다」로 읽었는데, 그 슬롯의 의미는
   * 생산자마다 다르다(`transfer-result.types.ts`의 `localTaxPenalty` 주석):
   *   · 단건 엔진        → §114조의2분
   *   · 집계·건별 어댑터 → §114조의2 + 국기법 **총액**
   *   · 겸용 어댑터      → `penaltyDetail`에 담기지 않은 국기법분(상세가 있으면 0 — R-c06-01 · 겸용 경로엔 §114조의2가 없다)
   * 그래서 겸용·집계·건별에서 국기법 가산세가 「§114조의2 환산취득가액 가산세」로 이름이
   * 바뀌었고, 어댑터가 0을 넣는 `penaltyBase` 때문에 「= 0 × 5%」라는 성립 불가능한 산식이
   * 함께 나왔다. `localTaxablePenaltyOf`가 §114조의2분의 정본이고 나머지가 국기법분이다.
   *
   * `Math.min`은 방어선이다 — 두 항의 합이 언제나 `totalPenalty`와 같아야 한다.
   * anchor: `__tests__/components/transfer-penalty-attribution.anchor.test.ts`
   */
  const section114_2Penalty = Math.min(localTaxablePenaltyOf(result), result.penaltyTax);
  const statutoryPenalty =
    result.penaltyTax - section114_2Penalty + (result.penaltyDetail?.totalPenalty ?? 0);
  const penaltyParts: string[] = [];
  if (section114_2Penalty > 0) {
    // §114조의2①은 「감정가액 또는 환산취득가액」을 취득가액으로 한 경우다 — 산정방식은 엔진이 가산세 step에 싣는
    // `calculateBuildingPenalty` note(「… + 감정가액 적용」)가 정본이다. 어댑터 경유 result에는 그 step이 없어 종전 표기를 유지한다.
    const penaltyStep = findStepByLabel(result.steps, "환산가액적용가산세");
    const penaltyMethod = penaltyStep?.formula?.includes("감정가액 적용") || result.penaltyMethod === "appraisal" ? "감정가액" : "환산취득가액";
    // 산정기준액은 어댑터 경유 result에서 0이다(자산별 값이 합쳐지지 않는다) — 없으면 꼬리를 생략한다.
    // 이월과세 × 증여자 신축·증축(§114조의2) — 신축자가 증여자임과 건물분 산식을 같은 문장 정본(`donorBuiltPenaltyView`)으로 밝힌다.
    const donorView = donorBuiltPenaltyView(resultDonorBuiltEcho(result));
    const aggDonor = (result.donorBuiltPenaltyEchoes ?? []).filter((e) => e.echo.applied);
    // 일체 주택 본인 신축(건물분, Q-12) — 집계는 카드별 목록, 단건·건별은 echo 하나. 증여자 신축과 한 가산세를 나눠 갖지 않는다(상호 배타).
    const selfEchoes = resultSelfBuiltEchoes(result);
    if (aggDonor.length > 0 || (result.selfBuiltPenaltyEchoes?.length ?? 0) > 0) {
      // 집계(일반건물·일괄·다건) — 카드마다 echo 가 따로다. 증여자·본인 신축분은 카드별로 밝히고, 나머지는 남은 금액으로 둔다.
      for (const { label, echo } of aggDonor) {
        const method = echo.burdenedGift?.method === "appraisal" ? "감정가액" : "환산취득가액";
        penaltyParts.push(`§114조의2 증여자 신축·증축 ${method} 가산세 ${echo.penalty!.toLocaleString("ko-KR")} [${label}] — ${donorBuiltPenaltyView(echo)!.formulaLines.join(" · ")}`);
      }
      for (const { label, echo } of result.selfBuiltPenaltyEchoes ?? []) {
        const method = echo.method === "appraisal" ? "감정가액" : "환산취득가액";
        penaltyParts.push(`§114조의2 본인 신축 건물 ${method} 가산세 ${echo.penalty.toLocaleString("ko-KR")} [${label}] — ${selfBuiltPenaltyView(echo)!.formulaLines.join(" · ")}`);
      }
      const rest =
        section114_2Penalty -
        aggDonor.reduce((sum, { echo }) => sum + (echo.penalty ?? 0), 0) -
        (result.selfBuiltPenaltyEchoes ?? []).reduce((sum, { echo }) => sum + echo.penalty, 0);
      if (rest > 0) penaltyParts.push(`§114조의2 ${penaltyMethod} 가산세 ${rest.toLocaleString("ko-KR")}`);
    } else if (donorView?.applied) {
      penaltyParts.push(`§114조의2 증여자 신축·증축 ${penaltyMethod} 가산세 ${section114_2Penalty.toLocaleString("ko-KR")} — ${donorView.formulaLines.join(" · ")}`);
    } else if (selfEchoes.length > 0) {
      penaltyParts.push(`§114조의2 본인 신축 건물 ${penaltyMethod} 가산세 ${section114_2Penalty.toLocaleString("ko-KR")} — ${selfBuiltPenaltyView(selfEchoes[0].echo)!.formulaLines.join(" · ")}`);
    } else penaltyParts.push(
      result.penaltyBase > 0
        ? `§114조의2 ${penaltyMethod} 가산세 ${section114_2Penalty.toLocaleString("ko-KR")} (= ${result.penaltyBase.toLocaleString("ko-KR")} × 5%)`
        : `§114조의2 ${penaltyMethod} 가산세 ${section114_2Penalty.toLocaleString("ko-KR")}`,
    );
  }
  if (statutoryPenalty > 0) {
    penaltyParts.push(
      `신고불성실·납부지연 가산세 ${statutoryPenalty.toLocaleString("ko-KR")} (국세기본법 §47의2·§47의3·§47의4)`,
    );
  }
  items.set("penaltyTax", {
    label: "가산세액",
    value: totalPenalty,
    formula:
      penaltyParts.length > 0 ? penaltyParts.join(" + ") : "가산세 없음",
    // §47은 「가산세 **부과**」 총칙, §48은 「가산세 **감면** 등」이라 산정 근거가 아니다.
    // 엔진이 실제로 적용하는 조문은 §47의2(무신고)·§47의3(과소신고)·§47의4(납부지연)이고,
    // §92③3호도 「§47의2부터 §47의4까지」라고 지목한다 (결과탭 코드리뷰 #029).
    legalBasis: penaltyLegalBasis(section114_2Penalty, statutoryPenalty),
    perAsset: isAggregate
      ? buildPerAssetWithFormula(
          properties,
          (p) => p.penaltyTax + p.filingDelayedPenaltyTax,
          buildPenaltyFormula,
        )
      : undefined,
  });

  items.set("totalDeterminedTax", {
    label: "총결정세액",
    value: result.determinedTax + totalPenalty,
    formula: `결정세액 ${result.determinedTax.toLocaleString("ko-KR")} + 가산세액 ${totalPenalty.toLocaleString("ko-KR")} = ${(result.determinedTax + totalPenalty).toLocaleString("ko-KR")}`,
    // §92③3호 — 「결정세액에 §114의2, §115 및 「국세기본법」 §47의2부터 §47의4까지에 따른
    // 가산세를 더하여 계산」. 같은 화면 신고서 양식이 이미 그렇게 설명하고 있다(#028).
    legalBasis: "소득세법 §92③3호",
  });

  // ── 7단계: 부가세·지방세 ───────────────────────────────────
  // 집계 모드의 농특세는 엔진 2-pass 산정 합계가 정본 — 어댑터가 단건 detail을 안 담아 종전엔 0이었다.
  const aggRuralSurtax = isAggregate ? aggregate!.aggregated.ruralSurtax ?? 0 : undefined;
  buildSurtaxAndLocalTaxItems(items, result, totalPenalty, aggRuralSurtax);

  // ── 재개발 3분할 overrides (단건·환산 모드, isAggregate와 mutually exclusive) ──
  // result.redevelopmentDetail 존재 시 1단계 양도차익 산정 그룹 항목에 perAsset[] 3분할 부착.
  // 합계값은 기존 단건 합계 그대로 유지 → 32-항목 합계 anchor 회귀 0.
  if (!isAggregate && result.redevelopmentDetail) {
    // subject·settlementDirection 도출(R-5 right+receive 분기 라벨) — 합산 명세서 재개발 자산 행과 같은 규칙(`redevLabelContext`).
    const { subject: redevSubject, settlementDirection: redevSettlementDir } = redevLabelContext(primary);
    // 이월과세 A 채택이면 `redevelopmentDetail`이 A의 분할이다 — 인가 전 분 종전 취득가액을 「증여자」로 적는다.
    const carryoverDonor = result.carryoverTaxationDetail?.adoptedScenario === "A";
    applyRedevelopmentOverrides(items, result.redevelopmentDetail, totalTransferPrice, redevSubject, redevSettlementDir, result.lthdExclusionReason, carryoverDonor, redevValuedBasisText(result), formData?.transferDate);
    // 조특법 §97의3·§97의4 특례를 적용한 재개발 결과 — 분기별 공제액(아래 자산 행)은 이미 특례가 반영된 값인데 머리 행은 일반 §166⑤ 문구뿐이었다.
    //   엔진 특례 단계(적용된 경우만 — 「미적용」·「미가산」 안내 단계는 제외)의 산식을 덧붙이고 근거에 특례 조문을 더한다.
    const special = findStepByLabel(result.steps, REDEV_RENTAL_SPECIAL_APPLIED_97_3, REDEV_RENTAL_SPECIAL_APPLIED_97_4);
    const ltItem = items.get("ltDeduction");
    if (special && ltItem) {
      const article = special.label.includes(REDEV_RENTAL_SPECIAL_APPLIED_97_3)
        ? `${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3}①`
        : `${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_4}①`;
      ltItem.formula = `${ltItem.formula} · ${article} 특례 — ${special.formula}`;
      ltItem.legalBasis = `${ltItem.legalBasis} · ${article}`;
    }
  }

}

/**
 * 세율 표시.
 *
 * ⚠️ 인자는 **`appliedRate` 하나**다 — 이미 중과를 포함한 실효세율이기 때문이다
 * (`transfer-tax-rate-calc.ts`: `baseRate + additionalRate × ratio`).
 * 종전에는 `surchargeRate`를 함께 받아 더했고, 그 결과 중과분이 **두 번** 계상됐다
 * (실측: 비사업용 토지 기본 45% + 10%p → 실효 55%인데 화면에는 65%).
 * `transfer-tax-aggregate.ts`의 `refCalculatedTax`가 같은 이유로 정정된 것과 같은 축이다.
 */
function formatRatePct(rate: number): string {
  if (rate === 0) return "0%";
  return `${(rate * 100).toFixed(1).replace(/\.0$/, "")}%`;
}

/**
 * 닫힌 산식을 쓸 수 없을 때, **왜 그런지를 엔진 echo에서 읽어** 설명한다.
 *
 * ⚠️ **원인을 추측해 적지 말 것.** 「적용 호가 둘 이상이라」로 단정하면 비교과세가
 *    전체 누진(§104⑤ 방법 A)으로 결정된 경우에 **거짓 설명**이 된다. 집계 결과는
 *    `comparedTaxApplied`로 어느 쪽이 채택됐는지 이미 알려 준다 — 그걸 읽는다
 *    (memory `feedback_aggregate_display_rederives_engine_value`).
 */
function describeAggregateCalculatedTax(
  result: TransferTaxResult,
  aggregate: AggregateMeta | undefined,
): string {
  const applied = aggregate?.aggregated.comparedTaxApplied;
  const tail = "아래 자산별 값과 「세율군별 분리 산출」을 참조하세요";
  if (applied === "general") {
    return `전체 과세표준에 누진세율을 적용한 금액입니다 — 세율군별 합계보다 커서 이 값이 채택됐습니다(§104⑤ 비교과세). ${tail}`;
  }
  if (result.appliedRate === 0) {
    // 세율군이 둘 이상 — 단일 세율이 존재하지 않는다. 「0%」로 찍지 않는다(#071).
    return `자산별 세율이 서로 달라 단일 세율로 표시할 수 없습니다 — ${tail}`;
  }
  // 세율군은 하나지만 그 안에서 적용 호가 갈린다 — 호별 산출세액의 합계다.
  return `적용 호가 둘 이상이라 단일 산식으로 표시할 수 없습니다(최고세율 ${formatRatePct(result.appliedRate)}) — 호별 산출세액의 합계입니다. ${tail}`;
}

/**
 * 산출세액 행 각주용 — 파트 이월과세 「확인 필요」 고지(카드·PDF와 같은 `splitCarryoverNotices`: 파트별 비교 단위 해석례 미확인 · §97의2②2호 판정 방식(P5) ·
 * 배우자 예외 · 판정 순서 의존). 신고서는 설계서 §6대로 채택 주석만 둔다 — 고지는 설명 매체(카드·상세명세서·PDF)에만 싣는다.
 */
function splitCarryoverNoticeNote(sd: SplitGainResult | undefined): string | undefined {
  const v = splitCarryoverView(sd);
  return v ? `확인 필요 — ${splitCarryoverNotices(v).join(" ")}` : undefined;
}

/** 산출세액 행 각주용 — 파트 이월과세 echo가 있을 때만 「장기보유특별공제 기산일」(+ 파트별 세율을 판정했으면 「세율 기산일」) 한 줄. */
function splitCarryoverNote(sd: Parameters<typeof splitCarryoverDateText>[0]): string | undefined {
  const t = splitCarryoverDateText(sd);
  if (!t) return undefined;
  const rate = splitCarryoverRateDateText(sd);
  return `이월과세(§97의2①) 장기보유특별공제 기산일: ${t}${rate ? ` · 세율 기산일: ${rate}` : ""}`;
}

/**
 * 가산세액 행 법령 배지 — **실제로 붙은 가산세**의 조문만 적는다(결과뷰 리뷰 후속 3번 · 사용자 결정 1 · 2026-11-23).
 *
 * 종전엔 모든 경로가 「소득세법 §114조의2 / 국세기본법 …」 고정이었고, 배지(`LawArticleModal`)는 첫 조문만 연다
 * (`parseLawRef` → 소득세법 §114의2). 그래서 §114조의2 가산세가 **없는** 겸용(엔진 경로에 없음)·국기법분만 있는
 * 단건·집계에서도 §114의2 본문이 열렸고, 「가산세 없음」에도 배지가 남았다.
 * 둘 다 있으면 종전처럼 함께 적는다. 둘 다 0이면 배지를 숨긴다(undefined).
 */
function penaltyLegalBasis(section114_2Penalty: number, statutoryPenalty: number): string | undefined {
  const statutory = [PENALTY.NON_FILING, PENALTY.UNDER_FILING, PENALTY.DELAYED_PAYMENT]
    .map((c, i) => (i === 0 ? c : c.replace(/^국세기본법 /, "")))
    .join("·");
  const parts = [
    ...(section114_2Penalty > 0 ? [TRANSFER.BUILDING_PENALTY] : []),
    ...(statutoryPenalty > 0 ? [statutory] : []),
  ];
  return parts.length > 0 ? parts.join(" / ") : undefined;
}
