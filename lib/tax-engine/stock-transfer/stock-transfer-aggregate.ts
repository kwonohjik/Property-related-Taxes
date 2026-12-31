/**
 * 주식 양도소득세 — 다자산 합산 엔진 (Layer 2 — Orchestrator on Orchestrator)
 *
 * 동일 과세기간 내 2건 이상 종목을 양도할 때 §103①(각 호별 연 250만원 **한도**)과
 * §103②(**먼저 양도한 자산부터** 배분)를 반영한다.
 * 기존 단건 엔진(`calculateStockTransferTaxInternal`)을 종목별로 재사용하며,
 * 상위에서 그룹별 기본공제 배분·합산·증권거래세 정보성 echo 합산을 수행.
 *
 * 순수 함수. DB 직접 호출 없음.
 *
 * [800줄 정책 분할 — D-1] stock-transfer-tax.ts(798줄)에서 추출.
 * 외부 import 경로는 stock-transfer-tax.ts의 re-export로 100% 보존(import 무변경).
 */

import type { StockTransferInput, StockTransferResult } from "./types/stock-transfer.types";
import type { FraudPortionSplit } from "../transfer-tax-penalty";
import { calculateStockTransferTaxInternal } from "./stock-transfer-tax";
import { floorTen } from "./stock-transfer-helpers";
import { calcStockLocalIncomeTax } from "./stock-transfer-helpers";
import { applyStockTaxRate } from "./stock-transfer-rate-calc";
import { finalizeStockTax } from "./stock-transfer-finalize";
// §111③ 정산은 **세목 중립 leaf**다 — 부동산 다건과 같은 산식을 쓴다(dual truth 방지).
import { computeSettlement } from "@/lib/tax-engine/transfer-tax-settlement";
import {
  pickFilingAxisInput,
  stripItemPenalties,
  computeFilingUnitPenalty,
  penaltyEcho,
  penaltyEraEcho,
} from "./stock-transfer-aggregate-penalty";
import { electronicFilingCreditScope } from "@/lib/tax-engine/data/electronic-filing-credit-scope";
import { stockRevisedFilingNoticeOfFiling } from "@/lib/tax-engine/data/revised-filing-notice";
import {
  sumSecuritiesTransactionTax,
  type SecuritiesTransactionTaxTotal,
} from "./securities-transaction-tax";
import { resolveStockCarryover } from "./stock-carryover";
import { withFacilityStdPrice } from "./stock-facility-std-price";
import { totalLocalBasisTax } from "./stock-local-basis";
import { resolveAggregateFamilyBusiness } from "./stock-family-business";
import { resolveSplitRateResult } from "./lot-allocation-tax";
import {
  BASIC_DEDUCTION_LIMIT,
  taxableField,
  resolveRealEstateGroupUsedSeed,
} from "./stock-transfer-aggregate-deduction";
import { calculateForeignStockTax } from "./foreign-stock";
import { computeForeignTaxCreditLimits } from "./foreign-tax-credit-limit";
// [800줄 정책] 기타자산 그룹(§103①1호) 종목 1건 처리 → stock-transfer-aggregate-other-asset.ts
import { processOtherAssetItem } from "./stock-transfer-aggregate-other-asset";
import {
  isForeignStockItem,
  smeFlag,
  toStockTransferResult,
  type AggregateStockItemInput,
} from "./foreign-stock-aggregate-adapter";

// [D-2] §104⑤ 비교과세(기타자산 그룹) → stock-transfer-aggregate-104-5.ts로 분리 (800줄 정책).
//       외부 import 경로 보존을 위해 타입은 여기서 **re-export**한다(consumer 무변경).
// [800줄 정책 2차] 단건·each_item 단축 경로 → -each-item.ts · §102② 통산 → -loss-offset.ts
import { aggregateEachItem, type CalcOneFn } from "./stock-transfer-aggregate-each-item";
import { runStockLossOffset, sumOffset } from "./stock-transfer-aggregate-loss-offset";
import { evaluateSameDayOrder } from "./stock-transfer-same-day-order";
import { withStockAggregateAmendment2027Notices } from "./stock-amendment-2027";

import {
  computeOtherAssetComparativeTax,
  sumClause168_2Deductions,
  type OtherAssetComparativeTax,
} from "./stock-transfer-aggregate-104-5";

import {
  computeMajorProgressiveGroupTax,
  type MajorProgressiveGroupTax,
} from "./stock-transfer-aggregate-major-bracket";

export type { OtherAssetComparativeTax, MajorProgressiveGroupTax };
// ============================================================
// 다자산 합산 결과 타입
// ============================================================

export interface StockTransferAggregateResult {
  /**
   * 종목별 단건 결과 배열.
   *
   * ⚠️ **`Σ items.calculatedTax ≠ totalCalculatedTax`일 수 있다** — 기타자산 2건 이상이면
   *   §104⑤ 비교과세가(`otherAssetComparativeTax`), 대주주(가목 2)) 종목이 2건 이상이면
   *   «3억원» 구간 합산 보정이(`majorProgressiveGroupTax`) 합계에 적용되기 때문이다.
   *   items는 **자산 단독 참고값**이며, 그 차이는 호별 합산의 본질이다
   *   (부동산 정본 `PerPropertyBreakdown.refCalculatedTax`와 같은 규약).
   */
  items: StockTransferResult[];
  /** 합산 양도소득금액 */
  totalTransferIncome: number;
  /**
   * 그룹별 기본공제 합계
   * - stock: §103①2호 그룹 (주식 §94①3 가·나목)
   * - real_estate_and_other_asset: §103①1호 그룹 (기타자산 §94①4)
   */
  basicDeductionByGroup: {
    stock: number;
    real_estate_and_other_asset: number;
  };
  /** 합산 과세표준 (그룹별 기본공제 1회 적용 후) */
  totalTaxBase: number;

  /**
   * 합산 산출세액.
   * 기타자산 2건 이상이면 §104⑤ 비교과세가, 대주주(가목 2)) 종목이 2건 이상이면 «3억원» 구간 합산 보정이
   * 반영되어 **`Σ items.calculatedTax`와 다를 수 있다**
   * (`otherAssetComparativeTax` · `majorProgressiveGroupTax` 참조).
   */
  totalCalculatedTax: number;

