/**
 * 재개발 §166 — **토지만 출자한 원조합원 완공APT**의 §154① 거주요건 판정 고지 (#12 · 2026-10-11 사용자 결정 C).
 *
 * 신축주택 취득시기는 사용승인서 교부일이라(「소득세법 시행령」 §162①4호) 「취득 당시 조정대상지역」은 사용승인일로 본다.
 * 다만 입주권 전환일(= 관리처분계획 인가일 — 원조합원은 인가일에 보유 부동산이 입주권으로 바뀐다)이 2017.8.2. 이전이거나 그 날 조정대상지역이 아니었으면
 * 거주요건을 적용하지 않는다(서면-2022-법규재산-4321 · 서면-2018-법령해석재산-1711 · 서면-2021-부동산-0965).
 * 이 판정은 `describeOneHouseResidenceRequirement`(경과규정 + `right_conversion_not_regulated`)가 한다 — 여기는 말만 만든다.
 *
 * 고지는 **결론을 가를 때만** 낸다(모름 = 혜택 불성립 + 확인 필요). 「결론을 가른다」는 그 사실을 다른 독법으로 읽어 **판정 전체를 다시 돌렸을 때**
 * 비과세·부분 비과세 여부가 달라지는 것이다(#32-4 — 거주 개월만 보는 근사로는 3주택·보유 미달 같은 다른 사유가 따로 막은 사안을 걸러내지 못했다):
 *  · 거주요건이 미충족(`unmet`)인데 주소(법정동코드)가 없어 인가일의 조정대상지역 여부를 판정하지 못한다 — 거주요건을 채우면 결론이 바뀔 때만
 *  · 인가일은 조정대상지역이었고 사용승인일에는 해제 — 법문대로 거주요건이 없지만 정면 해석례가 없다 — 거주요건을 적용하면 결론이 바뀔 때만
 *  · 세대원 건물 출자 통산을 적용했다 — 정면 해석례 없는 유추(#12) — 통산을 빼면 결론이 바뀔 때만
 */
import { format } from "./utc-date";
import { calculateHoldingPeriod } from "./tax-utils";
import { resolveRateBasis } from "./transfer-rate-holding-basis";
import { isRegulatedByBjdCode } from "./data/regulated-areas";
import { describeOneHouseResidenceRequirement } from "./transfer-tax-exemption-holding";
import { householdBuildingCarryover } from "./one-house/redev-apt-judgment-input";
import { TRANSFER } from "./legal-codes/transfer";
import { REDEVELOPMENT } from "./legal-codes/transfer-redevelopment";
import { aptSettlementExclusion } from "./transfer-tax-redevelopment-settlement";
import { aptSettlementOnAnotherDay } from "./transfer-tax-redevelopment-settlement";
import { isLandContributedReceiveOnly } from "./transfer-tax-redevelopment-settlement";
import { isLandContributedOriginalApt } from "./one-house/redev-apt-judgment-input";
import { redevRateBasisAcquisitionDate } from "./one-house/redev-apt-judgment-input";
import { translateRedevAptForHousingJudgment } from "./one-house/redev-apt-judgment-input";
import type { OneHouseSpecialRulesData } from "./schemas/rate-table.schema";
import type { TransferTaxInput } from "./types/transfer.types";

/** 거주 요건을 채운 반사실 판정에 넣는 거주 개월 — 어떤 거주요건(2년)도 넘는 값이다(`era-notice-relevance.ts`의 같은 이름 상수와 같은 값). */
const RESIDENCE_COUNTERFACTUAL_MONTHS = 1200;

const RULINGS =
  "서면-2022-법규재산-4321(2024.5.22.) · 서면-2018-법령해석재산-1711(2019.5.15.) · 서면-2021-부동산-0965(2022.7.20.)";

/**
 * @param original 번역 전 입력(`redevelopment`·`regionCode`를 읽는다)
 * @param translated `translateRedevAptForHousingJudgment`를 거친 판정 입력
 * @param verdictOf 번역된 판정 입력으로 1세대1주택 판정 전체를 돌려 「비과세·부분 비과세 결론」 키를 돌려주는 함수(호출부가 본체 판정을 넘긴다)
 * @param verdictOfBeforeRental §155⑳ 반영 **전** 번역본으로 「⑳ 준비 → 판정 → 되돌림」 전체를 돌리는 함수 — 통산 고지(N3)의 반사실은
 *   번역부터 다시 하므로 ⑳ 전 입력이다. 본체 판정만 돌리면 ⑳이 뺀 임대주택이 주택 수에 남아 통산과 무관하게 결론이 갈렸다(2026-11 리뷰 D-73).
 */
