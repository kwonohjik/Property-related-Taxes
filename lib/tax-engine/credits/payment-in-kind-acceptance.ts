/**
 * 물납 유가증권 수납가액 — 상증령 §75①3호
 *
 * 결정세액 미영향 납부방법 투영(물납 카드에서 호출). 단일 진실 — UI 재구현 금지.
 *
 * 원칙(§75① 본문): 수납가액 = 상속재산의 가액(평가기준일).
 * 3호: 평가기준일부터 물납허가통지서 발송일 전일까지 유가증권 가액이 기준 비율 이상 하락하고
 *      그 하락이 3호의 사유로 생겼으면 발송일 전일 평가액(2호 각 목)으로 수납한다.
 *   후단: 그 전체평가액이 물납신청세액에 미달하고 다른 상속재산을 합산해도 미달하면
 *         「해당 미달하는 세액」을 전체평가액에 가산한다.
 *
 * 시기 구분 — 물납 신청일 기준(부칙 원문 KoreanLaw 실독 2026-12-07):
 *   · 2002.12.31. 이전: 3호 없음 — 영 제17828호 부칙 §8(2003.1.1. 이후 최초 신청분부터)
 *   · 2003.1.1.~2020.2.10.: 100분의 50 · 「주요 재산을 처분하는 등 상속인의 부실 경영」
 *   · 2020.2.11. 이후: 100분의 30 · 「정당한 사유 없이」 합병·분할 / 주요 재산 처분 / 배당 증가 / 유사 사유
 *     — 영 제30391호 부칙 §13(시행일 이후 물납을 신청하는 분부터)
 *
 * 1호(증자·감자): 상속개시일부터 수납 전까지 증자·감자가 있으면 상증칙 §20의2① 산식으로 1주당 수납가액을 환산한다.
 *   여러 건이면 일어난 순서대로 연쇄 적용하고 건마다 원 미만을 버린다(국세청 재산세과-91, 2011.2.23. —
 *   {15,000 + 5,000×0.4}/1.4 = 12,142 → {12,142 + 10,000×0.5}/1.5 = 11,428). 공모증자·특별법 증자 신주는
 *   산식을 적용하지 않는다(§20의2②). 신·구주 구분 없이 물납 가능(재산(상속)46014-310) → 주식 수는 신청 시점 보유분.
 *   1호와 3호가 함께 해당할 때의 계산 방법은 명문·해석례가 없다 — 1호 1주당 수납가액 × 보유 주식 수를
 *   3호의 「평가기준일 현재의 상속재산의 가액」 자리에 두고 경고(확인 필요)를 낸다.
 *
 * 범위 밖: 2호(연부연납 분납세액 물납) — 카드에서 안내만.
 */
import { safeMultiplyThenDivide } from "../tax-utils";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import { classifyForPaymentInKind } from "./payment-in-kind";
import { TAX_CREDIT } from "../legal-codes";
import type { EstateItem } from "../types/inheritance-gift.types";
import type {
  CapitalChangeEvent,
  CapitalChangeStep,
  PaymentInKindAcceptanceEra,
  SecuritiesAcceptanceInput,
  SecuritiesAcceptanceResult,
} from "../types/inheritance-payment-in-kind.types";

/** 3호 신설 시행일 (영 제17828호 부칙 §8) */
const ERA_2003_START = "2003-01-01";
/** 3호 100분의 30 개정 시행일 (영 제30391호 부칙 §13) */
const ERA_2020_START = "2020-02-11";

export function resolveAcceptanceEra(applicationDate: string): PaymentInKindAcceptanceEra {
  // YYYY-MM-DD 문자열은 사전순 비교 = 날짜순 비교
  if (applicationDate < ERA_2003_START) return "pre2003";
  if (applicationDate < ERA_2020_START) return "rate50";
  return "rate30";
}

/**
 * 수납가액을 계산할 수 있는 주식의 주식 수 — 현행 §74① 충당 가능 주식만.
 *   · 최초 상장 + 처분 제한 상장주식(§74①2호가목 단서) → `listedStockShares`
 *   · 비상장주식(§74①2호나목) → 평가 입력의 소유 주식 수
 * 처분 제한 없는 상장주식·국채·공채·주식 수 미입력 항목은 0(선택지에서 빠진다).
 */
