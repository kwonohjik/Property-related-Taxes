/**
 * 주식 양도소득세 — Input·Result 타입 정의
 *
 * 소득세법 2026.4.21. 시행 기준
 * PR-1 범위: 상장 대주주 + 취득 후 상장 + 비과세 + §94② + 거래정지 + 임계 이력 + 단기 기산점
 * PR-2: 비상장 보충 평가 (stock-valuation.ts placeholder)
 */

// 취득 후 상장 환산 결과 — sibling 분리(800줄 정책). import는 StockTransferResult가 참조,
// export는 외부 import 경로 무변경용 re-export.
import type { PostListingValuationResult } from "./post-listing-result.types";
import type { Section165_4Model } from "../valuation-165-4-basis";
import type { Cross1045Adjustment } from "../../comparative-104-5-cross";
import type { Amendment2027Notice } from "../../data/amendment-2027-notice";
import type { FraudPortionSplit } from "../../transfer-tax-penalty";
import type { StockLateFilingEcho } from "../stock-late-filing";
import type { StockManualPenaltyEcho } from "../stock-filing-unit";
import type { FacilityStdPriceDetail } from "./facility-std-price.types";
import type { FacilityStdPriceSource } from "./facility-std-price.types";
import type {
  StockFamilyBusinessInput,
  StockFamilyBusinessDetail,
  StockFamilyBusinessLotSummary,
} from "./stock-family-business.types";
export type { PostListingValuationResult };

// ============================================================
// Input
// ============================================================

/** §94①4 다목 요건 식별자 — 영 §158②은 「소급 3년」과 「50% 이상」을 **한 문장**에 두므로 둘 다 요건③의 구성요소다. */
export type BlockShareholderRequirement =
  | "real_estate_ratio"
  | "ownership_ratio"
  | "transfer_ratio"
  | "transfer_window";

/** §94①4 다목 게이트 판정 결과 — 엔진 leaf `block-shareholder-gate.ts` 의 출력이자 result echo. */
export interface BlockShareholderGateEcho {
  passed: boolean;
  failed: BlockShareholderRequirement[];
  measured: {
    realEstateRatio?: number;
    ownershipRatio?: number;
    cumulativeTransferRatio?: number;
    /** 합산기간 최초 양도일 ~ 최종 양도일 (일) — 3년 창 판정 근거 echo */
    windowDays?: number;
  };
  /** 요건② 임계 — 양도일 종속(`>= 0.5` ↔ `> 0.5`). UI 문구가 어느 쪽인지 표시한다. */
  ownershipThresholdIsExclusive: boolean;
}