  /**
   * §102②·시행령 §167의2① 양도차손 통산 요약 — **§102① 호별로 나눈다.**
   *
   * 두 호는 서로 통산하지 못하므로(§102① 후단 「결손금은 다른 호의 소득금액과 합산하지
   * 아니한다」) 합계 1줄로 뭉개면 결과 카드가 법령 구조를 거스른다.
   *
   * 🔑 키를 `basicDeductionGroup` union에서 **유도**한다 — 그룹이 하나 늘면 이 타입과 모든
   *   조립부가 함께 빨개진다. 손으로 두 키를 적으면 union이 늘어도 침묵한다
   *   ([[feedback_satisfies_preserves_keys_annotation_kills_guard]]).
   *   `stock` = §102①2호(주식 §94①3호, 국외주식 포함) · `real_estate_and_other_asset` =
   *   §102①1호(기타자산 §94①4호).
   *
   *   `totalOffset` 이익 자산에 배분된 차손 총액
   *   `unusedLoss` 통산하지 못하고 소멸한 차손 (양도소득에 결손금 이월 없음)
   *
   * **어느 그룹도** 통산·소멸이 없으면 필드 자체가 `undefined`(종전 계약 유지).
   * 한쪽만 없으면 그 키는 `{ totalOffset: 0, unusedLoss: 0 }`이다 — 소비자는 `> 0`으로 게이팅한다.
   */
  lossOffset?: Record<
    StockTransferResult["basicDeductionGroup"],
    { totalOffset: number; unusedLoss: number }
  >;
  /**
   * §104⑤ 비교과세(기타자산 그룹) echo — 대상이 2건 미만이면 `undefined`.
   * `"aggregate"` 모드에서만 만들어진다(§103①·② 기본공제가 정상 배분되는 실제 신고 경로).
   */
  otherAssetComparativeTax?: OtherAssetComparativeTax;
  /**
   * 대주주 §104①11호 가목 2) «3억원» 구간 합산 echo — **과세기간 합계 과세표준에 1회** 적용한 보정이 생길 때만 실린다.
   * 종목 행(`items[]`)은 종목 단독 산출이라 `Σ items.calculatedTax ≠ totalCalculatedTax`일 수 있다
   * (`totalCalculatedTax`가 이 보정을 포함한다). 계획서 `stock-major-shareholder-bracket-unit.plan.md`.
   */
  majorProgressiveGroupTax?: MajorProgressiveGroupTax;
  /**
   * 영 §168② — **신고 단위** 대주주 기납부세액 차감액 합계(원). 차감이 있을 때만 실린다.
   * 종목별 내역은 `items[].clause168_2Credit` 에 있다.
   */
  totalClause168_2Deducted?: number;
  /**
   * 신고불성실가산세 — **신고 1건 단위 1회** 산정 (국세기본법 §47조의2·§47조의3).
   * 종목별 값의 합이 아니다. 종목 결과의 `underReportPenalty` 는 전부 0 이다.
   */
  totalUnderReportPenalty: number;
  /** 납부지연가산세 — 신고 1건 단위 1회 (국세기본법 §47조의4①1호) */
  totalLatePaymentPenalty: number;
  /**
   * 🔴 G-46: 신고불성실가산세 **기준금액** echo — 「과소신고납부세액등」(§47조의3①).
   *
   * 종목별 결과는 `stripItemPenalties`가 가산세를 0으로 만들어 상세 카드가 조기반환하므로,
   * 다종목 신고에서는 이 echo 가 없으면 「기준금액 × 세율」 산식이 화면에서 통째로 사라진다.
   * 사용자가 「산출세액 × 세율」로 오해하는 것을 막는 것이 base 표시의 존재 이유다.
   */
  penaltyBase?: number;
  /** 🔴 G-46: 적용 조문 echo — 가산세가 0이면 넣지 않는다 */
  penaltyRuleRef?: string;
  /** V-18: 2015.7.1. 전 양도분 가산세 시기 고지 echo(세액 불변) — 가산세가 0이거나 현행 양도일이면 넣지 않는다 */
  penaltyEraNotice?: string;
  /** 납부지연가산세 끝일을 개정 부칙이 정하지 않은 건의 확인 필요 고지 echo(`late-payment-period.ts`) */
  latePaymentPeriodNotice?: string;
  /** 🔴 G-46 · G-12: §47조의3①1호 가목·나목 분해 echo — 「부정행위로 인한 과소신고분」 입력 시 */
  fraudSplit?: FraudPortionSplit;
  /** V-21: 전자신고를 선택했으나 공제 대상이 아닐 때(확정·수정신고 · 2021-02-17 전 양도) 고지 echo — 공제가 적용되면 넣지 않는다 */
  electronicFilingCreditNotice?: string;
  /** V-14: 수정신고는 추가납부세액·가산세 감면을 계산하지 않는다는 고지 echo(세액 불변) — 수정신고가 아니면 넣지 않는다 */
  revisedFilingNotice?: string;
  /** 합산 전자신고 공제 (전체 1회) */
  electronicFilingCredit: number;
  /** 합산 최종세액 */
  /**
   * 신고 단위 결정세액 echo = 산출세액 합계 − 외국납부세액공제 − 전자신고 세액공제(가산세 전).
   * 가업상속 §18의2⑩ 비교(결정세액 기준 · 계획서 Q-6)가 읽는다.
   */
  totalDeterminedTax: number;
  totalFinalTax: number;
  /** 합산 지방소득세 */
  totalLocalIncomeTax: number;
  /**
   * 종목별 증권거래세 정보성 echo 합산 (Phase 2 — B-E1).
   * 이미 floor된 종목별 값의 단순합 — 안분·잔액흡수 비해당.
   * 비과세 종목 echo도 포함 (증권거래세는 양도세 비과세와 독립).
   * ⚠️ 현재 aggregate UI 소비자 없음(다자산 UI 미연결) — 향후 연결 시 14지점 재점검 대상.
   */
  totalSecuritiesTransactionTax: SecuritiesTransactionTaxTotal;
  /**
   * §111③ 확정신고 기납부세액 정산 — **차감이 있을 때만** 실린다.
   *
   * 결정세액(`totalFinalTax`)은 바뀌지 않는다. 이 축은 「이번에 얼마를 더 내는가/돌려받는가」다.
   * 필드를 조건부로 싣는 것은 결과 카드가 **빈 정산 행을 그리지 않게** 하기 위함이다
   * (`lossOffset`·`otherAssetComparativeTax`와 같은 규약).
   */
  settlement?: StockAggregateSettlement;
  /** 종목별 `lawChangeNotices`를 합친 것 — 같은 항목은 한 번만. 해당이 없으면 키가 없다(세액 불변). */
  lawChangeNotices?: StockTransferResult["lawChangeNotices"];
}

