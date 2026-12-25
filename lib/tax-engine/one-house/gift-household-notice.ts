/**
 * 증여받은 주택의 「증여자와 계속 같은 세대」 사실 — **확인 필요 고지 문구와 결론 가름 게이트의 단일 leaf** (결정 #33·#34·#38 · #38 후속 겸용)
 *
 * 단건 판정(`era-undetermined.ts` `collectEraUndetermined` · `era-notice-relevance.ts`)과 겸용 엔진
 * (`transfer-tax-mixed-use-exemption.ts` — 결과에 판정 보류 칸이 없어 경고로 싣는다)이 **같은 문구·같은 반사실 규칙**을 쓴다.
 * 판정 날짜는 여기서 고르지 않는다 — `gift-household-basis.ts`가 정한다.
 */
import type { TransferTaxInput } from "../types/transfer.types";
import { TRANSFER } from "../legal-codes";
import {
  giftHouseholdConfirmedSeparate,
  giftHouseholdConsolidationStart,
  giftHouseholdMaxPriorResidenceMonths,
  giftHouseholdPriorResidenceMonths,
  giftHouseholdUnconfirmed,
  giftPriorResidenceUnanswered,
  type GiftHouseholdBasis,
} from "./gift-household-basis";
import { SPOUSE_CARRYOVER_RESIDENCE_RULING } from "./spouse-carryover-residence";

/** 증여받은 주택의 증여자와 같은 세대 여부가 미확인이라 보수적으로 판정했고, 그 확인이 비과세 결론을 가른다 (결정 #33·#34·#38). */
export const GIFT_HOUSEHOLD_UNCONFIRMED_ID = "gift-household-continuity-unconfirmed";
/** 같은 세대 통산을 적용했는데 정면 해석 없는 세부(통산 시작일·주택 전부 증여·「취득 당시」 이동)가 결론을 가른다. */
export const GIFT_HOUSEHOLD_CONSOLIDATION_DETAIL_ID = "gift-household-consolidation-detail-unverified";
/**
 * 증여자와의 세대 사실이 엔진에 오지 않아 통산을 반영하지 못했다 — 통산하면 결론이 달라질 수 있다. 판정 메뉴와 계산기 단건 첫 자산은 그 칸을
 * 필수로 받고 다건 계산도 건마다 첫 자산에서 받으므로(결정 #38-1·#38-3) 이 고지는 세대 사실을 받지 않는 경로에서 난다 — 건물만 증여받은
 * 주택(D2) · 함께 양도하는 두 번째 이후 자산 · 사실 없이 부른 API. 주택을 출자한 원조합원 완공APT는 첫 자산에서 받는다(계획서
 * redev-apt-gift-household-fact Q-1 a). 재개발 승계조합원 완공 신축주택(입주권 상태 증여)은 재개발 카드에서 받고, 문구는 보유 기산일(준공일)과
 * 입력 위치가 달라 따로 쓴다(계획서 redev-successor-gift-holding D-6). 문구는 그 경로들을 그대로 적는다(「이 화면은 입력받지 않아」·「판정 메뉴에서 입력」은
 * D2처럼 판정 메뉴에도 칸이 없는 경로에서 틀린다).
 */
export const GIFT_HOUSEHOLD_NOT_REFLECTED_ID = "gift-household-not-reflected-unverified";
/** 증여자가 양도 전에 사망해 통산 없이 계산했고, 통산하면 결론이 달라진다. */
export const GIFT_HOUSEHOLD_DONOR_DECEASED_ID = "gift-household-donor-deceased-unverified";
/** 증여 뒤 이혼했다가 같은 사람과 재결합해 통산 없이 계산했고, 통산하면 결론이 달라진다 (결정 #34 조건 · #38-6). */
export const GIFT_HOUSEHOLD_REJOINED_ID = "gift-household-rejoined-unverified";
/**
 * 증여 전 동일세대 거주 개월(결정 #38-7)이 비과세 거주요건 결론을 가른다 — 통산해 판정했거나(입력 > 0), 입력이 없어 통산하지 못했는데 거주했다면 달라진다.
 * 통산의 정면 해석(주택 전부 증여·조정대상지역 거주요건)을 확인하지 못해 확인 필요다.
 */
