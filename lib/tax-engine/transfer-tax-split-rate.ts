/**
 * 토지·건물 파트별 세율 + §104⑤ 미니 비교과세 (G-1) — STEP 7 산출세액 결정.
 *
 * 계획서 `docs/02-design/features/transfer-split-part-rate-shortterm.plan.md` §5.1.
 *
 * ## 문제
 * 토지와 건물의 취득일이 다른 split 자산(`splitDetail`)에서, 현행 세율 판정은 자산 단위
 * 단일 기산일(`transfer-tax-rate-calc.ts` `rateBasisAcquisitionDate` — split에서는 **건물
 * 취득일**)만 본다. 토지를 16년 보유하고 건물을 1년 전에 신축한 자산에 건물 기준 단기세율이
 * 토지분 과세표준까지 덮어(과대), 반대 방향에서는 토지 단기분에 누진을 적용한다(과소).
 *
 * ## 법령 근거
 * - 「소득세법」 제104조 제5항 — 과세기간에 §94①1호 자산을 **둘 이상 양도**한 경우
 *   ⓐ 1호: 합산 과세표준에 §55① 누진세율 / ⓑ 2호: 자산별 산출세액의 합 → **큰 것**.
 *   토지와 건물은 §94①1호가 병렬 열거하는 **각각의 자산**이다.
 * - 「소득세법」 제104조 제2항 — 보유기간은 **해당 자산의** 취득일부터 양도일까지.
 * - 「소득세법」 제103조 제2항 — 기본공제는 세액 감소가 가장 큰 자산에 배분
 *   (`allocateBasicDeduction`의 "MAX_BENEFIT" 전략과 동일 소스).
 *
 * ## 적용 범위
 * - **비주택**(상가·일반건물): 토지·건물 각자의 취득일로 파트별 세율 (G-1).
 * - **주택**: §104①2호 괄호("주택… 이에 딸린 토지로서 대통령령으로 정하는 토지를 포함한다.
 *   이하 이 항에서 같다")에 따라 **일체과세**이고, 조심 2024인3140(2024.9.3. 기각)이
 *   "토지·건물은 별개 과세대상이므로 세율도 구분"이라는 주장을 배척했다. 다만 그 일체과세의
 *   기산일은 "**주택부수토지로서의** 보유기간"이므로 토지를 **나중에** 취득했다면 토지 취득일이다
 *   ⇒ `resolveAppurtenantLandRateBasisDate`의 `max` 규칙 (G-3, 계획서 §5.4).
 *   토지를 먼저 취득한 경우 `max`는 주택 취득일을 돌려주어 **현행과 동일**하다(회귀 0).
 *
 * ## 비과세 축 (G-3)
 * 나중 취득 부수토지가 보유 2년 미만이면 영 §154① 보유요건을 못 채워 1세대1주택 비과세
 * 대상이 아니다 → `isLaterAcquiredLandExemptExcluded` + `applyLaterLandExemptExclusion`.
 * 비과세 판정 함수(`checkExemption`)는 자산 단위라 손대지 않고, **겸용주택 정본 패턴**대로
 * 12억 안분 대상에서 그 토지분을 빼는 방식으로 처리한다
 * (`transfer-tax-mixed-use-helpers.ts` `buildHousingPart` ①→②).
 */
import { calculateProgressiveTax } from "./tax-utils";
import { TRANSFER } from "./legal-codes";
import { calcTax, computeBracketBreakdown, clauseBucketKey } from "./transfer-tax-rate-calc";
import type { RateClause, WithLocalTax } from "./transfer-tax-rate-calc";
import { toLocalRates } from "./transfer-tax-rate-calc";
import type { ParsedRates } from "./transfer-tax-helpers";
import { provisoMergeId, surchargeReliefEcho } from "./transfer-tax-rate-clause";
import { resolveLandStatutoryAcquisitionDate } from "./transfer-tax-appurtenant-land";
import { buildNblPartRateInput } from "./transfer-tax-appurtenant-land";
import { hasPartialNonBusinessLand, keepsNonHousingParts, prepareSplitParts } from "./transfer-tax-split-part-seeds";
import { computePartialNblTax } from "./transfer-tax-partial-nbl-tax";
import type { ParcelPartLabel, ParcelRatePart } from "./transfer-tax-parcel-rate-parts";

export { hasPartialNonBusinessLand };
import { resolveClause5TaxDetailed, rentalLaterLandPartDetail } from "./transfer-tax-rental-housing-nbl-split";
import { allocateBasicDeductionAcrossParts } from "./transfer-tax-aggregate-helpers";
import { allocateExcessToHousing, capHouseShare } from "./long-residence-basic-deduction";
import { housingIncomeOfPart } from "./transfer-tax-split-part-seeds";
import type { MultiHouseSurchargeResult } from "./multi-house-surcharge";
import type { SplitGainResult } from "./types/transfer-split-gain.types";
import type { TransferTaxInput, CalculationStep } from "./types/transfer.types";
import type { NblSurchargeExclusionReason } from "./types/transfer-result.types";

/**
 * 부수토지 축은 `transfer-tax-appurtenant-land.ts`로 분리했다(800줄 정책).
 * **종전 import 경로를 깨지 않도록 여기서 그대로 재수출**한다
 * (memory `feedback_800line_split_export_preservation`).
 */
export {
  resolveAppurtenantLandRateBasisDate,
  resolveLandStatutoryAcquisitionDate,
  isLaterAcquiredLandExemptExcluded,
  resolveAppurtenantLandExcess,
  applyHousingLandExclusions,
  hasHousingLandExemptExclusion,
} from "./transfer-tax-appurtenant-land";
export type {
  AppurtenantLandExcess,
  HousingLandExclusionResult,
} from "./transfer-tax-appurtenant-land";