export function redevLandAptResidenceNotices(
  original: TransferTaxInput,
  translated: TransferTaxInput,
  rule: Pick<
    OneHouseSpecialRulesData["one_house_exemption"],
    "regulatedAreaMinResidenceYears" | "prePolicyDate" | "prePolicyExemptResidence"
  >,
  verdictOf: (judgeInput: TransferTaxInput) => string,
  verdictOfBeforeRental: (preRentalInput: TransferTaxInput) => string = verdictOf,
): string[] {
  const redev = original.redevelopment;
  if (!redev || !isLandContributedOriginalApt(original)) return [];
  if (translated.isOneHousehold !== true || redev.receiveOnlyMode === true) return [];

  const residence = describeOneHouseResidenceRequirement(translated, rule);
  const notices: string[] = [];

  // 현재 판정의 결론 키 — 고지 후보가 있을 때만 계산한다(판정 전체를 다시 돌리는 비용).
  let currentKey: string | undefined;
  const current = () => (currentKey ??= verdictOf(translated));
  if (residence.basis === "unmet") {
    // 주소가 없어 인가일 조정 여부를 모른다 — 알았다면 거주요건이 없었을 사안(거주를 채운 판정과 비교)일 때만 알린다.
    if (!original.regionCode && verdictOf({ ...translated, residencePeriodMonths: RESIDENCE_COUNTERFACTUAL_MONTHS }) !== current()) {
      notices.push(
        "토지만 출자한 신축주택은 사용승인일 현재 조정대상지역이면 거주 2년이 필요합니다(「소득세법 시행령」 §154①·§162①4호). " +
          "다만 입주권 전환일(관리처분계획 인가일) 현재 조정대상지역이 아니었으면 거주요건이 없는데, 그 여부는 주소(법정동코드)가 있어야 판정할 수 있습니다. " +
          `주소가 없어 입주권 전환 시점 예외를 적용하지 않았습니다(${RULINGS}) — 확인 필요.`,
      );
    }
  } else if (
    residence.basis === "not_regulated" &&
    original.regionCode &&
    isRegulatedByBjdCode(
      original.regionCode,
      format(redev.approvalDate, "yyyy-MM-dd"),
      original.regionInDesignatedDistrict,
    ).isRegulated &&
    // 거주요건을 적용하는 독법(인가일 조정대상지역 기준) — 주소를 지우고 조정 선언으로 두면 `wasRegulated`가 참이라 거주 2년이 걸린다.
    verdictOf({
      ...translated,
      regionCode: undefined,
      wasRegulatedAtAcquisition: true,
      residenceRightConversionDate: undefined,
    }) !== current()
  ) {
    notices.push(
      "관리처분계획 인가일에는 조정대상지역이었으나 사용승인일(신축주택 취득시기)에는 해제되어 거주요건을 적용하지 않았습니다" +
        "(「소득세법 시행령」 §154①·§162①4호 문언). 이 조합을 정면으로 다룬 해석례는 확인하지 못했습니다 — 확인 필요.",
    );
  }

  // 세대원 건물 출자 통산(#12) — 통산을 뺀 판정과 결론이 다를 때만(통산 없이도 같은 결론이면 낼 이유가 없다).
  const carry = householdBuildingCarryover(redev);
  if (carry && redev.completionDate) {
    const withoutCarry = translateRedevAptForHousingJudgment({
      ...original,
      redevelopment: { ...redev, householdBuilding: undefined },
    });
    if (verdictOfBeforeRental(withoutCarry) !== verdictOfBeforeRental(translateRedevAptForHousingJudgment(original))) {
      notices.push(
        `세대원 건물 출자 통산을 적용했습니다 — 비과세 보유기간을 사용승인일 대신 세대원 건물 취득일(${format(carry.holdingStart, "yyyy-MM-dd")})부터 세고, ` +
          `건물 거주 ${carry.residenceMonths}개월을 거주기간에 더했습니다. ` +
          // §155① 종전주택 취득일도 같은 날짜다(Q-B1 사용자 결정 2026-10-26) — 일시적 2주택을 판정할 때만 덧붙인다.
          (translated.temporaryTwoHouse && translated.temporaryTwoHouse.previousHouseIsRosterRow !== true
            ? "일시적 2주택(「소득세법 시행령」 §155①)의 종전주택 취득일도 토지 취득일이 아니라 세대원 건물 취득일로 보았습니다. "
            : "") +
          "토지만 출자한 사람의 세대원 건물 보유·거주 통산을 정면으로 다룬 해석례는 확인하지 못했고 " +
          "같은 세대의 보유를 통산한 해석례·판결을 유추한 것입니다(부동산거래관리과-1041·-113 · 대법원 94누15530) — 확인 필요. " +
          "「취득 당시」 조정대상지역 판정일(사용승인일)과 장기보유특별공제 공제율은 통산하지 않았습니다.",
      );
    }
  }
  return notices;
}

