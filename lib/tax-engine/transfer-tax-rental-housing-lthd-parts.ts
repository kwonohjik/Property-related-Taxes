/**
 * STEP 2.5 헬퍼 — §155⑳ 거주주택 특례의 장기보유특별공제를 **토지·건물 파트별 보유연수**로 구하기 위한 입력 조립과 결과 echo.
 *
 * 종전에는 건물 취득일 하나로 만든 단일 보유연수(`holdYears`)를 주택분 양도차익 전체에 곱했다. 일반 경로
 * (`calcLongTermHoldingDeduction` split 분기)는 파트 자신의 보유연수(§95④)를 쓰므로 토지가 건물보다 먼저 취득된 분리 취득 주택에서
 * 특례 on/off 값이 갈렸다(토지 2008·건물 2014 시료 — 같은 날 취득이면 일치). `transfer-tax-rental-housing-step.ts`
 * 800줄 정책 분리 — 순수 함수(DB 호출 없음).
 */
import type { SplitGainResult } from "./types/transfer-split-gain.types";
import type { RentalHousingExceptionResult } from "./transfer-tax/rental-housing-exception";
import type { RentalLthdParts } from "./transfer-tax/rental-housing-exception/ltc-table-split";
import { appurtenantLandLthdNoticeText } from "./appurtenant-land-lthd-rate";
import { calcLongTermHoldingPart, calcLongTermRate, lthd2028Rate } from "./transfer-tax-mixed-use-inheritance";
import { lthdDeductionNameOf } from "./legal-codes/transfer-lthd-exclusion";
import { lthdHoldingTerm, lthdResidenceTerm } from "./lthd-rate";
import { deriveSplitLthdEcho } from "./transfer-tax-split-display";
import { buildSplitLthdSubFormulas } from "./transfer-tax-split-display";
import { landHoldingResidenceCapNotice } from "./transfer-land-holding-residence-notice";
import { resolveLandHoldingResidence } from "./transfer-land-holding-residence";
import type { CalculationStep } from "./types/transfer.types";
import type { TransferTaxInput } from "./types/transfer.types";
import { TRANSFER } from "./legal-codes/transfer";
import { applyRateFraction } from "./tax-utils";
import {
  LTHD_HOLDING_STEP_LABEL,
  LTHD_HOLDING_STEP_LABEL_2028,
  LTHD_RESIDENCE_STEP_LABEL,
  LTHD_RESIDENCE_STEP_LABEL_2028,
} from "./transfer-tax-lthd-steps";
import type { LthdTableId } from "./data/lthd-2028-era";
import { isLthdTable2HoldingOnlyEra, table2HoldingOnlyRate, table2HoldingColumnRate, table2ResidencePct } from "./data/lthd-table2-era";

/**
 * 주택분(배율 초과분 제외) 양도차익을 토지·건물 파트로 나눈 장기보유특별공제 입력. 만들 수 없으면 `undefined`(종전 단일 보유연수 산식).
 *
 * 만들지 않는 경우 — ① 토지·건물 분리 계산이 없다(단일 자산) ② 본인이 한쪽 파트만 소유한다(소유자 분리) ③ 파트 양도차익 합이
 * 호출부가 쓰는 주택분 양도차익과 어긋난다(안전측 후퇴 — 어긋난 채 파트로 쪼개면 양도차익이 새거나 중복된다).
 */