/** 파트 1건의 산출 결과 */
export interface SplitRatePart {
  /**
   * 토지(배율 내 부수토지 포함) / 건물 / 배율 초과분(비사업용 토지) /
   * 주택분(§155⑳ 특례 적용 자산 — 토지·건물을 한 파트로 보는 단건 특례 경로와 같은 단위)
   */
  kind: "land" | "building" | "non_business_land" | "housing";
  /** 다필지 필지별 세율 파트의 이름(「필지 1·3」) — 있으면 `kind`가 같은 파트가 여러 개일 수 있다 */
  label?: ParcelPartLabel;
  /** §104② 세율 보유기간 기산일 */
  basisDate: Date;
  /** 파트 양도소득금액 (양도차익 − 장기보유특별공제) */
  income: number;
  /** 배분받은 기본공제 */
  allocatedBasicDeduction: number;
  /** 그중 장기거주주택 초과분(§103① 단서) — 감면세액 산식(§90①)의 C에서 뺀다(계획서 Q-10). 있을 때만 */
  longResidenceBasic?: number;
  /** 파트 과세표준 */
  taxBase: number;
  /** 파트 산출세액 */
  calculatedTax: number;
  appliedRate: number;
  /**
   * 이 파트가 해당하는 **§104 각 호** — 다건 「호별 합산」의 그룹 키다.
   *
   * §104⑤2호 **본문**의 「자산별」은 예규가 **「제104조 각 호별로 합산한 자산」**으로 확정했다
   * (「기획재정부 재산세제과-536」 2018.6.19. · 국세청 「기준-2018-법령해석재산-0098」
   * 2018.6.21.). 자산 하나가 둘 이상의 호에 걸치면(split · 부분 비사토) **파트가 곧 합산
   * 단위**이므로, 파트가 자기 호를 들고 나와야 `aggregateByGroup`이 호별로 묶을 수 있다.
   *
   * `undefined`는 「호를 단정할 수 없음」이다 — 묶지 않는 것이 안전측이다
   * (`unifiedShortTermClause`가 그 경우 undefined를 낸다).
   */
  rateClause?: RateClause;
  /**
   * 이 파트가 **해당**하는 §104 호 **전부**(정렬) — `calcTax`가 낸 값을 그대로 싣는다.
   * `rateClause`는 §104① 후단·⑦ 후단의 **승자**라 그룹핑 키로 쓰면 「해당 호는 같은데 승자만
   * 갈린」 파트가 나뉜다(계획서 `transfer-rate-clause-candidates` E-2).
   */
  candidateClauses?: RateClause[];
  /** §104⑤2호 버킷 키 전용 단일세율 — `CalcTaxResult.bucketFlatRate`를 그대로 싣는다(Q-F1 α). */
  bucketFlatRate?: number;
  /** §104⑧ 완화 가산율 — `CalcTaxResult.surchargeReliefRate`를 그대로 싣는다. */
  surchargeReliefRate?: number;
  /**
   * 이 파트의 **세율 판정에 실제로 쓰인 입력** — 다건 호별 합산이 같은 규칙을 재현하려면 필요하다.
   *
   * 호 묶음 세액은 `calcTax(합산 과세표준, 대표 파트의 rateInput)`으로 낸다.
   * `aggregateByGroup`이 이 값을 재구성하면 **dual-truth**가 된다 — 토지 파트는
   * `buildLandRateInput`으로 §104② 기산일을 확정한 뒤 자산 단위 재적용을 무력화했고,
   * 비사업용 파트는 `nonBusinessLandAreaRatio`를 1로 되돌린 입력이기 때문이다.
   * ⇒ **만든 쪽이 그대로 실어 보낸다**(memory `feedback_ui_engine_dual_truth_avoidance`).
   */
  rateInput: TransferTaxInput;
  /** 이 파트에 붙은 중과 유형·가산율 (비사업용 토지 등) — 결과 표시용 echo */
  surchargeType?: string;
  surchargeRate?: number;
  /** 비사업용 토지 중과배제(부칙 제9270호 §14① 위기취득 또는 양도일 유예) echo */
  nblSurchargeExcluded?: boolean;
  nblSurchargeExcludedBy?: NblSurchargeExclusionReason;
  /** 비사업용 토지 + 단기세율 채택 표지 — 파트의 `calcTax` 값 그대로(신고서 ③ 1-35·1-36 표시 전용 · 세액 무영향) */
  nonBusinessLandShortTerm?: boolean;
}

export interface SplitPartRateResult {
  /** 토지 · 건물 (+ 배율 초과 비사업용 토지) — §104⑤ 후단이 각각을 별개 자산으로 본다 */
  parts: SplitRatePart[];
  /** §104⑤2호 — 자산별 산출세액의 합 */
  perAssetTotal: number;
  /** §104⑤1호 — 합산 과세표준 누진세액 */
  aggregateProgressive: number;
  chosen: "per_asset" | "aggregate";
  /** 파트 차손을 다른 파트에서 공제한 내역(「소득세법 시행령」 §167의2①) — 차손 파트가 있을 때만. `parts[].income`은 공제 후 값이다 */
  lossOffset?: SplitPartLossOffset[];
}

/** 파트 차손 통산 1행 — `scope`: `same_group` = §167의2①1호(같은 세율), `other_group` = 2호(다른 세율 안분) */
export interface SplitPartLossOffset {
  from: SplitRatePart["kind"];
  to: SplitRatePart["kind"];
  /** 필지별 파트의 이름 — 있으면 `kind` 대신 표시한다 */
  fromLabel?: ParcelPartLabel;
  toLabel?: ParcelPartLabel;
  amount: number;
  scope: "same_group" | "other_group";
}

