/**
 * 개별주택가격 미공시 취득 시 환산취득가액 3-시점 계산 모듈
 *
 * 주택 취득 당시 개별주택가격이 공시되지 않아 최초 공시 시점을 기준으로
 * 3-시점(취득·최초공시·양도) 기준시가를 사용해 취득시 기준시가를 역산하고
 * 환산취득가액 및 토지/건물 분리 안분값을 계산한다.
 *
 * 핵심 법령:
 *   소득세법 시행령 §164 ⑦ — 개별주택가격·공동주택가격 미공시 취득시 주택 기준시가 추정
 *     (본문 산식 P_A_est = floor(P_F × Sum_A / Sum_F). 건물분 기준시가가 없는 경우 §164⑤ 준용)
 *   소득세법 시행령 §166 ⑥ — 한 계약으로 일괄 양도 시 기준시가 비율 안분
 *   소득세법 시행령 §163 ⑥ — 개산공제 = 취득시 기준시가(안분 성분) × 3%
 *
 * 알고리즘 (Excel 검증 완료):
 *   1. Sum_A = landPricePerSqm_acq × area + buildingStd_acq
 *   2. Sum_F = landPricePerSqm_first × area + buildingStd_first
 *   3. P_A_est = floor(P_F × Sum_A / Sum_F)
 *   4. Sum_T = landPricePerSqm_trn × area + buildingStd_trn
 *   5. landHousingAtTransfer = floor(P_T × (landStdAtTransfer / Sum_T))
 *   6. landTransferPrice = floor(totalTransfer × landHousingAtTransfer / P_T)
 *   7. totalEstAcq = floor(totalTransfer × P_A_est / P_T)
 *   8. landHousingAtAcq = floor(P_A_est × landStdAtAcq / Sum_A)
 *   9. landAcqPrice = floor(totalEstAcq × landHousingAtAcq / P_A_est)
 *  10. landLumpDed = floor(landHousingAtAcq × 3%)
 */

import { estimatedDeductionRate } from "./legal-codes";
import { resolveSec164_7Proviso } from "./sec164-7-proviso";
import { SEC164_7_PRIOR_REQUIRED_MESSAGE } from "./sec164-7-proviso";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import type { PreHousingDisclosureInput, PreHousingDisclosureResult } from "./types/transfer.types";
import { computeEstimatedDeduction, computeLumpSumDeductionBase } from "./tax-utils";
import { safeMultiplyThenDivide } from "./tax-utils";

/**
 * Step 3 — 양도시 주택 공시가액(P_T)을 토지·건물 성분으로 나눈다(§166⑥). 4부분 모드면 `sumAtTransfer`에 상가건물이 들어간다.
 */
function splitPhdHousingAtTransfer(
  P_T: number,
  landStdAtTransfer: number,
  sumAtTransfer: number,
): { landHousingAtTransfer: number; buildingHousingAtTransfer: number } {
  const landHousingAtTransfer = sumAtTransfer > 0
    ? safeMultiplyThenDivide(P_T, landStdAtTransfer, sumAtTransfer)
    : 0;
  return { landHousingAtTransfer, buildingHousingAtTransfer: P_T - landHousingAtTransfer };
}

/**
 * 양도시 주택 공시가액의 토지·건물 성분 — 4부분이 아닌 모드의 Step 1(양도시 토지기준시가) + Step 3.
 *
 * 겸용주택 양도가액 구분 기재(`mixedTransferStd4`)의 2차 안분·§100③ 판정 분모가 이 값을 쓴다. 3-시점 엔진과 **같은 함수**여야 한
 * 자산 안에 양도시 기준시가가 하나다 — 겸용 비-PHD 산식(`splitMixedUseHousingStd`: 토지기준시가 정수 절사 후 비례)으로 만들면
 * 격자 34,288건 중 26.5%가 몇 원씩 달랐다(계획서 `docs/00-pm/mixed-use-phd-sale-split.plan.md` §4.1 V-1).
 * 토지기준시가는 ㎡당 공시지가 × 면적을 절사 없이 쓴다(현행 그대로 — 같은 계획서 §10 별건).
 */
