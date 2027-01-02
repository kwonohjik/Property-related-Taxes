/**
 * 상세명세서 3단계 — 장기보유특별공제 항목 조립
 *
 * `DetailedStatementHelpers.ts`에서 분리 (800줄 정책).
 *
 * 겸용(`mixedUseDetail`)은 주택분·비주택분(상가)·배율초과 부수토지를 부분별로 분리 표시하고,
 * 그 외 자산은 보유 기간분·거주 기간분으로 분리 표시한다. 이 파일은 `items` Map에
 * 3단계 항목만 set 하며, 계산은 엔진 step·echo 값과 `splitLtDeduction` 가공에 의존한다.
 */

import { TRANSFER_AMENDMENT_2027 } from "@/lib/tax-engine/legal-codes/transfer-amendment-2027";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import { isTable2Applied } from "@/components/calc/results/transfer/lthd-split-display";
import { table2Fallback } from "@/components/calc/results/transfer/lthd-split-display";
import { withLthdPartSteps } from "@/components/calc/results/transfer/lthd-split-display";
import { breakdownFilingCodeSource } from "@/components/calc/results/transfer/filing-form-codes";
import { resolveBreakdownLthdExclusionLabel } from "@/components/calc/results/transfer/filing-form-codes";
import { resolveLthdFilingKind } from "@/components/calc/results/transfer/filing-form-codes";
import type { LthdFilingKind } from "@/components/calc/results/transfer/filing-form-codes";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { calcLongTermRate } from "@/lib/tax-engine/transfer-tax-mixed-use-helpers";
import { mixedPartLthdRates } from "@/lib/tax-engine/transfer-tax-mixed-use-inheritance";
import { mixedPartLthdExpr } from "@/lib/tax-engine/transfer-tax-mixed-use-inheritance";
import { mixedUsageChangeLthdSplit } from "@/lib/tax-engine/transfer-tax-mixed-use-inheritance";
import { usageChangeSurchargeLthdText } from "@/components/calc/results/mixed-use/MixedUseUsageChangeRows";
import type { MixedPartLthdEcho } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { sumSplitLthdAmounts } from "@/lib/tax-engine/transfer-tax-split-display";
import { buildLthdFallbackFormulas } from "./DetailedStatementLthdFormulas";
import { LTHD_982_RESIDENCE_FORMULA } from "./DetailedStatementLthdFormulas";
import { lthdExclusionBasis } from "@/lib/tax-engine/legal-codes/transfer-lthd-exclusion";
import { lthdDeductionName } from "./DetailedStatementConfig";
import { unsold982RateText } from "@/lib/tax-engine/transfer-reductions/unsold-hybrid-p4";
import { TRANSFER_REDUCTION_ARTICLE } from "@/lib/tax-engine/legal-codes/transfer";
import {
  holdingMonthsFromDates,
  splitLtDeduction,
} from "./FilingFormTableHelpers";
import { buildLthFormula } from "./DetailedStatementFormulaBuilders";
import { lthdConversionFormulaTail, lthdConversionRowNote } from "./lthd-conversion-display";
import { buildPerAssetWithFormula } from "./DetailedStatementHelpers";
import { LTHD_TABLE2_SPLIT_TRANSFER_START } from "@/lib/tax-engine/data/lthd-table2-era";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { findTransferStep } from "@/lib/tax-engine/transfer-step-key";
import { LTHD_ANY_KEYS } from "@/lib/tax-engine/transfer-step-key";
import type { StatementItem } from "./DetailedStatementConfig";

interface LthdItemsArgs {
  result: TransferTaxResult;
  isAggregate: boolean;
  /** 다건 모드 자산별 분해 — 단건은 빈 배열 */
  properties: PerPropertyBreakdown[];
  /** 대표 자산 (asset ?? formData.assets[0]) */
  primary: AssetForm | undefined;
  /** 양도일 "YYYY-MM-DD" */
  transferDate: string;
  /** 거주 개월 (대표 자산 — 단건·합계 행용) */
  residenceMs: number;
  /**
   * 다건 모드에서 **그 양도건 자신의** 거주 개월수.
   *
   * 🔴 종전에는 `splitForAsset`이 대표 자산의 `residenceMs` 하나를 **모든 자산에** 적용했다.
   *   1번이 거주 24개월 이상 고가주택이고 2번이 토지·상가면 **거주 사실이 없는 토지에도
   *   「거주 기간분 장특」이 배정**됐고, 반대 배치에서는 실제 거주한 자산의 거주분이 0으로 눌렸다.
   *   자산별 취득일·양도일은 이미 `acqDateOf`·`transferDateOf`로 갈라 놓은 상태였다 —
   *   거주 축만 남아 있었다.
   */
  residenceMsOf: (propertyId: string) => number;
  /**
   * 다건 모드에서 **그 양도건 자신의** 취득일·양도일을 돌려주는 해석기.
   *
   * 🔴 종전에는 자산별 보유/거주분을 전부 `primary`(1번 양도건)의 취득일과 신고단위 양도일로
   *   계산했다. 같은 화면 신고서 양식은 `propertyFormMap`으로 자산별 날짜를 쓰므로 **두 카드가
   *   같은 자산의 장특 분할을 다르게 표시**했다 — 실측(2019년 취득 고가주택 + 2005년 취득 토지):
   *   토지 보유분 69,230,770(명세서) vs 88,235,295(신고서), 차이 19,004,525
   *   (결과탭 코드리뷰 #054·#093).
   */
  acqDateOf: (propertyId: string) => string;
  transferDateOf: (propertyId: string) => string;
  /** 다건·묶음 재개발 자산 행의 분기 라벨 주체·방향 — 그 양도건 자신의 폼 자산에서(`redevLabelContext`). */
  redevContextOf?: (propertyId: string) => { subject: "apt" | "right"; settlementDirection?: "pay" | "receive" };
}

