/**
 * §41의3 상장이익 · §41의5 합병상장이익 — **요건 판정**(S1: 기간·시장·연혁·정산기준일 / S2: 관계·경로·합병 상대).
 *
 * 계획서: docs/02-design/features/gift-listing-gain-requirement-judgement.plan.md
 *
 * - 법 §41의3① 「그 주식등을 증여받거나 취득한 날부터 5년 이내에 … 증권시장으로서 대통령령으로 정하는
 *   증권시장에 상장」 · 령 §31의3② 「유가증권시장 및 코스닥시장」. 코넥스는 모든 연혁 구간에서 제외
 *   (조심2019중0344 · 기획재정부 재산세제과-44).
 * - 법 §41의5① 「5년 이내에 … 특수관계에 있는 주권상장법인과 합병」 — 시장 칸 없음(D-6), 상대방은 3상태(령 §31의5③).
 * - 법 §41의3③ 정산기준일 = 상장일부터 3개월이 되는 날(보유자가 그 안에 사망·증여·양도하면 그날).
 *   §41의5②가 준용하며 「상장일」은 「합병등기일」로 본다.
 * - 기간은 민법(국기법 §4 → 민법 §157·§160) — `civil-period.ts`. 요건 기간이라 민법 §161 연장 없음.
 * - 연혁: 취득일 2016.2.5. 전은 구 상증령 §31의6(기준금액 OR 판정) 구간 → 계산하지 않음(D-7, Q-5).
 *   기준일은 취득일(조심2019중0344).
 * - S2 경로(법 §41의3② · §41의5①): 1호 최대주주등으로부터 증여·유상취득 / 2호 증여받은 재산(주식 취득일부터
 *   소급하여 3년 이내에 최대주주등으로부터 증여받은 재산 — §41의3②2호 괄호, §41의5에도 같음)으로 최대주주등이 아닌
 *   자로부터 취득 / §41의5①3호 다른 법인 주식 취득으로 그 다른 법인의 최대주주등이 됨. 2·3호에서 판 사람이 최대주주등이면
 *   1호 유상취득으로 판정한다(불성립이 아니다).
 *
 * - S3 ⑨(법 §41의3⑨ — §41의5②가 준용): 「거짓이나 그 밖의 부정한 방법으로 증여세를 감소시킨 것으로 인정되는 경우에는
 *   특수관계인이 아닌 자 간의 증여에 대해서도 제1항 및 제2항을 적용한다. 이 경우 제1항 중 기간에 관한 규정은 없는 것으로
 *   본다.」 — 사용자 결정(2026-12-05, V-11): 관계 요건과 5년 기간을 **특수관계인이 아닌 자 간의 증여에만** 푼다.
 *   특수관계인이 5년을 넘긴 경우·유상취득(1호 유상, 판 사람이 최대주주등인 2·3호)은 ⑨를 적용하지 않고 확인 필요로
 *   표시한다(문언이 「증여」 — 근거 없는 불리 적용 금지). ② 경로(최대주주등으로부터)는 ⑨에서도 그대로 요구한다.
 *
 * `acquisitionRoute`가 없으면 관계·경로는 `not_judged`(S1 동작, 엔진 직접 호출 하위호환).
 */
import { format, isRealIsoDate } from "../utc-date";
import { isWithinPeriod, isWithinPeriodMonths, periodEndFrom, periodEndFromMonths } from "../civil-period";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import { GIFT } from "../legal-codes/inheritance-gift";
import type { ListingGainInput } from "./types";

/** 이 날 전에 취득한 주식은 구 상증령 §31의6 구간이라 계산하지 않는다(령 제26960호 시행일). */
export const LISTING_GAIN_ERA_START = "2016-02-05";

export type ListingMarket = "kospi" | "kosdaq" | "konex";
export type SettlementEventKind = "death" | "gift" | "transfer";
export type JudgeFact = "met" | "unmet" | "unknown" | "not_judged";
export type AcquisitionRoute = NonNullable<ListingGainInput["acquisitionRoute"]>;
type Tri = "yes" | "no" | "unknown";