export type StockTransferInput = {
  // §94①3 — 시장 분류
  marketType: "kospi" | "kosdaq" | "konex" | "unlisted" | "other_asset";

  /**
   * §94①4호 **나목** 시설물이용권(회원권) — `marketType: "other_asset"`일 때만 의미가 있다.
   * 미지정 = 종전 다목·라목 주식. 판정은 `isFacilityRight`(`stock-facility-right.ts`) 한 곳만 쓴다.
   *   "facility_right"       골프·콘도 등 이용권
   *   "facility_right_share" 이용권이 딸린 주식(주주회원권)
   */
  otherAssetKind?: "facility_right" | "facility_right_share";
  /** 취득 당시 시가표준액(원·총액) — 영 §165⑧3호. 고시 전 취득이면 산정한 가액을 그대로 받는다 */
  facilityStdPriceAtAcquisition?: number;
  /** 양도 당시 시가표준액(원·총액) — 영 §165⑧3호 */
  facilityStdPriceAtTransfer?: number;
  /** 추계 취득가액의 종류 — 계산은 `sale_case`로 같고 결과 표시만 가른다(영 §176의2③1호·2호) */
  facilityEstimateBasis?: "sale_case" | "appraisal";
  /** 취득 당시 시가표준액이 없어 산식으로 구할 때의 입력 — 직접 입력값과 함께 오지 않는다 */
  facilityStdPriceSource?: FacilityStdPriceSource;
  /** 산정 내역(내부 필드 — `withFacilityStdPrice`가 채우고 결과로 옮긴다. API로 받지 않는다) */
  facilityStdPriceDetail?: FacilityStdPriceDetail;

  // 대주주 판정 (시행령 §157) — 2-step 판정
  isMajorShareholder: boolean;
  /** 본인 단독 지분율 (0.01 = 1%) */
  selfShareRatio: number;
  /** 본인 단독 시총 (원) */
  selfMarketCap: number;
  /** 본인+특수관계인 합산 최대주주그룹 여부 */
  isLargestShareholderGroup: boolean;
  /** 합산 지분율 (isLargestShareholderGroup=true 시) */
  combinedShareRatio: number;
  /** 합산 시총 (isLargestShareholderGroup=true 시) */
  combinedMarketCap: number;
  /** 직전 사업연도 종료일 */
  priorYearEndDate: Date;

  /**
   * F-15 (2026-05-19) — 대차주식 수 (시행령 §157 2013.2.15. 이후 분).
   * 본인이 대여 중인 주식 수. 대주주 판정 시 자동 합산되어 지분율 가산 (교재 §3장 이미지 51 ⑧).
   * 2013.2.15. 이후 양도분에만 적용 — 그 이전 양도는 무시.
   * `totalIssuedShares` 와 함께 지분율 가산. 시가총액 합산은 사용자 책임 (가격 외부 의존).
   * @default 0
   */
  lentSharesCount?: number;

  /**
   * F-16 (2026-05-19) — 사모펀드 간접소유 주식 수 (시행령 §157 2013.2.15. 이후 분).
   * 본인·기타주주가 사모펀드를 통해 간접소유하고 있는 주식 수 (교재 §3장 이미지 51 ⑨).
   * 대주주 판정 시 자동 합산되어 지분율 가산. 2013.2.15. 이후 양도분에만 적용.
   * `totalIssuedShares` 와 함께 지분율 가산. 시가총액 합산은 사용자 책임.
   * @default 0
   */
  pefIndirectSharesCount?: number;

  /**
   * F-09/F-10/F-14/F-23 (2026-05-19) — 대주주 판정 기준일 override (합병·분할·신설법인 특수분기).
   *
   * 통상은 priorYearEndDate를 기준일로 사용하나, 다음 경우는 별도 일자 기준:
   *   - F-09 합병등기일 (피합병법인 주주 신주 교부 후 양도 — 2010 소령 157⑧)
   *   - F-10 분할등기일 (분할 전 법인 분할등기일 현재 보유 현황 기준)
   *   - F-14 분할신설법인 — 분할 전 분할법인 직전사업연도 종료일
   *   - F-23 설립등기일 (신설법인 직전사업연도 미존재 시 — 소령 157④)
   *
   * 값이 있으면 매트릭스 조회 시 이 일자 사용. 미지정 시 priorYearEndDate 사용.
   * 교재 §3장 이미지 50·51 Check Point ②③⑦⑯.
   */
  judgmentDateOverride?: Date;

  /**
   * F-09/F-10/F-14/F-23 (2026-05-19) — judgmentDateOverride 사유 분류 (UI 라벨링용).
   * 값이 있을 때만 의미. 결과 카드에 적용 사유 명시.
   */
  judgmentBasis?: "merger" | "split" | "split_new_entity" | "incorporation";

  // §94①4 — 기타자산 판정
  /** §94①4 다목 — 과점주주 */
  isQualifyingBlockShareholder: boolean;
  /** §94①4 라목 — 부동산과다보유법인 (80% + 골프장 등) */
  isHeavyRealEstateForRate: boolean;
  /** 시행령 §165⑤ 가중치 반전용 (별개 임계 50%) */
  isHeavyRealEstateForValuation: boolean;
  /**
   * §104①9호 판정용 — 해당 **법인의 자산총액 중 비사업용토지 가액이 차지하는 비율**.
   * **0~1 소수**다(형제 필드 `cumulativeTransferRatio`와 같은 단위 — UI는 %, API가 ×0.01).
   * 시행령 §167의7이 「**100분의 50 이상**」이면 §104①9호(기본세율 + 10%p)로 정한다.
   * 비사업용토지는 「**법인세법」 §55의2②** 기준이다(소득세법 §104의3이 아니다).
   *
   * **미입력(undefined) = 9호 미해당**(§104①1호 유지) — 법 근거 없이 불리하게 적용하지 않는다.
   * 임계 판정은 **엔진이 한다**(사용자가 「9호 해당」을 스스로 판단하지 않는다) — 계획서 §4 D-1.
   */
  nblRatioOfCorpAssets?: number;
  /**
   * §104⑤ **크로스 조정** — 같은 과세기간에 양도한 **부동산 §104①8호(비사업용 토지) 과세표준**(원).
   *
   * 본문 후단이 「제1항**제8호 및 제9호**의 자산은 **동일한 자산으로 보고**」라 정하므로,
   * 이 신고의 §104①9호분과 **한 버킷으로 합산**했을 때 늘어나는 세액을 안내하기 위해 받는다.
   * 부동산 결과 화면의 「§104①8호 버킷 과세표준」을 옮겨 적는다(두 엔진이 분리돼 자동 연동이
   * 불가능하다 — `realEstateGroupBasicDeductionUsed`와 같은 층위).
   *
   * ⚠️ **세액에 반영하지 않는다** — §104⑤은 전체 산출세액을 하나로 정하므로 조정액에 귀속이 없다.
   *   결과에 `cross1045Adjustment`로 echo해 **안내**로만 쓴다. 미입력이면 조정 미적용.
   */
  crossClause8TaxBase?: number;

  // 회사 분류
  isSmallMediumEnterprise: boolean;
  isMidsizeEnterprise: boolean;
  /** @deprecated 읽지 않음 — K-OTC 과세 제외는 지분율·시가총액으로 판정한다(영 §157③). 옛 호출부 호환용 */
  isListedSmallShareholder?: boolean;
  /** 벤처기업 (조특법 §14①7호 K-OTC 비대주주 비과세) */
  isVentureCompany: boolean;
  /** K-OTC 거래 여부 */
  isKOTCTrading: boolean;

  /**
   * 증권시장 안에서 양도했는가 — **두 축이 이 필드를 함께 쓴다**.
   *
   * ① 소득세법 §94①3 가목 2) 반대해석 — 상장 **비대주주**의 장내 양도는 과세대상 밖.
   *   ⇒ 대주주·비상장·K-OTC·기타자산 분기는 이 축을 보지 않는다.
   * ② 증권거래세법 §8②·시행령 §5 — 탄력세율은 「**증권시장에서 거래되는 주권에 한정**」하고,
   *   농특세 과세표준도 「**증권시장에서 거래된** 증권의 양도가액」이다(농특세법 §5①5호).
   *   ⇒ **대주주에게도 그대로 걸린다**. 증권시장 밖이면 법 §8① 본칙 + 농특세 0.
   *
   * - true: KOSPI/KOSDAQ/KONEX 증권시장 안에서의 거래.
   *   ⚠️ **시간외시장·대량매매(블록딜)는 증권시장 「안」이다** — 자본시장법상 거래소 시장의
   *      매매거래 방법일 뿐이다. 종전 주석이 이 둘을 장외 예시로 들어 반대로 적고 있었다.
   * - false: 증권시장 **밖** 양도(장외 상대매매·개인 간 양도·증여성 양도 등).
   *
   * @default true (기존 동작 호환)
   */
  isOnMarketTransaction?: boolean;
  /**
   * 주식의 포괄적 교환·이전(2026.12.31. 이전 양도는 그 주식매수청구권 행사 포함)으로 양도 — §94①3 가목 2) 단서.
   * 상장 비대주주 장외 양도에서만 과세 제외(2018.1.1. 이후 양도). 미입력 = 아니오.
   */
  isComprehensiveShareExchange?: boolean;

  // 거래 일자·수량
  acquisitionDate: Date;
  transferDate: Date;
  shareCount: number;
  totalIssuedShares: number;

  /**
   * 보유기간 기산점 분기 §104②.
   *
   * `carryover_gift` = 배우자·직계존비속으로부터 증여받아 **§97의2①이 적용되는** 주식.
   * 2024.12.31. 개정(법률 제20615호·시행 2025.1.1.)으로 §94①3호 주식등이 §97의2① 대상에
   * 포섭되면서 신설됐다 — 부칙 §8이 **「시행 이후 증여받는 자산부터」**라 기준은 **증여일**이다.
   * 단순 증여(`gift`)는 §97의2① 미해당 선언이므로 수증일 기산을 유지한다.
   */
  acquisitionCause: "purchase" | "inheritance" | "gift" | "carryover_gift" | "merger_split";
  /** 상속: 피상속인 취득일 §104②1 */
  decedentAcquisitionDate?: Date;
  /**
   * 가업상속공제가 적용된 주식 — 소득세법 §97의2④ 의제 취득가액(계획서 fb-97-2-4-fixes §7).
   * `acquisitionCause: "inheritance"` · `acquisitionMode: "actual"` 단건 취득에서만 쓴다(⑨⑩이 막는다 ·
   * 엔진 직접 호출은 `stock-family-business.ts`가 throw).
   */
  familyBusinessInheritance?: StockFamilyBusinessInput;
  /** 이월과세(`carryover_gift`): 증여자 취득일 §104②2. 단순 증여(`gift`)에서는 기산에 쓰지 않는다. */
  donorAcquisitionDate?: Date;
  /** 합병·분할: 종전 주식 취득일 §104②3 */
  preMergerAcquisitionDate?: Date;

  // ──────────────────────────────────────────────────────────
  // §97의2① 이월과세 **본체(필요경비)** 입력 — `carryover_gift` 전용
  //
  // 계획서: docs/02-design/features/stock-carryover-97-2-necessary-expense.plan.md
  // ⚠️ 세율 축(§104②2호)은 `donorAcquisitionDate` 하나로 끝나지만, 필요경비 축은
  //    취득가액 승계(①1호)·증여자 자본적지출(①2호)·증여세 상당액(①3호) 셋을 모두 받는다.
  // ──────────────────────────────────────────────────────────

  /**
   * §97의2① **관계 요건** — 증여자와의 관계. 무의존 leaf `carryover-donor-death.ts`가
   * `donorDeceased`·양도일과 함께 판정한다(부동산과 **같은 leaf 재사용**).
   */
  donorRelation?: "spouse" | "lineal" | "other";
  /**
   * 증여자 사망 사실. 배우자 = 「사망으로 혼인관계가 소멸」 / 직계존비속 = 「양도 당시 사망」.
   * 직계존비속 괄호는 2026.1.1. 이후 **양도분**부터다(2025.12.23. 개정 부칙 제7조 「양도하는 경우부터」).
   */
  donorDeceased?: boolean;

  /**
   * §97의2①**1호** — 증여자가 취득할 당시의 **1주당** 실지거래가액(§97①1호 가목).
   * 이 값이 있으면 취득가액을 이것으로 승계한다.
   */
  donorAcquisitionPrice?: number;
  /**
   * §97의2①1호 × §97①1호 **나목** — 증여자 취득 당시의 **1주당 기준시가**.
   * 증여자의 실지거래가액을 확인할 수 없어 **증여자 기준으로 환산**할 때 분자로 쓴다.
   * 증여자 **매매사례**(`donorAcquisitionMethod: "sale_case"`)에서는 개산공제(영 §163⑥4) base다.
   */
  donorAcquisitionStdPrice?: number;
  /**
   * §97의2①1호가 가리키는 「§97①1호에 따른 금액」의 **산정 방식** — 가목(실가) / 나목 매매사례 /
   * 나목 환산(감정가액은 주식 제외 — 영 §176의2③2호 괄호). 수증자 측 취득가액은 영 §163⑨
   * 증여일 평가액(실가 의제)이라 이 축과 **별개**다.
   *
   * 부재 시(구 이력·API 직접 호출) `resolveDonorAcquisitionMethod`가 도출한다 —
   * 증여자 실가가 있으면 가목, 수증자 `acquisitionMode`가 `estimated`면 환산(Phase 3 종전 규약).
   */
  donorAcquisitionMethod?: "actual" | "sale_case" | "estimated";
  /** 증여자 취득일 전후 3개월 이내 매매사례 **1주당** 가액 (영 §176의2③1호 — 주권상장법인 주식등 제외) */
  donorAcquisitionMarketSamplePrice?: number;
  /** 증여자 매매사례 거래일 — ±3개월 경고의 상대 날짜는 **증여자 취득일** */
  donorAcquisitionMarketSampleDate?: Date;
  /**
   * §97의2①**2호** — 증여자가 그 자산에 대하여 지출한 §97①2호 금액(총액).
   * ⚠️ **양도비(§97①3호)는 제외**한다 — ①2호가 §97①2호만 열거한다.
   * ⚠️ 부동산의 `DONOR_CAPEX_EFFECTIVE_DATE`(2024-01-01) 가드는 **불필요**하다:
   *    주식은 증여일 ≥ 2025.1.1.이어야 대상이라 양도일이 항상 그 뒤다(죽은 코드).
   */
  donorCapitalExpenditure?: number;

  /** §97의2①**3호** × 영 §163의2②1호 — 증여세 **산출세액**(상증법 §56). */
  giftTaxAmount?: number;
  /** 영 §163의2②2호 — **양도한 해당 자산가액**(증여세가 과세된 증여세 과세가액). 안분 분자. */
  transferredAssetValue?: number;
  /** 영 §163의2②3호 — 상증법 §47에 따른 **증여세 과세가액**. 안분 분모. */
  giftTaxableValue?: number;

  /**
   * 🔒 **엔진 내부 전용** — 시나리오 A가 확정한 증여세 상당액(안분·한도 반영 **후**).
   * `stock-carryover.ts`가 채우며 **사용자 입력이 아니다**(zod·UI에 노출하지 않는다).
   *
   * ⚠️ **왜 `actualExpenses`에 더하지 않는가** — 환산 모드에서 `actualExpenses`는
   * §97②2호 단서의 **나목(자본적지출 + 양도비)** 으로만 쓰인다. 증여세를 거기 넣으면
   * ⓐ 단서 비교(가목 vs 나목)를 오염시키고 ⓑ 본문(개산공제) 채택 시 **차감되지 않고 사라진다**.
   * 증여세는 단서 비교 **대상 밖**이므로 필요경비 확정 **후** 별도 가산한다
   * (부동산이 같은 함정에 두 번 걸렸다 — `transfer-tax-carryover.ts:368-417`).
   */
  carryoverGiftTaxExpense?: number;

  /**
   * 🔒 **엔진 내부 전용** — 환산 분기의 **취득측 1주당 기준시가**를 강제 지정한다.
   * `stock-carryover.ts`가 `donorAcquisitionStdPrice`로 채운다(사용자 입력이 아니다).
   *
   * §97의2①1호 × §97①1호 **나목**: 환산취득가의 분자는 「취득 당시 기준시가」인데
   * 이월과세면 그것이 **증여자 취득 당시**의 것이다. 분모(양도측)는 이월과세와 무관하므로
   * 건드리지 않는다 — 그래서 **취득측만** 오버라이드한다.
   */
  acquisitionStdPriceOverridePerShare?: number;

  /**
   * 🔒 **엔진 내부 전용** — §97의2① 채택 결과 마커. `stock-carryover.ts`가 채운다.
   * `"applied"` = ①을 적용(시나리오 A) · `"excluded"` = ②3호 등으로 배제(시나리오 B).
   * 결과 계층이 「왜 이 세액인가」를 설명하는 근거이며, B는 `acquisitionCause`를
   * `"purchase"`로 되돌리므로 이 마커가 없으면 **배제됐다는 사실 자체가 사라진다**.
   */
  carryoverOutcome?: "applied" | "excluded";

  /**
   * 🔒 엔진 내부 전용 — 결정세액 비교가 아니라 **대상 자산이 아니어서** 배제한 사유.
   * `"not_eligible_asset"` = §94② 제4호(기타자산) 자산(§97의2① · 영 §163의2①).
   */
  carryoverExclusionReason?: "not_eligible_asset";

  /** 🔒 엔진 내부 전용 — 매수 건이 있어 종목 축 이월과세 입력을 계산에서 뺐다(경고용) */
  itemCarryoverIgnoredForLots?: boolean;

  /**
   * 🔒 **엔진 내부 전용** — ②3호 비교의 **두 세액**. `resolveStockCarryover`가 채운다.
   * 「그 종목만 A/B로 토글했을 때의 **전체(그룹 합산) 결정세액**」이며, 조문이 실제로
   * 견주는 두 숫자 그대로다(Q-2 — 「자산별 결정세액」은 조문에 없다).
   */
  carryoverComparison?: { appliedTotalTax: number; excludedTotalTax: number };
  /** 🔒 엔진 내부 전용 — 위 두 세액을 만든 필요경비·세율(비교 단위가 1개인 종목만) */
  carryoverComparisonFigures?: CarryoverComparisonFigures;
  /** 🔒 엔진 내부 전용 — 매수 건별 비교 echo */
  carryoverUnits?: CarryoverUnitDetail[];
  /** 🔒 엔진 내부 전용 — 신고 전체의 비교 단위 수 */
  carryoverFilingUnitCount?: number;
  /** 🔒 엔진 내부 전용 — 팔았지만 §97의2① 요건을 못 넘어 비교하지 않은 이월과세 매수 건의 번호(0부터) */
  carryoverUnmetLots?: number[];
  /** 🔒 엔진 내부 전용 — 증여자 취득 당시 금액이 실제로 취득가액에 쓰였는가(시나리오 A만) */
  carryoverPriceInherited?: boolean;
  /** 🔒 엔진 내부 전용 — 시나리오 A가 산입한 증여자 자본적지출(①2호) echo. 표시 전용. */
  carryoverDonorCapexApplied?: number;
  /**
   * 🔒 엔진 내부 전용 — A/B 표시용 1주당 취득가액 echo. **두 시나리오 모두** 채운다.
   * 시나리오 A는 `perShareAcquisitionPrice`를 증여자 값으로 덮어쓰고 B는 승계 입력을 지우므로,
   * 이 두 값이 없으면 결과 카드가 「무엇과 무엇을 견줬는지」를 복원할 수 없다.
   */
  carryoverGiftDateValuationPerShare?: number;
  /** 🔒 엔진 내부 전용 — 위와 짝. 증여자 취득 당시 1주당 가액(①1호 가목). */
  carryoverDonorPricePerShare?: number;

  // ── §94①4 다목 요건 3종 + 합산창 (2026-09-13 신설) ──────────────────
  //
  // 법 §94①4다 + 영 §158①② — 요건은 **셋이고 모두 AND** 다. 종전에는 토글
  // `isQualifyingBlockShareholder` 하나로 분류가 결정됐고 아래 비율은 **엔진 소비처가 0건**이었다.
  //
  // ⚠️ 단위는 전부 **0~1 소수**다(UI 는 %, ④ API 가 ×0.01).

  /**
   * 요건① — 법인 자산총액 중 **부동산등** 가액 비율. 임계 **`>= 0.5`**(시기 불변).
   * 영 §158④: 자산총액은 **장부가액**(§94①1호 자산은 기준시가가 크면 기준시가) 기준이고,
   * 양도일 소급 1년 내 차입·증자로 늘어난 현금·대여금·금융재산은 **제외**한다.
   * 판정 기준일 = 합산기간 중 **최초 양도일** 현재(영 §158② 후단).
   */
  blockShareholderRealEstateRatio?: number;
  /**
   * 요건② — 주주 1인 + **기타주주**의 소유주식 비율 합계. 임계는 **양도일 종속**이다:
   *   · 양도일 `< 2020-02-11` → **`>= 0.5`** (「100분의 50 **이상**」)
   *   · 양도일 `>= 2020-02-11` → **`> 0.5`**  (「100분의 50을 **초과**」)
   * 근거: 대통령령 제30395호 부칙 §2②·**§41(과점주주의 범위 등에 관한 경과조치)**.
   *
   * 🔑 「기타주주」는 §157①1호·③이 정의한 **대주주 판정과 같은 주주 집합**이나
   *    **기준일이 다르다**(대주주 = 직전 사업연도 종료일 / 여기 = 최초 양도일)
   *    ⇒ `combinedShareRatio` 를 재사용할 수 없다. 판정은 「**각 주주별로**」 한다
   *    (국세청 서면-2023-법규재산-0816, 2026.06.17.) — 신고인 1인 기준 값 하나면 된다.
   */
  blockShareholderOwnershipRatio?: number;
  /**
   * 요건③ — 소급 3년 누적 양도 비율(과점주주 **전원**이 양도한 것을 합산). 임계 **`>= 0.5`**.
   * 분모는 「**해당 법인의 주식등 합계액**」이다(법 §94①4다 · 영 §158② 후단 · 위 해석례).
   *
   * ⚠️ 「과점주주 **외의 자**에게」 양도한 분만 분자다 — 양도인이 **실질지배하는 법인**에
   *    양도한 분은 「과점주주 외의 자」가 아니다(국세청 서면-2024-자본거래-2702, 2025.07.07.).
   */
  cumulativeTransferRatio?: number;
  /**
   * 영 §158② — **합산기간 중 최초로 양도하는 날**. 요건③의 기간 한정(`소급 3년`) 판정과
   * 요건①② 수치의 기준일을 **동시에** 정한다.
   *
   * 🔑 요건③은 「소급해 3년 내」와 「50% 이상」이 **한 문장**이라 둘이 한 요건이다 —
   *    비율만 보고 기간을 안 보면 요건을 절반만 검증하는 것이다.
   */
  aggregationFirstTransferDate?: Date;
  /**
   * 영 §168② — 「**대주주로서** 납부하였거나 납부할 세액」(원).
   *
   * 재계산 산출세액에 포함된 **§94①3호 과세분의 산출세액**이다.
   * ⚠️ 가산세·전자신고세액공제는 산출세액이 아니므로 포함하지 않는다.
   * ⚠️ 이름이 비슷한 `priorPaidTax` 와 **다른 필드**다 — 그쪽은 **가산세 기준금액** 전용이라
   *    납부할 세액을 1원도 줄이지 않는다.
   */
  priorMajorShareholderTax?: number;

  /**
   * 영 §158②·§168② — **기신고분 합산액**(원 · 당회차 **제외**).
   *
   * 소급 3년 내에 이미 신고한 회차의 양도가액·취득가액·필요경비를 **당회차와 별도 축으로**
   * 받는다. 엔진이 STEP 4.5 에서 더한다.
   *
   * 🔴 **당회차 입력칸에 합산해 넣지 말 것.** 2026-09-14 이전 구현이 그렇게 했다가
   *    ⓐ 마법사 단계 순서에 따라 합산분이 덮어써지고(제보 — 세액 70,009,500 과소)
   *    ⓑ 모달을 두 번 확인하면 이중합산되고
   *    ⓒ 결과가 총액으로 이력에 저장돼 다음 회차가 또 더하고
   *    ⓓ 로트·환산 모드에서는 `perShareAcquisitionPrice` 를 엔진이 읽지 않아 **통째로 무시**됐다
   *    (네 증상 전부 「같은 칸 공유」라는 한 뿌리에서 나왔다).
   *    계획서 `docs/00-pm/stock-prior-aggregation-overwrite.plan.md`.
   *
   * ⚠️ **`①4다` 로 분류되고 비과세가 아닐 때만** 적용된다 — §168② 차감과 **같은 술어**를 쓴다.
   */
  priorTransferPrice?: number;
  /** 영 §158②·§168② — 기신고분 취득가액 합계(원). `priorTransferPrice` 주석 참조. */
  priorAcquisitionPrice?: number;
  /** 영 §158②·§168② — 기신고분 필요경비 합계(원). `priorTransferPrice` 주석 참조. */
  priorExpenses?: number;
  /**
   * 영 §158② — 기신고분 **주식수** 합계(주).
   *
   * 🔑 **과세표준 산식에는 쓰지 않는다.** 당회차 「단가 × 주식수」는 STEP 2 에서 이미 끝났고,
   *    기신고분은 **금액으로** 들어온다. 이 값은 요건③ 누적 양도비율의 분자·결과 표시 전용이다.
   *    여기에 더해 `shareCount` 를 부풀리면 당회차 단가 계산이 오염된다.
   */
  priorShareCount?: number;
  /**
   * 합산에 들어간 기신고 **건수** — 결과 표시 전용.
   *
   * ⚠️ **합산 여부를 가르는 축이 아니다.** 수동 입력 경로(이력이 없는 사용자)는 0으로 온다.
   */
  priorAggregationSourceCount?: number;

  // ──────────────────────────────────────────────────────────
  // 특수관계인 등 고가양도·저가양수 가격 조정 — 소득세법 §96③ · 시행령 §163⑩ (계획서 related-party-price-adjustment §3.3)
  //   키 10개는 부동산 API 본문과 같다(`RELATED_PARTY_PRICE_BODY_KEYS` 단일 소스). 상대방 미지정 = "none"(조정 없음).
  //   v1 범위(단건 · 비상장·장외 · 실가 · 매매 취득)는 `lib/calc/stock-related-party-price-scope.ts`가 판정한다.
  // ──────────────────────────────────────────────────────────
  /** 양도 상대방 — 해당 없음 / 특수관계법인 / 특수관계인(개인) / 특수관계 없는 개인 / 특수관계 없는 법인 */
  rpSaleCounterparty?: "none" | "related_corp" | "related_person" | "unrelated" | "unrelated_corp";
  /** 양도 시가(원) — 상대방을 골랐으면 필수. 자동 채움 없음 */
  rpSaleMarketValue?: number;
  /** 특수관계 없는 개인·법인 한정 — 거래관행상 정당한 사유(상증법 §35②) */
  rpSaleJustifiableReason?: "none" | "exists" | "unknown";
  /** 특수관계법인(법인세법 §67, 법 §96③1호) · 특수관계 없는 법인 + 2026.1.1. 이후 양도(배당·기타소득 처분, 법 §96③2호 나목) — 후자는 거래대가가 시가보다 높을 때만 필수 */
  rpSaleCorpDisposition?: "yes" | "no" | "unknown";
  /** 취득 상대방 */
  rpAcqCounterparty?: "none" | "related_corp" | "related_person" | "unrelated" | "unrelated_corp";
  /**
   * 상장 3시장(코스피·코스닥·코넥스) + 취득 상대방을 고른 경우 한정 — 취득 거래 장소(상증령 §26①2호). 양도 거래 장소(`isOnMarketTransaction`)와 별개다.
   * 정규장·다자간매매체결회사·미전송은 취득측 조정을 막고, 시간외시장·장외는 허용한다. 비상장·기타자산은 값이 와도 무시한다.
   * 단 취득 상대방이 `related_corp`(영 §163⑩2호)이면 §35를 거치지 않으므로 값이 와도 무시한다(정규장도 허용).
   */
  rpAcqVenue?: "regular" | "after_hours" | "ats" | "otc";
  /**
   * 상증법 §35 경로 취득 상대방(특수관계인·특수관계 없는 개인·법인) 한정 — 그 거래로 취득한 주식을 이번에 모두 양도하는가.
   * §35 증여재산가액은 거래 전체 단위(상증법 §43②)라 일부 양도는 자동 가산하지 않는다(«no»·미전송은 막는다). 특수관계법인은 값이 와도 무시.
   */
  rpAcqWholeSold?: "yes" | "no";
  /** 취득 시가(원) */
  rpAcqMarketValue?: number;
  /** 특수관계 없는 개인·법인 한정 — 거래관행상 정당한 사유(상증법 §35②) */
  rpAcqJustifiableReason?: "none" | "exists" | "unknown";
  /** 특수관계인·특수관계 없는 개인·법인 한정 — 증여세를 과세받았는지(영 §163⑩1호) */
  rpAcqGiftTaxed?: "yes" | "no" | "unknown";
  /** 특수관계법인 한정 — 법인세법 §67 소득처분 금액 유무(영 §163⑩2호) */
  rpAcqCorpDisposition?: "yes" | "no" | "unknown";
  /** 특수관계법인 + 소득처분 있음 — 처분금액(원, 사실 입력) */
  rpAcqCorpDispositionAmount?: number;

  // 상증법 §45의3~§45의5 증여의제이익 취득가액 가산 — 소득세법 시행령 §163⑩1호 (`stock-deemed-profit-45-3.ts`)
  //   둘 다 없으면 가산 없음. 하나만 오거나 범위 밖(실가·매매·단건 외)이면 엔진이 막는다.
  /** 이 주식으로 증여세를 과세받은 증여의제이익(원) */
  deemedProfit453?: number;
  /** 증여의제이익을 계산할 때(수혜법인 사업연도 말)의 보유 주식수 — 양도분 안분의 분모 */
  deemedProfit453HeldShares?: number;

  /**
   * 과세받은 증여재산가액의 취득가액 가산·차감 — 소득세법 시행령 §163⑩1호 (`stock-taxed-gift-163-10.ts`).
   * §45의3~§45의5는 위 `deemedProfit453`이 맡는다. 범위(국내·매매/증여·실가·단건) 밖이면 엔진이 막는다.
   */
  taxedGiftAdjustment?: import("./stock-taxed-gift-163-10.types").TaxedGiftAdjustmentInput;

  /**
   * 국외전출세를 납부한 주식 — 소득세법 §118의17⑤ (`stock-exit-tax-reentry.ts`). 요건을 채우면 취득가액을 출국 당시 양도가액으로 바꾼다.
   * 범위(국내·기타자산 주식·단건 취득 입력) 밖이면 엔진이 막는다.
   */
  exitTaxReentry?: {
    /** 출국일 */
    departureDate: Date;
    /** 국내에 다시 입국해 거주자가 된 날 */
    reentryDate: Date;
    /** 출국 당시 1주당 양도가액(§118의10① — 국외전출세 신고 금액, 원) */
    departurePricePerShare: number;
    /** 유학으로 출국했는가(§118의16② — 5년이 아니라 10년). 5년 초과 10년 이내 재입국이면 필수 */
    studyAbroad?: boolean;
  };

  // 양도가액 모드
  transferPriceMode: "actual" | "exchange";
  /**
   * 실가 입력 방식 (transferPriceMode === "actual" 한정).
   * - "per_share" (default): 1주당 단가 × 주식수 (현행)
   * - "total": 양도가액 합계 직접 입력 (§96① 실지거래가액, 계약서 총액 케이스)
   */
  transferActualInputMode?: "per_share" | "total";
  /** 1주당 양도가액 (transferActualInputMode === "per_share" 또는 미지정 시 필수, 원) */
  perShareTransferPrice?: number;
  /** 양도가액 합계 직접 입력 (transferActualInputMode === "total" 시 필수, 원) */
  transferTotalPrice?: number;
  exchangePropertyValue?: number;
  exchangeDebtRelief?: number;
  exchangeCash?: number;

  // 취득가액 모드
  acquisitionMode: "actual" | "sale_case" | "estimated" | "face_value";

  // ── 의제취득일 전 매수 — 영 §176의2④2호 「취득 당시 실지거래가액 + 생산자물가상승분」(Z-1) ──
  /**
   * 취득 당시 실지거래가액 1주당 (원) — **환산·매매사례 모드에서 ②를 함께 견줄 때** 쓴다.
   * 실가 모드(`acquisitionMode: "actual"`)는 이 칸 대신 기존 실가 입력(`perShareAcquisitionPrice` 등)이 ②의 기준이다.
   * 의제취득일 전 «매수»·단건 모드에서만 읽힌다. 미입력이면 ①만 계산한다(종전 동작).
   */
  preDeemedActualPricePerShare?: number;
  /**
   * 생산자물가상승 배율 직접 입력 — 취득월이 PPI 계열(1965.01~) **이전**일 때만 쓴다(계획서 Q-4).
   * 배율 = 의제취득일 직전 달 지수 ÷ 취득월 지수. 표로 산정되는 구간에서는 읽지 않는다.
   */
  preDeemedPpiRatio?: number;
  /**
   * 분할·다건 lot 모드 — 의제취득일 전 «매수» lot 의 ① 비교 방식 (영 §176의2④1호 · 계획서 stock-lot-pre-deemed-clause1).
   * 미지정이면 ②(실가 + 생산자물가상승분)만 적용한다(PR #2006 동작 — «① 미산정» 경고).
   *  - `estimated`: 상장(코스피·코스닥·코넥스) 환산 ① — 의제취득일 이전 1개월 종가평균(`acquisitionDatePriceAvg1Month`)과
   *    매도 lot별 양도 당시 기준시가(`TransferLot.transferStdPricePerShare`)로 sub-lot마다 산정.
   *    비상장·기타자산 환산은 Phase 2(⑧·⑫ 차단 — 엔진 직접 호출은 ②만 + 경고).
   *  - `sale_case`: 비상장·기타자산 매매사례가액(`acquisitionMarketSamplePrice`) — 상장 불가(영 §176의2③1호 괄호).
   *    개산공제 base 는 취득측 §165④ 보충평가(`acquisitionYear*PerShare`)다.
   * 의제 대상 lot 이 없거나 자본조정(`capitalAdjustments`)이 동반되면 무시한다(Q-6 — 경고).
   */
  preDeemedLotClause1?: "estimated" | "sale_case";

  // ── 매매사례가액 모드 (sale_case 강화 — 영§176의2③1호 비상장 한정) ──
  /** 취득 매매사례 1주당 가액 (원) — sale_case 모드 활성 시 perShareAcquisitionPrice 대신 우선 적용 가능. 양도측 매매사례가액은 없다(§96① 실지거래가액) */
  acquisitionMarketSamplePrice?: number;
  acquisitionMarketSampleDate?: Date;

  // ── 자본조정 (무상증자·감자) — 법§17② 단서·시행령 §27② ──
  capitalAdjustments?: {
    type:
      | "bonus_capital_reserve"      // 자본준비금 무상증자 (양도세 — 단가 희석)
      | "bonus_retained_earnings"    // 이익잉여금 무상증자 (의제배당 — skip)
      | "reduction_proportional"     // 비례감자·결손보전 (양도세 — 단가 상승)
      | "reduction_capital_return";  // 자본환급 무상감자 (의제배당 — skip)
    eventDate: Date;
    ratio: number;
    notes?: string;
  }[];
  perShareAcquisitionPrice?: number;

  // 환산 모드 — 상장 (1개월 종가평균)
  /** 양도일 직전 1개월 종가평균 (1주당, 원) — 모법 §99①3, 시행령 §165③ 준용 (상증령 §52의2④ 거래일 분모) */
  transferDatePriceAvg1Month?: number;
  /**
   * 취득일 직전 1개월 종가평균 (1주당, 원) — 모법 §99①3, 시행령 §165③ 준용 분자.
   *
   * 환산취득가 산식: 환산취득가 = 양도가 × (취득시 기준시가 / 양도시 기준시가)
   * 개산공제 §163⑥4: estimatedBase = acquisitionDatePriceAvg1Month × shareCount
   *
   * 일반 상장(KOSPI/KOSDAQ/KONEX) + 환산 모드 + acquiredBeforeListing=false +
   * tradingHaltAtTransfer=false 경로에서만 사용. 신규 필드 — 기존 동작 보존을 위해 optional.
   */
  acquisitionDatePriceAvg1Month?: number;

  /**
   * 양도시 기준시가 입력 방식 (UI 메타 — 산식 영향 없음).
   * "direct": 사용자가 1주당 평균을 단일 숫자로 직접 입력 (기존 동작).
   * "daily": 양도일 직전 1개월 거래일별 종가를 일자별 입력 → UI mirror 패턴으로
   *          transferDatePriceAvg1Month 자동 산정.
   * @default "direct"
   */
  transferStdInputMode?: "direct" | "daily";
  /**
   * 상장일 이후 1개월 종가(§165⑤ 계산식 첫 항) 입력 방식 (UI 메타 — 산식 영향 없음).
   * "direct": 1개월 평균을 단일 숫자로 직접 입력.
   * "daily":  거래일별 종가 표에서 파생(`resolveListingClosingAvg` — 증자·합병 절단 포함).
   * 어느 쪽이든 값은 `listingDatePriceAvg1Month`로 도달한다 — 이 필드는 **표시용**이다.
   * @default "direct"
   */
  listingStdInputMode?: "direct" | "daily";
  listingDate?: Date;
  listingDatePriceAvg1Month?: number;
  /** 취득 후 상장 §165⑤ 단서 분기 */
  acquiredBeforeListing: boolean;
  /** 양도일 거래정지·관리종목 */
  tradingHaltAtTransfer: boolean;
  /**
   * 「양도일만」 거래정지(영 §165③·⑤ — 시점별 판정). true면 취득 당시는 취득일 1개월 종가평균을 쓴다.
   * 없으면 `tradingHaltAtTransfer`는 종전대로 양·취 모두 보충평가(직접 API·저장 이력).
   * 코스닥·코넥스 + `tradingHaltAtTransfer=true`일 때만 효력(`isTransferOnlyHalt`).
   */
  tradingHaltTransferOnly?: boolean;
  /**
   * [C-1] 취득일 거래정지·관리종목 (소령 §165③ 후문 "양도일ㆍ취득일 이전 1개월" — 취득 시점).
   * true 시 취득시 기준시가만 §165④ 보충 평가(취득연도 NI/NA), 양도시 기준시가는 1개월 종가평균 유지.
   * §165⑤ 비적용 판정(계산식이 상장일 기반 취득 후 상장 전제 — plan §1.2). optional — 기존 호출부 보존.
   */
  tradingHaltAtAcquisition?: boolean;

  // 환산 모드 — 비상장 보충적 평가 (3시점: 양도일·상장일·취득일 직전 사업연도)
  transferYearNetIncomePerShare?: number;
  transferYearNetAssetPerShare?: number;
  listingYearNetIncomePerShare?: number;
  listingYearNetAssetPerShare?: number;
  acquisitionYearNetIncomePerShare?: number;
  acquisitionYearNetAssetPerShare?: number;

  // 소칙 §81④ 1호 월할 가산 — 전전연도·월수 입력은 두 경로 공용:
  //   ① §165⑤ 후단 준용 (취득 후 상장, monthlyAccrualToggle·PostListingDetailInput 중첩)
  //   ② §165⑨ 본체 (비상장 환산 양도·취득 기준시가 동일, unlistedSameBizYearToggle 아래)
  /** 취득일이 속하는 사업연도의 전전사업연도 1주당 순손익가치 (전 모드 직접 입력) */
  prePriorYearNetIncomePerShare?: number;
  /** 전전사업연도 1주당 순자산가치 */
  prePriorYearNetAssetPerShare?: number;
  /** 직전사업연도의 월수 (1~12, 미입력 시 12 — 사업연도 변경 법인 대응) */
  priorBizYearMonths?: number;
  /**
   * [B-4 §165⑨ 본체] 비상장 환산에서 양도·취득 기준시가 동일 시 동일 사업연도 취득·양도(§81④ 1호) 토글.
   * true + 전전연도 입력 시 양도 당시 기준시가를 §81④ 월할 상승분으로 보정(취득→양도 보유월수).
   * PostListingDetailInput.monthlyAccrualToggle(준용·상장)과 별개 — weighted_avg 경로 전용. default false.
   */
  unlistedSameBizYearToggle?: boolean;

  /** 장부분실 §99①4 (face_value 모드 — 양/취 모두 액면가) */
  bookLost: boolean;
  faceValuePerShare?: number;

  /**
   * [사례 49] 취득시 장부분실 — 액면가만 사용 (§99①4 후단).
   *   `usesUnlistedSupplementaryValuation(marketType)`(비상장·기타자산) `&& acquisitionMode === "estimated"` 활성 조건.
   *   양도기준시가는 §165④ 보충 평가 정상 적용 (취득시점만 액면가).
   *   기존 `bookLost`(face_value 모드, 양/취 모두 액면가)와 독립.
   *   동시 활성은 validate에서 차단.
   */
  acqFaceValueOnly?: boolean;
  /** [사례 49] 1주당 액면가 (원) — acqFaceValueOnly === true 시 필수 */
  acqFaceValuePerShare?: number;

  /**
   * **양도 당시** 평가의 순자산 단독 평가 사유 (시행령 §165④3) — 취득 당시는 `acquisitionNetAssetOnlyReason`.
   * §165④는 양도·취득 당시 기준시가를 각각 평가하고, 사유도 평가 시점의 사실이다(계획서 §14).
   * 양도일 연혁(`isNetAssetOnlyReasonInEra`) — 양측 모두 양도일 기준:
   * 가: 청산 진행·사업자 사망 (2007.2.28.~)
   * 나: 사업개시 전·1년 미만·휴폐업 (2007.2.28.~)
   * 구 다: 3년 연속 결손 (2007.2.28.~2023.2.27.)
   * 다: 주식가액 80% 이상 (지주회사형) (2023.2.28.~)
   * 라: 정관상 잔여 존속기한 3년 이내 (2023.2.28.~)
   */
  netAssetOnlyReason?:
    | "liquidation_or_owner_death"
    | "no_business_or_short_or_closed"
    | "consecutive_loss_3y"
    | "stock_holding_company"
    | "remaining_term_under_3y";
  /** **취득 당시** 평가의 순자산 단독 평가 사유 (시행령 §165④3) — 값의 범위·연혁은 `netAssetOnlyReason`과 같다 */
  acquisitionNetAssetOnlyReason?: StockTransferInput["netAssetOnlyReason"];
  /**
   * 취득 후 상장 환산(시행령 §165⑤·⑥)의 **상장일 현재** 「제4항에 따른 평가액」(환산식 분모)의 §165④3 사유.
   * 분자(취득일 현재)는 `acquisitionNetAssetOnlyReason`을 같은 뜻으로 읽는다. 연혁은 `netAssetOnlyReason`과 같다(U-14).
   */
  listingNetAssetOnlyReason?: StockTransferInput["netAssetOnlyReason"];

  // 필요경비
  expenseMode: "actual" | "estimated";
  actualExpenses?: number;

  // 신고
  filingType: "preliminary" | "final" | "revised";
  filingDate: Date;
  isElectronicFiling: boolean;
  /**
   * 신고 위반 여부 (가산세 게이트) — default "none"
   * - "none"        : 정상 신고 (가산세 0)
   * - "under_report": 과소신고 (§47의2②2 10%, 부정행위 동반 시 40%/60%)
   * - "non_report"  : 무신고 (§47의2①1 20%, 부정행위 동반 시 40%/60%)
   */
  filingViolation: "none" | "under_report" | "non_report";
  isFraudulent: boolean;
  isInternationalTransaction: boolean;
  /** 「결정할 것을 미리 알고 신고」 — 국세기본법 §48②2호·3호라목 감면 배제(무신고) */
  lateFilingNotified?: boolean;

  // ── 가산세 base 차감 항목 (국세기본법 §47조의3① 「과소신고납부세액등」) ──
  //
  // 법문의 base 는 「과소신고한 **납부세액**」이지 산출세액 전액이 아니다. 종전에는 이 셋이
  // 없어 산출세액 전액에 세율을 곱했고, 그만큼 **납세자에게 불리**했다.
  // 부동산 정본(`transfer-tax-penalty.ts` `FilingPenaltyInput`)과 같은 축이다.

  /** 당초 신고한 납부세액 — 과소신고 시 base 에서 차감. 무신고는 0 */
  originalFiledTax?: number;
  /** 기납부세액(예정신고 납부분 포함) — base 에서 차감 */
  priorPaidTax?: number;
  /** 세법에 따른 이자상당가산액 — §47조의3① 괄호로 base 에서 **제외** */
  interestSurcharge?: number;
  /**
   * 부정행위로 인한 과소신고납부세액등 — §47조의3①1호 **가목** base.
   * 법문은 「가목(부정분×40%) + 나목(그 밖×10%)을 **합한** 금액」이다.
   * ⚠️ 미입력이면 **전액을 부정행위분**으로 본다(종전 동작 유지). 무신고에는 이 분해가 없다.
   */
  fraudulentPortion?: number;

  // ── 납부지연가산세 (국세기본법 §47조의4①1호 · 국기령 §27조의4① 1일 10만분의 22) ──

  /** 미납·과소납부세액. 0 이거나 `paymentDeadline` 미입력이면 계산하지 않는다 */
  unpaidTax?: number;
  /** 법정납부기한 — 경과일수 기산점(다음 날부터) */
  paymentDeadline?: Date;
  /** 실제 납부일 — 미입력 시 계산 기준일(오늘) */
  actualPaymentDate?: Date;
  /** 신고불성실가산세 직접 입력(Q-12) — 값이 있으면 자동 금액 대신 쓴다(0도 값). 위반 선언이 있어야 적용 */
  manualFilingPenalty?: number;
  /** 납부지연가산세 직접 입력 — 미납세액·기한이 없어도 적용 */
  manualLatePaymentPenalty?: number;

  /**
   * 취득가액 **실가** 모드의 입력 방식 — 양도측 `transferActualInputMode`와 대구.
   *
   * · `per_share`(기본) — `perShareAcquisitionPrice × shareCount`
   * · `total`           — **`acquisitionTotalPrice`를 나눗셈 없이 그대로** 쓴다
   * · `lots`            — 일자별 다건. 실제 분기는 `lotMatchingDetail` 존재 여부가 **먼저**
   *                       가로채므로 이 값이 STEP 3에 도달하지 않는다(API가 lot을 합성한다).
   *
   * ⚠️ `acquisitionMode === "actual"`일 때만 의미가 있다. 환산·매매사례 모드에서 이 값이
   *   남아 있어도 무시해야 한다 — `stock-actual-acquisition.ts`가 그 게이트를 들고 있다.
   */
  acquisitionActualInputMode?: "per_share" | "lots" | "total";
  /** 취득가액 합계 직접 입력 (`acquisitionActualInputMode === "total"` 시 필수, 원) */
  acquisitionTotalPrice?: number;

  /**
   * 분할로 취득한 주식의 1주당 취득원가 입력 — 소득세법 시행령 §163①5호 · 집행기준 97-163-9.
   * 있으면 엔진이 입력 6필드에서 1주당 값을 산출해 **`perShareAcquisitionPrice`를 대체**한다(합계 입력 모드도 무시).
   * `acquisitionCause === "merger_split"` ∧ `acquisitionMode === "actual"`에서만 유효 — 그 밖의 모드에서는 남아 있어도 무시한다
   * (`stock-actual-acquisition.ts`가 그 게이트를 들고 있다). lot 축은 `AcquisitionLot.splitAcquisition`.
   */
  splitAcquisition?: import("./stock-split-acquisition.types").SplitAcquisitionInput;

  /** §103①1호 — §94② 발동 시 같은 해 부동산 그룹에서 이미 사용한 기본공제 */
  realEstateGroupBasicDeductionUsed: number;

  /**
   * 🔴 **크로스 §102② 통산 후 양도소득금액** — 부동산 ↔ 기타자산 합산 화면 전용.
   *
   * 법 §102①1호는 §94①1·2호(부동산)와 **4호**(기타자산)를 한 호에 담는데 엔진이 갈려 있어
   * 서로의 차손에 닿지 못한다. 크로스 화면이 **두 엔진의 자산을 한 배열로** 통산한 뒤
   * (`lib/calc/cross-102-2-loss-offset.ts`) 이 종목 몫의 **통산 후** 값을 여기로 돌려준다.
   *
   * 🔑 **증분이 아니라 «통산 후 값» 자체**다 — 엔진은 자기 STEP 5 산출을 이 값으로 갈아끼우기만
   *   하면 되고, 순서 의존이 생기지 않는다(계획서 §5.2).
   *
   * 🔒 크로스 경로는 **단건**이라 배분할 자산이 하나뿐이다. 다종목 합산은 자기 내부 통산
   *   (`stock-transfer-aggregate-loss-offset.ts`)이 따로 처리하므로 이 필드를 쓰지 않는다.
   *
   * 미지정이면 **현행 그대로**다(anchor W-4b).
   */
  crossLossOffsetIncome?: number;

  // ── 분할 매수·분할 양도 (선택) — split 모드 활성 시 사용 ──
  // 미입력 시 단건 모드로 호환 (acquisitionDate·shareCount·perShareAcquisitionPrice 단일 필드 사용)
  /** 분할 매수 lot 배열 */
  acquisitionLots?: AcquisitionLot[];
  /** 분할 매도 lot 배열 */
  transferLots?: TransferLot[];
  /** 취득가 산정방법 — split 모드 필수 (specific=개별법, fifo=선입선출법, moving_avg=이동평균법) */
  costAllocationMethod?: "specific" | "fifo" | "moving_avg";
  /** 개별법(specific) 모드 사용자 명시 매칭 */
  specificMatchings?: SpecificMatching[];

  /**
   * 취득 후 상장 환산 상세 입력 (§165⑤ PDF 사례 48 완전 재현).
   * unlistedDetailMode === "full" 또는 "listing_only" 시 사용.
   * "simple" 모드는 기존 4 필드(listingYearNet*PerShare 등) 사용.
   *
   * Phase A KoreanLaw 검증 2026-05-18 — Round 4 C-02·C-03 반영.
   */
  postListingDetail?: PostListingDetailInput;

  /**
   * [부담부증여 전용] 증여재산 평가액 C — 소득세법 시행령 §159①1호·2호 `A × B/C`의 분모.
   * 분자 B(채무인수액)는 별도 필드 없이 엔진 `transferPrice`(=`transferTotalPrice`)다 — §159①2호 «양도가액 = 증여가액 × B/C = B».
   *
   * 적용 대상: acquisitionMode === "estimated" 의 개산공제 base(`estimatedBase`, 취득 당시 기준시가 총액 — 시행령 §163⑥4호)에만
   * `safeMultiplyThenDivide(estimatedBase, transferPrice, C)`로 곱한다. 비율(소수)로 바꿔 곱하지 않는다 — 순환 소수 비율에서
   * 참값이 정수인 곱이 1원 과소가 된다(계획서 `docs/00-pm/stock-burdened-debt-fraction-wire.plan.md`).
   *
   * 이중 안분 금지 — acquisitionPrice(totalAcquisitionPrice)는 양도가(transferPrice=채무B) 기반
   * 환산이라 transferPrice=B 주입 시 자동으로 B/C 안분됨. 여기에 또 곱하면 이중 안분.
   *
   * actual 모드: 클라이언트가 취득가를 B/C 안분 후 perShareAcquisitionPrice로 직접 주입 → 미사용(C를 싣지 않는다).
   *
   * 범위: 0 < transferPrice(B) <= C. 실가·총액 단건 양도(`transferActualInputMode: "total"`)에서만 B=transferPrice가 성립해
   * ⑫ refine이 그 외 형태(per_share·교환·lots)를 400으로 막는다.
   * @default undefined — 일반 주식 양도(기존 동작 100% 보존, 안분하지 않는다)
   */
  burdenedGiftValuationAmount?: number;
};