export function phdTransferHousingComponents(a: {
  transferHousingPrice: number;
  landPricePerSqmAtTransfer: number;
  landAreaAtTransfer: number;
  buildingStdPriceAtTransfer: number;
}): { landHousingAtTransfer: number; buildingHousingAtTransfer: number } {
  const landStdAtTransfer = a.landPricePerSqmAtTransfer * a.landAreaAtTransfer;
  return splitPhdHousingAtTransfer(
    a.transferHousingPrice,
    landStdAtTransfer,
    landStdAtTransfer + a.buildingStdPriceAtTransfer,
  );
}

/**
 * 개별주택가격 미공시 취득 환산취득가 계산
 *
 * @param totalTransferPrice 총 양도가액
 * @param input 3-시점 기준시가 입력
 * @param conversionDenominatorOverride §164⑨1호 공익수용 특례 — 양도당시 개별주택가격(P_T)을 낮춘 값.
 *   제공 시 **환산취득가 산정의 분모(P_T)에만** 적용하고 양도가액 토지·건물 안분은 원 P_T를 유지한다
 *   (D16-GB 원리: 환산 분모만·안분 원값. 법령 검증 §176의2②2호·§166⑥·§164⑨). 4부분(겸용) 모드 미적용.
 * @returns 중간값·결과값 상세 (UI 표시 및 calcSplitGain 연결용)
 */
