/**
 * §41의3 상장이익 · §41의5 합병상장이익 — **요건 판정**(S1: 기간·시장·연혁·정산기준일).
 *
 * 계획서: docs/02-design/features/gift-listing-gain-requirement-judgement.plan.md
 *
 * - 법 §41의3① 「그 주식등을 증여받거나 취득한 날부터 5년 이내에 … 증권시장으로서 대통령령으로 정하는
 *   증권시장에 상장」 · 령 §31의3② 「유가증권시장 및 코스닥시장」. 코넥스는 모든 연혁 구간에서 제외
 *   (조심2019중0344 · 기획재정부 재산세제과-44).
 * - 법 §41의5① 「5년 이내에 … 특수관계에 있는 주권상장법인과 합병」 — 시장 칸 없음(D-6).
 * - 법 §41의3③ 정산기준일 = 상장일부터 3개월이 되는 날(보유자가 그 안에 사망·증여·양도하면 그날).
 *   §41의5②가 준용하며 「상장일」은 「합병등기일」로 본다.
 * - 기간은 민법(국기법 §4 → 민법 §157·§160) — `civil-period.ts`. 요건 기간이라 민법 §161 연장 없음.
 * - 연혁: 취득일 2016.2.5. 전은 구 상증령 §31의6(기준금액 OR 판정) 구간 → 계산하지 않음(D-7, Q-5).
 *   기준일은 취득일(조심2019중0344).
 *
 * S1은 특수관계·취득 경로를 입력받지 않는다 → `not_judged`(D-8). 결론에 반영하지 않는다.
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

export interface ListingGainJudgment {
  eventType: "listing" | "merger";
  verdict: "established" | "partially_established" | "not_established" | "undetermined";
  /** 적용 법령 미구현 구간 — 요건 판정과 다른 표지(D-7) */
  eraBlocked?: true;
  acquisitionDate: string;
  eventDate: string;
  /** 5년 — 만료일(민법) */
  period: { fact: JudgeFact; deadline: string };
  /** listing만 */
  market?: { fact: JudgeFact; market: ListingMarket };
  relation: { fact: JudgeFact };
  route: { fact: JudgeFact };
  settlement: { date: string; basis: "event_plus_3m" | "holder_event"; kind?: SettlementEventKind };
  /** 불충족 사유 (화면 문구) */
  unmet: string[];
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

function utc(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function invalid(message: string): never {
  throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, message);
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
 * 순서: 형식 → 선후 → 연혁 → 사유일 범위.
 */
export function listingGainDateError(
  acquisitionDate: string,
  eventDate: string,
  eventType: "listing" | "merger",
  ev?: ListingGainInput["settlementEvent"],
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
  return undefined;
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

  // ① 날짜 — ⑧·⑫가 먼저 막는다. 연혁은 차단 표지로 따로 낸다(D-7).
  if (!(isRealIsoDate(acquisitionDate) && isRealIsoDate(eventDate)) || eventDate <= acquisitionDate)
    invalid(listingGainDateError(acquisitionDate, eventDate, eventType, ev) ?? "판정 날짜가 올바르지 않습니다");
  const eraBlocked = acquisitionDate < LISTING_GAIN_ERA_START;
  if (!eraBlocked) {
    const err = listingGainDateError(acquisitionDate, eventDate, eventType, ev);
    if (err) invalid(err);
  }

  const eventLabel = eventType === "merger" ? "합병" : "상장";
  const unmet: string[] = [];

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
  if (!periodMet)
    unmet.push(
      `증여·취득일(${acquisitionDate})부터 5년 이내(${deadline}까지)에 ${eventLabel}하지 않았습니다(${eventType === "merger" ? "§41의5①" : "§41의3①"})`,
    );

  const settlement: ListingGainJudgment["settlement"] = ev
    ? { date: ev.date, basis: "holder_event", kind: ev.kind }
    : { date: settlementBaseDate(eventDate), basis: "event_plus_3m" };

  return {
    eventType,
    verdict: unmet.length > 0 ? "not_established" : "partially_established",
    ...(eraBlocked ? { eraBlocked: true as const } : {}),
    acquisitionDate,
    eventDate,
    period: { fact: periodMet ? "met" : "unmet", deadline },
    ...(market ? { market } : {}),
    relation: { fact: "not_judged" },
    route: { fact: "not_judged" },
    settlement,
    unmet,
  };
}