// ============================================================
// 취득 후 상장 환산 상세 입력 (PDF 사례 48 3개 다이얼로그)
// ============================================================

/** PDF 사례 48 — 3개 다이얼로그 재현용 nested 입력 */
export type PostListingDetailInput = {
  /** 모드: simple = 기존 4 필드만, listing_only = 상장연도 상세, full = 80필드 모두 */
  unlistedDetailMode: "simple" | "listing_only" | "full";

  /** 상장일 이후 1개월 종가 (소령 §165⑤ — Phase A 결론) */
  closing?: {
    /** YYYY-MM-DD. 최대 32 슬롯, 가변 길이 */
    dates: string[];
    /** 원. 휴일·주말은 빈 문자열 또는 0 */
    closes: number[];
    /** 평가기준일 YYYY-MM-DD (자동 = 상장일 또는 상장일 + 1일) */
    basisDate: string;
    /** [B-5] 평가기간 중 증자·합병 발생 여부 (상증령 §52의2②2호 기간 절단 — 환산주식수 아님) */
    hasIncrease: boolean;
    /** [B-5] 증자·합병 발생일 YYYY-MM-DD — hasIncrease=true 시 필수. 이 날짜 이전 종가만 평균(발생일·이후 제외) */
    increaseDate?: string;
  };

  /** 순손익 계산서 — PDF 24행 (16 데이터행 × 2열 + 보조 4) */
  netIncome?: {
    listing: NIYear;
    acquisition: NIYear;
  };

  /** 순자산가액 계산서 — PDF 20행 (18 데이터행 × 2열 + 보조 2) */
  netAsset?: {
    listing: NAYear;
    acquisition: NAYear;
  };

  /** §81④ 월할 가산 수동 토글 (default false). 동일 사업연도 케이스. */
  monthlyAccrualToggle: boolean;
};

