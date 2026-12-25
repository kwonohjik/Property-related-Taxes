/**
 * 증여받은 주택의 「증여자와 계속 같은 세대」 사실과 그에 따른 기준일 — **단일 leaf**
 * (1세대1주택 코드 리뷰 결정 #33 G4-1 · #34 G4-2 · #38 G4-5)
 *
 * ## 무엇을 정하는가
 *
 * 증여받은 주택의 §154① 비과세 판정은 **증여자와의 세대 관계**에 따라 기준일이 갈린다.
 *
 * | 사실 | 보유기간 기산 | 「취득 당시」 조정대상지역 | 2017.8.3. 경과규정 |
 * |---|---|---|---|
 * | 증여일부터 양도일까지 **계속 같은 세대** | 세대가 보유를 시작한 날(통산) | 세대 보유 시작일**과** 증여일 **둘 다** 지정 중일 때만 거주요건 | 세대 보유 시작일 |
 * | 별도 세대(또는 중간에 세대 분리) | 증여일 | 증여일 | 증여일 |
 * | **미확인** | 증여일 | 증여일·증여자 취득일 **어느 하나라도** 지정 중이면 거주요건 | 증여일(늦은 날) |
 *
 * - 미확인은 어느 방향이든 유리하게 읽지 않는다(원칙 1 — 모름 = 혜택 불성립).
 * - 같은 세대 확인 시 「둘 다 지정 중일 때만」인 이유(결정 #38 하위 2 가): 세대 보유 시작일에는 지정 중이었으나 해제된 뒤 증여한 주택(거울상)
 *   은 정면 해석이 없어 근거 없이 불리하게 바꾸지 않는다 — 증여일 기준을 유지한다. 반대 방향(세대 보유 시작일에 비지정, 증여일에 지정 중)은
 *   세대 당초 취득일을 본다(결정 #33). 거울상이 결론을 가르면 확인 필요를 고지한다.
 *
 * ## 근거 (원문 확인분만)
 *
 * - 「소득세법 시행령」 제162조제1항제5호: 증여 취득시기는 「증여를 받은 날」 — 별도세대는 증여일.
 * - 「소득세법」 제88조제6호: 1세대는 거주자와 그 배우자가 구성하는 가족단위 — 배우자는 혼인 중이면 같은 세대.
 * - 조심 2022서7583(2023.3.16.): 보유기간도 「양도인 세대」가 보유한 기간으로 해석 — 이월과세를 적용하지 않아도 통산.
 * - 국세청 회신 원문(국세법령정보시스템에서 본문 확인 — 2026-10-12. 0444·0353·1182·463·445·350은 본문을 직접 읽었고, 2198·2097·921·1818·34는
 *   그 본문의 「관련 예규」란에 실린 요지로 확인했다. 서면4팀-912는 본문 확인):
 *   · 사전-2023-법규재산-0444 · 사전-2026-법규재산-0353: 별도세대에게 증여한 주택은 이월과세가 적용돼도 취득시기가 「증여를 받은 날」이고
 *     그 날로 영 §154① 거주요건 적용 여부를 판정한다.
 *   · 서면5팀-350 · 서면5팀-2198 · 서면4팀-2097: 동일세대원 간 증여는 증여자의 보유기간을 통산하고,
 *     **양도일 현재 가족관계가 해소된 경우에는 증여를 받은 날**부터 센다.
 *   · 서면인터넷방문상담4팀-912(2005.6.10.): 「동일세대원인 가족에게 증여한 후 그 수증자가 양도하는 경우 증여자의 보유기간 및 거주기간을
 *     통산하여 비과세 여부를 판정」 — 증여 전 동일세대 **거주기간**을 비과세 거주요건에 통산하는 근거다(`priorHouseholdResidenceMonths`).
 *     ⚠️ 이 회신은 **2005년 배우자 지분 증여** 사안이다 — 주택 전부 증여나 현행 조정대상지역 거주요건(영 §154① 본문)을 정면으로 다룬
 *     해석은 확인하지 못했다. 그래서 통산 적용은 확인 필요로 고지한다(`gift-household-notice.ts`).
 *   · 서면5팀-463 · 서면5팀-921(2007.3.21.) · 서면5팀-1818 · 서면4팀-34: 배우자에게 증여한 뒤 이혼하면 증여일부터 센다. 이혼 후 같은 배우자와
 *     재결합한 경우도 보유기간 기산일은 증여를 받은 날이다(463·921). 반면 재산세과-445(2009)는 재결합 사안에서 5년 이내 배우자 증여의
 *     보유 기산일을 증여자 취득일이라고 답했다 — 법 §95④ 단서(이월과세) 사안이라 시나리오 A의 보유 기산과 같은 말이다. 재결합의 세대 통산은
 *     정면 해석이 갈리므로 「아니오」로 계산하고 확인 필요를 둔다(결정 #34).
 *   · 서면-2022-부동산-1182: 조정대상지역 지정 전에 부부 공동명의로 취득한 주택의 본인 지분을 지정 후 배우자에게 증여해도 거주요건을 적용하지
 *     않는다 — 혼인 유지 배우자는 세대의 당초 취득 시점으로 읽는다. **지분** 증여 사안이라 주택 전부 증여의 정면 해석은 아니다.
 *   「같은 세대」 기준 시점은 위 회신들의 「양도일 현재」 문언과 증여 후 이혼·재결합 회신을 합쳐 「증여일부터 양도일까지 계속」으로 읽는다
 *   (결정 #34 하위 1 나). 혼인·합가 전에 취득한 주택의 통산 시작일, 주택 전부를 증여한 경우, 세대 당초 취득 때 지정 지역이던 주택을
 *   해제된 뒤 증여한 경우(거울상)는 정면 해석을 확인하지 못해 확인 필요로 둔다.
 *
 * ## 쓰는 곳 — 이 파일 밖에서 날짜를 따로 고르지 않는다
 *
 * `transfer-tax-exemption-holding.ts`(보유 기산 · 조정 판정 · 경과규정) · `transfer-tax-carryover.ts`(A/B 입력) ·
 * 주택 수 제외 특례의 취득일(D4-05, `resolveHouseCountExclusionDate`). 겸용주택(`transfer-tax-mixed-use-exemption.ts`)도 같은 함수들을
 * 정본(`meetsOneHouseHoldingResidence`) 경유로 읽는다(결정 #38 후속). 확인 필요 고지 문구는 `gift-household-notice.ts`.
 *
 * ⚠️ 통산은 §154① 비과세 판정에만 쓴다. 장기보유특별공제와 §104② 세율 보유기간은 증여일 기준을 유지한다
 *    (결정 #38 조건). §155② 상속주택 특례로는 넓히지 않는다. 증여 전 동일세대 **거주 개월**(`priorHouseholdResidenceMonths`)도
 *    비과세 거주요건과 표2 대상 판정(거주 2년)에 더한다 — 표2 공제율의 보유·거주기간에는 더하지 않는다(결정 #38-9 · 사전-2025-법규재산-0506).
 *    예외 — 배우자 증여에 이월과세를 적용하면 거주기간별 공제율에도 더한다(`spouse-carryover-residence.ts` · 사전-2022-법규재산-0523).
 */