export interface ListingGainJudgment {
  eventType: "listing" | "merger";
  verdict: "established" | "partially_established" | "not_established" | "undetermined";
  /** 적용 법령 미구현 구간 — 요건 판정과 다른 표지(D-7) */
  eraBlocked?: true;
  acquisitionDate: string;
  eventDate: string;
  /** 5년 — 만료일(민법). `waived`는 ⑨로 기간 규정이 없는 것으로 본 경우 */
  period: { fact: JudgeFact; deadline: string; waived?: true };
  /** listing만 */
  market?: { fact: JudgeFact; market: ListingMarket };
  relation: { fact: JudgeFact };
  /**
   * 경로 — `selected`는 입력한 경로, `resolved`는 판정한 경로(2·3호인데 판 사람이 최대주주등이면 purchase_from_major).
   * `fundWithin3y`는 fund_* 경로만 — 자금 증여일부터 3년이 되는 날(민법)까지 주식을 취득했는가.
   */
  route: {
    fact: JudgeFact;
    selected?: AcquisitionRoute;
    resolved?: AcquisitionRoute;
    fundWithin3y?: { fact: JudgeFact; deadline: string };
  };
  /** merger만(S2) — 합병 상대가 령 §31의5③ 특수관계 주권상장법인인가 */
  mergerCounterpart?: { fact: JudgeFact };
  /**
   * S3 — ⑨ 거짓·부정 방법이 **인정됨**으로 답했을 때만. `relief`: 관계·기간 완화를 적용함(met) / 적용하지 않음(unmet) /
   * 모름에 따라 달라짐(unknown) / 특수관계인이고 5년 이내라 완화가 필요 없음(not_needed).
   * `note`: 적용하지 않은 이유 — 특수관계인의 5년 초과(V-11) · 유상취득(문언 「증여」).
   */
  unfairMethod?: {
    relief: "met" | "unmet" | "unknown" | "not_needed";
    note?: "related_period_not_waived" | "purchase_not_covered";
  };
  /** S2 — 환급 방향일 때의 경로별 규칙(§41의3④ 단서 「증여받은 때에 납부한 당초의 증여세액」) */
  refundRule?: "allowed" | "no_original_tax" | "needs_fund_gift_value";
  settlement: { date: string; basis: "event_plus_3m" | "holder_event"; kind?: SettlementEventKind };
  /** 불충족 사유 (화면 문구) */
  unmet: string[];
  /** 「모름」으로 답한 사실 — 결론을 바꿀 수 있을 때만 화면에 고지한다(D-2, `confirmation`) */
  unknown: string[];
  /** 엔진이 정한 고지 — 「모름」이 결론(과세 유지 / 환급 보류)을 바꿀 수 있을 때만 */
  confirmation?: "taxation_kept" | "refund_held";
}

const SETTLEMENT_KIND_LABEL: Record<SettlementEventKind, string> = {
  death: "사망",
  gift: "증여",
  transfer: "양도",
};

export const MARKET_LABEL: Record<ListingMarket, string> = {
  kospi: "유가증권시장",
  kosdaq: "코스닥시장",
  konex: "코넥스시장",
};

export const ROUTE_LABEL: Record<AcquisitionRoute, string> = {
  gift_from_major: "최대주주등으로부터 증여받음 (1호)",
  purchase_from_major: "최대주주등으로부터 유상으로 취득 (1호)",
  fund_gift: "증여받은 재산으로 최대주주등이 아닌 자로부터 취득 (2호)",
  fund_gift_other_corp: "증여받은 재산으로 다른 법인 주식을 취득해 그 법인의 최대주주등이 됨 (3호)",
};

function utc(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function invalid(message: string): never {
  throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, message);
}

const tri = (v: Tri | undefined): JudgeFact => (v === "yes" ? "met" : v === "no" ? "unmet" : "unknown");

/** 3치 AND — 하나라도 불충족이면 불충족, 그 밖에 모름이 있으면 모름 */
function all(facts: JudgeFact[]): JudgeFact {
  if (facts.includes("unmet")) return "unmet";
  if (facts.includes("unknown")) return "unknown";
  return "met";
}

/** 상장일(합병등기일)부터 3개월이 되는 날 — 민법 기간(말일 상장이면 만료 월 말일) */
export function settlementBaseDate(eventDate: string): string {
  return format(periodEndFromMonths(utc(eventDate), 3), "yyyy-MM-dd");
}