export interface SplitPartRateContext {
  /** 자산 단위 과세표준 (STEP 6) */
  taxBase: number;
  /** 자산 단위 양도소득금액 (STEP 4.5/4.6) */
  transferIncome: number;
  /** 자산의 기본공제 합계(장기거주주택 초과분 포함) */
  basicDeduction: number;
  /** 그중 장기거주주택 초과분(§103① 단서) — 비사업용 토지와 비과세 보유요건을 채우지 못한 토지에는 배분하지 않는다(`housingIncomeOfPart`). */
  longResidenceBasic?: number;
  /** 초과분의 파트별 몫 — `partBasicDeduction`을 줄 때 함께 준다(그 안에 들어 있는 금액) */
  partLongResidenceBasic?: readonly number[];
  /** 토지·건물 분리 계산 결과 — 없으면 파트별 세율 자체가 성립하지 않는다 */
  splitDetail: SplitGainResult | undefined;
  /** 다필지 — 필지마다 세율 판정이 갈린 자산의 파트(`buildParcelRateParts`). 토지 전용이라 `splitDetail`과 함께 오지 않는다. */
  parcelRateParts?: readonly ParcelRatePart[];
  /**
   * §104⑤ 본문 — 감면세액을 뺀 세액이 더 큰 쪽으로 호출부가 정한 산출세액(`aggregate` = 1호 합산 누진 · `per_asset` = 2호 자산별 합계).
   * 없으면 감면 전 세액이 큰 쪽이다.
   */
  clauseAfterReduction?: SplitPartRateResult["chosen"];
  /** 감면 후 세액이 같아 총 납부세액으로 골랐다 — 산식 문구만 바꾼다 */
  clauseByTotalBurden?: boolean;
  /**
   * 토지·건물 분리 자산 · 다필지 단건 — 같은 감면 순위 안에서 기본공제를 먼저 받을 파트 순번(앞이 먼저, 빠진 파트는 뒤에서 단독 세율이 높은
   * 것부터). 없으면 전부 단독 세율 순이다. 같은 호의 파트는 과세표준을 합산하므로(§104⑤2호 단서) 단독 세율로는 유리한 순서가 정해지지
   * 않는다 — 호출부가 후보마다 끝까지 계산해 고른다(재일46014-1685 · 서면5팀-554).
   */
  basicPartOrder?: readonly number[];
  /** 장기거주주택 초과분이 있을 때 «그 주택의 양도소득금액»(통산 전) — 주택 파트가 받는 공제 합의 상한(`capHouseShare`) */
  longResidenceHouseCap?: number;
  /**
   * 감면이 있는 파트끼리는 감면율이 **높은** 쪽부터 기본공제를 준다. 기본은 낮은 쪽부터(부동산거래관리과-0893)인데, 조특법 §133 한도에 걸리면 반대가
   * 유리할 수 있어 호출부가 두 순서를 끝까지 계산해 고른다 — 다건 집계의 2단계 순서 후보(`sameDayReducibleRateGroups`)와 같다.
   */
  reducedTiersDescending?: boolean;
  parsedRates: ParsedRates;
  /** STEP 7이 만든 세율 판정 입력 (특칙 플래그 반영 후) */
  taxRateInput: TransferTaxInput;
  multiHouseSurchargeResult?: MultiHouseSurchargeResult;
  /**
   * 「소득세법 시행령」 §155⑳ 특례를 **적용한** 자산의 과세대상 양도소득금액(주택분 + 배율 초과 비사업용 토지분) — 다건 전용.
   *
   * 단건 §155⑳ 경로(`transfer-tax-rental-housing-step.ts`)는 토지·건물 파트별 세율을 쓰지 않는다. 자산 단위 `calcTax`이거나, 배율 초과분이 있으면
   * 주택분 + 배율 초과분 2파트(`resolveClause5Tax`)다. 다건이 `splitDetail`의 파트 양도차익·파트 장특으로 일반 split 경로를 다시 태우면
   * 12억 안분·비과세 제외 전의 양도차익이 섞인 가중치로 소득금액을 나눠 단건과 갈린다 — 값이 있으면 단건과 같은 모델로 계산한다.
   * 단건(`transfer-tax.ts`)은 이 경로에 오지 않으므로 넘기지 않는다.
   */
  rentalHousingTaxableIncome?: number;
  /**
   * 다건 신고(§104⑤ 합산) 호출 — 파트를 자산의 합산 단위로 **승패와 무관하게** 남긴다. 다건 전용.
   *
   * 다건 §104⑤ 합산은 파트가 있는 자산만 파트(호별 버킷)로 펼친다. 파트를 떼어 버리면 자산 하나로 접혀
   * 합산 단위가 금액에 따라 바뀌고, 1원 경계에서 세액이 크게 뛴다. 이 플래그가 켜지면:
   *   ① 1호(합산 누진)가 이기고 그 값이 자산 단위 세액과 같아도 파트를 남긴다 —
   *      · 배율 초과 비사업용 토지 파트가 있으면(#2214). 소득세법 §104⑤ 후단이 비사업용 토지와 그 외 토지를
   *        「제2호의 금액을 계산할 때」 별개 자산으로 본다.
   *      · 비주택 토지·건물 split이면(P3). 토지·건물은 별개 자산으로 파트별 세율을 적용한다(G-1).
   *   ② 비주택 토지·건물 split은 파트 세율이 같아도 게이트 7에서 접지 않는다 — 다건 합산 단위는 세율이 아니라
   *      해당 호 집합(Q3 `clauseBucketKey`)이고, 키가 같은 파트는 다건 버킷이 다시 합산한다.
   * 단건(`transfer-tax.ts`·finalize·§155⑳ 단건 경로)은 합산할 짝이 없어 넘기지 않는다 — 단건 산식·산식 문구는 종전 그대로다.
   * §155⑳ 나중 취득 토지(G-3) 재귀(`...ctx`)에도 그대로 전파된다 — 별도 차단하지 않는다.
   * 계획서 `docs/02-design/features/transfer-104-5-split-nonhouse-parts-in-aggregate.plan.md`.
   */
  aggregateFiling?: boolean;
  /**
   * 다건 — 차손을 파트 단위로 통산한 뒤의 파트별 양도소득금액(Q-F3a). 주면 자산 소득을 이 비율로 파트에 나눈다
   * (없으면 통산 전 파트 소득 비율). 파트 수가 다르면 쓰지 않는다.
   */
  partIncomeWeights?: number[];
  /**
   * §77·§77의2·§77의3 감면이 토지 · 건물마다 갈리는 자산의 감면 순위(`splitReductionTiers`). 주면 파트 내부 기본공제를 **순위가 낮은 파트에
   * 먼저** 준다 — 「소득세법」 §103② 「감면소득금액 외의 양도소득금액에서 먼저 공제」.
   */
  partReductionTiers?: { land: number; building: number; /** 배율 초과 비사업용 토지 — 없으면 토지와 같다 */ nonBusiness?: number };
  /**
   * 다건 — §103② 배분을 **파트 단위로** 이미 마친 결과(`splitPartBasicUnits`와 같은 순서). 주면 파트 내부 배분(세율 높은 파트부터)을
   * 건너뛰고 이 값을 쓴다. 합은 `basicDeduction`이어야 한다(Σ과세표준 불변식이 지킨다).
   * 자산 한 덩어리로 받으면 파트 사이에 다른 자산을 끼우는 순서를 고를 수 없다(계획서
   * `transfer-split-basic-deduction-units-and-order-rounding.plan.md` §1 · F-B).
   */
  partBasicDeduction?: number[];
  /**
   * 지방소득세 계산 전용(`resolveSplitAwareTax`가 채운다) — 국세가 정한 파트별 기본공제. 부분 비사업용 · §155⑳ 2파트가 읽는다
   * (토지·건물 split은 위 `partBasicDeduction`으로 받는다).
   */
  nationalPartBasic?: readonly number[];
}