export function acceptanceStockShares(item: EstateItem): number {
  if (item.isGovernmentBond) return 0;
  const cls = classifyForPaymentInKind(item);
  if (cls === "restrictedListed") return item.listedStockShares ?? 0;
  if (cls === "unlistedStock") {
    return item.unlistedStockValuationV2?.ownedShares ?? item.unlistedStockData?.ownedShares ?? 0;
  }
  return 0;
}

/** 비율 소수 6자리 → 정수(×1,000,000). 입력 정밀도 6자리까지 — 그 아래는 toFixed 반올림 */
const RATIO_SCALE = 1_000_000n;
function scaledRatio(ratio: number): bigint {
  const [i, f = ""] = ratio.toFixed(6).split(".");
  return BigInt(i + f.padEnd(6, "0"));
}

/**
 * 상증칙 §20의2① 산식 연쇄 — 1주당 가액을 유리수 num/den으로 시작해(평가기준일 가액 ÷ 상속 주식 수)
 * 적용되는 건마다 원 미만을 버린 정수가 된다.
 */
export function chainCapitalChanges(
  baseTotalValue: number,
  shares: number,
  events: CapitalChangeEvent[],
): { steps: CapitalChangeStep[]; num: bigint; den: bigint } {
  let num = BigInt(Math.max(0, baseTotalValue));
  let den = BigInt(Math.max(1, shares));
  const steps: CapitalChangeStep[] = [];
  for (const e of events) {
    const unitBefore = Number(num / den);
    if (e.excluded && (e.kind === "free_issue" || e.kind === "paid_issue")) {
      steps.push({ ...e, unitBefore, unitAfter: unitBefore });
      continue;
    }
    const r = scaledRatio(e.ratio);
    const a = BigInt(Math.max(0, Math.floor(e.perShareAmount)));
    const isIssue = e.kind === "free_issue" || e.kind === "paid_issue";
    if (r <= 0n || (!isIssue && r >= RATIO_SCALE)) {
      throw new TaxCalculationError(
        TaxErrorCode.INVALID_INPUT,
        "calcSecuritiesAcceptance: 신주배정수는 0보다, 감자주식수는 0보다 크고 1보다 작아야 합니다.",
      );
    }
    const paid = e.kind === "paid_issue" || e.kind === "paid_reduction";
    // 과세가액 ± (1주당 금액 × 비율) — 분자·분모에 RATIO_SCALE·den을 곱해 정수로
    const adj = paid ? a * r * den : 0n;
    const top = isIssue ? num * RATIO_SCALE + adj : num * RATIO_SCALE - adj;
    const bottom = den * (isIssue ? RATIO_SCALE + r : RATIO_SCALE - r);
    const unit = top > 0n ? top / bottom : 0n;
    steps.push({ ...e, unitBefore, unitAfter: Number(unit) });
    num = unit;
    den = 1n;
  }
  return { steps, num, den };
}

