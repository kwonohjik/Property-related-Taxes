/**
 * 상속세 물납(§73) — 물납 신청일·상속개시일에 따른 규정 구분과 고지 문장. 계산은 `payment-in-kind.ts`.
 *
 * | 규정 | 적용 시작 | 근거 |
 * |---|---|---|
 * | 납부세액 기준 1천만원 → 2천만원 | 2014.1.1. 신청 | 법률 제12168호 부칙 §7 |
 * | 금융재산 요건(§73①3호) · 상속재산에 §13 증여재산 명시 | 2016.1.1. 신청 | 법률 제13557호 부칙 §6 |
 * | 그 증여재산을 상속인·수유자가 받은 것으로 한정 | 2018.1.1. 신청 | 법률 제15224호 부칙 §7 |
 * | 한도②(상증령 §73①2호) · 비상장주식 한도(§73④) | 2018.4.1. 신청 | 대통령령 제28638호 부칙 §11 |
 * | 비상장주식은 다른 재산으로 부족할 때만 | 2008.1.1. 상속개시 | 법률 제8828호 부칙 §9 |
 * | 다른 재산이 없으면 상장주식도 물납 재산 — 삭제 | 2013.2.15. 신청 | 대통령령 제24358호 부칙 §9 |
 * | 한도①의 분자를 물납할 수 있는 재산으로 한정(그 전에는 상장·비상장주식 모두 — 법규과-992) | 2015.2.3. 상속개시 또는 2018.4.1. 신청 | 대통령령 제26069호 부칙 §2 · 제28638호 부칙 §11(§73① 전부) |
 *
 * 2016.1.1. 전 법문에는 증여재산이 없지만 기획재정부 재산세제과-772(2015.11.20.)·조심2012전2965에 따라 상속인·수유자 증여를 넣고,
 * 넣지 않는다고 한 서면4팀-1189(2007.4.11.)가 있어 확인 필요로 알린다.
 */
import { TAX_CREDIT } from "../legal-codes";

const MIN_TAX_20M_START = "2014-01-01";
const FINANCIAL_REQUIREMENT_START = "2016-01-01";
const HEIR_LEGATEE_GIFTS_START = "2018-01-01";
const FINANCIAL_LIMIT_START = "2018-04-01";
const UNLISTED_SHORTAGE_DEATH_START = "2008-01-01";
const LISTED_ONLY_ASSET_END = "2013-02-15";
const LIMIT_FILLABLE_DEATH_START = "2015-02-03";
/** 2001.1.1. 시행본에는 상장주식 제외가 있고 1997.12.31. 시행본에는 없다 — 그 사이는 확인하지 못해 고지만 한다 */
const LISTED_EXCLUSION_CONFIRMED = "2001-01-01";

export interface PaymentInKindRules {
  /** 요건2 — 납부세액이 이 금액을 초과 */
  minTax: 10_000_000 | 20_000_000;
  /** 요건3(납부세액 > 금융재산)이 있는가 */
  financialRequirement: boolean;
  /** 상속재산에 넣는 사전증여 — true면 받은 사람과 관계없이 §13 증여 전부 */
  allDoneeGifts: boolean;
  /** 한도②와 비상장주식 한도(§73④)가 있는가 */
  financialLimit: boolean;
  /** 비상장주식은 국채·상장 단서·부동산으로 부족할 때만 물납 재산인가 */
  unlistedOnlyWhenShort: boolean;
  /** 다른 상속·증여재산이 없으면 상장주식도 물납 재산인가 */
  listedWhenOnlyAsset: boolean;
  /** 한도①의 분자에 상장주식과 비상장주식을 모두 넣는가 */
  limitCountsAllSecurities: boolean;
}

/** 날짜를 모르면 현행 규정 */
export function resolvePaymentInKindRules(applicationDate: string | undefined, deathDate: string | undefined): PaymentInKindRules {
  const from = (start: string) => !applicationDate || applicationDate >= start;
  return {
    minTax: from(MIN_TAX_20M_START) ? 20_000_000 : 10_000_000,
    financialRequirement: from(FINANCIAL_REQUIREMENT_START),
    allDoneeGifts: from(FINANCIAL_REQUIREMENT_START) && !from(HEIR_LEGATEE_GIFTS_START),
    financialLimit: from(FINANCIAL_LIMIT_START),
    unlistedOnlyWhenShort: !deathDate || deathDate >= UNLISTED_SHORTAGE_DEATH_START,
    listedWhenOnlyAsset: !from(LISTED_ONLY_ASSET_END),
    limitCountsAllSecurities: !!deathDate && deathDate < LIMIT_FILLABLE_DEATH_START && !from(FINANCIAL_LIMIT_START),
  };
}