/** §111③ 정산 echo — 국세·지방 모두 납부/환급 양방향을 싣는다. */
export interface StockAggregateSettlement {
  preliminaryPaidTax: number;
  preliminaryPaidLocalTax: number;
  settlementAdditionalPayable: number;
  settlementRefund: number;
  settlementLocalPayable: number;
  settlementLocalRefund: number;
  settlementTotalDue: number;
}

/** 신고 단위 옵션 — 종목 배열에 실을 수 없는 「그 신고」의 속성. */
export interface StockAggregateFilingOptions {
  /** §107 예정신고 산출세액(국세). 확정신고에서만 호출부가 싣는다 */
  preliminaryPaidTax?: number;
  /** 예정신고분 지방소득세 */
  preliminaryPaidLocalTax?: number;
}

/**
 * 다자산 합산 계산 — §103①(그룹별 연 250만원 한도) + §103②(먼저 양도한 자산부터 배분)
 *
 * "aggregate" 모드:
 *   1. 각 종목 단건 계산 (realEstateGroupBasicDeductionUsed 연동)
 *   2. 그룹별 기본공제를 250만원 한도 내에서 배분
 *   3. 합산 세액은 단건 세액 합계 (그룹별 기본공제 중복 없음)
 *
 * "each_item" 모드:
 *   - 각 종목 그대로 합산 (기본공제 중복 가능 — 단건 계산 보조용)
 */
export function calculateStockTransferTaxAggregate(
  rawInputs: AggregateStockItemInput[],
  deductionMode: "each_item" | "aggregate" = "aggregate",
  filing: StockAggregateFilingOptions = {},
): StockTransferAggregateResult {
  // 회원권 기준시가 산식 — 이월과세 비교가 읽으므로 가장 앞에서 채운다(단건 입구와 같은 함수)
  const inputs = rawInputs.map((i) => (isForeignStockItem(i) ? i : withFacilityStdPrice(i)));
  /**
   * §97의2① 이월과세 — **여기가 ②3호 비교의 기준점**이다.
   *
   * ②3호가 비교하는 「양도소득 **결정세액**」은 §92의 계산 순서를 거친 **과세기간 단위**
   * 개념이라 종목 단위로 비교하면 틀린다 — 주식은 §103① 기본공제가 **그룹 단위 연 1회**라
   * 한 종목의 A/B가 **다른 종목의 세액까지** 움직이기 때문이다(계획서 §4 Q-2 · 실측 반례).
   *
   * ⚠️ `aggregateCore`는 이 resolve를 **다시 하지 않는다** — 순환을 만들지 않기 위해서다.
   *
   * 🔑 **국내(가·나목)와 국외(다목)는 같은 후보 집합에서 함께 푼다.** 둘 다 §102①2호 통산·§103①2호
   *   기본공제 250만원이 같은 그룹이라 한 종목의 A/B가 다른 쪽 세액까지 움직인다. 국외도 이월과세
   *   대상이다 — §97의2①이 「제94조제1항제1호 및 제3호에 따른 자산」을 목 구분 없이 가리키고,
   *   `ForeignStockInput.acquisitionCause`로 선언한다(`foreign-stock-carryover.ts`). 종전에는 이 자리에
   *   「국외주식은 이월과세 대상이 아니다」라는 단정이 있었고 국내만 resolve에 넘겼다.
   *   배열 순서는 resolve가 유지한다 — §103②(양도일 순) 배분이 어긋나지 않는다.
   */
  const run = (list: AggregateStockItemInput[]): StockTransferAggregateResult => {
    const resolved = resolveStockCarryover<AggregateStockItemInput>(
      list,
      // ⚠️ 이월과세 ②3호 비교용 재계산에는 정산을 넣지 않는다 — 비교 대상은 「결정세액」이고
      //    §111③ 정산은 그 뒤 「납부할 세액」 축이다. 넣으면 비교 기준이 기납부액에 흔들린다.
      (l) => aggregateCore(l, deductionMode).totalFinalTax,
      (i) =>
        isForeignStockItem(i)
          ? calculateForeignStockTax(i).transferGain
          : calculateStockTransferTaxInternal(i).transferIncome,
    );
    return aggregateCore(resolved, deductionMode, filing);
  };
  // §97의2④ 가업상속공제 종목 — 의제 취득가액을 이월과세 해소 앞에서 확정하고 §18의2⑩은 신고 단위로 비교한다.
  return withStockAggregateAmendment2027Notices(inputs, resolveAggregateFamilyBusiness(inputs, run));
}

/**
 * 합산 계산 — 이월과세 A/B가 **이미 확정된** 입력을 받는다.
 * 같은 날 양도한 종목 사이의 §103② 순서는 신고 세액으로 고른다(`evaluateSameDayOrder` — 재일46014-1685 준용).
 */
function aggregateCore(
  inputs: AggregateStockItemInput[],
  deductionMode: "each_item" | "aggregate",
  filing: StockAggregateFilingOptions = {},
): StockTransferAggregateResult {
  if (deductionMode === "each_item" || inputs.length === 1) return aggregateInOrder(inputs, deductionMode, filing);
  return evaluateSameDayOrder(
    inputs,
    (order) => aggregateInOrder(inputs, deductionMode, filing, order),
    resolveRealEstateGroupUsedSeed(inputs),
  );
}

