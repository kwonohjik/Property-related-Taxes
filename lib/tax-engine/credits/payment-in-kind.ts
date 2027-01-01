/**
 * 상속세 물납(§73) 엔진 — 상증법 §73 / 상증령 §73·§74
 * 설계: docs/02-design/features/inheritance-payment-in-kind.engine.design.md
 *
 * 결정세액 미영향 납부방법 투영(API 미경유, 결과뷰 호출). 단일 진실 — UI 재구현 금지.
 * 분모 확정(조심2016서3563·조심2024중4490):
 *   - 납부세액 = 산출세액 − 세액공제 = finalTax (산출세액 §26 아님) − §74 문화유산 징수유예
 *     (호출부 `lib/calc/inheritance-split-payment.ts` inheritancePayableBaseTax가 `finalTax` 인자로 넘긴다 —
 *      상증법 §70①1호·재산상속46014-1877 「실제납부할 상속세액」. §73① 「납부세액」 정의는 명문 없음 · 확인 필요)
 *   - §73①1호 분모 estateBase = grossEstateValue − exemptAmount + 상속인·수유자 사전증여(추정상속재산은 넣지 않음 — 재재산46014-66)
 *   - 요건·한도의 적용 시기(물납 신청일)는 `payment-in-kind-rules.ts`
 *   - §73④ 비상장 캡 기준 = taxableEstateValue (과세가액, ≠1호 분모)
 */
import { safeMultiplyThenDivide } from "../tax-utils";
import { buildSummaryCategory } from "../inheritance-asset-category";
import { TAX_CREDIT } from "../legal-codes";
import { paymentInKindEraNotices } from "./payment-in-kind-rules";
import { resolvePaymentInKindRules } from "./payment-in-kind-rules";
import type { PaymentInKindRules } from "./payment-in-kind-rules";
import type {
  PaymentInKindAssets,
  PaymentInKindInput,
  PaymentInKindResult,
  FillOrderStep,
  PaymentInKindGiftTotals,
  UnlistedStockLimit,
} from "../types/inheritance-payment-in-kind.types";
import type { GiftPriorPropertyCategory, PriorGift } from "../types/inheritance-prior-gift.types";
import type {
  EstateItem,
  Heir,
  InheritanceTaxResult,
} from "../types/inheritance-gift.types";

/** §74② 충당순서 라벨 (6단계) */
const FILL_ORDER_LABELS = [
  "국채·공채",
  "상장유가증권(처분제한)",
  "국내 부동산",
  "그 밖의 유가증권",
  "비상장주식",
  "상속인 거주 주택·부수토지",
] as const;

/** 물납 재산을 충당순서로 나눈 가액 — 상속재산 + 사전증여(증여 당시 가액) */
interface FillableAssets {
  /** §74②1~3호 — 국채·공채, 처분제한 상장, 부동산(상속인 거주주택 제외). 비상장주식을 넣을지 볼 때 이것만 센다 */
  firstThree: number;
  /** 다른 상속·증여재산이 없어 물납 재산에 든 상장주식(2013.2.15. 전 신청분) — firstThree에 들어 있다 */
  listedOnly: number;
  /** 비상장주식을 뺀 물납 재산 — firstThree + 그 밖의 유가증권(4호) + 거주주택(6호) */
  nonUnlisted: number;
  /** 비상장주식(5호) */
  unlisted: number;
  /** 비상장주식이 물납 재산에 드는가 — §74①2호나목 단서 「제2항제1호부터 제3호까지의 상속재산으로 … 부족하면」 */
  unlistedIncluded: boolean;
  /** 비상장주식을 뺀 이유가 「상속받은 금융재산으로 세액을 모두 낼 수 있음」인가(2016.1.1. 전 신청분) */
  cashCoversTax: boolean;
  /** 처음부터 부적당한 재산을 빼야 비로소 부족해져 비상장주식을 넣었으면 true — 그 재산은 선순위 재산으로 본 것이다 */
  shortByStartIneligible: boolean;
  /** 비상장주식을 넣었지만, 부족한지를 달리 재면 빠질 수 있는가 — 고지용 */
  shortageUncertain: boolean;
  /** 요건1의 분자 — 처음부터 부적당한 재산(§71)은 빼고(조심2018서2437), 상속 뒤에 부적당해진 재산(§73③)은 빼지 않는다 */
  requirementValue: number;
  /** 물납할 수 있는 재산 가액 — 부적당 재산을 처음·뒤 가리지 않고 뺀다 */
  eligibleValue: number;
  /** 한도①의 분자 — 2015.2.3. 전 상속개시분은 상장·비상장주식을 모두 넣고, 그 뒤는 eligibleValue와 같다 */
  limitValue: number;
}

