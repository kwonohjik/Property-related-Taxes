/**
 * 주식 양도소득세 — 시장·대주주·기타자산 분류 모듈
 *
 * STEP 1: 과세대상 판정 (§94①3·§94①4·§94②)
 * - 시장 분류
 * - 대주주 판정 (시기별 임계 §157)
 * - 비과세 분기
 * - §94② 우선순위
 */

import type { StockTransferInput, StockTransferResult } from "./types/stock-transfer.types";
import { getMajorShareholderThreshold } from "./stock-rate-tables";
import { STOCK } from "@/lib/tax-engine/legal-codes/stock";
import { isFacilityRight } from "./stock-facility-right";
import { isNblRateDeferralWindow } from "@/lib/tax-engine/data/nbl-rate-deferral-era";
import {
  judgeBlockShareholderGate,
  BLOCK_SHAREHOLDER_REQUIREMENT_LABEL,
} from "./block-shareholder-gate";

// ============================================================
// 분류 결과 타입
// ============================================================

export interface ClassificationResult {
  taxCategory: StockTransferResult["taxCategory"];
  appliedSection94: StockTransferResult["appliedSection94"];
  section94_2Applied: boolean;
  isExempt: boolean;
  exemptReason?: StockTransferResult["exemptReason"];
  basicDeductionGroup: StockTransferResult["basicDeductionGroup"];
  appliedRules: StockTransferResult["appliedRules"];
  warnings: string[];
  /** §157·§167의8 적용된 임계 (대주주 판정 결과 표시용) */
  appliedThreshold?: {
    shareRatio: number;
    marketCap: number;
    /** Phase B 신설 (2026-05-19) — UI 배지·hint 분기용 */
    isVentureRule?: boolean;
    /** Phase B 신설 (2026-05-19) — 결과 카드 조문 라벨용 */
    ruleSource?: "§157" | "§167의8①2호" | "§167의8①2호_벤처";
  };
  /** F-15·F-16 (2026-05-19) — 대차·사모펀드 자동 가산 적용 여부 */
  shareAugmentationApplied?: boolean;
  /** F-15·F-16 (2026-05-19) — 가산된 주식수 echo */
  augmentedShares?: number;
  /** F-09/F-10/F-14/F-23 (2026-05-19) — 판정 기준일 override 적용 사유 echo */
  judgmentBasis?: "default" | "merger" | "split" | "split_new_entity" | "incorporation";
  /** F-24 (2026-05-19) — 본인 미보유 시 자동 강제 합산 적용 여부 */
  forcedCombinedJudgment?: boolean;
  /**
   * §94①4 다목 게이트 판정 echo (2026-09-13) — 다목 토글이 켜졌을 때만 실린다.
   * 통과/실패와 **어느 요건이 미달인지**를 결과 카드·UI 배지가 복원한다.
   */
  blockShareholderGate?: StockTransferResult["blockShareholderGate"];
}

// ============================================================
// 대주주 판정 (시행령 §157)
// ============================================================

/**
 * 대주주 판정 — 시기별 임계 자동 적용
 * OR 조건: 지분율 임계 OR 시총 임계 중 하나라도 충족 시 대주주
 * 판정 기준일 = priorYearEndDate (직전 사업연도 종료일)
 *
 * 적용 시장:
 * - 상장 3시장(kospi/kosdaq/konex): 시행령 §157
 * - 비상장(unlisted): 시행령 §167의8①2호
 * - 기타자산(other_asset): §94①4 별도 트랙 → 폼 토글 패스스루
 */
