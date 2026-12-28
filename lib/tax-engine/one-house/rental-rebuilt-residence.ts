/**
 * 「소득세법 시행령」 §155⑳1호 「거주기간 2년」에 **헐린 주택에서 거주한 개월**이 더해지는 경우(시나리오 A)의 「확인 필요」 고지
 * (사용자 확정 결정 — 통산은 그대로 두고 알린다. 판정·세액은 바꾸지 않는다).
 *
 * 통산 조문 영 §154⑧1호는 「제1항에 따른 거주기간」을 말한다. 국세청은 재건축한 거주주택의 거주기간을 통산한다고 회신했으나
 * (부동산납세과-827 · 서면-2015-부동산-1491) 두 회신이 인용한 1호 문언은 「거주기간」이다. 현행 §155⑳1호는 「보유기간 중 거주기간」이고
 * 그 문언을 두고 한 회신은 확인하지 못했다.
 *
 * 시나리오 B는 등록 이후 거주기간을 직접 받고(§155⑳1호 괄호), §154⑩ 표준 경로의 거주는 §154①의 것이라 이 고지의 대상이 아니다.
 */
import { REDEVELOPMENT } from "../legal-codes/transfer-redevelopment";
import { TRANSFER_RENTAL_HOUSING } from "../legal-codes/transfer";
import { selfRebuildAggregation } from "./self-rebuild-aggregation";
import { resolveExemptionRequirementResidenceMonths } from "./residence-months";
import { householdBuildingCarryover, isLandContributedOriginalApt } from "./redev-apt-judgment-input";
import type { TransferTaxInput } from "../types/transfer.types";

/** 재건축한 거주주택의 거주기간 통산 회신 — 완공APT 적용 단계 산식과 같은 두 건. */
export const REBUILT_RENTAL_RESIDENCE_RULINGS = "부동산납세과-827 · 서면-2015-부동산-1491";

export interface RentalRebuiltResidence {
  /** 더해진 헐린 주택 거주 개월 */
  months: number;
  /** 요건 판정에 쓴 거주 개월 합계 */
  totalMonths: number;
}

/**
 * 헐린 주택 거주가 더해졌으면 그 개월. 두 입력 모양을 읽는다.
 *  · 「주택」 양도의 「헐고 다시 지은 주택」(자가 재건축 · 원조합원) — `selfRebuiltHouse`
 *  · 「재개발/재건축 APT」 원조합원의 판정 번역본(`translateRedevAptForHousingJudgment`) — 종전주택 거주 칸(주택 출자) 또는
 *    세대원 건물 거주(토지 출자). 승계조합원의 증여 전 세대 거주는 근거가 달라 넣지 않는다. 거주기간을 나누지 않고 적었으면 알 수 없다.
 */
export function rentalRebuiltResidence(input: TransferTaxInput): RentalRebuiltResidence | undefined {
  const redev = input.redevelopment;
  let months = 0;
  if (input.propertyType === "housing" && redev?.subject === "apt") {
    if (redev.isSuccessorMember !== true) {
      months = isLandContributedOriginalApt({ ...input, propertyType: "redevelopment_apt" })
        ? (householdBuildingCarryover(redev)?.residenceMonths ?? 0)
        : (redev.priorHouseResidenceMonths ?? 0);
    }
  } else if (!input.nonHousingToHousingConversion) {
    months = selfRebuildAggregation(input)?.residenceMonths ?? 0;
  }
  return months > 0 ? { months, totalMonths: resolveExemptionRequirementResidenceMonths(input) } : undefined;
}

const NOTICE_HEAD = "장기임대주택 거주주택 특례의 「거주기간 2년」 판정에 헐린 주택에서 거주한 ";

/** ⑳ 불성립에서 이 고지를 결과 경고로 올리고 계산 과정에서는 빼는 데 쓴다. */
export const isRentalRebuiltResidenceNotice = (notice: string): boolean => notice.startsWith(NOTICE_HEAD);

export function rentalRebuiltResidenceNotice({ months, totalMonths }: RentalRebuiltResidence): string {
  const without = Math.max(0, totalMonths - months);
  const outcome = without >= 24 ? "2년 이상이어서 거주요건 판정은 같습니다" : "2년에 못 미칩니다";
  return (
    `${NOTICE_HEAD}${months}개월을 더했습니다(합계 ${totalMonths}개월). ` +
    `헐린 주택 거주를 통산하는 조문(${REDEVELOPMENT.REDEV_RESIDENCE_AGGREGATION}1호)은 「제1항에 따른 거주기간」을 말합니다. ` +
    `국세청은 재건축한 거주주택의 거주기간을 통산한다고 회신했으나(${REBUILT_RENTAL_RESIDENCE_RULINGS}, 당시 1호 문언은 「거주기간」), ` +
    `현행 ${TRANSFER_RENTAL_HOUSING.PIT_RD_155_20}1호의 「보유기간 중 거주기간」을 두고 한 회신은 확인하지 못해 확인이 필요합니다. ` +
    `헐린 주택 거주 ${months}개월을 빼면 ${without}개월로 ${outcome}.`
  );
}