/** 증여·취득일부터 5년이 되는 날(민법, 만료일 당일까지 요건 충족) */
export function fiveYearDeadline(acquisitionDate: string): string {
  return format(periodEndFrom(utc(acquisitionDate), 5), "yyyy-MM-dd");
}

/**
 * 자금 증여일부터 3년이 되는 날(민법) — 이 날까지 주식을 취득해야 §41의3②2호 「소급하여 3년 이내」 충족.
 * 소급 기간을 자금 증여일에서 앞으로 센다(응당일 방식 — 취득 2022-03-10이면 자금 증여 2019-03-10까지 포함).
 */
export function fundGiftDeadline(fundGiftDate: string): string {
  return format(periodEndFrom(utc(fundGiftDate), 3), "yyyy-MM-dd");
}

/**
 * 정산기준일 — 법 §41의3③. 보유자 사유(사망·증여·양도)가 있으면 그날, 없으면 상장일부터 3개월이 되는 날.
 * 화면 표시·키움 조회 기준일·검증·증여세 마법사 이관이 모두 이 함수를 쓴다(D-4).
 */
export function deriveSettlementDate(
  eventDate: string,
  ev?: ListingGainInput["settlementEvent"],
): string {
  return ev ? ev.date : settlementBaseDate(eventDate);
}

/**
 * 판정 날짜 입력의 오류 문구 — 없으면 undefined. ⑧(화면 검증)·⑫(Zod)·엔진이 같은 술어를 쓴다.
 * 순서: 형식 → 선후 → 연혁 → 사유일 범위 → 자금 증여일(fund_* 경로).
 */
export function listingGainDateError(
  acquisitionDate: string,
  eventDate: string,
  eventType: "listing" | "merger",
  ev?: ListingGainInput["settlementEvent"],
  fundGiftDate?: string,
): string | undefined {
  const eventLabel = eventType === "merger" ? "합병등기일" : "상장일";
  if (!isRealIsoDate(acquisitionDate)) return "증여·취득일이 존재하지 않는 날짜입니다";
  if (!isRealIsoDate(eventDate)) return `${eventLabel}이 존재하지 않는 날짜입니다`;
  if (eventDate <= acquisitionDate) return `${eventLabel}은 증여·취득일보다 뒤여야 합니다`;
  if (acquisitionDate < LISTING_GAIN_ERA_START)
    return "2016.2.5. 전에 증여받거나 취득한 주식은 구 상증령 §31의6(기준금액 30% 또는 3억원 이상) 구간이라 이 계산기로 계산하지 않습니다 — 직접 검토가 필요합니다";
  if (ev) {
    const kind = SETTLEMENT_KIND_LABEL[ev.kind];
    if (!isRealIsoDate(ev.date)) return `${kind}일이 존재하지 않는 날짜입니다`;
    if (ev.date < eventDate) return `${kind}일은 ${eventLabel} 이후여야 합니다`;
    if (!isWithinPeriodMonths(utc(eventDate), 3, utc(ev.date)))
      return `${kind}일이 ${eventLabel}부터 3개월(${settlementBaseDate(eventDate)}까지)을 지났습니다 — 그 뒤의 ${kind}는 정산기준일을 바꾸지 않습니다(§41의3③)`;
  }
  if (fundGiftDate !== undefined) {
    if (!isRealIsoDate(fundGiftDate)) return "자금을 증여받은 날이 존재하지 않는 날짜입니다";
    if (fundGiftDate > acquisitionDate)
      return "자금을 증여받은 날은 주식을 취득한 날(증여·취득일) 이전이어야 합니다 — 증여받은 재산으로 주식을 취득한 경우입니다";
  }
  return undefined;
}

export const isFundRoute = (r: AcquisitionRoute | undefined | ""): r is "fund_gift" | "fund_gift_other_corp" =>
  r === "fund_gift" || r === "fund_gift_other_corp";

export type ListingFactKey =
  | "relatedToMajor"
  | "sourceIsMajor"
  | "fundGiftDate"
  | "sellerIsMajor"
  | "otherCorpHeldByMajor"
  | "becomesMajorOfOtherCorp"
  | "mergerCounterpartRelated"
  | "unfairMethodRecognized";