/**
 * MHS2612-MS-20 (P-03-h · 사용자 결정 2026-12-07) — 토지만 출자한 원조합원의 신축주택 양도 + 청산금 **수령** 동시신고 확인 필요 고지.
 *
 * 동시신고는 한 건으로 계산해 단기세율(§104②) 보유기간을 준공일부터 센다(O-38, `redevRateBasisAcquisitionDate`) — 그 세율이 청산금 몫(종전 토지의 일부 양도)에도 같이 걸린다.
 * 청산금 몫은 단독신고(`receiveOnlyMode`)에서 토지 취득일부터 센다. 세율·세액은 바꾸지 않고(현행 유지) 몫별 분리 여부만 알린다.
 *
 * 이 함수는 입력 쪽 술어만 본다 — 단기세율(104-1-2·104-1-3)이 실제로 세율을 정한 결과인지는 호출부(`transfer-tax-redevelopment-branch.ts`)가 결과 `rateClause`로 걸러 싣는다.
 * 준공일 기산이 실제로 쓰이는 갈래·창에서만 낸다 — 발화 술어는 엔진 가드(`redevBasisUsed` · `transfer-tax-rate-calc.ts`)와 같은 사실이다:
 * 토지 출자(승계·주택 출자 제외) ∧ 수령액 > 0 ∧ 동시신고 ∧ 준공일 있음 ∧ 이월과세·상속 기산 아님 ∧ 준공일부터 2년 미만(단기세율이 걸릴 수 있는 구간).
 */
export function redevSettlementSimultaneousHoldingNotice(input: TransferTaxInput): string | undefined {
  const redev = input.redevelopment;
  if (!redev || !isLandContributedOriginalApt(input)) return undefined;
  if (redev.settlementDirection !== "receive" || redev.receiveOnlyMode === true || !(redev.settlementAmount > 0)) return undefined;
  if (aptSettlementExclusion(redev, input.transferDate)) return undefined; // 청산금분이 이 계산에 없다
  const basis = redevRateBasisAcquisitionDate(input);
  if (!basis || input.carryoverHoldingStartDate !== undefined || resolveRateBasis(input).rule !== "own") return undefined;
  const holding = calculateHoldingPeriod(basis, input.transferDate);
  if (holding.years * 12 + holding.months >= 24) return undefined;
  return (
    "청산금 수령분(종전 토지 양도)은 단기세율 보유기간을 토지 취득일부터 따로 봐야 할 수 있습니다 — " +
    "이 계산은 신축주택과 청산금 수령분을 한 건으로 보아 단기세율 보유기간을 준공일(사용승인일)부터 세었습니다. " +
    "청산금 몫은 단독신고로 나눠 계산하세요 — 확인 필요."
  );
}

/**
 * SR1225-34 · SR1225-138 — 토지만 출자한 원조합원의 청산금 수령 단독신고 확인 필요 고지(세액 불변).
 *
 * 다주택 중과를 적용하지 않은 근거는 「소득세법」 §104⑦의 문언(「주택(이에 딸린 토지를 포함한다)」)이고 이 경우를 직접 정한 해석은 찾지 못했다.
 * 비사업용 토지(§104①8호) 여부는 이 자산에서 묻지 않으므로 늘 알린다.
 *
 * @param surchargedIfHouse 같은 양도가 주택의 양도였다면 다주택 중과가 걸리는 세대인가(호출부가 중과 술어로 판정한다)
 */