/**
 * 순손익 계산서 1열 (상장연도 또는 취득연도) — PDF 24행 정밀화.
 *
 * (A) 행 1~4: 가산항목 (소득금액·과오납 환급금 이자·수입배당금 익금불산입·기부금 한도초과)
 * (B) 행 5~16: 차감항목 (벌금·손금불산입 공과금·업무무관 지출 등 12행)
 * 행 17 = A − B = 순손익액
 * 행 20 = 사업연도말 주식 또는 환산주식수
 * 행 21 = 1주당 순손익액 (17÷20)
 * 행 23 = 환원율 (default 10% — 소득세법 시행규칙 §81② → 상증법 시행규칙 §17)
 * 행 24 = 1주당 가액 (21÷23)
 */
export type NIYear = {
  /** 행 1~4 (가산항목 4개) */
  addA: number[];
  /** 행 5~16 (차감항목 12개) */
  subB: number[];
  /** 행 20: 사업연도말 주식 또는 환산주식수 (주, 정수) */
  shareCount: number;
  /** 행 23: 환원율 (decimal — 0.10 = 10%) */
  discountRate: number;
};

/**
 * 순자산가액 계산서 1열 (상장연도 또는 취득연도) — PDF 20행 정밀화 (Round 4 C-01).
 *
 * 행 1 = 재무상태표상 자산가액 (자산총계)
 * 행 2~5 = 자산 가산 4행 (평가차액·법인세 유보·유상증자·기타)
 * 행 6·7 = 자산 차감 2행 (선급비용·증자일전잉여금)
 * 행 가 = 자산총계 ((1+2+3+4+5)−(6+7))
 * 행 8 = 재무상태표상 부채액
 * 행 9~14 = 부채 가산 6행 (법인세·농특세·지방소득세·배당금·퇴직급여·기타)
 * 행 15~17 = 부채 차감 3행 (제준비금·제충당금·외화환산대)
 * 행 나 = 부채총계 ((8+9+...+14)−(15+16+17))
 * 행 18 = 영업권포함전순자산가액 (가 − 나)
 * 행 19 = 영업권
 * 행 20 = 순자산가액 (18 + 19)
 */
export type NAYear = {
  /** 행 1: 재무상태표상 자산가액 */
  assetTotalRow1: number;
  /** 행 2~5: 자산 가산 4개 */
  assetAdd: number[];
  /** 행 6·7: 자산 차감 2개 */
  assetSub: number[];
  /** 행 8: 재무상태표상 부채액 */
  liabTotalRow8: number;
  /** 행 9~14: 부채 가산 6개 */
  liabAdd: number[];
  /** 행 15~17: 부채 차감 3개 */
  liabSub: number[];
  /** 행 19: 영업권 (optional, default 0) */
  goodwillRow19: number;
  /** 사업연도말 발행주식총수 (보통 NIYear.shareCount와 동일, 분할·증자 시 분리) */
  shareCount: number;
};

// ============================================================
// 분할 lot 타입 (소득세법 §104② lot별 §163⑨ 평가가액)
// ============================================================

export interface AcquisitionLot {
  /** UI key 용 UUID — 엔진은 사용 안 함 (specificMatchings 참조용) */
  id?: string;
  /** lot 자체 취득일 (gift는 수증일) */
  acquisitionDate: Date;
  shareCount: number;
  /** 1주당 단가 (원). 상속/증여 lot도 §163⑨ 평가가액을 직접 입력 */
  perShareAcquisitionPrice: number;
  /**
   * lot별 취득원인 — §104② 보유기간 기산점 분기.
   * `carryover_gift`는 §97의2①이 적용되는 증여(2025.1.1.~ 증여분 · 배우자·직계존비속).
   */
  acquisitionCause: "purchase" | "inheritance" | "gift" | "carryover_gift" | "merger_split";
  /** 상속 lot: 피상속인 취득일 (§104②1) */
  decedentAcquisitionDate?: Date;
  /** 합병·분할 lot: 종전 주식 취득일 (§104②3) */
  preMergerAcquisitionDate?: Date;
  /**
   * 이월과세 lot: 증여자 취득일 (§104②2).
   * 2024.12.31. 개정(법률 제20615호·시행 2025.1.1.)으로 §94①3호 주식등이 §97의2①에
   * 포섭되면서 신설. 단순 증여(`gift`) lot에서는 기산에 쓰지 않는다.
   */
  donorAcquisitionDate?: Date;

  // §97의2① 본체(필요경비) — lot 판. 단건 입력과 같은 의미다.
  /** ①1호 — 증여자 취득 당시 **1주당** 실지거래가액. `resolveLotAcquisitionPrice`가 읽는다. */
  donorAcquisitionPrice?: number;
  /**
   * ①2호 — 증여자 자본적지출(이 lot **전체 주식수**에 대한 총액).
   *
   * 🔑 **매도된 몫만 산입한다** — `floor(총액 × 매칭주식수 / lot 주식수)`.
   * 필요경비는 「양도한 자산」에 대응해야 하고, 영 §163의2②가 증여세를 「양도한 해당
   * 자산가액」 비율로 안분하는 것과 같은 원리다. 전액을 산입하면 lot을 나눠 팔 때
   * 팔지 않은 주식의 지출까지 차감된다.
   */
  donorCapitalExpenditure?: number;
  /**
   * ①3호 × 영 §163의2②1호 — 이 lot을 증여한 건의 증여세 **산출세액**(상증법 §56).
   *
   * ⚠️ **안분 전 값이다.** 안분 분자(「양도한 해당 자산가액」)는 엔진이
   * `매칭주식수 × lot.perShareAcquisitionPrice`(= 증여 당시 §163⑨ 평가가액)로 산출한다 —
   * lot 자체가 그 증여로 받은 주식이므로 사용자에게 따로 물을 필요가 없다.
   * 종목 축은 증여재산에 주식 외의 것이 섞일 수 있어 `transferredAssetValue`를 직접 받는다.
   */
  donorGiftTaxAmount?: number;
  /** ①3호 × 영 §163의2②3호 — 그 증여 건의 **증여세 과세가액**(상증법 §47). 안분 분모. */
  donorGiftTaxableValue?: number;
  /** ① 관계 요건 — `carryover-donor-death.ts` 판정 인자 */
  donorRelation?: "spouse" | "lineal" | "other";
  /** ① 관계 요건 — 증여자 사망 사실 */
  donorDeceased?: boolean;
  /**
   * 🔒 엔진 내부 표지 — `applyPreDeemedToLots` 가 ②(영 §176의2④2호)를 적용한 lot 에만 부여한다(1주당 ②).
   * 의제취득일 전 «매수» lot 임을 뜻하며 ①(영 §176의2④1호) 비교 대상이다. 입력(Zod)이 아니다 — 밖에서 주입하지 않는다.
   */
  preDeemedClause2PerShare?: number;
  /** 🔒 엔진 내부 표지 — 이월과세 비교 단위인 매수 건의 번호(0부터). `resolveStockCarryover`가 달고 매칭 행이 echo한다 */
  carryoverLotIndex?: number;
  /**
   * §97의2④ 가업상속공제 자산 의제 취득가액 특례 — 이 lot이 상속 원인(`inheritance`)일 때만 받는다.
   * 상속개시일 = 이 lot의 `acquisitionDate`, 상속개시일 현재 평가액 = 이 lot의 `perShareAcquisitionPrice`.
   * `decedentCapitalExpenditure`는 이 lot **전체 주식수**의 총액이다(`donorCapitalExpenditure`와 같은 규약 —
   * 매도된 몫만 `floor(총액 × 매칭주식수 ÷ lot 주식수)`로 산입한다).
   * 계획서: docs/02-design/features/fb-97-2-4-fixes.plan.md §7.7
   */
  familyBusinessInheritance?: StockFamilyBusinessInput;
  /**
   * 분할로 취득한 주식의 1주당 취득원가 입력(소득세법 시행령 §163①5호) — `acquisitionCause === "merger_split"` lot만 받는다.
   * 있으면 `prepareSplitLots`가 맨 앞에서 입력 6필드로 산출한 값으로 `perShareAcquisitionPrice`를 대체한다
   * (순서: 분할 취득원가 → 의제취득일 → 자본조정 → 매칭). `shareCount`는 분할로 교부받은 주식수와 같아야 한다.
   */
  splitAcquisition?: import("./stock-split-acquisition.types").SplitAcquisitionInput;
}

export interface TransferLot {
  id?: string;
  transferDate: Date;
  shareCount: number;
  /** 1주당 양도가액 — 합계·교환으로 입력한 일자별 다건(합성 매도 1건)에는 없다(총액이 정본) */
  perShareTransferPrice?: number;
  /** 🔒 엔진 내부 — `prepareSplitLots`가 싣는 매도 건 총액(`lot-sale-amount.ts`). 입력(Zod)이 아니다 */
  saleTotalPrice?: number;
  /**
   * 양도 당시 **1주당 기준시가** — 의제취득일 전 매수 lot ① 환산의 분모(영 §176의2②1호 · ③3호).
   * 상장: 양도일 이전 1개월 종가평균(법 §99①3). lots-only(합성 매도 lot)는 ④가 폼 전역 `transferDatePriceAvg1Month` 를 싣는다.
   * ① 환산(`preDeemedLotClause1: "estimated"`)일 때만 읽는다.
   */
  transferStdPricePerShare?: number;
}

