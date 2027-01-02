/**
 * 양도소득세 다건 합산(Aggregate) 공개 타입 정의
 *
 * `../transfer-tax-aggregate.ts` 엔진 본체가 커져 800줄 정책을 초과하여
 * 타입 인터페이스만 이 파일로 분리한다. import 소비자들은 동일 경로(`../transfer-tax-aggregate`)
 * 에서 re-export된 타입을 계속 사용할 수 있으므로 하위 호환은 barrel 수준에서 유지된다.
 *
 * 근거 조문:
 *   - 소득세법 §92 — 동일 과세기간 양도소득금액 합산
 *   - 소득세법 §102 ② + 시행령 §167의2 — 양도차손 통산
 *   - 소득세법 §103 — 연 250만원 기본공제
 *   - 소득세법 §104⑤ — 비교과세
 *   - 조특법 §127⑦ — 감면 중복배제 (자산 내)
 *   - 조특법 §133 — 감면 종합한도 (자경 1억 / 수용 2억)
 */

import type { BurdenedGiftInfo, TransferBurdenedGiftBreakdown } from "./transfer-burdened-gift.types";
import type { DonorBuiltPenaltyEcho } from "./transfer-carryover.types";
import type {
  GbBgCarryoverDetail,
  GbBgCarryoverUnitDetail,
  GbBundledAssetDetail,
  GbSwapComparison,
  GbValuationDetail,
} from "./transfer-aggregate-gb.types";
import type { RateClause } from "../transfer-tax-rate-clause";
import type { NblSurchargeExclusionReason } from "./transfer-result.types";
import type { TransferTaxPenaltyResult } from "../transfer-tax-penalty";
import type {
  TransferTaxInput,
  CalculationStep,
  AmendmentInput,
  AmendmentDetail,
} from "./transfer.types";
import type {
  TransferReductionDetailSource,
  TransferValuationDetailSource,
} from "./transfer-result.types";

/** 세율군 (소득세법 §102 ① 각 호 구분) */
export type RateGroup =
  | "progressive"              // 일반 누진 6~45% (보유 2년+, 중과·특례 해당 없음)
  | "short_term"               // 단기보유 단일세율 (보유 2년 미만)
  | "multi_house_surcharge"    // 다주택 중과 (+20%p / +30%p)
  | "non_business_land"        // 비사업용 토지 (+10%p)
  | "unregistered";            // 미등기 70% 단일

/**
 * 자산 단위 입력 — TransferTaxInput에서 공통 필드 제외 + 식별자 추가.
 * `filingPenaltyDetails`/`delayedPaymentDetails`는 자산별로 입력 가능 (단건 엔진이 자산별 결정세액 기준 계산).
 * `priorReductionUsage`는 인별 이력이므로 AggregateTransferInput top-level 전용 —
 * 자산 단위에 허용하면 단건 STEP 8.5와 aggregate M-8이 이중 capping되어 자산별 표시값이 어긋난다.
 */
export type TransferTaxItemInput = Omit<
  TransferTaxInput,
  | "annualBasicDeductionUsed"
  | "skipBasicDeduction"
  | "priorReductionUsage"
> & {
  propertyId: string;
  propertyLabel: string;
  /**
   * 한 자산에서 펼친 카드 묶음(일반건물 토지 · 건물 카드, 배율 초과분 등) — route가 채우고 ⑫로 받지 않는다.
   * 화면 경로의 순서(`AssetRecord.sortId`)에서 묶음은 첫 카드의 자리를 쓰고, 묶음 안은 propertyId 순이다.
   */
  orderGroup?: string;
  /**
   * 일반건물 카드 — 같은 묶음 안의 §103② 세액 동순위를 단건 계산기(`PARTS_HIGHEST_RATE`)처럼 소득이 큰 카드부터 본다.
   * route가 채우고 ⑫로 받지 않는다.
   */
  orderByPartIncome?: boolean;
  /**
   * [표시 전용] 이 item의 취득가액을 **서브엔진이 이미 산정한 방식** — 세액에 관여하지 않는다.
   * 겸용 컴패니언 파트 카드는 겸용 엔진이 환산·감정 등으로 낸 값을 **환산 플래그를 끈 실가 item**으로 되먹이므로
   * (`mixed-use-part-cards.ts`) 결과에 산정방식이 남지 않아 명세서가 「실제 거래가액」·「양도비」로 적었다(2026-10-11 #10).
   * 결과의 같은 이름 echo(`PerPropertyBreakdown.displayAcquisitionMode`)로 넘어간다.
   */
  displayAcquisitionMode?: "actual" | "estimated" | "appraisal" | "salesCase";
  /** [표시 전용] `expenses` 중 취득 부대비용 몫(일반건물 증축 일괄 카드 `acquisitionIncidentalCost`) — 세액 불변. 결과 같은 이름 echo로 넘어간다. */
  acquisitionIncidentalCost?: number;
  /** [표시 전용] `acquisitionPrice`에 **이미 들어 있는** 상속·증여 취득세 등 부대비용(일반건물 파트 카드 · 영 §89①3호) — 세액 불변. 결과 같은 이름 echo. */
  inheritanceIncidentalCost?: number;
  /**
   * [표시 전용] 함께 부담부증여 묶음의 일반건물 파트 카드 — 그 **자산**의 §159 명세. 같은 자산의 파트 카드가 같은 값을 갖고(`assetId`로 1회만 센다),
   * 묶음 명세 카드(`withCardAcquisitions`)가 자산별 취득가액으로 쓴다. 파트 카드는 단건 엔진이 §159를 계산하지 않아 결과에 명세가 없다.
   * `carryoverApplied` — 이월과세 A(당초 증여자 기준) 카드 세트다(PR-1 · `gb-bg-carryover-share-bundled.plan.md` Q-4 a).
   */
  gbAssetBurdenedGift?: { assetId: string; label: string; breakdown: TransferBurdenedGiftBreakdown; carryoverApplied: boolean };
};

/** 다건 입력 (건별 + 공통) */
/**
 * 크로스(§102② 부동산 ↔ 기타자산) 통산 — 이 신고서 **밖**의 자산 1건.
 *
 * 법 §102①**1호**가 §94①1·2호(부동산)와 **4호**(기타자산)를 한 호에 담는데 엔진이 둘로
 * 갈려 있어 서로의 차손에 닿지 못한다. 크로스 화면이 상대 엔진의 행을 **통산 «전»** 값으로
 * 실어 보내면, 이 엔진이 자기 자산과 **한 배열**로 코어를 돌려 영 §167의2①의 1호·2호를
 * 정확히 적용한다.
 *
 * 🔑 **`rateKey`는 이미 크로스 축**이다(`cross-loss-offset-rate-key.ts`). 이 배열이 있으면
 *   엔진은 **자기 키도 같은 축으로 번역**한다 — 안 하면 `prog:104-1-1` ≠ `x:prog-basic`이라
 *   1호(같은 세율)가 죽고 2호(다른 세율 안분)로 떨어진다.
 *
 * ⚠️ 이 배열의 자산은 **결과에 나타나지 않는다** — 차손을 주고받을 뿐 이 신고서의 과세표준·
 *   세액에는 들어가지 않는다(그쪽 엔진이 자기 신고서에서 계산한다).
 */
export interface CrossLossExternalAsset {
  /** 표시용 식별자 — `lossOffsetTable`의 from/to에 그대로 실린다 */
  id: string;
  /** 통산 «전» 양도소득금액 (음수 = 양도차손) */
  income: number;
  /** **크로스 축** 세율 키 */
  rateKey: string;
  /** 비과세면 통산에서 빠진다(코어 계약) */
  exempt: boolean;
}