/** 다건 명세서 장특 줄의 자산별 적용 표 묶음 이름 — 부표1 ⑯ 코드 종류와 1:1(`Record`라 종류가 늘면 컴파일러가 누락을 잡는다). */
const LTHD_TABLE_GROUP_LABEL: Record<LthdFilingKind, string> = {
  one_house_table2: "표2",
  general_table1: "표1",
  excluded: "적용 배제",
  rental_97_3: `${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3} 특례`,
  rental_97_4: `${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_4} 추가공제`,
  unsold_98_2: `${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_2}① 특칙(표2 보유기간별)`,
};
/** 표 밖 특례 묶음 하나뿐일 때의 근거 조문 */
const LTHD_TABLE_GROUP_BASIS: Record<string, string> = {
  [LTHD_TABLE_GROUP_LABEL.unsold_98_2]: `${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_2}① · 소득세법 §95② 표2`,
  [LTHD_TABLE_GROUP_LABEL.rental_97_3]: `${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3} · 소득세법 §95②`,
  [LTHD_TABLE_GROUP_LABEL.rental_97_4]: `${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_4} · 소득세법 §95②`,
};
/** ⑯처럼 단정하지 않는 자산(토지·건물 분리·재개발) */
const LTHD_TABLE_GROUP_UNDETERMINED = "자산 안에서 표1·표2 구분(자산별 펼침 참고)";
/** 1세대1주택 분리취득 — 토지만 §98의2①1호 공제율(건물은 표2 보유+거주) */
const LTHD_TABLE_GROUP_LAND_982 = `토지 ${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_2}① 특칙 · 건물 표2(자산별 펼침 참고)`;
/** §98의2①1호 공제율 + 배율 초과 부수토지분 표1 */
const LTHD_TABLE_GROUP_EXCESS_982 = `${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_2}① 특칙 · 배율 초과 부수토지분 표1(자산별 펼침 참고)`;

/** 공제액 0원·엔진 sub-step 없음 — 어느 표로도 계산하지 않은 결과의 보유·거주 기간분 표시 */
const noLthdNoteOf = (transferDate: string) => `${lthdDeductionName(transferDate)} 없음 (공제액 0원)`;
const noLthdFormulaOf = (transferDate: string) => `0 (${lthdDeductionName(transferDate)} 없음)`;