import { differenceInMonths } from "../utc-date";
import { DEEMED_ACQUISITION_DATE } from "../types/inheritance-acquisition.types";
import type { TransferTaxInput } from "../types/transfer.types";

/** 증여받은 주택의 세대 사실 — 엔진 입력(`TransferTaxInput.giftHouseholdBasis`). */
export interface GiftHouseholdBasis {
  /** 수증자가 증여받은 날(증여 등기접수일·증여일). 시행령 §162①5호의 취득시기. */
  giftDate: Date;
  /** 증여자가 이 주택을 취득한 날. */
  donorAcquisitionDate: Date;
  /**
   * 증여일부터 양도일까지 증여자와 **계속 같은 세대**였는가.
   * 배우자는 법 §88 6호 기준 혼인 유지(사실상 이혼이 아님), 그 밖의 친족은 같은 주소·생계 계속.
   * **undefined = 미확인**(API 직접 호출·옛 이력) — 유리하게 읽지 않는다.
   */
  continuousSameHousehold?: boolean;
  /** 세대가 이 주택 보유를 시작한 날(증여자 취득일 이후 혼인·합가한 경우 그 날). `continuousSameHousehold === true`일 때만 의미가 있다. */
  householdHoldingStartDate?: Date;
  /**
   * 증여 전, 증여자와 **같은 세대로 이 주택에 거주한 기간(개월)** — 증여일 이전분이다. 증여일부터 양도일까지의 본인 거주는
   * `residencePeriodMonths`에 따로 있고 두 기간은 겹치지 않아 더한다(상속 `decedentCohabitationResidenceMonths`와 같은 모양).
   * **§154① 비과세 거주요건과 표2 대상 판정(거주 2년)**에 통산한다(`resolveExemptionRequirementResidenceMonths`) — 표2 공제율의 보유·거주기간에는 쓰지 않는다(본인 기간, 증여일 기산).
   * 통산이 성립한 경우(`giftHouseholdConsolidationStart`)에만 의미가 있다.
   * **undefined = 미답**: 통산하지 않고(0) 판정하며, 거주 기간을 채우면 결론이 달라질 때만 확인 필요를 고지한다. 0은 「거주한 적 없음」이라는 답이다.
   */
  priorHouseholdResidenceMonths?: number;
  /** 위 개월이 일부만 센 값이고 칸은 비어 있는가(`CarryoverTaxationInput.donorPriorHouseholdResidencePartial`) — 고지만 읽는다(`giftPriorResidenceUnanswered`). */
  priorHouseholdResidencePartial?: boolean;
  /**
   * 보유기간 기산이 이미 증여자 취득일로 옮겨진 입력인가 — 이월과세 시나리오 A(법 §95④ 단서).
   * 이 입력에서는 보유 기산을 건드리지 않고 「취득 당시」 기준일만 옮긴다.
   */
  holdingAlreadyAtDonor?: boolean;
  /**
   * 이월과세 시나리오 A이고 표2 거주기간을 증여한 배우자의 취득일부터 세는 자산인가 — **고지 문장 · 결과 표지 전용**이다(`spouse-carryover-residence.ts`만 세운다).
   * 판정과 공제율은 이 값을 읽지 않는다.
   */
  residenceFromSpouseAcquisition?: boolean;
  /**
   * 증여자가 양도 전에 사망했는가 — 통산하지 않고 계산하며 확인 필요를 고지한다(정면 해석 없음).
   * true이면 `continuousSameHousehold`와 무관하게 통산하지 않는다.
   */
  donorDeceased?: boolean;
  /**
   * 증여 뒤 이혼했다가 **같은 사람과 재결합**했는가(배우자 증여) — 「아니오」로 계산하고 확인 필요를 고지한다(결정 #34 조건 · #38-6).
   * 서면5팀-463·921은 증여일, 재산세과-445는 증여자 취득일로 답해 정면 해석이 갈린다. true이면 `continuousSameHousehold`와 무관하게 통산하지 않는다.
   */
  rejoinedAfterDivorce?: boolean;
  /**
   * MHS2612-MS-02 — 증여자와의 관계. 다주택 중과 판정 메뉴가 이월과세(§97의2) 대상 증여 주택의 증여자 취득일 기산 반사실을 낼 때만 읽는다.
   * **1주택 판정(`gift-household-basis.ts`의 모든 함수)은 읽지 않는다** — anchor `gift-household-judgment-g45`·M02-5가 지킨다. undefined = 미답.
   */
  donorRelation?: "spouse" | "lineal" | "other";
  /**
   * **반사실 판정 전용** — 같은 세대 확인 시 「취득 당시」 조정대상지역을 증여일을 섞지 않고 세대 보유 시작일만으로 본다(거울상을 세대
   * 취득일로 읽는 쪽). 확인 필요 고지가 「거울상이 결론을 가르는가」를 알아내는 데에만 쓴다 — 입력 경로가 없다.
   */
  householdDateStrict?: boolean;
}