/**
 * S2 — 경로별로 답해야 하는 사실(엔진 입력 키). ④(전송)·⑤(화면 질문)·⑧·⑫(공란 차단)가 같은 목록을 쓴다.
 * 3호(`fund_gift_other_corp`)는 합병에만 있다 — listing이면 undefined(경로 자체가 잘못).
 */
export function listingRequiredFacts(
  eventType: "listing" | "merger",
  route: AcquisitionRoute,
): ListingFactKey[] | undefined {
  if (route === "fund_gift_other_corp" && eventType !== "merger") return undefined;
  const keys: ListingFactKey[] = ["relatedToMajor", "sourceIsMajor"];
  if (isFundRoute(route)) keys.push("fundGiftDate", "sellerIsMajor");
  if (route === "fund_gift_other_corp") keys.push("otherCorpHeldByMajor", "becomesMajorOfOtherCorp");
  if (eventType === "merger") keys.push("mergerCounterpartRelated");
  keys.push("unfairMethodRecognized");
  return keys;
}

/** 사실 칸 공란 문구 — ⑧·⑫ 공용 */
export const LISTING_FACT_BLANK_MESSAGE: Record<ListingFactKey, string> = {
  relatedToMajor: "취득자가 최대주주등의 특수관계인인지 선택하세요",
  sourceIsMajor: "증여·양도한 사람(자금 증여자)이 최대주주등인지 선택하세요",
  fundGiftDate: "자금을 증여받은 날을 입력하세요",
  sellerIsMajor: "주식을 판 사람이 최대주주등인지 선택하세요",
  otherCorpHeldByMajor: "최대주주등이 그 다른 법인의 주식등을 보유하고 있었는지 선택하세요",
  becomesMajorOfOtherCorp: "합하여 그 다른 법인의 최대주주등이 되었는지 선택하세요",
  mergerCounterpartRelated: "합병 상대가 특수관계에 있는 주권상장법인인지 선택하세요",
  unfairMethodRecognized: "거짓이나 그 밖의 부정한 방법으로 증여세를 감소시킨 것으로 인정되는지 선택하세요",
};

