/**
 * (9) 감자에 따른 이익의 증여 (§39의2) — 불균등 감자 N:N 다주주 안분.
 * 시행령 §29의2①1호(저가)·①2호(고가). 지분율 정확분수(반올림 규정 무).
 * 대주주등 §28②(본인+특수관계인 지분 합산). 할증평가 배제 §53⑧3호.
 */
import { GIFT } from "../legal-codes";
import { applyRate, safeMultiply, safeMultiplyThenDivide } from "../tax-utils";
import { FOR_PROFIT_DONEE_REASON } from "./taxpayer-gate";
import { highDecreaseNetPerShare } from "./capital-helpers";
import type { CalculationStep } from "../types/inheritance-gift.types";
import type {
  DeemedGiftResult,
  CapitalDecreaseInput,
  CapitalDecreaseShareholder,
  CapitalDecreaseMultiDonee,
  CapitalDecreaseVerification,
} from "./types";

const ABSOLUTE_THRESHOLD = 300_000_000;
/** 고가소각 — 차액 전부가 의제배당(소득세법 §17②1호)으로 과세돼 증여재산이 남지 않음(상증법 §4의2③) */
export const DECREASE_DIVIDEND_ALL_TAXED_REASON = "의제배당 과세분 차감 후 이익 없음(§4의2③)";
/** 검증표에서 명단에 없는 주식(발행주식총수 − 입력 주주 주식)을 묶는 행 이름 */
export const CAPITAL_DECREASE_UNLISTED_HOLDER = "명단 외 주주";

const postSharesOf = (s: CapitalDecreaseShareholder) => s.preShares - s.redeemedShares;
const isRelated = (a: CapitalDecreaseShareholder, b: CapitalDecreaseShareholder) =>
  !!a.relationGroup && a.relationGroup === b.relationGroup;