export const GIFT_HOUSEHOLD_PRIOR_RESIDENCE_ID = "gift-household-prior-residence-unverified";

/** 증여 전 동일세대 거주 통산의 근거와 한계(비과세 쪽) — 국세청·법원 입장을 단정하지 않는다. 표2 대상 판정은 사전-2025-법규재산-0506이 정면으로 답했다(결정 #38-9). */
const PRIOR_RESIDENCE_BASIS =
  "서면인터넷방문상담4팀-912(2005.6.10.)는 동일세대원인 가족에게 증여한 뒤 그 수증자가 양도하는 경우 증여자의 보유기간 및 거주기간을 통산해 " +
  "비과세 여부를 판정한다고 답했으나, 배우자 지분 증여를 다룬 2005년 사안이라 주택 전부 증여나 현재의 조정대상지역 거주요건을 정면으로 다룬 " +
  "해석은 확인하지 못했습니다.";

/** 승계조합원 증여 승계 — 세대 사실이 오지 않았다(계획서 redev-successor-gift-holding D-6). 「아니오」로 답한 경우는 게이트가 거른다(`era-notice-relevance`). */
const SUCCESSOR_NOT_REFLECTED_REASON =
  "증여받은 입주권으로 취득한 신축주택은 증여자가 관리처분계획 인가 전부터 종전주택을 보유한 원조합원이고 증여일부터 양도일까지 계속 같은 세대였다면 " +
  "증여자 세대의 보유기간(종전주택·공사기간·신축주택)을 통산하지만(부동산거래관리과-1503 · 서면인터넷방문상담4팀-2069), 이 계산에는 그 사실이 입력되지 않아 " +
  "준공일(사용승인일)부터 보유기간을 세어 판정했습니다 — 그런 경우라면 결론이 달라질 수 있으니 확인이 필요합니다. 그 사실은 양도세 계산기 재개발 카드의 " +
  "증여 승계 항목에서 입력받습니다.";

/** 승계조합원 증여 승계 — 증여자 세대의 보유기간을 통산했다. 현행 법문 아래 정면 해석은 확인하지 못했다(계획서 V-1). */
const SUCCESSOR_CONSOLIDATION_REASON =
  "증여자가 관리처분계획 인가 전부터 종전주택을 보유한 원조합원이고 계속 같은 세대였다는 입력에 따라, 세대가 종전주택 보유를 시작한 날부터 " +
  "보유기간(종전주택·공사기간·신축주택)을 통산하고 그 날을 「취득 당시」로 보았습니다. 입주권 상태에서 동일세대원 간에 증여한 경우 증여자와 수증자의 " +
  "보유기간을 통산한다는 회신(부동산거래관리과-1503 · 서면인터넷방문상담4팀-2069)은 2005~2010년 법문 아래의 것이고, 현재의 조정대상지역 거주요건 아래에서 " +
  "정면으로 다룬 해석은 확인하지 못해 확인이 필요합니다. 통산은 비과세 판정에만 쓰고 장기보유특별공제와 세율의 보유기간은 준공일(사용승인일) 기준으로 계산했습니다.";

/**
 * 2026-11 리뷰 D-53 — 이월과세 A(적용)를 채택한 비과세 결과에서, 이월과세를 적용하지 않은 계산(B)의 비과세가 증여자와의 세대 통산에 달려
 * §97의2②2호(이월과세를 적용해야 비로소 1세대1주택이 되는 경우 배제) 판단과 결론이 갈리는 경우의 고지. A 자체는 보유기간을 증여자 취득일부터 세어
 * 세대 사실이 A의 결론을 바꾸지 않으므로, B 계산이 낸 세대 고지를 이 문장으로 바꿔 승계한다(`finishScenarios`).
 */