function judgeIsMajorShareholder(input: StockTransferInput): {
  isMajor: boolean;
  threshold: {
    shareRatio: number;
    marketCap: number;
    /** Phase B 신설 — UI 배지·hint 분기용 */
    isVentureRule?: boolean;
    /** Phase B 신설 — 결과 카드 조문 라벨용 */
    ruleSource?: "§157" | "§167의8①2호" | "§167의8①2호_벤처";
  };
  /** F-15·F-16 (2026-05-19) — 대차/사모펀드 자동 가산 적용 여부 */
  shareAugmentationApplied: boolean;
  /** F-15·F-16 (2026-05-19) — 자동 가산된 주식수 (lent + pefIndirect) */
  augmentedShares: number;
  /** F-09/F-10/F-14/F-23 (2026-05-19) — 판정 기준일 override 적용 사유 */
  judgmentBasis: "default" | "merger" | "split" | "split_new_entity" | "incorporation";
  /** F-24 (2026-05-19) — 본인 미보유 시 자동 강제 합산 적용 여부 */
  forcedCombinedJudgment: boolean;
  /** 폼 토글(isMajorShareholder)과 자동 산출값이 다른 경우 불일치 경고 */
  mismatchWarning?: string;
} {
  const { marketType, priorYearEndDate } = input;

  // 기타자산은 §94①4 별도 트랙 — 폼 토글 우선
  if (marketType === "other_asset") {
    return {
      isMajor: input.isMajorShareholder,
      threshold: { shareRatio: 0, marketCap: 0 },
      shareAugmentationApplied: false,
      augmentedShares: 0,
      judgmentBasis: "default",
      forcedCombinedJudgment: false,
    };
  }

  // F-24 (2026-05-19) — 본인 미보유 시 자동 강제 합산 분기
  // 기획재정부 금융세제-327, 2020.12.10. — 직전사업연도 종료일 본인 미보유 시 특수관계 기타주주
  // 합산하여 §157 비율·시총 판정. `isLargestShareholderGroup` 토글 OFF여도 자동 ON 강제.
  // 교재 §3장 이미지 51 Check Point ⑰.
  const forcedCombinedJudgment =
    input.selfShareRatio === 0 &&
    input.selfMarketCap === 0 &&
    (input.combinedShareRatio > 0 || input.combinedMarketCap > 0);
  const effectiveLargestGroup = input.isLargestShareholderGroup || forcedCombinedJudgment;

  /**
   * F-09/F-10/F-14/F-23 (2026-05-19) — **보유현황 측정 시점** override
   * (합병등기일·분할등기일·설립등기일 — 소령 §157⑤⑥, 신설법인은 §157①1호 괄호).
   *
   * 🔑 이 값은 **임계표 행 선택에 쓰지 않는다**(리뷰 2026-08-28 #2 정정).
   *    §157⑤는 「합병등기일 현재 **주식보유 현황**에 따른다」로 지분율·시총을 **어느 시점의
   *    값으로 볼지**만 옮긴다. 어느 개정본 임계가 유효한지는 **부칙**이 양도일로 정한다.
   *    엔진은 측정값(`selfShareRatio`·`selfMarketCap`)을 사용자 입력 그대로 받으므로,
   *    이 override의 역할은 **그 값을 어느 날 기준으로 넣어야 하는지 안내·echo**하는 것이다.
   *    교재 §3장 이미지 50·51 Check Point ②③⑦⑯.
   */
  const measurementDate = input.judgmentDateOverride ?? priorYearEndDate;
  void measurementDate; // echo는 judgmentBasis가 담당 — 계산 인자가 아님을 명시

  /**
   * 상장 3시장(§157) + 비상장(§167의8①2호) 모두 자동 산출.
   *
   * 🔑 **행 선택 인자는 「양도일」이다.** 부칙이 한결같이 「양도하는 분부터」이기 때문이다
   *    (제34061호 §2·제30395호 §2②·제26982호 §1·제24356호 §22②).
   *    종전에는 측정 시점(직전 사업연도 종료일)으로 표를 뒤져, 시행일이 4-1인 행이
   *    **다음 해 12-31에서야** 매칭됐다.
   *
   * Phase B (2026-05-19): isVentureCompany 옵션 전달 — 비상장 벤처 시총 40억 분기
   */
  const threshold = getMajorShareholderThreshold(
    marketType as "kospi" | "kosdaq" | "konex" | "unlisted",
    input.transferDate,
    // 40억 임계는 「§178①에 따라 **거래되는** 벤처기업 주식」 — 거래 방법까지 넘긴다(리뷰 #14).
    { isVentureCompany: input.isVentureCompany, isKOTCTrading: input.isKOTCTrading },
  );

  // F-15·F-16 — 대차주식·사모펀드 간접소유 자동 가산. 산식은 `computeShareRatioAugmentation`
  // 단일 소스이며 화면(major-sync·MajorShareholderBlock)도 **같은 함수**를 부른다.
  const {
    applied: shareAugmentationApplied,
    augmentedShares,
    ratioAugment,
  } = computeShareRatioAugmentation(input);

  // 적용 지분율·시총 결정 (2-step 판정)
  // 본인 단독 임계 우선, 미달 시 합산 적용
  // F-15·F-16 가산은 본인·합산 모두에 적용 (대여자·간접소유 주식이 양측 판정에 동일하게 영향)
  // F-24 (2026-05-19) — 본인 미보유 시 effectiveLargestGroup 자동 강제 합산
  const effectiveShareRatio = effectiveLargestGroup
    ? Math.max(input.selfShareRatio + ratioAugment, input.combinedShareRatio + ratioAugment)
    : input.selfShareRatio + ratioAugment;
  const effectiveMarketCap = effectiveLargestGroup
    ? Math.max(input.selfMarketCap, input.combinedMarketCap)
    : input.selfMarketCap;

  const byRatio = effectiveShareRatio >= threshold.shareRatioThreshold;
  const byCap = effectiveMarketCap >= threshold.marketCapThreshold;
  const isMajor = byRatio || byCap;

  // 폼 토글 vs 자동 산출 불일치 경고 (옵션 A: 자동 산출 우선)
  let mismatchWarning: string | undefined;
  if (input.isMajorShareholder !== isMajor) {
    mismatchWarning =
      `자동 판정과 폼 토글 입력값이 다릅니다 — 자동 산출 우선 적용 ` +
      `(자동: ${isMajor ? "대주주" : "비대주주"}, 폼: ${input.isMajorShareholder ? "대주주" : "비대주주"})`;
  }

  return {
    isMajor,
    threshold: {
      shareRatio: threshold.shareRatioThreshold,
      marketCap: threshold.marketCapThreshold,
      isVentureRule: threshold.isVentureRule,
      ruleSource: threshold.ruleSource,
    },
    shareAugmentationApplied,
    augmentedShares,
    judgmentBasis: input.judgmentBasis ?? "default",
    forcedCombinedJudgment,
    mismatchWarning,
  };
}