/**
 * 파트별 세율 적용 여부 판정 + §104⑤ 비교과세.
 * 게이트를 하나라도 통과하지 못하면 `null` — 호출부는 기존 자산 단위 경로를 유지한다(회귀 0).
 */
export function computeSplitPartTax(ctx: SplitPartRateContext): SplitPartRateResult | null {
  return evaluateSplitPartTax(ctx).parts;
}

/**
 * `judged` — 파트별 §104② 기산일로 **세율을 실제로 판정했는가**(D1-3, 표시 전용).
 *   · 파트를 만들었거나, 판정 결과 세율이 모두 같아 자산 단위로 합친 경우(게이트 7) → `true`
 *   · 그 전 게이트(소유자 분리·세율 특칙·부담부증여·결손·불변식)로 빠진 경우 → `false` — 자산 단위 `calcTax`가
 *     건물 기산일 하나로 계산했으므로 파트의 「세율 기산일」 echo를 화면에 내면 계산과 어긋난다.
 */
const NOT_JUDGED = { parts: null, judged: false } as const;

function evaluateSplitPartTax(ctx: SplitPartRateContext): { parts: SplitPartRateResult | null; judged: boolean; share?: PartShare } {
  const { taxRateInput: input, parsedRates, taxBase, basicDeduction } = ctx;
  const prep = prepareSplitParts(ctx);
  if (!prep.ready) return prep.judged ? { parts: null, judged: true } : NOT_JUDGED;
  const { seeds, incomes, preRates } = prep;

  // ── §104⑤ 비교과세 ─────────────────────────────────────
  // §103② — 감면 파트가 있으면 감면 제외 파트부터(감면율이 갈리면 낮은 것부터), 그 안에서는 세율 높은 파트부터.
  // 다건이 파트 단위로 이미 배분했으면(`partBasicDeduction`) 그 값을 쓴다.
  const tierOf = ({ kind: k, reductionTier }: (typeof seeds)[number]) =>
    reductionTier ??
    (k === "building"
      ? ctx.partReductionTiers?.building
      : k === "housing"
        ? undefined
        : k === "non_business_land"
          ? (ctx.partReductionTiers?.nonBusiness ?? ctx.partReductionTiers?.land)
          : ctx.partReductionTiers?.land) ??
    0;
  const housing = seeds.map((s, i) => housingIncomeOfPart({ kind: s.kind, income: incomes[i] }, ctx.splitDetail));
  const longResidence = allocateExcessToHousing(
    housing.map((h, i) => ({ housing: h, rate: preRates[i].appliedRate })),
    ctx.longResidenceBasic ?? 0,
  );
  const generalBasic = basicDeduction - (ctx.longResidenceBasic ?? 0) + longResidence.left;
  const rankOf = (i: number) => {
    const k = ctx.basicPartOrder?.indexOf(i) ?? -1;
    return k < 0 ? preRates[i].appliedRate : ctx.basicPartOrder!.length - k + 1; // 지정한 파트가 세율(< 1)보다 앞이다
  };
  const allocEntries = seeds.map((s, i) => ({ idx: i, income: incomes[i] - longResidence.amounts[i], rate: rankOf(i), tier: tierOf(s) }));
  const byTier = (a: number, b: number) => (ctx.reducedTiersDescending && a > 0 && b > 0 ? b - a : a - b);
  let basicLeft = generalBasic;
  const allocation = [...new Set(allocEntries.map((e) => e.tier))].sort(byTier).flatMap((tier) => {
    const amounts = allocateBasicDeductionAcrossParts(allocEntries.filter((e) => e.tier === tier), basicLeft);
    basicLeft -= amounts.reduce((s, a) => s + a.amount, 0);
    return amounts;
  });
  const ownAllocation = seeds.map((_, i) => (allocation.find((a) => a.idx === i)?.amount ?? 0) + longResidence.amounts[i]);
  const allocated =
    ctx.partBasicDeduction?.length === seeds.length
      ? ctx.partBasicDeduction
      : ctx.longResidenceHouseCap === undefined
        ? ownAllocation
        : capHouseShare(
            ownAllocation,
            seeds.map((_, i) => ({ income: incomes[i], housing: housing[i], excess: longResidence.amounts[i] })),
            [...allocEntries].sort((a, b) => byTier(a.tier, b.tier) || b.rate - a.rate || b.income - a.income).map((e) => e.idx),
            ctx.longResidenceHouseCap,
          );
  const partExcess = ctx.partBasicDeduction?.length === seeds.length ? ctx.partLongResidenceBasic : longResidence.amounts;
  const taxBases = seeds.map((_, i) => Math.max(0, incomes[i] - allocated[i]));
  // 불변식 — 조용한 오답 방지. 배분액이 파트 소득금액을 넘지 않으므로 성립해야 한다.
  if (taxBases.reduce((s, v) => s + v, 0) !== taxBase) return NOT_JUDGED;

  const finals = seeds.map((s, i) =>
    calcTax(taxBases[i], parsedRates, s.rateInput, ctx.multiHouseSurchargeResult),
  );

  // ── §104⑤2호 **단서** — 동일 호 파트는 과세표준을 **합산**해 1회 계산한다 ────────
  // "둘 이상의 자산에 대하여 … 동일한 호의 세율이 적용되고, 그 적용세율이 둘 이상인 경우
  //  해당 자산에 대해서는 각 자산의 양도소득과세표준을 합산한 것에 대하여 … 호별 세율을 적용"
  // 파트별로 따로 계산하면 **누진공제를 파트 수만큼 중복**해 2호가 과소해진다.
  //
  // 다건 정본(`transfer-tax-aggregate-helpers.ts`)과 **같은 키 함수**를 쓴다(단일 소스).
  // ⚠️ 단서는 **2019.1.1. 이후 양도분**부터다(법률 제16104호 부칙 제2조②) — 그 전 양도의 복수 호 파트는
  //   합산하지 않고 파트마다 큰 세액을 더한다(`provisoMergeId` · β).
  //
  // 2026-08-02 **Q3**(계획서 `transfer-rate-clause-candidates.plan.md` §4 — **세액 변경**):
  //   종전에는 `rateClause`(**승자**)로 묶어 묶음이 **과세표준 크기에 따라** 달라졌다.
  //   구조가 같은 두 자산이 합쳐지기도 나뉘기도 했다(순서 의존이 아니라 **승자 의존**):
  //     ⓐ 해당 호는 **같은데** 승자가 갈려 **나뉜다**  → 274,060,000 → 289,060,000 (과소 15,000,000)
  //     ⓑ 해당 호는 **다른데** 승자가 같아 **합쳐진다** → 219,060,000 → 205,300,000 (과대 13,760,000)
  //   ⓐ는 교재 사례2(D-11)의 **파트판**이고, ⓑ는 11년 보유 건물분에 **토지 파트의 §104⑦ 후단
  //   단기 비교**가 얹혀 있던 것이다.
  //
  // ⇒ 묶음 단위는 **「해당 호 집합」**이다. §104⑤2호 단서의 효과절이 「합산한 것에 대하여
  //   … **각 해당 호별** 세율을 적용해 **큰** 산출세액」이라, 합산 대상 전원이 같은 집합이어야
  //   그 「각 해당 호별」이 정의된다. 집합이 **부분적으로만 겹쳐도 묶지 않는다** — {①2호,⑦3호}와
  //   {⑦3호}를 묶어 ①2호를 적용하면 11년 보유 자산에 단기세율이 붙는다(계획서 §7.4).
  //   Q2가 E-1ⓐ(비사토 {①8호,①2호} vs 사업용 {①2호})에서 이미 세액으로 확정한 규칙이다.
  //
  // 비사업용(8호) 파트는 자산 내부에서 **항상 단일**이라 묶일 짝이 없다 — 비사토 파트가 있으면
  // 토지 파트가 `isNonBusinessLand: false`로 강제되기 때문이다(위 seeds).
  const clauseGroups = new Map<string, number[]>();
  seeds.forEach((_, i) => {
    // 단서 시행 전(2019.1.1. 전 양도)의 복수 호 파트는 묶지 않는다 — `partClauseBasisOf`(감면 파트 호)와 같은 식.
    const k = provisoMergeId(
      clauseBucketKey(finals[i].candidateClauses, finals[i].appliedRate, i, finals[i].bucketFlatRate),
      finals[i].candidateClauses,
      input.transferDate,
      i,
      parsedRates.surchargeBasis === "local" ? "local" : "national", // SR1225-86
    );
    clauseGroups.set(k, [...(clauseGroups.get(k) ?? []), i]);
  });

  // 묶음 세액을 파트별 표시값으로 역안분한다(잔액은 마지막 파트가 흡수) —
  // `Σ 파트 세액 === perAssetTotal` 불변식을 지켜야 결과 산식이 합계와 어긋나지 않는다
  // (memory `feedback_engine_result_display_drift` · `feedback_floor_residual_absorption`).
  const partTax = new Array<number>(seeds.length).fill(0);
  let perAssetTotal = 0;
  for (const idxs of clauseGroups.values()) {
    if (idxs.length === 1) {
      partTax[idxs[0]] = finals[idxs[0]].calculatedTax;
      perAssetTotal += partTax[idxs[0]];
      continue;
    }
    const mergedBase = idxs.reduce((s, i) => s + taxBases[i], 0);
    const mergedTax = calcTax(
      mergedBase,
      parsedRates,
      seeds[idxs[0]].rateInput,
      ctx.multiHouseSurchargeResult,
    ).calculatedTax;
    let allocatedTax = 0;
    idxs.forEach((i, n) => {
      const v =
        n === idxs.length - 1
          ? mergedTax - allocatedTax
          : mergedBase === 0
            ? 0
            : Number((BigInt(mergedTax) * BigInt(taxBases[i])) / BigInt(mergedBase));
      partTax[i] = v;
      allocatedTax += v;
    });
    perAssetTotal += mergedTax;
  }

  const parts: SplitRatePart[] = seeds.map((s, i) => ({
    kind: s.kind,
    ...(s.label ? { label: s.label } : {}),
    basisDate: s.basisDate,
    income: incomes[i],
    allocatedBasicDeduction: allocated[i],
    ...(partExcess?.[i] ? { longResidenceBasic: partExcess[i] } : {}),
    taxBase: taxBases[i],
    calculatedTax: partTax[i],
    appliedRate: finals[i].appliedRate,
    // 위 `clauseKey`가 이미 쓰고 있던 값을 밖으로 내보낸다 — 다건 호별 합산의 그룹 키(P12).
    rateClause: finals[i].rateClause,
    candidateClauses: finals[i].candidateClauses,
    bucketFlatRate: finals[i].bucketFlatRate,
    rateInput: s.rateInput,
    surchargeType: finals[i].surchargeType,
    surchargeRate: finals[i].surchargeRate,
    nblSurchargeExcluded: finals[i].nblSurchargeExcluded,
    nblSurchargeExcludedBy: finals[i].nblSurchargeExcludedBy,
    nonBusinessLandShortTerm: finals[i].nonBusinessLandShortTerm,
    ...surchargeReliefEcho(finals[i]),
  }));
  const aggregateProgressive = calculateProgressiveTax(taxBase, parsedRates.brackets);

  return {
    parts: {
      parts,
      perAssetTotal,
      aggregateProgressive,
      chosen: ctx.clauseAfterReduction ?? (perAssetTotal >= aggregateProgressive ? "per_asset" : "aggregate"),
      ...(prep.lossOffset ? { lossOffset: prep.lossOffset } : {}),
    },
    judged: true,
    share: { incomes, basic: allocated },
  };
}