export function buildRentalLthdParts(args: {
  splitDetail: SplitGainResult | undefined;
  /** 배율 초과분 양도차익 — 토지 파트에서 뗀다(없으면 0) */
  nonBusinessGain: number;
  /**
   * G-3 — 보유요건 미달 나중 취득 토지분이 주택분에서 빠졌으면 토지 파트 전체가 특례 대상 밖이다(토지 손실도 상쇄하지 않는다).
   * 이때 토지 파트 양도차익은 0이고 `housingGain`은 건물분만이다.
   */
  laterLandExcluded?: boolean;
  /** 호출부가 특례 계산에 쓰는 주택분 양도차익(= 양도차익 − 배율 초과분) */
  housingGain: number;
  /** 표2 후보 연수(「주택 부수토지로서의 보유기간」) — 토지만 본인이 합가일을 넣어 건물 보유연수와 달라진 경우만. 없으면 건물 보유연수 */
  houseYearsOverride?: number;
  /** 토지를 건물보다 나중에 취득한 주택의 토지 파트 거주 연수(토지 보유기간 중 거주 — `resolveLandHoldingResidence`). 없으면 자산 단위 거주 연수 */
  landLiveYears?: number;
}): RentalLthdParts | undefined {
  const { splitDetail, nonBusinessGain, laterLandExcluded, housingGain, houseYearsOverride, landLiveYears } = args;
  if (!splitDetail) return undefined;
  const selfOwns = splitDetail.selfOwns ?? "both";
  if (selfOwns === "building_only") return undefined;
  const landGain = laterLandExcluded ? 0 : splitDetail.land.gain - nonBusinessGain;
  // 토지만 본인 — 건물은 본인 소유가 아니라 건물 파트 양도차익은 0이다(토지 파트만 통칙·파트별 보유연수를 탄다).
  const buildingGain = selfOwns === "land_only" ? 0 : splitDetail.building.gain;
  if (landGain + buildingGain !== housingGain) return undefined;
  const landYears = splitDetail.land.holdingYears;
  const buildingYears = splitDetail.building.holdingYears;
  const houseYears = houseYearsOverride ?? buildingYears;
  return {
    land: {
      gain: landGain,
      holdYears: landYears,
      // 기본통칙 95-0…1 — 토지가 주택보다 보유기간이 오래된 경우에만 「주택 부수토지로서의 보유기간」(= 건물 보유연수 · 합가일 반영)이 쓰인다.
      ...(landYears > houseYears ? { houseHoldYears: houseYears } : {}),
      ...(landLiveYears !== undefined ? { liveYears: landLiveYears } : {}),
    },
    building: { gain: buildingGain, holdYears: buildingYears },
  };
}

/**
 * 토지를 건물보다 **나중에** 취득한 주택의 토지 파트 거주 — 표2 거주분 공제율에 쓰는 거주 연수와 직접 입력 상한 사실(`resolveLandHoldingResidence` — 일반 경로 split 분기와 같은 leaf).
 * 걸리지 않으면(토지가 먼저·같은 날·소유자 분리·분리 계산 없음) 둘 다 없다 — 종전 계산(자산 단위 거주 연수). 배우자 이월과세의 증여 전 거주가 토지에서 상한된 경우는 싣는다.
 */
export function rentalLandHoldingResidence(
  input: Parameters<typeof resolveLandHoldingResidence>[0] & Pick<TransferTaxInput, "carryoverRateResidence">,
  splitDetail: SplitGainResult | undefined,
): { landLiveYears?: number; landCap?: { directMonths: number; cappedMonths: number; landHoldingMonths: number } } {
  if (!splitDetail) return {};
  const res = resolveLandHoldingResidence(input, splitDetail.selfOwns ?? "both");
  // 배우자 이월과세 — 토지에 더하는 증여 전 거주는 토지 보유기간으로 상한해 건물과 다를 수 있다(일반 경로 split 분기와 같은 값).
  const carried = input.carryoverRateResidence ?? { land: 0, building: 0 };
  if (!res.applies && carried.land === carried.building) return {};
  return {
    landLiveYears: Math.floor((res.months + carried.land) / 12),
    ...(res.capped ? { landCap: { directMonths: input.residencePeriodMonths, cappedMonths: res.months, landHoldingMonths: res.landHoldingMonths! } } : {}),
  };
}

/**
 * 특례 결과의 파트별 공제를 `splitDetail` 토지·건물 파트에 채운다(결과 카드가 파트별 공제율·공제액을 읽는다 — 종전에는 이 경로가
 * 그 필드를 채우지 않아 카드가 0%를 표시했다). 값은 **실제 적용한 장특표** 기준이다 — A는 표2, B는 표1(`appliedTable`, `gain95Applied`와 같은 축).
 * 반환값은 기본통칙 95-0…1로 토지분 공제율이 토지 자신의 보유연수 값과 달라졌을 때의 고지 문구, 또는 토지를 건물보다 나중에 취득해 직접 입력 거주를 토지 보유 개월로
 * 상한했을 때의 고지 문구(없으면 `undefined`).
 */