export function redevLandReceiveOnlyNotices(input: Pick<TransferTaxInput, "propertyType" | "redevelopment">, surchargedIfHouse: boolean): string[] {
  if (!isLandContributedReceiveOnly(input)) return [];
  return [
    ...(surchargedIfHouse
      ? [
          "토지만 출자한 조합원의 청산금은 종전 토지의 양도로 보아 다주택 중과를 적용하지 않았습니다. 이 경우를 정면으로 정한 해석은 찾지 못했습니다. " +
            "그 토지가 양도 당시 같은 세대 주택의 부수토지였다면 중과 대상일 수 있습니다 — 확인이 필요합니다.",
        ]
      : []),
    "출자한 토지가 비사업용 토지이면 세율이 달라질 수 있습니다 — 확인이 필요합니다.",
  ];
}

/**
 * 원조합원 조합원입주권 양도 + 청산금 **수령** — 청산금 상당분이 이 계산에 없음을 알린다(표시 전용 · 세액 불변).
 *
 * 「소득세법 시행령」 §166①2호 나목이 `×(평가액 − 청산금) ÷ 평가액`으로 청산금 상당분을 빼므로, 입주권 양도차익만으로는 그 몫이 어디에도 과세되지 않는다.
 * 그 몫은 종전 부동산의 분할양도이고 양도시기가 소유권이전 고시일의 다음날이라(부동산거래관리과-35 · 사전-2021-법령해석재산-0280) 입주권 양도와 신고 시기가 다르다.
 * 완공 APT는 동시신고·단독신고로 계산에 넣으므로 대상이 아니다.
 */
export function redevRightSettlementExcludedNotice(input: Pick<TransferTaxInput, "redevelopment">): string | undefined {
  const redev = input.redevelopment;
  if (!redev || redev.subject !== "right" || redev.isSuccessorMember === true) return undefined;
  if (redev.settlementDirection !== "receive" || !(redev.settlementAmount > 0)) return undefined;
  return (
    `지급받은 청산금 ${redev.settlementAmount.toLocaleString("ko-KR")}에 대한 양도소득세는 이 계산에 들어 있지 않습니다. ` +
    `청산금은 종전 부동산 일부를 판 것으로 보아(${REDEVELOPMENT.REDEV_SETTLEMENT_DISPOSAL_RULING}) 입주권과 별도로 신고합니다. ` +
    `양도시기는 소유권이전 고시일의 다음날(${REDEVELOPMENT.REDEV_SETTLEMENT_SALE_DATE_GUIDELINE})이고, 1세대1주택 비과세도 그 날을 기준으로 따로 판정합니다. ` +
    `양도차익은 청산금에서, 취득가액과 필요경비 중 평가액 대비 청산금 비율만큼을 빼서 계산합니다(${REDEVELOPMENT.REDEV_RECEIVE_ONLY_GAIN_GUIDELINE}).`
  );
}

/**
 * SR1225-33 — 「따로 계산」한 두 세액은 그대로 더해 신고할 금액이 아니다(결과 고지와 토글 설명이 같이 쓴다).
 * 기본공제가 두 번 들어가고, 두 몫에 같은 호의 세율이 적용되면 과세표준을 합산해 세율을 적용한다(「소득세법」 §104⑤2호 단서 — 1호도 합계액 기준이다).
 */
export const REDEV_SETTLEMENT_SEPARATE_FILING_NOTE =
  "두 계산에 기본공제 250만원이 각각 들어갑니다. 같은 해 양도이니 신고할 때 합산하고 기본공제는 한 번만 적용하세요. " +
  `신축주택분과 청산금분에 같은 세율(예: 둘 다 기본세율)이 적용되면 두 과세표준을 합산해 세율을 적용하므로(${TRANSFER.COMPARATIVE_TAXATION}) ` +
  "두 계산의 세액을 더한 금액과 다를 수 있습니다 — 확인이 필요합니다.";

