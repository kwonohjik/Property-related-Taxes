/**
 * 지분율 가산(대차·사모펀드)과 K-OTC 중소·중견 과세 제외 판정 — `stock-classification.ts`에서 옮겼다(800줄 정책, 순수 이동).
 * 바깥에서는 종전처럼 `stock-classification`에서 import 한다(재수출).
 */
import type { StockTransferInput } from "./types/stock-transfer.types";
import { getMajorShareholderThreshold } from "./stock-rate-tables";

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