/** 과세표준을 파트에 나눈 결과(파트 소득 · 파트 기본공제) — 지방소득세가 국세와 같은 배분을 쓰도록 넘긴다. */
interface PartShare {
  incomes: number[];
  basic: number[];
  excess?: number[];
}

const pct = (r: number) => `${Math.round(r * 100)}%`;

const isHouseSurchargeRate = (t: ReturnType<typeof calcTax>): boolean =>
  t.rateClause
    ? t.rateClause === "104-7-1" || t.rateClause === "104-7-3"
    : t.surchargeType === "multi_house_2" || t.surchargeType === "multi_house_3plus";

/**
 * STEP 7 「산출세액」 계산 단계 조립 — 파트별 세율 경로에서는 `shortTermNote`가 파트별 내역을 싣는다.
 * (transfer-tax.ts 800줄 정책 — 산식 조립만 이관, 문자열·법령근거는 종전 그대로)
 */
export function buildCalculatedTaxStep(
  taxResult: ReturnType<typeof calcTax>,
  taxBase: number,
): CalculationStep {
  return {
    label: "산출세액",
    // SR1225-135 — 가산율은 기본세율에 더하는 값이라 「%p」로 적는다(다건 화면과 같은 표기)
    formula: `과세표준 ${taxBase.toLocaleString("ko-KR")} × 세율 ${pct(taxResult.appliedRate)}${taxResult.surchargeRate ? ` (중과 ${pct(taxResult.surchargeRate)}p 포함)` : ""}${taxResult.progressiveDeduction ? ` - 누진공제 ${taxResult.progressiveDeduction.toLocaleString("ko-KR")}` : ""}${taxResult.shortTermNote ? ` (${taxResult.shortTermNote})` : ""}`,
    amount: taxResult.calculatedTax,
    // SR1225-132 — 가산율 유무가 아니라 세율 호로 고른다: 비사업용 토지(104-1-8)는 §104①, 다주택 중과(104-7-x)만 §104⑦.
    //   파트별 세율 경로는 rateClause가 없어 중과가 붙은 파트의 종류(surchargeType)로 고른다.
    legalBasis: isHouseSurchargeRate(taxResult) ? TRANSFER.SURCHARGE : TRANSFER.TAX_RATE,
  };
}