export const CARRYOVER_B_GIFT_HOUSEHOLD_REASON =
  `이월과세(${TRANSFER.CARRYOVER_TAXATION})를 적용한 계산(보유기간을 증여자 취득일부터 셈)으로 1세대1주택 비과세를 적용했습니다. ` +
  `다만 이월과세를 적용하지 않은 계산(증여일부터 보유)도 비과세인지에 따라 ${TRANSFER.CARRYOVER_EXCLUSION}2호(이월과세를 적용해야 비로소 1세대1주택이 되는 경우 ` +
  "이월과세를 적용하지 않음) 적용 여부가 갈리는데, 그 계산의 비과세는 증여자와 계속 같은 세대였다는 입력(세대 보유기간 통산)에 달려 있습니다. " +
  "동일세대 증여의 보유기간 통산은 정면 해석을 확인하지 못했으니(조심 2022서7583은 지분 증여 사안) 확인이 필요합니다 — 같은 세대로 보지 않으면 " +
  "이월과세가 배제되어 과세될 수 있습니다.";

/**
 * 세대 사실 상태에 맞는 확인 필요 고지. 결론을 가르는지는 호출부가 `giftHouseholdFactDecides`로 따로 본다.
 * 사실이 없으면(`gift` 미전달) 증여 취득일 때만 「반영하지 못했다」를 낸다. 별도세대로 확인되면 고지가 없다.
 */