/**
 * 통산이 **성립한** 경우의 세대 보유 시작일. 아니면 undefined.
 *
 * 성립 조건: 계속 같은 세대 확인 + 시작일 입력 + 증여자 취득일 ≤ 시작일 < 증여일.
 * 시작일이 범위 밖이면 입력 오류이므로(⑧이 막는다) 통산하지 않고 미확인으로 본다.
 */
export function giftHouseholdConsolidationStart(b: GiftHouseholdBasis | undefined): Date | undefined {
  if (!b || b.donorDeceased === true || b.rejoinedAfterDivorce === true || b.continuousSameHousehold !== true) return undefined;
  const s = b.householdHoldingStartDate;
  if (!s) return undefined;
  if (s.getTime() < b.donorAcquisitionDate.getTime()) return undefined;
  if (s.getTime() >= b.giftDate.getTime()) return undefined;
  return s;
}

/**
 * 증여 전 동일세대 거주 개월의 **상한** — 세대가 이 주택을 보유하기 시작한 날부터 증여일까지의 개월 수(내림). 통산이 성립하지 않으면 0.
 * 세대가 보유하기 전에는 이 주택에 거주한 기간이 있을 수 없다 — ⑧·⑫가 이 값을 넘는 입력을 막고, 엔진은 넘는 값을 상한으로 자른다.
 */