export function applyRentalLthdPartsToSplit(
  splitDetail: SplitGainResult | undefined,
  rhe: RentalHousingExceptionResult,
  /** 표2 연혁(2009~2020 보유 연 8%)을 가르는 양도일 — 보유분·거주분 분해 echo가 쓴다 */
  transferDate: Date,
  /** 직전거주·거주주택의 거주 연수(자산 단위) — 토지 파트 전용 값이 있으면 그것이 우선이다 */
  liveYears: number,
  /** 토지를 건물보다 나중에 취득했는데 직접 입력 거주를 토지 보유 개월로 상한했다면 그 사실(고지 echo 게이트) — 없으면 상한 없음 */
  landCap?: { directMonths: number; cappedMonths: number; landHoldingMonths: number },
): string | undefined {
  const parts = rhe.formulaTrace.partsLthd;
  if (!splitDetail || !parts) return undefined;
  const table2 = rhe.appliedTable === "table-2";
  splitDetail.land.longTermRate = table2 ? parts.land.rateTable2 : parts.land.rateTable1;
  splitDetail.land.longTermDeduction = table2 ? parts.land.ltcTable2 : parts.land.ltcTable1;
  splitDetail.building.longTermRate = table2 ? parts.building.rateTable2 : parts.building.rateTable1;
  splitDetail.building.longTermDeduction = table2 ? parts.building.ltcTable2 : parts.building.ltcTable1;

  // 보유분·거주분 분해 echo(표시 전용 — 신고서 양식·상세명세서가 읽는다). 표1은 전부 보유분, 표2는 거주 0으로 부른 공제율이 보유분이다.
  //   통칙으로 표1이 이긴 토지 파트는 전부 보유분, 표2가 이긴 파트의 보유분은 건물 보유연수 기준이다.
    const landLive = parts.land.liveYears ?? liveYears;
  const holdOnly = (years: number, resYears: number) => calcLongTermHoldingPart(years, resYears, true, false, transferDate, "house");
  const holdOnlyTable1 = (years: number, resYears: number) => calcLongTermHoldingPart(years, resYears, false, false, transferDate, "house");
  const landTable2HoldOnly = parts.land.appurtenant
    ? parts.land.appurtenant.table1Applied
      ? holdOnlyTable1(parts.land.holdYears, landLive)
      : holdOnly(parts.land.appurtenant.houseHoldingYears, landLive)
    : holdOnly(parts.land.holdYears, landLive);
  Object.assign(
    splitDetail.land,
    deriveSplitLthdEcho({
      totalRate: splitDetail.land.longTermRate,
      holdingOnlyRate: table2 ? landTable2HoldOnly : holdOnlyTable1(parts.land.holdYears, landLive),
      deduction: splitDetail.land.longTermDeduction,
    }),
  );
  Object.assign(
    splitDetail.building,
    deriveSplitLthdEcho({
      totalRate: splitDetail.building.longTermRate,
      holdingOnlyRate: table2 ? holdOnly(parts.building.holdYears, liveYears) : holdOnlyTable1(parts.building.holdYears, liveYears),
      deduction: splitDetail.building.longTermDeduction,
    }),
  );

  const ap = parts.land.appurtenant;
  // 표2가 계산에 들어간 경우 — A(표2 전체)와 B2의 2호 부분.
  const table2Used = table2 || (rhe.scenarioId === "RH-B2" && (rhe.formulaTrace.part2 ?? 0) > 0);
  // 토지 파트의 거주 연수 echo(표시 전용) — 토지를 건물보다 나중에 취득했으면 토지 보유기간 중 거주 연수다. 상한이 표2 공제율을 실제로 바꿨을 때만 고지 echo.
  if (parts.land.liveYears !== undefined) splitDetail.land.residenceYears = parts.land.liveYears;
  if (
    landCap && table2Used && !parts.land.appurtenant &&
    calcLongTermRate(parts.land.holdYears, Math.floor(landCap.cappedMonths / 12), true, false, transferDate, "house") !==
      calcLongTermRate(parts.land.holdYears, Math.floor(landCap.directMonths / 12), true, false, transferDate, "house")
  ) {
    splitDetail.land.holdingResidenceCap = landCap;
  } else {
    delete splitDetail.land.holdingResidenceCap;
  }
  // 상한 고지는 토지가 나중 취득일 때만이고 통칙 95-0…1(토지가 먼저)은 반대 방향이라 두 고지는 함께 나오지 않는다.
  const capNotice = landHoldingResidenceCapNotice(splitDetail.land.holdingResidenceCap);
  if (!ap || !table2Used) {
    delete splitDetail.land.appurtenantLthd;
    return capNotice;
  }
  if (table2) splitDetail.land.appurtenantLthd = ap;
  else delete splitDetail.land.appurtenantLthd; // B의 카드는 표1 값을 보이므로 통칙 echo는 달지 않는다(고지만).
  return ap.changedFromOwnYears
    ? appurtenantLandLthdNoticeText({
        landHoldingYears: parts.land.holdYears,
        houseHoldingYears: ap.houseHoldingYears,
        table1Rate: ap.table1Rate,
        table2Rate: ap.table2Rate,
        table1Applied: ap.table1Applied,
        basis: ap.basis,
      })
    : undefined;
}