/** 합산 계산 본체 — §103② 순회 순서(`allocationOrder`)를 받는다. 없으면 양도일 → 입력 순서. */
function aggregateInOrder(
  inputs: AggregateStockItemInput[],
  deductionMode: "each_item" | "aggregate",
  filing: StockAggregateFilingOptions = {},
  allocationOrderOverride?: number[],
): StockTransferAggregateResult {
  /** §103①1호 기소진액 — 신고 단위 선언값(leaf 주석 참조, 리뷰 #16). */
  const realEstateGroupUsedSeed = resolveRealEstateGroupUsedSeed(inputs);

  /** 종목 1건 단건 계산 — 국내·국외 엔진을 갈라 부르고 결과 타입을 하나로 맞춘다. */
  const calcOne: CalcOneFn = (
    input: AggregateStockItemInput,
    over: Partial<StockTransferInput> = {},
  ): StockTransferResult =>
    isForeignStockItem(input)
      ? toStockTransferResult(input, calculateForeignStockTax(input))
      : calculateStockTransferTaxInternal({ ...input, ...over });

  // 단건·each_item 단축 경로 — 손익통산·기본공제 배분·§104⑤ 를 모두 건너뛴다.
  if (deductionMode === "each_item" || inputs.length === 1) {
    return aggregateEachItem(inputs, calcOne);
  }

  // "aggregate" 모드 — §103① 그룹별 기본공제 1회 **한도** + §103② 배분 **순서**
  const {
    rawItems,
    stockIdx,
    stockOffset,
    otherAssetOffset,
    offsetIncome,
    lossOffsetEcho,
    rateKeys,
  } = runStockLossOffset(inputs, calcOne);

  // STEP 2: 그룹별 소득금액 합산 — **통산 후** 기준(§92② 순서)
  const stockGroupIncome = stockIdx.reduce((s, i) => s + offsetIncome[i], 0);

  // `offsetLossesCore`가 비과세 행의 소득을 0으로 돌려주지만(`incomeAfterOffset`), 그것이
  // 「비과세 자산이 그룹 합계에 기여하지 않는다」를 보장하지는 않으므로 여기서도 명시 배제한다
  // (리뷰 #1). 2026-09-12부터 기타자산도 통산을 타므로 `offsetIncome`은 양쪽 다 통산 후 값이다.
  const otherAssetGroupIncome = rawItems
    .map((r, i) => ({ r, i }))
    .filter((x) => x.r.basicDeductionGroup === "real_estate_and_other_asset" && !x.r.isExempt)
    .reduce((s, x) => s + offsetIncome[x.i], 0);

  const stockBasicDeduction = Math.min(Math.max(0, stockGroupIncome), BASIC_DEDUCTION_LIMIT);
  // §103①1호 잔여 한도 = 250만 − 기소진액(리뷰 #16). 표시값과 배분 결과가 같은 한도를 봐야
  // `Σ 종목 기본공제 = basicDeductionByGroup` 항등식이 유지된다.
  const otherAssetBasicDeduction = Math.min(
    Math.max(0, otherAssetGroupIncome),
    Math.max(0, BASIC_DEDUCTION_LIMIT - realEstateGroupUsedSeed),
  );

  // STEP 3: 종목별 기본공제 순차 배분 후 재계산
  //
  // **한도**는 §103①(각 호별 연 250만원)이고, **배분 순서**는 §103②다.
  //   §103② 「… 해당 과세기간에 **먼저 양도한 자산**의 양도소득금액에서부터 순서대로 공제한다」
  //   별지 제84호서식 작성요령 7번도 「해당 연도 중 **먼저 양도하는 자산**의 양도소득금액에서부터
  //   차례대로 공제」로 같은 말을 한다.
  //
  // 🔴 2026-08-12 정정 — 종전에는 **입력 순서**로 배분했다. 같은 사실관계인데 종목을 입력한
  //   순서만 바꾸면 세액이 달라졌다(실측: 20% 종목 2월 + 30% 종목 11월 → 4,250,000 vs 4,500,000,
  //   **250,000 차이**). 세율이 다른 종목이 섞이면 어느 쪽이 공제를 받느냐가 세액을 바꾼다.
  //
  // ⚠️ 동일 양도일의 우선순위는 법문·서식에 없다 — 재일46014-1685를 준용해 **신고 세액이 가장 낮은 순서**를
  //    호출자(`aggregateCore` → `evaluateSameDayOrder`)가 골라 `allocationOrderOverride`로 넘긴다.
  // ⚠️ §103② 전단의 「감면소득금액 외의 양도소득금액에서 먼저 공제」는 **주식에 해당 사항이
  //    없다** — 조특법 「양도소득세의 감면」 조문(§43·§69·§70·§77·§85·§97·§99)이 전부
  //    부동산·토지·주택이고, 주식 특례(조특법 §14①·§13)는 감면이 아니라 **양도소득 불산입**이다.
  //
  // 주식 그룹(§103①2호):
  //   - 엔진 내부 calcBasicDeduction은 "stock" 그룹에 **항상** min(income, 250만)을 적용해
  //     잔여 한도를 모른다 → 정확한 잔여액(deductThis)으로 결과를 패치한다.
  // 기타자산 그룹(§103①1호):
  //   - realEstateGroupBasicDeductionUsed로 직접 제어 가능

  let stockUsed = 0;                                // 주식 그룹 기본공제 누적 사용량
  let otherAssetUsed = realEstateGroupUsedSeed;     // 기타자산 그룹 — **기소진액에서 시작**(리뷰 #16)

  /**
   * §103② 배분 순회 순서 — **양도일 오름차순**, 같은 날은 호출자가 고른 순서(없으면 입력 순서).
   * 결과 배열은 **입력 순서를 유지**한다(결과뷰·신고서식이 입력 순서를 전제한다) —
   * 순회 순서와 출력 순서를 분리하는 것이 이 두 줄의 목적이다.
   */
  const allocationOrder =
    allocationOrderOverride ??
    inputs
      .map((input, i) => ({ i, t: input.transferDate.getTime() }))
      .sort((a, b) => a.t - b.t || a.i - b.i)
      .map((x) => x.i);

  const processedByIndex = new Array<StockTransferResult>(inputs.length);
  // 종목별 «가목 2) 대주주 누진표를 탄 과세표준» — 세액을 낸 코드(`rateResult.majorProgressiveBase`)가 알려준 값.
  const majorProgressiveBases = new Array<number>(inputs.length).fill(0);
  // 종목별 **절사 전** 산출세액 — 군 합계를 한 번만 절사하기 위한 입력(계획서 V-8).
  const rawCalculatedTaxes = new Array<number>(inputs.length).fill(0);
  const processItem = (i: number): StockTransferResult => {
    const input = inputs[i];
    const r = rawItems[i];
    if (r.isExempt) return r;

    // 통산 후 양도소득금액 — **두 그룹 모두** STEP 1.5의 그룹별 코어를 거친 값이다.
    const income = offsetIncome[i];

    if (r.basicDeductionGroup === "stock") {
      // 이 종목에서 실제 적용할 기본공제
      const remaining = Math.max(0, BASIC_DEDUCTION_LIMIT - stockUsed);
      const deductThis = Math.min(Math.max(0, income), remaining);
      stockUsed += deductThis;

      // 2026-07-29 정정(#591 감사 R7 — **세액 변경**): 종전에는 `deductThis > 0`이면 무조건
      // 엔진 전량 재계산으로 보냈는데, 순수 엔진 `calcBasicDeduction`은 주식 그룹에 **항상**
      // `min(income, 2,500,000)`을 적용한다. 그래서 앞 종목이 한도를 일부만 쓴 경우
      // 뒤 종목이 **250만원 전액을 다시 공제**받아 그룹 한도(§103①2호)를 넘겼다.
      //   실측: 종목A가 1,000,000 사용 → 종목B가 잔여 1,500,000이 아니라 2,500,000 공제
      //        → 그룹 합계 3,500,000 (한도 초과) → 과세표준·산출세액 과소.
      //
      // 0/전액 두 갈래를 없애고 **항상 정확한 잔여액(deductThis)으로 패치**한다.
      // (전액 케이스는 deductThis == min(income, 250만)이라 종전 엔진 경로와 결과가 같다.)
      const taxBaseAfterDeduction = Math.floor(Math.max(0, income - deductThis));
      //
      // 🔴 2026-08-28 정정(리뷰 #5 — **세액 변경**) — 종전에는 무조건 `applyStockTaxRate`를 불러
      //   **split(lot) 축을 통째로 버렸다**. `calcSplitModeTax`의 호출부가 단건 엔진 한 곳뿐이라
      //   (전수 grep) lot 단기·장기가 섞인 종목이 다종목 신고에서는 폼 전역 취득일 하나로
      //   판정됐다 — `r.isShortTermHolding`은 lot 이 아니라 `input.acquisitionDate` 기반이다.
      //   ⇒ **종목을 하나 더 신고했다는 이유만으로 세액이 달라졌다**
      //     (실측: 단건 204,312,500 vs 다종목 184,375,000 = 19,937,500 과소.
      //      역방향은 lot 전량 장기 + 폼 전역 단기에서 52,881,250 과대).
      //   `lotMatchingDetail`과 「단기·장기 세율 상이」 warning 은 그대로 남아 있어
      //   화면은 혼합인데 세액만 단일이었다.
      //
      // 법령: 소득세법 §104①11호 가목 1)(중소기업 외 대주주 1년 미만 30%)·가목 2)(20/25% 누진).
      //   §103②은 기본공제 배분 규정일 뿐 세율 구조를 바꿀 근거가 아니다.
      //
      // ⚠️ 비과세 종목은 위에서 조기 반환하므로 여기 `r.isExempt`는 항상 false 다.
      const rateResult = r.lotMatchingDetail
        ? resolveSplitRateResult(
            taxBaseAfterDeduction,
            r.lotMatchingDetail,
            r.taxCategory,
            smeFlag(input),
            r.preDeemedLotsDetail?.clause1?.settlement,
          ).rate
        : applyStockTaxRate(
            taxBaseAfterDeduction,
            r.taxCategory,
            smeFlag(input),
            r.isShortTermHolding,
            input.transferDate,
            r.isExempt, // 비과세 분기 산식 echo
          );
      const newCalculatedTax = floorTen(rateResult.calculatedTax);
      majorProgressiveBases[i] = rateResult.majorProgressiveBase ?? 0;
      rawCalculatedTaxes[i] = rateResult.calculatedTax;

      // 🔑 **국외주식은 여기서 `finalizeStockTax`를 타지 않는다.** 다만 이유가 종전 주석과
      //   다르다 — 「국외는 가산세가 없어서」가 **아니다**.
      //
      //   ⚠️ 종전 주석은 「`ForeignStockInput`에 신고축 필드가 없고 단건 엔진도 가산세를
      //      계산하지 않으므로 0을 유지해 단건과 일치시킨다」였다. **둘 다 지금은 거짓이다**:
      //      `ForeignStockInput`은 `filingViolation`·`isFraudulent` 등을 갖고,
      //      `calculateForeignStockTax`(`foreign-stock.ts` STEP 11.5)는 가산세를 계산한다.
      //
      //   지금 0인 진짜 이유는 **가산세가 신고 1건 단위 1회**이기 때문이다(국세기본법
      //   §47조의2~4는 「과세표준 신고」 단위로 걸린다). 종목별로 매기면 신고 단위 base 를
      //   만들 수 없으므로, 국내 종목도 마지막에 `stripItemPenalties`가 0으로 걷어낸다.
      //   실제 가산세는 `computeFilingUnitPenalty(determinedTotal, …)`가 합계에 1회 매기며,
      //   그 base 에는 **국외 소득분도 들어간다**(anchor PU-1·FP-2-2).
      //   외국납부세액공제는 C를 알아야 하므로 STEP 3.5에서 일괄 반영한다.
      if (isForeignStockItem(input)) {
        return {
          ...r,
          transferIncome: income,
          basicDeduction: deductThis,
          taxBase: taxBaseAfterDeduction,
          appliedRate: rateResult.appliedRate,
          progressiveDeduction: rateResult.progressiveDeduction,
          calculatedTax: newCalculatedTax,
          underReportPenalty: 0,
          latePaymentPenalty: 0,
          electronicFilingCredit: 0,
          // STEP 3.5에서 외국납부세액공제를 반영해 다시 쓴다.
          finalTax: newCalculatedTax,
          localIncomeTax: floorTen(newCalculatedTax * 0.1),
          ...lossOffsetEcho(i),
        };
      }

      const newFinalize = finalizeStockTax(newCalculatedTax, input);
      return {
        ...r,
        // 통산 후 값으로 갈아끼운다 — 그래야 `taxBase = transferIncome − basicDeduction`
        // 항등식이 유지된다(표시 산식과 세액이 어긋나면 안 된다).
        transferIncome: income,
        basicDeduction: deductThis,
        taxBase: taxBaseAfterDeduction,
        appliedRate: rateResult.appliedRate,
        progressiveDeduction: rateResult.progressiveDeduction,
        calculatedTax: newCalculatedTax,
        underReportPenalty: newFinalize.underReportPenalty,
        latePaymentPenalty: newFinalize.latePaymentPenalty,
        electronicFilingCredit: newFinalize.electronicFilingCredit,
        determinedTax: newFinalize.determinedTax,
        finalTax: newFinalize.finalTax,
        localIncomeTax: newFinalize.localIncomeTax,
        ...lossOffsetEcho(i),
      };
    } else {
      // 기타자산 그룹(§103①1호).
      // 국외주식은 `basicDeductionGroup`이 항상 "stock"이라 이 갈래에 오지 않는다 — 도달하면
      // 어댑터가 그룹을 잘못 준 것이므로 조용히 국내 엔진으로 넘기지 않고 그대로 돌려준다.
      if (isForeignStockItem(input)) return r;

      // 🔴 2026-09-12 — **패치 규약으로 전환**(주식 분기와 대칭).
      //    종전에는 입력에서 엔진을 통째로 다시 돌려 §102② 통산 후 소득을 주입할 자리가
      //    없었고, 그래서 기타자산 그룹은 차손이 있어도 세액이 한 푼도 줄지 않았다.
      //    산식·§104⑤ echo 재계산의 **이유와 위험**은 분리 파일 헤더에 있다(800줄 정책).
      const outcome = processOtherAssetItem(input, r, income, otherAssetUsed);
      otherAssetUsed += outcome.deducted;
      return { ...outcome.result, ...lossOffsetEcho(i) };
    }
  };

  /**
   * 크로스 통산이 읽을 두 값을 싣는다 — **배정 지점 한 곳**에서만 한다.
   *
   * 🔑 `processItem`에는 return 이 **5곳**이다(비과세 조기반환 · 주식 국외 · 주식 국내 ·
   *   기타자산 국외 스킵 · 기타자산). 각 return 에 흩으면 분기가 하나 늘 때 **조용히 빠진다**
   *   (`feedback_enumerate_all_write_sites_before_fixing`). 여기서 한 번 덮는다.
   *
   * ⚠️ `transferIncome`은 이 시점에 이미 **통산 후**로 갈아끼워져 있다 — 통산 «전» 값은
   *   `rawItems[i].transferIncome`이 유일한 출처다.
   *   계획서 `docs/00-pm/cross-engine-102-2-loss-offset.plan.md` §4.3 축 1-a·1-b.
   */
  // §103② 순서로 **순회**하되, 결과는 **입력 순서**로 되돌린다.
  for (const i of allocationOrder) {
    processedByIndex[i] = {
      ...processItem(i),
      transferIncomeBeforeOffset: rawItems[i].transferIncome,
      lossOffsetRateKey: rateKeys[i],
    };
  }
  const processedItems = processedByIndex;

  // ──────────────────────────────────────────────────────────
  // STEP 3.5: §118의6①1호 외국납부세액 공제한도 — A × B / C
  //
  // 여기까지 와야 A(국외 종목 산출세액 합)와 C(국외 종목 통산 후 양도소득금액 합)가
  // 모두 확정된다. 단건 엔진은 C를 알 수 없어 B = C로 계산하고, 그것이 종목마다
  // **A 전액을 한도로 주는** 과대공제였다(계획서 §3).
  //
  // ⚠️ 국외 종목이 1건이면 B = C라 한도 = A — 단건 경로와 정확히 같은 값이 나온다.
  // ⚠️ `foreignTaxMethod: "expense"`(필요경비 산입)를 고른 종목은 애초에 공제 대상이 아니라
  //    단건 엔진이 `foreignTaxCreditLimit`을 undefined로 둔다. 그 종목은 외국세 0으로 넘겨
  //    한도 배분에서 자기 몫을 요구하지 않게 한다 — 다만 **B와 A에는 그대로 들어간다**
  //    (그 종목도 「해당 과세기간의 국외자산」이다).
  //
  // 🔑 **한도가 그 종목 자신의 산출세액을 넘을 수 있다.** 한도는 「A × 소득 비율」인데 §103②
  //    기본공제가 특정 종목에 몰리면 그 종목의 산출세액만 낮아지기 때문이다(실측: 2종목 동액
  //    이익에서 먼저 양도한 종목의 한도 9,750,000 > 자기 산출세액 9,500,000).
  //    이것을 종목 세액으로 자르지 **않는다** — §118의6①1호 본문이 「**해당 과세기간의**
  //    양도소득 산출세액에서 공제」라 공제 대상이 **과세기간 전체**이기 때문이다. 자르면
  //    근거 없이 납세자에게 불리해진다([[feedback_no_unfavorable_application_without_legal_basis]]).
  //
  // ⚠️ 그 결과 **Σ 종목 finalTax ≠ totalFinalTax**가 될 수 있다(위 예에서 250,000 차이).
  //    이는 결함이 아니라 **과세기간 단위 공제**의 성질이며, 이 엔진에는 이미 같은 구조가 있다 —
  //    전자신고세액공제도 종목별 값과 별개로 합산 1회다(`anyElectronic ? 20_000 : 0`).
  // ──────────────────────────────────────────────────────────
  const foreignIdx: number[] = [];
  inputs.forEach((input, i) => {
    if (isForeignStockItem(input)) foreignIdx.push(i);
  });

  let totalForeignTaxCredit = 0;
  if (foreignIdx.length > 0) {
    const limits = computeForeignTaxCreditLimits(
      foreignIdx.map((i) => ({
        incomeAfterOffset: Math.max(0, processedItems[i].transferIncome),
        incomeTax: processedItems[i].calculatedTax,
        // 세액공제를 고른 종목만 자기 몫을 쓴다(필요경비 산입 선택 시 undefined).
        foreignTaxPaidKrw:
          processedItems[i].foreignDetail?.foreignTaxCreditLimit === undefined
            ? 0
            : (processedItems[i].foreignDetail?.foreignTaxPaidKrw ?? 0),
      })),
    );

    foreignIdx.forEach((globalIdx, localIdx) => {
      const item = processedItems[globalIdx];
      const { limit, applied } = limits[localIdx];
      const usesCredit = item.foreignDetail?.foreignTaxCreditLimit !== undefined;
      const taxAfterCredit = Math.max(0, item.calculatedTax - applied);
      totalForeignTaxCredit += applied;

      processedItems[globalIdx] = {
        ...item,
        finalTax: taxAfterCredit,
        // 지방세법 §103의2 순서 — 지방 산출세액 − 외국납부세액공제의 10% → 10원 미만 절사(RO2612 X-stock 5)
        localIncomeTax: calcStockLocalIncomeTax(item.calculatedTax, applied),
        foreignDetail: {
          ...item.foreignDetail!,
          foreignTaxCreditLimit: usesCredit ? limit : undefined,
          foreignTaxCreditApplied: usesCredit ? applied : undefined,
          // echo — 공제 대상이 아닌 종목에 배분된 한도. 산식에는 쓰이지 않는다(표시 전용).
          unusedForeignTaxCreditLimit: !usesCredit && limit > 0 ? limit : undefined,
        },
      };
    });
  }

  // 통산 후 합계.
  //
  // ⚠️ **clamp는 유지한다** — 2026-09-12부터 두 그룹 모두 `incomeAfterOffset`(항상 0 이상)을
  //    거치므로 통산 경로로는 음수가 오지 않지만, `taxableField`가 읽는 값이 그 경로만은 아니다
  //    (비과세 조기 반환 등). 방어선을 지우는 것은 이 작업의 범위가 아니다.
  const totalTransferIncome = Math.max(
    0,
    processedItems.reduce((s, r) => s + taxableField(r, "transferIncome"), 0),
  );

  // §104⑤ 비교과세 — 기타자산 그룹만 호별 합산으로 다시 낸다(위 함수 주석 참조).
  // 주식 그룹은 §104⑤ 대상이 아니라 종전대로 단건 합계다.
  const otherAssetComparativeTax = computeOtherAssetComparativeTax(processedItems, inputs);

  // 대주주 §104①11호 가목 2) — «3억원» 구간은 과세기간 합계 과세표준에 1회(종목별 반복 금지).
  const majorProgressiveGroupTax = computeMajorProgressiveGroupTax(
    processedItems,
    majorProgressiveBases,
    rawCalculatedTaxes,
  );

  // 영 §168② — **§104⑤ MAX 「이후」** 차감(근거·소실 메커니즘은 헬퍼 주석 참조).
  const clause168_2Total = sumClause168_2Deductions(processedItems);
  const totalCalculatedTax = Math.max(
    0,
    floorTen(
      processedItems.reduce((s, r) => s + taxableField(r, "calculatedTax"), 0) +
        (otherAssetComparativeTax
          ? otherAssetComparativeTax.aggregatedTax -
            otherAssetComparativeTax.itemSumTax -
            // 비교과세가 상쇄해 버린 차감을 **여기서 한 번** 되돌린다.
            clause168_2Total
          : 0) +
        (majorProgressiveGroupTax?.adjustment ?? 0),
    ),
  );

  // 전자신고 공제는 합산 1회
  // 조특령 §104의5① — 예정신고 + 2021-02-17 이후 양도분만 공제 대상(신고 유형은 편집기 종목, 양도일은 가장 늦은 종목)
  const efScope = electronicFilingCreditScope(inputs);
  const revisedNotice = stockRevisedFilingNoticeOfFiling(inputs);
  const revisedFilingEcho = revisedNotice ? { revisedFilingNotice: revisedNotice } : {};
  const electronicFilingCredit = efScope.requested && efScope.applicable && totalCalculatedTax > 0 ? 20_000 : 0;

  /**
   * 가산세는 **신고 1건 단위 1회**다 — 종목별 값의 합이 아니다.
   *
   * 종전 주석은 「자산별 가산세는 단건 엔진이 처리, aggregate는 합산만 수행」이라 적으며
   * 부동산 정본을 인용했는데, **그 인용이 틀렸다**. 부동산이 자산별로 합산하는 것은
   * §114조의2 **환산가액적용가산세**(자산 고유)이고, 신고불성실·납부지연은
   * `transfer-tax-aggregate.ts` 의 `filingUnitPenaltyDetail` 이 **신고 단위 결정세액에 1회**
   * 매긴다. 주식에는 자산 고유 가산세가 없으므로 종목별은 전부 0이다.
   *
   * 실측 결함(계획서 P-5): 국내 20,000,000 + 국외 19,500,000 인 혼합 신고에서 종전에는
   * 국외 종목 가산세가 0으로 고정돼 8,000,000 만 잡혔다 — 신고 단위로는 15,800,000 이라
   * **7,800,000 과소**였다.
   */
  const determinedTotal = Math.max(
    0,
    totalCalculatedTax - totalForeignTaxCredit - electronicFilingCredit,
  );
  const unitPenalty = computeFilingUnitPenalty(determinedTotal, pickFilingAxisInput(inputs));
  const totalUnderReportPenalty = unitPenalty.filing;
  const totalLatePaymentPenalty = unitPenalty.late;

  // 🔑 외국납부세액공제는 **산출세액에서 차감**된다(§118의6①1호 본문) — 결정세액·지방소득세
  //    양쪽에 반영해야 한다. 국내 종목만 있으면 `totalForeignTaxCredit`이 0이라 종전과 같다.
  const totalFinalTax = Math.max(
    0,
    floorTen(determinedTotal + totalUnderReportPenalty + totalLatePaymentPenalty),
  );
  // 지방세법 §103의2 순서 — 지방 산출세액(산출세액 합계 × 10%) − 외국납부세액공제 합계의 10% → 10원 미만 절사(RO2612 X-stock 5).
  // 전자신고 세액공제(조특법 §104의8)는 지특법 §167의2① 괄호가 제외한다.
  const totalLocalIncomeTax = calcStockLocalIncomeTax(
    totalLocalBasisTax({ items: processedItems, transferDate: inputs[0].transferDate, totalCalculatedTax, comparative: otherAssetComparativeTax, clause168_2Total }),
    totalForeignTaxCredit,
  );

  /**
   * §111③ 확정신고 기납부세액 정산 — 세목 중립 leaf(`computeSettlement`)를 그대로 쓴다.
   *
   * 🔑 국세 base 에 **`totalFinalTax`(가산세 포함·10원 절사 완료)** 를 통째로 넘기고
   *    `penaltyTax: 0`을 준다. 화면·신고서가 그 값을 「납부할 세액」으로 보여 주므로 정산도
   *    **같은 수에서** 빼야 자기일관이다.
   *
   * ⚠️ **실측 정정(2026-09-16)** — 처음에는 「절사 전 값을 쓰면 최대 9원 어긋난다」고 적었다.
   *    **추정이었고 반증됐다.** 뮤테이션(base 를 `determinedTotal + 가산세`로 교체)에서
   *    anchor 6건이 전부 통과했고, 조합 4종(기본·가산세 동반·홀수 단가·전자신고)을 재 보니
   *    `floorTen` 차이가 **전부 0**이었다 — 상류(`applyStockTaxRate`·`finalizeStockTax`·
   *    가산세)가 이미 10원 단위로 내려놓아 이 절사가 현재는 no-op 이다.
   *    ⇒ 두 형식은 지금 **같은 값**이다. `totalFinalTax` 를 쓰는 이유는 「어긋나기 때문」이
   *    아니라 **화면과 같은 축을 단일 소스로 두기 위함**이다. 상류가 바뀌어 절사가 물기
   *    시작하면 그때 차이가 생긴다.
   *
   * 부동산 정본과 같이 **엔진은 방어적으로 항상 처리**한다 — 확정신고 여부 게이트는
   * ④ 전송 판정(`buildStockAggregateFilingPayload`)과 ⑧ validate 가 든다.
   */
  const preliminaryPaidTax = filing.preliminaryPaidTax ?? 0;
  const preliminaryPaidLocalTax = filing.preliminaryPaidLocalTax ?? 0;
  const settlementRaw =
    preliminaryPaidTax > 0 || preliminaryPaidLocalTax > 0
      ? computeSettlement({
          determinedTax: totalFinalTax,
          penaltyTax: 0,
          localIncomeTax: totalLocalIncomeTax,
          priorPaidTax: preliminaryPaidTax,
          priorPaidLocalTax: preliminaryPaidLocalTax,
        })
      : null;

  return {
    items: stripItemPenalties(processedItems),
    totalTransferIncome,
    basicDeductionByGroup: {
      stock: stockBasicDeduction,
      real_estate_and_other_asset: otherAssetBasicDeduction,
    },
    totalTaxBase: processedItems.reduce((s, r) => s + taxableField(r, "taxBase"), 0),
    totalCalculatedTax,
    // §102② 통산 요약 — **호별**. 어느 그룹도 통산·소멸이 없으면 필드 자체를 싣지 않는다.
    ...(sumOffset(stockOffset) > 0 ||
    stockOffset.unusedLoss > 0 ||
    sumOffset(otherAssetOffset) > 0 ||
    otherAssetOffset.unusedLoss > 0
      ? {
          lossOffset: {
            stock: {
              totalOffset: sumOffset(stockOffset),
              unusedLoss: stockOffset.unusedLoss,
            },
            real_estate_and_other_asset: {
              totalOffset: sumOffset(otherAssetOffset),
              unusedLoss: otherAssetOffset.unusedLoss,
            },
          },
        }
      : {}),
    ...(otherAssetComparativeTax ? { otherAssetComparativeTax } : {}),
    ...(majorProgressiveGroupTax ? { majorProgressiveGroupTax } : {}),
    // 영 §168② 신고 단위 차감액 합계 — 결과 화면이 「무엇을 뺐는지」를 복원한다.
    ...(clause168_2Total > 0 ? { totalClause168_2Deducted: clause168_2Total } : {}),
    totalUnderReportPenalty,
    totalLatePaymentPenalty,
    // 🔴 G-46: 기준금액·조문·가목나목 분해 echo — 다종목에서 산식이 사라지지 않도록.
    ...penaltyEcho(unitPenalty),
    ...penaltyEraEcho(unitPenalty, inputs),
    electronicFilingCredit,
    totalDeterminedTax: determinedTotal,
    ...(efScope.notice ? { electronicFilingCreditNotice: efScope.notice } : {}),
    ...revisedFilingEcho,
    totalFinalTax,
    totalLocalIncomeTax,
    totalSecuritiesTransactionTax: sumSecuritiesTransactionTax(processedItems),
    ...(settlementRaw
      ? {
          settlement: {
            preliminaryPaidTax,
            preliminaryPaidLocalTax,
            settlementAdditionalPayable: settlementRaw.settlementAdditionalPayable,
            settlementRefund: settlementRaw.settlementRefund,
            settlementLocalPayable: settlementRaw.settlementLocalPayable,
            settlementLocalRefund: settlementRaw.settlementLocalRefund,
            settlementTotalDue: settlementRaw.settlementTotalDue,
          },
        }
      : {}),
  };
}