export function giftHouseholdNotice(
  gift: GiftHouseholdBasis | undefined,
  acquisitionCause: TransferTaxInput["acquisitionCause"],
  /** 재개발 승계조합원 완공 신축주택(입주권 상태 증여) — 보유 기산일이 준공일이고 통산 근거·입력 위치가 다르다. */
  opts: { successorApt?: boolean } = {},
): { id: string; reason: string } | undefined {
  if (opts.successorApt && acquisitionCause === "gift") {
    if (!gift) return { id: GIFT_HOUSEHOLD_NOT_REFLECTED_ID, reason: SUCCESSOR_NOT_REFLECTED_REASON };
    if (giftHouseholdConsolidationStart(gift)) return { id: GIFT_HOUSEHOLD_CONSOLIDATION_DETAIL_ID, reason: SUCCESSOR_CONSOLIDATION_REASON };
  }
  // 2026-11 리뷰 D-62 — 이월과세 시나리오 A(`holdingAlreadyAtDonor`)는 보유기간을 이미 증여자 취득일부터 센다(§97의2① · §95④ 단서).
  //   「증여일부터 보유기간」·「장특·세율 보유기간은 증여일 기준」 문장은 그 계산과 모순이라 A에서는 갈라 쓴다.
  const atDonor = gift?.holdingAlreadyAtDonor === true;
  const holdingCounted = atDonor
    ? "보유기간은 이월과세에 따라 증여자 취득일부터 세었지만 세대 보유 통산(「취득 당시」를 세대가 보유를 시작한 날로 보는 것)은 적용하지 않고"
    : "통산 없이 증여일부터 보유기간을 세어";
  return !gift
    ? acquisitionCause === "gift"
      ? {
          id: GIFT_HOUSEHOLD_NOT_REFLECTED_ID,
          reason:
            "증여받은 주택은 증여자와 증여일부터 양도일까지 계속 같은 세대였다면 증여자 세대의 보유기간을 통산하고 「취득 당시」도 세대가 보유를 " +
            "시작한 날로 보지만(조심 2022서7583), 이 계산에는 증여자와의 세대 관계가 입력되지 않아 증여일부터 보유기간을 세어 판정했습니다 — " +
            "같은 세대였다면 결론이 달라질 수 있으니 확인이 필요합니다. 세대 관계는 1세대1주택 판정 메뉴와 양도세 계산기(단건·다건)의 첫 번째 자산" +
            "(주택을 증여받은 경우 — 종전주택을 증여받은 재개발 원조합원 완공 신축주택 포함)에서 입력받으며, 건물만 증여받고 토지는 매수한 주택·함께 양도하는 " +
            "두 번째 이후 자산에서는 비과세 판정용 세대 관계를 입력받지 않습니다. 건물만 증여받은 주택의 토지 거주기간 공제율 칸(「건물 증여자와 증여일부터 양도일까지 " +
            "계속 같은 세대」)은 장기보유특별공제에만 쓰고 비과세 판정에는 쓰지 않습니다.",
        }
      : undefined
    : gift.donorDeceased === true
      ? {
          id: GIFT_HOUSEHOLD_DONOR_DECEASED_ID,
          reason:
            "증여자가 양도 전에 사망한 경우 증여자 세대의 보유기간을 통산하는지에 대한 정면 해석은 확인하지 못했습니다. " +
            `${holdingCounted} 판정했으니, 증여 후 양도 전까지 증여자와 계속 같은 세대였다면 확인이 필요합니다.`,
        }
      : gift.rejoinedAfterDivorce === true
        ? {
            id: GIFT_HOUSEHOLD_REJOINED_ID,
            reason:
              "증여 뒤 이혼했다가 같은 사람과 재결합한 경우 증여자 세대의 보유기간을 통산하는지에 대해서는 해석이 갈립니다 — " +
              "보유기간은 증여를 받은 날부터 센다는 회신(서면5팀-463·921)과 증여자의 취득일부터 센다는 회신(재산세과-445)이 있고 정면 해석은 확인하지 못했습니다. " +
              `${holdingCounted} 판정했으니, 통산하면 결론이 달라질 수 있어 확인이 필요합니다.`,
          }
      : giftHouseholdConfirmedSeparate(gift)
        ? undefined
        : giftHouseholdUnconfirmed(gift)
          ? {
              id: GIFT_HOUSEHOLD_UNCONFIRMED_ID,
              reason:
                "증여자와 증여일부터 양도일까지 계속 같은 세대였는지(배우자는 혼인 유지) 입력되지 않아, " +
                (atDonor ? "보유기간은 이월과세에 따라 증여자 취득일부터 세고 " : "증여일부터 보유기간을 세고 ") +
                "「취득 당시」 조정대상지역은 증여일과 증여자 취득일 중 어느 하나라도 지정 중이면 거주요건을 적용해 판정했습니다. " +
                (atDonor
                  ? "같은 세대였다면 「취득 당시」가 세대가 보유를 시작한 날로 옮겨 결론이 달라질 수 있으니 확인이 필요합니다."
                  : "같은 세대였다면 증여자 세대의 보유기간이 통산되어 결론이 달라질 수 있으니 확인이 필요합니다."),
            }
          : {
              id: GIFT_HOUSEHOLD_CONSOLIDATION_DETAIL_ID,
              reason:
                (atDonor
                  ? "증여자와 계속 같은 세대였다는 입력에 따라 세대가 보유를 시작한 날을 「취득 당시」로 보았습니다(보유기간은 이월과세에 따라 증여자 취득일부터 셌습니다)"
                  : "증여자와 계속 같은 세대였다는 입력에 따라 세대가 보유를 시작한 날부터 보유기간을 통산하고 그 날을 「취득 당시」로 보았습니다") +
                "(조심 2022서7583 — 보유기간은 양도인 세대 기준). 혼인·합가 전에 취득한 주택의 통산 시작일, 주택 전부를 증여한 경우, " +
                "거주요건이 새로 붙는 방향의 「취득 당시」 이동은 정면 해석을 확인하지 못해 확인이 필요합니다(세대가 보유를 시작한 날에는 조정대상지역이었다가 " +
                "해제된 뒤 증여한 주택은 증여일을 기준으로 보아 거주요건을 적용하지 않았습니다). 통산은 비과세 판정과 표2 대상 판정(증여 전 거주)에 쓰고 " +
                (gift.residenceFromSpouseAcquisition
                  ? `장기보유특별공제율의 보유기간과 세율 보유기간은 이월과세에 따라 증여자 취득일부터 계산했고, 공제율의 거주기간에는 증여 전 같은 세대로 거주한 기간을 더합니다(배우자 증여 — ${SPOUSE_CARRYOVER_RESIDENCE_RULING}).`
                  : atDonor
                  ? "장기보유특별공제율의 보유기간과 세율 보유기간은 이월과세에 따라 증여자 취득일부터, 공제율의 거주기간은 증여일부터(사전-2025-법규재산-1126) 계산했습니다."
                  : "장기보유특별공제율의 보유·거주기간과 세율 보유기간은 증여일 기준으로 계산했습니다."),
            };
}