/**
 * [표시 전용 · 세액 불변] ⑳ 조기 반환의 장특 표시 step — 일반 경로(`pushLongTermHoldingSteps`)의 표지 역할을 한다.
 *
 * 이 경로는 일반 반환의 표지(sub-step · `lthdTable2OneHouseAxis`)를 싣지 않아 화면이 옛 결과로 보고 「거주 ≥ 24개월 = 표2」로
 * 추정했다(`lthd-split-display.ts` `table2Fallback`).
 * - B(RH-B1 `table-1` · RH-B2 `mixed`) — 보고 장특은 표1 금액이다. 보유 sub-step 하나만 낸다(화면은 표1로 읽는다 · 계획서
 *   `rh-b-lthd-residence-split-display.plan.md`).
 * - A(RH-A1·A2 `table-2`) — 종전에는 아무것도 내지 않아 ⑯ 코드가 02(표1)로 찍히고, 보유·거주분을 화면이 폼 거주 개월로 부동소수
 *   재안분해 1원 어긋났다(P1 480,000,001 / 191,999,999). 상생임대·통산(본인 거주 < 24)은 「표1」로까지 적혔다. 본 「장기보유특별공제」
 *   step + 보유·거주 기간분 sub-step을 낸다(계획서 `one-house-display-remaining-4.plan.md` §1.4 · 사용자 결정 2026-12-24 P4-Q1·Q10 (a)).
 *   거주 sub-step은 0원이어도 근거를 달아 표2 신호가 된다. 보고 장특(전체 양도차익 기준)은 그대로다(§160①2호 안분 표시는 별건 P4-Q5).
 *   표지(`lthdTable2OneHouseAxis`)는 싣지 않는다 — sub-step 없이 표지만 있으면 화면이 표1로 떨어진다.
 *
 * 분할 규약(합 = 장특 총액 불변식): 거주분을 먼저 정하고 보유분이 잔액을 흡수한다 — 배율 초과·나중 취득 부수토지분(표1)은 보유분이다.
 * - 2009~2020 양도분 표2(보유 단일축) — 보유분 전액 · 거주분 0 · 보유 sub-step에 `lthdTable2HoldingOnly`.
 * - 토지·건물 파트별(`byParts`) — 파트 echo(`applyRentalLthdPartsToSplit`가 채운 `residenceDeductionAmount`) 합.
 * - 그 밖 — 총액이 「주택분 양도차익 × 표2 공제율」 그 자체면 거주분 = 양도차익 × 거주율(일반 경로 직접 산식), 아니면 총액 × 거주율 ÷ 총율.
 */