// ============================================================
// K-OTC 중소·중견 과세 제외 판정 (§94①3 나목 단서 · 시행령 §157③)
// ============================================================

/** 나목 단서 시행일 — 이 날 이후 양도분부터(법률 제15225호 부칙 §1·§2②). 그 전 시행본의 나목에는 단서가 없다 */
const KOTC_EXCLUSION_EFFECTIVE_DATE = new Date("2018-01-01");

/**
 * 나목 단서가 문제되는 맥락인가 — 2018.1.1. 이후 양도 + 비상장 + K-OTC + 중소·중견.
 * 폼에서는 `isKotcExclusionForm`(제4호 제외까지)을 쓴다. 양도일이 아직 없으면 날짜 조건은 보지 않는다.
 */
export function isKotcExclusionContext(o: {
  marketType: string;
  isKOTCTrading?: boolean;
  isSmallMediumEnterprise?: boolean;
  isMidsizeEnterprise?: boolean;
  transferDate?: Date;
}): boolean {
  return (
    !(o.transferDate && o.transferDate < KOTC_EXCLUSION_EFFECTIVE_DATE) &&
    o.marketType === "unlisted" &&
    o.isKOTCTrading === true &&
    (o.isSmallMediumEnterprise === true || o.isMidsizeEnterprise === true)
  );
}

export interface KotcExclusionJudgment {
  /** 판정에 쓴 지분율·시가총액(본인과 합산 중 큰 값) */
  shareRatio: number;
  marketCap: number;
  ratioThreshold: number;
  capThreshold: number;
  isMajor: boolean;
}

/**
 * §157③ 대주주 — 「§167의8①2호에도 불구하고」 합산 비율·시가총액이 §157②2호(코넥스) 기준 이상.
 *
 * 세율용 판정(`judgeIsMajorShareholder` — 10억·벤처 40억, 최대주주그룹일 때만 합산)과 **별개**다.
 * §157③은 최대주주가 아니어도 합산하므로 `isLargestShareholderGroup`을 보지 않는다.
 */
export function judgeKotcExclusionMajor(
  input: Pick<
    StockTransferInput,
    | "transferDate"
    | "selfShareRatio"
    | "selfMarketCap"
    | "combinedShareRatio"
    | "combinedMarketCap"
    | "lentSharesCount"
    | "pefIndirectSharesCount"
    | "totalIssuedShares"
  >,
): KotcExclusionJudgment {
  const threshold = getMajorShareholderThreshold("konex", input.transferDate);
  const { ratioAugment } = computeShareRatioAugmentation(input);
  const shareRatio = Math.max(input.selfShareRatio, input.combinedShareRatio) + ratioAugment;
  const marketCap = Math.max(input.selfMarketCap, input.combinedMarketCap);
  return {
    shareRatio,
    marketCap,
    ratioThreshold: threshold.shareRatioThreshold,
    capThreshold: threshold.marketCapThreshold,
    isMajor: shareRatio >= threshold.shareRatioThreshold || marketCap >= threshold.marketCapThreshold,
  };
}

// ============================================================
// 비과세 분기
// ============================================================

/**
 * 비과세 여부 판정
 * 1. 상장 비대주주 장내거래 (§94①3 가목 2) 반대해석 — 주된 비과세)
 * 2. K-OTC 중소·중견 비대주주(영 §157③) (§94①3 나목 단서 — 2018.1.1. 이후 양도)
 * 3. K-OTC 벤처기업 비대주주 (조특법 §14①7호)
 *
 * 셋 다 **§94①3호 축**이다 — 4호(기타자산)로 분류된 소득에는 적용되지 않는다(아래 인자 주석).
 */
/**
 * §94①4호(기타자산) taxCategory 집합.
 *
 * exact 매칭 — substring/`.includes` 금지([[feedback_enum_substring_match_forbidden]]).
 * `classifySection94` 의 `otherAssetCategory()` 가 만드는 네 값과 **같은 집합**이다.
 */
const SECTION_94_4_CATEGORIES: ReadonlySet<StockTransferResult["taxCategory"]> = new Set([
  "other_asset_block_shareholder",
  "other_asset_heavy_re",
  "other_asset_block_shareholder_nbl",
  "other_asset_heavy_re_nbl",
  "other_asset_facility_right",
]);

/** 분류 결과가 §94①4호(기타자산)인가 — 의제취득일(영 §162⑦1호) 등 4호 축 판정의 엔진 정본 */
export function isSection94_4Category(taxCategory: StockTransferResult["taxCategory"]): boolean {
  return SECTION_94_4_CATEGORIES.has(taxCategory);
}