export function giftHouseholdMaxPriorResidenceMonths(b: GiftHouseholdBasis | undefined): number {
  const s = giftHouseholdConsolidationStart(b);
  return s && b ? maxPriorResidenceMonthsBetween(s, b.giftDate) : 0;
}

/**
 * 세대 보유 시작일부터 증여일(상속개시일·증여 등기접수일)까지의 개월 수(내림) — 엔진·⑫·⑧이 같은 계산을 쓴다.
 * 상속 §154⑧3호(`cohabitationResidenceMonthsCap`)·증여 동일세대·이월과세 통산 칸이 모두 이 leaf다.
 *
 * 🔑 **의제취득일 하한** — 시작일이 1985-01-01 전이면 1985-01-01부터 센다. 1984.12.31. 이전에 취득한 주택은 1985.1.1.에 취득한
 *    것으로 보므로(「소득세법」 법률 제4803호 부칙 제8조) 보유기간도 그날부터이고(법 §95④·영 §154⑤), 통산하는 거주도 「보유기간 중
 *    거주기간」(영 §154① 괄호·§159의4)이다 — 통산 기간에도 의제취득일이 적용된다(사용자 결정 2026-12-22 · 계획서
 *    `pre-deemed-inherit-gift-residence.plan.md` v1.3 Q-2 B). 증여일·상속개시일 자체가 1985 전이면 상한은 0이다.
 */
export function maxPriorResidenceMonthsBetween(householdStart: Date, giftDate: Date): number {
  const start = householdStart.getTime() < DEEMED_ACQUISITION_DATE.getTime() ? DEEMED_ACQUISITION_DATE : householdStart;
  return Math.max(differenceInMonths(giftDate, start), 0);
}

/**
 * 통산 개월 칸 안내 — 세대(동일세대) 보유 시작일이 1985-01-01 전이면 1985.1.1. 이후 개월만 넣으라는 문구, 아니면 undefined.
 * 개월 칸에는 날짜가 없어 자를 수 없으므로 상한(`maxPriorResidenceMonthsBetween`)과 이 안내로만 맞춘다. 상속·증여·이월과세·D2 토지 파트 칸 공용.
 */
export function priorResidenceDeemedHint(start: string | undefined): string | undefined {
  return start && start.slice(0, 10) < "1985-01-01"
    ? "보유 시작이 1984.12.31. 이전이면 1985.1.1. 이후 거주 개월만 입력하세요 — 그 주택은 1985.1.1.에 취득한 것으로 봅니다(소득세법 부칙 제8조 · 법률 제4803호)."
    : undefined;
}

/**
 * 통산 상한 문구의 기산일 이름 — 시작일이 의제취득일 전이면 「의제취득일(1985.1.1.)」과 그 근거를, 아니면 호출부의 이름을 그대로 쓴다.
 * ⑧·⑫ 문구가 `maxPriorResidenceMonthsBetween`의 하한과 어긋나지 않게 같은 기준(1985-01-01)을 읽는다.
 */
export function priorResidenceCapLabel(start: Date | string | undefined, label: string): { from: string; note: string } {
  const iso = start instanceof Date ? start.toISOString().slice(0, 10) : (start ?? "").slice(0, 10);
  return iso && iso < "1985-01-01"
    ? { from: "의제취득일(1985.1.1.)", note: " 1984.12.31. 이전부터 보유한 주택은 1985.1.1.에 취득한 것으로 보므로(소득세법 부칙 제8조 · 법률 제4803호) 그 전 거주는 통산하지 않습니다." }
    : { from: label, note: "" };
}

/**
 * §154① 거주요건에 **더하는** 증여 전 동일세대 거주 개월. 통산이 성립하고 답이 있을 때만 양수다 — 미답(undefined)·0·통산 불성립은 0.
 * 비과세 거주요건과 표2 **대상 판정**(거주 2년)에 더한다(결정 #38-7 · #38-9). 표2 공제율의 보유·거주기간에는 더하지 않는다.
 */