export interface SpecificMatching {
  /** TransferLot.id 참조 */
  transferLotId: string;
  /** AcquisitionLot.id 참조 */
  acquisitionLotId: string;
  /** 이 매칭에서 차감하는 주식수 */
  shareCount: number;
}

// ============================================================
// 분할 lot 결과 타입 (lotMatchingDetail echo)
// ============================================================

export interface MatchedSubLot {
  saleDate: Date;
  saleShares: number;
  /** 1주당 양도가액 — 총액 입력이면 `floor(총액 ÷ 주식수)` 표시용이다(양도가액은 `saleAmount`) */
  perShareSalePrice: number;
  /** 이 행의 양도가액 — 총액(합계·교환) 입력일 때만. 행 합계가 총액과 같다 */
  saleAmount?: number;
  /** §104② lot별 기산점 적용된 일자 (purchase=취득일, inheritance=피상속인취득일, gift=수증일, merger_split=종전주식취득일) */
  acquisitionDate: Date;
  buyShares: number;
  perShareBuyPrice: number;
  /**
   * §97의2④ 가업상속 lot의 sub-lot **취득원가 총액** — 있으면 `buyShares × perShareBuyPrice`가 아니라 이 값이 취득가액이다.
   * 의제 취득가액은 항별 절사라 1주당으로 나누면 절사가 생기므로 총액을 따로 든다(`perShareBuyPrice`는 `floor(buyCost ÷ buyShares)` 표시용).
   * moving_avg sub-lot에는 싣지 않는다(풀 평균 단가 × 주식수).
   */
  buyCost?: number;
  holdingDays: number;
  /** < 365일 */
  isShortTerm: boolean;
  /** 양도가액 − 취득가액 (음수 가능 — 양도손실) */
  perLotGain: number;
  /** sub-lot 차익만 보고 고른 세율 — 실제 세율은 과세표준 합계로 정하므로 화면에 세율로 표시하지 않는다 */
  appliedRate: number;
  /** sub-lot별 산출세액 (절사 전, 비대주주 분기에서는 0 — 합산 단일 세율) */
  subLotTax: number;
  /**
   * 의제취득일 전 «매수» lot × ① 비교가 켜진 경우만 채워지는 echo — fifo·specific 에서 sub-lot(매수 lot × 매도 lot) 단위.
   * moving_avg 는 풀 평균이라 sub-lot 별 선택이 없다(`preDeemedClause1Summary.pooled`).
   */
  acquisitionLotId?: string;
  transferLotId?: string;
  /** 이월과세 비교 단위인 매수 건의 번호(0부터) — 그 매수 건에서 온 행에만 */
  carryoverLotIndex?: number;
  /** §97의2①2호·3호 — 이월과세가 걸린 행만. 이 행의 증여자 자본적지출과 증여세 상당액(안분 후·한도 전) */
  carryoverExpense?: {
    donorCapex: number;
    giftTax: number;
    /** 이 행에서 실제로 뺀 금액 — 필요경비에 들어간 자본적지출 + 한도 뒤 증여세(결정 Q-24). 옛 저장 결과에는 없다 */
    deducted?: number;
  };
  /** 이 행에 양도가액 비율로 나눈 공통 필요경비 — 단기·장기 세율이 갈리는 혼합 종목만(결정 Q-25). 옛 저장 결과에는 없다 */
  commonExpense?: number;
  /**
   * 매도일별 기본공제 몫에만 쓰는 금액 — 세율군별 소득과 세액 계산은 읽지 않는다(결정 Q-26·Q-27). 옛 저장 결과에는 없다
   * `common` 한 세율만 적용되는 종목의 공통 필요경비를 양도가액 비율로 나눈 몫 · `clause1` ① 정산액(음수면 차익을 늘린다)
   */
  saleDateExpense?: { common?: number; clause1?: number };
  preDeemedSelected?: "clause1" | "clause2";
  /** ① 1주당(이 매도 lot 기준) — 산정됐을 때만 */
  preDeemedClause1PerShare?: number;
  /** ② 1주당(lot 단가 — 영 §176의2④2호) */
  preDeemedClause2PerShare?: number;
}

/** 한 시점 기준시가의 §165④ 보충평가 방법 echo — 결과 카드 안내 줄의 출처 */
export interface SupplementaryStdBasis {
  isHeavyRE: boolean;
  section165_4Model: Section165_4Model;
  netAssetOnlyReason?: string;
  floorApplied: boolean;
}

/** §97의2②3호 비교표 — 적용·미적용 계산에 실제로 들어간 값 */
export interface CarryoverComparisonFigures {
  /**
   * 자본적지출·증여세 상당액은 이 단위를 적용해서 늘어난 금액이다(한도 반영 후).
   * 증여세가 음수면 이 건을 적용해 이동평균 단가가 올라 다른 증여 건의 한도와 산입액이 준 것이다.
   */
  applied: { donorCapex: number; giftTax: number; rates: number[] };
  excluded: { rates: number[] };
  /** 견준 세액 중 공통 필요경비를 보유기간이나 매도일에 따라 나눠 구한 것이 있다 — 나눈 기준(「확인 필요」 · 결정 Q-25·Q-26) */
  commonExpenseBasis?: "sale" | "shares_and_sale";
}

/** 증여 건(매수 건) 하나의 증여세 상당액 한도 — 영 §163의2② 후단 (결정 Q-23) */
export interface CarryoverGiftTaxCap {
  /** 매수 건 번호(0부터) */
  lotIndex: number;
  /** 이월과세가 걸린 행의 양도가액 합 — 1년이 지난 매도는 빠진다 */
  saleAmount: number;
  /** 그 행에서 실제로 뺀 취득가액 합 */
  acquisitionAmount: number;
  /** 취득가액이 이동평균 단가다 */
  averageCost?: true;
  /** 필요경비에 들어간 증여자 자본적지출 */
  donorCapex: number;
  /** 이 건에 나눈 공통 필요경비 */
  commonExpense: number;
  cap: number;
  /** 안분한 증여세 상당액(한도 전) */
  apportioned: number;
  /** 필요경비에 넣은 금액 = min(apportioned, cap) */
  included: number;
  /** 공통 필요경비를 나누는 기준에 따라 산입액이 달라질 수 있다 — 기준이 조문에 없어 「확인 필요」를 표시한다 */
  apportionUnconfirmed?: true;
  /**
   * 「확인 필요」에 적을 나눈 기준 — 없으면 양도가액 비율. 의제취득일 전 매수 건의 ① 정산이 실비를 가른 경우에만 싣는다.
   * `shares` 양도 주식수 비율 · `shares_and_sale` ① 몫은 양도 주식수 비율, 증여 건의 몫은 양도가액 비율
   */
  apportionBasis?: "shares" | "shares_and_sale";
}

/** 매수 건 하나의 §97의2②3호 판정 */
export interface CarryoverUnitDetail {
  /** 매수 건 번호(0부터) */
  lotIndex: number;
  giftDate: Date;
  /** 증여 주식수 — 자본조정이 있으면 조정 뒤 기준(1주당 금액·`soldShares`도 같다) */
  shareCount: number;
  /** 이번에 양도한 주식수(매칭 합계) */
  soldShares: number;
  /** 주식수·1주당 금액이 자본조정 뒤 기준인가 */
  capitalAdjusted?: true;
  outcome: "applied" | "excluded";
  /** 증여자 취득가액이 입력돼 승계할 수 있는가 */
  priceInherited: boolean;
  donorAcquisitionPricePerShare?: number;
  giftDateValuationPerShare: number;
  /** 이 건만 켜고 끈 신고 전체 결정세액 */
  appliedTotalTax: number;
  excludedTotalTax: number;
  figures: CarryoverComparisonFigures;
  /** 이 건을 적용했을 때의 증여세 상당액 한도 — 증여세가 없으면 싣지 않는다(옛 저장 결과에도 없다) */
  giftTaxCap?: CarryoverGiftTaxCap;
}

export interface StockLossOffsetPart {
  holding: "short" | "long";
  incomeBefore: number;
  fromSameGroup: number;
  fromOtherGroup: number;
  givenAway: number;
  expired: number;
  incomeAfter: number;
}

export interface LotMatchingDetail {
  method: "specific" | "fifo" | "moving_avg";
  matched: MatchedSubLot[];
  totalTransferPrice: number;
  totalAcquisitionPrice: number;
  /** 음수 가능 (양도손실) */
  totalGain: number;
  /** 단기 sub-lot 차익 합 (대주주+비SME 게이트 충족 시만 의미 있음) */
  shortTermGain: number;
  /** 장기 sub-lot 차익 합 */
  longTermGain: number;
  /** [B-3] moving_avg 이동평균 단가 — 마지막 매도 적용 단가(echo). 매도별 단가는 matched[].perShareBuyPrice */
  weightedAvgPerShare?: number;
  /**
   * §97의2①**2호** — 승계가 실제로 걸린 sub-lot들의 증여자 자본적지출 산입 합계.
   * 매칭주식수 비율로 안분한 뒤 합산한 값이며, 종목 축 `actualExpenses`에 더해져
   * §97②2호 단서의 **나목**으로 비교에 참여한다.
   */
  carryoverDonorCapex: number;
  /**
   * §97의2①**3호** — 승계 sub-lot들의 증여세 상당액 합계(영 §163의2② **안분 후·한도 전**).
   * 한도(양도가액 − §97①·②의 금액)는 필요경비가 정해진 뒤 증여 건마다 건다(`stock-carryover-gift-tax-cap.ts`).
   */
  carryoverGiftTaxApportioned: number;
  /**
   * 의제취득일 전 매수 lot ① 비교 집계 — `preDeemedLotClause1` 이 켜졌고 ctx 가 만들어졌을 때만(필요경비 정산의 입력).
   * ⚠️ 계산 echo 다 — 화면이 sub-lot 에서 다시 합산하지 않는다.
   */
  preDeemedClause1Summary?: {
    method: "estimated" | "sale_case";
    /** 의제취득일 현재 1주당 기준시가 — 환산 분자 · 개산공제 base (영 §163⑥4) */
    deemedStdPerShare: number;
    stdBasis?: SupplementaryStdBasis;
    /** 매도 주식수 합 */
    soldShares: number;
    /** ① 채택 sub-lot 의 매도 주식수 합 (moving_avg 는 풀 비율 안분이라 소수 가능 — 표시용 근삿값) */
    clause1Shares: number;
    /**
     * `clause1Shares` 가 정수가 아닐 때만 — 정확한 분수(BigInt 십진 문자열, 결과 저장을 위해 문자열).
     * 필요경비 정산(`settlePreDeemedLotExpenses`)의 개산공제 기준액·실비 몫이 이 값으로 floor 한다.
     */
    clause1SharesExact?: { numerator: string; denominator: string };
    /** 그 외(② 채택·의제 대상 아님) 매도 주식수 합 = soldShares − clause1Shares */
    otherShares: number;
    /** ① 채택 sub-lot 의 취득가액 합 (총액 floor) — 단서 비교·swap 제거분 */
    clause1Amount: number;
    /** ① 을 산정하지 못해 ②만 쓴 의제 lot 매도 주식수(양도 당시 기준시가 누락 등) — 있을 때만 */
    unresolvedShares?: number;
    /** moving_avg — 풀 평균 단가라 sub-lot 별 ①·② 선택 없이 풀 비율로 안분했다 */
    pooled: boolean;
  };
  /** §97의2④ 가업상속 lot 배정 요약 — 활성 가업 lot이 하나라도 매도에 배정됐을 때만(`familyBusinessDetail`의 입력) */
  familyBusinessSummary?: StockFamilyBusinessLotSummary;
  warnings: string[];
}

// ============================================================
// Result
// ============================================================