function judgeExemption(
  input: StockTransferInput,
  isMajor: boolean,
  /**
   * §94① 분류 결과의 taxCategory — **기타자산(4호)으로 분류됐는지**를 본다.
   *
   * 🔴 2026-08-28 신설(리뷰 #7 — **세액 변경**) — 종전에는 이 인자가 없어서, §94②로 4호가
   * 적용된 소득에도 아래 세 갈래가 그대로 발동했다. 실측(코스피 소액주주 장내 + 부동산과다보유):
   *   taxCategory "other_asset_heavy_re" · appliedSection94 "①4라" · calculatedTax 1,365,000
   *   인데 isExempt true · finalTax 0. 같은 입력의 장외 대조군은 1,365,000 과세.
   *   더 큰 케이스(비상장 §94①4 라목 + K-OTC + 중소 + 소액주주, 양도 5억/취득 1억):
   *   현재 0 vs 정상 133,060,000 + 지방 13,306,000 — **세액이 전액 사라졌다**.
   * 다건 집계에서도 `!r.isExempt` 로 §104⑤ 비교과세 대상에서 통째로 빠진다.
   *
   * 법령 근거(둘 다 본문 실측):
   *   · 소득세법 §94②(lawId 001565) 「제1항제3호 및 제4호에 모두 해당되는 경우에는
   *     **제4호를 적용한다**」
   *   · 조특법 §14① 각 호 외의 부분(lawId 001584) 「… 양도로 발생하는 소득은 「소득세법」
   *     **제94조제1항제3호**에 따른 양도소득에 포함하지 아니한다」
   *   ⇒ 아래 세 갈래는 전부 **3호 축**이다. 4호가 적용된 소득에는 닿을 수 없다.
   *
   * 🔑 게이트를 「§94②가 발동했는가(`section94_2Applied`)」로 잡으면 안 된다 —
   *    `marketType: "other_asset"` **직접 선택**은 3호 비해당이라 ②가 발동하지 않는데
   *    (`section94_2Applied: false`) 여전히 4호 소득이다. 판별 기준은 **분류 결과**여야 한다.
   */
  taxCategory: StockTransferResult["taxCategory"],
): { isExempt: boolean; reason?: StockTransferResult["exemptReason"] } {
  const { marketType, isKOTCTrading, isVentureCompany } = input;

  // §94①4호(기타자산)로 분류된 소득 — 3호 축의 비과세는 **진입 전에 일괄 차단**한다.
  if (SECTION_94_4_CATEGORIES.has(taxCategory)) {
    return { isExempt: false };
  }

  // 1. 상장 비대주주 장내거래 → 비과세 (§94①3 가목 2) 반대해석)
  //    isOnMarketTransaction이 명시적으로 false면 장외 거래 → 가목 2) 적용 (과세)
  //    상장에서 `isKOTCTrading`은 ATS 거래다 — 조특법 §104의4가 증권시장 거래로 본다(숨은 장외 false보다 앞선다).
  if (
    (marketType === "kospi" || marketType === "kosdaq" || marketType === "konex") &&
    !isMajor &&
    (isKOTCTrading || input.isOnMarketTransaction !== false)
  ) {
    return { isExempt: true, reason: "non_major_in_market" };
  }

  // 2. 비상장 + K-OTC + 중소·중견 + §157③ 대주주 아님 → §94①3 나목 단서 비과세
  //
  // 🔑 **비상장 전용이다.** 단서의 대상은 나목 **본문**의 주식, 즉 「주권**비상장**법인의 주식등」이다.
  //    게다가 K-OTC 자체가 비상장 전용 시장이다 — 자본시장법 §286①5호는 협회 업무를
  //    「**증권시장에 상장되지 아니한 주권**의 장외매매거래」로 정의한다.
  //    ⇒ 상장주식의 K-OTC 거래는 법문상 성립하지 않는다.
  //
  // 종전에는 marketType 가드가 없어 상장주식(kospi·kosdaq·konex)에도 이 비과세가 적용됐다
  // (최종세액 2,997,500 → 0). 상장 비대주주의 장외 양도는 §94①3 **가목 2)** 과세대상이다 —
  // 가목 2)와 나목 단서는 「장외면 잡는다」 ↔ 「K-OTC면 빼준다」로 **축이 정반대**다.
  if (isKotcExclusionContext(input) && !judgeKotcExclusionMajor(input).isMajor) {
    return { isExempt: true, reason: "kotc_sme_mid" };
  }

  // 3. 장외 거래 + 벤처기업 + 비대주주 → 조특법 §14①7호 비과세
  //
  // ⚠️ **여기에는 marketType 가드를 넣지 않는다** — 2번과 요건 축이 다르다.
  //    조특법 §14①7호는 「**증권거래세법 §3조1호나목**에서 정하는 방법으로 거래되는 벤처기업 주식」이고,
  //    그 나목은 「**증권시장 밖에서** 대통령령으로 정하는 방법」이다. 위임을 끝까지 따라가면
  //    증권거래세법 시행령 §1조의2① → 자본시장법 시행령 **§78**(다자간매매체결회사 — **상장주권** 대상)
  //    **또는 §178①**(협회 K-OTC — 비상장)이다.
  //
  //    🔑 두 갈래는 **시장 축과 1:1**이다(2026-08-27 축자 확인):
  //      · 자본시장법 **§8조의2⑤** — ATS 의 매매체결대상상품은 「**증권시장에 상장된 주권**,
  //        그 밖에 대통령령으로 정하는 증권」 ⇒ 상장 전용
  //      · 자본시장법 **§286①5호** — 협회 업무는 「**상장되지 아니한 주권**의 장외매매거래」 ⇒ 비상장 전용
  //    ⇒ `isKOTCTrading` 은 「그 방법으로 거래했다」는 **자기선언 하나**면 충분하고, 어느 갈래인지는
  //      `marketType` 이 정한다. UI 라벨은 그래서 시장에 따라 갈린다(`CompanyTypeBlock`).
  //    ⇒ 상장·비상장을 가리지 않고 **거래 장소**로만 한정한다. 가드를 넣으면 법 근거 없이
  //      불리하게 적용하는 것이 된다([[feedback_no_unfavorable_application_without_legal_basis]]).
  //    상장 비대주주의 ATS 거래는 1번(조특법 §104의4)에서 이미 비과세라 여기까지 오지 않는다.
  if (isKOTCTrading && isVentureCompany && !isMajor) {
    return { isExempt: true, reason: "kotc_venture" };
  }

  return { isExempt: false };
}

