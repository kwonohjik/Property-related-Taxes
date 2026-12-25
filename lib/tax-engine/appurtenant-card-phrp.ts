/**
 * 함께 양도 × 부수토지 카드 — 짝 주택이 영 §155⑳ 시나리오 B(직전거주주택보유주택 — RH-B1·RH-B2, §154⑩ 안분 경로 포함)로 계산됐을 때
 * 카드도 **같은 §161 안분**을 따른다(사용자 결정 2026-12-23 A).
 *
 * 단일 입력(주택 한 자산에 토지·건물 분리)은 토지분까지 주택 양도차익 전체에 §161①·②를 한 번에 적용한다. 카드로 나눠 받으면 B는 짝 주택 판정에
 * `isExempt`·`isPartialExempt`가 없어 카드가 전액 과세됐다(실측: 6억 + 4억 묶음 88,209,000 · 단일 입력 56,441,000).
 * 여기서는 카드를 같은 ⑳ step(`runRentalHousingExceptionStep`)에 넣을 입력을 만든다 — §161 산식·③ 캡·④ 장특표·12억 판정(합계액 `totalPropertyTransferPrice`)은
 * 그 step의 단일 소스(`calculatePrhpAllocation`)를 그대로 쓴다.
 *  - 기준시가 3시점·판정 근거는 짝 주택 것(`appurtenantHouseVerdict.housePhrp`) — 짝 주택이 이미 지난 요건 판정을 다시 하지 않는다.
 *  - 장특 파트는 카드 자신의 보유·거주 — 카드 일반 경로(`transfer-tax-lthd.ts` L-1b)와 같은 기산(표1 = 카드 취득일부터 · 표2 = 「주택부수토지로서」
 *    보유 · 토지가 주택보다 오래되면 기본통칙 95-0…1 · 거주 = 카드 보유기간 중 거주).
 *  - 주택보다 나중에 취득해 보유요건에 못 미치는 카드는 비과세 대상 부수토지가 아니라 종전대로 전액 과세한다(별건 ⑦ · `checkExemption` F-13과 같은 술어).
 */
import { calculateHoldingPeriod } from "./tax-utils";
import { TRANSFER_RENTAL_HOUSING } from "./legal-codes/transfer";
import { appurtenantCardHeldTooShort } from "./transfer-tax-appurtenant-land";
import { appurtenantCardCoveredByExpropriationProviso } from "./transfer-tax-appurtenant-land";
import { appurtenantCardTable2HoldingMonths } from "./land-only-owner-household";
import { resolveHighValuePriceCheck } from "./one-house/threshold";
import { withSpouseResidenceIfLived } from "./one-house/spouse-carryover-residence";
import { rentalHousingBasisOf, rentalHousingBasisShort } from "./transfer-tax/rental-housing-exception/display-labels";
import type { EligibilityResult } from "./transfer-tax/rental-housing-exception";
import type { RentalLthdParts } from "./transfer-tax/rental-housing-exception/ltc-table-split";
import type { TransferTaxInput } from "./types/transfer.types";
import { appurtenantCardLaterLandNotice } from "./appurtenant-card-holding-start";
import { appurtenantCardSurchargeNotice } from "./appurtenant-card-surcharge";
import {
  landOnlyMergeDateAppurtenantCardNotice,
  landOnlyOtherHouseholdAppurtenantCardNotice,
  landOnlyOtherHouseholdAppurtenantCardRateNotice,
} from "./land-only-appurtenant-card-notice";

export interface AppurtenantCardPhrp {
  /** 짝 주택 판정 — 요건을 다시 보지 않는다(`calculateRentalHousingException`의 `eligibilityOverride`) */
  eligibility: EligibilityResult;
  /** 카드 자신의 장특 파트(토지 파트만 — 건물 파트 양도차익 0) */
  lthdParts: RentalLthdParts;
  /** 미답인 「증여 전 동일세대 거주기간」을 전부 거주했다고 본 위 파트 — 확인 필요 고지의 반사실 전용(`withSpouseResidenceIfLived`) */
  livedLthdParts?: RentalLthdParts;
  /** 확인 필요 고지 */
  notice: string;
  /**
   * 카드 일반 경로(`transfer-tax.ts` 카드 고지 묶음)가 내던 카드 고지 — 이 카드는 ⑳ step에서 조기반환해 그 묶음에 닿지 않는다(나중 취득 토지 보유 기산 ·
   * 짝 주택 중과 · 토지만 본인). 짝 주택 몫 문장(주택 중과 장특 배제 · B 중과 고지)은 step이 카드에서 싣지 않는다.
   */
  cardNotices: string[];
}