export interface AggregateTransferInput {
  /** 과세기간 (YYYY) */
  taxYear: number;
  /** 건별 양도 자산 목록 (1..20건) — 자산별 가산세 입력은 각 item의 filingPenaltyDetails/delayedPaymentDetails. */
  properties: TransferTaxItemInput[];
  /** 당해 연도에 이미 사용한 기본공제액 (타 계산 건 포함) */
  annualBasicDeductionUsed: number;
  /** 기본공제 배분 전략 (기본 MAX_BENEFIT) */
  /**
   * 기본공제 배분 축.
   *
   * · `EARLIEST_TRANSFER`(기본) — **§103② 법정 순서**: 감면소득금액 «외»에서 먼저,
   *   그 안에서 먼저 양도한 자산부터. 다건 화면의 정본이다.
   * · `FIRST` — 목록 첫 번째 자산 우선(§103② 1단계는 동일 적용). 사용자 선택지.
   * · `PARTS_HIGHEST_RATE` — **한 물건을 파트로 쪼개 이 엔진에 태우는 경로 전용**
   *   (일반건물 토지/건물 카드). 파트는 **양도일이 같아** §103②의 자산 순서가 성립하지 않아
   *   한계세율 순으로 간다. ⛔ **UI에 노출하지 않는다** — 다건 화면의 선택지가 아니다.
   *
   * ⛔ 종전 `"MAX_BENEFIT"`(다건 기본값)은 **폐지**됐다 — 법정 순서가 아니었다
   *   (2026-09-16 사용자 결정 「법문대로」).
   */
  basicDeductionAllocation?: "FIRST" | "EARLIEST_TRANSFER" | "PARTS_HIGHEST_RATE";
  /**
   * 같은 날 양도 묶음에서 **세액이 같은 후보** 사이의 순서 — 유불리가 없는 자리라 결정적 표시 규약일 뿐이다
   * (총 부담·결정세액 불변 · 계획서 `transfer-basic-deduction-bulk-equal-tax-order.plan.md`).
   *
   * · `propertyId`(기본) — propertyId 사전순(입력 순서와 무관). 옵션 없이 부르는 엔진 직접 호출이 쓴다.
   * · `marginalRateThenAssetNumber` — 한계세율(자산 단독 `appliedRate`) 높은 자산 → 자산 번호(입력 순서).
   *   **화면 두 경로(함께 양도 · 다건)가 쓴다** — 같은 자산을 같은 순서로 넣으면 배분이 같아야 한다
   *   (함께 양도 2026-10-16 · 다건 2027-01-01, 계획서 `transfer-tie-attribution-display.plan.md`).
   *   이 값은 원 미만 잔액 · 차손 통산 행의 순서도 자산 번호로 바꾼다(`AssetRecord.sortId`).
   */
  sameDayEqualTaxOrder?: "propertyId" | "marginalRateThenAssetNumber";
  /** 과거 4개 과세연도 감면 이력 (§133 5년 누적 한도 계산용, 사용자 직접 입력) */
  priorReductionUsage?: { year: number; type: string; amount: number }[];
  /**
   * 신고서 단위 수정신고·경정청구 (국세기본법 §45·§45의2).
   * 다자산은 합산 결정세액 1개에 대해 정정하므로 filing-level. 단건 AmendmentInput 재사용.
   * 미지정 시 amendmentDetail 미생성(기존 동작 불변).
   */
  amendment?: AmendmentInput;
  /**
   * 예정신고 기납부세액 총액 (양도소득세 국세분, 원). 확정신고 정산 시 결정세액에서 공제(§111③).
   * 미지정 시 0 — 자동 안분·추정 없음. 명칭은 transfer-tax-penalty.ts priorPaidTax와 일관.
   * ⚠️ amendment 와 동시 지정은 validate/UI 상호배타 가드(엔진은 항상 처리).
   */
  priorPaidTax?: number;
  /** 예정신고 기납부 지방소득세 (원). 미지정 0. */
  priorPaidLocalTax?: number;
  /**
   * 🔴 **크로스 §102② 통산** — 기타자산(§94①4호) 쪽 자산을 통산 배열에 함께 넣는다.
   * 미지정·빈 배열이면 **현행과 한 원도 다르지 않다**(anchor W-3).
   * 계획서: `docs/00-pm/cross-engine-102-2-loss-offset.plan.md` §5.2 축 3.
   */
  crossLossOffsetExternal?: CrossLossExternalAsset[];
  /**
   * 🔴 축 B(지분 분할 취득) × 부담부증여 — **물건 전체(100%) §159 정보**. 표시 전용.
   *
   * 각 카드는 채무가 **지분 안분된** info를 갖는다(§159의 B/C 보존 — `buildBurdenedGiftInfo`).
   * 그래서 카드로는 **물건 단위 값을 복원할 수 없고**, 특히 **증여세를 카드별로 계산하면
   * 증여재산공제(상증법 §53)가 N번 차감되고 누진세율이 쪼개진다**:
   *
   * | | 증여세 과표 | 증여세 결정 |
   * |---|---|---|
   * | 물건 단위 1회 (정답) | 350,000,001 | **58,200,000** |
   * | 카드 합계(60%+40%) | 300,000,000 | **38,800,000** 🔴 −19,400,000 |
   *
   * ⇒ 이 필드를 주면 집계가 **물건 전체 기준으로 §159를 1회만** 계산해
   *   `burdenedGift`에 담는다. **세액에는 영향이 없다** — 양도세는 카드별 결과의 합이다.
   */
  burdenedGiftWholeInfo?: BurdenedGiftInfo;
  /** 위 필드의 증여일(= 양도일). 미지정 시 증여세 계산 생략. */
  burdenedGiftDate?: Date;
  /**
   * **신고서 단위** 신고불성실·납부지연 가산세 (국세기본법 §47의2·§47의3·§47의4).
   *
   * ## 자산별 입력(`properties[].filingPenaltyDetails`)과 무엇이 다른가
   *
   * 다건 신고(여러 자산을 각각 예정신고)는 **자산별**이 맞다 — 국세기본법 §47의2①의 base가
   * 「그 신고로 납부하여야 할 세액」이고 ⑤이 예정신고분·확정신고분을 분리하기 때문이다(F03).
   *
   * 그러나 **일반건물처럼 하나의 자산이 내부적으로 여러 카드로 쪼개지는 경우**는 다르다.
   * 카드마다 실으면 같은 신고 1건의 가산세가 **카드 수만큼 배가된다**. 이 필드는 그런 경로가
   * 「신고 1건 = 가산세 1회」를 표현하기 위한 것이다.
   *
   * ⚠️ 자산별 입력과 **동시에 쓰지 않는다** — 쓰면 같은 신고에 두 번 부과된다.
   *
   * 🔑 `determinedTax`·`reductionAmount`·`unpaidTax`는 **엔진이 집계값으로 덮어쓴다**
   *    (단건 route의 2-pass와 같은 규약 — 호출부가 미리 알 수 없는 값이다).
   */
  filingPenaltyDetails?: TransferTaxInput["filingPenaltyDetails"];
  delayedPaymentDetails?: TransferTaxInput["delayedPaymentDetails"];
  /**
   * 감면(§127⑦)을 고정한 자산으로 낼 **자산별 가산세 합계** — 세액이 같은 감면 조합 중 하나를 고르는 데 쓴다
   * (`transfer-reduction-choice.ts`). 예정신고 세액 계산이 route 몫이라 다건 route가 넘긴다. ⑫로 받지 않는다.
   */
  reductionPenaltyOf?: (properties: readonly TransferTaxItemInput[]) => number;
}