// ============================================================
// §94① 3호+4호 분류 + §94② 우선순위
// ============================================================

function classifySection94(
  input: StockTransferInput,
  isMajor: boolean,
): {
  taxCategory: StockTransferResult["taxCategory"];
  appliedSection94: StockTransferResult["appliedSection94"];
  section94_2Applied: boolean;
  basicDeductionGroup: StockTransferResult["basicDeductionGroup"];
  blockShareholderGate?: StockTransferResult["blockShareholderGate"];
  /** `other_asset` 인데 4호가 어느 목으로도 성립하지 않는 상태 — ⑧⑫ 가 막아야 할 입력 */
  otherAssetWithoutAnyClause?: boolean;
  /** 비사업용 토지 비율이 50% 이상인데 양도일이 9호 유예 기간(2009.3.16.~2015.12.31.)이라 9호 세율을 적용하지 않았다 */
  nblHeavyCorpRateDeferred?: boolean;
} {
  const { marketType, isHeavyRealEstateForRate, isKOTCTrading } = input;

  /**
   * §94①4 **다목**은 요건 3종(영 §158①②)을 **전부** 통과해야 성립한다.
   *
   * 🔴 2026-09-13 신설 — 종전에는 토글 `isQualifyingBlockShareholder` **하나**가 분류를
   *    결정했고, `cumulativeTransferRatio` 는 폼·④·⑫·⑭ 다섯 층을 통과하는데도
   *    **엔진 소비처가 0건**이었다. 누적 30% 든 70% 든 undefined 든 똑같이 §55① 누진 45%
   *    였다(실측 403,860,000 동일). 누적 30% 케이스는 국세+지방 **173,646,000 과다**.
   *
   * ⚠️ **라목은 게이트 대상이 아니다** — 법 §94①4 라목은 「자산총액 80% 이상 + 영 §158⑧
   *    사업」이라 **양도비율을 요건으로 하지 않는다**. 다목이 게이트에서 떨어져도 라목이
   *    켜져 있으면 4호는 그대로 성립한다(`①4라`).
   */
  const blockShareholderGate = input.isQualifyingBlockShareholder
    ? judgeBlockShareholderGate({
        realEstateRatio: input.blockShareholderRealEstateRatio,
        ownershipRatio: input.blockShareholderOwnershipRatio,
        cumulativeTransferRatio: input.cumulativeTransferRatio,
        firstTransferDate: input.aggregationFirstTransferDate,
        transferDate: input.transferDate,
      })
    : undefined;
  /** 다목이 **실제로** 성립하는가 — 토글 AND 게이트. 하류는 이 값만 본다. */
  const isQualifyingBlockShareholder = blockShareholderGate?.passed ?? false;

  // §94①4 해당 여부 (상장·비상장 모두 적용 가능)
  const hasSection94_4 = isQualifyingBlockShareholder || isHeavyRealEstateForRate;

  /**
   * §104①**9호** — 비사업용 토지 과다소유법인 주식.
   *
   * 시행령 **§167의7**: 「법 §94①4호 **다목 또는 라목**에 해당하는 주식등으로서 해당 법인의
   * 자산총액 중 「법인세법」 §55의2②에 따른 **비사업용토지 가액 비율이 100분의 50 이상**인
   * 법인의 주식등」 ⇒ 다목·라목 **둘 다**가 대상이고, 임계는 **50% 이상**이다.
   *
   * 분류(다목/라목)는 그대로 두고 **세율만** 기본세율 + 10%p로 올린다.
   * **미입력(undefined)은 미해당**이다 — 법 근거 없이 불리하게 적용하지 않는다.
   *
   * ⚠️ 단위는 **0~1 소수**다(형제 필드 `cumulativeTransferRatio`와 동일 — UI %, API가 ×0.01).
   */
  const nblRatioReached = (input.nblRatioOfCorpAssets ?? 0) >= 0.5;
  /**
   * 9호 세율은 **양도일 2009.3.16.~2015.12.31.** 유예된다 — §104⑥(~2013.12.31.) · 제12169호 부칙 제20조(2014.1.1.~2015.12.31.)가
   * 「8호 또는 9호 자산을 …까지 양도…1호 세율」을 정한다(`data/nbl-rate-deferral-era.ts`). 부동산 8호와 달리 «지정지역» 예외는 주식에 없다.
   * 비율이 50%를 넘어도 이 기간에는 일반 기타자산 카테고리(§55① 기본세율)로 간다.
   */
  const nblHeavyCorpRateDeferred = nblRatioReached && isNblRateDeferralWindow(input.transferDate);
  const isNblHeavyCorp = nblRatioReached && !nblHeavyCorpRateDeferred;
  /** 다목/라목 카테고리에 9호를 얹는다. 9호 미해당이면 종전 그대로. */
  const otherAssetCategory = (
    isBlockShareholder: boolean,
  ): StockTransferResult["taxCategory"] =>
    isBlockShareholder
      ? isNblHeavyCorp
        ? "other_asset_block_shareholder_nbl"
        : "other_asset_block_shareholder"
      : isNblHeavyCorp
        ? "other_asset_heavy_re_nbl"
        : "other_asset_heavy_re";

  // §94①3 해당 여부
  const hasSection94_3 =
    marketType === "kospi" ||
    marketType === "kosdaq" ||
    marketType === "konex" ||
    marketType === "unlisted";

  // §94①4호 나목 — 시설물이용권. 다목 게이트·라목·9호(비사업용 토지 과다소유법인)는 이 목에 없다.
  if (isFacilityRight(input)) {
    return {
      taxCategory: "other_asset_facility_right",
      appliedSection94: "①4나",
      section94_2Applied: false,
      basicDeductionGroup: "real_estate_and_other_asset",
    };
  }

  // §94② 우선순위: 3호+4호 동시 충족 시 4호(기타자산) 강제
  if (hasSection94_3 && hasSection94_4) {
    const taxCategory = otherAssetCategory(isQualifyingBlockShareholder);
    const appliedSection94: StockTransferResult["appliedSection94"] = isQualifyingBlockShareholder
      ? "①4다"
      : "①4라";
    return {
      taxCategory,
      appliedSection94,
      section94_2Applied: true,
      // §94② 발동 시 기본공제 1호 그룹 (부동산 합산)
      basicDeductionGroup: "real_estate_and_other_asset",
      ...(blockShareholderGate ? { blockShareholderGate } : {}),
      ...(nblHeavyCorpRateDeferred ? { nblHeavyCorpRateDeferred: true } : {}),
    };
  }

  // §94①4 단독 (other_asset 직접 선택)
  if (marketType === "other_asset") {
    return {
      taxCategory: otherAssetCategory(isQualifyingBlockShareholder),
      appliedSection94: isQualifyingBlockShareholder ? "①4다" : "①4라",
      section94_2Applied: false,
      basicDeductionGroup: "real_estate_and_other_asset",
      ...(blockShareholderGate ? { blockShareholderGate } : {}),
      ...(nblHeavyCorpRateDeferred ? { nblHeavyCorpRateDeferred: true } : {}),
      // 🔴 다목이 게이트에서 떨어졌는데 라목도 꺼져 있으면 **4호가 어느 목으로도 성립하지
      //    않는다**. 그런데 이 분기는 `marketType` 만 보므로 그대로 두면 «조용히 라목»이 된다.
      //    ⑧ validate·⑫ Zod 가 막는 입력이지만(계획서 PA-3 분기표 4행 = 차단), 엔진이 그
      //    사실을 **말하지 않으면** 다른 경로(API 직접 호출)에서 침묵한다.
      //    ⇒ 플래그로 올려 `classifyStockTransfer` 가 경고를 남긴다.
      ...(!hasSection94_4 ? { otherAssetWithoutAnyClause: true } : {}),
    };
  }

  // §94①3 분류
  if (marketType === "kospi" || marketType === "kosdaq" || marketType === "konex") {
    if (isMajor) {
      return {
        taxCategory: "listed_major",
        appliedSection94: "①3가1)",
        section94_2Applied: false,
        basicDeductionGroup: "stock",
      ...(blockShareholderGate ? { blockShareholderGate } : {}),
      };
    }
    // 비대주주 — **증권시장 밖 거래**면 과세, 장내면 비과세.
    //
    // 근거: §94①3 가목 **2)** 「1)에 따른 대주주에 해당하지 아니하는 자가 **증권시장에서의
    // 거래에 의하지 아니하고** 양도하는 주식등」. 이 사실관계를 그대로 담는 목이 2)다.
    // (종전에는 가목 1)을 붙였는데, 1)은 「**대주주가** 양도하는 것」이라 정반대다.)
    //
    // 🔑 **`listed_otc_non_major` 는 더 이상 만들지 않는다**(2026-08-27 통합).
    //    종전에는 `isKOTCTrading` 이면 그 카테고리를, 장외면 `listed_off_market_non_major` 를
    //    따로 냈는데 **세율·분할모드 취급·조문이 모두 같아** 실질 중복이었다.
    //    게다가 상장주식의 K-OTC 거래는 **법문상 성립하지 않는다** — 자본시장법 §286①5호가
    //    협회 업무를 「**상장되지 아니한 주권**의 장외매매거래」로 정의한다. 상장 종목에서 그
    //    토글이 뜻하는 것은 실제로 **ATS**(§8조의2⑤ — 상장주권 대상)이고, 조특법 §104의4는
    //    ATS에서 거래된 상장주식을 **증권시장에서 거래된 것으로 보아** §94를 적용한다 ⇒ 장내다(ST-02).
    //    (union·라벨은 **저장된 이력** 때문에 남겨 둔다 — 새로 만들지 않을 뿐이다.)
    if (!isKOTCTrading && input.isOnMarketTransaction === false) {
      return {
        taxCategory: "listed_off_market_non_major",
        appliedSection94: "①3가2)",
        section94_2Applied: false,
        basicDeductionGroup: "stock",
      ...(blockShareholderGate ? { blockShareholderGate } : {}),
      };
    }
    // 장내 비대주주 → 비과세 (exemption에서 처리되지만 분류는 여기서)
    //
    // 가목 1)은 대주주, 2)는 비대주주의 **장외** 양도다. 비대주주의 **장내** 양도는
    // §94①3 어느 목에도 해당하지 않는다 — 과세대상이 아니어서 비과세인 것이다.
    // 종전에는 `①3가1)`을 붙여 「대주주 조항 적용」이라는 틀린 인용을 화면에 냈다.
    return {
      taxCategory: "listed_non_major_in_market",
      appliedSection94: "해당없음",
      section94_2Applied: false,
      basicDeductionGroup: "stock",
      ...(blockShareholderGate ? { blockShareholderGate } : {}),
    };
  }

  // 비상장
  if (marketType === "unlisted") {
    return {
      taxCategory: isMajor ? "unlisted_major" : "unlisted_non_major",
      appliedSection94: "①3나_본문",
      section94_2Applied: false,
      basicDeductionGroup: "stock",
      ...(blockShareholderGate ? { blockShareholderGate } : {}),
    };
  }

  // fallback (해외주식 등 스코프 외)
  return {
    taxCategory: "out_of_scope_foreign",
    appliedSection94: "①3나_본문",
    section94_2Applied: false,
    basicDeductionGroup: "stock",
      ...(blockShareholderGate ? { blockShareholderGate } : {}),
  };
}