export function calcPreHousingDisclosureGain(
  totalTransferPrice: number,
  input: PreHousingDisclosureInput,
  conversionDenominatorOverride?: number,
): PreHousingDisclosureResult {
  const {
    landArea,
    landAreaAtAcquisition,
    landAreaAtFirstDisclosure,
    landAreaAtTransfer,
    landPricePerSqmAtAcquisition,
    buildingStdPriceAtAcquisition,
    landPricePerSqmAtFirstDisclosure,
    buildingStdPriceAtFirstDisclosure,
    firstDisclosureHousingPrice,
    transferHousingPrice,
    landPricePerSqmAtTransfer,
    buildingStdPriceAtTransfer,
    // Case A 4부분 안분 (겸용주택 + 일부 용도변경(주택→상가) + 최초공시 < 용도변경)
    commercialBuildingStdPriceAtAcq,
    commercialBuildingStdPriceAtFirstDisclosure,
    commercialBuildingStdPriceAtTransfer,
    housingLandArea,
    commercialLandArea,
    housingBuildingStdPriceAtTransfer,
    totalTransferPriceForFourPart,
    housingTransferPriceForFourPart,
  } = input;

  // 4부분 모드 활성화 — Case A 한정 (모든 commercial 입력 + housing/commercialLandArea + 총양도가액)
  const fourPartActive =
    commercialBuildingStdPriceAtAcq !== undefined &&
    commercialBuildingStdPriceAtFirstDisclosure !== undefined &&
    commercialBuildingStdPriceAtTransfer !== undefined &&
    housingLandArea !== undefined && housingLandArea > 0 &&
    commercialLandArea !== undefined && commercialLandArea > 0 &&
    totalTransferPriceForFourPart !== undefined && totalTransferPriceForFourPart > 0;

  // 시점별 면적 — 4부분 모드에서는 housingLandArea + commercialLandArea = 전체 토지면적.
  // 비4부분 모드에서는 기존 단일 landArea / override 사용.
  const areaAtAcq = fourPartActive
    ? (housingLandArea! + commercialLandArea!)
    : (landAreaAtAcquisition ?? landArea);
  const areaAtFirst = fourPartActive
    ? (housingLandArea! + commercialLandArea!)
    : (landAreaAtFirstDisclosure ?? landArea);
  const areaAtTransfer = fourPartActive
    ? (housingLandArea! + commercialLandArea!)
    : (landAreaAtTransfer ?? landArea);

  // ── Step 1: 각 시점 토지·건물 기준시가 산출 ──
  const landStdAtAcquisition = landPricePerSqmAtAcquisition * areaAtAcq;
  const landStdAtFirstDisclosure = landPricePerSqmAtFirstDisclosure * areaAtFirst;
  const landStdAtTransfer = landPricePerSqmAtTransfer * areaAtTransfer;

  // 4부분 모드: 건물 합계 = 주택건물 + 상가건물 (사용자는 buildingStdPriceAt* 에 주택건물만 입력).
  // 비4부분: 기존 단일 건물 기준시가 그대로.
  const sumAtAcquisition = fourPartActive
    ? landStdAtAcquisition + buildingStdPriceAtAcquisition + commercialBuildingStdPriceAtAcq!
    : landStdAtAcquisition + buildingStdPriceAtAcquisition;
  const sumAtFirstDisclosure = fourPartActive
    ? landStdAtFirstDisclosure + buildingStdPriceAtFirstDisclosure + commercialBuildingStdPriceAtFirstDisclosure!
    : landStdAtFirstDisclosure + buildingStdPriceAtFirstDisclosure;
  const sumAtTransfer = fourPartActive
    ? landStdAtTransfer + buildingStdPriceAtTransfer + commercialBuildingStdPriceAtTransfer!
    : landStdAtTransfer + buildingStdPriceAtTransfer;

  // ── Step 2: P_A_est — 취득시 개별주택가격 추정 (§164⑦ 본문) ──
  // 산식 괄호 단서 — 두 합계가 같으면 §164⑧을 준용한 분모로 바꾼다. 토지·건물 안분(Step 5)은 취득시 합계만 쓰므로 그대로다.
  const proviso =
    input.acquisitionDate && !fourPartActive
      ? resolveSec164_7Proviso({
          ...input,
          sumAtAcq: sumAtAcquisition,
          sumAtFirst: sumAtFirstDisclosure,
          landArea: areaAtAcq,
          acquisitionDate: input.acquisitionDate,
        })
      : undefined;
  if (proviso?.kind === "needs_input") {
    throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, SEC164_7_PRIOR_REQUIRED_MESSAGE);
  }
  const sec164_8 = proviso?.kind === "applied" ? proviso.detail : undefined;
  const direct = input.acquisitionHousingPriceDirect;
  const P_A_est = direct !== undefined
    ? direct
    : sumAtFirstDisclosure > 0
    ? safeMultiplyThenDivide(firstDisclosureHousingPrice, sumAtAcquisition, sec164_8?.denominator ?? sumAtFirstDisclosure)
    : 0;

  const P_T = transferHousingPrice;

  // ── Step 3: 주택 공시가액 안분 — 양도시 (§166⑥) ──
  // 4부분이 아니면 겸용 구분 기재 분모와 같은 함수를 부른다(같은 식을 두 곳에 쓰지 않는다).
  const { landHousingAtTransfer, buildingHousingAtTransfer } = fourPartActive
    ? splitPhdHousingAtTransfer(P_T, landStdAtTransfer, sumAtTransfer)
    : phdTransferHousingComponents({
        transferHousingPrice: P_T,
        landPricePerSqmAtTransfer,
        landAreaAtTransfer: areaAtTransfer,
        buildingStdPriceAtTransfer,
      });

  // ── Step 4: 양도가액 분리 ──
  const landTransferPrice = P_T > 0
    ? safeMultiplyThenDivide(totalTransferPrice, landHousingAtTransfer, P_T)
    : 0;
  const buildingTransferPrice = totalTransferPrice - landTransferPrice;

  // ── Step 5: 주택 공시가액 안분 — 취득시 ──
  const landHousingAtAcquisition = P_A_est > 0 && sumAtAcquisition > 0
    ? safeMultiplyThenDivide(P_A_est, landStdAtAcquisition, sumAtAcquisition)
    : 0;
  const buildingHousingAtAcquisition = P_A_est - landHousingAtAcquisition;

  // ── Step 6: 총 환산취득가 · 취득가액 분리 ──
  // §164⑨1호 공익수용 특례 — 환산 분모(양도당시 개별주택가격)만 낮춘다. 안분(Step 3~4)은 원 P_T 유지
  // (D16-GB 원리). 4부분(겸용) 모드는 자체 분모(sumAtTransferShare)를 쓰므로 미적용(P7).
  const P_T_conv =
    !fourPartActive && conversionDenominatorOverride !== undefined && conversionDenominatorOverride > 0
      ? conversionDenominatorOverride
      : P_T;
  const totalEstimatedAcquisitionPrice = P_T_conv > 0
    ? safeMultiplyThenDivide(totalTransferPrice, P_A_est, P_T_conv)
    : 0;

  const landAcquisitionPrice = P_A_est > 0
    ? safeMultiplyThenDivide(totalEstimatedAcquisitionPrice, landHousingAtAcquisition, P_A_est)
    : 0;
  const buildingAcquisitionPrice = totalEstimatedAcquisitionPrice - landAcquisitionPrice;

  // ── Step 7: 개산공제 (§163⑥) — 취득시 안분 성분 기준 ──
  // 공유지분 축소(§163⑥ base) — 기준시가 입력은 물건 전체(100%)로 유지하고 여기서만 적용한다.
  //
  // ⚠️ **성분별 독립 floor가 정본이다. 잔액 흡수를 넣지 말 것.**
  //    **소득세법 §100②**이 토지·건물 등을 함께 양도한 경우 "이를 **각각 구분하여 기장**"하도록
  //    규정하고, **소득령 §163⑥**은 1호(토지)·2호가목(건물·주택)을 **별개 호**로 열거해 각각
  //    자기 base × 3/100으로 정한다 — "라목 총액 기준 법정액 하나"를 강제하는 문언이 없다.
  //    (§166⑥은 "가액의 구분이 **불분명한 때**"의 안분방법만 규정한다 — 근거 조문이 아니다.)
  //    잔액 흡수를 시도했다가 Excel 정본 anchor(D-7-2 건물 개산공제 4,454,759)와 1원 어긋나
  //    14건이 깨졌다(2026-07-28). 재시도 방지용 기록.
  const dedRate = estimatedDeductionRate(input.isUnregistered);
  // 표시 산식이 자기 값을 유도하려면 **지분 반영 base**와 **실제 율**을 그대로 echo해야 한다
  // (결과탭 코드리뷰 #053). 계산은 종전과 동일 — 같은 base·율을 변수로 뽑았을 뿐이다.
  const landLumpDeductionBase = computeLumpSumDeductionBase(
    landHousingAtAcquisition,
    input.ownershipRatio,
  );
  const buildingLumpDeductionBase = computeLumpSumDeductionBase(
    buildingHousingAtAcquisition,
    input.ownershipRatio,
  );
  const landLumpDeduction = computeEstimatedDeduction(
    landHousingAtAcquisition,
    dedRate,
    input.ownershipRatio,
  );
  const buildingLumpDeduction = computeEstimatedDeduction(
    buildingHousingAtAcquisition,
    dedRate,
    input.ownershipRatio,
  );

  // ── Step 8: 안분 비율 계산 (UI 표시용) ──
  const transferApportionRatio = {
    land: P_T > 0 ? landHousingAtTransfer / P_T : 0,
    building: P_T > 0 ? buildingHousingAtTransfer / P_T : 0,
  };
  const acquisitionApportionRatio = {
    land: P_A_est > 0 ? landHousingAtAcquisition / P_A_est : 0,
    building: P_A_est > 0 ? buildingHousingAtAcquisition / P_A_est : 0,
  };

  // ── Case A 4부분 안분 결과 빌드 ──
  // 위 fourPartActive 분기에서 sumAtAcquisition·sumAtFirstDisclosure·sumAtTransfer 가 4부분 합계로 계산됨.
  // P_A_est 도 이미 4부분 sums 기준으로 계산됨.
  let fourPartApportionment: PreHousingDisclosureResult["fourPartApportionment"] = undefined;
  if (fourPartActive) {
    const houseLand = housingLandArea!;
    const commLand = commercialLandArea!;

    // 4부분 시점별 토지/건물 기준시가 (엑셀 Row 40~42)
    const housingLandStdAtAcq = landPricePerSqmAtAcquisition * houseLand;
    const commercialLandStdAtAcq = landPricePerSqmAtAcquisition * commLand;
    const housingBuildingStdAtAcq = buildingStdPriceAtAcquisition;        // 사용자 입력 = 취득시 주택건물
    const commercialBuildingStdAtAcq = commercialBuildingStdPriceAtAcq!;  // 취득시 상가건물

    const housingLandStdAtFirst = landPricePerSqmAtFirstDisclosure * houseLand;
    const commercialLandStdAtFirst = landPricePerSqmAtFirstDisclosure * commLand;
    const housingBuildingStdAtFirst = buildingStdPriceAtFirstDisclosure;
    const commercialBuildingStdAtFirst = commercialBuildingStdPriceAtFirstDisclosure!;

    const housingLandStdAtTransfer = landPricePerSqmAtTransfer * houseLand;
    const commercialLandStdAtTransfer = landPricePerSqmAtTransfer * commLand;
    // 양도시 주택건물은 housingBuildingStdPriceAtTransfer 명시 입력 우선, 없으면 buildingStdPriceAtTransfer 그대로
    const housingBuildingStdAtTransfer = housingBuildingStdPriceAtTransfer ?? buildingStdPriceAtTransfer;
    const commercialBuildingStdAtTransfer = commercialBuildingStdPriceAtTransfer!;

    // 4부분 합산기준시가 (각 시점)
    const sumAtAcq4 = housingLandStdAtAcq + housingBuildingStdAtAcq + commercialLandStdAtAcq + commercialBuildingStdAtAcq;
    const sumAtFirst4 = housingLandStdAtFirst + housingBuildingStdAtFirst + commercialLandStdAtFirst + commercialBuildingStdAtFirst;
    const sumAtTransfer4 = housingLandStdAtTransfer + housingBuildingStdAtTransfer + commercialLandStdAtTransfer + commercialBuildingStdAtTransfer;

    // 양도시 주택공시가 안분 (D34/E34) — 주택건물·주택분토지 비율로 P_T 분리
    const sumHousingAtTransfer = housingLandStdAtTransfer + housingBuildingStdAtTransfer;
    const housingLandStdShare = sumHousingAtTransfer > 0
      ? safeMultiplyThenDivide(transferHousingPrice, housingLandStdAtTransfer, sumHousingAtTransfer)
      : 0;
    const housingBuildingStdShare = transferHousingPrice - housingLandStdShare;
    // 양도시 안분 후 4부분 합계 (H34) = D34 + E34 + F40 + G40
    const sumAtTransferShare = housingLandStdShare + housingBuildingStdShare + commercialLandStdAtTransfer + commercialBuildingStdAtTransfer;

    // 양도가액 4부분 안분 (Row 10) — 총 양도가액 × (각 부분 / H34).
    // 끝수는 2단계로 처리한다: 주택·상가 양도가액을 먼저 정하고(바깥 안분 값이 있으면 그 값) 각각을 토지·건물로
    // 다시 나눈다(끝수는 건물분). 네 부분을 따로 절사해 끝수를 상가건물에 몰면 주택 토지+건물이 주택 양도가액보다
    // 1원 작고 상가 쪽이 1원 커진다(교재 가평 A겸용주택 — anchor `mixed-use-phd-fourpart-transfer-split-residual`).
    const totalTransfer4 = totalTransferPriceForFourPart!;
    const housingTransferTotal4 = housingTransferPriceForFourPart
      ?? (sumAtTransferShare > 0 ? safeMultiplyThenDivide(totalTransfer4, transferHousingPrice, sumAtTransferShare) : 0);
    const commercialTransferTotal4 = totalTransfer4 - housingTransferTotal4;
    const housingLandTransferPrice = transferHousingPrice > 0
      ? safeMultiplyThenDivide(housingTransferTotal4, housingLandStdShare, transferHousingPrice) : 0;
    const housingBuildingTransferPrice = housingTransferTotal4 - housingLandTransferPrice;
    const commercialStdAtTransfer4 = commercialLandStdAtTransfer + commercialBuildingStdAtTransfer;
    const commercialLandTransferPrice = commercialStdAtTransfer4 > 0
      ? safeMultiplyThenDivide(commercialTransferTotal4, commercialLandStdAtTransfer, commercialStdAtTransfer4) : 0;
    const commercialBuildingTransferPrice = commercialTransferTotal4 - commercialLandTransferPrice;

    // 취득시 4부분 P_A_est 안분 (Row 35, D35~G35) — 개산공제 base
    const housingLandAcqShare = sumAtAcq4 > 0
      ? safeMultiplyThenDivide(P_A_est, housingLandStdAtAcq, sumAtAcq4) : 0;
    const housingBuildingAcqShare = sumAtAcq4 > 0
      ? safeMultiplyThenDivide(P_A_est, housingBuildingStdAtAcq, sumAtAcq4) : 0;
    const commercialLandAcqShare = sumAtAcq4 > 0
      ? safeMultiplyThenDivide(P_A_est, commercialLandStdAtAcq, sumAtAcq4) : 0;
    const commercialBuildingAcqShare = P_A_est - housingLandAcqShare - housingBuildingAcqShare - commercialLandAcqShare;

    // 환산취득가액 4부분 (Row 11, D11~G11) — 부분마다 양도가액 × 취득시 기준시가(P_A 안분분) ÷ 양도시 기준시가를 원 단위로 절사하고
    // 합계(C11)는 네 부분의 합이다. 종전엔 C11 = INT(C10 × C35 / H34)를 소수 그대로 나눠 부분값이 소수였고, 표(부분별 절사 합)·
    // 상세명세서(주택·상가 합 절사)·산출근거(C11)가 1~3원씩 달랐다(교재 가평 A겸용주택 83,842,085 / 087 / 088).
    // 교재(양도코리아) 신고서도 부분별 환산값의 합이다 — anchor `mixed-use-phd-fourpart-acq-integer`.
    const convertPart = (transferPart: number, acqStd: number, transferStd: number) =>
      transferStd > 0 ? safeMultiplyThenDivide(transferPart, acqStd, transferStd) : 0;
    const housingLandAcqPrice = convertPart(housingLandTransferPrice, housingLandAcqShare, housingLandStdShare);
    const housingBuildingAcqPrice = convertPart(housingBuildingTransferPrice, housingBuildingAcqShare, housingBuildingStdShare);
    const commercialLandAcqPrice = convertPart(commercialLandTransferPrice, commercialLandAcqShare, commercialLandStdAtTransfer);
    const commercialBuildingAcqPrice = convertPart(commercialBuildingTransferPrice, commercialBuildingAcqShare, commercialBuildingStdAtTransfer);
    const totalEstAcq = housingLandAcqPrice + housingBuildingAcqPrice + commercialLandAcqPrice + commercialBuildingAcqPrice;

    // 개산공제 4부분 (Row 12) = INT(D35~G35 × 3%)
    // 성분별 독립 floor — Step 7과 같은 이유로 잔액 흡수하지 않는다.
    const housingLandLumpDed = computeEstimatedDeduction(housingLandAcqShare, dedRate, input.ownershipRatio);
    const housingBuildingLumpDed = computeEstimatedDeduction(housingBuildingAcqShare, dedRate, input.ownershipRatio);
    const commercialLandLumpDed = computeEstimatedDeduction(commercialLandAcqShare, dedRate, input.ownershipRatio);
    const commercialBuildingLumpDed = computeEstimatedDeduction(commercialBuildingAcqShare, dedRate, input.ownershipRatio);

    // 양도차익 4부분 (Row 13) — 양도가액·환산취득가액·개산공제가 모두 원 단위라 차익도 정수다(표시 산식과 원 단위로 맞는다).
    const housingLandGain = housingLandTransferPrice - housingLandAcqPrice - housingLandLumpDed;
    const housingBuildingGain = housingBuildingTransferPrice - housingBuildingAcqPrice - housingBuildingLumpDed;
    const commercialLandGain = commercialLandTransferPrice - commercialLandAcqPrice - commercialLandLumpDed;
    const commercialBuildingGain = commercialBuildingTransferPrice - commercialBuildingAcqPrice - commercialBuildingLumpDed;

    // 주택/상가 합계
    const housingTransferPriceSum = housingLandTransferPrice + housingBuildingTransferPrice;
    const housingAcqPriceSum = housingLandAcqPrice + housingBuildingAcqPrice;
    const housingLumpDedSum = housingLandLumpDed + housingBuildingLumpDed;
    const housingGainSum = housingLandGain + housingBuildingGain;
    const commercialTransferPriceSum = commercialLandTransferPrice + commercialBuildingTransferPrice;
    const commercialAcqPriceSum = commercialLandAcqPrice + commercialBuildingAcqPrice;
    const commercialLumpDedSum = commercialLandLumpDed + commercialBuildingLumpDed;
    const commercialGainSum = commercialLandGain + commercialBuildingGain;

    fourPartApportionment = {
      housingLandStdAtAcq, housingBuildingStdAtAcq, commercialLandStdAtAcq, commercialBuildingStdAtAcq,
      housingLandStdAtFirst, housingBuildingStdAtFirst, commercialLandStdAtFirst, commercialBuildingStdAtFirst,
      housingLandStdAtTransfer, housingBuildingStdAtTransfer, commercialLandStdAtTransfer, commercialBuildingStdAtTransfer,
      sumAtAcq4, sumAtFirst4, sumAtTransfer4,
      housingLandStdShare, housingBuildingStdShare, sumAtTransferShare,
      housingLandTransferPrice, housingBuildingTransferPrice, commercialLandTransferPrice, commercialBuildingTransferPrice,
      totalEstAcq,
      housingLandAcqPrice, housingBuildingAcqPrice, commercialLandAcqPrice, commercialBuildingAcqPrice,
      housingLandAcqShare, housingBuildingAcqShare, commercialLandAcqShare, commercialBuildingAcqShare,
      housingLandLumpDed, housingBuildingLumpDed, commercialLandLumpDed, commercialBuildingLumpDed,
      housingLandGain, housingBuildingGain, commercialLandGain, commercialBuildingGain,
      housingTransferPriceSum, housingAcqPriceSum, housingLumpDedSum, housingGainSum,
      commercialTransferPriceSum, commercialAcqPriceSum, commercialLumpDedSum, commercialGainSum,
    };
  }

  return {
    sumAtAcquisition,
    sumAtFirstDisclosure,
    sumAtTransfer,
    estimatedHousingPriceAtAcquisition: P_A_est,
    ...(sec164_8 ? { sec164_8 } : {}),
    ...(direct !== undefined ? { acquisitionHousingPriceDirect: true as const } : {}),
    landStdAtAcquisition,
    buildingStdAtAcquisition: buildingStdPriceAtAcquisition,
    landStdAtFirstDisclosure,
    buildingStdAtFirstDisclosure: buildingStdPriceAtFirstDisclosure,
    landStdAtTransfer,
    buildingStdAtTransfer: buildingStdPriceAtTransfer,
    landHousingAtAcquisition,
    buildingHousingAtAcquisition,
    landHousingAtTransfer,
    buildingHousingAtTransfer,
    transferApportionRatio,
    acquisitionApportionRatio,
    totalEstimatedAcquisitionPrice,
    ...(P_T_conv !== P_T ? { conversionDenominator: P_T_conv } : {}), // [echo] §164⑨1호 환산 분모 (표시 전용)
    landTransferPrice,
    buildingTransferPrice,
    landAcquisitionPrice,
    buildingAcquisitionPrice,
    landLumpDeduction,
    buildingLumpDeduction,
    landLumpDeductionBase,
    buildingLumpDeductionBase,
    estimatedDeductionRate: dedRate,
    inputs: {
      totalTransferPrice,
      landArea,
      landAreaAtAcquisition: areaAtAcq,
      landAreaAtFirstDisclosure: areaAtFirst,
      landAreaAtTransfer: areaAtTransfer,
      landPricePerSqmAtAcquisition,
      buildingStdPriceAtAcquisition,
      landPricePerSqmAtFirstDisclosure,
      buildingStdPriceAtFirstDisclosure,
      firstDisclosureHousingPrice,
      landPricePerSqmAtTransfer,
      buildingStdPriceAtTransfer,
      transferHousingPrice: P_T,
    },
    fourPartApportionment,
  };
}