/**
 * 자산별 breakdown.
 *
 * 두 계약 타입을 extends해 상세를 승계한다:
 *   - `TransferReductionDetailSource` — 감면·취득가액 24종(§77 계열·신축주택·미분양·장기임대·자경농지 등)
 *   - `TransferValuationDetailSource` — 평가·판정 11종(상가 환산·비사업용토지·다주택 중과·PHD 등)
 * 덕분에 상세 카드를 단건·일괄 양쪽에서 **같은 컴포넌트로** 렌더한다.
 *
 * 그 상세들은 **echo 전용**이다 — 최종 감면세액은 합산 재계산(`reductionAggregated`·
 * `ReductionBreakdownEntry`)이 담당하고, 상세는 자산별 **산출근거 표시**에만 쓴다.
 * 값 주입은 `pickReductionDetails()`(transfer-tax-aggregate.ts)가 단일 지점에서 한다.
 */
export interface PerPropertyBreakdown
  extends TransferReductionDetailSource,
    TransferValuationDetailSource {
  propertyId: string;
  /** [echo] 통산 행 순서 키 — 화면 경로는 자산 번호. 없으면 `propertyId` 순(§94①4호 교차 통산 `cross-102-2-loss-offset.ts`가 엔진과 같은 순서로 돌 때 읽는다). */
  orderKey?: string;
  propertyLabel: string;
  isExempt: boolean;
  /**
   * [echo] 고가주택 부분 비과세(12억 초과분만 과세) 여부 — 표시 전용(세액 불변). `isExempt:false`라도 비과세 규정을 받은 건이다.
   * 소득세법 §91② 범위 밖 고지(`shouldShowFalseContractPriceNotice`)가 「비과세 또는 감면받았거나 받을 세액」 보유 여부를 읽는다.
   */
  isPartialExempt?: boolean;
  /** [echo] 전액 비과세 대상인데 정상 경로로 계산한 자산(`TransferTaxResult.isExemptCore`) — 판정 결과 대조를 건너뛴다(D-31 · 표시 전용). */
  isExemptCore?: true;
  /**
   * [echo] §155⑳ 장기임대주택 보유자 거주주택 특례 경로를 탄 자산 — 표시 전용(세액 불변).
   * 이 경로의 `longTermHoldingDeduction`은 **전체 양도차익**(12억 안분 전) 기준이라 일반 경로(과세분 기준)와 기준이 다르다.
   * 명세서 자산별 행이 «과세대상 = min(차익, 양도소득금액 + 장특)» 역산을 쓰지 않도록 가른다(`DetailedStatementRhPartialFormulas.ts`).
   */
  rentalHousingApplied?: boolean;
  /**
   * [echo] §155⑳ 특례 시나리오 — 표시 전용(세액 불변). 합산 신고서·명세서 「비과세 양도소득금액」 행 라벨을 단건과 같은 규칙
   * (`nontaxableIncomeLabel` — 「(소령 §161①)」은 B에만)으로 고른다. 구 이력에는 없다.
   */
  rentalHousingScenarioId?: import("../transfer-tax/rental-housing-exception/types").RentalHousingExceptionResult["scenarioId"];
  exemptReason?: string;
  /** [echo] §89② 예외 표시 줄 — 자산 결과(`TransferTaxResult.article89ExceptionApplied`)를 그대로 싣는다(표시 전용). */
  article89ExceptionApplied?: { label: string; legalBasis: string[] };
  /** [echo] 부수토지 비과세 제외가 적용된 1세대1주택 전액 비과세 대상 — 자산 결과(`TransferTaxResult.housingLandExemptExclusion`)를 그대로 싣는다(표시 전용). */
  housingLandExemptExclusion?: { excessLand: boolean; laterLand: boolean; laterLandCause?: "residence"; laterLandRejudgedFrom?: "gift" | "inheritance"; landOnly?: true; extensionLand?: true };
  /**
   * 양도가액 — **표시 전용**. 일반 자산은 입력값(`singleInput.transferPrice`), 토지·건물 분리 자산은 **소유 파트의 양도가 합**이다
   * (소유자 분리 `selfOwns ≠ both`에서 비소유 파트의 일괄 총액이 섞이지 않는다 — `summarizeSplitGain`).
   * 세액·12억 판정은 이 필드를 읽지 않는다.
   */
  transferPrice: number;
  /** 취득가액 (환산취득가 사용 시 환산 후 값) */
  acquisitionPrice: number;
  /** 필요경비 (엔진 산식 = 자본적지출 + 양도비). 신고서 양식도 실가 모드에서는 이 전액을 필요경비 칸에 그린다 */
  necessaryExpense: number;
  /**
   * 자본적 지출 (소득세법 §97① 2호) — 원시 입력의 자본적지출. 표시 전용 echo.
   * 실가 모드는 필요경비 칸에 머문다. 취득가액 칸에 얹는 예외(swap·이월과세 A)는
   * `capExInAcquisitionColumnOfProperty`(`components/calc/results/transfer/exempt-gross-gain.ts`)가 판정한다.
   * 예외 축에서는 `necessaryExpense - capitalExpenditureForDisplay = 양도비(§97① 3호)`.
   */
  capitalExpenditureForDisplay: number;
  /**
   * [echo] 엔진이 취득가액에서 실제로 공제한 감가상각비(§97③) — 표시 전용. `acquisitionPrice`는 이미 공제 **후** 값이다.
   * swap·이월과세·미지원 경로는 공제하지 않으므로 비어 있다.
   */
  depreciationAmount?: number;
  /** 건별 결정세액 (단건 엔진 결과) */
  determinedTax: number;
  /** 양도차익 — 차손이면 음수 (§102② 통산 대상) */
  transferGain: number;
  /** [echo] 전액 비과세 자산 gross 양도차익 (표시 전용). result.exemptGrossGain 패스스루. */
  exemptGrossGain?: number;
  /** 장기보유특별공제 */
  longTermHoldingDeduction: number;
  /**
   * 원시 양도소득금액 = taxableGain - longTermHoldingDeduction (음수 가능)
   * §102② 차손 통산의 입력값.
   */
  income: number;
  /** 세율군 */
  rateGroup: RateGroup;
  /**
   * §102② 통산의 **「같은 세율을 적용받는 자산」 축**(영 §167의2①1호) — `lossOffsetRateKey`.
   *
   * ⛔ **`rateGroup`과 혼동하지 말 것.** 그쪽은 §104⑤2호의 「**호**」 축이고 이쪽은
   *   「**세율**」 축이다 — 두 축은 **직교**한다(`loss-offset-rate-key.ts` 헤더의 대조표).
   *   섞으면 미등기 70%와 주택 1년미만 70%가 갈리고(거짓 분리), 40·50·60·70%가 뭉친다
   *   (거짓 병합). PR #1643이 그 두 방향을 실측으로 고쳤다.
   *
   * 🔑 **크로스 통산(부동산 ↔ 기타자산)이 이 값을 읽는다** — 두 엔진의 키 규약이 달라
   *   `cross-loss-offset-rate-key.ts`가 번역한다.
   *   계획서 `docs/00-pm/cross-engine-102-2-loss-offset.plan.md` §4.3 축 1-b.
   */
  lossOffsetRateKey: string;
  /**
   * 차손 통산을 **파트 단위**로 한 비주택 토지·건물 split 자산의 파트 행(Q-F3a) — 통산 전 소득금액 · 세율 키.
   * 있으면 엔진은 자산 한 행(`income`·`lossOffsetRateKey`) 대신 이 행들로 통산했다. 크로스 통산도 같은 행을 써야 한다.
   */
  lossOffsetParts?: { income: number; rateKey: string }[];
  /** 같은 그룹에서 받은 차손 공제 (양수) */
  lossOffsetFromSameGroup: number;
  /** 타군에서 안분 받은 차손 공제 (양수) */
  lossOffsetFromOtherGroup: number;
  /** 통산 후 소득금액 (≥ 0) — income-deduction 감면 前(양도소득금액 표시 기준) */
  incomeAfterOffset: number;
  /** §99의3 등 소득금액차감 감면대상 양도소득금액(§90②) — incomeAfterOffset에서 차감되어 과세 */
  incomeDeductionReducible?: number;
  /** 배분된 기본공제액 */
  allocatedBasicDeduction: number;
  /** 그중 장기거주 1세대1주택 초과분(§103① 단서) — 있을 때만 */
  longResidenceBasicDeduction?: number;
  /** 그룹 과세표준 중 본 자산 기여분 */
  taxBaseShare: number;
  /**
   * 자산별 적용 세율 — 통산·기본공제 뒤 합산 재계산이 그 자산에 적용한 값(과세표준 0이면 단건 값 — 단건의 가산이 재계산에서 빠진 자산은 재계산 값).
   * `progressiveDeduction`·`surchargeRate`·`rateClause`와 그 표지들도 같다.
   * 같은 호 합산의 승자가 단독 승자와 갈린 버킷의 자산은 합산 승자이고, `refCalculatedTax`는 버킷 산출세액의 과세표준 비율 몫이다.
   * §104⑤1호(전체 누진)를 채택한 신고는 비과세·100분의 20 특례·차손 자산을 뺀 전부가 1호의 세율·누진공제·호이고,
   * `refCalculatedTax`는 1호 산출세액의 과세표준 비율 몫이다(열의 합 = 신고 산출세액).
   */
  appliedRate: number;
  /** 자산별 누진 차감액 */
  progressiveDeduction: number;
  /** 자산별 중과세율 (해당 시) */
  surchargeRate?: number;
  /** 엔진이 적용한 §104① 호 — 신고서 ③ 세율구분 코드의 단일 소스. */
  rateClause?: RateClause;
  /** [echo] 파트별 세율(§104⑤) 자산의 파트 호 — 단건 결과 `splitPartRateClauses` 그대로. 신고서 ③ 표시 전용(세액 불변). */
  splitPartRateClauses?: import("../transfer-tax-split-part-rate-clause").SplitPartRateClause[];
  /** [echo] 위기 취득 특례(부칙 제9270호 §14①)로 다주택 중과 세율이 배제된 자산 — 함께 양도 두 번째 이후 주택의 취득 경위 미판정 고지가 읽는다. 표시 전용(세액 불변). */
  rateSurchargeStatutoryExcluded?: boolean;
  /** [echo] 비사업용 토지 + 단기세율 채택 표지 — 신고서 ③ 1-35·1-36의 단일 소스(NBL2611-V9-RI05). 표시 전용(세액 불변). */
  nonBusinessLandShortTerm?: boolean;
  /** [echo] §104⑦ 후단에서 단기세율이 이긴 다주택 중과 후보 호 — 신고서 ③ «중과 대상 단기» 코드의 단일 소스(R-c10-01). 표시 전용(세액 불변). */
  surchargeShortTermClause?: import("../transfer-tax-rate-clause").SurchargeRateClause;
  /** [echo] §104⑧ 완화 가산율 — 단건 결과 그대로. 신고서 ③을 비우는 표지. */
  surchargeReliefRate?: number;
  /** [echo] 중과 판정에서 조합원입주권·분양권이 주택 수에 산입된 세대 — 신고서 ③ «주택과 조합원입주권 또는 분양권» 코드의 단일 소스(R-c10-04). 표시 전용(세액 불변). */
  surchargeHouseholdHasCountedRight?: boolean;
  /** [echo] 엔진이 정한 §104 밖 세율 특례 표지(조특법 §98 20%) — 신고서 ③ 1-92의 단일 소스. 표시 전용(세액 불변). */
  specialRateBasis?: import("../transfer-tax-rate-clause").SpecialRateBasis;
  /** 비사업용 +10%p 배제(부칙 <제9270호> §14① 또는 양도일 유예) — 정본 ⑮가 일반세율 코드로 분류한다. */
  nblSurchargeExcluded?: boolean;
  /** `nblSurchargeExcluded`의 사유 */
  nblSurchargeExcludedBy?: NblSurchargeExclusionReason;
  /**
   * 자산별 산출세액 (다건 컨텍스트, 참고).
   * = max(0, floor(taxBaseShare × appliedRate) - progressiveDeduction)
   *   (`appliedRate`가 이미 중과 포함 실효세율이다 — `surchargeRate`를 더하면 이중 계상. 2026-09-02 정정)
   * 자산이 1건일 때 합산 산출세액과 일치. 2호를 채택한 신고에서 누진 세율을 쓰는 군(일반 누진·비사업용 중과)에 같은 군 자산이 2건 이상이면 합산값과 차이(소득세법 §104⑤ 2호 호별 합산, 고정 세율군은 해당 없음). 1호를 채택한 신고는 1호 산출세액의 과세표준 비율 몫이다.
   */
  refCalculatedTax: number;
  /**
   * 파트가 있는 자산(토지·건물 분리취득 · 한 필지 중 일부만 비사업용)의 **파트별 산식 문구**.
   * `resolveSplitAwareTax`가 낸 `shortTermNote`를 그대로 echo한다 — 그 자산에서는
   * 「과세표준 기여분 × 세율」 산식이 성립하지 않기 때문이다(계획서 §4.12).
   * 파트가 없는 자산은 `undefined`(UI가 종전 산식을 쓴다).
   */
  refCalculatedTaxNote?: string;

  /**
   * [echo] **신고서 표 전용 파생 입력** — 세액에 관여하지 않는다.
   *
   * 🔴 다건 신고서 표(`FilingFormTableAggregateHelpers`)가 단건 표와 **같은 분기**를 하려면
   *    단건이 `TransferTaxResult`에서 읽는 값이 자산별로도 있어야 한다. 없어서 다건만
   *    자체 휴리스틱을 썼고, 단건이 #069(환산 자본적지출)·#1519(`isTable2Applied`)로
   *    고쳐질 때 다건은 따라가지 못했다 — 「단건과 동일」이라 적힌 주석이 사실이 아니었다.
   */
  /** [echo] 입력 `TransferTaxItemInput.displayAcquisitionMode` 그대로(표시 전용 — 겸용 컴패니언 파트 카드). */
  displayAcquisitionMode?: TransferTaxItemInput["displayAcquisitionMode"];
  /** [echo] 입력 `TransferTaxItemInput.acquisitionIncidentalCost` 그대로 — 신고서 표가 필요경비 칸에서 취득가액 칸으로 옮겨 적는다(표시 전용). */
  acquisitionIncidentalCost?: number;
  /** [echo] 입력 `TransferTaxItemInput.inheritanceIncidentalCost` 그대로 — 신고서·PDF 취득가액 각주(표시 전용). */
  inheritanceIncidentalCost?: number;
  /**
   * [echo] 주택→상가 용도변경으로 장기보유특별공제 기산일이 **용도변경일로 옮겨진** 카드만(표시 전용).
   * `date` = 기산일 "YYYY-MM-DD" · `years` = 그날부터 양도일까지 보유연수. 기산일이 취득일이면 싣지 않는다.
   */
  lthdConversionStart?: { date: string; years: number };
  filingDisplay?: {
    /** §97②2호 **본문** 환산취득가 base (`estimatedBase`). 단서 swap이면 미제공. */
    estimatedBase?: number;
    /** 같은 조 개산공제(§163⑥). */
    estimatedDeduction?: number;
    /** §97②2호 **단서** swap 적용 — true면 환산 분기로 가지 않는다(단건과 동일). */
    swapApplied?: boolean;
    /** 상가 §164⑥ 환산(엔진이 실가처럼 주입하는 경로) 표시용 총액. */
    commercialEstimatedAcquisition?: number;
    /** 〃 개산공제 총액. */
    commercialEstimatedDeduction?: number;
    /** `estimatedBase`가 감정가액·매매사례가액인 자산의 방식. 환산이면 없다(옛 결과에도 없다 — 환산으로 읽힌다). */
    presumedMethod?: "appraisal" | "salesCase";
    /** 추계 본문이라 차감하지 않은 자본적지출 + 양도비(지분·총 양도비 배분 반영). 0·단서·분리 자산이면 없다. */
    notDeductedExpense?: number;
    /** 장특 보유분 sub-step 금액 — 있으면 UI 재안분 금지. */
    lthdHoldingPart?: number;
    /** 장특 거주분 sub-step 금액 — **존재 자체가 표2 적용 신호**다. */
    lthdResidencePart?: number;
  };
  /**
   * [echo] 재개발·재건축 §166 분할 detail (**표시 전용** — 세액 불변).
   *
   * 🔴 자산별 신고서 양식의 열 구성은 `deriveColumns`가 `result.redevelopmentDetail` **하나로**
   *   게이트한다. 이 필드가 없으면 어댑터(`breakdownToFilingResult`)가 채울 소스가 없어
   *   `hasRedev`가 **항상 false**가 되고, 재개발 자산의 §166 분할 열이 다건 「건별 상세」에서
   *   통째로 사라진다 — 실측: 같은 입주권이 단건에서는 3열
   *   (합계 · ① 인가전 분 · ② 인가후 분(청산금 납부), mode=`redev-right-pay`)인데
   *   다건 자산별에서는 **1열(합계)**, mode=`single`이었다 (결과탭 코드리뷰 #080 ③).
   *
   * ⚠️ `TransferValuationDetailSource`가 이 필드를 제외한 것은 **일괄(bundled)** 축이다
   *   (그 경로는 재개발 자산을 차단한다 — PR #854). **다건(multi)** 은 차단하지 않아
   *   엔진이 정상으로 detail을 만든다.
   */
  redevelopmentDetail?: import("./transfer-redevelopment.types").RedevelopmentResult;
  /**
   * [echo] 이 자산의 부담부증여 §159·증여세 명세(**표시 전용** — 세액 불변). 단건 결과의 같은 이름 필드와 같은 값이다.
   *
   * 연간 합산은 자산마다 **다른 증여**라 자산별로 싣는다(계획서 `multi-carryover-bg-gb-shares.plan.md` 트랙 BG · Q-3 a).
   * 묶음(축 B·함께 양도 — `burdenedGiftWholeInfo` 입력)은 카드 info의 채무가 안분돼 있어 카드별 명세가 물건 단위 증여세가 아니다 —
   * 그때는 싣지 않고 물건 전체 1건(`AggregateTransferResult.burdenedGift`)이 맡는다(V-BG1 · 두 축이 같은 자리에 겹치지 않는다).
   */
  transferBurdenedGiftBreakdown?: TransferBurdenedGiftBreakdown;
  /**
   * 자산별 결정세액 (다건 컨텍스트, 참고).
   * = max(0, refCalculatedTax - reductionAggregated)
   * 🔴 뺄셈의 감면은 배분액(`reductionAggregated`)이다 — 건별 단독(`reductionAmount`)은 기본공제 전 소득 기준이라 섞으면 1건에서도 단건과 어긋난다.
   * 표시 전용이다(상세명세서 산식·신고서 건별 열·아코디언·건별 신고서 어댑터). 합산 세액 계산은 이 값을 읽지 않는다.
   */
  refDeterminedTax: number;
  /** 자산별 참고 지방 기준 산출세액(국세 눈금) — 소득세와 가산율이 다른 자산만. 자산별 지방소득세 표시 전용 */
  refLocalBasisTax?: number;
  /** 지방에서 빼는 감면액 — `reductionAggregated`보다 작을 때만(2027년 이후 양도) */
  refLocalReducible?: number;
  /**
   * 건별 단독 감면액 (단건 엔진이 이미 중복배제 적용).
   * 합산 재계산 전의 값으로 비교·디버깅용.
   */
  reductionAmount: number;
  /**
   * [표시 전용] 이 **물건**만 단건 계산기에 넣었을 때의 감면세액과 그때 적용되는 감면 유형 — 「건별 배분」 표의 「건별 단독감면」.
   * 다건 route가 싣는다(`multi-standalone-reduction.ts`). 카드가 여러 장인 물건(일반건물·지분)은 모든 카드에 같은 물건 합계라 화면은 한 번만 그린다.
   * 세액 경로는 읽지 않는다. 옛 저장 결과에는 없다.
   */
  standaloneReduction?: { amount: number; types: string[] };
  /** 적용된 감면 유형 식별자 (self_farming·public_expropriation 등) */
  reductionType?: string;
  /**
   * 건별 감면대상 양도소득금액 (조특령 §66 비율 적용 후).
   * 합산 재계산의 분자로 사용된다.
   */
  reducibleIncome: number;
  /**
   * 합산 재계산 후 이 건에 배분된 감면세액.
   * = `유형별 총감면세액 × (이 건 reducibleIncome / 유형별 총 reducibleIncome)`
   */
  reductionAggregated: number;
  /** 배분 비율 (= 이 건 reducibleIncome / 유형별 총 reducibleIncome) */
  reductionAllocationRatio: number;
  /**
   * 영 §167의2② — 차손을 통산받은 감면 자산의 §90① B(감면율 前, 감면소득 몫 차손을 뺀 금액). 별지 84호 부표1 ⑲가 이 값이다
   * (「…공제한 금액을 법 제90조의 규정에 의한 감면소득금액으로 본다」). 차손을 받지 않았으면 없다.
   */
  eligibleIncomeAfterLoss?: number;
  /** §114조의2 건별 환산가액적용가산세 */
  penaltyTax: number;
  /**
   * §114조의2 건별 가산세 산정 기준액 (= 가산세 ÷ 0.05).
   * 환산취득가액 모드 = 건물 환산취득가액, 감정가액 모드 = 감정가액. 가산세 미발동 시 0.
   * BundledAllocationCard 등 결과 카드의 "건물 환산취득가 X × 5%" 산식 표시용.
   */
  penaltyBase: number;
  /** 건별 신고불성실·납부지연 가산세 합계 */
  filingDelayedPenaltyTax: number;
  /** 건별 신고불성실·납부지연 가산세 상세 (입력 시) */
  penaltyDetail?: TransferTaxPenaltyResult;
  /** NH-38 — 건별 농특세 미납분 납부지연가산세(소득세분과 별도 · 예정신고 농특세 base) */
  ruralSurtaxDelayedPenalty?: import("../transfer-tax-rural-surtax-penalty").RuralSurtaxDelayedPenaltyDetail;
  /** US-29 — 건별 지방소득세 가산세(지방세기본법 §53~§55). 단건 엔진이 자산 결과에 산정한 값 */
  localIncomePenalty?: import("../transfer-tax-local-income-penalty").LocalIncomePenaltyDetail;
  /** 자산에 적용한 장특 공제표 — 단건 `TransferTaxResult.lthdAppliedTable` 그대로(옛 이력 없음). */
  lthdAppliedTable?: "table1" | "table2";
  /** 공제의 이름 — 2028.1.1. 이후 양도만(`TransferTaxResult.lthdName`) */
  lthdName?: string;
  /** 건별 세부 계산 steps (단건 엔진에서 생성) */
  steps: CalculationStep[];
  /**
   * 세율 적용 주석 — 부수토지 일체과세(§89①3호·영§154⑦) 등 특수 세율 분기 시 한국어 주석.
   * 신고서 양식 표의 세율 행 아래에 자산별로 다르게 표시 (한도 내·한도 초과 케이스).
   * 일반 누진세율 케이스는 undefined.
   */
  shortTermNote?: string;
}

