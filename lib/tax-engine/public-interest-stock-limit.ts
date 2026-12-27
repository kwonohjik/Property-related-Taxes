/**
 * 공익법인 출연 특수관계법인 주식 한도 자동계산 (상증법 §16②)
 *
 * §16②2호: 출연 주식등 + §16②1호 합산분이 발행주식총수등 × 유형별 비율 초과 시
 *   초과분 가액을 상속세 과세가액에 산입.
 *   비율 — 본문 10% / 가목 20%(의결권 미행사+자선·장학·사회복지) / 나목·다목 5%.
 * (KoreanLaw §16② 원문 직접 확인 2026-06-19)
 *
 * 위 비율은 2021.1.1. 이후 개시하는 사업연도분이다. 그 전은 5%·성실공익법인 10%(2008.1.1. 이후 출연)·
 * 20%(2018.1.1. 이후 출연). 출연은 상속개시일부터 신고기한까지(§16①)라, 시행일이 그 사이에 걸리면(2007·2017·
 * 2020~2021) 상속개시일만으로 확정되지 않는다 — 2007·2017은 고른 유형대로 계산한 뒤 알리고, 2020~2021은 출연받은
 * 사업연도의 답(relatedStockBusinessYear)을 ⑧·⑫에서 먼저 요구한다. 신고기한은 6개월·9개월(§67④)로
 * 갈리고 국세기본법 §5①로 늘어난다. 「부득이한 사유」로 출연기한이 더 늦어지는 경우(§16①)는 입력이 없어 보지 않는다.
 *
 * 정수 연산: 한도주식수 = floor(발행총수 × 정수퍼센트 / 100) (float 누적 회피).
 *   초과액 = safeMultiply(초과주식수, 주당평가액) — overflow BigInt fallback.
 */

import { nationalTaxDeadlineEnd } from "./civil-period";
import { filingDeadlineFrom, inheritanceFilingMonths } from "./inheritance-gift-filing-era";
import type { InheritanceFilingAddress } from "./inheritance-gift-filing-era";
import { EXEMPTION } from "./legal-codes";
import { safeMultiply } from "./tax-utils";
import { format, parseISO } from "./utc-date";

const CURRENT_TYPES = [
  "general",
  "charity_no_voting",
  "mutual_investment_restricted",
  "art48_11_unmet",
] as const;
const LEGACY_TYPES = ["legacy_general", "legacy_sincere", "legacy_sincere_charity"] as const;

export type PublicInterestType = (typeof CURRENT_TYPES)[number] | (typeof LEGACY_TYPES)[number];
type LegacyType = (typeof LEGACY_TYPES)[number];

/** 주식을 출연받은 공익법인의 사업연도가 2021.1.1. 전에 시작했는지 (법률 제17654호 부칙 §3·§5) */
export type RelatedStockBusinessYear = "before_2021" | "from_2021";

const isLegacyType = (type: PublicInterestType): type is LegacyType =>
  (LEGACY_TYPES as readonly string[]).includes(type);

/** 비율의 시기를 가르는 상속 정보 — 상속개시일과 신고기한 개월 수(§67④) */
export type RelatedStockOpening = { deathDate?: string } & Partial<InheritanceFilingAddress>;

/** 출연할 수 있는 마지막 날 — 법정신고기한(국세기본법 §5① 연장 후). 날짜가 잘못되면 상속개시일 그대로 */
function lastContributionDate(deathDate: string, opening: RelatedStockOpening): string {
  const death = parseISO(deathDate);
  if (isNaN(death.getTime())) return deathDate;
  const months = inheritanceFilingMonths({
    decedentType: opening.decedentType,
    foreignAddressHeir: opening.foreignAddressHeir,
  });
  return format(nationalTaxDeadlineEnd(filingDeadlineFrom(death, months)).end, "yyyy-MM-dd");
}

/** 상속개시일·신고기한으로 본 §16② 비율 시기 — 상속개시일 미전달은 현행 */
export function relatedStockEra(
  opening: RelatedStockOpening | undefined,
): "current" | "transition" | "legacy" {
  const era = EXEMPTION.INH_RELATED_STOCK_ERA;
  const deathDate = opening?.deathDate;
  if (!deathDate || deathDate >= era.CURRENT_FIRST_DEATH_DATE) return "current";
  return lastContributionDate(deathDate, opening) < era.CURRENT_BUSINESS_YEAR_FROM ? "legacy" : "transition";
}