// ============================================================
// 외국·국외전출세 도메인 판정 헬퍼
// ============================================================

/**
 * 해외주식·국외전출세 도메인 여부 판정.
 *
 * 이들은 `foreign-stock.ts` / `exit-tax.ts` 독립 엔진에서 처리되며,
 * `classifyStockTransfer()` 본 흐름(§94 분류·§157 대주주·§94②) 적용 대상 아님.
 *
 * - `foreign_stock` (소득세법 §94①3호다목 · §118②이 준용하는 §118의2~§118의4·§118의6): foreign-stock.ts
 * - `exit_tax` (소득세법 §118의9~§118의16): exit-tax.ts
 * - `out_of_scope_foreign` (legacy): classifyStockTransfer 내 차단 분기 유지
 */
/**
 * F-15·F-16 — 대차주식·사모펀드 간접소유 **지분율 가산** (시행령 §157, 2013.2.15. 이후).
 * 교재 §3장 이미지 51 Check Point ⑧·⑨.
 *
 * 🔑 이 산식은 **엔진과 화면이 공유한다**. 화면이 따로 구현하면 같은 술어를 다른 인자로
 *    부르게 되어 판정이 갈린다([[feedback_shared_predicate_argument_parity]]) — 비상장 벤처
 *    40억 임계에서 실제로 겪은 사고다. 화면은 `computeAutoIsMajor`·`MajorShareholderBlock`
 *    에서 이 함수를 import해 쓴다.
 *
 * 가산은 **본인·합산 양쪽**에 적용된다(대여자·간접소유 주식이 양측 판정에 동일하게 영향).
 * 시가총액 가산은 가격이 외부 의존이라 사용자 입력 책임이다(UI hint 안내).
 */