/** 감면 유형별 합산 재계산 내역 (UI 표시용) */
export interface ReductionBreakdownEntry {
  /** 감면 유형 식별자 */
  type: string;
  /** 법령 근거 (표시용) */
  legalBasis: string;
  /**
   * 유형별 총 `reducibleIncome` 합 — **자산별 감면 배분의 분모**다(`allocateAggregateReductions`).
   *
   * ⚠️ 표시에는 쓰지 말 것. 이 값은 유형마다 단위가 갈린다 — §97 계열은 감면율 前 소득,
   *    §77·§77의2·§77의3은 **감면율이 곱해진** 값이다. 화면 「합산 감면대상소득」에 쓰면
   *    같은 결과의 신고서 ⑲(감면율 前)와 어긋난다 ⇒ 표시는 `eligibleIncomeBeforeRate`.
   *    배분 분모로는 그대로 둔다 — 배분은 **감면율 반영 소득**에 비례하는 것이 옳다.
   */
  totalReducibleIncome: number;
  /**
   * 「소득세법」 §90①의 **B** — 감면대상 양도소득금액(감면율 前·기본공제 前).
   * 별지84호 부표 1 **⑲ 세액감면대상금액**과 같은 값이다
   * (`components/calc/results/transfer/reduction-eligible-income.ts`의 유형별 분기와 일치).
   */
  eligibleIncomeBeforeRate: number;
  /**
   * §90①의 **C** — 이 유형의 감면대상소득에 실린 양도소득 기본공제(§103②).
   * 비감면소득이 먼저 흡수하고 남은 잔여만 실린다 ⇒ 통상 0이다.
   */
  basicDeductionApplied: number;
  /**
   * §90①의 **(B − C) × E** — M-8이 실제로 쓴 분자.
   * `rawAggregateReduction = 합산 산출세액 × 이 값 / 합산 과세표준` 항등식이 **정확히** 성립한다.
   * §77의 현금분·채권분처럼 감면율이 섞이면 단일 `appliedReductionRate`로는 복원되지 않으므로
   * 화면은 이 값을 함께 보여야 자기일관성이 유지된다.
   */
  reducibleIncomeAfterBasicDeduction: number;
  /**
   * M-8이 `totalReducibleIncome` 지분세액에 **추가로 곱한** 감면율 (1 = 이미 반영됨).
   * §97 계열·legacy 장기임대·legacy 신축·하이브리드는 별지84호 부표1 ⑲ 표시 계약 때문에
   * `reducibleIncome`이 「감면율 前」 금액이라 여기서 곱한다 (코드리뷰 D8-01).
   */
  appliedReductionRate: number;
  /** 재계산 분모 (합산 과세표준) */
  aggregateTaxBase: number;
  /** 재계산 기준 세액 (비교과세 MAX 결과) */
  aggregateCalculatedTax: number;
  /** 재계산 원시 감면세액 (한도 적용 전) */
  rawAggregateReduction: number;
  /** §133 유형별 연간 한도 (없으면 0) */
  annualLimit: number;
  /** 연간 한도 적용 후 금액 */
  annuallyCappedReduction: number;
  /** 한도 적용 후 최종 감면세액 (연간 + 5년 한도 모두 적용) */
  cappedAggregateReduction: number;
  /** 연간 한도에 걸려 절사된 경우 true */
  cappedByLimit: boolean;
  /** §133 5년 누적 한도 (없으면 0) */
  fiveYearLimit: number;
  /** 과거 4개 연도 그룹 누적 감면액 */
  priorGroupSum: number;
  /** 5년 한도 잔여액 */
  fiveYearRemaining: number;
  /** 5년 한도에 걸려 추가 절사된 경우 true */
  cappedByFiveYearLimit: boolean;
  /** 이 유형에 속한 자산 식별자 목록 */
  assetIds: string[];
  /**
   * F-9 — §90①을 **감면 자산이 속한 호별로** 산정했으면 `"per_clause"`(재산세과-3820).
   * 없으면 합산 산출세액·과세표준으로 산정한 것이다(호가 하나뿐이거나 §104⑤ 전체 누진 채택).
   *
   * `"per_clause"`이고 호가 하나면 `aggregateCalculatedTax`·`aggregateTaxBase`가 **그 호의** A·D다.
   * 호가 둘 이상이면 두 필드는 호별 값의 합이라 산식이 성립하지 않는다 — `clauseRows`로 표시한다.
   */
  clauseBasis?: "per_clause";
  /** 합산 산식의 A·D에서 조특법 §98 20% 세율 자산의 세액·과세표준을 뺐는가 — 표시용 */
  excludesFlat20?: true;
  /** 호별 산정 행 — `clauseBasis === "per_clause"`일 때만 있다. */
  clauseRows?: ReductionClauseRow[];
  /**
   * 자산별 배분 가중치(`assetIds`와 같은 순서) — 호별 산정의 **자산 몫**.
   * 호가 다른 자산은 소득 비율로 나누면 틀리므로 `allocateAggregateReductions`가 이 값을 쓴다.
   */
  assetWeights?: number[];
}