export function pushRentalLthdDisplaySteps(
  steps: CalculationStep[],
  a: {
    appliedTable: RentalHousingExceptionResult["appliedTable"];
    /** 보고 장특 총액(주택분 표 공제 + 배율 초과·나중 취득 부수토지분 표1 공제) */
    total: number;
    /** 배율 초과·나중 취득 부수토지분 표1 공제 합(보유분에 들어간다) */
    table1Extra: number;
    /** 특례 계산에 쓴 주택분 양도차익 */
    housingGain: number;
    holdYears: number;
    liveYears: number;
    transferDate: Date;
    /** 토지·건물 파트별로 공제했으면 그 파트 echo가 실린 분리 계산 결과 */
    partsSplit?: SplitGainResult;
  },
): { table: "table1" | "table2"; tableId?: LthdTableId } | undefined {
  const { total, table1Extra, housingGain, holdYears, liveYears, transferDate, partsSplit } = a;
  if (total <= 0) return undefined;
  const won = (n: number) => n.toLocaleString("ko-KR");
  const housingLtd = total - table1Extra;
  const extraText = table1Extra > 0 ? ` + 배율 초과·나중 취득 부수토지분(표1) ${won(table1Extra)}` : "";
  const name = lthdDeductionNameOf(transferDate);
  const x = lthd2028Rate(holdYears, liveYears, a.appliedTable === "table-2", transferDate, "house");
  if ((a.appliedTable !== "table-2" || housingLtd <= 0) && x) {
    // 2028.1.1. 이후 표1 — 보유율·거주율 중 높은 쪽 하나(2029~는 거주만). 배율 초과분(보유기간 표)은 보유분이다.
    const residence = partsSplit
      ? (partsSplit.land.residenceDeductionAmount ?? 0) + (partsSplit.building.residenceDeductionAmount ?? 0)
      : x.residencePct > 0 ? housingLtd : 0;
    const terms = `${lthdHoldingTerm(x, holdYears)} · ${lthdResidenceTerm(x, holdYears, liveYears)}`;
    steps.push({ label: name, stepKey: "lthd", formula: `${won(total)} | 표1 ${terms}`, amount: total, legalBasis: TRANSFER.LONG_TERM_DEDUCTION });
    steps.push({ label: LTHD_HOLDING_STEP_LABEL_2028, stepKey: "lthd_holding", formula: `${won(total - residence)} (${lthdHoldingTerm(x, holdYears)})`, amount: total - residence, legalBasis: TRANSFER.LONG_TERM_DEDUCTION, sub: true });
    steps.push({ label: LTHD_RESIDENCE_STEP_LABEL_2028, stepKey: "lthd_residence", formula: `${won(residence)} (${lthdResidenceTerm(x, holdYears, liveYears)})`, amount: residence, legalBasis: TRANSFER.LONG_TERM_DEDUCTION, sub: true });
    return { table: "table1", tableId: "t1" };
  }
  if (a.appliedTable !== "table-2" || housingLtd <= 0) {
    steps.push({
      label: LTHD_HOLDING_STEP_LABEL,
      stepKey: "lthd_holding",
      formula: `${name} ${won(total)} 전액 보유 기간분 (§95② 표1 — 거주기간분 없음)`,
      amount: total,
      legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
      sub: true,
    });
    return { table: "table1" };
  }
  const holdingOnlyEra = isLthdTable2HoldingOnlyEra(transferDate);
  const holdPct = x ? x.holdingPct : Math.round((holdingOnlyEra ? table2HoldingOnlyRate(holdYears) : table2HoldingColumnRate(holdYears)) * 100);
  const resPct = x ? x.residencePct : holdingOnlyEra || holdYears < 3 ? 0 : table2ResidencePct(liveYears, transferDate);
  const totalPct = holdPct + resPct;
  const direct = !partsSplit && totalPct > 0 && housingLtd === applyRateFraction(housingGain, totalPct, 100);
  const residence = holdingOnlyEra
    ? 0
    : partsSplit
      ? (partsSplit.land.residenceDeductionAmount ?? 0) + (partsSplit.building.residenceDeductionAmount ?? 0)
      : direct
        ? applyRateFraction(housingGain, resPct, 100)
        : totalPct > 0 ? Math.floor((housingLtd * resPct) / totalPct) : 0;
  const holding = total - residence;
  const housingHolding = housingLtd - residence;
  const totalTail = table1Extra > 0 ? ` = ${won(holding)}` : "";
  // 파트별 — 일반 경로 split 분기와 같은 파트별 문구(`buildSplitLthdSubFormulas`). 금액이 이 분할과 같을 때만 쓴다(배율 초과분은 그 문구에 들어 있다).
  const partSub = partsSplit
    ? buildSplitLthdSubFormulas({ sd: partsSplit, longTermHoldingDeduction: total, isTable2: true, singleAxis: holdingOnlyEra, residenceYears: liveYears, transferDate })
    : null;
  const partSubOk = !!partSub && partSub.holding.amount === holding && partSub.residence.amount === residence;
  // 직접 산식의 절사 잔액 — 총액 = floor(양도차익 × 총율)이라 보유분은 floor(양도차익 × 보유율)보다 1원 클 수 있다(일반 경로와 같은 표기).
  const directHolding = direct ? applyRateFraction(housingGain, holdPct, 100) : 0;
  const remainderText = direct && housingHolding - directHolding === 1 ? ` + 절사 잔액 1 = ${won(housingHolding)}` : "";
  const parentHead = partsSplit
    ? `토지·건물 파트별 표2 공제 합 ${won(housingLtd)}`
    : direct
      ? `${won(housingGain)} × ${totalPct}% = ${won(housingLtd)}`
      : `주택분 표2 공제 ${won(housingLtd)}`;
  steps.push({
    label: name,
    stepKey: "lthd",
    // 파트별이면 연수가 파트마다 달라 자산 단위 연수를 적지 않는다(파트별 내역은 보유·거주 줄).
    formula: `${parentHead}${extraText}${totalTail} | 1세대1주택 표2${partsSplit ? " · 토지·건물 파트별" : ` · 보유 ${holdYears}년 · 거주 ${liveYears}년`}`,
    amount: total,
    legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
  });
  const holdingDesc = holdingOnlyEra
    ? `표2 보유 ${holdYears}년×8% = ${holdPct}%, 80% 한도 — 2020.12.31. 이전 양도분은 보유기간별 공제율 한 열뿐`
    : x ? lthdHoldingTerm(x, holdYears) : `보유 ${holdYears}년 × 4%, 40% 한도`;
  const residenceDesc = x ? lthdResidenceTerm(x, holdYears, liveYears) : `거주 ${liveYears}년 × 4%, 40% 한도`;
  steps.push({
    label: x ? LTHD_HOLDING_STEP_LABEL_2028 : LTHD_HOLDING_STEP_LABEL,
    stepKey: "lthd_holding",
    formula: holdingOnlyEra && !partsSplit
      ? `총 ${name} ${won(total)} 전액 (${holdingDesc})`
      : partsSplit
        ? partSubOk
          ? partSub!.holding.formula
          : `토지·건물 파트별 보유 기간분 합 ${won(housingHolding)}${extraText}${totalTail}`
        : direct
          ? `${won(housingGain)} × ${holdPct}% = ${won(directHolding)}${remainderText}${extraText}${totalTail} (${holdingDesc})`
          : `${won(housingLtd)} × ${holdPct}% / ${totalPct}% = ${won(housingHolding)}${extraText}${totalTail} (${holdingDesc})`,
    amount: holding,
    legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
    sub: true,
    ...(holdingOnlyEra ? { lthdTable2HoldingOnly: true } : {}),
  });
  steps.push({
    label: x ? LTHD_RESIDENCE_STEP_LABEL_2028 : LTHD_RESIDENCE_STEP_LABEL,
    stepKey: "lthd_residence",
    formula: holdingOnlyEra
      ? "0 (2020.12.31. 이전 양도분 표2는 거주기간별 공제율이 없음 — 거주 기간분 공제 대상 아님)"
      : partsSplit
        ? partSubOk
          ? partSub!.residence.formula
          : `토지·건물 파트별 거주 기간분 합 ${won(residence)}`
        : direct
          ? `${won(housingGain)} × ${resPct}% = ${won(residence)} (${residenceDesc})`
          : `${won(housingLtd)} × ${resPct}% / ${totalPct}% = ${won(residence)} (${residenceDesc})`,
    amount: residence,
    legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
    sub: true,
  });
  return { table: "table2", ...(x ? { tableId: "t2" as const } : {}) };
}
