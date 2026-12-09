/** 합병 §38 — 합병후 1주당 평가가액 산정(§28⑤) + 대주주 판정(§28②) + 분할합병(§28⑦). */
import { GIFT } from "../legal-codes";
import { safeMultiply, safeMultiplyThenDivide } from "../tax-utils";
import { computeMergerSimpleAvg, isSameMergerShareholder, isSmallShareholder } from "./capital-helpers";
import type { MergerInput, MergerShareholders } from "./types";

const MAJOR_FACE_VALUE_THRESHOLD = 300_000_000;

export const NOT_MAJOR_SHAREHOLDER_REASON = `대주주등 아님 — 특수관계인 포함 지분 1% 미만이고 액면가액 3억원 미만 (${GIFT.MERGER}① · ${GIFT.MERGER_MAJOR_SHAREHOLDER})`;

/** 「상증법」§38① · 「상증령」§28① — 특수관계 법인 간 합병이 아니면 과세대상이 아니다 */
export const MERGER_NOT_RELATED_REASON = `특수관계에 있는 법인 간의 합병이 아님 — 과세대상 아님 (${GIFT.MERGER}① · ${GIFT.MERGER_RELATED_COMPANY})`;

/** 증여이익 전부가 합병 의제배당으로 소득세 과세 — 남는 증여재산 없음(「상증법」§4의2③) */
export const MERGER_DIVIDEND_ALL_TAXED_REASON = `의제배당 과세분 차감 후 이익 없음 (${GIFT.MERGER_DEEMED_DIVIDEND} · ${GIFT.DONEE_INCOME_OR_CORP_TAXED})`;

/** 의제배당 차감액 — 이익을 넘겨 빼지 않는다 */
export function mergerDividendDeduction(gain: number, deemedDividend: number | undefined): number {
  return Math.min(Math.max(0, deemedDividend ?? 0), Math.max(0, gain));
}

/** 한 합병당사법인에서의 §28② 판정 — 1% 이상이면 확정, 미만이면 액면가 3억(액면가 미입력 = 판정 불가 undefined) */
function majorInCompany(owned: number, total: number, faceValuePerShare: number | undefined): boolean | undefined {
  if (total > 0 && owned * 100 >= total) return true;
  if (!(faceValuePerShare !== undefined && faceValuePerShare > 0)) return undefined;
  return safeMultiply(owned, faceValuePerShare) >= MAJOR_FACE_VALUE_THRESHOLD;
}

/** 환산비로 교부받는 주식수 — 1주 미만 버림. 환산비가 없거나 0이면 계산 불가(undefined) */
function exchangedShares(shares: number, ratio: { numer: number; denom: number } | undefined): number | undefined {
  if (!ratio || !(ratio.numer > 0 && ratio.denom > 0)) return undefined;
  return safeMultiplyThenDivide(shares, ratio.numer, ratio.denom);
}

/** 신설합병 — 신설법인 합병 후 보유 기준 §28② 판정. 주식수·환산비가 없으면 판정 불가(undefined) */
function majorInNewCompany(
  sh: MergerShareholders,
  k: MergerShareholders["overvalued"][number],
  sameUnder: MergerShareholders["undervalued"][number] | undefined,
  postTotal: number | undefined,
): boolean | undefined {
  if (!(postTotal !== undefined && postTotal > 0)) return undefined;
  const fromOver = exchangedShares(k.shares, sh.exchangeRatio);
  const fromUnder = sameUnder ? exchangedShares(sameUnder.shares, sh.underExchangeRatio) : 0;
  if (fromOver === undefined || fromUnder === undefined) return undefined;
  return majorInCompany(fromOver + fromUnder + (k.newCompanyRelatedShares ?? 0), postTotal, sh.newCompanyFaceValuePerShare);
}

/**
 * 「상증법」§38① · 「상증령」§28② — 매트릭스 수증자가 대주주등인지.
 * §38①은 「소멸하거나 흡수되는 법인 **또는** 신설되거나 존속하는 법인」의 대주주등을 과세하므로
 * 과대평가법인 또는 (동일인이 있으면) 과소평가법인 어느 한쪽에서 대주주등이면 대주주등이다(합병 전 보유 기준).
 * 지분·액면가 모두 본인 + 같은 법인 특수관계인 주식수로 판정한다(사용자 결정 2026-12-02 — 「포함하여」가 두 기준에 걸린다).
 * 신설합병(`isNewCompanyMerger`)이면 신설법인에서도 판정한다 — 합병 후 본인 주식수 = 과대평가법인 교부분 +
 * (동일인이면) 과소평가법인 교부분(각각 1주 미만 버림 — 교부주식수 산정과 같은 방식) + 신설법인 특수관계인 주식수,
 * 분모 = 합병 후 신설법인 주식수(`postMergerTotalShares`). 흡수합병 존속법인은 합병 전 보유로만 본다(사용자 결정 2026-12-02).
 * 반환: true 대주주등 · false 아님(확정) · undefined 판정 입력 부족(⑧·Zod가 막는다 — 엔진은 제외하지 않는다).
 */