/** 호별 감면 산정 1행 — `A × (B − C) × E / D`. */
export interface ReductionClauseRow {
  /** 예: 「§104①1호」 · 「§104①10호 (70%)」 */
  clauseLabel: string;
  /** A — 그 호의 산출세액 */
  calculatedTax: number;
  /** D — 그 호의 과세표준 */
  taxBase: number;
  /** B — 감면대상 양도소득금액(감면율 前) */
  eligibleIncomeBeforeRate: number;
  /** C — 그 호의 감면소득에 닿은 기본공제 */
  basicDeductionApplied: number;
  /** (B − C) × E */
  numerator: number;
  /** 원시 감면 = A × 분자 / D */
  raw: number;
}

/** 세율군별 집계 */
export interface GroupTaxResult {
  group: RateGroup;
  /** 그룹 내 자산 IDs */
  assetIds: string[];
  /** 그룹 차익 합 (양수 자산만) */
  groupGrossGain: number;
  /** 그룹 차손 합 (음수 자산만, 절댓값) */
  groupGrossLoss: number;
  /** 통산 후 그룹 소득금액 (≥ 0) */
  groupIncomeAmount: number;
  /** 그룹 배분 기본공제 */
  groupBasicDeduction: number;
  /** 그룹 과세표준 = max(0, groupIncomeAmount - groupBasicDeduction) */
  groupTaxBase: number;
  /**
   * 그룹 산출세액 — §104⑤2호 호 버킷은 신고 전체에서 합산하므로, 버킷이 세율군을 넘으면 그 버킷 세액을
   * 세율군별 과세표준 비율로 나눈 몫이 실린다(표시용 · 합은 `calculatedTaxByGroups`).
   */
  groupCalculatedTax: number;
  appliedRate: number;
  surchargeRate?: number;
  progressiveDeduction: number;
}