export function computeShareRatioAugmentation(input: {
  transferDate: Date;
  lentSharesCount?: number;
  pefIndirectSharesCount?: number;
  totalIssuedShares: number;
}): { applied: boolean; augmentedShares: number; ratioAugment: number } {
  const F15_F16_EFFECTIVE_DATE = new Date("2013-02-15");
  const lent = input.lentSharesCount ?? 0;
  const pef = input.pefIndirectSharesCount ?? 0;
  const rawAugment = lent + pef;
  const applied =
    input.transferDate >= F15_F16_EFFECTIVE_DATE &&
    rawAugment > 0 &&
    input.totalIssuedShares > 0;
  // 적용 안 됐을 때는 augmentedShares 도 0 (UI 결과 카드 혼동 방지)
  const augmentedShares = applied ? rawAugment : 0;
  const ratioAugment = applied ? augmentedShares / input.totalIssuedShares : 0;
  return { applied, augmentedShares, ratioAugment };
}

export function isForeignTaxCategory(
  marketType: StockTransferInput["marketType"] | string | undefined
): boolean {
  return (
    marketType === "foreign_stock" ||
    marketType === "exit_tax" ||
    marketType === "out_of_scope_foreign"
  );
}

// ============================================================
// 메인 분류 함수
// ============================================================