/** 현행과 다른 규정으로 판정했을 때의 고지 — 현행이면 빈 배열 */
export function paymentInKindEraNotices(
  rules: PaymentInKindRules,
  facts: { applicationDate: string | undefined; deathDate: string | undefined; hasGifts: boolean; hasUnlisted: boolean; hasTradableListed: boolean },
): string[] {
  const notices: string[] = [];
  // 신고하지 않은 사건은 납부고지서의 납부기한까지 신청하므로 신고기한으로 볼 수 없다
  if (!facts.applicationDate && facts.deathDate && facts.deathDate < FINANCIAL_LIMIT_START) {
    notices.push(
      `신고하지 않아 물납 신청일을 알 수 없으므로 현행 규정으로 판정했습니다. 세액 결정통지를 받고 납부고지서의 납부기한까지 신청하므로(${TAX_CREDIT.PAYMENT_IN_KIND_APPLICATION_TIMING}), 2018. 4. 1. 전에 신청했으면 「물납 신청일」을 넣으세요.`,
    );
  }
  if (!rules.financialLimit) {
    const parts = [
      ...(rules.minTax === 10_000_000 ? [`납부세액 기준은 1천만원 초과입니다(${TAX_CREDIT.PAYMENT_IN_KIND_MIN_TAX_ADDENDA})`] : []),
      ...(!rules.financialRequirement ? [`납부세액이 금융재산보다 커야 하는 요건이 없습니다(${TAX_CREDIT.PAYMENT_IN_KIND_REQUIREMENTS_ADDENDA})`] : []),
      ...(rules.allDoneeGifts ? [`상속재산에 넣는 사전증여를 상속인·수유자가 받은 것으로 한정하지 않습니다(${TAX_CREDIT.PAYMENT_IN_KIND_GIFT_DONEE_ADDENDA})`] : []),
      `금융재산·상장유가증권을 뺀 한도와 비상장주식 한도(${TAX_CREDIT.PAYMENT_IN_KIND_UNLISTED_CAP})는 2018. 4. 1. 이후 물납을 신청하면 적용됩니다(${TAX_CREDIT.PAYMENT_IN_KIND_UNLISTED_CAP_ADDENDA})`,
    ];
    notices.push(`물납 신청일을 ${facts.applicationDate}(입력이 없으면 신고기한 또는 기한 후 신고일)로 보고 그때 규정으로 판정했습니다 — ${parts.join(". ")}.`);
  }
  if (!rules.financialRequirement && facts.hasGifts) {
    notices.push(
      "2016. 1. 1. 전 신청분의 법문에는 사전증여가 없지만 기획재정부 재산세제과-772(2015. 11. 20.)에 따라 상속인·수유자가 받은 사전증여를 상속재산에 넣었습니다. 넣지 않는다는 회신(서면4팀-1189, 2007. 4. 11.)도 있어 확인 필요합니다.",
    );
  }
  if (!rules.unlistedOnlyWhenShort && facts.hasUnlisted) {
    notices.push(`2008. 1. 1. 전 상속개시분이라 다른 재산으로 부족한지 보지 않고 비상장주식을 물납 재산에 넣었습니다(${TAX_CREDIT.PAYMENT_IN_KIND_UNLISTED_ADDENDA}).`);
  }
  if (rules.limitCountsAllSecurities && (facts.hasUnlisted || facts.hasTradableListed)) {
    notices.push(`2015. 2. 3. 전 상속개시분을 2018. 4. 1. 전에 신청한 것이라 한도①의 분자에는 상장주식과 비상장주식을 모두 넣었습니다(법규과-992, ${TAX_CREDIT.PAYMENT_IN_KIND_LIMIT_SCOPE_ADDENDA}).`);
  }
  if (facts.applicationDate && facts.applicationDate < LISTED_EXCLUSION_CONFIRMED && facts.hasTradableListed) {
    notices.push("2001. 1. 1. 전 신청분은 상장주식을 물납 재산으로 보는 범위가 지금과 달라 확인 필요합니다. 여기서는 다른 재산이 없을 때만 넣었습니다.");
  }
  return notices;
}