export function calcCapitalDecreaseMulti(input: CapitalDecreaseInput): DeemedGiftResult {
  const sh = input.shareholders ?? [];
  const preTotal = input.preTotalShares ?? 0;
  const evalPrice = input.sharePrice;
  const faceValue = input.faceValue;

  // ─── (1) 감자 후 1주당 평가액 (정확값/표시값 분리) ───
  const totalRedeemed = sh.reduce((a, s) => a + s.redeemedShares, 0);
  const postTotal = preTotal - totalRedeemed;
  const redemptionPaidTotal = sh.reduce(
    (a, s) => a + safeMultiply(s.redeemedShares, s.redemptionPricePerShare ?? 0),
    0,
  );
  // 잔존주주 감자후 주식가액 정확 합계 = 발행총가액 − 총감자대가
  const postValueExactTotal = safeMultiply(preTotal, evalPrice) - redemptionPaidTotal;
  const postPerShareExact = postTotal > 0 ? postValueExactTotal / postTotal : 0;
  const postPerShareDisplay = Math.round(postPerShareExact);

  // ─── (3) 저가/고가 판정 + 고가 액면 게이트 ───
  const redeemers = sh.filter((s) => s.redeemedShares > 0); // 감자주주
  const survivors = sh.filter((s) => s.redeemedShares === 0); // 잔존주주
  // 저가/고가는 감자주주 전원 기준 판정 (redeemers[0] 순서의존 제거): 전원 고가여야 high, 아니면 low.
  const caseType: "low" | "high" =
    redeemers.length > 0 && redeemers.every((s) => (s.redemptionPricePerShare ?? 0) > evalPrice)
      ? "high"
      : "low";
  // 고가 액면 게이트(§29의2①2호 "평가액이 액면가액에 미달하는 경우로 한정") — 고가 판정 시에만
  const faceGateFail = caseType === "high" && (faceValue == null || evalPrice >= faceValue);

  // 저가: 수증자=잔존, 증여자=감자 / 고가: 수증자=감자, 증여자=잔존
  const recipients = caseType === "high" ? redeemers : survivors;
  const donors = caseType === "high" ? survivors : redeemers;

  // ─── (5) 대주주등 판정 (§28②: relationGroup 동일 주주 preShares 합산) ───
  const isMajor = (r: CapitalDecreaseShareholder): boolean => {
    const set = r.relationGroup ? sh.filter((s) => s.relationGroup === r.relationGroup) : [r];
    const sumShares = set.reduce((a, s) => a + s.preShares, 0);
    if (sumShares * 100 >= preTotal) return true; // 지분 1%
    if (faceValue != null && safeMultiply(sumShares, faceValue) >= ABSOLUTE_THRESHOLD) return true; // 액면 3억
    return false;
  };

  // ─── (4)(6)(7) 수증자별 산출 ───
  const donees: CapitalDecreaseMultiDonee[] = recipients.map((rcpt) => {
    const relatedDonors = donors.filter((dn) => isRelated(rcpt, dn));
    // 고가 1주당 차액 — net=true면 의제배당(소득세법 §17②1호) 과세분을 뺀 값(상증법 §4의2③ · 상속증여세과-270).
    //   30%·3억 판정은 차감 전(gross)으로 한다 — 안분은 1주당 값에서 빼므로 증여자별로 비례 차감된다.
    const highDiff = (net: boolean): number =>
      net
        ? highDecreaseNetPerShare(rcpt.redemptionPricePerShare ?? 0, evalPrice, rcpt.acquisitionPricePerShare)
        : (rcpt.redemptionPricePerShare ?? 0) - evalPrice;

    // 증여자별 분해 amount(i←j) = floor( base(i,j) × ratioShares / postTotal )  ← floor 각 항
    // potential/raw = "한 번에" floor (시행령 산식: 특수관계인 합을 한 번에 곱하고 floor)
    const perDonor = (dn: CapitalDecreaseShareholder): number => {
      if (postTotal <= 0) return 0;
      if (caseType === "high") {
        const diffI = highDiff(true); // 수증자(감자) 대가 − 평가 − 의제배당 과세분
        if (diffI <= 0) return 0;
        return safeMultiplyThenDivide(safeMultiply(diffI, rcpt.redeemedShares), postSharesOf(dn), postTotal);
      }
      const diffJ = evalPrice - (dn.redemptionPricePerShare ?? 0); // 평가 − 증여자(감자) 대가
      if (diffJ <= 0) return 0;
      return safeMultiplyThenDivide(safeMultiply(diffJ, dn.redeemedShares), postSharesOf(rcpt), postTotal);
    };

    // "한 번에" floor 합계 (rawTotal / potentialAmount)
    const oneShotTotal = (donorSet: CapitalDecreaseShareholder[], net = true): number => {
      if (postTotal <= 0) return 0;
      if (caseType === "high") {
        const diffI = highDiff(net);
        if (diffI <= 0) return 0;
        const baseI = safeMultiply(diffI, rcpt.redeemedShares);
        const sumDonorShares = donorSet.reduce((a, dn) => a + postSharesOf(dn), 0);
        return safeMultiplyThenDivide(baseI, sumDonorShares, postTotal);
      }
      const weightSum = donorSet.reduce(
        (a, dn) => a + safeMultiply(Math.max(0, evalPrice - (dn.redemptionPricePerShare ?? 0)), dn.redeemedShares),
        0,
      );
      return safeMultiplyThenDivide(weightSum, postSharesOf(rcpt), postTotal);
    };

    const potentialAmount = oneShotTotal(donors); // 게이트 무시 전체 증여자
    const rawTotal = oneShotTotal(relatedDonors); // 특수관계 증여자만 (고가: 의제배당 차감 후)
    const grossRawTotal = caseType === "high" ? oneShotTotal(relatedDonors, false) : rawTotal; // 기준금액 판정용

    // 게이트 (순서: 액면 → 대주주 → 특수관계 → 기준금액)
    const reject = (reason: string, threshold: number): CapitalDecreaseMultiDonee => ({
      name: rcpt.name,
      isTaxable: false,
      nonTaxableReason: reason,
      total: 0,
      potentialAmount,
      thresholdApplied: threshold,
      fromDonors: [],
    });

    if (faceGateFail) return reject("고가소각: 평가액이 액면가 이상(§29의2①2호 미충족)", 0);
    if (!isMajor(rcpt)) return reject("대주주 아님", 0);
    if (relatedDonors.length === 0) return reject("비특수관계", 0);

    // (6) 기준금액 — 차액 비율 ≥ 30%면 0, 아니면 3억
    const ratioNumer =
      caseType === "high"
        ? (rcpt.redemptionPricePerShare ?? 0) - evalPrice
        : // 저가: 특수관계 증여자 중 최저 소각가(최대 차액) 기준 — relatedDonors[0] 순서의존 제거
          evalPrice - Math.min(...relatedDonors.map((d) => d.redemptionPricePerShare ?? 0));
    const threshold = ratioNumer >= applyRate(evalPrice, 0.3) ? 0 : ABSOLUTE_THRESHOLD;
    // §43² — 3억 쪽 판정에만 이 수증자의 1년 이내 같은 호 선행 이익을 더한다(과세액은 rawTotal 그대로)
    if (!(grossRawTotal > 0 && grossRawTotal + (rcpt.priorSameClauseGain ?? 0) >= threshold)) return reject("기준금액 미달", threshold);
    // 「상증법」§2 9호·§4의2①·③ — 과세요건을 다 갖춰도 영리법인은 수증자가 아니다.
    // 요건 게이트 **뒤**에 둔다: 요건 미충족이면 그 사유가 먼저다(납세의무 이전에 이익 자체가 없다).
    // 증여자 행의 표지는 여기에 오지 않는다 — recipients(저가=잔존·고가=감자주주)만 도는 루프다.
    if (rcpt.isForProfitCorp === true) return reject(FOR_PROFIT_DONEE_REASON, threshold);
    if (rawTotal <= 0) return reject(DECREASE_DIVIDEND_ALL_TAXED_REASON, threshold);
    const deemedDividendExcluded = grossRawTotal - rawTotal;

    // (7) 증여자별 floor 안분 — 마지막 증여자 잔액 흡수
    const fromDonors: { donorName: string; amount: number }[] = [];
    let running = 0;
    relatedDonors.forEach((dn, idx) => {
      const amt = idx < relatedDonors.length - 1 ? perDonor(dn) : rawTotal - running;
      fromDonors.push({ donorName: dn.name, amount: amt });
      running += amt;
    });

    return {
      name: rcpt.name, isTaxable: true, total: rawTotal, thresholdApplied: threshold, fromDonors,
      ...(deemedDividendExcluded > 0 && { deemedDividendExcluded }),
      ...(caseType === "high" && rcpt.acquisitionPricePerShare == null && { acquisitionPriceMissing: true }),
    };
  });

  // ─── 검증표 (감자 후 보유 주식 기준 postValue floor + 마지막 보유 행 잔액 흡수 → 합계 증감 0) ───
  // RO2612 view-gift-06 — 감자후 가액은 「감자 후 보유 주식수 × 감자 후 1주당 정확값」이다.
  //   · 일부만 소각한 주주도 남은 주식의 감자후 가액이 있다(종전: 소각 주주면 0).
  //   · 명단 밖 주식(⑧은 명단 합계 = 발행주식총수를 요구하지 않는다)은 「명단 외 주주」 행으로 나눈다
  //     (종전: 마지막 잔존주주가 그 몫까지 흡수해 감자후 가액·증감이 부풀었다).
  //   표시용 검증표다 — 증여재산가액·세액 산식은 위 (4)~(7)이 정하고 여기서 바뀌지 않는다.
  const listedPreShares = sh.reduce((a, s) => a + s.preShares, 0);
  const unlistedPreShares = Math.max(0, preTotal - listedPreShares);
  type VerifRow = { key: string; name: string; preShares: number; redeemedShares: number; redemptionPrice: number };
  const verifRows: VerifRow[] = [
    ...sh.map((s) => ({
      key: s.id,
      name: s.name,
      preShares: s.preShares,
      redeemedShares: s.redeemedShares,
      redemptionPrice: s.redemptionPricePerShare ?? 0,
    })),
    ...(unlistedPreShares > 0
      ? [{ key: "__unlisted__", name: CAPITAL_DECREASE_UNLISTED_HOLDER, preShares: unlistedPreShares, redeemedShares: 0, redemptionPrice: 0 }]
      : []),
  ];
  const holders = verifRows.filter((v) => v.preShares - v.redeemedShares > 0);
  let postRunning = 0;
  const postValueOf = new Map<string, number>();
  holders.forEach((v, idx) => {
    const isLast = idx === holders.length - 1;
    const val = isLast
      ? postValueExactTotal - postRunning
      : safeMultiplyThenDivide(v.preShares - v.redeemedShares, postValueExactTotal, postTotal);
    postValueOf.set(v.key, val);
    if (!isLast) postRunning += val;
  });
  const verification: CapitalDecreaseVerification[] = verifRows.map((v) => {
    const preValue = safeMultiply(v.preShares, evalPrice);
    const redemptionPaid = safeMultiply(v.redeemedShares, v.redemptionPrice);
    const postValue = postValueOf.get(v.key) ?? 0;
    return { name: v.name, preValue, redemptionPaid, postValue, delta: postValue + redemptionPaid - preValue };
  });

  // ─── 최종 조립 ───
  const deemedGiftValue = donees.reduce((a, d) => a + (d.isTaxable ? d.total : 0), 0);
  const breakdown: CalculationStep[] = [
    { label: "감자 후 1주당 평가액", amount: postPerShareDisplay, lawRef: GIFT.CAPITAL_DECREASE },
    {
      label: caseType === "high" ? "증여재산가액 (고가소각 §39의2①2호)" : "증여재산가액 (저가소각 §39의2①1호)",
      amount: deemedGiftValue,
      lawRef: GIFT.CAPITAL_DECREASE,
      note: `과세 수증자 ${donees.filter((d) => d.isTaxable).length}명`,
    },
  ];

  return {
    type: "capital_decrease",
    applied: deemedGiftValue > 0,
    deemedGiftValue,
    breakdown,
    exclusionReason:
      deemedGiftValue > 0
        ? undefined
        : donees.some((d) => d.nonTaxableReason === FOR_PROFIT_DONEE_REASON)
          ? FOR_PROFIT_DONEE_REASON
          : "과세 요건 충족 수증자 없음(대주주·특수관계·기준금액·액면 게이트)",
    legalBasis: GIFT.CAPITAL_DECREASE,
    capitalDecreaseMulti: { caseType, postPerShareExact, postPerShareDisplay, donees, verification },
  };
}