/**
 * §155⑳ 특례 적용 자산의 산출세액 — 단건 `transfer-tax-rental-housing-step.ts`와 **같은 모델**이다.
 *
 * - 배율 초과 부수토지가 없으면(`nonBusinessLandPart` 없음) 자산 단위 `calcTax` — 단건도 파트별 세율을 쓰지 않는다.
 * - 있으면 주택분 + 배율 초과 비사업용 토지분 2파트(§104⑤ 본문 후단) — 단건과 **같은 함수**(`resolveClause5TaxDetailed`)를 부른다.
 *
 * 파트 소득금액은 엔진이 낸 echo를 읽는다: 배율 초과분 = `nonBusinessLandPart`의 양도차익 − 장특(단건 `nbl.income`과 같은 값),
 * 주택분 = 특례 적용 후 과세대상 소득금액 − 배율 초과분. 다건에서 양도차손 통산으로 자산 소득금액이 달라졌으면 두 파트를 그 비율로 나눈다
 * (일반 split 경로 `evaluateSplitPartTax`와 같은 규약 — 잔액은 마지막 파트가 흡수).
 * ※ 주택분은 「슬롯 − 배율 초과분」이다. 소득 슬롯에 비과세에서 떼어낸 나중 취득 부수토지분(`laterLandPart`)이 더해진 자산은 위 `later` 분기가 따로 처리한다.
 * ⚠️ `splitDetail`의 파트 양도차익·파트 장특(`land.longTermDeduction` 등)으로 가중치를 만들면 안 된다 — 그 값은 12억 안분 전 양도차익 기준
 *    표시용이라 특례 경로의 소득금액 슬롯과 축이 다르다.
 */
function resolveRentalHousingSplitTax(
  ctx: SplitPartRateContext,
  splitDetail: SplitGainResult,
  grossIncome: number,
  fallback: () => ReturnType<typeof calcTax>,
): ReturnType<typeof calcTax> & { splitPartDetail?: SplitPartRateResult; partRateBasisApplied?: boolean } {
  const plain = () => ({ ...fallback(), partRateBasisApplied: false });
  const nb = splitDetail.nonBusinessLandPart;
  // G-3 — 비과세에서 떼어낸 나중 취득 부수토지분(`laterLandPart`)이 슬롯에 더해져 있다. 단건 특례 경로와 **같은 함수**(`buildRentalPartRateDetail` →
  // `resolveSplitAwareTax`의 일반 split 판정)로 토지분(나중 취득 기산일) · 건물분(= 슬롯 − 토지분 − 배율 초과분) · 배율 초과분을 파트로 낸다.
  // 건물분(= 슬롯 − 토지분 − 배율 초과분)은 음수일 수 있다 — 하류 파트 세율 판정이 「소득세법 시행령」 §167의2①로 다른 파트에서 공제하고,
  // 파트 합이 0 이하이면 그 판정이 자산 단위로 후퇴한다. 다건 차손 통산 파트 행도 같은 헬퍼로 만들어 파트 소득 가중치(`partIncomeWeights`)와 순서가 맞는다.
  const laterDetail = rentalLaterLandPartDetail(splitDetail, grossIncome);
  if (laterDetail) return resolveOnce({ ...ctx, rentalHousingTaxableIncome: undefined, splitDetail: laterDetail });
  if (!nb) return plain();
  const nbGross = nb.gain - nb.longTermDeduction;
  const housingGross = grossIncome - nbGross;
  // 특례 슬롯 = 주택분 + 배율 초과분. 주택분은 음수일 수 있다(A2 건물 차손의 과세분 — 위와 같다). 슬롯·배율 초과분이 0 이하이면 자산 단위로 후퇴한다
  // (초과분 차손은 주택분에서 공제돼 주택분 세율만 남으므로 자산 단위 세액과 같다).
  if (grossIncome <= 0 || nbGross <= 0) return plain();

  // 다건 차손 통산 파트 행(`rentalExcessPartDetail` — 이내 토지 · 건물 · 배율 초과분)이 있으면 그 통산 후 파트 소득이 정본이다(주택분 = 토지 + 건물).
  const w = ctx.partIncomeWeights;
  const housingIncome =
    w?.length === 3
      ? w[0] + w[1]
      : ctx.transferIncome === grossIncome
        ? housingGross
        : Number((BigInt(ctx.transferIncome) * BigInt(housingGross)) / BigInt(grossIncome));
  const nbBasisDate = resolveLandStatutoryAcquisitionDate(ctx.taxRateInput);
  if (!nbBasisDate) return plain();

  const d = resolveClause5TaxDetailed({
    housingIncome,
    nbl: { income: ctx.transferIncome - housingIncome, rateInput: buildNblPartRateInput(ctx.taxRateInput, nbBasisDate, nb.deemedBusiness !== undefined) },
    basicDeduction: ctx.basicDeduction,
    taxBase: ctx.taxBase,
    input: ctx.taxRateInput,
    parsedRates: ctx.parsedRates,
    multiHouseSurchargeResult: ctx.multiHouseSurchargeResult,
    allocatedBasicDeduction: ctx.nationalPartBasic,
  });
  const toPart = (kind: SplitRatePart["kind"], basisDate: Date, p: typeof d.housing): SplitRatePart => ({
    kind,
    basisDate,
    income: p.income,
    allocatedBasicDeduction: p.allocatedBasicDeduction,
    taxBase: p.taxBase,
    calculatedTax: p.tax.calculatedTax,
    appliedRate: p.tax.appliedRate,
    rateClause: p.tax.rateClause,
    candidateClauses: p.tax.candidateClauses,
    bucketFlatRate: p.tax.bucketFlatRate,
    rateInput: p.rateInput,
    surchargeType: p.tax.surchargeType,
    surchargeRate: p.tax.surchargeRate,
    nblSurchargeExcluded: p.tax.nblSurchargeExcluded,
    nblSurchargeExcludedBy: p.tax.nblSurchargeExcludedBy,
    nonBusinessLandShortTerm: p.tax.nonBusinessLandShortTerm,
    ...surchargeReliefEcho(p.tax),
  });
  return {
    ...d.result,
    splitPartDetail: {
      parts: [
        toPart("housing", ctx.taxRateInput.acquisitionDate, d.housing),
        toPart("non_business_land", nbBasisDate, d.nbl),
      ],
      perAssetTotal: d.clause2,
      aggregateProgressive: d.clause1,
      chosen: d.clause1 >= d.clause2 ? "aggregate" : "per_asset",
    },
    // 주택분은 자산 단위 기산일로 세율을 정한다 — 파트별 §104② 기산일을 판정한 경우가 아니다(「세율 기산일」 표시 게이트 off, 단건 특례 경로와 같다).
    partRateBasisApplied: false,
  };
}