export function classifyStockTransfer(input: StockTransferInput): ClassificationResult {
  const warnings: string[] = [];
  const appliedRules: StockTransferResult["appliedRules"] = [];

  // 해외주식·국외전출세 차단 (독립 엔진 도메인)
  if (isForeignTaxCategory(input.marketType)) {
    warnings.push(STOCK.SECTION_94_1_3_DA + " — 해외주식은 별도 도메인");
    return {
      taxCategory: "out_of_scope_foreign",
      appliedSection94: "①3나_본문",
      section94_2Applied: false,
      isExempt: false,
      basicDeductionGroup: "stock",
      appliedRules,
      warnings,
    };
  }

  // 대주주 판정
  const {
    isMajor,
    threshold,
    mismatchWarning,
    shareAugmentationApplied,
    augmentedShares,
    judgmentBasis,
    forcedCombinedJudgment,
  } = judgeIsMajorShareholder(input);
  if (mismatchWarning) {
    warnings.push(mismatchWarning);
  }
  // F-15·F-16 (2026-05-19) — 자동 가산 적용 시 appliedRules에 명시
  if (shareAugmentationApplied) {
    appliedRules.push("F15F16대차사모펀드자동가산");
  }
  // F-09/F-10/F-14/F-23 (2026-05-19) — 판정 기준일 override 적용 시 appliedRules에 명시
  if (judgmentBasis !== "default") {
    appliedRules.push("판정기준일특수분기");
  }
  // F-24 (2026-05-19) — 본인 미보유 강제 합산 시 appliedRules에 명시
  if (forcedCombinedJudgment) {
    appliedRules.push("본인미보유강제합산");
  }

  // §94① 분류
  const classResult = classifySection94(input, isMajor);

  // §94①4 다목 게이트 — 실패 시 **경고 + 규칙 표기**. 세액은 §94①3호(폴백)로 간다.
  if (classResult.blockShareholderGate && !classResult.blockShareholderGate.passed) {
    const labels = classResult.blockShareholderGate.failed
      .map((r) => BLOCK_SHAREHOLDER_REQUIREMENT_LABEL[r])
      .join(" · ");
    warnings.push(
      `§94①4 다목(과점주주) 요건 미충족 — 미달 항목: ${labels}. ` +
        `기타자산이 아니라 §94①3호(주식) 세율로 계산합니다.`,
    );
    appliedRules.push("다목요건미충족폴백");
  } else if (classResult.blockShareholderGate?.passed) {
    appliedRules.push("다목요건충족");
  }
  // 9호 세율 유예(양도일 기준) — 비율이 50%를 넘는데 중과를 적용하지 않은 이유를 알린다.
  if (classResult.nblHeavyCorpRateDeferred) {
    warnings.push(
      "비사업용 토지 과다소유법인 주식(§104①9호)이지만 양도일이 유예 기간(2009.3.16.~2015.12.31.)이라 " +
        "9호 세율(기본세율 +10%p)을 적용하지 않고 §104①1호 세율(§55① 기본세율)로 계산합니다" +
        "(소득세법 §104⑥ · 법률 제12169호 부칙 제20조).",
    );
  }
  // 🔴 `other_asset` 인데 다목·라목 어느 쪽도 성립하지 않는 입력 — ⑧⑫ 가 막아야 한다.
  if (classResult.otherAssetWithoutAnyClause) {
    warnings.push(
      "기타자산(§94①4)으로 선택됐으나 다목·라목 어느 요건도 충족하지 않습니다 — " +
        "시장 유형(상장·비상장)을 선택해 §94①3호로 계산하세요.",
    );
  }

  // §94② 우선 적용 시 appliedRules에 추가
  if (classResult.section94_2Applied) {
    appliedRules.push("§94②우선");
    appliedRules.push("기타자산우선§55누진");
    if (classResult.basicDeductionGroup === "real_estate_and_other_asset") {
      appliedRules.push("기본공제부동산그룹합산");
    }
  }

  // 비과세 분기 — **분류 결과를 넘긴다**. 4호(기타자산) 소득에는 3호 축 비과세가 닿지 않는다.
  const exemptionResult = judgeExemption(input, isMajor, classResult.taxCategory);

  let taxCategory = classResult.taxCategory;
  let appliedSection94 = classResult.appliedSection94;

  if (exemptionResult.isExempt && exemptionResult.reason === "kotc_sme_mid") {
    taxCategory = "kotc_sme_mid_exempt";
    appliedSection94 = "①3나_단서";
    appliedRules.push("KOTC중소중견비과세");
  } else if (exemptionResult.isExempt && exemptionResult.reason === "kotc_venture") {
    taxCategory = "kotc_venture_exempt";
    appliedRules.push("KOTC벤처비과세");
  }

  return {
    taxCategory,
    appliedSection94,
    section94_2Applied: classResult.section94_2Applied,
    isExempt: exemptionResult.isExempt,
    exemptReason: exemptionResult.reason,
    basicDeductionGroup: classResult.basicDeductionGroup,
    appliedRules,
    warnings,
    appliedThreshold: threshold,
    shareAugmentationApplied,
    augmentedShares,
    judgmentBasis,
    forcedCombinedJudgment,
    ...(classResult.blockShareholderGate
      ? { blockShareholderGate: classResult.blockShareholderGate }
      : {}),
  };
}