export function calcSecuritiesAcceptance(
  input: SecuritiesAcceptanceInput,
): SecuritiesAcceptanceResult {
  const {
    applicationDate,
    requestedTax,
    shares,
    baseTotalValue,
    noticeUnitValue,
    declineReasonApplies,
    otherEstateValue,
  } = input;

  const era = resolveAcceptanceEra(applicationDate);
  const thresholdPercent = era === "rate50" ? 50 : era === "rate30" ? 30 : null;
  const warnings: string[] = [];

  // §75①1호 — 증자·감자가 있으면 1주당 수납가액을 환산하고, 주식 수는 신청 시점 보유분으로 한다
  const events = input.capitalChanges ?? [];
  let effShares = shares;
  let effBaseTotal = baseTotalValue;
  let capitalChange: SecuritiesAcceptanceResult["capitalChange"];
  if (events.length > 0) {
    const currentShares = Math.max(0, Math.floor(input.currentShares ?? 0));
    if (currentShares <= 0) {
      throw new TaxCalculationError(
        TaxErrorCode.INVALID_INPUT,
        "calcSecuritiesAcceptance: 증자·감자가 있으면 물납 신청 시점 보유 주식 수가 필요합니다.",
      );
    }
    const chain = chainCapitalChanges(baseTotalValue, shares, events);
    effShares = currentShares;
    effBaseTotal = safeMultiplyThenDivide(Number(chain.num), currentShares, Number(chain.den));
    capitalChange = {
      steps: chain.steps,
      acceptanceUnitValue: Number(chain.num / chain.den),
      currentShares,
      adjustedTotalValue: effBaseTotal,
    };
    if (chain.steps.some((st) => st.excluded && (st.kind === "free_issue" || st.kind === "paid_issue"))) {
      warnings.push(
        `공모증자(자본시장법 §119)·특별법 증자로 발행한 신주는 수납가액 산식을 적용하지 않았습니다 — ${TAX_CREDIT.PAYMENT_IN_KIND_ACCEPTANCE_CAPITAL_CHANGE_EXCLUSION}.`,
      );
    }
    if (thresholdPercent != null) {
      warnings.push(
        `확인 필요: 증자·감자가 있어 하락 여부를 「1호로 환산한 1주당 수납가액 × 보유 주식 수」와 발송일 전일 전체평가액으로 비교했습니다 — ${TAX_CREDIT.PAYMENT_IN_KIND_ACCEPTANCE_CAPITAL_CHANGE}(증자·감자)와 ${TAX_CREDIT.PAYMENT_IN_KIND_ACCEPTANCE}(하락)가 함께 해당할 때의 계산 방법은 법령·해석례에 명문이 없습니다.`,
      );
    }
  }

  const noticeTotalValue = noticeUnitValue * effShares;
  const declineAmount = Math.max(0, effBaseTotal - noticeTotalValue);
  // 「100분의 N 이상 하락」 — 정수 비교(하락액 × 100 ≥ 평가기준일 가액 × N)
  const meetsDeclineRate =
    thresholdPercent != null &&
    effBaseTotal > 0 &&
    declineAmount * 100 >= effBaseTotal * thresholdPercent;
  const revalued = meetsDeclineRate && declineReasonApplies;

  let shortfallAddition = 0;
  let acceptanceTotalValue = effBaseTotal;
  if (revalued) {
    acceptanceTotalValue = noticeTotalValue;
    const combined = noticeTotalValue + otherEstateValue;
    if (noticeTotalValue < requestedTax && combined < requestedTax) {
      // 「해당 미달하는 세액」 — 다른 재산을 합산하고도 남는 미달분(문언상 직전 조건의 미달)
      shortfallAddition = requestedTax - combined;
      acceptanceTotalValue = noticeTotalValue + shortfallAddition;
      if (otherEstateValue > 0) {
        warnings.push(
          `다른 상속재산을 합산하고도 모자란 금액만 가산했습니다 — ${TAX_CREDIT.PAYMENT_IN_KIND_ACCEPTANCE} 후단 「다른 재산의 가액을 합산하더라도 … 미달하는 경우에는 해당 미달하는 세액」. 상속인이 고유재산으로 내야 하던 부족분을 없애려는 개정 취지와 같은 금액입니다.`,
        );
      }
    }
  }

  // 이 종목으로 낼 세액 — 비상장주식이면 §73④ 한도까지
  const payableTax = Math.min(requestedTax, input.payableByStock ?? requestedTax);
  // 물납할 주식 수 = 이 종목으로 낼 세액 ÷ 1주당 수납가액(= 수납가액 ÷ 주식 수), 1주 미만 버림, 보유 주식 수 상한
  const sharesToPay =
    acceptanceTotalValue > 0
      ? Math.min(effShares, safeMultiplyThenDivide(payableTax, effShares, acceptanceTotalValue))
      : 0;
  const paidValue =
    effShares > 0 ? safeMultiplyThenDivide(acceptanceTotalValue, sharesToPay, effShares) : 0;
  const remainingTax = Math.max(0, payableTax - paidValue);

  if (remainingTax > 0) {
    warnings.push(
      sharesToPay >= effShares
        ? "이 종목을 전부 물납해도 물납신청세액이 남습니다 — 남는 세액은 이 종목으로 낼 수 없습니다."
        : "주식은 1주 단위라 1주 미만은 버렸습니다 — 남는 세액은 금전 등으로 냅니다. 1주를 더 물납하면 세액을 넘는 부분은 포기·국가 증여 조건이라 돌려받거나 다른 세금에 충당할 수 없습니다(국세청 재재산46014-151·징세46101-180).",
    );
  }

  return {
    era,
    thresholdPercent,
    noticeTotalValue,
    declineAmount,
    meetsDeclineRate,
    revalued,
    shortfallAddition,
    acceptanceTotalValue,
    sharesToPay,
    paidValue,
    remainingTax,
    ...(capitalChange ? { capitalChange } : {}),
    warnings,
  };
}