export function giftHouseholdPriorResidenceMonths(b: GiftHouseholdBasis | undefined): number {
  const m = b?.priorHouseholdResidenceMonths;
  if (m === undefined || !Number.isFinite(m) || m <= 0) return 0;
  return Math.min(Math.floor(m), giftHouseholdMaxPriorResidenceMonths(b));
}

/** 「증여 전 동일세대 거주기간」이 미답인가 — 비었거나, 지분 분할에서 첫 카드의 거주 구간으로 일부만 센 값이다. 채우면 결론이 달라질 때 확인 필요를 고지한다. */
export function giftPriorResidenceUnanswered(b: GiftHouseholdBasis): boolean {
  return b.priorHouseholdResidenceMonths === undefined || b.priorHouseholdResidencePartial === true;
}

/** 「계속 같은 세대」가 **아니라고 확인**된 경우(별도세대·세대 분리·증여자 사망·이혼 후 재결합). 통산하지 않는다. */
export function giftHouseholdConfirmedSeparate(b: GiftHouseholdBasis | undefined): boolean {
  return !!b && (b.donorDeceased === true || b.rejoinedAfterDivorce === true || b.continuousSameHousehold === false);
}

/** 세대 관계가 미확인인가 — 통산 여부를 모르는 상태(`true`인데 시작일이 없거나 범위 밖인 경우 포함). */
export function giftHouseholdUnconfirmed(b: GiftHouseholdBasis | undefined): boolean {
  return !!b && !giftHouseholdConfirmedSeparate(b) && giftHouseholdConsolidationStart(b) === undefined;
}

/**
 * §154① **보유기간 기산일 override** — 통산이 성립하고 보유 기산이 아직 증여일인 입력에서만.
 * 이월과세 시나리오 A(`holdingAlreadyAtDonor`)는 이미 증여자 취득일이라 건드리지 않는다.
 */
export function giftHouseholdHoldingStart(b: GiftHouseholdBasis | undefined): Date | undefined {
  if (b?.holdingAlreadyAtDonor) return undefined;
  return giftHouseholdConsolidationStart(b);
}

/**
 * 「취득 당시」 기준일 — 거주요건의 취득 당시 조정대상지역 판정일 후보들과 2017.8.3. 경과규정 기준일.
 *
 * - `mode: "any"`  — 후보 중 **어느 하나라도** 지정 중이면 거주요건 적용(확인된 별도세대는 후보가 증여일 하나라 같은 말이다).
 * - `mode: "all"`  — 후보가 **모두** 지정 중일 때만 거주요건 적용(같은 세대 확인 — 위 거울상 규칙).
 * - 통산 성립: 후보 [세대 보유 시작일, 증여일] · all / 경과규정 기준일은 세대 보유 시작일.
 * - 확인된 별도세대: [증여일] / 증여일.
 * - 미확인: [증여일, 증여자 취득일] · any / 경과규정 기준일은 늦은 날(증여일).
 */
export function resolveGiftResidenceDates(b: GiftHouseholdBasis): {
  judgmentDates: Date[];
  mode: "any" | "all";
  transitionDate: Date;
} {
  const start = giftHouseholdConsolidationStart(b);
  if (start) {
    return b.householdDateStrict
      ? { judgmentDates: [start], mode: "any", transitionDate: start }
      : { judgmentDates: [start, b.giftDate], mode: "all", transitionDate: start };
  }
  if (giftHouseholdConfirmedSeparate(b)) return { judgmentDates: [b.giftDate], mode: "any", transitionDate: b.giftDate };
  const donorEarlier = b.donorAcquisitionDate.getTime() < b.giftDate.getTime();
  return {
    judgmentDates: donorEarlier ? [b.giftDate, b.donorAcquisitionDate] : [b.giftDate],
    mode: "any",
    transitionDate: b.giftDate,
  };
}

/**
 * §99의4①·§98의9①의 「그 주택 취득 **전에 보유하던** 다른 주택」 판정용 일반주택 취득일 (D4-05).
 *
 * 세대 연속이 **확인된** 경우에만 세대 보유 시작일을 쓴다. 미확인(배우자 포함)·별도세대는 양도자 본인의 취득일이다 —
 * 종전에는 배우자 증여면 사실 확인 없이 증여자 취득일을 썼으나, 양도 전에 이혼한 배우자까지 세대로 보게 되므로
 * 사실이 입력으로 확인될 때만 쓴다(결정 #33).
 */