const PART_LABEL: Record<SplitRatePart["kind"], string> = {
  land: "토지",
  building: "건물",
  non_business_land: "배율 초과 토지(비사업용)",
  housing: "주택",
};

const partLabel = (p: Pick<SplitRatePart, "kind" | "label">) => p.label ?? PART_LABEL[p.kind];

/** 파트 차손 통산 내역 — 산출세액 단계 문구 끝에 붙인다. 파트 소득금액이 공제 후 값이라, 이 줄이 없으면 차손 파트가 소득 0으로만 보인다. */
function lossOffsetNote(d: SplitPartRateResult): string {
  if (!d.lossOffset?.length) return "";
  const rows = d.lossOffset.map((r) => `${r.fromLabel ?? PART_LABEL[r.from]} 양도차손 ${r.amount.toLocaleString("ko-KR")}을 ${r.toLabel ?? PART_LABEL[r.to]} 양도소득금액에서 공제`);
  return ` · ${rows.join(", ")}(${TRANSFER.LOSS_OFFSET})`;
}

/**
 * STEP 7 산출세액 — 파트별 세율이 성립하면 §104⑤ 비교과세 결과를, 아니면 기존 자산 단위 세액을 낸다.
 * 반환 형태는 `calcTax`와 동일해 호출부·finalize가 구분 없이 소비한다.
 */
export function resolveSplitAwareTax(ctx: SplitPartRateContext): WithLocalTax<SplitAwareTax> {
  const { partShare, ...national } = resolveOnce(ctx);
  // 지방소득세 — 파트를 나눌지 · 묶을지 · 어느 쪽(§104⑤1호 · 2호)을 채택할지까지 **전부** 지방 가산율로 다시 판정한다.
  // 국세 판정에 지방 세액만 얹으면, 국세 세율이 우연히 같아져 파트를 합친 자산에서 지방 가산율이 틀린다.
  // 과세표준은 소득세와 같은 금액이므로(지방세법 §103②) 파트에 나눈 결과는 국세 것을 쓴다.
  const parts = national.splitPartDetail?.parts;
  const share = partShare ?? (parts && { incomes: parts.map((p) => p.income), basic: parts.map((p) => p.allocatedBasicDeduction), excess: parts.map((p) => p.longResidenceBasic ?? 0) });
  // §155⑳ 2파트(주택분 · 배율 초과분)는 파트 소득을 다른 축(`rentalHousingTaxableIncome`)에서 만든다 — 기본공제 배분만 넘긴다.
  const incomeShare = share && !parts?.some((p) => p.kind === "housing") ? { partIncomeWeights: share.incomes } : {};
  const { partShare: _unused, ...local } = resolveOnce({
    ...ctx,
    parsedRates: toLocalRates(ctx.parsedRates),
    ...(share ? { ...incomeShare, partBasicDeduction: share.basic, nationalPartBasic: share.basic, partLongResidenceBasic: share.excess } : {}),
  });
  return { ...national, local };
}

type SplitAwareTax = ReturnType<typeof calcTax> & { splitPartDetail?: SplitPartRateResult; partRateBasisApplied?: boolean };