/** S2 — 관계·경로·합병 상대. 불충족 사유·모름 항목을 `unmet`·`unknown`에 넣는다. */
function judgeRelationAndRoute(
  input: ListingGainInput,
  acquisitionDate: string,
  eventType: "listing" | "merger",
  periodMet: boolean,
  periodMsg: string,
  unmet: string[],
  unknown: string[],
): Pick<ListingGainJudgment, "relation" | "route" | "mergerCounterpart" | "refundRule" | "unfairMethod"> & {
  periodFact: JudgeFact;
  waived: boolean;
} {
  const route = input.acquisitionRoute;
  if (route === undefined) {
    if (!periodMet) unmet.push(periodMsg);
    return { relation: { fact: "not_judged" }, route: { fact: "not_judged" }, periodFact: periodMet ? "met" : "unmet", waived: false };
  }
  const basis = eventType === "merger" ? GIFT.MERGER_LISTING_GAIN_REQUIREMENT : GIFT.LISTING_GAIN;
  const routeBasis = eventType === "merger" ? GIFT.MERGER_LISTING_GAIN_REQUIREMENT : GIFT.LISTING_GAIN_ROUTE;
  if (route === "fund_gift_other_corp" && eventType !== "merger")
    invalid(`다른 법인 주식 취득(${GIFT.MERGER_LISTING_GAIN_REQUIREMENT} 3호)은 합병상장이익에만 있습니다`);
  if (isFundRoute(route) && input.fundGiftDate === undefined) invalid("자금을 증여받은 날을 입력하세요");

  // 경로 문구는 관계 문구 뒤에 싣는다(화면 순서: 기간 → 관계 → 경로 → 합병 상대)
  const rUnmet: string[] = [];
  const rUnknown: string[] = [];
  // 경로
  let routeFact: JudgeFact;
  let resolved: AcquisitionRoute = route;
  let fundWithin3y: ListingGainJudgment["route"]["fundWithin3y"];
  if (!isFundRoute(route)) {
    routeFact = tri(input.sourceIsMajor);
    const who = route === "gift_from_major" ? "증여한 사람" : "주식을 판 사람";
    if (routeFact === "unmet") rUnmet.push(`${who}이 최대주주등이 아닙니다(${routeBasis} 1호)`);
    if (routeFact === "unknown") rUnknown.push(`${who}이 최대주주등인지`);
  } else {
    const fundGiftDate = input.fundGiftDate as string;
    const deadline = fundGiftDeadline(fundGiftDate);
    const within: JudgeFact = isWithinPeriod(utc(fundGiftDate), 3, utc(acquisitionDate)) ? "met" : "unmet";
    fundWithin3y = { fact: within, deadline };
    // 2·3호 사실 — [사실, 불충족 문구, 모름 문구]
    const parts: Array<[JudgeFact, string, string]> = [
      [
        tri(input.sourceIsMajor),
        `자금을 증여한 사람이 최대주주등이 아닙니다(${routeBasis} 2호)`,
        "자금을 증여한 사람이 최대주주등인지",
      ],
      [
        within,
        `자금 증여일(${fundGiftDate})부터 3년(${deadline}까지)이 지나 주식을 취득했습니다 — 「주식등을 유상으로 취득한 날부터 소급하여 3년 이내」 불충족(${GIFT.LISTING_GAIN_ROUTE} 2호)`,
        "",
      ],
    ];
    if (route === "fund_gift_other_corp") {
      parts.push(
        [
          tri(input.otherCorpHeldByMajor),
          `최대주주등이 그 다른 법인의 주식등을 보유하고 있지 않았습니다(${GIFT.MERGER_LISTING_GAIN_REQUIREMENT} 3호)`,
          "최대주주등이 그 다른 법인의 주식등을 보유하고 있었는지",
        ],
        [
          tri(input.becomesMajorOfOtherCorp),
          `최대주주등과 그의 특수관계인이 보유한 주식등을 합하여 그 다른 법인의 최대주주등이 되지 않았습니다(${GIFT.MERGER_LISTING_GAIN_REQUIREMENT} 3호)`,
          "합하여 그 다른 법인의 최대주주등이 되었는지",
        ],
      );
    }
    const conj = all(parts.map(([f]) => f));
    const seller = input.sellerIsMajor ?? "unknown";
    if (seller === "yes") {
      // 최대주주등으로부터 유상취득 → 1호(불성립 아님)
      routeFact = "met";
      resolved = "purchase_from_major";
    } else if (seller === "no") {
      routeFact = conj;
      if (conj === "unmet") for (const [f, msg] of parts) if (f === "unmet") rUnmet.push(msg);
      if (conj === "unknown") for (const [f, , q] of parts) if (f === "unknown") rUnknown.push(q);
    } else {
      // 판 사람이 최대주주등이면 1호로 충족 — 2·3호 사실이 모두 충족이면 어느 쪽이든 충족
      routeFact = conj === "met" ? "met" : "unknown";
      if (routeFact === "unknown") {
        rUnknown.push("주식을 판 사람이 최대주주등인지(그렇다면 1호 유상취득)");
        for (const [f, , q] of parts) if (f === "unknown") rUnknown.push(q);
      }
    }
  }


  // 관계·기간 — ⑨(S3). 「인정됨」이면 특수관계인이 아닌 자 간의 **증여**에 관계 요건·5년 기간을 풀어 준다(V-11).
  // 유상취득은 ⑨ 문언(「증여」) 밖이라 풀지 않는다 — 판 사람 모름(2·3호)이면 유상취득인지 모름.
  const unfair = input.unfairMethodRecognized === "recognized";
  const rel = input.relatedToMajor ?? "unknown";
  const sellerUnknown = isFundRoute(route) && (input.sellerIsMajor ?? "unknown") === "unknown";
  const coverage: JudgeFact = resolved === "purchase_from_major" ? "unmet" : sellerUnknown ? "unknown" : "met";
  // 관계 「아니오」일 때 ⑨로 풀리는가
  const reliefIfUnrelated: JudgeFact = unfair ? coverage : "unmet";
  // 관계: 예 → met / 아니오 → ⑨ 완화 / 모름 → 둘을 합친다(같으면 그 값, 다르면 모름)
  const merge = (a: JudgeFact, b: JudgeFact): JudgeFact => (a === b ? a : "unknown");
  const relation: JudgeFact =
    rel === "yes" ? "met" : rel === "no" ? reliefIfUnrelated : merge("met", reliefIfUnrelated);
  // 기간: 5년 이내면 met. 넘었으면 특수관계인은 불충족(⑨ 기간 면제는 비특수관계 증여만), 아니오는 ⑨ 완화를 따른다
  const periodFact: JudgeFact = periodMet
    ? "met"
    : rel === "yes"
      ? "unmet"
      : rel === "no"
        ? reliefIfUnrelated
        : merge("unmet", reliefIfUnrelated);
  const waived = !periodMet && periodFact === "met";

  const unfairBasis = eventType === "merger" ? `${GIFT.MERGER_LISTING_GAIN_SETTLEMENT} 준용 ${GIFT.LISTING_GAIN_UNFAIR_METHOD}` : GIFT.LISTING_GAIN_UNFAIR_METHOD;
  let note: NonNullable<ListingGainJudgment["unfairMethod"]>["note"];
  if (unfair && !periodMet && rel !== "no" && periodFact !== "met") note = "related_period_not_waived";
  if (unfair && rel !== "yes" && coverage === "unmet") note = "purchase_not_covered";

  if (periodFact === "unmet") {
    const tail =
      note === "related_period_not_waived" && rel === "yes"
        ? ` — 확인 필요: ${unfairBasis}의 「기간에 관한 규정은 없는 것으로 본다」는 「특수관계인이 아닌 자 간의 증여」에 붙은 문언이라 특수관계인에게는 적용하지 않았습니다`
        : "";
    unmet.push(periodMsg + tail);
  }
  if (periodFact === "unknown" && rel === "unknown")
    unknown.push(`취득자가 최대주주등의 특수관계인인지(아니라면 ${unfairBasis}로 5년 기간 제한 없음)`);
  if (relation === "unmet")
    unmet.push(
      note === "purchase_not_covered"
        ? `취득자가 최대주주등의 특수관계인이 아닙니다(${basis}) — 확인 필요: ${unfairBasis}는 「특수관계인이 아닌 자 간의 증여」에 적용하는 문언이라 유상으로 취득한 주식에는 적용하지 않았습니다`
        : `취득자가 최대주주등의 특수관계인이 아닙니다(${basis})`,
    );
  if (relation === "unknown" && rel === "unknown" && periodFact !== "unknown") unknown.push("취득자가 최대주주등의 특수관계인인지");
  if (relation === "unknown" && coverage === "unknown" && rUnknown.length === 0)
    rUnknown.push(`주식을 판 사람이 최대주주등인지(그렇다면 유상취득이라 ${unfairBasis} 미적용)`);
  unmet.push(...rUnmet);
  unknown.push(...rUnknown);

  const unfairMethod: ListingGainJudgment["unfairMethod"] = unfair
    ? {
        relief:
          rel === "yes"
            ? periodMet
              ? "not_needed"
              : "unmet"
            : rel === "no"
              ? reliefIfUnrelated
              : relation === "unknown" || periodFact === "unknown"
                ? "unknown"
                : relation === "met" && periodFact === "met"
                  ? "met"
                  : "unmet",
        ...(note ? { note } : {}),
      }
    : undefined;

  // 합병 상대 — 령 §31의5③
  let mergerCounterpart: ListingGainJudgment["mergerCounterpart"];
  if (eventType === "merger") {
    const fact = tri(input.mergerCounterpartRelated);
    mergerCounterpart = { fact };
    if (fact === "unmet")
      unmet.push(`합병 상대가 ${GIFT.MERGER_LISTING_GAIN_COUNTERPART}의 특수관계에 있는 주권상장법인이 아닙니다`);
    if (fact === "unknown") unknown.push(`합병 상대가 ${GIFT.MERGER_LISTING_GAIN_COUNTERPART}의 특수관계에 있는 주권상장법인인지`);
  }

  const refundRule: ListingGainJudgment["refundRule"] =
    resolved === "gift_from_major" ? "allowed" : resolved === "purchase_from_major" ? "no_original_tax" : "needs_fund_gift_value";

  return {
    relation: { fact: relation },
    route: { fact: routeFact, selected: route, resolved, ...(fundWithin3y ? { fundWithin3y } : {}) },
    ...(mergerCounterpart ? { mergerCounterpart } : {}),
    refundRule,
    ...(unfairMethod ? { unfairMethod } : {}),
    periodFact,
    waived,
  };
}