export function judgeMergerRecipientMajor(
  sh: MergerShareholders,
  k: MergerShareholders["overvalued"][number],
  postMergerTotalShares?: number,
): boolean | undefined {
  const overTotal = sh.overvalued.reduce((s, x) => s + x.shares, 0);
  const legs = [majorInCompany(k.shares + (k.relatedShares ?? 0), overTotal, sh.overFaceValuePerShare)];
  const sameUnder = sh.undervalued.find((u) => isSameMergerShareholder(k.id, u.id));
  if (sameUnder) {
    const underTotal = sh.undervalued.reduce((s, x) => s + x.shares, 0);
    legs.push(majorInCompany(sameUnder.shares + (sameUnder.relatedShares ?? 0), underTotal, sh.underFaceValuePerShare));
  }
  if (sh.isNewCompanyMerger) legs.push(majorInNewCompany(sh, k, sameUnder, postMergerTotalShares));
  if (legs.includes(true)) return true;
  if (legs.includes(undefined)) return undefined;
  return false;
}

/**
 * §28⑦ 분할합병 — 분할사업부문 합병직전 1주당 평가가액(과대평가측 베이스).
 * - net_asset_ratio(2016.2.4 이전, 상증칙 §10의2): 분할법인 분할직전 1주평가 × (분할사업부문 순자산 ÷ 분할법인 순자산)
 * - supplementary(2016.2.5~): §63①1나 보충평가액 = overvaluedSharePrice 직접
 * 분할합병이 아니면 overvaluedSharePrice 그대로.
 */
export function resolveSplitOvervalued(input: MergerInput): number {
  if (input.isSplitMerger && input.splitValuationMode === "net_asset_ratio") {
    return safeMultiplyThenDivide(
      input.splitCompanyPreSharePrice ?? 0,
      input.splitBusinessNetAsset ?? 0,
      input.splitCompanyNetAsset ?? 0,
    );
  }
  return input.overvaluedSharePrice;
}

/**
 * ㉮ 합병후 1주당 평가가액 (§28⑤).
 * - direct(기본): 사용자 입력 mergedSharePrice (회귀 보존)
 * - auto: 단순평균액 = (과대평가 1주평가×주식수 + 과소평가 1주평가×주식수) ÷ 합병후 주식수
 *   상장(isListed) + 종가평균(listedPostAvgPrice) 입력 시 Min(종가평균, 단순평균액).
 * 반환: { mergedSharePrice, computedSimpleAvg? } — computedSimpleAvg는 auto echo용.
 */
export function resolveMergedPrice(input: MergerInput): { mergedSharePrice: number; computedSimpleAvg?: number } {
  if ((input.caseType ?? "stock") === "non_stock" || (input.mergedPriceMode ?? "direct") !== "auto") {
    return { mergedSharePrice: input.mergedSharePrice ?? 0 };
  }
  const simpleAvg = computeMergerSimpleAvg(
    input.overvaluedSharePrice,
    input.preMergerShares ?? 0,
    input.underSharePrice ?? 0,
    input.underPreShares ?? 0,
    input.postMergerTotalShares ?? 0,
  );
  const mergedSharePrice =
    input.isListed && (input.listedPostAvgPrice ?? 0) > 0 ? Math.min(input.listedPostAvgPrice!, simpleAvg) : simpleAvg;
  return { mergedSharePrice, computedSimpleAvg: simpleAvg };
}

/**
 * §28② 대주주 판정 echo — 지분 1% 이상 OR 액면가액 3억 이상.
 * (= !소액주주, De Morgan). 입력 없으면 undefined(판정 불가 — 차단 아님).
 */
export function resolveMajorShareholderEcho(input: MergerInput): boolean | undefined {
  if (input.shareholderTotalShares === undefined && input.faceValueSum === undefined) return undefined;
  return !isSmallShareholder({
    ownedShares: input.shareholderOwnedShares ?? 0,
    totalShares: input.shareholderTotalShares ?? 0,
    faceValueSum: input.faceValueSum ?? 0,
  });
}