/** 한 기준(국세 또는 지방 — `parsedRates.surchargeBasis`)의 산출세액 */
function resolveOnce(ctx: SplitPartRateContext): SplitAwareTax & { partShare?: PartShare } {
  const fallback = () =>
    calcTax(ctx.taxBase, ctx.parsedRates, ctx.taxRateInput, ctx.multiHouseSurchargeResult);
  // 토지·건물 분리취득이 아니어도 **한 필지 안에서** 비사업용/그 외로 갈리면 §104⑤가 걸린다.
  if (!ctx.splitDetail && !ctx.parcelRateParts) return computePartialNblTax(ctx, fallback) ?? fallback();
  // §155⑳ 특례 적용 자산 — 단건 특례 경로와 같은 모델(파트별 세율 판정을 거치지 않는다).
  if (ctx.splitDetail && ctx.rentalHousingTaxableIncome !== undefined) {
    return resolveRentalHousingSplitTax(ctx, ctx.splitDetail, ctx.rentalHousingTaxableIncome, fallback);
  }

  const { parts, judged, share: partShare } = evaluateSplitPartTax(ctx);
  // 아래 반환은 모두 파트 판정을 거친 것이다 — 이 값 하나로 「세율 기산일」 표시 여부를 정한다(호출부가 splitDetail에 싣는다).
  if (!parts) return { ...fallback(), partRateBasisApplied: judged };

  const chosenTax = parts.chosen === "per_asset" ? parts.perAssetTotal : parts.aggregateProgressive;
  // 수용 감면의 취득 시기 요건만 갈린 필지(세율은 모두 같다) — 세액·세율 문구는 자산 단위 그대로 두고, 감면소득이 어느 필지의 것인지만 파트로 남긴다.
  if (ctx.parcelRateParts && new Set(parts.parts.map((p) => p.candidateClauses?.join("+") ?? "")).size === 1) {
    const base = fallback();
    if (base.calculatedTax === chosenTax) return { ...base, splitPartDetail: parts, partRateBasisApplied: true, partShare };
  }
  const comparedParts = ctx.parcelRateParts ? "필지별" : "토지·건물 파트별";
  const afterReductionWhy = ctx.clauseByTotalBurden ? "감면세액을 차감한 세액이 같고 총 납부세액이 적어" : "감면세액을 차감한 세액이 더 커서";
  if (parts.chosen === "aggregate") {
    const base = fallback();
    // 1호(합산 누진)가 이겼고 그 값이 기존 자산 단위 세액과 같으면 **세액은 바뀌지 않는다** —
    // 장기보유 split 자산 대부분이 여기다(파트 누진구간만 다름). 산식 문구까지 종전 그대로 둔다.
    // 단, 다건(`aggregateFiling`)에서는 파트를 합산 단위로 남긴다 — 배율 초과 비사업용 토지 파트가 있거나(8호 버킷 합산)
    // 비주택 토지·건물 split이면(토지·건물 각자 호별 합산). 버리면 아래 정정 분기(파트를 붙인다)와 금액에 따라 갈려 1원 절벽이 된다.
    if (base.calculatedTax === chosenTax) {
      const excess = parts.parts.some((p) => p.kind === "non_business_land");
      const nonHousing = keepsNonHousingParts(ctx);
      // 완화 주택 파트(§104⑧)는 원칙 가산율보다 1호가 이기기 쉽다 — 버리면 파트 호(신고서 ③ · 다건 합산 단위)가 함께 사라진다.
      const relief = parts.parts.some((p) => p.surchargeReliefRate !== undefined);
      const perParcel = ctx.parcelRateParts !== undefined;
      // 총 납부세액으로 1호를 고른 자산은 두 금액과 이유가 화면에 남아야 한다.
      const byBurden = ctx.clauseByTotalBurden === true;
      const keep = byBurden || relief || perParcel || (ctx.aggregateFiling === true && (excess || nonHousing));
      if (!keep) return { ...base, partRateBasisApplied: true, partShare };
      // 파트를 남기면 자산 breakdown의 「산출세액 (참고)」 산식 문구가 이 분기의 값(1호 합산 누진)을 설명해야 한다.
      const clause1Note =
        `${comparedParts} 세율 비교(소득세법 §104⑤): 합산 누진세액 ${chosenTax.toLocaleString("ko-KR")}이 ` +
        `자산별 합계 ${parts.perAssetTotal.toLocaleString("ko-KR")}${parts.perAssetTotal > chosenTax ? `보다 작지만 ${afterReductionWhy}` : " 이상이라"} 합산 누진세액을 산출세액으로 한다`;
      return {
        ...base,
        // 비주택은 자산 단위 문구(건물 취득일 하나로 본 단기세율 비교)가 파트 계산을 설명하지 못한다 — 파트 비교 문구로 바꾼다.
        shortTermNote: perParcel || byBurden
          ? `${clause1Note}${lossOffsetNote(parts)}`
          : excess
          ? (base.shortTermNote ?? `${clause1Note} (배율 초과 토지는 비사업용 토지로 호별 합산)`)
          : relief && !nonHousing
          ? (base.shortTermNote ?? `${clause1Note}${lossOffsetNote(parts)}`)
          : `${clause1Note} (토지·건물은 별개 자산으로 호별 합산)${lossOffsetNote(parts)}`,
        splitPartDetail: parts,
        partRateBasisApplied: true,
      };
    }
    // 기존 경로가 자산 단위 단기세율을 전체에 물려 1호보다 크게 나온 경우 — §104⑤ 위반이므로 정정.
    const { baseRate, deduction } = computeBracketBreakdown(ctx.taxBase, ctx.parsedRates.brackets);
    return {
      calculatedTax: chosenTax,
      appliedRate: baseRate,
      progressiveDeduction: deduction,
      surchargeSuspended: false,
      shortTermNote:
        `${comparedParts} 세율 비교(소득세법 §104⑤): 합산 누진세액 ${chosenTax.toLocaleString("ko-KR")}이 ` +
        `자산별 합계 ${parts.perAssetTotal.toLocaleString("ko-KR")}${parts.perAssetTotal > chosenTax ? `보다 작지만 ${afterReductionWhy} 채택` : "보다 크다"}${lossOffsetNote(parts)}`,
      splitPartDetail: parts,
      partRateBasisApplied: true,
    };
  }
  // 파트 중 하나라도 중과가 붙으면 자산 단위로도 그 사실을 노출한다 —
  // 결과 카드의 중과 표시·법령근거가 사라지지 않도록(§104①8호 비사업용 토지 등).
  const surcharged = parts.parts.find((p) => p.surchargeType !== undefined);
  return {
    calculatedTax: chosenTax,
    // 표시용 적용세율은 파트 최고세율 (누진공제는 파트별로 달라 합산 표시 불가).
    // 과세표준이 0인 파트(차손을 다른 파트에서 공제한 파트)의 세율은 적용되지 않았으므로 뺀다 — 없으면 「× 70%」처럼 쓰이지 않은 세율이 산식 머리에 선다.
    appliedRate: Math.max(...(parts.parts.some((p) => p.taxBase > 0) ? parts.parts.filter((p) => p.taxBase > 0) : parts.parts).map((p) => p.appliedRate)),
    progressiveDeduction: 0,
    surchargeSuspended: false,
    surchargeType: surcharged?.surchargeType,
    surchargeRate: surcharged?.surchargeRate,
    ...(parts.parts.some((p) => p.nblSurchargeExcluded)
      ? {
          nblSurchargeExcluded: true,
          nblSurchargeExcludedBy: parts.parts.find((p) => p.nblSurchargeExcluded)?.nblSurchargeExcludedBy,
        }
      : {}),
    shortTermNote:
      `${ctx.parcelRateParts ? "필지별" : "파트별"} 세율(소득세법 §104⑤2호): ` +
      parts.parts
        .map((p) => `${partLabel(p)} ${pct(p.appliedRate)} ${p.calculatedTax.toLocaleString("ko-KR")}`)
        .join(" + ") +
      (parts.aggregateProgressive > chosenTax
        ? ` (합산 누진세액 ${parts.aggregateProgressive.toLocaleString("ko-KR")}보다 작지만 ${afterReductionWhy} 채택)`
        : ` (합산 누진세액 ${parts.aggregateProgressive.toLocaleString("ko-KR")}과 비교한 큰 세액)`) +
      lossOffsetNote(parts),
    splitPartDetail: parts,
    partRateBasisApplied: true,
  };
}