export interface LossOffsetRow {
  fromPropertyId: string;
  /**
   * 차손을 준 쪽이 토지·건물 분리 자산의 **파트**이면 그 파트 — 「[a 건물] → [b]」. 자산 한 행이면 없다.
   * 토지·건물은 §102② 통산에서 각각의 자산이다(조세심판원 국심2007중3718) — 건물 차손이 다른 자산의 같은 세율 소득부터 공제된다(영 §167의2①).
   */
  fromPart?: "land" | "building" | "non_business_land" | import("../transfer-tax-parcel-rate-parts").ParcelPartLabel;
  toPropertyId: string;
  amount: number;
  scope: "same_group" | "other_group";
}

export interface AggregateTransferResult {
  /** 공제의 이름 — 2028.1.1. 이후 양도만(`TransferTaxResult.lthdName`과 같다). */
  lthdName?: string;
  properties: PerPropertyBreakdown[];

  totalTransferGain: number;
  totalLongTermHoldingDeduction: number;
  totalIncomeBeforeOffset: number;
  totalLoss: number;

  lossOffsetTable: LossOffsetRow[];
  /** 통산 후에도 남아 소멸된 차손 (이월 불인정) */
  unusedLoss: number;
  totalIncomeAfterOffset: number;

  basicDeduction: number;
  /** 기본공제 중 장기거주 1세대1주택 초과분(§103① 단서) — 있을 때만 */
  longResidenceBasicDeduction?: number;
  taxBase: number;