/** 화면에 내놓을 유형 — 그 상속개시일의 출연에 있을 수 있는 것만. 확정 불가 구간은 사업연도 답이 있어야 나온다 */
export function relatedStockTypeOptions(
  opening: RelatedStockOpening | undefined,
  businessYear?: RelatedStockBusinessYear,
): PublicInterestType[] {
  const era = relatedStockEra(opening);
  if (era === "current") return [...CURRENT_TYPES];
  if (era === "transition") {
    if (!businessYear) return [];
    return businessYear === "before_2021" ? [...LEGACY_TYPES] : [...CURRENT_TYPES];
  }
  const last = lastContributionDate(opening!.deathDate!, opening!);
  const { SINCERE_CONTRIBUTION_FROM, SINCERE_CHARITY_CONTRIBUTION_FROM } = EXEMPTION.INH_RELATED_STOCK_ERA;
  return LEGACY_TYPES.filter(
    (t) =>
      t === "legacy_general" ||
      last >= (t === "legacy_sincere" ? SINCERE_CONTRIBUTION_FROM : SINCERE_CHARITY_CONTRIBUTION_FROM),
  );
}

/** 종전 유형의 비율이 출연일로 갈리는 상속개시분이면 알린다 — 시행일 전에 상속이 개시된 경우 */
function contributionDateNotice(type: LegacyType, deathDate: string): string | undefined {
  const era = EXEMPTION.INH_RELATED_STOCK_ERA;
  if (type === "legacy_sincere" && deathDate < era.SINCERE_CONTRIBUTION_FROM) {
    return `성실공익법인 10%는 2008.1.1. 이후 출연분부터입니다. 그 전에 출연했으면 5% 유형을 고르세요(${EXEMPTION.INH_RELATED_STOCK_ADDENDA_2008}).`;
  }
  if (type === "legacy_sincere_charity" && deathDate < era.SINCERE_CHARITY_CONTRIBUTION_FROM) {
    return `성실공익법인 20%는 2018.1.1. 이후 출연분부터입니다. 그 전에 출연했으면 10% 유형을 고르세요(${EXEMPTION.INH_RELATED_STOCK_ADDENDA_2018}).`;
  }
  return undefined;
}

/** 고른 유형 + 상속개시일·신고기한 → 적용 비율과 알릴 것 */
function resolveRatio(
  type: PublicInterestType,
  opening: RelatedStockOpening | undefined,
  businessYear: RelatedStockBusinessYear | undefined,
): { ratio: number; notice?: string } {
  const ratios = EXEMPTION.INH_RELATED_STOCK_RATIO;
  const era = relatedStockEra(opening);

  if (era === "transition") {
    if (relatedStockTypeOptions(opening, businessYear).includes(type)) return { ratio: ratios[type] };
    // 답이 없거나 어긋난 값은 ⑧·⑫가 막는다 — 엔진을 직접 부른 경우만 여기 온다
    return {
      ratio: ratios[type],
      notice: `공익법인 주식 한도 비율은 출연받은 사업연도가 2021.1.1. 전에 시작했는지로 갈립니다. 고른 유형이 그 사업연도에 맞는지 확인하세요(${EXEMPTION.INH_RELATED_STOCK_ADDENDA_2021}).`,
    };
  }

  if (era === "current") {
    if (!isLegacyType(type)) return { ratio: ratios[type] };
    return {
      ratio: type === "legacy_sincere_charity" ? ratios.charity_no_voting : ratios.general,
      notice: `2020년 이전 사업연도 유형이 선택돼 있어 현행 비율로 계산했습니다. 공익법인 유형을 다시 고르세요(${EXEMPTION.INH_RELATED_STOCK_ADDENDA_2021}).`,
    };
  }

  // legacy — 그 상속개시분의 출연에 있을 수 있는 유형만 그대로 적용한다
  if (!isLegacyType(type)) {
    return {
      ratio: ratios.legacy_general,
      notice: `이 상속의 주식 한도는 종전 비율입니다. 고른 유형은 현행 것이라 5%로 계산했습니다 — 성실공익법인이면 유형을 다시 고르세요(${EXEMPTION.INH_RELATED_STOCK}).`,
    };
  }
  const options = relatedStockTypeOptions(opening);
  if (options.includes(type)) {
    const notice = contributionDateNotice(type, opening!.deathDate!);
    return { ratio: ratios[type], ...(notice ? { notice } : {}) };
  }
  if (type === "legacy_sincere_charity" && options.includes("legacy_sincere")) {
    return {
      ratio: ratios.legacy_sincere,
      notice: `성실공익법인 20%는 2018.1.1. 이후 출연분부터입니다. 성실공익법인 10%로 계산했습니다(${EXEMPTION.INH_RELATED_STOCK_ADDENDA_2018}).`,
    };
  }
  return {
    ratio: ratios.legacy_general,
    notice: `성실공익법인 비율은 2008.1.1. 이후 출연분부터입니다. 5%로 계산했습니다(${EXEMPTION.INH_RELATED_STOCK_ADDENDA_2008}).`,
  };
}