/**
 * 요건 판정. 판정 날짜(`acquisitionDate`·`eventDate`)가 없으면 undefined — 판정을 건너뛰고 종전대로 계산한다
 * (엔진 직접 호출 하위호환, D-2 3층).
 */
export function judgeListingGainRequirements(input: ListingGainInput): ListingGainJudgment | undefined {
  const { acquisitionDate, eventDate } = input;
  if (acquisitionDate === undefined || eventDate === undefined) return undefined;
  const eventType = input.eventType ?? "listing";
  const ev = input.settlementEvent;
  const fundGiftDate = isFundRoute(input.acquisitionRoute) ? input.fundGiftDate : undefined;

  // ① 날짜 — ⑧·⑫가 먼저 막는다. 연혁은 차단 표지로 따로 낸다(D-7).
  if (!(isRealIsoDate(acquisitionDate) && isRealIsoDate(eventDate)) || eventDate <= acquisitionDate)
    invalid(listingGainDateError(acquisitionDate, eventDate, eventType, ev, fundGiftDate) ?? "판정 날짜가 올바르지 않습니다");
  const eraBlocked = acquisitionDate < LISTING_GAIN_ERA_START;
  if (!eraBlocked) {
    const err = listingGainDateError(acquisitionDate, eventDate, eventType, ev, fundGiftDate);
    if (err) invalid(err);
  }

  const eventLabel = eventType === "merger" ? "합병" : "상장";
  const unmet: string[] = [];
  const unknown: string[] = [];

  // ③ 시장 (listing만)
  let market: ListingGainJudgment["market"];
  if (eventType === "listing") {
    if (input.listedMarket === undefined) invalid("상장한 시장을 선택하세요");
    const fact: JudgeFact = input.listedMarket === "konex" ? "unmet" : "met";
    market = { fact, market: input.listedMarket };
    if (fact === "unmet")
      unmet.push(
        `코넥스시장 상장은 §41의3①의 증권시장 상장이 아닙니다(${GIFT.LISTING_GAIN_MARKET} 유가증권시장·코스닥시장, 2017.2.7. 전 상장분은 조심2019중0344) — 코넥스 상장 뒤 유가증권·코스닥시장으로 이전상장했다면 이전상장한 시장과 그 시장의 첫 매매거래일을 입력하세요`,
      );
  }

  // ④ 5년 — 「증여받거나 취득한 날부터 5년 이내」(초일 불산입, 만료일 당일까지)
  const deadline = fiveYearDeadline(acquisitionDate);
  const periodMet = isWithinPeriod(utc(acquisitionDate), 5, utc(eventDate));
  const periodMsg = `증여·취득일(${acquisitionDate})부터 5년 이내(${deadline}까지)에 ${eventLabel}하지 않았습니다(${eventType === "merger" ? "§41의5①" : "§41의3①"})`;

  // ⑤ 기간(⑨ 반영)·관계·경로·합병 상대 (S2·S3) — 기간 문구도 여기서 싣는다
  const { periodFact, waived, ...s2 } = judgeRelationAndRoute(input, acquisitionDate, eventType, periodMet, periodMsg, unmet, unknown);

  const settlement: ListingGainJudgment["settlement"] = ev
    ? { date: ev.date, basis: "holder_event", kind: ev.kind }
    : { date: settlementBaseDate(eventDate), basis: "event_plus_3m" };

  const verdict: ListingGainJudgment["verdict"] =
    unmet.length > 0
      ? "not_established"
      : unknown.length > 0
        ? "undetermined"
        : s2.relation.fact === "not_judged"
          ? "partially_established"
          : "established";

  return {
    eventType,
    verdict,
    ...(eraBlocked ? { eraBlocked: true as const } : {}),
    acquisitionDate,
    eventDate,
    period: { fact: periodFact, deadline, ...(waived ? { waived: true as const } : {}) },
    ...(market ? { market } : {}),
    ...s2,
    settlement,
    unmet,
    unknown,
  };
}