/**
 * 세대 사실을 바꾼 **반사실 판정**이 현재 판정(`base`)과 다른가 — 고지 게이트. `verdictOf`는 같은 입력에 세대 사실만 바꿔 다시 판정한 값이다.
 *
 * `verdictOf`는 결론 키만 계산한다(고지 게이트를 다시 부르지 않는다 — `era-notice-relevance.ts` `verdictKey` · D-01). 그래서 재귀는 없고,
 * 통산 성립 입력은 반사실 판정을 최대 3번(별도세대 · strict · 시작일 = 증여자 취득일) 더 계산한다.
 */
export function giftHouseholdFactDecides(
  g: GiftHouseholdBasis,
  base: string,
  verdictOf: (basis: GiftHouseholdBasis) => string,
): boolean {
  if (g.householdDateStrict) return false; // 반사실 입력은 고지를 만들지 않는다 — 재귀 차단
  const separate = (): string =>
    verdictOf({ ...g, donorDeceased: undefined, rejoinedAfterDivorce: undefined, continuousSameHousehold: false });
  // 통산 성립 가정 — 시작일을 모르면 증여자 취득일을 시작일로 둔다(세대 보유 시작일의 가장 이른 값).
  const consolidated = (): string | undefined =>
    g.donorAcquisitionDate.getTime() < g.giftDate.getTime()
      ? verdictOf({
          ...g,
          donorDeceased: undefined,
          rejoinedAfterDivorce: undefined,
          continuousSameHousehold: true,
          householdHoldingStartDate: giftHouseholdConsolidationStart(g) ?? g.donorAcquisitionDate,
        })
      : undefined;
  // 사망·재결합 — 통산하지 않고 계산했으므로 「통산했다면」 결론이 달라질 때만 고지한다.
  if (g.donorDeceased === true || g.rejoinedAfterDivorce === true) {
    const c = consolidated();
    return c !== undefined && c !== base;
  }
  // 통산 성립 — 별도세대 가정과 비교하고, 거울상(세대 보유 시작일에 지정 중 · 증여일에 비지정)을 세대 취득일로 읽는 가정(strict)과도 비교한다.
  //   + 통산 시작일(혼인·합가 전 취득분 — 정면 해석 없음) 축: 시작일을 가장 이른 값(증여자 취득일)으로 바꾼 판정과도 비교한다(2026-11 리뷰 D-52).
  const start = giftHouseholdConsolidationStart(g);
  if (start) {
    if (separate() !== base || verdictOf({ ...g, householdDateStrict: true }) !== base) return true;
    return (
      start.getTime() > g.donorAcquisitionDate.getTime() &&
      verdictOf({ ...g, householdHoldingStartDate: g.donorAcquisitionDate }) !== base
    );
  }
  if (giftHouseholdUnconfirmed(g)) {
    const c = consolidated();
    return separate() !== base || (c !== undefined && c !== base);
  }
  return false;
}