export interface RelatedStockExcessInput {
  /** 출연 주식수 */
  donatedShares: number;
  /** 발행주식총수등 (자기주식 제외) */
  totalShares: number;
  /** §16②1호 합산 기보유분 주식수 */
  priorHeld: number;
  /** 공익법인 유형 */
  type: PublicInterestType;
  /** 1주당 평가액 (원) */
  valuePerShare: number;
  /** 상속개시일·신고기한 정보 — 비율의 시기. 미전달은 현행 */
  opening?: RelatedStockOpening;
  /** 확정 불가 구간의 사업연도 답 — 다른 시기는 읽지 않는다 */
  businessYear?: RelatedStockBusinessYear;
}

export interface RelatedStockExcessResult {
  /** 적용 비율 (0.1 / 0.2 / 0.05) */
  ratio: number;
  /** 비율의 시기와 고른 유형에 관해 알릴 것 */
  notice?: string;
  /** 한도 주식수 = floor(발행총수 × 비율) − 기보유분 (음수 0 가드) */
  limitShares: number;
  /** 초과 주식수 = max(0, 출연 − 한도) */
  excessShares: number;
  /** 과세가액 산입액 = 초과주식수 × 주당평가액 */
  excessStockAmount: number;
}

/**
 * §16② 특수관계법인 주식 한도 초과분 자동계산.
 * 입력 음수는 0으로 가드. 한도가 음수(기보유분 > 발행×비율)면 0(전량 초과 가능).
 */
export function computeRelatedStockExcess(
  input: RelatedStockExcessInput,
): RelatedStockExcessResult {
  const { ratio, notice } = resolveRatio(input.type, input.opening, input.businessYear);
  const donated = Math.max(0, input.donatedShares);
  const total = Math.max(0, input.totalShares);
  const prior = Math.max(0, input.priorHeld);
  const valuePerShare = Math.max(0, input.valuePerShare);

  // 정수 퍼센트로 환산해 floor — float 누적(0.1 등) 회피
  const pct = Math.round(ratio * 100);
  const limitShares = Math.max(0, Math.floor((total * pct) / 100) - prior);
  const excessShares = Math.max(0, donated - limitShares);
  const excessStockAmount =
    excessShares > 0 ? safeMultiply(excessShares, valuePerShare) : 0;

  return { ratio, limitShares, excessShares, excessStockAmount, ...(notice ? { notice } : {}) };
}

/**
 * ExemptionCheckedItem이 §16② 자동계산 입력을 갖췄는지 판정.
 * 유형 + 출연주식수 + 발행총수 + 주당평가액 모두 유효해야 자동계산 적용.
 */
export function hasAutoRelatedStockInput(item: {
  publicInterestType?: PublicInterestType;
  relatedStockDonatedShares?: number;
  relatedStockTotalShares?: number;
  relatedStockValuePerShare?: number;
}): boolean {
  return (
    item.publicInterestType != null &&
    (item.relatedStockDonatedShares ?? 0) > 0 &&
    (item.relatedStockTotalShares ?? 0) > 0 &&
    (item.relatedStockValuePerShare ?? 0) > 0
  );
}