const won = (n: number | undefined) => `${(n ?? 0).toLocaleString("ko-KR")}원`;

/** 카드가 짝 주택의 §161 안분을 따를 때 그 step 입력. 아니면 `undefined`(종전 카드 계산). */
export function appurtenantCardPhrpOf(
  input: TransferTaxInput,
  transferGain: number,
): { stepInput: TransferTaxInput; card: AppurtenantCardPhrp } | undefined {
  const v = input.appurtenantHouseVerdict;
  const phrp = v?.housePhrp;
  if (input.oneHouseUnitRole !== "appurtenant_land" || !v || !phrp) return undefined;
  if (appurtenantCardHeldTooShort(input) && !appurtenantCardCoveredByExpropriationProviso(input)) return undefined;

  const td = input.transferDate;
  const land = calculateHoldingPeriod(input.acquisitionDate, td);
  const cardMonths = land.years * 12 + land.months;
  const house = calculateHoldingPeriod(v.houseAcquisitionDate, td);
  const houseMonths = appurtenantCardTable2HoldingMonths(
    v, td, input.primaryContextForCompanionRate?.holdingMonths ?? house.years * 12 + house.months, input.acquisitionDate,
  );
  const houseYears = Math.floor(houseMonths / 12);
  const lthdPartsOf = (i: TransferTaxInput): RentalLthdParts => {
    const liveYears = Math.floor(((i.landHoldingResidenceMonths ?? Math.min(i.residencePeriodMonths, cardMonths)) + (i.carryoverRateResidence?.land ?? 0)) / 12);
    return {
      land: { gain: transferGain, holdYears: land.years, ...(land.years > houseYears ? { houseHoldYears: houseYears } : {}), liveYears },
      building: { gain: 0, holdYears: houseYears },
    };
  };
  const lived = withSpouseResidenceIfLived(input);

  const rh = phrp.rentalHousingException;
  const notice =
    `함께 양도한 주택부수토지 카드 — 짝 주택이 직전거주주택보유주택(${rentalHousingBasisShort(rentalHousingBasisOf(phrp.laws))})으로 계산돼, ` +
    `이 토지의 양도소득금액도 짝 주택과 같은 기준시가(취득 당시 ${won(rh.standardPriceAtAcquisition)} · 직전거주주택 양도 당시 ${won(rh.standardPriceAtPriorTransfer)} · ` +
    `양도 당시 ${won(rh.standardPriceAtTransfer)})로 ${TRANSFER_RENTAL_HOUSING.PIT_RD_161_1} 안분을 적용해 계산했습니다` +
    `(주택·부수토지 양도가액 합계 ${won(resolveHighValuePriceCheck(input))}이 고가주택 기준금액을 넘으면 같은 조 ② · 장기보유특별공제는 같은 조 ④). ` +
    "주택과 부수토지를 한 자산으로 입력했을 때와 같은 방식입니다. 부수토지를 주택과 따로 입력한 경우의 §161 안분을 정면으로 다룬 해석은 확인하지 못했습니다 — 확인 필요";

  return {
    stepInput: { ...input, rentalHousingException: rh },
    card: {
      eligibility: { passed: true, failReasons: [], residenceFailReasons: [], laws: [...phrp.laws] },
      lthdParts: lthdPartsOf(input),
      ...(lived ? { livedLthdParts: lthdPartsOf(lived) } : {}),
      notice,
      cardNotices: [
        landOnlyOtherHouseholdAppurtenantCardNotice(input), landOnlyMergeDateAppurtenantCardNotice(input), landOnlyOtherHouseholdAppurtenantCardRateNotice(input),
        appurtenantCardSurchargeNotice(input), appurtenantCardLaterLandNotice(input),
      ].filter((n): n is string => !!n),
    },
  };
}