function resolveFillableAssets(
  input: PaymentInKindInput,
  gifts: PaymentInKindGiftTotals | undefined,
  rules: PaymentInKindRules,
  estateBase: number,
  /** 다른 재산이 있는지는 비과세·출연액을 빼기 전 금액으로 본다 */
  allAssets: number,
): FillableAssets {
  // 거래소 상장(처분제한 X, tradableListedValue)은 §74①2호가목 본문이라 넣지 않고, 처분제한 상장(단서)은 넣는다.
  // 국채·공채는 §74②1호로 순위만 앞설 뿐 §74①2호 본문 열거다.
  const a = input.assets;
  const { finalTax } = input;
  // 상장주식 하나만 상속받았고 사전증여도 없는 사건(2013.2.15. 전 신청분의 가목 단서)
  const listedOnly = rules.listedWhenOnlyAsset && a.tradableListedValue > 0 && allAssets === a.tradableListedValue ? a.tradableListedValue : 0;
  const firstThree =
    a.governmentBondValue + a.restrictedListedValue + listedOnly + Math.max(0, a.realEstateValue - a.heirResidenceValue) + (gifts?.realEstate ?? 0);
  const nonUnlisted = firstThree + a.eligibleSecuritiesValue + Math.min(a.realEstateValue, a.heirResidenceValue);
  const unlisted = a.unlistedStockValue + (gifts?.unlistedStock ?? 0);
  const net = (v: number) => Math.max(0, v - a.ineligibleManagementValue - a.laterIneligibleValue);
  const allSecurities = net(nonUnlisted + unlisted + a.tradableListedValue - listedOnly);
  // 비상장주식까지 넣은 한도① — 2015.2.3. 전 상속개시분은 1~3호 재산을 이 금액과 견준다(법규과-992). 그 뒤는 직접 답한 해석례가 없어 납부세액과 견주고 알린다
  const limitWithUnlisted =
    estateBase > 0 ? safeMultiplyThenDivide(finalTax, rules.limitCountsAllSecurities ? allSecurities : net(nonUnlisted + unlisted), estateBase) : 0;
  // 2016.1.1. 전 신청분 — 상속받은 예금으로 모두 낼 수 있으면 비상장주식으로 물납할 수 없다(서면-2015-법령해석재산-2066). 그 뒤는 요건3이 막는다
  const cashCoversTax = !rules.financialRequirement && a.grossFinancialValue >= finalTax;
  // 처음부터 부적당한 재산은 충당할 수 없는 재산으로 보고 부족 여부를 잰다(서면-2015-상속증여-0794)
  const firstThreeUsable = Math.max(0, firstThree - a.ineligibleManagementValue);
  const threshold = rules.limitCountsAllSecurities ? limitWithUnlisted : finalTax;
  const short = firstThreeUsable < threshold;
  const unlistedIncluded = !rules.unlistedOnlyWhenShort || (short && !cashCoversTax);
  const counted = nonUnlisted + (unlistedIncluded ? unlisted : 0);
  const requirementValue = Math.max(0, counted - a.ineligibleManagementValue);
  const eligibleValue = net(counted);
  return {
    firstThree,
    listedOnly,
    nonUnlisted,
    unlisted,
    unlistedIncluded,
    cashCoversTax,
    shortByStartIneligible: unlisted > 0 && unlistedIncluded && rules.unlistedOnlyWhenShort && short && firstThree >= threshold,
    shortageUncertain:
      unlisted > 0 &&
      unlistedIncluded &&
      rules.unlistedOnlyWhenShort &&
      ((firstThreeUsable > 0 && firstThreeUsable >= limitWithUnlisted) ||
        (!rules.financialRequirement && firstThreeUsable + a.grossFinancialValue + a.tradableListedValue - listedOnly >= finalTax)),
    requirementValue,
    eligibleValue,
    limitValue: rules.limitCountsAllSecurities ? allSecurities : eligibleValue,
  };
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** §73④ 고지 — 허용한도를 이 한도로 낮췄을 때. 넣고 뺀 가정을 모두 적는다 */
function unlistedLimitNotices(
  { otherValue, unlistedCap, total, capParts }: UnlistedStockLimit,
  input: PaymentInKindInput,
  gifts: PaymentInKindGiftTotals | undefined,
  shortByStartIneligible: boolean,
): string[] {
  const head = `비상장주식 한도(${TAX_CREDIT.PAYMENT_IN_KIND_UNLISTED_CAP})를 반영해 물납 허용한도를 ${won(total)}으로 낮췄습니다 — `;
  const unlisted = unlistedCap > 0 ? `비상장주식으로는 ${won(unlistedCap)}까지만 물납할 수 있` : "비상장주식으로는 물납할 수 없";
  return [
    // 물납할 다른 재산이 없으면 §73④ 한도가 그대로 답이다 — 해석이 필요한 것은 다른 재산을 함께 볼 때다
    otherValue === 0
      ? `${head}${unlisted}습니다.`
      : `${head}${unlisted}어, 비상장주식이 아닌 물납 재산 ${won(otherValue)}${unlistedCap > 0 ? "과 더한 금액" : ""}을 한도로 보았습니다. ` +
        "다른 물납 재산의 가액을 이렇게 한도에 넣는 방법을 직접 다룬 해석례는 찾지 못해 확인 필요합니다.",
    ...(gifts && gifts.unlistedStock > 0
      ? [
          `상속인·수유자가 미리 증여받은 비상장주식 ${won(gifts.unlistedStock)}도 비상장주식 한도의 과세가액에서 뺐습니다(사전-2019-법령해석재산-0284).`,
        ]
      : []),
    ...(input.assets.ineligibleManagementValue + input.assets.laterIneligibleValue > 0
      ? [
          shortByStartIneligible
            ? capParts.excludedUnlisted > 0
              ? "비상장주식 한도를 계산할 때 부적당 재산은 비상장주식이 아닌 재산에서 먼저 빼고, 넘는 금액은 비상장주식에서 뺀 것으로 보았습니다."
              : "비상장주식 한도를 계산할 때 부적당 재산은 비상장주식이 아닌 재산에서 뺀 것으로 보았습니다."
            : otherValue > 0
              ? "비상장주식 한도를 계산할 때 부적당 재산이 어느 재산인지 입력에 없어 비상장주식부터 뺀 것으로 보았습니다. 부동산 등 다른 재산이면 물납할 수 있는 금액이 더 적을 수 있습니다."
              : "부적당 재산은 비상장주식 한도에서도 뺐습니다.",
        ]
      : []),
  ];
}

/** 사전증여를 물납 재산에 넣었다는 고지 — 한도②에서는 사전증여 금융재산을 빼지 않는다(조심2019서2086·재산세제과-248) */
function giftIncludedNotices(gifts: PaymentInKindGiftTotals | undefined, unlistedIncluded: boolean, preStatute: boolean): string[] {
  if (!gifts) return [];
  const included = [
    ...(gifts.realEstate > 0 ? [`부동산 ${won(gifts.realEstate)}`] : []),
    ...(gifts.unlistedStock > 0 && unlistedIncluded ? [`비상장주식 ${won(gifts.unlistedStock)}`] : []),
  ].join("과 ");
  if (!included) return [];
  const basis = preStatute ? "재산세제과-772, 조심2012전2965" : "상증법 §73①1호, 기준-2018-법령해석재산-0240";
  const acceptance = preStatute ? "서면-2016-상속증여-3921" : TAX_CREDIT.PAYMENT_IN_KIND_GIFT_ACCEPTANCE;
  return [
    `미리 증여받은 ${included}을 증여 당시 가액으로 물납 재산에 넣었습니다(${basis}). 실제 수납가액은 상속개시일 현재 평가액입니다(${acceptance}).` +
      (preStatute ? "" : " 사전증여재산은 물납 대상이 아니라고 적은 결정(조심2019서2086)도 있어 확인 필요합니다."),
  ];
}

/** 자산 종류를 고르지 않은 사전증여 */
function unknownGiftNotices(gifts: PaymentInKindGiftTotals | undefined): string[] {
  return gifts && gifts.unknownType > 0
    ? [
        `자산 종류를 고르지 않은 사전증여 ${won(gifts.unknownType)}은 상속재산가액에만 넣고 물납 재산에는 넣지 못했습니다. 부동산이나 비상장주식이면 물납 요건과 한도가 달라질 수 있으니 사전증여 입력에서 「부표 1 표시」를 펼쳐 「자산 종류」를 고르세요.`,
      ]
    : [];
}

/** 유증받은 영리법인의 사전증여를 넣은 경우 — 요건을 못 채워도 알린다 */
function forProfitCorporateGiftNotices(gifts: PaymentInKindGiftTotals | undefined): string[] {
  return gifts?.forProfitCorporate
    ? [
        `유증받은 영리법인이 받은 증여 ${won(gifts.forProfitCorporate)}을 물납 요건과 한도의 상속재산에 넣었습니다 — ${TAX_CREDIT.PAYMENT_IN_KIND}①1호 「상속인 및 수유자가 받은 증여재산」에 영리법인을 빼는 문구가 없습니다. 영리법인을 직접 다룬 해석례는 찾지 못했습니다(확인 필요).`,
      ]
    : [];
}

/** 요건·한도 판정에 쓴 가정 — 요건을 못 채워도 알린다 */
function assetNotices(input: PaymentInKindInput, fill: FillableAssets, rules: PaymentInKindRules): string[] {
  const { ineligibleManagementValue: fromStart, laterIneligibleValue: later } = input.assets;
  const presumed = input.presumedTotal ?? 0;
  const excluded = fill.unlisted > 0 && !fill.unlistedIncluded;
  return [
    ...(excluded && fill.cashCoversTax
      ? ["상속받은 금융재산으로 납부세액을 모두 낼 수 있어 비상장주식은 물납 재산에 넣지 않았습니다(서면-2015-법령해석재산-2066)."]
      : []),
    ...(excluded && !fill.cashCoversTax
      ? [
          `${fromStart > 0 ? "처음부터 부적당한 재산을 빼고도 " : ""}국채·처분 제한 상장주식·부동산(상속인 거주주택 제외)만으로 ${rules.limitCountsAllSecurities ? "물납할 수 있는 세액" : "납부세액"}을 낼 수 있어 비상장주식은 물납 재산에 넣지 않았습니다(${TAX_CREDIT.PAYMENT_IN_KIND_UNLISTED_SHORTAGE}).` +
            (later > 0 && fill.firstThree - fromStart - later < input.finalTax
              ? " 상속 뒤에 부적당해진 재산이 부동산이면 다른 재산으로 부족해져 비상장주식도 물납할 수 있으므로 확인 필요합니다."
              : ""),
        ]
      : []),
    ...(excluded && fromStart + later > 0
      ? ["입력한 부적당 재산 가액은 물납 재산에 든 재산에서 뺐습니다. 그 가액이 물납 재산에 들지 않는 비상장주식의 것이면 그 칸에서 빼세요."]
      : []),
    ...(fill.shortByStartIneligible
      ? [
          "처음부터 부적당한 재산을 빼면 국채·처분 제한 상장주식·부동산만으로는 부족하므로 비상장주식을 물납 재산에 넣었습니다(서면-2015-상속증여-0794, 조심2018서2437). 부적당한 재산이 비상장주식·상속인 거주 주택·그 밖의 유가증권이면 비상장주식이 물납 재산에서 빠져 한도가 줄거나 요건을 못 갖출 수 있어 확인 필요합니다.",
        ]
      : []),
    ...(fill.shortageUncertain
      ? [
          `비상장주식은 다른 재산으로 부족할 때만 물납할 수 있습니다(${TAX_CREDIT.PAYMENT_IN_KIND_UNLISTED_SHORTAGE}). 여기서는 부족하다고 보아 넣었지만, 부족한지를 무엇과 견주는지에 따라 빠질 수 있어 확인 필요합니다. 빠지면 물납 요건과 한도가 달라집니다.`,
        ]
      : []),
    ...(presumed > 0 ? [`추정상속재산 ${won(presumed)}은 물납 요건·한도의 상속재산가액에 넣지 않았습니다(재재산46014-66).`] : []),
  ];
}

/**
 * §73④를 허용한도에 반영 — 비상장주식으로는 한도까지만 낼 수 있으므로, 물납할 수 있는 최대액은
 * 「비상장주식이 아닌 충당 재산 가액 + §73④ 금액」이다(충당순서 §74②도 비상장주식이 뒤다).
 * 관리·처분 부적당 제외액은 어느 재산인지 입력에 없다 — 비상장주식부터 뺀 것으로 보고(한도가 가장 큰 쪽) 넘는 만큼만 다른 재산에서 뺀다.
 * 물납할 수 없는 비상장주식은 §73④ 금액에서도 뺀다(조심2020서0749 「물납가능한 비상장주식을 기준으로 한도를 산정」).
 */
function resolveUnlistedLimit(
  input: PaymentInKindInput,
  fill: FillableAssets,
  gifts: PaymentInKindGiftTotals | undefined,
  /** 납부세액 − (과세가액 − 비상장주식 − 거주주택) — 0 하한 전 */
  rawCap: number,
): Omit<UnlistedStockLimit, "binding"> {
  const { assets } = input;
  const ineligible = assets.ineligibleManagementValue + assets.laterIneligibleValue;
  // 처음부터 부적당한 재산 때문에 부족해진 사건은 그 재산을 선순위 재산으로 본 것이라 비상장주식에서 먼저 빼지 않는다
  const excludedUnlisted = Math.min(fill.shortByStartIneligible ? Math.max(0, ineligible - fill.nonUnlisted) : ineligible, fill.unlisted);
  const otherValue = Math.max(0, fill.nonUnlisted - (ineligible - excludedUnlisted));
  const unlistedCap = Math.max(0, rawCap - excludedUnlisted);
  return {
    otherValue,
    unlistedCap,
    total: otherValue + unlistedCap,
    capParts: {
      finalTax: input.finalTax,
      taxableEstateValue: input.taxableEstateValue,
      unlistedStock: assets.unlistedStockNetOfSecured,
      giftUnlistedStock: gifts?.unlistedStock ?? 0,
      heirResidence: assets.heirResidenceNetOfSecured,
      excludedUnlisted,
    },
  };
}

/** 물납 적격 판정 (§73① 요건) */
export function isPaymentInKindEligible(input: PaymentInKindInput): boolean {
  return calcPaymentInKindAssessment(input).eligible;
}

export function calcPaymentInKindAssessment(
  input: PaymentInKindInput,
): PaymentInKindResult {
  const { finalTax, taxableEstateValue, assets, requestedAmount } = input;
  const {
    realEstateValue,
    eligibleSecuritiesValue,
    governmentBondValue,
    tradableListedValue,
    restrictedListedValue, // §74①2호가목 단서: isNewlyListedDisposalRestricted flag로 자동도출
    grossFinancialValue,
    financialInstitutionDebt,
    heirResidenceValue,
    unlistedStockNetOfSecured,
    heirResidenceNetOfSecured,
    ineligibleManagementValue,
    laterIneligibleValue,
  } = assets;
  const ineligibleTotal = ineligibleManagementValue + laterIneligibleValue;

  const rules = resolvePaymentInKindRules(input.applicationDate, input.deathDate);
  const gifts = rules.allDoneeGifts ? (input.giftsAllDonees ?? input.gifts) : input.gifts;
  const giftTotal = gifts?.total ?? input.priorGiftToHeirTotal;
  // §73①1호 분모 — 해당 상속재산가액(채무 차감 前). 추정상속재산(§15)은 넣지 않는다(재재산46014-66, 2001.3.8.)
  const estateBase = Math.max(0, input.grossEstateValue - input.exemptAmount + giftTotal);
  const fill = resolveFillableAssets(input, gifts, rules, estateBase, input.grossEstateValue + giftTotal);
  const { eligibleValue, requirementValue } = fill;

  // 요건 (§73①1~3호) — 1호 분모 estateBase, "1/2 초과".
  //   3호 금융재산은 §73⑤ gross(금융회사 채무 차감 前, 사전증여 제외) 기준.
  const halfThreshold = Math.floor(estateBase / 2);
  const meetsOverHalf = requirementValue > halfThreshold;
  const meetsMinTax = finalTax > rules.minTax;
  const meetsTaxOverFinancial = !rules.financialRequirement || finalTax > grossFinancialValue;
  const eligible = meetsOverHalf && meetsMinTax && meetsTaxOverFinancial;

  // 허용한도 (상증령 §73① — 적은 금액). 안분은 BigInt(safeMul) 정밀
  const limit1 =
    estateBase > 0
      ? safeMultiplyThenDivide(finalTax, fill.limitValue, estateBase)
      : 0;
  // 한도2(§73①2호): finalTax − (금융재산 − §10①1호 금융회사 채무) − 처분제한 없는 상장.
  //   금융재산은 순액(net) 사용 — 요건3의 gross와 구분 (금융회사 채무 차감으로 한도 확대).
  const netFinancialForLimit = Math.max(
    0,
    grossFinancialValue - financialInstitutionDebt,
  );
  const limit2 = rules.financialLimit ? Math.max(0, finalTax - netFinancialForLimit - tradableListedValue) : null;
  // 비과세·출연 재산은 분모에서만 빠져 한도①이 납부세액을 넘을 수 있다 — 물납은 납부세액 안에서만 한다
  const statutoryLimit = Math.max(0, Math.min(limit1, limit2 ?? finalTax, finalTax));

  // 비상장 캡 (§73④, 기준=상속세 과세가액 taxableEstateValue)
  //   U-48: 과세가액은 이미 §14 채무를 뺀 값 — 빼는 비상장·거주주택 가액도 「해당 자산에 담보된 채무액을 차감한 가액」(순액)
  //   사전증여로 가산한 비상장주식도 뺀다(사전-2019-법령해석재산-0284)
  const rawUnlistedCap =
    finalTax -
    (taxableEstateValue - unlistedStockNetOfSecured - heirResidenceNetOfSecured - (gifts?.unlistedStock ?? 0));
  const unlistedStockCap = Math.max(0, rawUnlistedCap);

  const unlistedBase = fill.unlisted > 0 && fill.unlistedIncluded && rules.financialLimit ? resolveUnlistedLimit(input, fill, gifts, rawUnlistedCap) : undefined;
  const legalLimit = Math.min(statutoryLimit, unlistedBase?.total ?? statutoryLimit);
  // 물납 재산은 상속재산 가액으로 받으므로(상증령 §75①) 그 가액을 넘겨 낼 수 없다 — 추정상속재산처럼 세액만 키우는 금액이 클 때 걸린다
  const cappedByPropertyValue = eligibleValue < legalLimit;
  const allowedLimit = cappedByPropertyValue ? eligibleValue : legalLimit;
  const unlistedLimit: UnlistedStockLimit | undefined = unlistedBase && {
    ...unlistedBase,
    binding: !cappedByPropertyValue && unlistedBase.total < statutoryLimit,
  };

  // 충당순서 (상증령 §74②)
  const giftRealEstate = gifts?.realEstate ?? 0;
  const giftUnlisted = gifts?.unlistedStock ?? 0;
  const availableByOrder = [
    governmentBondValue, // 1 국채·공채 (§74②1호 — isGovernmentBond flag 자동도출)
    // 2 §74②2호 — 「가목 **단서**에 해당하는 유가증권(제1호 제외)으로서 거래소에 상장된 것」.
    //   🔴 2026-08-10 정정: 종전에는 여기에 eligibleSecuritiesValue(= §74②**4호**)가 들어가고
    //   4순위가 `0`으로 하드코딩돼 **법령 매핑이 한 칸씩 밀려** 있었다.
    restrictedListedValue + fill.listedOnly,
    Math.max(0, realEstateValue - heirResidenceValue) + giftRealEstate, // 3 국내 부동산 (§74②3호 — 제6호 거주주택 제외)
    eligibleSecuritiesValue, // 4 §74②4호 — ①2호 유가증권 중 1·2·5호를 제외한 나머지
    fill.unlistedIncluded ? fill.unlisted : 0, // 5 비상장주식 — 부족하지 않으면 물납 재산이 아니다
    heirResidenceValue, // 6 상속인 거주 주택·부수토지 (§74②6호)
  ];
  const giftNote = (n: number) => (n > 0 ? `사전증여 ${won(n)} 포함(증여 당시 가액)` : undefined);
  const noteByOrder = [
    undefined,
    fill.listedOnly > 0 ? "다른 재산이 없어 처분제한이 없는 상장주식도 포함" : undefined,
    giftNote(giftRealEstate),
    undefined,
    fill.unlisted > 0 && !fill.unlistedIncluded
      ? `물납 재산 아님(${TAX_CREDIT.PAYMENT_IN_KIND_UNLISTED_SHORTAGE})`
      : [`최후순위·${rules.financialLimit ? "§73④ 한도·" : ""}관리처분 부적당 주의(§71②)`, giftNote(giftUnlisted)].filter(Boolean).join(" · "),
    "최후순위",
  ];
  const fillOrder: FillOrderStep[] = FILL_ORDER_LABELS.map((label, i) => ({
    order: i + 1,
    label,
    availableValue: availableByOrder[i],
    note: noteByOrder[i],
  }));

  // 허용한도를 정한 가정 — 요건을 못 채우면 허용한도를 보이지 않으므로 내지 않는다
  const limitNotices = eligible
    ? [
        ...(unlistedLimit?.binding ? unlistedLimitNotices(unlistedLimit, input, gifts, fill.shortByStartIneligible) : []),
        ...(cappedByPropertyValue
          ? [
              `물납할 수 있는 재산의 가액이 ${won(eligibleValue)}이라 허용한도를 그 금액으로 낮췄습니다 — 물납 재산은 상속재산 가액으로 받습니다(${TAX_CREDIT.PAYMENT_IN_KIND_ACCEPTANCE_VALUE}).`,
            ]
          : []),
        ...giftIncludedNotices(gifts, fill.unlistedIncluded, !rules.financialRequirement),
        ...unknownGiftNotices(gifts),
        ...(input.exemptAmount > 0 && allowedLimit > 0
          ? [
              "비과세·공익법인 출연 재산이 어느 재산인지 입력에 없어 물납 재산에서 빼지 않았습니다. 그 재산이 부동산이나 비상장주식이면 물납할 수 있는 금액이 더 적을 수 있습니다.",
            ]
          : []),
      ]
    : [];

  // 카드 고지
  const warnings: string[] = [
    ...paymentInKindEraNotices(rules, {
      applicationDate: input.applicationDate,
      deathDate: input.deathDate,
      hasGifts: giftTotal > 0,
      hasUnlisted: fill.unlisted > 0,
      hasTradableListed: tradableListedValue > 0,
    }),
  ];
  if (fill.unlisted > 0) {
    warnings.push(
      "비상장주식은 충당순서 최후순위이며 발행회사 폐업·결손금 등으로 관리·처분 부적당 시 물납이 제한될 수 있습니다(상증령 §74②5호·§71②).",
    );
  }
  if (ineligibleManagementValue > 0) {
    warnings.push(
      "처음부터 관리·처분이 부적당한 재산은 절반 판정과 물납 한도에서 모두 뺐습니다(상증령 §71①, 조심2018서2437). 절반 판정에 넣은 결정(국심2004서4716)도 있어 확인 필요합니다.",
    );
  }
  if (laterIneligibleValue > 0) {
    warnings.push("상속 뒤에 관리·처분이 부적당해진 재산은 물납 한도에서만 뺐고, 절반 판정에서는 빼지 않았습니다(상증령 §73③).");
  }
  if (eligible && ineligibleTotal > 0) {
    warnings.push("충당순서 표의 금액은 부적당 재산을 빼기 전입니다.");
  }
  warnings.push(...assetNotices(input, fill, rules), ...(eligible ? limitNotices : unknownGiftNotices(gifts)));
  // 2016~2017년 신청분은 받은 사람과 관계없이 전부 넣는 법문이라 알리지 않는다
  if (!rules.allDoneeGifts) warnings.push(...forProfitCorporateGiftNotices(gifts));
  // 비상장주식이 없거나 적용 시기 전이면 §73④ 한도가 걸리지 않으므로 안내하지 않는다
  if (assets.section73_4LeaseDepositDeducted && unlistedLimit) {
    warnings.push(
      `비상장주식 물납 한도(${TAX_CREDIT.PAYMENT_IN_KIND_UNLISTED_CAP})는 비상장주식·상속인 거주주택 가액에서 그 자산에 연결해 공제한 채무(저당 채무 + 임대보증금)를 뺀 가액으로 계산했습니다. 임대보증금이 「해당 자산에 담보된 채무액」에 들어가는지는 확인 필요합니다.`,
    );
  }
  // §73②는 나눌 수 없는 부동산 등의 가액이 한도를 넘을 때다(재산세과-4386) — 비상장주식은 §73④가 앞선다
  if (allowedLimit > 0 && allowedLimit < finalTax && eligible && fill.nonUnlisted - ineligibleTotal > allowedLimit) {
    warnings.push(
      "물납할 부동산 등을 관련 법령에 따라 나눌 수 없어 그 가액이 허용한도를 넘으면, 넘는 세액도 물납 허가될 수 있습니다(상증령 §73②, 재산세과-4386).",
    );
  }

  const acceptedRequest =
    requestedAmount != null ? Math.min(requestedAmount, allowedLimit) : undefined;

  return {
    eligible,
    requirement: {
      realEstateSecuritiesValue: requirementValue,
      halfThreshold,
      meetsOverHalf,
      taxThreshold: rules.minTax,
      meetsMinTax,
      financialValue: grossFinancialValue,
      financialApplies: rules.financialRequirement,
      meetsTaxOverFinancial,
    },
    estateBase,
    giftTotal,
    limit1,
    limit2,
    allowedLimit,
    cappedByPropertyValue,
    cappedByTax: limit2 === null && limit1 > finalTax && allowedLimit === finalTax,
    unlistedIncluded: fill.unlistedIncluded,
    unlistedStockCap,
    ...(unlistedLimit ? { unlistedLimit } : {}),
    fillOrder,
    requestedAmount,
    acceptedRequest,
    limitNotices,
    warnings,
  };
}

/** 물납할 수 있는 부동산인 사전증여 자산 종류 — 부동산을 취득할 수 있는 권리는 상증령 §74①1호 「부동산」이 아니다 */
const GIFT_REAL_ESTATE: ReadonlySet<GiftPriorPropertyCategory> = new Set<GiftPriorPropertyCategory>([
  "real_estate_land",
  "real_estate_individual_house",
  "real_estate_apartment",
  "real_estate_officetel",
  "real_estate_building",
]);

function sumGiftTotals(gifts: readonly PriorGift[]): PaymentInKindGiftTotals | undefined {
  const totals = { total: 0, unlistedStock: 0, realEstate: 0, unknownType: 0 };
  for (const g of gifts) {
    totals.total += g.giftAmount;
    if (g.propertyCategory === undefined) totals.unknownType += g.giftAmount;
    else if (g.propertyCategory === "unlisted_stock") totals.unlistedStock += g.giftAmount;
    else if (GIFT_REAL_ESTATE.has(g.propertyCategory)) totals.realEstate += g.giftAmount;
  }
  return totals.total > 0 ? totals : undefined;
}

/**
 * 과세가액에 가산한 사전증여를 물납 요건·한도에서 쓰는 종류로 나눈다.
 *   - `gifts` = 상속인·수유자가 받은 것(상증법 §73①1호 괄호). `beneficiaryType: "legatee"`는 상속인이 아닌 사람 전부(사위·후순위 형제 등)라
 *     쓰지 않는다 — 수유자는 수증자로 고른 카드의 관계로 가리되, 유증 없이 사전증여만 받은 카드는 수유자가 아니다(상증법 §2 5호 —
 *     `payerIds` = 배부 엔진과 같은 판정의 납부의무자). 유증받은 법인도 수유자라 그 법인이 받은 증여를 넣는다 — 비영리법인은 `payerIds`,
 *     영리법인은 `forProfitLegatees`(납부의무만 §3의2①이 따로 뺀다). 영리법인 직접 해석례는 없어 확인 필요로 알린다(사용자 결정 2027-01-01).
 *   - `giftsAllDonees` = 받은 사람과 관계없이 전부(2016.1.1.~2017.12.31. 신청분의 법문). `gifts`와 합계가 같으면 생략.
 * `aggregatedGifts` = §13 합산 기간 안의 증여(엔진 STEP 4.5 `cutoffFilteredGifts`).
 */
export function derivePaymentInKindGifts(
  aggregatedGifts: readonly PriorGift[],
  heirs: readonly Pick<Heir, "id" | "relation">[],
  payerIds: ReadonlySet<string>,
  forProfitLegatees: ReadonlySet<string> = new Set(),
): { gifts?: PaymentInKindGiftTotals; giftsAllDonees?: PaymentInKindGiftTotals } {
  const legateeIds = new Set([
    ...heirs.filter((h) => (h.relation === "legatee" || h.relation === "corporate") && payerIds.has(h.id)).map((h) => h.id),
    ...forProfitLegatees,
  ]);
  const gifts = sumGiftTotals(aggregatedGifts.filter((g) => g.isHeir || (g.doneeId !== undefined && legateeIds.has(g.doneeId))));
  const forProfitCorporate = aggregatedGifts.reduce((s, g) => (g.doneeId !== undefined && forProfitLegatees.has(g.doneeId) ? s + g.giftAmount : s), 0);
  const all = sumGiftTotals(aggregatedGifts);
  return {
    ...(gifts ? { gifts: { ...gifts, ...(forProfitCorporate > 0 ? { forProfitCorporate } : {}) } } : {}),
    ...(all && all.total !== gifts?.total ? { giftsAllDonees: all } : {}),
  };
}

/**
 * 물납 법정분류 (상증법 §73⑤ 금융재산 / 상증령 §74① 충당재산) — 표시용 4분류
 * `buildSummaryCategory`(PDF표8 금융/부동산/주식/기타)와 별개. 물납은 §73⑤·§74①의
 * 법정 정의를 따르므로 아래 항목이 표시용 분류와 갈린다:
 *   - 보험금(§8)·특정금전신탁(§9 cash_trust) → §73⑤ 금융재산 (표시용 "기타" ≠)
 *   - 대부금채권(receivable) → §73⑤ 비열거 → 충당 불가 (표시용 "금융" ≠)
 *   - 전환사채(convertible_bond) → §74①2호 내국법인 발행 증권 → 충당 유가증권 (표시용 "금융" ≠)
 *   - 부동산·기타 신탁수익권(§9) → §74①1호 "부동산" 아님(수익권) → 충당 불가 (현행 유지)
 *   - 최초상장+처분제한 유가증권(§74①2호가목 **단서**) → `restrictedListed` (충당 2순위 — 2026-08-10)
 * 마커 3종(`isGovernmentBond`·`isHeirResidenceProperty`·`isNewlyListedDisposalRestricted`)과
 * 금융회사 채무 차감은 **모두 도출된다**. (종전 「estate 마커 부재로 미도출」 주석은 stale이었다.)
 */
export type PikLegalCategory =
  | "realEstate" // §74①1호 국내 소재 부동산
  | "financial" // §73⑤ 금융재산 (금전·예금·특정금전신탁·보험금·어음 등)
  | "eligibleSecurities" // §74①2호 충당가능 유가증권 (내국법인 발행 채권/증권)
  | "tradableListed" // 거래소 상장(처분제한 없음) — §73①2호 한도 차감
  | "restrictedListed" // §74①2호가목 **단서** — 최초상장 + 자본시장법 처분제한 (충당 2순위)
  | "unlistedStock" // §74①2호나목 비상장주식 (최후순위·§73④ 캡)
  | "other"; // 충당 불가 (대부금채권·비금전 신탁수익권·퇴직금·무체재산·가상자산 등)

export function classifyForPaymentInKind(item: EstateItem): PikLegalCategory {
  // 1) 간주상속재산 우선 (§8 보험금·§9 신탁·§10 퇴직금)
  if (item.deemedCategory === "insurance") return "financial"; // §73⑤ 보험금
  if (item.deemedCategory === "trust")
    // §73⑤ "특정금전신탁"만 금융재산 — 부동산·증권·기타 신탁수익권은 §74① 충당재산 아님
    return item.trustType === "cash_trust" ? "financial" : "other";
  if (item.deemedCategory === "retirement") return "other"; // 퇴직금 청구권 — §73⑤·§74① 비해당

  // 2) 주식 — buildSummaryCategory의 stock 판정 재사용(상장·비상장 세분)
  const summary = buildSummaryCategory(item);
  if (summary === "stock") {
    const isUnlisted =
      item.category === "unlisted_stock" ||
      item.unlistedStockData != null ||
      item.unlistedStockValuationV2 != null;
    if (isUnlisted) return "unlistedStock";
    // 상장 — 가목 **본문**은 충당에서 빼지만 **단서**(최초상장 + 처분제한)는 되살린다.
    return item.isNewlyListedDisposalRestricted ? "restrictedListed" : "tradableListed";
  }
  if (summary === "realEstate") return "realEstate"; // 부동산·지상권

  // 3) 나머지 — §73⑤·§74① 법정 정의로 세분 (표시용 financial/other 재판정)
  switch (item.category) {
    case "cash":
    case "deposit":
    case "financial":
      return "financial"; // §73⑤ 금전·예금 등
    case "convertible_bond":
      return "eligibleSecurities"; // §74①2호 내국법인 발행 증권 (비상장 가정 — 상장 처분제한 여부는 후속)
    default:
      // receivable(대부금채권)·intangible_ip·crypto_asset·trust_benefit·periodic 등 — 충당 불가
      return "other";
  }
}

/**
 * estate 자동도출 — estateItems + result 평가액에서 PaymentInKindAssets 구성.
 * 분류는 `classifyForPaymentInKind`(§73⑤·§74① 법정분류). buildSummaryCategory(PDF표8) 아님.
 * 금융회사 채무(§10①1호)는 §14 담보채무 자동도출분(collateralDebtDetail.financialDebtAmount)과
 * 채무 행의 금융회사 채무(financialInstitutionDebtRows)를 합산 — 둘 다 §22 순금융재산공제와 동일 근거.
 */
export function derivePaymentInKindAssets(
  estateItems: EstateItem[],
  result: Pick<InheritanceTaxResult, "valuationResults" | "collateralDebtDetail" | "financialInstitutionDebtRows">,
  ineligibleManagementValue: number,
  laterIneligibleValue = 0,
): PaymentInKindAssets {
  const valById = new Map(
    result.valuationResults.map((v) => [v.estateItemId, v.valuatedAmount]),
  );
  let realEstateValue = 0;
  let heirResidenceValue = 0;
  let unlistedStockValue = 0;
  let tradableListedValue = 0;
  let restrictedListedValue = 0;
  let eligibleSecuritiesValue = 0;
  let governmentBondValue = 0;
  let grossFinancialValue = 0;
  // U-48 §73④ — 자산별 연결 §14 자동공제 채무(collateralDebtDetail.amount = 저당 + 임대보증금 · 공제를 켠 항목만)
  const securedDebtById = new Map<string, number>();
  for (const d of result.collateralDebtDetail ?? []) {
    securedDebtById.set(d.estateItemId, (securedDebtById.get(d.estateItemId) ?? 0) + d.amount);
  }
  let unlistedStockNetOfSecured = 0;
  let heirResidenceNetOfSecured = 0;
  let section73_4LeaseDepositDeducted = false;
  const netOfSecured = (item: EstateItem, v: number): number => {
    const debt = securedDebtById.get(item.id) ?? 0;
    if (debt > 0 && (item.leaseDeposit ?? 0) > 0) section73_4LeaseDepositDeducted = true;
    return Math.max(0, v - debt);
  };
  for (const item of estateItems) {
    const v = valById.get(item.id) ?? 0;
    // §74①2호 본문 국채·공채 — 카테고리(§22 기준 "financial")와 무관하게 flag가 우선한다.
    // §73⑤ 금융재산 열거(예금·적금·…·어음)에 채권이 없으므로 grossFinancialValue에서 **항상** 제외.
    // §22 금융재산공제 경로는 이 분기를 타지 않으므로 무영향.
    //
    // 충당 분류는 **상장 여부**가 가른다 — §74①2호**가목** 본문이 "거래소에 상장된 것"을 제2호
    // 전체(국채·공채 포함)에서 제외한다(법제처 XML `<목내용>` 실측 MST 283637):
    //   "가. 거래소에 상장된 것. 다만, 최초로 거래소에 상장되어 물납허가통지서 발송일 전일 현재
    //    「자본시장과 금융투자업에 관한 법률」에 따라 처분이 제한된 경우에는 그러하지 아니하다."
    // §74②2호가 "가목 단서 유가증권(**제1호의 재산을 제외한다**)으로서 거래소에 상장된 것"이라며
    // 1호를 빼는 것이 방증 — §74②1호의 "국채 및 공채"는 가목 관문을 통과한 것을 가리킨다.
    if (item.isGovernmentBond) {
      if (item.isGovernmentBondListed) {
        // 상장 국채 — 충당 대상 아님(가목 본문) + §73①2호 한도2 차감 대상
        // ("거래소에 상장된 유가증권(법령에 따라 처분이 제한된 것은 제외한다)").
        // 차감 축이 가목 제외 축과 **동일 문구**라 기존 tradableListedValue가 그대로 정본이다.
        tradableListedValue += v;
      } else {
        governmentBondValue += v; // §74②1호 충당 1순위
      }
      continue;
    }
    switch (classifyForPaymentInKind(item)) {
      case "realEstate":
        realEstateValue += v;
        // §74②6호 상속인 거주주택 — realEstateValue에 유지(요건1 분자, §73①1호)하되
        // 별도 추적(충당순서 3호서 제외·6호 분리 + §73④ 캡 차감). subset 태그 (KoreanLaw §73·§74 검증 2026-06-19)
        if (item.isHeirResidenceProperty) {
          heirResidenceValue += v;
          heirResidenceNetOfSecured += netOfSecured(item, v);
        }
        break;
      case "financial":
        // §73⑤ 금융재산(금전·예금·보험금·특정금전신탁 등) gross — 금융회사 채무는 아래 별도 합산
        grossFinancialValue += v;
        break;
      case "eligibleSecurities":
        eligibleSecuritiesValue += v; // §74①2호 — 요건1 분자·충당순위 4호
        break;
      case "tradableListed":
        tradableListedValue += v;
        break;
      case "restrictedListed":
        // §74①2호가목 단서 — 충당 2순위·요건1 분자 산입·한도2 미차감
        restrictedListedValue += v;
        break;
      case "unlistedStock":
        unlistedStockValue += v;
        unlistedStockNetOfSecured += netOfSecured(item, v);
        break;
      case "other":
        break; // 충당 불가 — 분자·금융재산 어디에도 미산입(분모 estateBase에는 grossEstateValue로 반영)
    }
  }
  // §10①1호 입증 금융회사 채무 — §14 담보채무 자동도출분 + 채무 행(§22 순금융과 동일 근거) 합산.
  const financialInstitutionDebt = (result.collateralDebtDetail ?? []).reduce(
    (s, d) => s + (d.financialDebtAmount ?? 0),
    result.financialInstitutionDebtRows ?? 0,
  );
  return {
    realEstateValue,
    eligibleSecuritiesValue,
    governmentBondValue, // §74②1호: isGovernmentBond flag로 자동도출 (§73⑤ 금융재산 제외)
    unlistedStockValue,
    tradableListedValue,
    restrictedListedValue, // §74①2호가목 단서: isNewlyListedDisposalRestricted flag로 자동도출
    grossFinancialValue,
    financialInstitutionDebt,
    heirResidenceValue, // 갭4: isHeirResidenceProperty flag로 자동도출 (subset)
    unlistedStockNetOfSecured, // U-48 §73④ 전용 순액
    heirResidenceNetOfSecured, // U-48 §73④ 전용 순액
    ...(section73_4LeaseDepositDeducted ? { section73_4LeaseDepositDeducted: true as const } : {}),
    ineligibleManagementValue,
    laterIneligibleValue,
  };
}