/**
 * 완공APT + 청산금 수령 동시신고에서 청산금분을 이 계산에서 뺐음을 사유별로 알린다(`aptSettlementExclusion`).
 * 입주권 고지(`redevRightSettlementExcludedNotice`)와 같은 내용에 「다른 해」 또는 「따로 계산」(SR1225-33) 사유를 붙인다.
 */
export function redevAptSettlementExcludedNotice(input: Pick<TransferTaxInput, "redevelopment" | "transferDate">): string | undefined {
  const redev = input.redevelopment;
  const reason = redev && aptSettlementExclusion(redev, input.transferDate);
  if (!redev || !reason) return undefined;
  const saleDate = format(redev.settlementSaleDate!, "yyyy-MM-dd");
  return (
    `지급받은 청산금 ${redev.settlementAmount.toLocaleString("ko-KR")}에 대한 양도소득세는 이 계산에 들어 있지 않습니다. ` +
    `청산금은 종전 부동산 일부를 판 것으로 보아(${REDEVELOPMENT.REDEV_SETTLEMENT_DISPOSAL_RULING}) 양도시기가 소유권이전 고시일의 다음날` +
    `(${saleDate} · ${REDEVELOPMENT.REDEV_SETTLEMENT_SALE_DATE_GUIDELINE})이고, ` +
    (reason === "other_year"
      ? "그 날이 신축주택 양도일과 다른 해이므로 그 해에 따로 신고합니다. 청산금 분만 계산하려면 「청산금 수령분 단독 신고」를 켜세요."
      : "「청산금분을 빼고 신축주택분만 계산」을 골라 신축주택분만 계산했습니다. 청산금 분은 「청산금 수령분 단독 신고」를 켜서 따로 계산하세요. " +
        REDEV_SETTLEMENT_SEPARATE_FILING_NOTE)
  );
}

/**
 * SR1225-33 — 청산금분 양도일이 신축주택 양도일과 다른 동시신고 확인 필요 고지(세액 불변 · 사용자 결정 Q-17).
 *
 * 동시신고는 세율이 하나라 청산금 몫에도 신축주택 양도일의 중과 결론이 걸린다. 두 날의 결론이 유예 기간 때문에 갈리는 입력은 ⑧ · ⑫가 막고
 * (`lib/calc/redev-settlement-window.ts`), 주택 수나 지정 현황이 달라 갈리는지는 청산금 양도일의 사실을 입력받지 않아 알 수 없다.
 * 중과 시행일(2018.4.1.)이나 가산율이 오른 날(2021.6.1.)이 두 날 사이에 있는 입력도 막지 않고 이 고지로 알린다(추가 질문 9 기본안 — 답이 바뀌면 고친다).
 * 두 날 모두 조정대상지역이 아니면 중과가 없고, 1주택 세대가 청산금 양도일에도 1주택이었다고 답했으면 두 결론이 같아 내지 않는다.
 */
export function redevSettlementAnotherDayNotice(
  input: Pick<
    TransferTaxInput,
    "propertyType" | "redevelopment" | "transferDate" | "isRegulatedArea" | "regionCode" | "regionInDesignatedDistrict" | "householdHousingCount" | "presaleRights"
  >,
): string | undefined {
  const redev = input.redevelopment;
  if (input.propertyType !== "redevelopment_apt" || !redev || !aptSettlementOnAnotherDay(redev, input.transferDate)) return undefined;
  const settlementDay = format(redev.settlementSaleDate!, "yyyy-MM-dd");
  const regulatedAtSettlement =
    !!input.regionCode && isRegulatedByBjdCode(input.regionCode, settlementDay, input.regionInDesignatedDistrict).isRegulated;
  if (!input.isRegulatedArea && !regulatedAtSettlement) return undefined;
  const singleHousehold = input.householdHousingCount + (input.presaleRights?.length ?? 0) < 2;
  if (singleHousehold && redev.oneHouseAtSettlementSale === true) return undefined;
  return (
    "청산금 몫은 청산금 양도일의 주택 수 · 조정대상지역 지정 현황 · 그 날 시행 중인 중과 규정으로 판정해야 합니다. " +
    "두 날의 현황이나 규정이 다르면 청산금분을 단독 신고로 나눠 계산하세요 — 확인이 필요합니다."
  );
}