/**
 * 증여 전 동일세대 거주 개월(`priorHouseholdResidenceMonths`)의 확인 필요 고지 — 통산이 성립한 경우에만. 결론을 가르는지는 호출부가
 * `giftPriorResidenceDecides`로 따로 본다. 입력 0(거주한 적 없음)은 고지가 없다.
 */
export function giftPriorResidenceNotice(gift: GiftHouseholdBasis | undefined): { id: string; reason: string } | undefined {
  if (!gift || !giftHouseholdConsolidationStart(gift) || gift.priorHouseholdResidenceMonths === 0) return undefined;
  const applied = giftHouseholdPriorResidenceMonths(gift);
  const statute = `${TRANSFER.ONE_HOUSE_REQUIREMENT}①`;
  return gift.priorHouseholdResidenceMonths === undefined
    ? {
        id: GIFT_HOUSEHOLD_PRIOR_RESIDENCE_ID,
        reason:
          "증여자와 계속 같은 세대였다고 입력했지만 증여 전 동일세대로 이 주택에 거주한 기간(개월)이 입력되지 않아, 증여 전 거주기간은 통산하지 않고 " +
          `증여일 이후 거주만으로 ${statute}의 거주요건을 판정했습니다. 증여 전에 같은 세대로 거주한 기간이 있다면 통산 여부에 따라 비과세 결론이 달라질 수 있습니다. ` +
          `${PRIOR_RESIDENCE_BASIS} 거주한 기간이 있다면 그 개월 수를 입력하고 확인이 필요합니다.`,
      }
    : {
        id: GIFT_HOUSEHOLD_PRIOR_RESIDENCE_ID,
        reason:
          `증여 전 동일세대 거주기간 ${applied}개월을 ${statute}의 거주요건에 통산해 판정했습니다. ${PRIOR_RESIDENCE_BASIS} ` +
          "통산 여부에 따라 비과세 결론이 달라지므로 확인이 필요합니다. 이 통산은 비과세 거주요건과 장기보유특별공제 표2 대상 판정(거주 2년)에 썼고, " +
          (gift.residenceFromSpouseAcquisition
            ? `배우자에게 증여받아 이월과세가 적용되므로 표2 거주기간별 공제율에도 더합니다(${SPOUSE_CARRYOVER_RESIDENCE_RULING}).`
            : "공제율의 보유·거주기간에는 쓰지 않았습니다.") +
          (gift.priorHouseholdResidencePartial ? " 이 칸이 비어 있어 첫 번째 지분 카드의 거주 구간에서 센 개월입니다 — 증여 전 같은 세대로 거주한 전체 개월 수를 입력하세요." : ""),
      };
}

/**
 * 증여 전 동일세대 거주 개월을 바꾼 **반사실 판정**이 현재 판정(`base`)과 다른가 — 고지 게이트.
 * 입력이 있으면 「통산하지 않았다면」(0개월), 입력이 없으면 「세대 보유 시작일부터 증여일까지 전부 거주했다면」(상한)과 비교한다.
 * 반사실 입력은 개월이 확정(0 또는 상한)이라 이 고지를 다시 만들지 않는다 — 재귀 깊이가 2를 넘지 않는다.
 */
export function giftPriorResidenceDecides(
  g: GiftHouseholdBasis,
  base: string,
  verdictOf: (basis: GiftHouseholdBasis) => string,
): boolean {
  if (g.householdDateStrict || !giftHouseholdConsolidationStart(g) || g.priorHouseholdResidenceMonths === 0) return false;
  if (giftPriorResidenceUnanswered(g)) {
    const max = giftHouseholdMaxPriorResidenceMonths(g);
    if (max > 0 && verdictOf({ ...g, priorHouseholdResidenceMonths: max }) !== base) return true;
  }
  return giftHouseholdPriorResidenceMonths(g) > 0 && verdictOf({ ...g, priorHouseholdResidenceMonths: 0 }) !== base;
}