  groupTaxes: GroupTaxResult[];

  /** 방법 B: 세율군별 분리 산출세액 합 */
  calculatedTaxByGroups: number;
  /** 방법 A: 전체 누진세율 적용 산출세액 */
  calculatedTaxByGeneral: number;
  /** 비교과세(§104⑤) 적용 결과 */
  comparedTaxApplied: "groups" | "general" | "none";
  /** 감면 후 세액이 1호 · 2호에서 같아 총 납부세액이 적은 쪽(감면 전 작은 쪽)을 적용했다 */
  comparedTaxByTotalBurden?: boolean;
  /**
   * §104⑤ **크로스 조정**(부동산 §104①8호 ↔ 주식 §104①9호)용 echo — 본문 후단
   * 「제2호의 금액을 계산할 때 **제1항제8호 및 제9호의 자산은 동일한 자산으로 보고**」.
   *
   * 주식 엔진의 `otherAssetComparativeTax.clause9TaxBase`·`clause9Tax`와 **대칭**이며,
   * 조정 레이어 `comparative-104-5-cross.ts`가 두 값을 한 버킷으로 재합산한다.
   *
   * 🔒 후보 집합이 **정확히 `{104-1-8}`인 버킷**만이다(좁은 해석 — 단기 비사토 제외).
   * ⚠️ `groupTaxes`의 `non_business_land` 그룹으로 대신할 수 없다 — 세율군은 표시 축이고 호 버킷이 세액 축이다.
   *   8호 자산이 없으면 둘 다 0.
   */
  clause8TaxBase: number;
  clause8Tax: number;
  /**
   * §104⑤ **크로스 조정**(부동산 §104①**1호** ↔ 기타자산 §104①1호)용 echo — 2호의 「자산별」이
   * 예규상 「**각 호별로 합산한 자산**」이므로 **1호끼리도 합산 대상**이다(기재부 재산세제과-536).
   *
   * 🔒 후보 집합이 **정확히 `{104-1-1}`인 버킷**만이다 — 8호와 같은 좁은 규약.
   * 🔒 **분양권은 포함되지 않는다.** 호는 1호이나 세율이 단일 60%라 다건 합산이 버킷 식별자에
   *   `presale:` 구분자를 붙여 따로 두고, 이 echo는 식별자가 정확히 `"104-1-1"`인 버킷만 누적하기 때문이다.
   *   제외 근거는 **현행 규약 승계**이지 새 법령 해석이 아니다
   *   (계획서 `cross-104-5-c3-ui-design.plan.md` · 가드 `presale-clause-1-bucket-guard`).
   * ⚠️ 조합원입주권 2년+는 1호 누진이라 **포함**된다. 1호 버킷이 없으면 둘 다 0.
   */
  clause1BucketTaxBase: number;
  clause1BucketTax: number;
  /** MAX(byGroups, byGeneral) */
  calculatedTax: number;

  /**
   * 총 감면세액 (합산 재계산 + §133 한도 적용 후).
   * 유형이 지정된 감면은 유형별 비율 재계산을 적용하고, 유형 미지정 감면(레거시 경로)은 건별 단순합.
   */
  reductionAmount: number;
  /** 전액 감면인데 원 미만 절사로 남은 원(1~2) — 두 신고를 견주는 곳이 빼고 본다. 감면 · 결정세액에는 반영돼 있고 화면에 싣지 않는다. */
  floorResidueWon?: number;
  /**
   * 감면 유형별 합산 재계산 내역 (UI 표시·디버깅용).
   * self_farming·public_expropriation 등 reducibleIncome을 노출하는 감면에 대해 세부 항목 포함.
   */
  reductionBreakdown: ReductionBreakdownEntry[];
  /** 결정세액 = max(0, calculatedTax - reductionAmount) */
  determinedTax: number;

  /** [echo] 예정신고 기납부세액 (국세, §111③). 미지정 0 */
  priorPaidTax: number;
  /** [echo] 예정신고 기납부 지방소득세. 미지정 0 */
  priorPaidLocalTax: number;
  /** 국세 이번 납부할세액 = max(0, (determinedTax + penaltyTax) − priorPaidTax) */
  settlementAdditionalPayable: number;
  /** 국세 환급 = max(0, priorPaidTax − (determinedTax + penaltyTax)) */
  settlementRefund: number;
  /** 지방 이번 납부할세액 = max(0, localIncomeTax − priorPaidLocalTax) */
  settlementLocalPayable: number;
  /** 지방 환급 = max(0, priorPaidLocalTax − localIncomeTax). 국세 `settlementRefund`와 대칭 (Q27) */
  settlementLocalRefund: number;
  /** 최종 납부할세액 = settlementAdditionalPayable + settlementLocalPayable */
  settlementTotalDue: number;

  /**
   * 신고서 단위 수정신고·경정청구 정정 상세 (input.amendment 지정 시).
   * = computeAmendment(input.amendment, determinedTax). refund 필드(refundTax·claimDeadline 등) 포함.
   * 미지정 시 undefined (기존 동작 불변). 단건 AmendmentDetail 재사용 — JSON 안전(Record/원시값).
   */
  amendmentDetail?: AmendmentDetail;

  /**
   * 자산별 §114의2 + 자산별 신고불성실/납부지연 + **신고서 단위** 가산세 합계
   * (자산별 상세는 `properties[i].penaltyDetail`, 신고서 단위 상세는 아래 `filingUnitPenaltyDetail`).
   */
  penaltyTax: number;

  /**
   * 신고서 단위 신고불성실·납부지연 가산세 상세 (F17 — 입력 `filingPenaltyDetails`가 있을 때만).
   * 결과 화면이 「신고불성실 얼마 · 납부지연 얼마」를 풀어 쓰는 데 쓴다.
   */
  filingUnitPenaltyDetail?: TransferTaxPenaltyResult;
  /**
   * NH-38 — 농특세 미납분 납부지연가산세 합계(자산별 + 신고서 단위). `penaltyTax`(소득세분)와 별도이며
   * `totalTax`에 포함된다(Q-22 — 세목 간 상계 안 함). 0이면 키가 없다.
   */
  ruralSurtaxDelayedPenalty?: number;
  /** NH-38 — 신고서 단위 농특세 납부지연가산세 상세(입력 `delayedPaymentDetails`가 있을 때만) */
  filingUnitRuralSurtaxDelayedPenalty?: import("../transfer-tax-rural-surtax-penalty").RuralSurtaxDelayedPenaltyDetail;
  /**
   * US-29 — 지방소득세 가산세 합계(자산별 + 신고서 단위 · 지방세기본법 §53~§55). `localIncomeTax`(본세)와 별도이며 `totalTax`에 포함된다. 0이면 키가 없다.
   */
  localIncomePenalty?: number;
  /** US-29 — 신고서 단위 지방소득세 가산세 상세(입력 `filingPenaltyDetails`·`delayedPaymentDetails`가 있을 때만) */
  filingUnitLocalIncomePenalty?: import("../transfer-tax-local-income-penalty").LocalIncomePenaltyDetail;