export type StockTransferResult = StockLateFilingEcho & StockManualPenaltyEcho & {
  /** §94 분류 결과 (8차 정정 — 비과세·비대주주 케이스 enum 보강) */
  taxCategory:
    | "listed_major"
    | "listed_non_major_in_market"
    | "listed_otc_non_major"
    | "listed_off_market_non_major"
    | "unlisted_major"
    | "unlisted_non_major"
    | "kotc_sme_mid_exempt"
    | "kotc_venture_exempt"
    | "other_asset_block_shareholder"
    | "other_asset_heavy_re"
    /**
     * §104①**9호** — 비사업용 토지 과다소유법인 주식(시행령 §167의7). 분류는 다목·라목
     * 그대로이고 **세율만** 기본세율 + 10%p라 **둘 다**에 얹히므로 2종이다.
     * 플래그가 아니라 카테고리로 둔 이유는 `stock-transfer-rate-calc.ts` 분기 주석 참조.
     */
    | "other_asset_block_shareholder_nbl"
    | "other_asset_heavy_re_nbl"
    /** §94①4호 나목 — 시설물이용권(회원권). 세율은 §104①1호(§55① 기본세율) */
    | "other_asset_facility_right"
    | "out_of_scope_foreign"
    | "foreign_stock"
    | "exit_tax";

  appliedSection94:
    | "①3가1)"
    | "①3가2)"
    | "①3나_본문"
    | "①3나_단서"
    /**
     * §94①3 가목 **어느 목에도 해당하지 않음** — 상장 비대주주의 **증권시장 내** 양도.
     *
     * 가목 1)은 「대주주가 양도하는 것」, 가목 2)는 「대주주가 아닌 자가 **증권시장에서의 거래에
     * 의하지 아니하고** 양도하는 것」이다. 비대주주가 장내에서 파는 것은 **애초에 §94①3의
     * 과세대상이 아니다**(그래서 비과세다). 종전에는 이 경우에도 `①3가1)`을 붙여
     * 「대주주 조항이 적용됐다」는 틀린 인용을 화면에 내보냈다.
     */
    | "해당없음"
    /**
     * §94①3호**다목** — 국외주식(외국법인 발행 또는 외국 시장 상장).
     * aggregate에 국외주식이 편입되면서 추가됐다. 종전에는 다목을 표현할 수단이 없어
     * 국외주식이 이 결과 타입에 들어올 수 없었다.
     */
    | "①3다"
    | "①4나"
    | "①4다"
    | "①4라"
    /**
     * §118의9 — 국외전출 **간주양도**. §94 각 호의 「양도」가 아니다.
     *
     * 별지 제84호서식(시행규칙 별지 008400)이 「양도소득(**국외전출자**)과세표준 신고 및
     * 납부계산서」로 같은 서식을 쓰므로, 국외전출세 결과가 이 타입에 실릴 수 있어야 한다.
     * 값이 없던 종전에는 `해당없음`(= 상장 비대주주 장내, 과세대상 아님)밖에 없어
     * **뜻이 정반대인 라벨**을 붙여야 했다.
     */
    | "118의9";

  section94_2Applied: boolean;
  isExempt: boolean;
  exemptReason?: "kotc_sme_mid" | "kotc_venture" | "non_major_in_market" | "share_exchange";

  /**
   * 그 회차에 **양도한** 주식수 echo — `input.shareCount` 그대로. 산식에는 쓰이지 않는다.
   *
   * 🔴 **필수 필드다.** 종전에는 결과에 수량이 아예 없어서, 이력에서 복원해야 하는 소비자가
   *    값을 얻지 못했다 — 과점주주 §158② 「기신고 이력에서 합산」이 그 때문에
   *    후보를 한 건도 못 내고 있었다(`lib/calc/stock-prior-transfer-lookup.ts`).
   *    optional 로 두면 조립 지점 누락을 컴파일러가 잡지 못하므로 필수로 둔다.
   *
   * ⚠️ **자본조정 환산 후 수량이 아니다**(`capitalAdjustmentsDetail.baseShareCount`와 구분).
   *    영 §158② 누적 양도비율의 분자는 「양도한 주식등의 수」이므로 입력 수량이 정본이다 —
   *    둘이 어긋나면 엔진이 경고를 낸다(`stock-transfer-pr2-detail.ts:91-93`).
   */
  shareCount: number;

  /**
   * 영 §158②·§168② — 기신고분 합산 내역 echo. **합산이 실제로 일어났을 때만** 실린다
   * (`clause168_2Credit` 와 같은 규약).
   *
   * 결과 화면·신고서 부기행이 「합계 = 기신고분 + 당회차분」을 보여주는 근거다.
   * 🔴 화면이 **총액에서 빼서 만들지 말 것** — 엔진이 더한 값을 그대로 읽는다.
   */
  priorAggregation?: {
    transferPrice: number;
    acquisitionPrice: number;
    expenses: number;
    shareCount: number;
    /** 합산에 들어간 기신고 건수(사용자가 모달에서 고른 수) */
    sourceCount: number;
  };

  // 양도가액
  /** 🔑 **기신고분 합산 «후» 총액**이다(신고서 07행 · 과세표준 산식 근거). */
  transferPrice: number;
  /**
   * 그 회차 **자기 몫**의 양도가액 — 기신고 합산 «전».
   *
   * 🔴 **필수 필드다.** 이력에서 이 건을 다시 기신고로 고를 때 읽는 값이 바로 이것이다.
   *    `transferPrice`(총액)를 읽으면 그 안에 든 앞 회차분이 **또** 더해진다.
   *    optional 로 두면 조립 지점 누락을 컴파일러가 잡지 못하므로 필수로 둔다
   *    (`shareCount` 를 필수로 둔 것과 같은 판단).
   *
   * 합산이 없으면 `transferPrice` 와 같은 값이다.
   */
  ownTransferPrice: number;
  transferPriceBreakdown?: { property: number; debt: number; cash: number };

  // 취득가액
  /** 🔑 **기신고분 합산 «후» 총액**이다(신고서 11행). */
  acquisitionPrice: number;
  /** 그 회차 자기 몫의 취득가액 — 합산 «전». **필수**. `ownTransferPrice` 주석 참조. */
  ownAcquisitionPrice: number;
  acquisitionMode: StockTransferInput["acquisitionMode"];
  usedEstimatedAcquisition: boolean;
  /** 환산 base (취득기준시가) */
  estimatedBase?: number;
  /** 개산공제 (취득기준시가 × 1%) */
  estimatedDeduction?: number;

  /** [B-2] §97②2호 단서 swap 발동 여부 — (환산취득가+개산공제) < (자본적지출+양도비) 시 후자를 필요경비로 */
  swapApplied?: boolean;
  /** [B-2] §97②2호 단서 비교 echo (환산 모드 + actualExpenses 입력 시만 — 비교 비발동이면 undefined) */
  swapComparison?: {
    /** 가목 = 환산취득가 + 개산공제 (§97②2호 단서 가목) */
    estimatedSide: number;
    /** 나목 = 자본적지출 + 양도비 합계 (actualExpenses 입력) */
    directSide: number;
    chosen: "estimated" | "direct";
  };

  // 평가 detail
  /** 회원권의 취득(양도) 당시 기준시가를 산식으로 구한 내역 — 산식을 쓴 경우에만 */
  facilityStdPriceDetail?: FacilityStdPriceDetail;
  /** 회원권을 2009.2.4. 전에 취득(이월과세면 증여자) — 취득 당시 값을 「시가표준액」이 아니라 「기준시가」로 부른다 */
  facilityAcquiredBefore2009?: true;

  valuationDetail?: {
    method:
      | "actual_acquisition"
      | "weighted_avg"
      | "net_asset_only"
      | "face_value"
      | "acq_face_value_only"
      | "post_listing_conversion"
      | "monthly_avg_listed"
      | "halt_acquisition_conversion"
      /** 양도일만 거래정지 — 분자=취득일 1개월 평균 · 분모=양도 당시 §165④ 보충평가 */
      | "halt_transfer_conversion"
      /** 시설물이용권 — 지방세 시가표준액 비율 환산(영 §165⑧3호·§176의2②1호) */
      | "facility_standard_value";
    weightedAvgPerShare?: number;
    /** 80% 하한 적용 여부 (§165④1 단서) — **양도**기준시가 */
    netAssetFloorApplied: boolean;
    netAssetFloorValue?: number;
    /**
     * 80% 하한 적용 여부 — **취득**기준시가 (2026-08-09 신설).
     * 양도측과 독립 발동한다(취득연도만 저수익인 경우 이쪽만 참).
     */
    acquisitionNetAssetFloorApplied?: boolean;
    finalPerShareValue: number;
    /** 환산(영 §176의2②1호) 진단 — 분자(취득시 1주당 기준시가) */
    conversionAcqStdPerShare?: number;
    /** §176의2②1호 환산 진단 — 분모(양도시 1주당 기준시가). 미입력이면 0이고 취득가도 0이다 */
    conversionTransferStd?: number;
    /** daily 모드 사용 여부 (input.transferStdInputMode echo) */
    transferDailyModeUsed?: boolean;
    /** daily 모드 자동 산정 평균 (= input.transferDatePriceAvg1Month, UI mirror된 값) */
    transferDailyAverage?: number;
    /**
     * §165⑤ 첫 항을 일자별 종가 표에서 산정했는지 (input.listingStdInputMode echo).
     * ⚠️ 평균값은 여기 두지 않는다 — `postListingDetail.listingClosingAvg1Month`가 이미
     *    같은 값을 echo한다. 두 벌로 두면 갈릴 자리가 생긴다.
     */
    listingDailyModeUsed?: boolean;

    // ── [사례 49 GAP-D] FormulaCard 입력값 직접 노출 (역산 회피) ──
    /** [사례 49] 1주당 액면가 (input.acqFaceValuePerShare echo) */
    acqFaceValuePerShare?: number;
    /** [사례 49] 1주당 순손익가치 (양도연도 echo) · [C-1] 취득연도 echo 겸용 */
    niPerShare?: number;
    /** [사례 49] 1주당 순자산가치 (양도연도 echo) · [C-1] 취득연도 echo 겸용 */
    naPerShare?: number;
    /** [사례 49] 부동산과다보유 가중치 반전 (input.isHeavyRealEstateForValuation echo) */
    isHeavyRE?: boolean;
    /**
     * §165④ 산식(양도일 연혁) — `"max"`(2000.4.3.~2007.2.27. 양도)면 결과뷰가 가중평균 대신
     * max(순손익가치, 순자산가치)를 펼친다. 보충평가를 거친 분기(비상장·거래정지)에서만 싣는다.
     */
    section165_4Model?: Section165_4Model;
    /** **양도 당시** 평가의 순자산 단독 근거 — §165④3 사유(input echo) 또는 §165⑧1호 후단 `"ra_mok_heavy_real_estate"` (`resolveNetAssetOnlyBasis`) */
    netAssetOnlyReason?: string;
    /** **취득 당시** 평가의 순자산 단독 근거 — 같은 값 집합. 취득일 거래정지 결과 카드가 읽는다 */
    acquisitionNetAssetOnlyReason?: string;
    /** [사례 49] 취득기준시가 총액 (acqFaceValuePerShare × shareCount) · [C-1] 보충평가 × shareCount 겸용 */
    acquisitionStdPriceTotal?: number;
    /**
     * [B-4 §165⑨ 본체] 양도·취득 기준시가 동일 → §81④ 1호 월할로 양도기준시가 보정 발동 시 echo.
     * 미발동(M-1·M-3·M-6) 시 undefined.
     */
    section1659Detail?: {
      /** 동일 기준시가 (= 보정 전 양도기준시가 = 취득기준시가) */
      prior: number;
      /** 전전 사업연도 평가 */
      prePrior: number;
      /** 보유월수 (취득→양도, 절상) */
      holdingMonths: number;
      /** 직전 사업연도 월수 */
      priorBizYearMonths: number;
      /** 보정된 양도기준시가 (= 환산 분모) */
      adjusted: number;
    };
  };

  /**
   * 의제취득일 전 매수 — 영 §176의2④ 「많은 것」 비교 결과 (Z-1).
   * ① = 의제취득일 현재 매매사례·환산가액(입력한 모드) / ② = 취득 당시 실가 × 생산자물가상승 배율(규칙 §85의2).
   */
  preDeemedAcquisitionDetail?: {
    /** 의제취득일 (YYYY-MM-DD) — 주식 1986-01-01 · 기타자산 1985-01-01 */
    deemedDate: string;
    /** ② 기준 실가 총액 (원) */
    actualBase: number;
    /** 배율 산정 구간 — 취득월(YYYY-MM)·의제취득일 직전 달(YYYY-MM) · 지수(2020=100) */
    acquisitionMonth: string;
    deemedPrevMonth: string;
    ppiAtAcquisition?: number;
    ppiAtDeemedPrev?: number;
    /** 배율 출처 — table: ECOS 표 · override: 사용자 직접 입력(1965.01 이전 취득) */
    ratioSource: "table" | "override";
    ratio?: number;
    /** ② 금액 (원). 산정 불가면 undefined */
    clause2Amount?: number;
    /** ① 금액 (원). 입력한 모드가 환산·매매사례이고 산정됐을 때만 */
    clause1Amount?: number;
    clause1Method?: "estimated" | "sale_case";
    /** 채택된 쪽 — 동액이면 ② (실가 방식 필요경비) */
    selected: "clause1" | "clause2";
    /** 필요경비 방식 — ② 채택 시 실비(법 §97②1호 나목) · ① 채택 시 개산공제(§97②2호) */
    expenseBasis: "actual" | "estimated";
  };

  /**
   * 분할·다건 lot — 의제취득일 전 «매수» lot 의 ②·① 비교 + 필요경비 정산 echo (계획서 stock-lot-pre-deemed-clause1).
   * ⚠️ 화면은 이 값을 그대로 쓴다 — `lotMatchingDetail.matched[]` 에서 역산하지 않는다.
   */
  preDeemedLotsDetail?: {
    /** 의제취득일 (YYYY-MM-DD) */
    deemedDate: string;
    /** ② 가 적용된 매수 lot (입력 순서 인덱스) */
    lots: {
      lotIndex: number;
      lotId?: string;
      /** 취득월 YYYY-MM */
      acquisitionMonth: string;
      /** 입력 1주당 실가 */
      originalPerShare: number;
      /** ② 1주당(floor) */
      clause2PerShare: number;
      ppiAtAcquisition: number;
      ppiAtDeemedPrev: number;
    }[];
    /** ① 비교 — 방식을 고르지 않았거나 ctx 를 만들 수 없으면 undefined(② 만) */
    clause1?: {
      method: "estimated" | "sale_case";
      deemedStdPerShare: number;
      /** 매매사례 ① — 의제취득일 기준시가(§165④ 보충평가)의 평가 방법 */
      stdBasis?: SupplementaryStdBasis;
      soldShares: number;
      clause1Shares: number;
      otherShares: number;
      clause1Amount: number;
      unresolvedShares?: number;
      pooled: boolean;
      /** ① 채택 sub-lot 이 있을 때만 — 필요경비 정산 */
      settlement?: {
        /** 입력 실비(자본적지출 + 양도비) 합계 */
        totalActualExpenses: number;
        /** 양도 주식수 비례 귀속 — ① 채택분 몫 / 그 외 몫 (잔액은 그 외 몫이 흡수) */
        clause1SideActual: number;
        otherSideActual: number;
        /** 개산공제 base = 의제일 기준시가 × ① 채택 주식수 · 개산공제 = floor(base × 1%) */
        estimatedBase: number;
        estimatedDeduction: number;
        /** §97②2호 단서 — 환산이고 ① 몫 실비 > (환산 + 개산공제)일 때 true */
        swapApplied: boolean;
        swapComparison?: { estimatedSide: number; directSide: number; chosen: "direct" | "estimated" };
        /** swap 으로 취득가액 차감에서 제외된 ① 환산 취득가액 */
        swapRemovedAcquisition: number;
        /** 최종 필요경비 = 그 외 몫 실비 + 증여자 자본적지출 + (swap ? ① 몫 실비 : 개산공제) */
        expenses: number;
      };
    };
  };

  // 매매사례가액 detail (R-1' — sale_case 강화)
  marketSampleDetail?: {
    acquisitionApplied: boolean;
    acquisitionPerShare?: number;
    /** 취득 사례 거래일 vs 취득일 차이 (일) */
    acquisitionDeltaDays?: number;
    /** ±3개월 초과 warning 발동 여부 */
    acquisitionOverThreeMonths: boolean;
    /** 회원권 감정가액(영 §176의2③2호)이면 true — 계산은 매매사례가액과 같고 이름만 다르다 */
    isAppraisal?: boolean;
    warnings: string[];
  };

  // 자본조정 detail (R-2)
  capitalAdjustmentsDetail?: {
    baseShareCount: number;
    adjustedShareCount: number;
    baseTotalCost: number;
    adjustedPerShareCost: number;
    applied: {
      type:
        | "bonus_capital_reserve"
        | "bonus_retained_earnings"
        | "reduction_proportional"
        | "reduction_capital_return";
      eventDate: Date;
      ratio: number;
      beforeShares: number;
      afterShares: number;
      skipped: boolean;
      reason?: string;
    }[];
    warnings: string[];
  };

  // [A-2] 분할 모드 lot별 자본조정 detail (단일 모드 capitalAdjustmentsDetail과 별개)
  lotCapitalAdjustmentsDetail?: {
    lotId?: string;
    /** 이월과세 비교 단위인 매수 건의 번호(0부터) */
    carryoverLotIndex?: number;
    /** 매수 건 취득일 (YYYY-MM-DD) */
    acquisitionDate?: string;
    /** 발생일 (YYYY-MM-DD) — (매수 건 × 발생) 1행. 반영한 발생이 없는 매수 건의 행에는 없다 */
    eventDate?: string;
    /** 발생일에 남아 있던 주식수 */
    beforeShares: number;
    afterShares: number;
    baseTotalCost: number;
    adjustedPerShareCost: number;
    /** §97의2①1호 증여자 총취득원가 (이월과세 lot만) — 매칭이 실제로 쓰는 단가의 기준 */
    donorBaseTotalCost?: number;
    /** 환산 후 증여자 1주당 단가 */
    adjustedDonorPerShareCost?: number;
    appliedTypes: (
      | "bonus_capital_reserve"
      | "bonus_retained_earnings"
      | "reduction_proportional"
      | "reduction_capital_return"
    )[];
    skippedReasons: string[];
  }[];

  // 기본공제 그룹
  basicDeductionGroup: "real_estate_and_other_asset" | "stock";
  /**
   * §104⑤ 본문 후단(8호·9호 동일 자산 의제) **조정액 echo** — `crossClause8TaxBase`가 입력되고
   * 이 종목이 §104①9호일 때만 만들어진다. **세액에는 반영되지 않는다**(귀속이 없다).
   */
  cross1045Adjustment?: Cross1045Adjustment;
  /**
   * [echo] 2026.12.22. 공포 개정세법 중 이 결과에 닿지만 **아직 반영하지 않은** 항목(`data/amendment-2027-notice.ts`). 세액 불변.
   * 해당이 없으면 키가 없다.
   */
  lawChangeNotices?: Amendment2027Notice[];
  /**
   * §104⑤ **크로스 조정용 호별 echo** — 이 종목이 §104① **1호**·**9호** 중 어디에 속하는지와
   * 그 과세표준·산출세액. 기타자산(§94①4호)이 아니거나 비과세면 **전부 0**이다.
   *
   * ## 왜 `cross1045Adjustment`로 부족한가
   * 그 필드는 `crossClause8TaxBase`가 **입력됐을 때만** 만들어진다. 이력 기반 교차 합산
   * (계획서 `cross-104-5-c3-ui-design.plan.md` C-3)은 **입력 없이 저장된 결과만 읽어** 두 엔진을
   * 합치므로, 조건 없이 항상 실려 있어야 한다.
   *
   * ⚠️ **단건은 「버킷」이 아니라 「이 종목」이다** — 자산이 하나뿐이라 호 판정이 곧 버킷이다.
   *   2건 이상은 aggregate의 `otherAssetComparativeTax.clause1BucketTaxBase`·`clause9TaxBase`를 쓴다.
   * 📌 `clause1BucketTax + clause9Tax === calculatedTax`(기타자산일 때). 주식 그룹이면 둘 다 0이고
   *   `calculatedTax`와 무관하다 — **주식(§94①3호)은 §104⑤ 대상이 아니기 때문**이다.
   */
  clause1BucketTaxBase: number;
  clause1BucketTax: number;
  clause9TaxBase: number;
  clause9Tax: number;

  /**
   * §102② 양도차손 통산에서 **이 종목이 흡수한** 차손 — 영 §167의2① 호별로 나눈다.
   *
   *   `lossOffsetFromSameGroup`  1호 — 차손 자산과 **같은 세율**을 적용받는 자산에서 먼저 공제
   *   `lossOffsetFromOtherGroup` 2호 — **다른 세율**군 잔여 차손을 소득 비율로 **안분** 공제
   *
   * 둘 다 **양수**다(차감액의 절댓값). 부동산 정본 `PerPropertyBreakdown`과 **같은 이름·같은
   * 부호 규약**이다 — 두 세목이 `loss-offset-core.ts`라는 한 코어를 공유하므로 표시 규약도
   * 갈라 두지 않는다.
   *
   * ⚠️ **다자산 합산 경로에서만 실린다**(`calculateStockTransferTaxAggregate`).
   *   단건 계산에는 통산 상대가 없어 `undefined`다 — 「0원 흡수」와 「통산 자체가 없음」을
   *   구분해야 결과 화면이 0원 행을 만들지 않는다(echo-field-pattern 규약).
   *
   * 📌 엔진은 이 값을 **읽지 않는다** — 표시 전용 echo다. 세액은 이미 `transferIncome`이
   *   통산 후 값으로 패치되면서 반영됐다.
   */
  lossOffsetFromSameGroup?: number;
  /**
   * **통산 «전»** 양도소득금액 — 다종목 합산에서만 실린다.
   *
   * 🔴 `transferIncome`은 통산 «후» 값으로 갈아끼워진다(`stock-transfer-aggregate.ts` —
   *   `taxBase = transferIncome − basicDeduction` 항등식을 지키기 위해서다). 그래서 통산 전
   *   값이 결과에 남지 않았고, **크로스 통산이 읽을 것이 없었다**.
   *
   * 🔑 부동산은 `income`(전) / `incomeAfterOffset`(후)를 **이미 둘 다** 준다 — 이 필드가
   *   그 쌍의 주식 쪽 짝이다. 계획서 §4.3 축 1-a.
   */
  transferIncomeBeforeOffset?: number;
  /**
   * §102② 통산에서 이 종목이 **내보낸** 차손 (흡수의 반대편). 차손 종목에만 실린다.
   * 신고서 18-1행이 가로 합계를 맞추려면 유출 쪽도 있어야 한다.
   */
  lossOffsetGivenAway?: number;
  /** 통산되지 못하고 **소멸**한 차손 (이월 불인정). 소멸이 있을 때만 실린다. */
  lossOffsetExpired?: number;
  /**
   * 단기·장기가 섞인 종목이 **다른 종목과** 통산한 경우의 세율군별 내역.
   * 종목 안 통산 행도 들어 있어 합이 위 종목 합계(종목 간 행만)와 다를 수 있다 — 합산해 종목 값을 만들지 않는다.
   */
  lossOffsetParts?: StockLossOffsetPart[];
  /**
   * §102② 통산의 **세율축**(영 §167의2①1호) — `resolveStockRateKey`의 값.
   * 크로스 통산이 `cross-loss-offset-rate-key.ts`로 번역해 부동산 축과 맞춘다. §4.3 축 1-b.
   */
  lossOffsetRateKey?: string;
  lossOffsetFromOtherGroup?: number;

  // 필요경비
  /** 🔑 **기신고분 합산 «후» 총액**이다(신고서 14행). */
  expenses: number;
  /** 그 회차 자기 몫의 필요경비 — 합산 «전». **필수**. `ownTransferPrice` 주석 참조. */
  ownExpenses: number;
  expenseMode: "actual" | "estimated";

  // 소득금액·과세표준
  transferIncome: number;
  basicDeduction: number;
  taxBase: number;

  // 세율·세액
  /** 단기분·장기분에 다른 세율이 적용된 종목은 0이다 — `mixedRateDetail`을 읽는다 */
  appliedRate: number;
  progressiveDeduction?: number;
  /** 단기분·장기분에 다른 세율이 적용된 종목만 — 세율구분별 과세표준과 세액(10원 절사 전) */
  mixedRateDetail?: {
    short: { taxBase: number; rate: number; tax: number };
    long: { taxBase: number; rate: number; progressiveDeduction: number; tax: number };
  };
  /**
   * 양도소득 산출세액. **영 §168② 차감 «후»** 값이다 — 그 조항이
   * 「차감하여 계산한 금액을 **양도소득산출세액으로 한다**」로 산출세액 자체를 정의하기 때문이다.
   * 차감 전 값과 차감액은 `clause168_2Credit` 에 echo 한다.
   */
  calculatedTax: number;
  /**
   * §94①4 다목 **요건 판정 결과** echo — 결과 카드·UI 배지가 「무엇이 미달인지」를 복원한다.
   * 다목 토글이 켜졌을 때만 싣는다.
   */
  blockShareholderGate?: BlockShareholderGateEcho;
  /**
   * 영 §168② **차감 내역** echo — 차감이 실제로 일어났을 때만 싣는다.
   *
   * ⚠️ `localDeducted` 의 근거는 §168② 이 **아니다**. 그 조항은 소득세법이고 「지방세법」에는
   *    거울 조항이 없다(§100 전문 확인). 지방세가 맞는 수로 떨어지는 것은 §92① 표가 §55① 의
   *    **정확히 1/10** 이라는 대수적 항등 덕이다 ⇒ 화면 문구는 「개인지방소득세 신고서
   *    「기신고·결정·경정세액」 정산」으로 적고 **조문을 인용하지 않는다**.
   */
  clause168_2Credit?: {
    grossCalculatedTax: number;
    deducted: number;
    localDeducted: number;
  };

  // 가산세·공제
  underReportPenalty: number;
  latePaymentPenalty: number;
  /**
   * 신고불성실가산세 기준금액 —「과소신고납부세액등」(국세기본법 §47조의3①).
   * 결정세액에서 당초 신고세액·기납부세액·이자상당가산액을 뺀 값이며, 결과 화면이
   * 「산출세액 × 세율」로 오해하지 않도록 **산식에 그대로 쓰라고** 싣는 echo 다.
   */
  penaltyBase?: number;
  /**
   * 🔴 G-12: §47조의3①1호 **가목·나목 분해** echo — 「부정행위로 인한 과소신고분」 입력 시에만.
   *
   * 결과 카드는 이것이 있으면 「가목 X × 40% + 나목 Y × 10%」로 분해해 적는다. 없으면 단일
   * 세율이다. 토글에서 세율을 파생하면 혼합 국면에서 산식이 금액을 재현하지 못한다.
   */
  fraudSplit?: FraudPortionSplit;
  electronicFilingCredit: number;
  /**
   * 결정세액 echo = 산출세액 − 세액공제(가산세 전) — `finalizeStockTax`가 계산한 값 그대로.
   * 비과세 분기는 0. 가업상속 §18의2⑩ 비교(결정세액 기준 · 계획서 Q-6)가 읽는다.
   * ⚠️ **종목 단독 값**이다 — 다종목 합산의 신고 단위 결정세액(3억 구간 합산·전자신고 1회 반영)은
   *   `StockTransferAggregateResult.totalDeterminedTax`이고 Σ 종목 값과 다를 수 있다.
   */
  determinedTax?: number;

  // 최종
  finalTax: number;
  /** 지방소득세 — 10원 미만 절사 (국고금 관리법 §47③ 준용) */
  localIncomeTax: number;
  /**
   * 지방 기준 산출세액(국세 눈금 ×10 · 영 §168② 차감 후) — §104①9호 주식의 국세 가산율이 「지방세법」 §103의3①과 다를 때만.
   * 있으면 지방소득세는 산출세액의 10%가 아니라 이 값의 10%다.
   */
  localBasis?: { calculatedTax: number; clause168_2Deducted: number };

  // 보유기간
  holdingPeriodMonths: number;
  holdingPeriodDays: number;
  isShortTermHolding: boolean;
  /**
   * 매수 건이 있는 종목(분할·일자별 다건)만 — 매칭된 매수 건의 보유기간 구성.
   * `mixed`면 `isShortTermHolding`은 false지만 단기분에는 30%가 적용될 수 있다. `holdingPeriod*`는 가장 오래 보유한 매수 건.
   */
  lotHoldingMix?: "long" | "short" | "mixed";
  /** `lotHoldingMix`와 함께 — 세율이 보유기간으로 갈리는 종목인가(비중소기업 대주주). 아니면 혼합이어도 단기 30%와 무관하다 */
  lotHoldingSplitsRate?: boolean;

  // 부동산 엔진 호환
  lthdStartDate: null;

  /** [echo] 대주주 연혁 단일세율(§104①11호 · ST-10)을 적용한 경우 그 세율과 근거. 현행 규칙이면 없다 */
  majorFlatRate?: { rate: 0.1 | 0.2; basis: string };

  /**
   * [echo] 예정신고 기한의 기준(§105①) — 1호 달 / 2호 반기(2017.12.31. 이전 양도는 분기). 국외·부담부증여는 없다
   */
  preliminaryBasis?: "month" | "quarter" | "half";

  /**
   * §157/§167의8 대주주 판정에 적용된 임계 echo
   * - 상장 3시장(kospi/kosdaq/konex): §157 임계
   * - 비상장(unlisted): §167의8①2호 임계 (F-5 확장)
   * - 기타자산(other_asset)은 undefined (§94①4 별도 트랙)
   * - buildExemptResult(비과세 조기 반환) 경로에도 동일하게 전파됨
   */
  appliedThreshold?: {
    shareRatio: number;
    /**
     * 시총 기준(원). **null = 그 시기 임계표에 시총 기준이 없다**(지분율만으로 판정 — 코스피 2014.1.1. 전 등).
     * 엔진 내부 임계표는 Infinity로 두지만 결과에는 싣지 않는다 — route `finiteJson` 가드가 Infinity를
     * 500으로 끊고, JSON 직렬화도 null로 바꾸기 때문이다(RO2612 view-stock-01).
     */
    marketCap: number | null;
    marketType: "kospi" | "kosdaq" | "konex" | "unlisted";
    /** 직전 사업연도 종료일 (ISO YYYY-MM-DD) */
    priorYearEndDate: string;
    /** 해당 임계 적용 시작일 (ISO YYYY-MM-DD) */
    fromDate: string;
    /**
     * 비상장 벤처기업 임계 적용 여부 (Phase B 신설, 2026-05-19).
     * `marketType === "unlisted" && isVentureCompany === true` 시 true → 시총 임계 40억 적용.
     * UI 결과 카드에서 violet "비상장 벤처기업 임계 적용" 배지 분기에 사용.
     */
    isVentureRule?: boolean;
    /**
     * 적용 규칙 출처 (Phase B 신설, 2026-05-19).
     * - "§157": 상장 (kospi/kosdaq/konex)
     * - "§167의8①2호": 비상장 일반
     * - "§167의8①2호_벤처": 비상장 벤처기업
     */
    ruleSource?: "§157" | "§167의8①2호" | "§167의8①2호_벤처";
    /** 합산 토글 없이 합산(비상장 · 2022.12.31. 이전 상장)을 적용해 판정이 달라졌다 */
    aggregatedWithoutToggle?: boolean;
    /**
     * F-15·F-16 (2026-05-19) — 대차주식·사모펀드 간접소유 자동 가산 적용 여부.
     * `transferDate >= 2013-02-15 && (lentSharesCount > 0 || pefIndirectSharesCount > 0)` 시 true.
     * UI 결과 카드에서 "대차주식·사모펀드 자동 가산 적용" 안내 분기.
     */
    shareAugmentationApplied?: boolean;
    /**
     * F-15·F-16 (2026-05-19) — 자동 가산된 주식수 (lentSharesCount + pefIndirectSharesCount).
     * 사용자 검증용 echo. shareAugmentationApplied === true 일 때만 의미 있음.
     */
    augmentedShares?: number;
    /**
     * F-09/F-10/F-14/F-23 (2026-05-19) — judgmentDateOverride 적용 사유 echo.
     * 값이 있으면 priorYearEndDate 대신 judgmentDateOverride 일자가 매트릭스 조회에 사용됨.
     * UI 결과 카드에 "합병등기일 기준" 등 분기 라벨 표시.
     */
    judgmentBasis?: "default" | "merger" | "split" | "split_new_entity" | "incorporation";
    /**
     * F-24 (2026-05-19) — 본인 미보유 시 자동 강제 합산 적용 여부.
     * `selfShareRatio === 0 && selfMarketCap === 0 && (combinedShareRatio > 0 || combinedMarketCap > 0)`
     * 시 `isLargestShareholderGroup` 토글 OFF여도 자동 합산 판정 강제 (기획재정부 금융세제-327, 2020.12.10.).
     * UI 결과 카드에 "본인 미보유 → 특수관계인 합산 강제" 안내 분기.
     */
    forcedCombinedJudgment?: boolean;
    /**
     * K-OTC 중소·중견 과세 제외 판정(영 §157③) — 비상장·K-OTC·중소/중견일 때만.
     * 위 `shareRatio`·`marketCap`(세율 판정 임계)과 별개다. 지분율·시가총액은 본인과 합산 중 큰 값.
     */
    kotcExclusion?: {
      shareRatio: number;
      marketCap: number;
      ratioThreshold: number;
      capThreshold: number;
      isMajor: boolean;
    };
  };

  /**
   * [echo] 특수관계인 등 고가양도·저가양수 가격 조정(소득세법 §96③ · 시행령 §163⑩) — 엔진이 양도가액·취득가액에 반영한 내역.
   * `transferPrice`·`acquisitionPrice`는 조정 **후** 값이고 조정 전 거래대가는 `sale.contractPrice`·`purchase.contractPrice`다.
   * 증권거래세는 조정 전 거래대가 기준이다(`securitiesTransactionTax`). 상대방을 고른 쪽만 싣는다(해당 없음은 키 없음).
   */
  relatedPartyPriceAdjustment?: {
    sale?: import("../../related-party-price-adjustment").RelatedPartyPriceAdjustment;
    purchase?: import("../../related-party-price-adjustment").RelatedPartyPriceAdjustment;
    /** 상장주식 취득측 조정을 적용·평가했을 때만 — 입력한 취득 거래 장소(`rpAcqVenue`). 결과 카드가 «상증령 §26①2호 대상 거래»임을 밝힌다 */
    acqVenue?: "after_hours" | "otc" | "ats";
  };

  /**
   * [echo] 상증법 §45의3~§45의5 증여의제이익 취득가액 가산(소득세법 시행령 §163⑩1호) — 입력이 있을 때만.
   * `acquisitionPrice`는 가산 **후** 값이다. addition = floor(deemedProfit × soldShares ÷ heldShares).
   */
  deemedProfit453Addition?: {
    deemedProfit: number;
    heldShares: number;
    soldShares: number;
    addition: number;
  };

  /**
   * [echo] 과세받은 증여재산가액의 취득가액 가산·차감(소득세법 시행령 §163⑩1호) — 입력이 있을 때만.
   * `acquisitionPrice`는 가감 **후** 값이다(당회차분은 `ownAcquisitionPrice`).
   */
  taxedGiftAdjustmentDetail?: import("./stock-taxed-gift-163-10.types").TaxedGiftAdjustmentDetail;

  /** [echo] 국외전출세를 납부한 주식의 취득가액(소득세법 §118의17⑤) — 입력이 있을 때만. `applied`면 `acquisitionPrice`가 출국 당시 양도가액이다 */
  exitTaxReentryDetail?: {
    applied: boolean;
    /** 적용하지 않은 사유 — `applied`면 없다 */
    reason?: "within_5_years" | "within_10_years_study" | "before_2027" | "price_lower";
    departurePricePerShare: number;
    shareCount: number;
    /** 출국 당시 양도가액 중 양도분 = 1주당 금액 × 양도 주식수 */
    departureTransferPrice: number;
    actualTransferPrice: number;
  };

  /**
   * [echo] 분할로 취득한 주식의 1주당 취득원가(소득세법 시행령 §163①5호) — 단건 입력이 적용됐을 때만.
   * 끝수 처리의 법령 근거는 확인 필요(`hasRemainder`).
   */
  splitAcquisitionDetail?: import("./stock-split-acquisition.types").SplitAcquisitionDetail;
  /** [echo] 분할 취득원가가 적용된 매수 lot별 산출(`lotId`) — lot 입력이 적용됐을 때만 */
  lotSplitAcquisitionDetails?: Array<import("./stock-split-acquisition.types").SplitAcquisitionDetail>;

  // 디버그·경고
  warnings: string[];
  appliedRules: Array<
    | "§94②우선"
    | "80%하한"
    | "80%하한미적용"
    | "단기30%"
    | "거래정지우회"
    | "취득일거래정지우회"
    | "§97②단서swap"
    | "KOTC중소중견비과세"
    | "KOTC벤처비과세"
    | "월할가산"
    | "의제취득일적용"
    /** 영 §162⑦1호 — §94①4호(기타자산) 의제취득일 1985.1.1. (주식 3호는 위 키 · ⑦3호) */
    | "의제취득일적용(기타자산)"
    /** 영 §176의2④2호 — 의제취득일 전 매수: 취득 당시 실가 + 생산자물가상승분 (Z-1) */
    | "의제취득일물가상승가산"
    | "장부분실액면가"
    | "기타자산우선§55누진"
    | "기본공제부동산그룹합산"
    // §94①4 다목 요건 게이트 (2026-09-13)
    | "다목요건충족"
    | "다목요건미충족폴백"
    // 영 §168② 대주주 기납부세액 차감
    | "§168②대주주기납부차감"
    // 영 §158② 기신고분 합산 (양도가액·취득가액·필요경비)
    | "§158②기신고합산"
    // 소득세법 §96③ 양도가액 조정 · 시행령 §163⑩ 취득가액 가산 — 특수관계인 등과의 고가양도·저가양수(실제 조정이 일어났을 때만)
    | "§96③양도가액조정"
    | "§163⑩취득가액가산"
    // 시행령 §163⑩1호 — 상증법 §45의3~§45의5 증여의제이익 중 양도분을 취득가액에 더함
    | "§163⑩1호증여의제이익가산"
    // 시행령 §163⑩1호 — 과세받은 증여재산가액(또는 그 증·감액) 중 양도분을 취득가액에 더하거나 뺌
    | "§163⑩1호증여재산가액가감"
    // 소득세법 §118의17⑤ — 국외전출세를 납부하고 5년 뒤 재입국한 거주자: 취득가액 = 출국 당시 양도가액
    | "§118의17⑤취득가액"
    // 시행령 §163①5호 — 분할로 취득한 주식의 1주당 취득원가를 입력 6필드에서 산출(단건·lot)
    | "§163①5호분할취득원가"
    | "로트개별법"
    | "로트선입선출"
    | "로트이동평균"
    | "F15F16대차사모펀드자동가산"
    | "판정기준일특수분기"
    | "본인미보유강제합산"
    /**
     * 국외주식(§94①3호다목) — §118②이 §118의2~§118의4·§118의6을 준용하는 트랙.
     * 국외 엔진이 만드는 **조문 문자열 목록은 `foreignDetail.appliedRules`**에 있다.
     * 이 union은 국내 분기 태그 집합이라 자유 문자열을 섞지 않는다.
     */
    | "국외주식§118②준용"
    /**
     * 국외전출세(§118의9) — **간주양도** 트랙. 서식 표시를 위해 결과를 이 타입으로 옮길 때 붙는다
     * (`exit-tax-filing-adapter.ts`). 국외전출 엔진의 조문 문자열 목록은 그 엔진 결과
     * (`ExitTaxResult.appliedRules`)에 그대로 남아 있고, 이 union에 섞지 않는다.
     */
    | "국외전출세§118의9"
  >;

  /**
   * 분할 매수·분할 양도 echo (split 모드 활성 시).
   * single 모드는 undefined.
   * 비과세 분기에서도 검산용으로 echo (산출세액 0이지만 lot별 차익은 표시).
   */
  lotMatchingDetail?: LotMatchingDetail;

  /**
   * 공통 필요경비를 단기분·장기분에 나눈 금액 — 몫이 두 세율군이나 두 매도일 이상에 걸치고 산출세액이 있어 「확인 필요」를 표시할 때만(결정 Q-25).
   * `basis`가 있으면 의제취득일 전 매수 건의 몫을 양도 주식수 비율로 먼저 갈랐다.
   * `saleDates`가 있으면 한 세율만 적용되는 종목이다 — 매도일(`YYYY-MM-DD`)마다 나눈 몫이고 기본공제 배분에만 쓴다(결정 Q-26).
   */
  commonExpenseSplit?: {
    short: number;
    long: number;
    basis?: "shares_and_sale";
    saleDates?: { date: string; amount: number }[];
  };

  /**
   * §97의2① 이월과세 — **왜 이 세액인가**를 결과 카드가 나란히 보여 주기 위한 상세.
   * `acquisitionCause === "carryover_gift"`(또는 lot에 이월과세가 실린) 종목에서만 채워진다.
   *
   * ⚠️ `appliedTotalTax`·`excludedTotalTax`는 **이 종목의 세액이 아니라 전체 결정세액**이다.
   * ②3호가 견주는 대상이 「양도소득 결정세액」(§92 계산순서를 거친 과세기간 단위)이기
   * 때문이다 — 종목 세액을 표시하면 사용자가 「왜 이 차액으로 갈렸는지」를 검산할 수 없다.
   */
  /** 소득세법 §97의2④ 가업상속공제 자산 — 의제 취득가액·§18의2⑩ 비교(`stock-family-business.ts`) */
  familyBusinessDetail?: StockFamilyBusinessDetail;

  carryoverDetail?: {
    /** 채택 결과 — `"applied"` = ① 적용 / `"excluded"` = ②3호 등으로 배제 */
    outcome: "applied" | "excluded";
    /** 대상 자산이 아니어서 배제 — 이 값이 있으면 A/B 비교를 하지 않았다(두 세액 0). 문구는 결과 화면이 코드로 고른다 */
    exclusionReason?: "not_eligible_asset";
    /** ① 적용 시 전체 결정세액 */
    appliedTotalTax: number;
    /** ① 미적용 시 전체 결정세액 */
    excludedTotalTax: number;
    /**
     * ②3호 비교를 실제로 수행했는가 — 국외 어댑터만 싣는다(`carryoverComparison` 유무).
     * 게이트 탈락 종목도 두 세액이 0으로 오고, 비교를 했는데 둘 다 0(양도차손 등)일 수도 있어 세액으로는 구분할 수 없다.
     * 미전달(국내)이면 카드가 종전 판정(두 세액 중 하나라도 > 0)을 쓴다.
     */
    comparisonPerformed?: boolean;
    /** ①1호 — 승계 취득가액(1주당). split 모드는 lot마다 달라 undefined. */
    donorAcquisitionPricePerShare?: number;
    /** ①1호 증여자 취득가액 산정 방식 echo — 「적용」 열 값이 실가인지 매매사례가액인지 라벨용 */
    donorAcquisitionMethod?: "actual" | "sale_case" | "estimated";
    /** 시나리오 B의 취득가액(1주당) = 증여 당시 평가액. split 모드는 undefined. */
    giftDateValuationPerShare?: number;
    /** ①2호 — 실제 산입된 증여자 자본적지출 (A 채택 시에만 > 0) */
    donorCapexIncluded: number;
    /** ①3호 — 실제 산입된 증여세 상당액 (안분·한도 반영 후. A 채택 시에만 > 0) */
    giftTaxIncluded: number;
    /** 두 세액을 만든 필요경비·세율 — 비교 단위가 1개인 종목만. 배제돼도 「적용」 열 값을 담는다(옛 저장 결과에는 없다) */
    figures?: CarryoverComparisonFigures;
    /** 매수 건별 판정 — 매수 건이 있는 종목만. 둘 이상이면 두 세액·비교표는 건별 값이 정본이다 */
    units?: CarryoverUnitDetail[];
    /** 적용한 증여 건마다 건 증여세 상당액 한도 — 매수 건이 있는 종목만(옛 저장 결과에는 없다) */
    giftTaxCaps?: CarryoverGiftTaxCap[];
    /** 신고 전체의 비교 단위 수 — 2 이상이면 비교 순서가 확인되지 않았음을 알린다(결정 Q-9) */
    filingUnitCount?: number;
    /** 적용됐지만 증여자 취득가액이 없어 평가액(장부분실이면 환산취득가액)으로 계산했으면 `false`(옛 저장 결과에는 없다) */
    priceInherited?: boolean;
    /** 채택한 계산의 취득가액이 환산취득가액이다 — 「증여받은 날의 평가액」이라고 쓰지 않는다 */
    acquisitionEstimated?: true;
    /** 적용한 증여 건에서 증여받은 날부터 1년이 지나 판 주식(매수 건 번호는 0부터) — 그 몫은 증여받은 날 기준으로 계산했다. 없으면 싣지 않는다 */
    afterOneYearSales?: { lotIndex: number; shares: number }[];
  };

  /**
   * Round 4 C-02 echo — 취득 후 상장 환산 활성 여부.
   * UI 결과 카드 PostListingDetailCard 노출 게이트.
   * Input.acquiredBeforeListing 그대로 echo.
   */
  acquiredBeforeListing: boolean;

  /**
   * Round 4 C-04 — 취득 후 상장 환산 상세 결과 (모드별 활성).
   * unlistedDetailMode 별 채움 조건:
   *   - "simple": detail = { mode, floor80NotApplied } 만
   *   - "listing_only": closing + netIncome.listing + netAsset.listing 채움
   *   - "full": 전체 채움
   */
  postListingDetail?: PostListingValuationResult;

  /**
   * 증권거래세 정보성 산출 echo (Phase 1 — 2경로 통합).
   * 양도세와 별도 납부 의무이므로 합산 금지 (정보성 표시 전용).
   * plain object (JSON-safe — memory feedback_engine_result_map_json_loss, Map 금지).
   *
   * 표시 게이트 (UI): stx && (stx.totalTax > 0 || stx.warning)
   *   - C-06 기타자산: totalTax=0이지만 warning 있음 → 표시
   *   - transferPrice=0: totalTax=0·warning 없음 → 미표시
   */
  securitiesTransactionTax?: import("../securities-transaction-tax").SecuritiesTransactionTaxResult;

  /**
   * 국외주식(§94①3호다목) 전용 값 — `taxCategory`가 `"foreign_stock"`·`"out_of_scope_foreign"`일 때만 정의된다.
   *
   * 다종목 aggregate에 국외주식이 편입되면서 추가됐다. 국내주식 결과와 **한 배열**에 담기지만
   * 종목명·통화 환율·외국납부세액처럼 국내주식에 없는 값이 있어 여기 모아 둔다
   * (평평하게 올리면 국내 종목마다 `undefined` 필드가 늘어난다).
   *
   * 🔑 `foreignTaxCreditLimit`은 **§118의6①1호 A × B / C**다. 단건은 B = C라 산출세액 전액이지만,
   *    다종목이면 종목마다 A의 일부다 — `stock-transfer-aggregate.ts`가 배분해 채운다.
   */
  foreignDetail?: {
    stockName: string;
    countryCode: string;
    shareCount: number;
    /** 분할 수령은 없을 수 있다 */
    transferExchangeRate?: number;
    /** 외화 금액·통화 echo(표시용) — 이 필드 전 이력과 분할 수령(양도 쪽)에는 없다 */
    transferPriceForeign?: number;
    acquisitionPriceForeign?: number;
    transferCurrencyCode?: string;
    acquisitionCurrencyCode?: string;
    acquisitionExchangeRate: number;
    foreignTaxExchangeRate?: number;
    /** 원화 환산 외국납부세액 */
    foreignTaxPaidKrw?: number;
    /** §118의6①1호 공제한도 = A × B / C */
    foreignTaxCreditLimit?: number;
    /** 실제 공제액 = min(외국납부세액, 한도) */
    foreignTaxCreditApplied?: number;
    /** 필요경비 산입 선택 시 산입액 */
    foreignTaxExpenseApplied?: number;
    /**
     * §118의6①1호 안분에서 이 종목에 **배분됐으나 공제에 쓰이지 않은** 한도 (echo — 산식 무영향).
     *
     * 2호(필요경비 산입)를 고른 종목과 외국세를 내지 않은 종목은 공제 대상이 아니지만,
     * 그 자산도 「해당 과세기간의 국외자산」이라 **C(분모)에는 들어간다**. 그 결과 A의 일부가
     * 그 종목에 배분되고 **아무도 쓰지 못한다**. 화면이 그 사실을 말하려면 값이 필요하다 —
     * UI에서 재계산하면 잔액 흡수 규칙까지 복제해야 해 이중 진실이 된다.
     *
     * 🟡 이 값이 0보다 크다는 것 자체가 계획서 §4.2의 **미확정 논점**(택일 단위)이 드러난 것이다.
     */
    unusedForeignTaxCreditLimit?: number;
    transferReceiptDetail?: import("./foreign-stock.types").InstallmentReceiptDetail;
    /** §97의2① 이월과세 국외 전용 echo (원화 총액·환율·통화) — 공용 `carryoverDetail`은 1주당 값이라 따로 싣는다 */
    carryover?: import("./foreign-stock.types").ForeignCarryoverDetail;
    /** §118의2 5년 요건 미충족 사유 */
    ineligibleReason?: string;
    /** 국외 엔진이 남긴 조문 근거 문자열 (상위 `appliedRules` union에 섞지 않는다) */
    appliedRules: string[];
  };

  /**
   * 국외전출세(§118의9~§118의16) 전용 값 — `taxCategory`가 `"exit_tax"`일 때만 정의된다.
   *
   * 별지 제84호서식이 국외전출자 버전을 겸하므로(시행규칙 별지 008400) 서식 표시를 위해
   * `exit-tax-filing-adapter.ts`가 채운다. **합산(aggregate) 경로에는 오지 않는다** —
   * 국외전출세는 §118의10④ 별도 그룹이라 `assertNoExitTaxItem`이 막는다.
   *
   * 여기 모인 값들은 국내 양도에 대응 항목이 **없어서** 서식 본행에 실을 수 없는 것들이다
   * (조정공제·비거주자 세액공제·보유현황 미신고 가산세·납부유예). 서식의 **조건부 행**이 읽는다.
   */
  exitDetail?: {
    /** 출국일 = 간주양도일 (§118의9①) */
    departureDate: Date;
    /**
     * 세율 구분이 **하나**일 때 그 구분(`ExitTaxResult.bucketDetails[0].bucket`) echo — 서식 01·23·24행 조문 라벨용.
     * 2호(국외주식)면 §118의11 2호 가목/나목·§94①3 다목을 인용한다(RO2612 view-stock-08). 구분 없음(전부 제외 등)이면 undefined.
     */
    rateBucket?: "clause1" | "clause2a" | "clause2b";
    /** §118의11 100분의 20 단일세율(2019.1.1. 전 출국) echo — `ExitTaxResult.flatRateBefore2019` (RO2612 view-stock-10) */
    flatRateBefore2019?: true;
    /** §118의12① 조정공제 — 실양도가 < 출국일 시가일 때만 */
    adjustmentDeduction?: number;
    /** §118의13① 외국납부세액공제 */
    foreignTaxCreditApplied?: number;
    /** §118의14① 비거주자의 국내원천소득 세액공제 */
    domesticTaxCreditApplied?: number;
    /** §118의15④ 보유현황 미신고·누락 가산세 (액면금액 2%) */
    holdingsReportPenalty?: number;
    /** §118의16① 납부유예 세액 */
    deferredTaxAmount: number;
    /** 납부유예 연수 — §118의16② 「5년(국외유학 등 … 10년)」 */
    deferralYears: number;
    /** §118의16④ 납부유예 기간에 대한 이자상당액. 일수·이자율 미입력 시 undefined */
    deferralInterest?: number;
    /** 지방 산출세액(세액공제 전) echo — `ExitTaxResult.localIncomeTaxBeforeCredit` (2호·혼합 + 경정 공제) */
    localIncomeTaxBeforeCredit?: number;
    /** 지특법 §167의2① 지방소득세 세액공제 echo — `ExitTaxResult.localIncomeTaxCredit` */
    localIncomeTaxCredit?: number;
    /**
     * 참고값 — 2호(국외주식) 과세 시에만. 소득세 (산출세액 − 경정 공제)의 10%(10원 미만 절사).
     * 2호는 `localIncomeTax`가 지방세법 §103의3⑧ 표 직독 주값이라 서식 하단의 «산출세액 × 10%» 주석이 맞지 않는다 —
     * 이 값이 있을 때만 서식이 주석을 바꾼다(1호만이면 없다 → 종전 마크업 그대로).
     */
    localIncomeTaxAlternative?: number;
  };
};

// PostListingValuationResult는 파일 상단에서 import + re-export (sibling 분리).