/** 3단계 항목(`ltDeduction` 외 부분별 행)을 `items`에 set 한다. */
export function setLongTermDeductionItems(
  items: Map<string, StatementItem>,
  args: LthdItemsArgs,
): void {
  const { result, isAggregate, properties, primary, transferDate, residenceMs, residenceMsOf, acqDateOf, transferDateOf, redevContextOf } =
    args;

  // 겸용주택은 주택분(표2 가능·보유+거주)과 비주택분(상가, 표1·보유만)이 공제율 체계가 달라
  // 단일 blended 율로 뭉뚱그리면 부정확·난해 → mixedUseDetail이 있으면 부분별로 분리 표시.
  const mu = result.mixedUseDetail;
  /**
   * 합산 자산 1건(다건 1건 · 이월과세 채무 인수 단일 자산의 묶음 카드 1장) — 그 자산의 엔진 장특 단계가 단건 명세서와 같은 산식·근거다.
   * 어댑터 결과(`aggregateToFilingResult`)에는 장특 단계가 없고 율이 「공제액 ÷ 전체 양도차익」이라, 12억 초과 고가주택은
   * 「과세대상 양도차익 × 32%」(실제 80%)처럼 틀리게, 미등기·중과는 배제 사유 없이 「× 0%」로 찍혔다(2026-12-24 조사).
   * 엔진 단계가 없는 자산(비과세·차손)은 종전 대체 산식 그대로다.
   * 재개발·재건축 자산은 제외한다 — 엔진에 전체 장특 단계가 없고 「인가전 분 장기보유공제」 같은 분기 단계만 있어, 첫 분기 산식이
   * 전체 공제액의 산식처럼 붙는다(Fable 실측: 354,240,330 행에 인가전 분 48,000,000 산식). 단건 명세서는 재개발 덮어쓰기
   * (`DetailedStatementRedevOverrides.ts`)를 따로 쓰는데 그것은 합산 경로에서 돌지 않는다(`DetailedStatementLateStages.ts` `!isAggregate`).
   */
  const onlyAsset = isAggregate && properties.length === 1 && !properties[0].redevelopmentDetail ? properties[0] : undefined;
  const lthStep = findTransferStep(onlyAsset?.steps, LTHD_ANY_KEYS) ?? findTransferStep(result.steps, LTHD_ANY_KEYS);
  const pct = (r: number | undefined) => `${((r ?? 0) * 100).toFixed(0)}%`;
  items.set("ltDeduction", {
    label: lthdDeductionName(transferDate),
    value: isAggregate
      ? properties.reduce((s, p) => s + p.longTermHoldingDeduction, 0)
      : result.longTermHoldingDeduction,
    /**
     * 🔴 합산 자산 2건 이상 — 율 하나로 쓰지 않는다. `result`의 율·step은 대표 자산 것이거나 공제액 합 ÷ 차익 합의 혼합 비율이라
     *    어느 자산의 공제율도 아니다(실측: 연간 합산 오피스텔 20% + 아파트 0% → 「× 7%」 · 함께 양도 주택 16% + 18% → 「× 17%」).
     *    자산별 율은 아래 `perAsset`(`buildLthFormula`)이 낸다. anchor `aggregate-lthd-blended-rate-label.anchor.test.ts`.
     */
    formula: isAggregate && properties.length >= 2
      ? "자산별 장기보유특별공제 합계 (공제율은 자산마다 다름 — 자산별 펼침 참고)"
      : lthStep?.formula ??
      (mu
        ? `주택분 ${mu.housingPart.longTermDeductionAmount.toLocaleString("ko-KR")} + 비주택분(상가) ${mu.commercialPart.longTermDeductionAmount.toLocaleString("ko-KR")}${mu.nonBusinessLandPart ? ` + 배율초과 부수토지(비사업용) ${mu.nonBusinessLandPart.longTermDeductionAmount.toLocaleString("ko-KR")}` : ""} = ${(mu.housingPart.longTermDeductionAmount + mu.commercialPart.longTermDeductionAmount + (mu.nonBusinessLandPart?.longTermDeductionAmount ?? 0)).toLocaleString("ko-KR")} (부분별 공제율 상이 — 아래 부분별 분리)`
        : result.fbLthdDetail
        ? "가업상속공제 적용분·비적용분 부분별 양도차익 × 부분별 공제율 (소득세법 §95④ 후단)"
        : `과세대상 양도차익 × ${(result.longTermHoldingRate * 100).toFixed(0)}% (보유 + 거주)`),
    legalBasis: lthStep?.legalBasis ?? "소득세법 §95②·표1·표2",
    perAsset: isAggregate
      ? buildPerAssetWithFormula(
          properties,
          (p) => p.longTermHoldingDeduction,
          (p) => `${buildLthFormula(p, p.redevelopmentDetail ? redevContextOf?.(p.propertyId) : undefined)}${lthdConversionFormulaTail(p)}`,
        )
      : undefined,
    note: isAggregate ? lthdConversionRowNote(properties) : undefined,
  });

  // 보유분/거주분 분리 — splitLtDeduction 정확 산식 사용 (§95② 표2)
  // FilingFormTable·BundledAllocationCard와 동일 정책 (DRY 핵심 로직 재사용)
  const totalHoldingMs = holdingMonthsFromDates(primary?.acquisitionDate, transferDate);
  // 표2 여부는 엔진 신호가 정본이다 — sub-step이 없을 때의 대체 판정은 `table2Fallback`(새 결과=표1 · 옛 결과=거주 ≥ 24개월).
  // 다건·묶음은 어댑터 결과(`aggregateToFilingResult`)에 표2 신호(자산별 sub-step·`lthdTable2OneHouseAxis`)가 없어 대표 자산의
  // 거주 개월수로 떨어졌다 — 표1로 공제한 묶음(⑳ B 주택 + 부수토지 등)에도 「표2 적용 (거주 ≥ 24개월)」이 붙었다.
  // 자산마다 같은 화면 신고서 자산 열 ⑯ 코드의 판정(`resolveLthdFilingKind` — 엔진 sub-step·집계 echo·§98의2·§97의3·4 echo)을
  // 그대로 쓴다(single-source). 토지·건물 분리·재개발은 한 자산 안에 표1·표2가 섞일 수 있어 ⑯처럼 단정하지 않는다.
  // 공제 0인 자산은 어느 표도 쓰지 않아 제외한다.
  const lthdAssets = isAggregate ? properties.filter((p) => p.longTermHoldingDeduction > 0) : [];
  const groupOf = (p: PerPropertyBreakdown): string => {
    const echo982 = p.unsold982Detail?.lthd982Echo;
    if (echo982?.outcome === "land_table2_holding") return LTHD_TABLE_GROUP_LAND_982;
    if (echo982?.outcome === "table2_holding" && (echo982.excessLandDeduction ?? 0) > 0) return LTHD_TABLE_GROUP_EXCESS_982;
    const kind = resolveLthdFilingKind(breakdownFilingCodeSource(p), !!(p.splitDetail || p.redevelopmentDetail));
    return kind ? LTHD_TABLE_GROUP_LABEL[kind] : LTHD_TABLE_GROUP_UNDETERMINED;
  };
  const groups = new Map<string, string[]>();
  for (const p of lthdAssets) groups.set(groupOf(p), [...(groups.get(groupOf(p)) ?? []), p.propertyLabel]);
  const onlyGroup = groups.size === 1 ? [...groups.keys()][0] : undefined;
  const aggUniform = onlyGroup === LTHD_TABLE_GROUP_LABEL.one_house_table2 || onlyGroup === LTHD_TABLE_GROUP_LABEL.general_table1;
  const aggTableMixed = groups.size > 0 && !aggUniform;
  const useTable2 =
    lthdAssets.length > 0
      ? groups.has(LTHD_TABLE_GROUP_LABEL.one_house_table2) || (aggTableMixed && lthdAssets.some((p) => isTable2Applied(withLthdPartSteps(p), false, p.lthdAppliedTable)))
      : isTable2Applied(result.steps, table2Fallback(result, residenceMs), result.lthdAppliedTable);
  const mixedTableNote = aggTableMixed
    ? `${groups.size > 1 ? "자산별 적용 표" : "적용 표"} — ${[...groups].map(([g, labels]) => `${g}: ${labels.join(", ")}`).join(" · ")}`
    : undefined;
  // 표 밖 특례 묶음 하나뿐이면 그 특례의 근거(단건 §98의2 경로와 같은 문자열) — 「표1·표2」는 두 묶음 이상·단정 불가 자산일 때만.
  const tableBasis = aggTableMixed
    ? (onlyGroup !== undefined ? LTHD_TABLE_GROUP_BASIS[onlyGroup] : undefined) ?? "소득세법 §95② 표1·표2"
    : result.lthdTable === "t3"
      ? TRANSFER_AMENDMENT_2027.LONG_HOLDING_DEDUCTION
      : useTable2 ? "소득세법 §95② 표2" : "소득세법 §95② 표1";
  const totalLth = isAggregate
    ? properties.reduce((s, p) => s + p.longTermHoldingDeduction, 0)
    : result.longTermHoldingDeduction;
  const lthSplit = splitLtDeduction(totalLth, totalHoldingMs, residenceMs, useTable2, transferDate);

  // 다건 모드 자산별 보유/거주분 (자산별 holdingMs 기준)
  // 토지·건물 분리 자산은 엔진 echo(소유 파트 보유분·거주분 합)가 정본이다 — 공제 총액을 폼값으로 다시 안분하지 않는다.
  // 재개발·재건축 자산은 분기별 보유분·거주분 합의 echo(`filingDisplay.lthd*` — `resolveLthdPartsEcho`)다.
  // 둘 다 신고서(`FilingFormTableAggregateHelpers`)가 읽는 `filingDisplay.lthd*`와 같은 값이다. echo가 없는 구 이력은 아래 종전 재안분.
  const engineEcho = (p: PerPropertyBreakdown) => {
    if (p.splitDetail) return sumSplitLthdAmounts(p.splitDetail, p.longTermHoldingDeduction);
    // 집계 echo(`resolveLthdPartsEcho`)는 재개발 분기 합·표2 sub-step·표1(보유분 전액)을 싣는다 — 신고서 합산 표가 읽는 값과 같다.
    // 종전에는 재개발만 읽어 표1 자산이 아래 재안분(거주 ≥ 24개월 추정)으로 떨어져 거주 기간분이 생겼다(계획서 D-2).
    const fd = p.filingDisplay;
    if (fd?.lthdHoldingPart === undefined && fd?.lthdResidencePart === undefined) return null;
    return { holdingAmount: fd.lthdHoldingPart ?? p.longTermHoldingDeduction, residenceAmount: fd.lthdResidencePart ?? 0 };
  };
  const splitForAsset = (p: PerPropertyBreakdown) => {
    const echo = engineEcho(p);
    if (echo) return echo;
    // 자산별 거주 개월수 — 거주 사실이 없는 자산은 0이 되어 거주분이 배정되지 않는다.
    const rms = residenceMsOf(p.propertyId);
    return splitLtDeduction(
      p.longTermHoldingDeduction,
      holdingMonthsFromDates(acqDateOf(p.propertyId), transferDateOf(p.propertyId)),
      rms,
      /**
       * 표2 판정도 **그 자산의** 거주 개월수로 fallback 한다.
       *
       * 🔴 전역 `useTable2`는 대표 자산의 거주 개월수를 fallback으로 쓴다. 그래서 1번이 토지,
       *   2번이 실제 거주한 고가주택이면 전역 판정이 표1이 되어 **거주한 자산의 거주분까지
       *   0으로 눌렸다**. 엔진 신호가 있으면 그것이 우선인 것은 종전과 같다.
       */
      // 그 자산 결과의 sub-step(다건 어댑터 결과의 steps에는 자산별 장특 sub-step이 없다).
      isTable2Applied(p.steps, rms >= 24, p.lthdAppliedTable),
      transferDateOf(p.propertyId),
    );
  };
  /**
   * 합계 행 — 분리 자산(echo 있음)이 하나라도 있으면 **자산별 보유분·거주분의 합**이다(신고서 합계 열과 같은 정의).
   * 종전에는 합계 공제액을 대표 자산의 폼값으로 한 번에 안분해 자산별 행과 합계가 어긋났다. 분리 자산이 없으면 종전 그대로.
   */
  const aggLthdTotals =
    isAggregate && properties.some((p) => engineEcho(p))
      ? properties.reduce(
          (acc, p) => {
            const s = splitForAsset(p);
            return { holdingAmount: acc.holdingAmount + s.holdingAmount, residenceAmount: acc.residenceAmount + s.residenceAmount };
          },
          { holdingAmount: 0, residenceAmount: 0 },
        )
      : undefined;
  const aggSumFormula = (pick: (s: { holdingAmount: number; residenceAmount: number }) => number) =>
    `자산별 합계 — ${properties.map((p) => `${p.propertyLabel} ${pick(splitForAsset(p)).toLocaleString("ko-KR")}`).join(" + ")}`;
  // 다건 자산별 배제 사유(미등기·§104⑦ 중과 등) — ⑯ 03과 같은 판정 + 엔진 사유 echo. 적용 표 묶음(`groups`)에는 넣지 않는다
  //   (넣으면 `aggTableMixed`가 켜져 공제 자산의 표 근거가 「§95② 표1·표2」로 바뀐다). 비고 꼬리 「장특 배제 — 자산명: 사유」로 붙인다.
  const exclusionLabelOf = new Map(
    (isAggregate ? properties : []).map((p) => [p.propertyId, resolveBreakdownLthdExclusionLabel(p)] as const),
  );
  const exclusionGroups = new Map<string, string[]>();
  for (const p of properties) {
    const label = exclusionLabelOf.get(p.propertyId);
    if (label) exclusionGroups.set(label, [...(exclusionGroups.get(label) ?? []), p.propertyLabel]);
  }
  const exclusionNote =
    exclusionGroups.size > 0
      ? `장특 배제 — ${[...exclusionGroups].map(([label, names]) => `${names.join(", ")}: ${label}`).join(" · ")}`
      : undefined;
  // 공제 자산이 없고 「배제」(⑯ 03) 자산이 모두 사유를 가지면 비고는 사유만 — 단건 배제 결과처럼 사유가 먼저다.
  const excludedAssets = properties.filter(
    (p) => resolveLthdFilingKind(breakdownFilingCodeSource(p)) === "excluded",
  );
  const exclusionOnly =
    exclusionNote !== undefined && lthdAssets.length === 0 && excludedAssets.every((p) => exclusionLabelOf.get(p.propertyId));
  const perAssetSplit = (pick: (s: { holdingAmount: number; residenceAmount: number }) => number) =>
    properties.map((p) => {
      const label = exclusionLabelOf.get(p.propertyId);
      return { label: p.propertyLabel, value: pick(splitForAsset(p)), ...(label ? { formula: `0 — ${label}` } : {}) };
    });
  const ltHoldingPerAsset = isAggregate ? perAssetSplit((s) => s.holdingAmount) : undefined;
  const ltResidencePerAsset = isAggregate ? perAssetSplit((s) => s.residenceAmount) : undefined;

  // 보유분/거주분 — 엔진이 정식 emit한 sub-step의 산식 우선 (정확한 안분율·금액 노출).
  // sub-step 미발생 케이스(표1·차손 자산·겸용 합산 등)는 splitLtDeduction 가공값 fallback.
  // fallback 산식도 실제 값(연수·공제율·금액)을 인라인하고, 표1/표2 분기를 정확히 반영한다
  //   (splitLtDeduction: 표2는 거주분 직접 산정 후 보유분에 잔액 귀속, 표1은 보유분 전액·거주분 0).
  const lthHoldingStep = findTransferStep(result.steps, "lthd_holding");
  const lthResidenceStep = findTransferStep(result.steps, "lthd_residence");
  // 조특법 §98의2 특칙(표2 보유기간별 공제율 단독) — 엔진이 보유·거주 sub-step을 내지 않아 아래 fallback이 「표1」 문구로 떨어졌다.
  // 단건만 본다(다건은 자산별 합계 행 경로). 1세대1주택 표2 유지·§97의3 유지 결과는 특칙 공제율을 쓰지 않으므로 제외한다.
  // 토지에만 특칙을 쓴 1세대1주택(`land_table2_holding`)은 엔진 sub-step이 토지·건물을 나눠 적는다 — 비고·근거만 덧붙인다.
  const raw982Echo = isAggregate ? undefined : result.unsold982Detail?.lthd982Echo;
  const lthd982Echo = raw982Echo?.outcome === "table2_holding" ? raw982Echo : undefined;
  const land982 = raw982Echo?.outcome === "land_table2_holding";
  const lthd982Basis = `${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_2}① · 소득세법 §95② 표2`;
  const {
    exclusionLabel: lthdExclusionLabel,
    holdingFormula: lthHoldingTableFormula,
    residenceFormula: lthResidenceTableFormula,
  } = buildLthdFallbackFormulas({
    result, isAggregate, totalHoldingMs, residenceMs, useTable2, totalLth, lthSplit, transferDate,
    lthd982Echo,
  });
  /**
   * 공제액 0원인데 엔진 sub-step도 없으면 어느 표로 계산한 결과가 아니다(전액 비과세·양도차손·보유 3년 미만 등).
   * 이런 결과는 판정 표지(`lthdTable2OneHouseAxis`)도 없어 `table2Fallback`이 화면 거주 ≥ 24개월로 「표2」를 추정했다 —
   * 2주택 양도차손에도 「1세대1주택 … 표2」·근거 §95② 표2·표2 산식이 붙었다. 표1·표2를 단정하지 않는다(배제 사유가 있으면 그것이 먼저).
   */
  const noLthd = totalLth <= 0 && !lthHoldingStep && !lthResidenceStep && lthd982Echo === undefined && !lthdExclusionLabel;
  const lthHoldingFallbackFormula = noLthd ? noLthdFormulaOf(transferDate) : lthHoldingTableFormula;
  const lthResidenceFallbackFormula = noLthd ? noLthdFormulaOf(transferDate) : lthResidenceTableFormula;
  // 배제 사유(미등기·중과 등)로 0원인 결과도 어느 표로 계산한 것이 아니다 — 근거는 표 없이 §95②(비고가 배제 사유를 말한다).
  const exclusionBasis = result.lthdExclusionReason && lthdExclusionBasis(result.lthdExclusionReason, transferDate); // 2028.1.1. 이후 §95④
  // 합산·함께 양도 — 어댑터 결과에는 배제 사유가 없다. 배제 자산만 있는 신고는 자산별 사유의 근거를 쓴다(2028.1.1. 이후 §95④).
  const excludedBases = exclusionOnly
    ? excludedAssets.map((p) => p.lthdExclusionReason && lthdExclusionBasis(p.lthdExclusionReason, transferDateOf(p.propertyId)))
    : [];
  const aggExclusionBasis = excludedBases.length > 0 && excludedBases.every(Boolean) ? [...new Set(excludedBases)].join(" · ") : undefined;
  if (aggExclusionBasis && !lthStep) items.get("ltDeduction")!.legalBasis = aggExclusionBasis;
  const lthdPartBasis =
    aggExclusionBasis ??
    (lthdExclusionLabel && totalLth <= 0 ? (exclusionBasis ?? "소득세법 §95②") : noLthd ? "소득세법 §95②" : tableBasis);

  const holdingBaseNote = lthdExclusionLabel
    ? lthdExclusionLabel
    : mixedTableNote
      ? mixedTableNote
    : land982
      ? `토지분 ${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_2}① 특칙(표2 보유기간별 공제율) · ${raw982Echo?.buildingDeduction ? "건물분 1세대1주택 표2 적용" : "건물분 공제 없음"}`
    : lthd982Echo !== undefined
      ? `${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_2}① 특칙 — 표2 보유기간별 공제율 ${unsold982RateText(lthd982Echo)} (거주분 0)`
    : result.usageConversionDetail
      // §95⑤ — 보유분이 표2 단독이 아니라 「비주택 기간 표1 + 주택 기간 표2」다.
      ? `비주택 → 주택 용도변경 (§95⑤) — 비주택 ${result.usageConversionDetail.nonHousingYears}년 표1 ${result.usageConversionDetail.table1Pct}% + 주택 ${result.usageConversionDetail.housingYears}년 표2 ${result.usageConversionDetail.table2HoldingPct}%`
      : noLthd
        ? noLthdNoteOf(transferDate)
      // 「고가주택」·「(거주 ≥ 24개월)」은 쓰지 않는다 — 법문(§95② 단서)에 고가주택 한정이 없고, 2019.12.31. 이전 양도분은
      // 거주 요건이 없으며(영 §159의3 · 대통령령 제29242호 부칙 제3조), 2020.1.1. 이후에도 상생임대(영 §155의3①)·동일세대 통산
      // (사전-2025-법규재산-0506)으로 본인 거주 2년 미만인 표2가 있다(2026-12-24 조사 · 사용자 결정 A).
      : useTable2
        ? "1세대1주택 표2 적용"
      // 2028.1.1. 이후 — 표1은 거주율도 쓰고, 주택이 아닌 토지·건물은 §95③ 표다.
      : result.lthdTable === "t1"
        ? "표1 적용 — 2028년 양도분은 보유기간별·거주기간별 공제율 중 높은 것, 2029.1.1. 이후는 거주기간별 공제율"
      : result.lthdTable === "t3"
        ? "주택이 아닌 토지·건물 — 보유기간별 공제율(§95③), 거주기간 공제 대상 아님"
        : "표1 적용 — 거주분 0 (거주 미충족 또는 일반 자산)";
  const holdingNote = exclusionOnly ? exclusionNote : exclusionNote ? `${holdingBaseNote} · ${exclusionNote}` : holdingBaseNote;

  if (mu) {
    // 겸용 — 주택분(표1/표2 보유·거주) + 비주택분(상가, 표1 보유) 분리.
    // 신규 계산은 엔진 echo(정확값)를 쓰고, echo가 없는 과거/이력 결과는 자산 기준으로 재구성
    //   (연수=취득일→양도일, 율=calcLongTermRate, 보유/거주 금액=splitLtDeduction — 신고서 양식과 동일).
    const h = mu.housingPart;
    const c = mu.commercialPart;
    const hT2 = h.longTermDeductionTable === 2;
    const hBasis = hT2 ? "소득세법 §95② 표2" : "소득세법 §95② 표1";
    const hHoldYears = h.holdingYears ?? Math.floor(totalHoldingMs / 12);
    const hResYears = h.residenceYears ?? (hT2 ? Math.floor(residenceMs / 12) : 0);
    // 양도일이 없는 옛 결과는 2021~2027년 식으로 나눈다(`splitLtDeduction`과 같다)
    const hRateDate = toOptionalDate(transferDate) ?? LTHD_TABLE2_SPLIT_TRANSFER_START;
    const hHoldRate = h.holdingDeductionRate ?? calcLongTermRate(hHoldYears, 0, hT2, false, hRateDate, "house");
    const hResRate =
      h.residenceDeductionRate ??
      calcLongTermRate(hHoldYears, hResYears, hT2, false, hRateDate, "house") - calcLongTermRate(hHoldYears, 0, hT2, false, hRateDate, "house");
    const hSplit =
      h.holdingDeductionAmount !== undefined && h.residenceDeductionAmount !== undefined
        ? { holdingAmount: h.holdingDeductionAmount, residenceAmount: h.residenceDeductionAmount }
        : splitLtDeduction(h.longTermDeductionAmount, totalHoldingMs, residenceMs, hT2, transferDate);
    const cYears = c.holdingYears ?? Math.floor(totalHoldingMs / 12);
    // 토지·건물 공제율이 다르면 대표 연수·율(건물 기준) 한 줄로는 실제 공제액을 설명하지 못한다 —
    //   엔진 파트 echo(`partLthd`)로 토지분·건물분을 풀어 쓴다. 공제율이 같거나 echo가 없는 옛 결과는 종전 한 줄 그대로.
    const amt = (n: number) => n.toLocaleString("ko-KR");
    const years = (y: number | undefined) => (y === undefined ? "" : ` ${y}년`);
    const hRates = mixedPartLthdRates(h);
    // SR1225-136(D2-V12) — 상가에서 바꾼 부분(표1 · 거주분 없음)이 있으면 당초 주택분과 따로 적는다(결과 화면 · 계산 단계와 같은 판정)
    const chg = mixedUsageChangeLthdSplit(h);
    if (chg) {
      const { land: ol, building: ob } = chg.original;
      const { land: cl, building: cb } = chg.changed;
      const origExempt = ol.gain <= 0 && ob.gain <= 0;
      // SR1225-136(결정 14) — 바꾼 부분에만 다주택 중과가 걸리면 그 부분 장특은 배제다
      const changedHold = h.usageChangePart?.surchargeLthdExcluded
        ? `바꾼 부분 ${amt(cl.gain + cb.gain)} — ${usageChangeSurchargeLthdText(transferDate)}`
        : cl.rate === cb.rate
          ? `바꾼 부분 ${amt(cl.gain + cb.gain)} × 표1 ${pct(cl.rate)} = ${amt(cl.deduction + cb.deduction)}`
          : `바꾼 부분 토지 ${amt(cl.gain)} × 표1 ${pct(cl.rate)} = ${amt(cl.deduction)} + 건물 ${amt(cb.gain)} × 표1 ${pct(cb.rate)} = ${amt(cb.deduction)}`;
      // 당초 주택분 한 항 — 토지 · 건물 율 표기가 같으면 합쳐 적는다
      const origTerm = (rate: (t: typeof ol) => string, ded: (t: typeof ol) => number) =>
        rate(ol) === rate(ob)
          ? `당초 주택분 ${amt(ol.gain + ob.gain)} × ${rate(ol)} = ${amt(ded(ol) + ded(ob))}`
          : `당초 주택분 토지 ${amt(ol.gain)} × ${rate(ol)} = ${amt(ded(ol))} + 건물 ${amt(ob.gain)} × ${rate(ob)} = ${amt(ded(ob))}`;
      // 통칙 95-0…1로 표1이 이긴 토지는 표1이다(위 파트별 행과 같은 판정)
      // SR1225-136(D2-V18) — 연수는 파트마다(토지를 먼저 취득해 표2가 이긴 토지는 주택 부수토지로서의 보유연수 — 아래 파트별 행과 같다)
      const origApp = h.appurtenantLthd;
      const origBracket = (t: typeof ol) => {
        const landT2 = t === ol && origApp && !origApp.table1Applied;
        const hold = `${landT2 ? "주택 부수토지로서 보유" : "보유"} ${(landT2 ? origApp.houseHoldingYears : t.holdingYears) ?? hHoldYears}년`;
        return hT2 && !(t === ol && origApp?.table1Applied)
          ? `표2 [${hold} ${pct(t.holdingRate)} + 거주 ${t.residenceYears ?? hResYears}년 ${pct(t.residenceRate)}]`
          : `표1 [${hold} ${pct(t.rate)}]`;
      };
      // SR1225-136(결정 15) — 특례는 당초 주택분에만(산식은 파트 echo에서 바꾼 부분을 뺀 값으로 적는다)
      const origSpecial = chg.special
        ? `당초 주택분 토지 ${mixedPartLthdExpr(chg.originalEcho.land)} + 건물 ${mixedPartLthdExpr(chg.originalEcho.building)} (${chg.special} 특례)`
        : undefined;
      const chgBasis = hT2 ? "소득세법 §95② 표1·표2" : "소득세법 §95② 표1";
      const changedNoResidence = h.usageChangePart?.surchargeLthdExcluded ? "장기보유특별공제 배제" : "표1"; // SR1225-136(결정 14)
      items.set("ltHousingPart", {
        label: " 주택분 장특",
        value: h.longTermDeductionAmount,
        formula: `${origExempt ? "" : `${origSpecial ?? origTerm(origBracket, (t) => t.deduction)} + `}${changedHold} → ${amt(h.longTermDeductionAmount)}`,
        legalBasis: chgBasis,
      });
      items.set("ltHousingHolding", {
        label: " · 주택 보유 기간분",
        value: hSplit.holdingAmount,
        formula: `${origExempt ? "" : `${origSpecial ? `당초 주택분 보유분 ${amt(ol.holding + ob.holding)}` : origTerm((t) => `보유 ${pct(t.holdingRate)}`, (t) => t.holding)} + `}${changedHold} → ${amt(hSplit.holdingAmount)}`,
        legalBasis: chgBasis,
      });
      const origResidence = origSpecial
        ? `당초 주택분 거주분 ${amt(ol.residence + ob.residence)}` // SR1225-136(결정 15)
        : origTerm((t) => `거주 ${pct(t.residenceRate)}`, (t) => t.residence);
      items.set("ltHousingResidence", {
        label: " · 주택 거주 기간분",
        value: hSplit.residenceAmount,
        formula: origExempt
          ? `0 (당초 주택분 비과세 · 바꾼 부분은 ${changedNoResidence} — 거주기간 공제 없음)`
          : hT2
            ? `${origResidence}(거주 ${hResYears}년 · 바꾼 부분은 ${changedNoResidence} — 거주기간 공제 없음)`
            : "0 (표1 — 거주기간 공제 대상 아님)",
        legalBasis: chgBasis,
      });
    } else if (hRates) {
      const hp = { land: hRates.land.echo, building: hRates.building.echo };
      const app = h.appurtenantLthd;
      // 통칙 95-0…1로 표1이 이긴 토지는 거주분이 없고, 표2가 이긴 토지의 보유분은 「주택 부수토지로서의 보유기간」(건물 보유연수) 기준이다.
      const landT2 = hRates.land.table === 2;
      const landHoldLabel = app && !app.table1Applied ? "주택 부수토지로서 보유" : "보유";
      const landHoldYears = app && !app.table1Applied ? app.houseHoldingYears : hp.land.holdingYears;
      const any982 = hRates.land.unsold982 || hRates.building.unsold982;
      const bracket = (
        e: MixedPartLthdEcho,
        t2: boolean,
        special982: boolean,
        holdLabel: string,
        holdYears: number | undefined,
      ) =>
        special982
          ? `표2 [보유기간별${years(holdYears)} ${pct(e.longTermRate)}]`
          : t2
          ? `표2 [${holdLabel}${years(holdYears)} ${pct(e.holdingDeductionRate)} + 거주 ${e.residenceYears ?? hResYears}년 ${pct(e.residenceDeductionRate)}]`
          : `표1 [${holdLabel}${years(holdYears)} ${pct(e.longTermRate)}]`;
      const landBracket = bracket(hp.land, landT2, hRates.land.unsold982 === true, landHoldLabel, landHoldYears);
      const bldBracket = bracket(hp.building, hT2, hRates.building.unsold982 === true, "보유", hp.building.holdingYears ?? h.holdingYears);
      const ground = app
        ? ` (토지분: ${app.basis.source === "circular" ? "소득세법 기본통칙 95-0…1" : "과세관청 해석 재산세과-4375(2008.12.24.)"} — 표1 ${pct(app.table1Rate)}와 표2 ${pct(app.table2Rate)} 중 큰 공제율)`
        : "";
      const r97 = hp.land.rental97Lthd ?? hp.building.rental97Lthd;
      const partBasis =
        (any982 ? "소득세법 §95② 표2" : landT2 === hT2 ? hBasis : "소득세법 §95② 표1·표2") +
        (any982 ? ` · ${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_2}①` : "") +
        (r97 ? ` · ${r97.kind === "special" ? TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3 : TRANSFER_REDUCTION_ARTICLE.RENTAL_97_4}①` : "");
      // 조특법 §97의3·§97의4를 적용한 파트는 율이 둘(임대분·그 밖)이거나 가산율이라 한 율로 적지 않는다.
      const partFormula = (e: MixedPartLthdEcho, br: string) =>
        e.rental97Lthd ? `${mixedPartLthdExpr(e)} [일반 공제율 ${br}]` : `${amt(e.taxableGain)} × ${br} = ${amt(e.longTermDeduction)}`;
      const holdText = (e: MixedPartLthdEcho) =>
        e.rental97Lthd ? `${amt(e.holdingDeductionAmount)}(특례 공제 포함)` : `보유 ${pct(e.holdingDeductionRate)} ${amt(e.holdingDeductionAmount)}`;
      const resText = (e: MixedPartLthdEcho) =>
        `${e.rental97Lthd?.kind === "special" ? "그 밖의 양도차익 × " : ""}거주 ${pct(e.residenceDeductionRate)} ${amt(e.residenceDeductionAmount)}`;
      items.set("ltHousingPart", {
        label: " 주택분 장특",
        value: h.longTermDeductionAmount,
        formula:
          `토지분 ${partFormula(hp.land, landBracket)}` +
          ` + 건물분 ${partFormula(hp.building, bldBracket)}` +
          ` → ${amt(h.longTermDeductionAmount)}${ground}`,
        legalBasis: partBasis,
      });
      items.set("ltHousingHolding", {
        label: " · 주택 보유 기간분",
        value: hSplit.holdingAmount,
        formula:
          `토지분 ${holdText(hp.land)}` +
          ` + 건물분 ${holdText(hp.building)}` +
          ` = ${amt(hSplit.holdingAmount)}`,
        legalBasis: partBasis,
      });
      items.set("ltHousingResidence", {
        label: " · 주택 거주 기간분",
        value: hSplit.residenceAmount,
        formula: hT2
          ? `토지분 ${hRates.land.unsold982 ? LTHD_982_RESIDENCE_FORMULA : landT2 ? resText(hp.land) : "0 (표1 — 거주기간 공제 없음)"}` +
            ` + 건물분 ${resText(hp.building)}` +
            ` = ${amt(hSplit.residenceAmount)}`
          : hRates.building.unsold982 ? LTHD_982_RESIDENCE_FORMULA : "0 (표1 — 거주기간 공제 대상 아님)",
        legalBasis: partBasis,
      });
    } else {
      items.set("ltHousingPart", {
        label: " 주택분 장특",
        value: h.longTermDeductionAmount,
        formula: hT2
          ? `주택분 과세대상 양도차익 × 표2 [보유 ${hHoldYears}년 ${pct(hHoldRate)} + 거주 ${hResYears}년 ${pct(hResRate)}] = ${h.longTermDeductionAmount.toLocaleString("ko-KR")}`
          : `주택분 과세대상 양도차익 × 표1 [보유 ${hHoldYears}년 ${pct(hHoldRate)}] = ${h.longTermDeductionAmount.toLocaleString("ko-KR")}`,
        legalBasis: hBasis,
      });
      items.set("ltHousingHolding", {
        label: " · 주택 보유 기간분",
        value: hSplit.holdingAmount,
        formula: `주택분 과세대상 양도차익 × 보유 ${pct(hHoldRate)}(보유 ${hHoldYears}년) = ${hSplit.holdingAmount.toLocaleString("ko-KR")}`,
        legalBasis: hBasis,
      });
      items.set("ltHousingResidence", {
        label: " · 주택 거주 기간분",
        value: hSplit.residenceAmount,
        formula: hT2
          ? `주택분 과세대상 양도차익 × 거주 ${pct(hResRate)}(거주 ${hResYears}년) = ${hSplit.residenceAmount.toLocaleString("ko-KR")}`
          : "0 (표1 — 거주기간 공제 대상 아님)",
        legalBasis: hBasis,
      });
    }
    // 상가분도 토지·건물 보유연수가 달라 공제율이 다르면 대표 율(긴 보유연수 기준) 한 줄로는 공제액을 설명하지 못한다 — 파트별로 풀어 쓴다.
    const cRates = mixedPartLthdRates(c);
    items.set("ltCommercialPart", {
      label: " 비주택분(상가) 장특",
      value: c.longTermDeductionAmount,
      formula: cRates
        ? `토지분 ${amt(cRates.land.echo.taxableGain)} × 표1 [보유${years(cRates.land.echo.holdingYears)} ${pct(cRates.land.echo.longTermRate)}] = ${amt(cRates.land.echo.longTermDeduction)}` +
          ` + 건물분 ${amt(cRates.building.echo.taxableGain)} × 표1 [보유${years(cRates.building.echo.holdingYears)} ${pct(cRates.building.echo.longTermRate)}] = ${amt(cRates.building.echo.longTermDeduction)}` +
          ` → ${amt(c.longTermDeductionAmount)} (거주기간 공제 없음)`
        : `${c.taxedLandHoldingYears === undefined ? "상가분" : "상가 토지분"} 과세대상 양도차익 × 표1 [보유 ${c.taxedLandHoldingYears ?? cYears}년 ${pct(c.longTermDeductionRate)}] = ${c.longTermDeductionAmount.toLocaleString("ko-KR")} (거주기간 공제 없음)`,
      legalBasis: "소득세법 §95② 표1",
    });
    // 배율초과 부수토지(비사업용) — 1세대1주택 비과세 안분 대상이 아니라 전액 과세되므로
    // 그 양도차익에 표1 보유분 공제율을 적용한다(거주기간 공제 없음).
    const nbPart = mu.nonBusinessLandPart;
    if (nbPart) {
      items.set("ltNonBusinessPart", {
        label: " 비사업용 부수토지(배율·기준면적 초과) 장특",
        value: nbPart.longTermDeductionAmount,
        formula: nbPart.lthdExcluded2028
          ? `0 (비사업용 토지 — 2028.1.1. 이후 양도분은 공제 배제)`
          : `비사업용 부수토지 양도차익 ${nbPart.transferGain.toLocaleString("ko-KR")} × 표1 ${pct(nbPart.longTermDeductionRate)} = ${nbPart.longTermDeductionAmount.toLocaleString("ko-KR")} (거주기간 공제 없음)`,
        legalBasis: nbPart.lthdExcluded2028 ? "소득세법 §95 ④3호" : "소득세법 §95② 표1",
      });
    }
  } else {
    items.set("ltHoldingPart", {
      label: " 보유 기간분 장특",
      value: aggLthdTotals?.holdingAmount ?? lthHoldingStep?.amount ?? lthSplit.holdingAmount,
      formula: aggLthdTotals ? aggSumFormula((s) => s.holdingAmount) : (lthHoldingStep?.formula ?? lthHoldingFallbackFormula),
      legalBasis: land982 || lthd982Echo ? lthd982Basis : lthHoldingStep?.legalBasis ?? lthdPartBasis,
      note: holdingNote,
      perAsset: ltHoldingPerAsset,
    });
    items.set("ltResidencePart", {
      label: " 거주 기간분 장특",
      value: aggLthdTotals?.residenceAmount ?? lthResidenceStep?.amount ?? lthSplit.residenceAmount,
      formula: aggLthdTotals ? aggSumFormula((s) => s.residenceAmount) : (lthResidenceStep?.formula ?? lthResidenceFallbackFormula),
      legalBasis: land982 || lthd982Echo ? lthd982Basis : lthResidenceStep?.legalBasis ?? lthdPartBasis,
      perAsset: ltResidencePerAsset,
    });
  }
}