export function resolveHouseCountExclusionDate(
  acquisitionDate: Date,
  basis: GiftHouseholdBasis | undefined,
): Date {
  return giftHouseholdConsolidationStart(basis) ?? acquisitionDate;
}

/**
 * 겸용 경로의 같은 판정 날짜 — 일반 경로 `resolveHceGeneralHouseAcquisitionDate`(`transfer-tax-precalc.ts`)와 같은 우선순위다.
 * 동일세대 상속(§154⑧3호)은 「1세대」가 보유한 날 = 피상속인과 동일세대로 보유하기 시작한 날(기준-2017-법령해석재산-0222)이고,
 * 그다음 증여 세대 통산 · 건물 취득일이다. `sameHouseholdInheritance`는 route가 개시일 < 상속개시일일 때만 싣는다(`sameHouseholdInheritanceOf`).
 * 종전 겸용은 증여 세대 통산만 봐서 동일세대 상속 겸용의 §99의4① 순서가 불성립했다(V-4 · 2026-11-11 실측: 일반 비과세 0 ↔ 겸용 과세 165,514,800).
 */
export function resolveMixedHouseCountExclusionDate(asset: {
  buildingAcquisitionDate: Date;
  giftHouseholdBasis?: GiftHouseholdBasis;
  sameHouseholdInheritance?: { holdingStartDate: Date };
}): Date {
  return asset.sameHouseholdInheritance?.holdingStartDate ?? resolveHouseCountExclusionDate(asset.buildingAcquisitionDate, asset.giftHouseholdBasis);
}

/**
 * 이월과세 입력에서 세대 사실을 뽑는다 — 시나리오 A/B 입력과 D4-05가 같은 사실을 본다.
 * @param holdingAlreadyAtDonor 시나리오 A(보유 기산이 증여자 취득일)면 true
 */
export function carryoverGiftHouseholdBasis(
  ct: Pick<
    NonNullable<TransferTaxInput["carryoverTaxation"]>,
    | "giftRegistryDate"
    | "donorAcquisitionDate"
    | "donorSameHouseholdContinuous"
    | "donorHouseholdHoldingStartDate"
    | "donorPriorHouseholdResidenceMonths"
    | "donorPriorHouseholdResidencePartial"
    | "donorDeceased"
    | "donorRejoinedAfterDivorce"
    | "donorRelation"
  >,
  holdingAlreadyAtDonor: boolean,
): GiftHouseholdBasis {
  return {
    giftDate: ct.giftRegistryDate,
    donorAcquisitionDate: ct.donorAcquisitionDate,
    // 결정 #38-2 — 관계 「그 외」도 이 질문을 **필수로 묻는다**(⑤·⑧·④가 같은 술어 `carryoverHouseholdFactVisible`). 그래서 답이 없는 값
    // (API 직접 호출·옛 이력)은 관계와 무관하게 미확인이다 — 통산하지 않고 증여일부터 세며(모름 = 혜택 불성립), 통산하면 결론이 달라질 때만
    // 확인 필요를 고지한다. 종전에는 「그 외」를 묻지 않는다는 이유로 별도 세대로 읽어 고지 없이 통산 가능성을 닫았다(결정 #34).
    continuousSameHousehold: ct.donorSameHouseholdContinuous,
    householdHoldingStartDate: ct.donorHouseholdHoldingStartDate,
    priorHouseholdResidenceMonths: ct.donorPriorHouseholdResidenceMonths,
    ...(ct.donorPriorHouseholdResidencePartial ? { priorHouseholdResidencePartial: true } : {}),
    donorDeceased: ct.donorDeceased === true ? true : undefined,
    // 재결합은 배우자 증여의 사실이다(결정 #38-6) — 직계존비속·그 외에 남은 값은 읽지 않는다(④도 같은 규칙으로 싣지 않는다).
    rejoinedAfterDivorce: ct.donorRelation === "spouse" && ct.donorRejoinedAfterDivorce === true ? true : undefined,
    ...(holdingAlreadyAtDonor ? { holdingAlreadyAtDonor: true } : {}),
  };
}