  /**
   * **부담부증여 × 배우자등 이월과세** 판정 명세 (F27 — 일반건물 §159 분기 전용).
   *
   * 단건 경로의 `carryoverTaxationDetail`과 **다른 축**이다: 저쪽은 자산 1건의 A/B이고,
   * 이쪽은 카드 여러 장이 이루는 **신고 전체**의 A/B다(§97의2②3호가 「양도소득 **결정세액**」을
   * 비교하므로 카드 단위로는 판정할 수 없다).
   */
  burdenedGiftCarryoverDetail?: GbBgCarryoverDetail;
  /**
   * 함께 부담부증여 묶음의 일반건물 × 이월과세 — **자산(비교 단위)별** 명세. 키 = 자산 id(주 자산 `primary` · 컴패니언 `assetId` = 카드 id 접미사).
   * 단건은 위 `burdenedGiftCarryoverDetail` 그대로다(저장된 옛 결과 호환 · `gb-bg-carryover-share-bundled.plan.md` §4.6).
   */
  burdenedGiftCarryoverUnits?: Record<string, GbBgCarryoverUnitDetail>;
  /**
   * **일반건물 부담부증여 × 이월과세 × 당초 증여자 신축·증축** §114조의2 가산세 근거 echo (F27 · PR-5c) — `donorBuilt` 를 보냈을 때만 있다.
   * 적용 여부·사유(A 채택 · B 채택 · 이월과세 배제 · 5년 밖 · 기준액 0)와 base·가산세를 싣는다. 가산세 금액 자체는 `properties[건물].penaltyTax` 에 이미 합산돼 있다.
   * 단건 경로의 `carryoverTaxationDetail.donorBuiltPenalty` 와 같은 모양이다(결과 4뷰가 한 표시 정본을 쓴다).
   */
  donorBuiltPenalty?: DonorBuiltPenaltyEcho;
  /**
   * 연간 합산의 일반건물 부담부증여 × 이월과세 × 당초 증여자 신축·증축 echo — **자산별**(키 = 자산 id). 위 `donorBuiltPenalty`(신고 1건)의 다건판이다.
   * `label`은 그 자산 이름(결과 4뷰의 귀속 표시). 가산세 금액은 그 자산 건물 카드의 `penaltyTax`에 이미 있다.
   */
  donorBuiltPenaltyByAsset?: Record<string, { label: string; echo: DonorBuiltPenaltyEcho }>;

  /**
   * [echo] 지방소득세 과세표준에 산입되는 가산세 = 자산별 **§114조의2분 합계만**.
   *
   * 위 `penaltyTax`는 국기법 §47의2~§47의4 신고불성실·납부지연분까지 합한 **총액**이라
   * 지방소득세 base로 쓸 수 없다. 표시부가 base를 재현해야 할 때는 이 필드를 쓴다.
   */
  buildingPenaltyTax?: number;
  /**
   * 지방소득세 = (결정세액 + **§114조의2분만**) × 10%, 원 미만 절사
   * (지방세법 §103② 과세표준 · §103의3 세율 · §103의9② 환산·감정취득가액 가산).
   * 국기법 신고불성실·납부지연 가산세는 과세표준에서 제외된다 — `transfer-tax-aggregate.ts` STEP M-10.
   */
  localIncomeTax: number;
  /** 지방소득세가 「소득세의 10%」와 다를 때만 — 「지방세법」 §103의3 직접 적용 내역과 10% 참고값. */
  localIncomeTaxDetail?: import("../transfer-local-income-tax").LocalIncomeTaxDetail;
  /** 농어촌특별세 = §99의3 등 소득금액차감 감면세액 × 20% (농특세법 §3·§5). 감면 없으면 0. */
  ruralSurtax: number;
  /**
   * [echo] 별지 84호 농어촌특별세 납부계산서 ㉒ 소득세 감면세액 = 농특세 과세 대상 감면세액 합(차감형 몫 + 세액감면형 몫).
   * 합 × 20%가 `ruralSurtax`와 맞을 때만 싣는다(맞지 않으면 없음 → 신고서 칸 비움). 표시 전용 — 세액 불변.
   */
  ruralSurtaxReductionBase?: number;
  totalTax: number;
  /**
   * 🔴 축 B × 부담부증여 — **물건 전체 기준 §159 breakdown 1건**. 표시 전용.
   * `burdenedGiftWholeInfo`가 주어졌을 때만 존재한다. 카드별 breakdown을 합치면 안 된다
   * (증여세가 쪼개진다 — 위 입력 필드 주석의 표 참조).
   */
  burdenedGift?: TransferBurdenedGiftBreakdown;

  steps: CalculationStep[];
  warnings: string[];
  /**
   * [echo] 2026.12.22. 공포 개정세법 중 이 결과에 닿지만 **아직 반영하지 않은** 항목(`data/amendment-2027-notice.ts`). 세액 불변.
   * 결과 「확인이 필요한 사항」·PDF가 그린다. 해당이 없으면 키가 없다.
   */
  lawChangeNotices?: import("../data/amendment-2027-notice").Amendment2027Notice[];
  /** 완화 대상인지 모르는 중과 주택을 모두 «완화 대상»으로 본 신고 전체 세액(병기). 단건과 같은 뜻. */
  surchargeReliefReference?: import("../transfer-surcharge-relief").SurchargeReliefReference;

  /**
   * 일반건물(토지+건물 일괄) 환산 산정 상세 (사례 31·33 일괄 모드만 채워짐).
   * UI 자산별 산식 인라인 표시(`DetailedCalculationStatementCard`)에서 분모/분자 변수로 사용.
   * `landStdTotal`·`buildingStdTotal`·`extensionStdTotal`·`acqLandStdTotal` 등 §166⑥·§176의2② 안분 변수 포함.
   */
  generalBuildingValuationDetail?: GbValuationDetail;
  /**
   * 함께 양도(§166⑥ 일괄양도) 묶음의 일반건물 자산별 결과 상세 — 키 = 자산 id(주 자산 `primary` · 컴패니언 `assetId` = 카드 id 접미사).
   * 카드 id·echo 키에 접미사가 붙어 있다. 위 단건 슬롯과 따로 둔다 — 그 슬롯은 수정신고 진입이 「일반건물 단독」을 가르는 판별자다
   * (`lib/calc/transfer-amendment-entry.ts`). 결과 화면 산식·결과 카드 블록 전용(`gb-bundled-result-formulas.plan.md` · `gb-bundled-result-blocks.plan.md`).
   */
  generalBuildingDetailsByAsset?: Record<string, GbBundledAssetDetail>;
  /**
   * 함께 양도 묶음의 **겸용주택 × 부담부증여** 자산별 4부분 명세(`MixedUseBurdenedGiftBreakdown`) — 키 = 자산 id(주 자산 `primary` · 컴패니언 `assetId`). 부담부증여인 겸용 자산만 있다.
   * 자산별 `giftTax`는 비어 있다 — 증여세는 계약 단위 1회(`burdenedGift`)다. 채무 귀속·채무비율·양도가액·취득가액 4부분은 이 슬롯이 맞는 값이고
   * (`burdenedGift.perAsset`의 토지·건물 2부분은 묶음 표시용 근사다) 결과 카드가 겸용 BG 명세로 그린다(PR-B · 계획서 Q-7).
   */
  mixedUseBgDetailsByAsset?: Record<string, import("./mixed-use-burdened-gift.types").MixedUseBurdenedGiftBreakdown>;
  /**
   * §97②2호 단서 swap 발동 여부 (일반건물 환산 자산총액 판정 — 안 A).
   * 나목(자본적지출+양도비) > 가목(환산취득가+개산공제 합) 시 true. 결과뷰 표시용.
   */
  swapApplied?: boolean;
  /** §97②2호 단서 swap 비교 (자산총액). */
  swapComparison?: GbSwapComparison;
}

// 일반건물 결과 echo 타입 — `transfer-aggregate-gb.types.ts`로 분리(800줄 정책). 종전 import 경로 유지.
export type {
  GbBgCarryoverDetail,
  GbBgCarryoverUnitDetail,
  GbBgCarryoverScenarioSummary,
  GbSwapComparison,
  GbBundledAssetDetail,
  GbShareBlockEcho,
  GbValuationDetail,
} from "./transfer-aggregate-gb.types";
